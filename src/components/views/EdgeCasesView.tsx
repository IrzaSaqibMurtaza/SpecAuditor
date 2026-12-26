import { ChevronDown, ChevronUp, Download, FileDown, Loader2, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatEdgeCaseText } from '../../lib/export';
import { getEdgeCaseImportance } from '../../lib/status';
import type {
  EdgeCase,
  EdgeCaseBasis,
  EdgeCaseImportance,
  ModuleStatus,
  Severity,
} from '../../types/audit';
import { CopyButton } from '../ui/CopyButton';
import { ErrorNotice } from '../ui/ErrorNotice';
import { LoadingBanner } from '../ui/LoadingBanner';
import { BasisText, ImportanceText, SeverityText } from '../ui/SeverityLabel';
import { ModuleStatusText, OutdatedNotice } from '../ui/StatusLabel';

interface EdgeCasesViewProps {
  requirementsText: string;
  edgeCases: EdgeCase[] | null;
  status: ModuleStatus;
  isLoading: boolean;
  loadingNote?: string | null;
  error: string | null;
  onDismissError: () => void;
  onGenerate: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
}

const IMPORTANCE_FILTERS: Array<'All' | EdgeCaseImportance> = [
  'All',
  'Essential',
  'Important',
  'Advanced / Optional',
];
const BASIS_FILTERS: Array<'All' | EdgeCaseBasis> = [
  'All',
  'Confirmed Requirement',
  'Proposed Behavior',
  'Needs Clarification',
  'Blocked by Contradiction',
];
const PRIORITY_FILTERS: Array<'All' | Severity> = ['All', 'High', 'Medium', 'Low'];

export function EdgeCasesView({
  requirementsText,
  edgeCases,
  status,
  isLoading,
  loadingNote,
  error,
  onDismissError,
  onGenerate,
  onExportPdf,
  onExportJson,
}: EdgeCasesViewProps) {
  const [importanceFilter, setImportanceFilter] = useState<'All' | EdgeCaseImportance>('All');
  const [basisFilter, setBasisFilter] = useState<'All' | EdgeCaseBasis>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | Severity>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const actionLabel = status === 'completed' ? 'Re-analyze Edge Cases' : 'Analyze Edge Cases';

  const categories = useMemo(() => {
    if (!edgeCases) return [];
    return Array.from(new Set(edgeCases.map((e) => e.category))).sort();
  }, [edgeCases]);

  const importanceCounts = useMemo(() => {
    const counts = { Essential: 0, Important: 0, 'Advanced / Optional': 0 };
    if (!edgeCases) return counts;
    for (const ec of edgeCases) counts[getEdgeCaseImportance(ec)] += 1;
    return counts;
  }, [edgeCases]);

  const filteredCases = useMemo(() => {
    if (!edgeCases) return [];
    return edgeCases.filter((ec) => {
      if (importanceFilter !== 'All' && getEdgeCaseImportance(ec) !== importanceFilter) return false;
      const basis = ec.basis ?? 'Confirmed Requirement';
      if (basisFilter !== 'All' && basis !== basisFilter) return false;
      if (priorityFilter !== 'All' && ec.priority !== priorityFilter) return false;
      if (categoryFilter !== 'All' && ec.category !== categoryFilter) return false;
      return true;
    });
  }, [edgeCases, importanceFilter, basisFilter, priorityFilter, categoryFilter]);

  function isExpanded(id: string): boolean {
    if (expandedIds[id] !== undefined) return expandedIds[id];
    return edgeCases ? edgeCases.slice(0, 3).some((e) => e.id === id) : false;
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !isExpanded(id) }));
  }

  const allCopyText = useMemo(
    () => filteredCases.map(formatEdgeCaseText).join('\n\n---\n\n'),
    [filteredCases]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Edge Cases</h1>
            <ModuleStatusText status={status} />
          </div>
          <p className="text-sm text-[#475569]">
            Traceable failure scenarios distinguishing confirmed vs proposed behavior and preserving upstream conflicts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {edgeCases && filteredCases.length > 0 && (
            <CopyButton text={allCopyText} label="Copy all" />
          )}
          {edgeCases && (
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
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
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
          sectionLabel="Edge case scenarios"
          actionLabel="Analyze Edge Cases"
          onRegenerate={onGenerate}
          isBusy={isLoading}
        />
      )}

      {isLoading && (
        <LoadingBanner
          title="Analyzing edge cases"
          description={
            loadingNote ??
            'Linking edge cases directly to confirmed, ambiguous, or contradictory upstream requirements.'
          }
          rows={5}
        />
      )}

      {!isLoading && !edgeCases && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-12 text-center">
          <ShieldAlert className="h-8 w-8 text-[#94A3B8] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">No edge cases generated yet</h2>
          <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
            Click Analyze Edge Cases to generate scenarios grounded in your authoritative Requirement Analysis.
          </p>
        </div>
      )}

      {!isLoading && edgeCases && (
        <>
          <div className="bg-white border border-[#E2E8F0] rounded-lg px-5 py-3.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#475569]">
            <span>
              <strong className="text-[#B91C1C]">Essential ({importanceCounts.Essential})</strong>:
              Core failures, data loss, or incorrect results.
            </span>
            <span>
              <strong className="text-[#B45309]">Important ({importanceCounts.Important})</strong>:
              Relevant for normal implementation.
            </span>
            <span>
              <strong className="text-[#475569]">
                Advanced / Optional ({importanceCounts['Advanced / Optional']})
              </strong>
              : Optional for an initial version.
            </span>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg"
                role="group"
                aria-label="Filter by importance"
              >
                {IMPORTANCE_FILTERS.map((imp) => (
                  <button
                    key={imp}
                    type="button"
                    onClick={() => setImportanceFilter(imp)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      importanceFilter === imp
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {imp}
                  </button>
                ))}
              </div>

              <select
                value={basisFilter}
                onChange={(e) => setBasisFilter(e.target.value as 'All' | EdgeCaseBasis)}
                aria-label="Filter by basis"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {BASIS_FILTERS.map((b) => (
                  <option key={b} value={b}>
                    {b === 'All' ? 'All basis statuses' : b}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="All">All categories ({categories.length})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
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

            <span className="text-xs text-[#64748B] tabular-nums">
              Showing {filteredCases.length} of {edgeCases.length} scenarios
            </span>
          </div>

          {filteredCases.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center text-sm text-[#64748B]">
              No edge cases match the selected filters.
            </div>
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
              {filteredCases.map((ec) => {
                const open = isExpanded(ec.id);
                const importance = getEdgeCaseImportance(ec);
                const basis = ec.basis ?? 'Confirmed Requirement';
                return (
                  <article key={ec.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleExpand(ec.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleExpand(ec.id);
                        }
                      }}
                      aria-expanded={open}
                      className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] mb-1">
                          <span className="font-mono tabular-nums font-medium text-[#475569]">
                            {ec.id}
                          </span>
                          {ec.requirementRefs && ec.requirementRefs.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#1D4ED8] font-medium">
                                Ref {ec.requirementRefs.join(', ')}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <BasisText value={basis} />
                          <span aria-hidden="true">·</span>
                          <ImportanceText value={importance} />
                          <span aria-hidden="true">·</span>
                          <span>{ec.category}</span>
                          <span aria-hidden="true">·</span>
                          <SeverityText value={ec.priority} suffix="priority" />
                        </div>
                        <h3 className="text-[15px] font-semibold text-[#0F172A]">{ec.title}</h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <CopyButton text={formatEdgeCaseText(ec)} compact />
                        {open ? (
                          <ChevronUp className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                        )}
                      </div>
                    </div>

                    {open && (
                      <div className="px-5 pb-5 pt-2 space-y-3.5 text-sm border-t border-[#F1F5F9]">
                        {(ec.findingRefs?.length || ec.importanceReason || ec.triggerCondition) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                            {ec.triggerCondition && (
                              <div>
                                <p className="font-semibold text-[#64748B] mb-0.5">
                                  Trigger condition
                                </p>
                                <p className="text-[#334155]">{ec.triggerCondition}</p>
                              </div>
                            )}
                            {ec.importanceReason && (
                              <div>
                                <p className="font-semibold text-[#64748B] mb-0.5">
                                  Why classified as {importance}
                                </p>
                                <p className="text-[#334155]">{ec.importanceReason}</p>
                              </div>
                            )}
                            {ec.findingRefs && ec.findingRefs.length > 0 && (
                              <div>
                                <p className="font-semibold text-[#64748B] mb-0.5">
                                  Related findings
                                </p>
                                <p className="font-mono text-[#475569]">
                                  {ec.findingRefs.join(', ')}
                                </p>
                              </div>
                            )}
                            {ec.whyItMatters && (
                              <div>
                                <p className="font-semibold text-[#64748B] mb-0.5">
                                  Why it matters
                                </p>
                                <p className="text-[#334155]">{ec.whyItMatters}</p>
                              </div>
                            )}
                          </div>
                        )}

                        <div>
                          <p className="text-xs font-semibold text-[#64748B] mb-1">
                            Failure scenario
                          </p>
                          <p className="text-[#1E293B] leading-relaxed">{ec.description}</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {ec.confirmedExpectedBehavior && (
                            <div>
                              <p className="text-xs font-semibold text-[#15803D] mb-1">
                                Confirmed expected behavior
                              </p>
                              <p className="text-[#0F172A] leading-relaxed">
                                {ec.confirmedExpectedBehavior}
                              </p>
                            </div>
                          )}
                          {ec.proposedBehavior && (
                            <div>
                              <p className="text-xs font-semibold text-[#B45309] mb-1">
                                Proposed behavior (not confirmed)
                              </p>
                              <p className="text-[#0F172A] leading-relaxed">
                                {ec.proposedBehavior}
                              </p>
                            </div>
                          )}
                          {!ec.confirmedExpectedBehavior && !ec.proposedBehavior && (
                            <div>
                              <p className="text-xs font-semibold text-[#1D4ED8] mb-1">
                                Expected behavior
                              </p>
                              <p className="text-[#0F172A] leading-relaxed">
                                {ec.expectedBehavior}
                              </p>
                            </div>
                          )}
                        </div>

                        {ec.decisionNeeded && (
                          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2 text-xs text-[#7F1D1D]">
                            <strong>Decision needed:</strong> {ec.decisionNeeded}
                          </div>
                        )}

                        {ec.assumptionNote && (
                          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-3.5 py-2 text-xs text-[#78350F]">
                            <strong>Status / assumption note:</strong> {ec.assumptionNote}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
