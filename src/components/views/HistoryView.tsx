import { ArrowRight, Download, FileDown, History, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { downloadAuditJson, formatRelativeDate } from '../../lib/export';
import { exportFullAuditPdf } from '../../lib/pdfExport';
import { getRequirementCount } from '../../lib/status';
import type { AuditRecord } from '../../types/audit';
import { ErrorNotice } from '../ui/ErrorNotice';
import { QualityText } from '../ui/SeverityLabel';

interface HistoryViewProps {
  history: AuditRecord[];
  activeHistoryId: string | null;
  onOpenRecord: (record: AuditRecord) => void;
  onDeleteRecord: (id: string) => void;
  onGoToDashboard: () => void;
}

export function HistoryView({
  history,
  activeHistoryId,
  onOpenRecord,
  onDeleteRecord,
  onGoToDashboard,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.requirementsText.toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  function handleExportPdf(record: AuditRecord) {
    const result = exportFullAuditPdf(record);
    if (!result.ok) {
      setExportError(result.error ?? 'Could not generate PDF for this analysis.');
    } else {
      setExportError(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Analysis History</h1>
          <p className="text-sm text-[#475569] mt-1">
            Each saved analysis preserves the exact requirements and results generated for it. Editing the workspace never alters saved history.
          </p>
        </div>

        {history.length > 0 && (
          <div className="relative sm:w-72">
            <Search
              className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search past analyses..."
              aria-label="Search past analyses"
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        )}
      </div>

      {exportError && (
        <ErrorNotice message={exportError} onDismiss={() => setExportError(null)} />
      )}

      {history.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-12 text-center">
          <History className="h-8 w-8 text-[#94A3B8] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">Your history is empty</h2>
          <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">
            Completed analyses are saved automatically so you can revisit or export them anytime.
          </p>
          <button
            type="button"
            onClick={onGoToDashboard}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors cursor-pointer"
          >
            <span>Start an analysis</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : filteredHistory.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg px-6 py-8 text-center text-sm text-[#64748B]">
          No saved analyses match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
          {filteredHistory.map((record) => {
            const isActive = record.id === activeHistoryId;
            const confirming = confirmDeleteId === record.id;
            const reqCount = record.requirementAnalysis
              ? getRequirementCount(record.requirementAnalysis)
              : 0;

            return (
              <article
                key={record.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="text-base font-semibold text-[#0F172A] truncate">
                      {record.title}
                    </h2>
                    {isActive && (
                      <span className="text-xs font-medium text-[#1D4ED8]">Loaded in workspace</span>
                    )}
                  </div>

                  <p className="text-sm text-[#475569] line-clamp-2 max-w-3xl">
                    {record.requirementsText}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] tabular-nums pt-0.5">
                    <span>{formatRelativeDate(record.updatedAt)}</span>
                    {record.requirementAnalysis && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{reqCount} reqs</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{record.requirementAnalysis?.issues.length ?? 0} issues</span>
                    <span aria-hidden="true">·</span>
                    <span>{record.edgeCases?.length ?? 0} edge cases</span>
                    <span aria-hidden="true">·</span>
                    <span>{record.userStories?.length ?? 0} stories</span>
                    <span aria-hidden="true">·</span>
                    <span>{record.testCases?.length ?? 0} test cases</span>
                    {record.requirementAnalysis && (
                      <>
                        <span aria-hidden="true">·</span>
                        <QualityText value={record.requirementAnalysis.qualityAssessment} />
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenRecord(record)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] rounded-md hover:bg-[#DBEAFE] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadAuditJson(record)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPdf(record)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PDF</span>
                  </button>

                  {confirming ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRecord(record.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(record.id)}
                      aria-label={`Delete ${record.title}`}
                      className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
