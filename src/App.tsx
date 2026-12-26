import { Menu, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { DashboardView } from './components/views/DashboardView';
import { EdgeCasesView } from './components/views/EdgeCasesView';
import { HistoryView } from './components/views/HistoryView';
import { RequirementAnalyzerView } from './components/views/RequirementAnalyzerView';
import { TestCasesView } from './components/views/TestCasesView';
import { UserStoriesView } from './components/views/UserStoriesView';
import {
  runEdgeCaseDetection,
  runFullAudit,
  runRequirementAnalysis,
  runTestCaseGeneration,
  runUserStoryGeneration,
} from './lib/api';
import { downloadAuditJson, downloadSectionJson } from './lib/export';
import { exportFullAuditPdf, exportSectionPdf } from './lib/pdfExport';
import {
  createEmptyWorkspace,
  getModuleStatus,
  hasAnyWorkspaceContent,
  recordToWorkspace,
  workspaceToRecordSnapshot,
} from './lib/status';
import {
  createAuditId,
  deleteAuditRecord,
  generateAuditTitleFromText,
  loadAuditHistory,
  upsertAuditRecord,
} from './lib/storage';
import type { AuditRecord, ModuleKey, NavSection, WorkspaceState } from './types/audit';

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  requirements: 'Requirement Analyzer',
  'edge-cases': 'Edge Cases',
  'user-stories': 'User Stories',
  'test-cases': 'Test Cases',
  history: 'Analysis History',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);

  const [history, setHistory] = useState<AuditRecord[]>(() => loadAuditHistory());
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => createEmptyWorkspace());

  const [isRunningFull, setIsRunningFull] = useState(false);
  const [runningModule, setRunningModule] = useState<ModuleKey | null>(null);
  const [runningNotice, setRunningNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<NavSection, string>>>({});

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeSection]);

  function setSectionError(section: NavSection, message: string | null) {
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[section] = message;
      else delete next[section];
      return next;
    });
  }

  function handleChangeRequirementsText(newText: string) {
    setWorkspace((prev) => {
      const nextFailed = { ...prev.failedForText };
      const trimmedNew = newText.trim();
      (Object.keys(nextFailed) as ModuleKey[]).forEach((key) => {
        if (nextFailed[key] !== trimmedNew) delete nextFailed[key];
      });
      return {
        ...prev,
        requirementsText: newText,
        failedForText: nextFailed,
      };
    });
    setSectionError('dashboard', null);
    setSectionError('requirements', null);
  }

  function validateText(section: NavSection): string | null {
    const trimmed = workspace.requirementsText.trim();
    if (!trimmed) {
      setSectionError(
        section,
        'Please enter a software requirement or feature description before running analysis.'
      );
      return null;
    }
    if (trimmed.length < 10) {
      setSectionError(
        section,
        'Please provide a bit more detail (at least 10 characters) so the audit can be meaningful.'
      );
      return null;
    }
    setSectionError(section, null);
    return trimmed;
  }

  function commitHistorySnapshot(nextWorkspace: WorkspaceState, exactText: string) {
    const existingMatch = history.find(
      (item) =>
        item.id === nextWorkspace.sourceHistoryId &&
        item.requirementsText.trim() === exactText
    );
    const now = new Date().toISOString();
    const record: AuditRecord = {
      id: existingMatch ? existingMatch.id : createAuditId(),
      createdAt: existingMatch ? existingMatch.createdAt : now,
      updatedAt: now,
      title: nextWorkspace.title || generateAuditTitleFromText(exactText),
      requirementsText: exactText,
      requirementAnalysis:
        nextWorkspace.sources.requirements?.trim() === exactText
          ? nextWorkspace.requirementAnalysis
          : null,
      edgeCases:
        nextWorkspace.sources.edgeCases?.trim() === exactText
          ? nextWorkspace.edgeCases
          : null,
      userStories:
        nextWorkspace.sources.userStories?.trim() === exactText
          ? nextWorkspace.userStories
          : null,
      testCases:
        nextWorkspace.sources.testCases?.trim() === exactText
          ? nextWorkspace.testCases
          : null,
      sources: {
        requirements:
          nextWorkspace.sources.requirements?.trim() === exactText ? exactText : undefined,
        edgeCases:
          nextWorkspace.sources.edgeCases?.trim() === exactText ? exactText : undefined,
        userStories:
          nextWorkspace.sources.userStories?.trim() === exactText ? exactText : undefined,
        testCases:
          nextWorkspace.sources.testCases?.trim() === exactText ? exactText : undefined,
      },
      upstreamRevisions: {
        edgeCases:
          nextWorkspace.sources.edgeCases?.trim() === exactText
            ? nextWorkspace.upstreamRevisions.edgeCases
            : undefined,
        userStories:
          nextWorkspace.sources.userStories?.trim() === exactText
            ? nextWorkspace.upstreamRevisions.userStories
            : undefined,
        testCases:
          nextWorkspace.sources.testCases?.trim() === exactText
            ? nextWorkspace.upstreamRevisions.testCases
            : undefined,
      },
    };
    setHistory((prev) => upsertAuditRecord(prev, record));
    return record.id;
  }

  async function handleRunFullAudit() {
    const text = validateText('dashboard');
    if (!text) return;

    setIsRunningFull(true);
    setRunningNotice(
      'Stage 1: Establishing authoritative requirements & conflicts, Stage 2: Edge Cases & User Stories, Stage 3: Traceable Test Cases.'
    );
    setSectionError('dashboard', null);

    try {
      const result = await runFullAudit(text);
      const revId = result.requirementAnalysis.revisionId;
      const title = result.requirementAnalysis.projectTitle || generateAuditTitleFromText(text);
      const nextWs: WorkspaceState = {
        sourceHistoryId:
          workspace.sourceHistoryId &&
          history.some(
            (h) => h.id === workspace.sourceHistoryId && h.requirementsText.trim() === text
          )
            ? workspace.sourceHistoryId
            : null,
        title,
        requirementsText: text,
        requirementAnalysis: result.requirementAnalysis,
        edgeCases: result.edgeCases,
        userStories: result.userStories,
        testCases: result.testCases,
        sources: {
          requirements: text,
          edgeCases: text,
          userStories: text,
          testCases: text,
        },
        upstreamRevisions: {
          edgeCases: revId,
          userStories: revId,
          testCases: revId,
        },
        failedForText: {},
      };
      const savedId = commitHistorySnapshot(nextWs, text);
      setWorkspace({ ...nextWs, sourceHistoryId: savedId });
      setErrors({});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete the full audit.';
      setSectionError('dashboard', message);
      setWorkspace((prev) => ({
        ...prev,
        failedForText: {
          requirements: text,
          'edge-cases': text,
          'user-stories': text,
          'test-cases': text,
        },
      }));
    } finally {
      setIsRunningFull(false);
      setRunningNotice(null);
    }
  }

  async function handleRunModule(module: ModuleKey) {
    const text = validateText(module);
    if (!text) {
      setActiveSection(module);
      return;
    }

    setRunningModule(module);
    setSectionError(module, null);
    setSectionError('dashboard', null);

    try {
      let nextWs: WorkspaceState = {
        ...workspace,
        requirementsText: text,
        sources: { ...workspace.sources },
        upstreamRevisions: { ...workspace.upstreamRevisions },
        failedForText: { ...workspace.failedForText },
      };
      delete nextWs.failedForText[module];

      // Authoritative rule: ensure Requirement Analysis is completed for the current text
      // before running any downstream section so conflicts and unresolved statuses always propagate.
      let authoritativeAnalysis =
        nextWs.sources.requirements?.trim() === text ? nextWs.requirementAnalysis : null;

      if (module === 'requirements') {
        setRunningNotice('Extracting requirements, detecting contradictions, and classifying findings.');
        const res = await runRequirementAnalysis(text);
        nextWs = {
          ...nextWs,
          title: res.projectTitle || generateAuditTitleFromText(text),
          requirementAnalysis: res,
          sources: { ...nextWs.sources, requirements: text },
        };
      } else {
        if (!authoritativeAnalysis) {
          setRunningNotice(
            'Running Requirement Analysis first so this section inherits confirmed requirements and conflicts...'
          );
          const reqRes = await runRequirementAnalysis(text);
          authoritativeAnalysis = reqRes;
          nextWs = {
            ...nextWs,
            title: reqRes.projectTitle || generateAuditTitleFromText(text),
            requirementAnalysis: reqRes,
            sources: { ...nextWs.sources, requirements: text },
          };
          delete nextWs.failedForText.requirements;
        }

        const revId = authoritativeAnalysis.revisionId;

        if (module === 'edge-cases') {
          setRunningNotice('Generating edge cases grounded in the authoritative Requirement Analysis...');
          const res = await runEdgeCaseDetection(text, authoritativeAnalysis);
          nextWs = {
            ...nextWs,
            edgeCases: res.edgeCases,
            sources: { ...nextWs.sources, edgeCases: text },
            upstreamRevisions: { ...nextWs.upstreamRevisions, edgeCases: revId },
          };
        } else if (module === 'user-stories') {
          setRunningNotice('Generating user stories aligned with Requirement Analysis statuses...');
          const res = await runUserStoryGeneration(text, authoritativeAnalysis);
          nextWs = {
            ...nextWs,
            userStories: res.userStories,
            sources: { ...nextWs.sources, userStories: text },
            upstreamRevisions: { ...nextWs.upstreamRevisions, userStories: revId },
          };
        } else if (module === 'test-cases') {
          setRunningNotice('Generating traceable test cases aligned with upstream requirements and statuses...');
          const edgeSynced =
            nextWs.sources.edgeCases?.trim() === text &&
            (!revId || nextWs.upstreamRevisions.edgeCases === revId);
          const storySynced =
            nextWs.sources.userStories?.trim() === text &&
            (!revId || nextWs.upstreamRevisions.userStories === revId);

          const res = await runTestCaseGeneration(
            text,
            authoritativeAnalysis,
            edgeSynced ? nextWs.edgeCases : undefined,
            storySynced ? nextWs.userStories : undefined
          );
          nextWs = {
            ...nextWs,
            testCases: res.testCases,
            sources: { ...nextWs.sources, testCases: text },
            upstreamRevisions: { ...nextWs.upstreamRevisions, testCases: revId },
          };
        }
      }

      const savedId = commitHistorySnapshot(nextWs, text);
      setWorkspace({ ...nextWs, sourceHistoryId: savedId });
      setActiveSection(module);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Analysis request failed. Please try again.';
      setSectionError(module, message);
      setWorkspace((prev) => ({
        ...prev,
        failedForText: {
          ...prev.failedForText,
          [module]: text,
        },
      }));
      setActiveSection(module);
    } finally {
      setRunningModule(null);
      setRunningNotice(null);
    }
  }

  function handleRequestNewAnalysis() {
    if (isRunningFull || runningModule !== null) return;
    if (!hasAnyWorkspaceContent(workspace)) {
      setWorkspace(createEmptyWorkspace());
      setErrors({});
      setActiveSection('dashboard');
      return;
    }
    setConfirmNewOpen(true);
  }

  function handleConfirmNewAnalysis() {
    setWorkspace(createEmptyWorkspace());
    setErrors({});
    setConfirmNewOpen(false);
    setActiveSection('dashboard');
  }

  function handleOpenHistoryItem(record: AuditRecord) {
    setWorkspace(recordToWorkspace(record));
    setErrors({});
    setActiveSection('dashboard');
  }

  function handleDeleteHistoryItem(id: string) {
    setHistory((prev) => deleteAuditRecord(prev, id));
    if (workspace.sourceHistoryId === id) {
      setWorkspace((prev) => ({ ...prev, sourceHistoryId: null }));
    }
  }

  function handleExportFullJson() {
    downloadAuditJson(workspaceToRecordSnapshot(workspace));
  }

  function handleExportFullPdf() {
    const result = exportFullAuditPdf(workspaceToRecordSnapshot(workspace));
    if (!result.ok) {
      setSectionError('dashboard', result.error ?? 'No analysis results available to export.');
    }
  }

  function handleExportSectionJson(section: ModuleKey) {
    downloadSectionJson(section, workspaceToRecordSnapshot(workspace));
  }

  function handleExportSectionPdf(section: ModuleKey) {
    const isOutdated = getModuleStatus(workspace, section) === 'outdated';
    const result = exportSectionPdf(section, workspaceToRecordSnapshot(workspace), { isOutdated });
    if (!result.ok) {
      setSectionError(section, result.error ?? 'No results available to export for this section.');
    }
  }

  const isBusy = isRunningFull || runningModule !== null;
  const workspaceHasContent = hasAnyWorkspaceContent(workspace);

  return (
    <div className="min-h-screen flex bg-[#F8F9FA] text-[#0F172A]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        counts={{
          issues: workspace.requirementAnalysis?.issues.length ?? null,
          edgeCases: workspace.edgeCases?.length ?? null,
          userStories: workspace.userStories?.length ?? null,
          testCases: workspace.testCases?.length ?? null,
          history: history.length,
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#334155] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#64748B] hidden sm:inline whitespace-nowrap">
                Requirement &amp; Edge-Case Auditor
              </span>
              <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] truncate">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || !workspaceHasContent}
            onClick={handleRequestNewAnalysis}
            title="Clear current workspace and start a fresh analysis (History stays saved)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Analysis</span>
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1280px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              workspace={workspace}
              onChangeText={handleChangeRequirementsText}
              history={history}
              isRunningFull={isRunningFull}
              runningModule={runningModule}
              runningNotice={runningNotice}
              error={errors.dashboard ?? null}
              onDismissError={() => setSectionError('dashboard', null)}
              onRunFullAudit={() => void handleRunFullAudit()}
              onRunModule={(m) => void handleRunModule(m)}
              onNavigate={setActiveSection}
              onSelectHistoryItem={handleOpenHistoryItem}
              onRequestNewAnalysis={handleRequestNewAnalysis}
              onExportJson={handleExportFullJson}
              onExportPdf={handleExportFullPdf}
            />
          )}

          {activeSection === 'requirements' && (
            <RequirementAnalyzerView
              requirementsText={workspace.requirementsText}
              onChangeText={handleChangeRequirementsText}
              analysis={workspace.requirementAnalysis}
              status={getModuleStatus(workspace, 'requirements')}
              isLoading={runningModule === 'requirements' || isRunningFull}
              error={errors.requirements ?? null}
              onDismissError={() => setSectionError('requirements', null)}
              onAnalyze={() => void handleRunModule('requirements')}
              onExportPdf={() => handleExportSectionPdf('requirements')}
              onExportJson={() => handleExportSectionJson('requirements')}
            />
          )}

          {activeSection === 'edge-cases' && (
            <EdgeCasesView
              requirementsText={workspace.requirementsText}
              edgeCases={workspace.edgeCases}
              status={getModuleStatus(workspace, 'edge-cases')}
              isLoading={runningModule === 'edge-cases' || isRunningFull}
              loadingNote={runningNotice}
              error={errors['edge-cases'] ?? null}
              onDismissError={() => setSectionError('edge-cases', null)}
              onGenerate={() => void handleRunModule('edge-cases')}
              onExportPdf={() => handleExportSectionPdf('edge-cases')}
              onExportJson={() => handleExportSectionJson('edge-cases')}
            />
          )}

          {activeSection === 'user-stories' && (
            <UserStoriesView
              requirementsText={workspace.requirementsText}
              userStories={workspace.userStories}
              status={getModuleStatus(workspace, 'user-stories')}
              isLoading={runningModule === 'user-stories' || isRunningFull}
              loadingNote={runningNotice}
              error={errors['user-stories'] ?? null}
              onDismissError={() => setSectionError('user-stories', null)}
              onGenerate={() => void handleRunModule('user-stories')}
              onExportPdf={() => handleExportSectionPdf('user-stories')}
              onExportJson={() => handleExportSectionJson('user-stories')}
            />
          )}

          {activeSection === 'test-cases' && (
            <TestCasesView
              requirementsText={workspace.requirementsText}
              testCases={workspace.testCases}
              status={getModuleStatus(workspace, 'test-cases')}
              isLoading={runningModule === 'test-cases' || isRunningFull}
              loadingNote={runningNotice}
              error={errors['test-cases'] ?? null}
              onDismissError={() => setSectionError('test-cases', null)}
              onGenerate={() => void handleRunModule('test-cases')}
              onExportPdf={() => handleExportSectionPdf('test-cases')}
              onExportJson={() => handleExportSectionJson('test-cases')}
            />
          )}

          {activeSection === 'history' && (
            <HistoryView
              history={history}
              activeHistoryId={workspace.sourceHistoryId}
              onOpenRecord={handleOpenHistoryItem}
              onDeleteRecord={handleDeleteHistoryItem}
              onGoToDashboard={() => setActiveSection('dashboard')}
            />
          )}
        </main>
      </div>

      <ConfirmDialog
        open={confirmNewOpen}
        title="Start a new analysis?"
        description="This will clear the current requirements input and reset all displayed results across the workspace. Previously saved analyses in Analysis History will NOT be deleted and can be reopened anytime."
        confirmLabel="Clear & Start Fresh"
        cancelLabel="Cancel"
        onConfirm={handleConfirmNewAnalysis}
        onCancel={() => setConfirmNewOpen(false)}
      />
    </div>
  );
}
