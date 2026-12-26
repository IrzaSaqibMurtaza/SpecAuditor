import {
  ArrowRight,
  BookOpenCheck,
  ClipboardCheck,
  Download,
  FileDown,
  FileSearch,
  Loader2,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { SAMPLE_REQUIREMENTS } from '../../data/samples';
import { formatRelativeDate } from '../../lib/export';
import {
  areAllModulesCompleted,
  getModuleStatus,
  getRequirementBreakdown,
  getRequirementCount,
} from '../../lib/status';
import type { AuditRecord, ModuleKey, NavSection, WorkspaceState } from '../../types/audit';
import { ErrorNotice } from '../ui/ErrorNotice';
import { LoadingBanner } from '../ui/LoadingBanner';
import { QualityText } from '../ui/SeverityLabel';
import { ModuleStatusText } from '../ui/StatusLabel';

interface DashboardViewProps {
  workspace: WorkspaceState;
  onChangeText: (text: string) => void;
  history: AuditRecord[];
  isRunningFull: boolean;
  runningModule: ModuleKey | null;
  runningNotice: string | null;
  error: string | null;
  onDismissError: () => void;
  onRunFullAudit: () => void;
  onRunModule: (module: ModuleKey) => void;
  onNavigate: (section: NavSection) => void;
  onSelectHistoryItem: (record: AuditRecord) => void;
  onRequestNewAnalysis: () => void;
  onExportJson: () => void;
  onExportPdf: () => void;
}

export function DashboardView({
  workspace,
  onChangeText,
  history,
  isRunningFull,
  runningModule,
  runningNotice,
  error,
  onDismissError,
  onRunFullAudit,
  onRunModule,
  onNavigate,
  onSelectHistoryItem,
  onRequestNewAnalysis,
  onExportJson,
  onExportPdf,
}: DashboardViewProps) {
  const analysis = workspace.requirementAnalysis;
  const edgeCases = workspace.edgeCases;
  const userStories = workspace.userStories;
  const testCases = workspace.testCases;

  const reqStatus = getModuleStatus(workspace, 'requirements');
  const edgeStatus = getModuleStatus(workspace, 'edge-cases');
  const storyStatus = getModuleStatus(workspace, 'user-stories');
  const testStatus = getModuleStatus(workspace, 'test-cases');
  const allCompleted = areAllModulesCompleted(workspace);
  const anyOutdated =
    reqStatus === 'outdated' ||
    edgeStatus === 'outdated' ||
    storyStatus === 'outdated' ||
    testStatus === 'outdated';
  const hasAnyResults = Boolean(analysis || edgeCases || userStories || testCases);

  const charCount = workspace.requirementsText.trim().length;
  const isBusy = isRunningFull || runningModule !== null;
  const breakdown = getRequirementBreakdown(analysis);

  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] leading-tight">
            Audit requirements before code gets written
          </h1>
          <p className="text-[15px] text-[#475569] mt-2 leading-relaxed">
            Requirement Analysis acts as the authoritative source for extracted requirements, conflicts,
            and unresolved decisions across Edge Cases, User Stories, and Test Cases.
          </p>
        </div>

        {hasAnyResults && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              <span>Export PDF</span>
            </button>
          </div>
        )}
      </section>

      {error && <ErrorNotice message={error} onRetry={onRunFullAudit} onDismiss={onDismissError} />}

      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <label htmlFor="dashboard-requirements" className="text-sm font-semibold text-[#0F172A]">
            Feature description or software requirements
          </label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-[#64748B]">Try sample:</span>
            {SAMPLE_REQUIREMENTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isBusy}
                onClick={() => onChangeText(sample.text)}
                className="text-[#1D4ED8] hover:text-[#1E40AF] hover:underline font-medium disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {sample.domain}
              </button>
            ))}
          </div>
        </div>

        <textarea
          id="dashboard-requirements"
          value={workspace.requirementsText}
          onChange={(e) => onChangeText(e.target.value)}
          disabled={isBusy}
          rows={6}
          placeholder="Describe what users should be able to do, any rules or constraints, and explicit scope exclusions..."
          className="w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3.5 py-3 text-[15px] leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 disabled:bg-[#F8F9FA] resize-y"
        />

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
            <span className="font-mono tabular-nums">{charCount.toLocaleString()} / 15,000 chars</span>
            {(workspace.requirementsText.length > 0 || hasAnyResults) && !isBusy && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onRequestNewAnalysis}
                  className="inline-flex items-center gap-1 text-[#475569] hover:text-[#0F172A] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Analysis</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onRunFullAudit}
            disabled={isBusy}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunningFull ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Running Authoritative Audit...</span>
              </>
            ) : (
              <>
                <FileSearch className="h-4 w-4" aria-hidden="true" />
                <span>
                  {allCompleted ? 'Re-analyze Requirements' : 'Analyze Requirements'}
                </span>
              </>
            )}
          </button>
        </div>
      </section>

      {isRunningFull && (
        <LoadingBanner
          title="Running connected 3-stage audit pipeline"
          description={
            runningNotice ??
            'Running Requirement Analysis first, then propagating extracted IDs, contradictions, and unresolved decisions to Edge Cases, User Stories, and Test Cases.'
          }
          rows={5}
        />
      )}

      <section aria-label="Analysis summary">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#0F172A]">
              {hasAnyResults && workspace.title
                ? `Summary: ${workspace.title}`
                : 'Current Workspace Summary'}
            </h2>
            {anyOutdated && (
              <span className="text-xs font-medium text-[#B45309]">
                One or more sections are outdated relative to the current requirements or Requirement Analysis
              </span>
            )}
          </div>
          {analysis && (
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <span>Quality status:</span>
              <QualityText value={analysis.qualityAssessment} />
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]">
          <div className="p-4">
            <p className="text-xs text-[#64748B]">Requirements Extracted</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {analysis ? breakdown.total : '—'}
            </p>
            {analysis && (
              <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                {breakdown.confirmed} confirmed
                {breakdown.contradictory > 0 ? ` · ${breakdown.contradictory} conflict` : ''}
                {breakdown.ambiguousOrIncomplete > 0
                  ? ` · ${breakdown.ambiguousOrIncomplete} unclear`
                  : ''}
              </p>
            )}
            {reqStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#64748B]">Findings Identified</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {analysis ? analysis.issues.length : '—'}
            </p>
            {reqStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#64748B]">Edge Cases</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {edgeCases ? edgeCases.length : '—'}
            </p>
            {edgeStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#64748B]">User Stories</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {userStories ? userStories.length : '—'}
            </p>
            {storyStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#64748B]">Test Cases</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {testCases ? testCases.length : '—'}
            </p>
            {testStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#64748B]">Quality Assessment</p>
            <div className="mt-2">
              {analysis ? (
                <QualityText value={analysis.qualityAssessment} />
              ) : (
                <span className="text-sm font-medium text-[#94A3B8]">Not Run</span>
              )}
            </div>
            {reqStatus === 'outdated' && (
              <p className="text-[11px] font-medium text-[#B45309] mt-0.5">Outdated</p>
            )}
          </div>
        </div>

        {analysis?.overallSummary && (
          <p className="text-sm text-[#334155] mt-3 leading-relaxed max-w-4xl">
            {analysis.overallSummary}
          </p>
        )}
      </section>

      <section>
        <h2 className="text-base font-semibold text-[#0F172A] mb-3">Individual Analysis Tools</h2>
        <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
          {[
            {
              id: 'requirements' as const,
              title: 'Requirement Analyzer',
              desc: 'Authoritative source for requirement IDs, conflicts, ambiguities, and scope exclusions.',
              count: analysis ? `${breakdown.total} reqs · ${analysis.issues.length} findings` : 'No results yet',
              status: reqStatus,
              Icon: FileSearch,
            },
            {
              id: 'edge-cases' as const,
              title: 'Edge Cases',
              desc: 'Linked scenarios preserving confirmed vs proposed behavior and unresolved conflicts.',
              count: edgeCases ? `${edgeCases.length} scenarios` : 'No results yet',
              status: edgeStatus,
              Icon: ShieldAlert,
            },
            {
              id: 'user-stories' as const,
              title: 'User Stories',
              desc: 'Focused stories inheriting conflict blocks and clarification flags from upstream.',
              count: userStories ? `${userStories.length} stories` : 'No results yet',
              status: storyStatus,
              Icon: BookOpenCheck,
            },
            {
              id: 'test-cases' as const,
              title: 'Test Cases',
              desc: 'Traceable test coverage separating confirmed behavior, assumptions, and blocked tests.',
              count: testCases ? `${testCases.length} test cases` : 'No results yet',
              status: testStatus,
              Icon: ClipboardCheck,
            },
          ].map(({ id, title, desc, count, status, Icon }) => {
            const moduleBusy = runningModule === id;
            const hasData = status === 'completed' || status === 'outdated';

            return (
              <div key={id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <ModuleStatusText status={status} />
                  </div>
                  <div className="flex items-center gap-2 text-[#0F172A]">
                    <Icon className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                    <h3 className="text-sm font-semibold">{title}</h3>
                  </div>
                  <p className="text-xs text-[#475569] mt-2 leading-relaxed">{desc}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F1F5F9]">
                  <span className="text-xs font-mono tabular-nums text-[#64748B]">{count}</span>
                  <div className="flex items-center gap-2.5">
                    {status === 'outdated' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(id)}
                        className="text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        View old
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => (status === 'completed' ? onNavigate(id) : onRunModule(id))}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {moduleBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Running...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {status === 'completed'
                              ? 'View results'
                              : status === 'failed'
                                ? 'Retry'
                                : hasData
                                  ? 'Analyze'
                                  : 'Analyze'}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Recent Analysis History</h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all ({history.length})
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center">
            <p className="text-sm font-medium text-[#334155]">No saved analyses yet</p>
            <p className="text-xs text-[#64748B] mt-1">
              Run your first requirement audit above and it will be saved here automatically.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
            {history.slice(0, 5).map((item) => {
              const itemReqCount = item.requirementAnalysis
                ? getRequirementCount(item.requirementAnalysis)
                : 0;
              return (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] truncate">{item.title}</p>
                    <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                      {formatRelativeDate(item.updatedAt)}
                      {item.requirementAnalysis && (
                        <>
                          {' · '}
                          <span>{itemReqCount} reqs</span>
                          {' · '}
                          <span>{item.requirementAnalysis.issues.length} findings</span>
                          {' · '}
                          <span>{item.requirementAnalysis.qualityAssessment}</span>
                        </>
                      )}
                      {item.edgeCases && (
                        <>
                          {' · '}
                          <span>{item.edgeCases.length} edge cases</span>
                        </>
                      )}
                      {item.testCases && (
                        <>
                          {' · '}
                          <span>{item.testCases.length} test cases</span>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectHistoryItem(item)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    <span>Open report</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
