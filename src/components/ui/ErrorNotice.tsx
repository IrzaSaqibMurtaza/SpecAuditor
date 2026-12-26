import { AlertTriangle, RotateCcw, X } from 'lucide-react';

interface ErrorNoticeProps {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorNotice({ message, onRetry, onDismiss }: ErrorNoticeProps) {
  return (
    <div
      className="border border-[#FECACA] bg-[#FEF2F2] rounded-lg px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm text-[#7F1D1D]">{message}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-[#FECACA] rounded-md hover:bg-[#FEE2E2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 text-[#991B1B] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
