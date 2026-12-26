import type {
  EdgeCase,
  EdgeCaseResult,
  FullAuditResponse,
  RequirementAnalysisResult,
  TestCaseResult,
  UserStory,
  UserStoryResult,
} from '../types/audit';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Unable to reach the server. Please check your connection and try again.');
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Server returned an unexpected response (${response.status}).`);
  }

  if (!response.ok) {
    const errMsg =
      data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function runFullAudit(requirementsText: string): Promise<FullAuditResponse> {
  return postJson<FullAuditResponse>('/api/audit/full', { requirementsText });
}

export function runRequirementAnalysis(
  requirementsText: string
): Promise<RequirementAnalysisResult> {
  return postJson<RequirementAnalysisResult>('/api/audit/requirements', { requirementsText });
}

export function runEdgeCaseDetection(
  requirementsText: string,
  requirementAnalysis?: RequirementAnalysisResult | null
): Promise<EdgeCaseResult> {
  return postJson<EdgeCaseResult>('/api/audit/edge-cases', {
    requirementsText,
    requirementAnalysis: requirementAnalysis ?? undefined,
  });
}

export function runUserStoryGeneration(
  requirementsText: string,
  requirementAnalysis?: RequirementAnalysisResult | null
): Promise<UserStoryResult> {
  return postJson<UserStoryResult>('/api/audit/user-stories', {
    requirementsText,
    requirementAnalysis: requirementAnalysis ?? undefined,
  });
}

export function runTestCaseGeneration(
  requirementsText: string,
  requirementAnalysis?: RequirementAnalysisResult | null,
  edgeCases?: EdgeCase[] | null,
  userStories?: UserStory[] | null
): Promise<TestCaseResult> {
  return postJson<TestCaseResult>('/api/audit/test-cases', {
    requirementsText,
    requirementAnalysis: requirementAnalysis ?? undefined,
    edgeCases: edgeCases ?? undefined,
    userStories: userStories ?? undefined,
  });
}
