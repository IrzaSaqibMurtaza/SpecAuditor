import { ChevronDown, ChevronUp, Download, FileDown, FileSearch, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DEFAULT_SAMPLE } from '../../data/samples';
import { formatIssueText } from '../../lib/export';
import { getRequirementBreakdown } from '../../lib/status';
import type {
  IssueKind,
  ModuleStatus,
  RequirementAnalysisResult,
  Severity,
} from '../../types/audit';
import { CopyButton } from '../ui/CopyButton';
import { ErrorNotice } from '../ui/ErrorNotice';
import { LoadingBanner } from '../ui/LoadingBanner';
import { QualityText, RequirementStatusText, SeverityText } from '../ui/SeverityLabel';
import { ModuleStatusText, OutdatedNotice } from '../ui/StatusLabel';

interface RequirementAnalyzerViewProps {
  requirementsText: string;
  onChangeText: (text: string) => void;
  analysis: RequirementAnalysisResult | null;
  status: ModuleStatus;
  isLoading: boolean;
  error: string | null;
  onDismissError: () => void;
  onAnalyze: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
}

const SEVERITY_FILTERS: Array<'All' | Severity> = ['All', 'High', 'Medium', 'Low'];
const KIND_FILTERS: Array<'All' | IssueKind> = [
  'All',
  'Inconsistency',
  'Ambiguity',
  'Missing Detail',
  'Unresolved Question',
  'Optional Recommendation',
];

export function RequirementAnalyzerView({
  requirementsText,
  onChangeText,
  analysis,
  status,
  isLoading,
  error,
  onDismissError,
  onAnalyze,
  onExportPdf,
  onExportJson,
}: RequirementAnalyzerViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'All' | Severity>('All');
  const [kindFilter, setKindFilter] = useState<'All' | IssueKind>('All');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showRequirementsList, setShowRequirementsList] = useState(true);

  const actionLabel = status === 'completed' ? 'Re-analyze Requirements' : 'Analyze Requirements';
  const breakdown = getRequirementBreakdown(analysis);

  const filteredIssues = useMemo(() => {
    if (!analysis) return [];
    return analysis.issues.filter((issue) => {
      if (severityFilter !== 'All' && issue.severity !== severityFilter) return false;
      if (kindFilter !== 'All' && issue.kind !== kindFilter) return false;
      return true;
    });
  }, [analysis, severityFilter, kindFilter]);

  function isExpanded(id: string): boolean {
    if (expandedIds[id] !== undefined) return expandedIds[id];
    return analysis ? analysis.issues.slice(0, 2).some((i) => i.id === id) : false;
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !isExpanded(id) }));
  }

  function setAllExpanded(expanded: boolean) {
    if (!analysis) return;
    const next: Record<string, boolean> = {};
    for (const issue of analysis.issues) next[issue.id] = expanded;
    setExpandedIds(next);
  }

  const allCopyText = useMemo(() => {
    if (!analysis) return '';
    return filteredIssues.map(formatIssueText).join('\n\n---\n\n');
  }, [analysis, filteredIssues]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Requirement Analyzer</h1>
            <ModuleStatusText status={status} />
          </div>
          <p className="text-sm text-[#475569]">
            Authoritative extraction of requirement IDs, statuses, contradictions, competing interpretations, and decisions needed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {analysis && (
            <>
              <CopyButton text={allCopyText} label="Copy findings" />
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
        </div>
      </div>

      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <label htmlFor="req-analyzer-input" className="text-sm font-semibold text-[#0F172A]">
            Requirements specification
          </label>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => onChangeText(DEFAULT_SAMPLE.text)}
            className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] hover:underline disabled:opacity-50 cursor-pointer"
          >
            Load sample requirement
          </button>
        </div>
        <textarea
          id="req-analyzer-input"
          value={requirementsText}
          onChange={(e) => onChangeText(e.target.value)}
          disabled={isLoading}
          rows={4}
          placeholder="Paste your feature description or software requirements here..."
          className="w-full rounded-md border border-[#CBD5E1] px-3.5 py-2.5 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 resize-y"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono tabular-nums text-[#64748B]">
            {requirementsText.trim().length.toLocaleString()} characters
          </span>
          <button
            type="button"
            onClick={onAnalyze}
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
                <FileSearch className="h-4 w-4" aria-hidden="true" />
                <span>{actionLabel}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {error && <ErrorNotice message={error} onRetry={onAnalyze} onDismiss={onDismissError} />}

      {!isLoading && status === 'outdated' && (
        <OutdatedNotice
          sectionLabel="Requirement analysis findings"
          actionLabel="Analyze Requirements"
          onRegenerate={onAnalyze}
          isBusy={isLoading}
        />
      )}

      {isLoading && (
        <LoadingBanner
          title="Analyzing submitted requirements"
          description="Extracting distinct requirement IDs, classifying statuses, detecting contradictions, and preserving unresolved decisions."
          rows={5}
        />
      )}

      {!isLoading && !analysis && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-12 text-center">
          <FileSearch className="h-8 w-8 text-[#94A3B8] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">No requirement analysis yet</h2>
          <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
            Enter a feature description above or load the sample requirement, then click Analyze Requirements.
          </p>
        </div>
      )}

      {!isLoading && analysis && (
        <>
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">{analysis.projectTitle}</h2>
                <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                  {breakdown.total} extracted ({breakdown.confirmed} confirmed
                  {breakdown.contradictory > 0 ? ` · ${breakdown.contradictory} contradictory` : ''}
                  {breakdown.ambiguousOrIncomplete > 0
                    ? ` · ${breakdown.ambiguousOrIncomplete} ambiguous/incomplete`
                    : ''}
                  {breakdown.scopeExclusions > 0 ? ` · ${breakdown.scopeExclusions} excluded` : ''}) ·{' '}
                  {analysis.issues.length} findings
                </p>
              </div>
              <QualityText value={analysis.qualityAssessment} />
            </div>

            <p className="text-sm text-[#334155] leading-relaxed">{analysis.overallSummary}</p>

            {analysis.identifiedRequirements && analysis.identifiedRequirements.length > 0 && (
              <div className="pt-3 border-t border-[#F1F5F9]">
                <button
                  type="button"
                  onClick={() => setShowRequirementsList((prev) => !prev)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] cursor-pointer"
                >
                  <span>Authoritative extracted requirements ({analysis.identifiedRequirements.length})</span>
                  {showRequirementsList ? (
                    <ChevronUp className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  )}
                </button>
                {showRequirementsList && (
                  <ul className="mt-2.5 divide-y divide-[#F1F5F9] text-xs">
                    {analysis.identifiedRequirements.map((req) => (
                      <li key={req.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
                        <div className="flex items-center gap-2 shrink-0 sm:w-44">
                          <span className="font-mono font-semibold text-[#1D4ED8]">{req.id}</span>
                          <RequirementStatusText value={req.status ?? 'Confirmed'} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[#0F172A] font-medium">
                            {req.statement}
                            {req.category && (
                              <span className="text-[#64748B] font-normal"> · {req.category}</span>
                            )}
                          </p>
                          <p className="text-[#64748B] italic mt-0.5">&ldquo;{req.sourceQuote}&rdquo;</p>
                          {req.conflictWith && req.conflictWith.length > 0 && (
                            <p className="text-[#B91C1C] font-medium mt-0.5">
                              Conflicts with {req.conflictWith.join(', ')}
                            </p>
                          )}
                          {req.statusReason && (
                            <p className="text-[#475569] mt-0.5">{req.statusReason}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {analysis.keyStrengths.length > 0 && (
              <div className="pt-3 border-t border-[#F1F5F9]">
                <p className="text-xs font-semibold text-[#0F172A] mb-1.5">What is already clear</p>
                <ul className="space-y-1 text-xs text-[#475569] list-disc pl-4">
                  {analysis.keyStrengths.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg"
                role="group"
                aria-label="Filter by severity"
              >
                {SEVERITY_FILTERS.map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      severityFilter === sev
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>

              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as 'All' | IssueKind)}
                aria-label="Filter by finding type"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {KIND_FILTERS.map((k) => (
                  <option key={k} value={k}>
                    {k === 'All' ? 'All finding types' : k}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="text-[#64748B] tabular-nums">
                Showing {filteredIssues.length} of {analysis.issues.length}
              </span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <button
                type="button"
                onClick={() => setAllExpanded(true)}
                className="text-[#475569] hover:text-[#0F172A] font-medium cursor-pointer"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => setAllExpanded(false)}
                className="text-[#475569] hover:text-[#0F172A] font-medium cursor-pointer"
              >
                Collapse all
              </button>
            </div>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center text-sm text-[#64748B]">
              No findings match your current filters. Try switching back to All.
            </div>
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
              {filteredIssues.map((issue) => {
                const open = isExpanded(issue.id);
                const refs = issue.requirementRefs?.length
                  ? issue.requirementRefs.join(', ')
                  : issue.confirmedRequirementRef;
                return (
                  <article key={issue.id} className="transition-colors">
                    <div
                      onClick={() => toggleExpand(issue.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleExpand(issue.id);
                        }
                      }}
                      aria-expanded={open}
                      className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] mb-1">
                          <span className="font-mono tabular-nums font-medium text-[#475569]">
                            {issue.id}
                          </span>
                          {refs && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#1D4ED8] font-medium">
                                Ref {refs}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{issue.kind}</span>
                          <span aria-hidden="true">·</span>
                          <SeverityText value={issue.severity} suffix="severity" />
                          {issue.requiresConfirmation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#B45309]">Requires confirmation</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-[15px] font-semibold text-[#0F172A]">{issue.title}</h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <CopyButton text={formatIssueText(issue)} compact />
                        {open ? (
                          <ChevronUp className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                        )}
                      </div>
                    </div>

                    {open && (
                      <div className="px-5 pb-5 pt-1 space-y-3.5 text-sm border-t border-[#F1F5F9]">
                        <div className="pt-2">
                          <p className="text-xs font-semibold text-[#64748B] mb-1">
                            Relevant requirement text
                          </p>
                          <p className="text-[#334155] italic bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-3.5 py-2.5">
                            &ldquo;{issue.relevantText}&rdquo;
                          </p>
                        </div>

                        {(issue.whatIsStated || issue.whatIsUnclear) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {issue.whatIsStated && (
                              <div>
                                <p className="text-xs font-semibold text-[#15803D] mb-1">
                                  Explicitly stated
                                </p>
                                <p className="text-[#1E293B] leading-relaxed">{issue.whatIsStated}</p>
                              </div>
                            )}
                            {issue.whatIsUnclear && (
                              <div>
                                <p className="text-xs font-semibold text-[#B45309] mb-1">
                                  What remains unclear
                                </p>
                                <p className="text-[#1E293B] leading-relaxed">{issue.whatIsUnclear}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {issue.competingInterpretations && issue.competingInterpretations.length > 0 && (
                          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
                            <p className="text-xs font-semibold text-[#991B1B] mb-1">
                              Competing interpretations preserved (unresolved)
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-sm text-[#7F1D1D]">
                              {issue.competingInterpretations.map((alt, i) => (
                                <li key={i}>{alt}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs font-semibold text-[#64748B] mb-1">
                              Issue description
                            </p>
                            <p className="text-[#1E293B] leading-relaxed">{issue.description}</p>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#64748B] mb-1">
                              Why it matters
                            </p>
                            <p className="text-[#1E293B] leading-relaxed">{issue.whyItMatters}</p>
                          </div>
                        </div>

                        {issue.decisionNeeded && (
                          <div>
                            <p className="text-xs font-semibold text-[#B91C1C] mb-1">
                              Decision needed
                            </p>
                            <p className="text-[#0F172A] leading-relaxed">{issue.decisionNeeded}</p>
                          </div>
                        )}

                        <div>
                          <p className="text-xs font-semibold text-[#1D4ED8] mb-1">
                            Suggested clarification
                          </p>
                          <p className="text-[#0F172A] leading-relaxed">
                            {issue.suggestedImprovement}
                          </p>
                        </div>

                        {issue.proposedDefault && (
                          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-3.5 py-2.5">
                            <p className="text-xs font-semibold text-[#92400E] mb-0.5">
                              Proposed Default (Requires Confirmation)
                            </p>
                            <p className="text-sm text-[#78350F] leading-relaxed">
                              {issue.proposedDefault}
                            </p>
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
