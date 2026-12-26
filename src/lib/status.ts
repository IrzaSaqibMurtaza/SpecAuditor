import type {
  AuditRecord,
  EdgeCase,
  EdgeCaseImportance,
  ModuleKey,
  ModuleStatus,
  RequirementAnalysisResult,
  WorkspaceState,
} from '../types/audit';

export interface RequirementBreakdown {
  total: number;
  confirmed: number;
  contradictory: number;
  ambiguousOrIncomplete: number;
  scopeExclusions: number;
}

export function getRequirementCount(analysis: RequirementAnalysisResult | null): number {
  if (!analysis) return 0;
  if (Array.isArray(analysis.identifiedRequirements) && analysis.identifiedRequirements.length > 0) {
    return analysis.identifiedRequirements.length;
  }
  return analysis.requirementCount;
}

export function getRequirementBreakdown(
  analysis: RequirementAnalysisResult | null
): RequirementBreakdown {
  if (!analysis) {
    return { total: 0, confirmed: 0, contradictory: 0, ambiguousOrIncomplete: 0, scopeExclusions: 0 };
  }
  const list = analysis.identifiedRequirements ?? [];
  if (list.length === 0) {
    return {
      total: analysis.requirementCount,
      confirmed: 0,
      contradictory: 0,
      ambiguousOrIncomplete: 0,
      scopeExclusions: 0,
    };
  }
  let confirmed = 0;
  let contradictory = 0;
  let ambiguousOrIncomplete = 0;
  let scopeExclusions = 0;
  for (const r of list) {
    const st = r.status ?? 'Confirmed';
    if (st === 'Contradictory') contradictory += 1;
    else if (st === 'Ambiguous' || st === 'Incomplete') ambiguousOrIncomplete += 1;
    else if (st === 'Scope Exclusion') scopeExclusions += 1;
    else confirmed += 1;
  }
  return { total: list.length, confirmed, contradictory, ambiguousOrIncomplete, scopeExclusions };
}

export function getModuleSourceText(workspace: WorkspaceState, key: ModuleKey): string | undefined {
  switch (key) {
    case 'requirements':
      return workspace.sources.requirements;
    case 'edge-cases':
      return workspace.sources.edgeCases;
    case 'user-stories':
      return workspace.sources.userStories;
    case 'test-cases':
      return workspace.sources.testCases;
  }
}

function getUpstreamRevisionForModule(workspace: WorkspaceState, key: ModuleKey): string | undefined {
  switch (key) {
    case 'edge-cases':
      return workspace.upstreamRevisions.edgeCases;
    case 'user-stories':
      return workspace.upstreamRevisions.userStories;
    case 'test-cases':
      return workspace.upstreamRevisions.testCases;
    default:
      return undefined;
  }
}

export function hasModuleData(workspace: WorkspaceState, key: ModuleKey): boolean {
  switch (key) {
    case 'requirements':
      return workspace.requirementAnalysis !== null;
    case 'edge-cases':
      return workspace.edgeCases !== null && workspace.edgeCases.length > 0;
    case 'user-stories':
      return workspace.userStories !== null && workspace.userStories.length > 0;
    case 'test-cases':
      return workspace.testCases !== null && workspace.testCases.length > 0;
  }
}

export function getModuleStatus(workspace: WorkspaceState, key: ModuleKey): ModuleStatus {
  const current = workspace.requirementsText.trim();
  const failedText = workspace.failedForText[key];
  if (failedText !== undefined && failedText === current) {
    return 'failed';
  }
  if (!hasModuleData(workspace, key)) {
    return 'not_run';
  }
  const source = (getModuleSourceText(workspace, key) ?? '').trim();
  if (current.length === 0 || source !== current) {
    return 'outdated';
  }
  // Downstream sections are also Outdated if upstream Requirement Analysis was re-run with a new revisionId
  if (key !== 'requirements') {
    const currentUpstreamRev = workspace.requirementAnalysis?.revisionId;
    const savedUpstreamRev = getUpstreamRevisionForModule(workspace, key);
    if (currentUpstreamRev && savedUpstreamRev && savedUpstreamRev !== currentUpstreamRev) {
      return 'outdated';
    }
  }
  return 'completed';
}

export const MODULE_STATUS_META: Record<
  ModuleStatus,
  { label: string; colorClass: string; description: string }
> = {
  not_run: {
    label: 'Not Run',
    colorClass: 'text-[#64748B]',
    description: 'No results generated yet.',
  },
  completed: {
    label: 'Completed',
    colorClass: 'text-[#15803D]',
    description: 'Synced with the current requirements and upstream analysis.',
  },
  outdated: {
    label: 'Outdated',
    colorClass: 'text-[#B45309]',
    description: 'Generated from earlier requirements or an earlier Requirement Analysis. Re-analyze to sync.',
  },
  failed: {
    label: 'Failed',
    colorClass: 'text-[#B91C1C]',
    description: 'Last generation attempt failed. Retry to generate results.',
  },
};

export function areAllModulesCompleted(workspace: WorkspaceState): boolean {
  const keys: ModuleKey[] = ['requirements', 'edge-cases', 'user-stories', 'test-cases'];
  return keys.every((k) => getModuleStatus(workspace, k) === 'completed');
}

export function hasAnyWorkspaceContent(workspace: WorkspaceState): boolean {
  return (
    workspace.requirementsText.trim().length > 0 ||
    workspace.requirementAnalysis !== null ||
    (workspace.edgeCases?.length ?? 0) > 0 ||
    (workspace.userStories?.length ?? 0) > 0 ||
    (workspace.testCases?.length ?? 0) > 0
  );
}

export function getEdgeCaseImportance(ec: EdgeCase): EdgeCaseImportance {
  if (
    ec.importance === 'Essential' ||
    ec.importance === 'Important' ||
    ec.importance === 'Advanced / Optional'
  ) {
    return ec.importance;
  }
  if (ec.priority === 'High') return 'Essential';
  if (ec.priority === 'Low') return 'Advanced / Optional';
  return 'Important';
}

export function createEmptyWorkspace(): WorkspaceState {
  return {
    sourceHistoryId: null,
    title: '',
    requirementsText: '',
    requirementAnalysis: null,
    edgeCases: null,
    userStories: null,
    testCases: null,
    sources: {},
    upstreamRevisions: {},
    failedForText: {},
  };
}

export function workspaceToRecordSnapshot(
  workspace: WorkspaceState,
  override?: {
    id?: string;
    title?: string;
    requirementsText?: string;
    createdAt?: string;
    updatedAt?: string;
  }
): AuditRecord {
  const now = new Date().toISOString();
  const reqText = (override?.requirementsText ?? workspace.requirementsText).trim();
  return {
    id: override?.id ?? workspace.sourceHistoryId ?? `audit_${Date.now()}`,
    createdAt: override?.createdAt ?? now,
    updatedAt: override?.updatedAt ?? now,
    title: override?.title ?? (workspace.title || 'Untitled Requirement'),
    requirementsText: reqText,
    requirementAnalysis: workspace.requirementAnalysis,
    edgeCases: workspace.edgeCases,
    userStories: workspace.userStories,
    testCases: workspace.testCases,
    sources: { ...workspace.sources },
    upstreamRevisions: { ...workspace.upstreamRevisions },
  };
}

export function recordToWorkspace(record: AuditRecord): WorkspaceState {
  const baseText = record.requirementsText.trim();
  const revId = record.requirementAnalysis?.revisionId;
  return {
    sourceHistoryId: record.id,
    title: record.title,
    requirementsText: record.requirementsText,
    requirementAnalysis: record.requirementAnalysis,
    edgeCases: record.edgeCases,
    userStories: record.userStories,
    testCases: record.testCases,
    sources: {
      requirements: record.requirementAnalysis
        ? (record.sources?.requirements ?? baseText)
        : undefined,
      edgeCases: record.edgeCases ? (record.sources?.edgeCases ?? baseText) : undefined,
      userStories: record.userStories ? (record.sources?.userStories ?? baseText) : undefined,
      testCases: record.testCases ? (record.sources?.testCases ?? baseText) : undefined,
    },
    upstreamRevisions: {
      edgeCases: record.edgeCases ? (record.upstreamRevisions?.edgeCases ?? revId) : undefined,
      userStories: record.userStories ? (record.upstreamRevisions?.userStories ?? revId) : undefined,
      testCases: record.testCases ? (record.upstreamRevisions?.testCases ?? revId) : undefined,
    },
    failedForText: {},
  };
}
