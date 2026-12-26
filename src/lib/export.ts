import { getEdgeCaseImportance, getRequirementBreakdown } from './status';
import type {
  AuditRecord,
  EdgeCase,
  ModuleKey,
  RequirementIssue,
  TestCase,
  UserStory,
} from '../types/audit';

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'requirement-audit'
  );
}

function triggerJsonDownload(payload: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadAuditJson(record: AuditRecord): void {
  const breakdown = getRequirementBreakdown(record.requirementAnalysis);
  const payload = {
    reportTitle: record.title,
    generatedAt: record.updatedAt,
    requirements: record.requirementsText,
    sectionSources: record.sources ?? null,
    upstreamRevisions: record.upstreamRevisions ?? null,
    summary: {
      requirementsExtracted: breakdown.total,
      confirmedRequirements: breakdown.confirmed,
      contradictoryRequirements: breakdown.contradictory,
      ambiguousOrIncompleteRequirements: breakdown.ambiguousOrIncomplete,
      scopeExclusions: breakdown.scopeExclusions,
      findingsIdentified: record.requirementAnalysis?.issues.length ?? 0,
      edgeCasesIdentified: record.edgeCases?.length ?? 0,
      userStoriesGenerated: record.userStories?.length ?? 0,
      testCasesGenerated: record.testCases?.length ?? 0,
      qualityAssessment: record.requirementAnalysis?.qualityAssessment ?? null,
    },
    requirementAnalysis: record.requirementAnalysis,
    edgeCases: record.edgeCases,
    userStories: record.userStories,
    testCases: record.testCases,
  };

  triggerJsonDownload(payload, `${slugify(record.title)}-report.json`);
}

export function downloadSectionJson(section: ModuleKey, record: AuditRecord): void {
  const base = {
    reportTitle: record.title,
    section,
    generatedAt: record.updatedAt,
  };

  if (section === 'requirements' && record.requirementAnalysis) {
    const breakdown = getRequirementBreakdown(record.requirementAnalysis);
    triggerJsonDownload(
      {
        ...base,
        requirementsUsed: record.sources?.requirements ?? record.requirementsText,
        summary: breakdown,
        findingsIdentified: record.requirementAnalysis.issues.length,
        requirementAnalysis: record.requirementAnalysis,
      },
      `${slugify(record.title)}-requirement-analysis.json`
    );
    return;
  }

  if (section === 'edge-cases' && record.edgeCases) {
    triggerJsonDownload(
      {
        ...base,
        requirementsUsed: record.sources?.edgeCases ?? record.requirementsText,
        edgeCasesIdentified: record.edgeCases.length,
        edgeCases: record.edgeCases,
      },
      `${slugify(record.title)}-edge-cases.json`
    );
    return;
  }

  if (section === 'user-stories' && record.userStories) {
    triggerJsonDownload(
      {
        ...base,
        requirementsUsed: record.sources?.userStories ?? record.requirementsText,
        userStoriesGenerated: record.userStories.length,
        userStories: record.userStories,
      },
      `${slugify(record.title)}-user-stories.json`
    );
    return;
  }

  if (section === 'test-cases' && record.testCases) {
    triggerJsonDownload(
      {
        ...base,
        requirementsUsed: record.sources?.testCases ?? record.requirementsText,
        testCasesGenerated: record.testCases.length,
        testCases: record.testCases,
      },
      `${slugify(record.title)}-test-cases.json`
    );
  }
}

export function formatIssueText(issue: RequirementIssue): string {
  const refs = issue.requirementRefs?.length
    ? issue.requirementRefs.join(', ')
    : issue.confirmedRequirementRef;
  const lines = [
    `[${issue.id}] ${issue.title} (${issue.severity} Severity · ${issue.kind}${
      refs ? ` · Ref: ${refs}` : ''
    })`,
    `Relevant Text: "${issue.relevantText}"`,
  ];
  if (issue.whatIsStated) lines.push(`What Is Stated: ${issue.whatIsStated}`);
  if (issue.whatIsUnclear) lines.push(`What Is Unclear: ${issue.whatIsUnclear}`);
  if (issue.competingInterpretations && issue.competingInterpretations.length > 0) {
    lines.push('Competing Interpretations:');
    issue.competingInterpretations.forEach((alt, i) => lines.push(`  - Option ${i + 1}: ${alt}`));
  }
  lines.push(`Description: ${issue.description}`);
  lines.push(`Why It Matters: ${issue.whyItMatters}`);
  if (issue.decisionNeeded) lines.push(`Decision Needed: ${issue.decisionNeeded}`);
  lines.push(`Suggested Clarification: ${issue.suggestedImprovement}`);
  if (issue.proposedDefault) {
    lines.push(`Proposed Default (Requires Confirmation): ${issue.proposedDefault}`);
  }
  return lines.join('\n');
}

export function formatEdgeCaseText(ec: EdgeCase): string {
  const importance = getEdgeCaseImportance(ec);
  const refs = ec.requirementRefs?.length ? ec.requirementRefs.join(', ') : undefined;
  const lines = [
    `[${ec.id}] ${ec.title} (${importance} · ${ec.basis ?? 'Confirmed Requirement'} · ${ec.priority} Priority · ${ec.category})`,
  ];
  if (refs) lines.push(`Requirement Refs: ${refs}`);
  if (ec.findingRefs?.length) lines.push(`Finding Refs: ${ec.findingRefs.join(', ')}`);
  if (ec.triggerCondition) lines.push(`Trigger Condition: ${ec.triggerCondition}`);
  if (ec.whyItMatters) lines.push(`Why It Matters: ${ec.whyItMatters}`);
  if (ec.importanceReason) lines.push(`Why ${importance}: ${ec.importanceReason}`);
  lines.push(`Scenario: ${ec.description}`);
  if (ec.confirmedExpectedBehavior) {
    lines.push(`Confirmed Expected Behavior: ${ec.confirmedExpectedBehavior}`);
  }
  if (ec.proposedBehavior) {
    lines.push(`Proposed Behavior (Not Confirmed): ${ec.proposedBehavior}`);
  }
  if (!ec.confirmedExpectedBehavior && !ec.proposedBehavior) {
    lines.push(`Expected Behavior: ${ec.expectedBehavior}`);
  }
  if (ec.decisionNeeded) lines.push(`Decision Needed: ${ec.decisionNeeded}`);
  if (ec.assumptionNote) lines.push(`Note: ${ec.assumptionNote}`);
  return lines.join('\n');
}

export function formatUserStoryText(story: UserStory): string {
  const criteria = story.acceptanceCriteria
    .map(
      (ac, i) =>
        `  ${i + 1}. [${ac.status ?? (ac.isAssumedDetail ? 'Depends on Assumption' : 'Confirmed')}] Given ${ac.given}, When ${ac.when}, Then ${ac.then}${
          ac.note ? ` (${ac.note})` : ''
        }`
    )
    .join('\n');
  const lines = [
    `[${story.id}] (${story.basis ?? 'Confirmed Requirement'} · ${story.priority} Priority)`,
    story.storyText,
  ];
  if (story.requirementRefs?.length) lines.push(`Requirement Refs: ${story.requirementRefs.join(', ')}`);
  if (story.findingRefs?.length) lines.push(`Finding Refs: ${story.findingRefs.join(', ')}`);
  if (story.decisionNeeded) lines.push(`Decision Needed: ${story.decisionNeeded}`);
  if (story.assumptionNote) lines.push(`Note: ${story.assumptionNote}`);
  lines.push('Acceptance Criteria:');
  lines.push(criteria);
  return lines.join('\n');
}

export function formatTestCaseText(tc: TestCase): string {
  const steps = tc.steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n');
  const lines = [
    `[${tc.id}] ${tc.scenario} (${tc.testType} · ${tc.priority} Priority · ${
      tc.basis ?? 'Confirmed Requirement'
    })`,
  ];
  if (tc.requirementRefs?.length) lines.push(`Requirement Refs: ${tc.requirementRefs.join(', ')}`);
  if (tc.findingRefs?.length) lines.push(`Finding Refs: ${tc.findingRefs.join(', ')}`);
  if (tc.relatedStoryIds?.length) lines.push(`Related Stories: ${tc.relatedStoryIds.join(', ')}`);
  if (tc.relatedEdgeCaseIds?.length) {
    lines.push(`Related Edge Cases: ${tc.relatedEdgeCaseIds.join(', ')}`);
  }
  if (tc.decisionNeeded) lines.push(`Decision Needed: ${tc.decisionNeeded}`);
  if (tc.assumptionNote) lines.push(`Assumption/Status Note: ${tc.assumptionNote}`);
  if (tc.testDataNote) lines.push(`Test Data Note (Not Requirement): ${tc.testDataNote}`);
  lines.push(`Preconditions: ${tc.preconditions}`);
  lines.push('Steps:');
  lines.push(steps);
  lines.push(`Expected Result: ${tc.expectedResult}`);
  return lines.join('\n');
}

export function formatRelativeDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}
