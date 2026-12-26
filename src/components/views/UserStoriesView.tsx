import { BookOpenCheck, Download, FileDown, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatUserStoryText } from '../../lib/export';
import type { ModuleStatus, Severity, StoryBasis, UserStory } from '../../types/audit';
import { CopyButton } from '../ui/CopyButton';
import { ErrorNotice } from '../ui/ErrorNotice';
import { LoadingBanner } from '../ui/LoadingBanner';
import { BasisText, SeverityText } from '../ui/SeverityLabel';
import { ModuleStatusText, OutdatedNotice } from '../ui/StatusLabel';

interface UserStoriesViewProps {
  requirementsText: string;
  userStories: UserStory[] | null;
  status: ModuleStatus;
  isLoading: boolean;
  loadingNote?: string | null;
  error: string | null;
  onDismissError: () => void;
  onGenerate: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
}

const PRIORITY_FILTERS: Array<'All' | Severity> = ['All', 'High', 'Medium', 'Low'];
const BASIS_FILTERS: Array<'All' | StoryBasis> = [
  'All',
  'Confirmed Requirement',
  'Implied Flow',
  'Needs Clarification',
  'Depends on Assumption',
  'Blocked by Contradiction',
];

export function UserStoriesView({
  requirementsText,
  userStories,
  status,
  isLoading,
  loadingNote,
  error,
  onDismissError,
  onGenerate,
  onExportPdf,
  onExportJson,
}: UserStoriesViewProps) {
  const [priorityFilter, setPriorityFilter] = useState<'All' | Severity>('All');
  const [basisFilter, setBasisFilter] = useState<'All' | StoryBasis>('All');

  const actionLabel = status === 'completed' ? 'Re-analyze User Stories' : 'Analyze User Stories';

  const filteredStories = useMemo(() => {
    if (!userStories) return [];
    return userStories.filter((s) => {
      if (priorityFilter !== 'All' && s.priority !== priorityFilter) return false;
      const basis = s.basis ?? 'Confirmed Requirement';
      if (basisFilter !== 'All' && basis !== basisFilter) return false;
      return true;
    });
  }, [userStories, priorityFilter, basisFilter]);

  const allCopyText = useMemo(
    () => filteredStories.map(formatUserStoryText).join('\n\n---\n\n'),
    [filteredStories]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">User Stories</h1>
            <ModuleStatusText status={status} />
          </div>
          <p className="text-sm text-[#475569]">
            Focused, traceable user stories preserving upstream requirement statuses and unresolved conflicts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {userStories && filteredStories.length > 0 && (
            <CopyButton text={allCopyText} label="Copy all" />
          )}
          {userStories && (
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
                <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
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
          sectionLabel="User stories"
          actionLabel="Analyze User Stories"
          onRegenerate={onGenerate}
          isBusy={isLoading}
        />
      )}

      {isLoading && (
        <LoadingBanner
          title="Generating user stories and acceptance criteria"
          description={
            loadingNote ??
            'Preserving Requirement Analysis classifications across focused user stories and testable Given-When-Then criteria.'
          }
          rows={4}
        />
      )}

      {!isLoading && !userStories && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-12 text-center">
          <BookOpenCheck className="h-8 w-8 text-[#94A3B8] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">No user stories generated yet</h2>
          <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
            Click Analyze User Stories to create grounded stories and testable acceptance criteria from your authoritative Requirement Analysis.
          </p>
        </div>
      )}

      {!isLoading && userStories && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg"
                role="group"
                aria-label="Filter stories by priority"
              >
                {PRIORITY_FILTERS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriorityFilter(p)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      priorityFilter === p
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <select
                value={basisFilter}
                onChange={(e) => setBasisFilter(e.target.value as 'All' | StoryBasis)}
                aria-label="Filter stories by basis"
                className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {BASIS_FILTERS.map((b) => (
                  <option key={b} value={b}>
                    {b === 'All' ? 'All basis statuses' : b}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-xs text-[#64748B] tabular-nums">
              Showing {filteredStories.length} of {userStories.length} stories
            </span>
          </div>

          {filteredStories.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center text-sm text-[#64748B]">
              No user stories match the selected filters.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredStories.map((story) => {
                const basis = story.basis ?? 'Confirmed Requirement';
                return (
                  <article
                    key={story.id}
                    className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                          <span className="font-mono tabular-nums font-medium text-[#475569]">
                            {story.id}
                          </span>
                          {story.requirementRefs && story.requirementRefs.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#1D4ED8] font-medium">
                                Ref {story.requirementRefs.join(', ')}
                              </span>
                            </>
                          )}
                          {story.findingRefs && story.findingRefs.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#475569]">
                                {story.findingRefs.join(', ')}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <BasisText value={basis} />
                          <span aria-hidden="true">·</span>
                          <span>Actor: {story.role}</span>
                          <span aria-hidden="true">·</span>
                          <SeverityText value={story.priority} suffix="priority" />
                        </div>
                        <h2 className="text-base font-semibold text-[#0F172A] leading-snug">
                          {story.storyText}
                        </h2>
                      </div>

                      <CopyButton text={formatUserStoryText(story)} compact />
                    </div>

                    {story.decisionNeeded && (
                      <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3.5 py-2 text-xs text-[#7F1D1D]">
                        <strong>Decision needed:</strong> {story.decisionNeeded}
                      </div>
                    )}

                    {story.assumptionNote && (
                      <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-3.5 py-2 text-xs text-[#78350F]">
                        <strong>Clarification note:</strong> {story.assumptionNote}
                      </div>
                    )}

                    <div className="border-t border-[#F1F5F9] pt-3.5">
                      <p className="text-xs font-semibold text-[#64748B] mb-2.5">
                        Acceptance criteria ({story.acceptanceCriteria.length})
                      </p>
                      <ol className="divide-y divide-[#F1F5F9]">
                        {story.acceptanceCriteria.map((ac, idx) => {
                          const acStatus =
                            ac.status ?? (ac.isAssumedDetail ? 'Depends on Assumption' : 'Confirmed');
                          const isConfirmed = acStatus === 'Confirmed';
                          return (
                            <li
                              key={idx}
                              className="py-2.5 first:pt-0 last:pb-0 text-sm text-[#1E293B] leading-relaxed"
                            >
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="font-mono tabular-nums text-xs text-[#64748B]">
                                  {String(idx + 1).padStart(2, '0')}.
                                </span>
                                <span>
                                  <span className="font-semibold text-[#0F172A]">Given</span> {ac.given},{' '}
                                  <span className="font-semibold text-[#0F172A]">When</span> {ac.when},{' '}
                                  <span className="font-semibold text-[#0F172A]">Then</span> {ac.then}
                                </span>
                              </div>
                              {!isConfirmed && (
                                <p
                                  className={`mt-1 ml-6 text-xs font-medium ${
                                    acStatus === 'Blocked by Contradiction'
                                      ? 'text-[#B91C1C]'
                                      : 'text-[#B45309]'
                                  }`}
                                >
                                  {acStatus}
                                  {ac.note ? `: ${ac.note}` : ''}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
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
