import { Loader2 } from 'lucide-react';

interface LoadingBannerProps {
  title: string;
  description: string;
  rows?: number;
}

export function LoadingBanner({ title, description, rows = 4 }: LoadingBannerProps) {
  return (
    <div
      className="border border-[#E2E8F0] bg-white rounded-lg p-6"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3 mb-5">
        <Loader2 className="h-5 w-5 text-[#1D4ED8] animate-spin shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
          <p className="text-sm text-[#475569] mt-0.5">{description}</p>
        </div>
      </div>

      <div className="divide-y divide-[#F1F5F9]" aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="py-3.5 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-3.5 bg-[#E2E8F0] rounded w-2/5 animate-pulse" />
              <div className="h-3 bg-[#F1F5F9] rounded w-3/4 animate-pulse" />
            </div>
            <div className="h-3.5 bg-[#E2E8F0] rounded w-16 animate-pulse shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
