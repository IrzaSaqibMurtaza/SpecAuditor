import { AlertCircle, AlertTriangle, Ban, CheckCircle2, HelpCircle, Info } from 'lucide-react';
import type {
  EdgeCaseImportance,
  QualityLevel,
  RequirementStatus,
  Severity,
  TestType,
} from '../../types/audit';

export function SeverityText({ value, suffix = '' }: { value: Severity; suffix?: string }) {
  const config =
    value === 'High'
      ? { color: 'text-[#B91C1C]', Icon: AlertTriangle }
      : value === 'Medium'
        ? { color: 'text-[#B45309]', Icon: AlertCircle }
        : { color: 'text-[#15803D]', Icon: Info };

  const { color, Icon } = config;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {value}
        {suffix ? ` ${suffix}` : ''}
      </span>
    </span>
  );
}

export function RequirementStatusText({ value }: { value: RequirementStatus }) {
  const config =
    value === 'Confirmed'
      ? { color: 'text-[#15803D]', Icon: CheckCircle2 }
      : value === 'Contradictory'
        ? { color: 'text-[#B91C1C]', Icon: AlertTriangle }
        : value === 'Scope Exclusion'
          ? { color: 'text-[#475569]', Icon: Ban }
          : { color: 'text-[#B45309]', Icon: HelpCircle };

  const { color, Icon } = config;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}

export function BasisText({ value }: { value: string }) {
  const isBlocked = value.includes('Blocked') || value.includes('Contradiction');
  const isClarify =
    value.includes('Clarification') || value.includes('Assumption') || value.includes('Proposed');
  const isConfirmed = value.includes('Confirmed');

  const color = isBlocked
    ? 'text-[#B91C1C]'
    : isClarify
      ? 'text-[#B45309]'
      : isConfirmed
        ? 'text-[#15803D]'
        : 'text-[#475569]';

  const Icon = isBlocked
    ? AlertTriangle
    : isClarify
      ? HelpCircle
      : isConfirmed
        ? CheckCircle2
        : Info;

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}

export function ImportanceText({ value }: { value: EdgeCaseImportance }) {
  const config =
    value === 'Essential'
      ? { color: 'text-[#B91C1C]', Icon: AlertTriangle }
      : value === 'Important'
        ? { color: 'text-[#B45309]', Icon: AlertCircle }
        : { color: 'text-[#475569]', Icon: Info };

  const { color, Icon } = config;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}

export function TestTypeText({ value }: { value: TestType }) {
  const color =
    value === 'Negative' || value === 'Failure'
      ? 'text-[#B91C1C]'
      : value === 'Boundary' || value === 'Validation'
        ? 'text-[#B45309]'
        : 'text-[#15803D]';
  return <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${color}`}>{value}</span>;
}

export function QualityText({ value }: { value: QualityLevel }) {
  const config =
    value === 'Strong'
      ? { color: 'text-[#15803D]', Icon: CheckCircle2 }
      : value === 'Needs Refinement'
        ? { color: 'text-[#B45309]', Icon: AlertCircle }
        : { color: 'text-[#B91C1C]', Icon: AlertTriangle };

  const { color, Icon } = config;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap shrink-0 ${color}`}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}
