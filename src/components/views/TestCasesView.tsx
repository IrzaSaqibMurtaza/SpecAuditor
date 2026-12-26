import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileDown,
  Loader2,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatTestCaseText } from '../../lib/export';
import type { ModuleStatus, Severity, TestBasis, TestCase, TestType } from '../../types/audit';
import { CopyButton } from '../ui/CopyButton';
import { ErrorNotice } from '../ui/ErrorNotice';
import { LoadingBanner } from '../ui/LoadingBanner';
import { BasisText, SeverityText, TestTypeText } from '../ui/SeverityLabel';
import { ModuleStatusText, OutdatedNotice } from '../ui/StatusLabel';

interface TestCasesViewProps {
  requirementsText: string;
  testCases: TestCase[] | null;
  status: ModuleStatus;
  isLoading: boolean;
  loadingNote?: string | null;
  error: string | null;
  onDismissError: () => void;
  onGenerate: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
}

const TYPE_FILTERS: Array<'All' | TestType> = [
  'All',
  'Positive',
  'Negative',
  'Validation',
  'Boundary',
  'Failure',
];
const PRIORITY_FILTERS: Array<'All' | Severity> = ['All', 'High', 'Medium', 'Low'];
const BASIS_FILTERS: Array<'All' | TestBasis> = [
  'All',
  'Confirmed Requirement',
  'Depends on Assumption',
  'Needs Clarification',
  'Blocked by Contradiction',
];

export function TestCasesView({
  requirementsText,
  testCases,
  status,
  isLoading,
  loadingNote,
  error,
  onDismissError,
  onGenerate,
  onExportPdf,
  onExportJson,
}: TestCasesViewProps) {
  const [typeFilter, setTypeFilter] = useState<'All' | TestType>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | Severity>('All');
  const [basisFilter, setBasisFilter] = useState<'All' | TestBasis>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const actionLabel = status === 'completed' ? 'Re-analyze Test Cases' : 'Analyze Test Cases';

  const filteredTests = useMemo(() => {
    if (!testCases) return [];
    const q = searchQuery.trim().toLowerCase();
    return testCases.filter((tc) => {
      if (typeFilter !== 'All' && tc.testType !== typeFilter) return false;
      if (priorityFilter !== 'All' && tc.priority !== priorityFilter) return false;
      const basis = tc.basis ?? 'Confirmed Requirement';
      if (basisFilter !== 'All' && basis !== basisFilter) return false;
      if (q) {
        const haystack = `${tc.id} ${tc.scenario} ${tc.preconditions} ${tc.expectedResult} ${
          (tc.requirementRefs ?? []).join(' ')
        } ${tc.decisionNeeded ?? ''} ${tc.assumptionNote ?? ''} ${tc.testDataNote ?? ''} ${tc.steps.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [testCases, typeFilter, priorityFilter, basisFilter, searchQuery]);

  function isExpanded(id: string): boolean {
    if (expandedIds[id] !== undefined) return expandedIds[id];
    return testCases ? testCases[0]?.id === id : false;
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !isExpanded(id) }));
  }

  const allCopyText = useMemo(
    () => filteredTests.map(formatTestCaseText).join('\n\n---\n\n'),
    [filteredTests]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Test Cases</h1>
            <ModuleStatusText status={status} />
          </div>
          <p className="text-sm text-[#475569]">
            Traceable QA coverage preserving upstream conflicts, separating test data from system requirements, and avoiding duplicates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {testCases && filteredTests.length > 0 && (
            <CopyButton text={allCopyText} label="Copy all" />
          )}
          {testCases && (
            <>
              <button
                type="button"
                onClick={onExportJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={onExportPdf}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export PDF</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onGenerate}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                <span>{actionLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {requirementsText.trim() && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 text-xs text-[#475569]">
          <span className="font-semibold text-[#0F172A]">Current requirements: </span>
          <span className="line-clamp-2 inline">{requirementsText.trim()}</span>
        </div>
      )}

      {error && <ErrorNotice message={error} onRetry={onGenerate} onDismiss={onDismissError} />}

      {!isLoading && status === 'outdated' && (
        <OutdatedNotice
          sectionLabel="Test cases"
          actionLabel="Analyze Test Cases"
          onRegenerate={onGenerate}
          isBusy={isLoading}
        />
      )}

      {isLoading && (
        <LoadingBanner
          title="Generating traceable QA test suite"
          description={
            loadingNote ??
            'Linking test cases to authoritative requirements, edge cases, and user stories without overriding conflicts.'
          }
          rows={6}
        />
      )}

      {!isLoading && !testCases && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-12 text-center">
          <ClipboardCheck className="h-8 w-8 text-[#94A3B8] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">No test cases generated yet</h2>
          <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
            Click Analyze Test Cases to build a traceable test suite aligned with your authoritative Requirement Analysis.
          </p>
        </div>
      )}

      {!isLoading && testCases && (
        <>
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg"
                role="group"
                aria-label="Filter by test type"
              >
                {TYPE_FILTERS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === t
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <select
                value={basisFilter}
                onChange={(e) => setBasisFilter(e.target.value as 'All' | TestBasis)}
                aria-label="Filter by confirmation basis"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {BASIS_FILTERS.map((b) => (
                  <option key={b} value={b}>
                    {b === 'All' ? 'All basis statuses' : b}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'All' | Severity)}
                aria-label="Filter by priority"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {PRIORITY_FILTERS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'All' ? 'All priorities' : `${p} priority`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative flex-1 sm:w-56 sm:flex-none">
                <Search
                  className="h-3.5 w-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search test cases..."
                  aria-label="Search test cases"
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <span className="text-xs text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
                {filteredTests.length} / {testCases.length}
              </span>
            </div>
          </div>

          {filteredTests.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center text-sm text-[#64748B]">
              No test cases match your current search or filters.
            </div>
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#475569]">
                      <th className="py-3 px-4 w-24 whitespace-nowrap">ID</th>
                      <th className="py-3 px-4">Test Scenario</th>
                      <th className="py-3 px-4 w-48 whitespace-nowrap">Status / Basis</th>
                      <th className="py-3 px-4 w-24 whitespace-nowrap">Type</th>
                      <th className="py-3 px-4 w-24 whitespace-nowrap">Priority</th>
                      <th className="py-3 px-4 w-28 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredTests.map((tc) => (
                      <TestCaseRow
                        key={tc.id}
                        tc={tc}
                        open={isExpanded(tc.id)}
                        onToggle={() => toggleExpand(tc.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TestCaseRow({
  tc,
  open,
  onToggle,
}: {
  tc: TestCase;
  open: boolean;
  onToggle: () => void;
}) {
  const basis = tc.basis ?? 'Confirmed Requirement';
  const shortBasis =
    basis === 'Confirmed Requirement'
      ? 'Confirmed'
      : basis === 'Blocked by Contradiction'
        ? 'Blocked (Conflict)'
        : basis === 'Needs Clarification'
          ? 'Needs Clarification'
          : 'Assumption';

  return (
    <>
      <tr
        onClick={onToggle}
        className="hover:bg-[#F8FAFC] transition-colors cursor-pointer align-top"
      >
        <td className="py-3.5 px-4 font-mono tabular-nums text-xs font-semibold text-[#475569] whitespace-nowrap">
          {tc.id}
        </td>
        <td className="py-3.5 px-4 min-w-[240px]">
          <p className="text-sm font-medium text-[#0F172A]">{tc.scenario}</p>
          {tc.requirementRefs && tc.requirementRefs.length > 0 && (
            <p className="text-[11px] font-mono text-[#64748B] mt-0.5">
              Ref {tc.requirementRefs.join(', ')}
              {tc.relatedStoryIds?.length ? ` · ${tc.relatedStoryIds.join(', ')}` : ''}
              {tc.relatedEdgeCaseIds?.length ? ` · ${tc.relatedEdgeCaseIds.join(', ')}` : ''}
            </p>
          )}
        </td>
        <td className="py-3.5 px-4 whitespace-nowrap">
          <BasisText value={shortBasis} />
        </td>
        <td className="py-3.5 px-4 whitespace-nowrap">
          <TestTypeText value={tc.testType} />
        </td>
        <td className="py-3.5 px-4 whitespace-nowrap">
          <SeverityText value={tc.priority} />
        </td>
        <td className="py-3.5 px-4 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5">
            <CopyButton text={formatTestCaseText(tc)} compact label="Copy" />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              aria-expanded={open}
              aria-label={open ? `Collapse ${tc.id}` : `Expand ${tc.id}`}
              className="p-1 text-[#64748B] hover:text-[#0F172A] rounded cursor-pointer"
            >
              {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </td>
      </tr>
      {open && (
        <tr className="bg-[#F8FAFC]/70">
          <td colSpan={6} className="px-4 py-4 border-t border-[#F1F5F9] space-y-3">
            {tc.decisionNeeded && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2 text-xs text-[#7F1D1D]">
                <strong>Decision needed:</strong> {tc.decisionNeeded}
              </div>
            )}

            {tc.assumptionNote && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-3 py-2 text-xs text-[#78350F]">
                <strong>Status / assumption note:</strong> {tc.assumptionNote}
              </div>
            )}

            {tc.testDataNote && (
              <div className="bg-white border border-[#E2E8F0] rounded-md px-3 py-2 text-xs text-[#475569]">
                <strong className="text-[#0F172A]">Test data note (not a system requirement):</strong>{' '}
                {tc.testDataNote}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs font-semibold text-[#64748B] mb-1">Preconditions</p>
                <p className="text-[#1E293B] leading-relaxed">{tc.preconditions}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#64748B] mb-1">Test steps</p>
                <ol className="list-decimal pl-4 space-y-1 text-[#1E293B] leading-relaxed">
                  {tc.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
              <div>
                <p
                  className={`text-xs font-semibold mb-1 ${
                    basis === 'Blocked by Contradiction' ? 'text-[#B91C1C]' : 'text-[#1D4ED8]'
                  }`}
                >
                  Expected result
                </p>
                <p className="text-[#0F172A] leading-relaxed">{tc.expectedResult}</p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
