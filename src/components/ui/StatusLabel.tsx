import { AlertCircle, CheckCircle2, Clock, MinusCircle } from 'lucide-react';
import { MODULE_STATUS_META } from '../../lib/status';
import type { ModuleStatus } from '../../types/audit';

export function ModuleStatusText({ status }: { status: ModuleStatus }) {
  const meta = MODULE_STATUS_META[status];
  const Icon =
    status === 'completed'
      ? CheckCircle2
      : status === 'outdated'
        ? Clock
        : status === 'failed'
          ? AlertCircle
          : MinusCircle;

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${meta.colorClass}`}
      title={meta.description}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function OutdatedNotice({
  sectionLabel,
  actionLabel,
  onRegenerate,
  isBusy,
}: {
  sectionLabel: string;
  actionLabel: string;
  onRegenerate: () => void;
  isBusy: boolean;
}) {
  return (
    <div
      className="border border-[#FDE68A] bg-[#FFFBEB] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      role="status"
    >
      <div className="flex items-start gap-2.5 text-sm text-[#78350F]">
        <Clock className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Outdated results:</strong> These {sectionLabel.toLowerCase()} were generated from
          earlier requirements and do not reflect your current input yet.
        </p>
      </div>
      <button
        type="button"
        disabled={isBusy}
        onClick={onRegenerate}
        className="px-3 py-1.5 text-xs font-semibold text-[#92400E] bg-white border border-[#FCD34D] rounded-md hover:bg-[#FEF3C7] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
      >
        {actionLabel}
      </button>
    </div>
  );
}
