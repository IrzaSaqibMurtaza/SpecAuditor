import { GoogleGenAI } from '@google/genai';
import type {
  AcceptanceCriterion,
  EdgeCase,
  EdgeCaseBasis,
  EdgeCaseImportance,
  EdgeCaseResult,
  IdentifiedRequirement,
  IssueKind,
  QualityLevel,
  RequirementAnalysisResult,
  RequirementIssue,
  RequirementStatus,
  Severity,
  StoryBasis,
  TestBasis,
  TestCase,
  TestCaseResult,
  TestType,
  UserStory,
  UserStoryResult,
} from '../src/types/audit';
import {
  buildAuthoritativeContextText,
  enforceEdgeCaseConsistency,
  enforceTestCaseConsistency,
  enforceUserStoryConsistency,
  parseRefList,
  reconcileRequirementAnalysis,
} from './consistency.js';

const MODEL_NAME = 'gemini-3.5-flash-lite';

const SYSTEM_INSTRUCTION = `You are a senior software requirements analyst and QA engineer auditing software specifications before development.
Follow these strict rules across all domains:
1. Ground every requirement, finding, edge case, user story, and test case strictly in the submitted text and authoritative upstream analysis. Never invent unstated features or treat common industry practices as confirmed requirements.
2. Maintain appropriate granularity: keep distinct behaviors (e.g., validation, security, user feedback, device compatibility, explicit scope exclusions) as separate requirements instead of merging unrelated concepts, while keeping closely related sentences describing one single behavior together.
3. Explicitly detect contradictions between statements. NEVER silently choose one conflicting interpretation; preserve both competing interpretations and mark the affected requirements as Contradictory.
4. Distinguish clearly between Confirmed, Ambiguous, Contradictory, Incomplete, and Scope Exclusion requirements. Keep recommendations and proposed defaults completely separate from requirements.
5. Whenever suggesting a numeric limit, file size, character limit, timeout, or default not specified by the user, place it ONLY inside proposedDefault (never as a confirmed requirement).
6. Prioritize accuracy, traceability, and conciseness over output volume. Do NOT pad outputs with redundant items.
7. Always return valid JSON matching the exact schema.`;

let clientInstance: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  if (!clientInstance) {
    clientInstance = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return clientInstance;
}

function isRetryableError(error: unknown): boolean {
  const err = error as { status?: number; statusCode?: number; message?: string };
  const code = err?.status ?? err?.statusCode;
  if (code === 429 || code === 500 || code === 503 || code === 504) return true;
  const msg = String(err?.message ?? '').toLowerCase();
  return msg.includes('timeout') || msg.includes('overloaded') || msg.includes('unavailable');
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; statusCode?: number; message?: string };
  const rawMessage = String(err?.message ?? 'Unexpected error while contacting Gemini API.');
  const code = err?.status ?? err?.statusCode;

  if (code === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Your Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets.',
    };
  }
  if (code === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit or quota reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
    };
  }
  if (code === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: `The requested AI model (${MODEL_NAME}) was not found or is temporarily unavailable.`,
    };
  }
  if (code === 400) {
    return {
      status: 400,
      message: `Invalid request sent to the AI service: ${rawMessage}`,
    };
  }
  if (err?.statusCode === 500 && rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 500, message: rawMessage };
  }
  if (rawMessage.includes('malformed JSON') || rawMessage.includes('failed validation')) {
    return { status: 502, message: rawMessage };
  }
  return {
    status: 502,
    message: `AI analysis request failed. Please try again. (${rawMessage.slice(0, 180)})`,
  };
}

function parseJsonSafe(rawText: string | undefined): unknown {
  if (!rawText || !rawText.trim()) {
    throw new Error('The AI returned an empty response instead of valid JSON.');
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error('The AI returned malformed JSON that could not be parsed.');
  }
}

async function callStructuredGemini<T>(
  prompt: string,
  schema: Record<string, unknown>,
  validator: (parsed: unknown) => T
): Promise<T> {
  const ai = getAiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const parsed = parseJsonSafe(interaction.output_text);
      return validator(parsed);
    } catch (error) {
      lastError = error;
      if (attempt === 0 && isRetryableError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        continue;
      }
      break;
    }
  }

  throw lastError;
}

// ---------- Normalization Helpers ----------

const VALID_SEVERITIES: Severity[] = ['High', 'Medium', 'Low'];
const VALID_REQ_STATUS: RequirementStatus[] = [
  'Confirmed',
  'Ambiguous',
  'Contradictory',
  'Incomplete',
  'Scope Exclusion',
];
const VALID_KINDS: IssueKind[] = [
  'Ambiguity',
  'Missing Detail',
  'Inconsistency',
  'Unresolved Question',
  'Optional Recommendation',
];
const VALID_QUALITY: QualityLevel[] = [
  'Strong',
  'Needs Refinement',
  'Incomplete',
  'High Risk',
];
const VALID_IMPORTANCE: EdgeCaseImportance[] = [
  'Essential',
  'Important',
  'Advanced / Optional',
];
const VALID_EDGE_BASIS: EdgeCaseBasis[] = [
  'Confirmed Requirement',
  'Proposed Behavior',
  'Needs Clarification',
  'Blocked by Contradiction',
];
const VALID_STORY_BASIS: StoryBasis[] = [
  'Confirmed Requirement',
  'Implied Flow',
  'Needs Clarification',
  'Depends on Assumption',
  'Blocked by Contradiction',
];
const VALID_TEST_BASIS: TestBasis[] = [
  'Confirmed Requirement',
  'Depends on Assumption',
  'Needs Clarification',
  'Blocked by Contradiction',
];
const VALID_TEST_TYPES: TestType[] = ['Positive', 'Negative', 'Boundary', 'Validation', 'Failure'];
const VALID_AC_STATUS: Array<'Confirmed' | 'Depends on Assumption' | 'Needs Clarification' | 'Blocked by Contradiction'> = [
  'Confirmed',
  'Depends on Assumption',
  'Needs Clarification',
  'Blocked by Contradiction',
];

function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

function asOptionalString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'n/a') {
    return undefined;
  }
  return trimmed;
}

function asSeverity(val: unknown): Severity {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'high') return 'High';
    if (lower === 'medium') return 'Medium';
    if (lower === 'low') return 'Low';
  }
  return 'Medium';
}

function asReqStatus(val: unknown): RequirementStatus {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('contradict') || lower.includes('conflict')) return 'Contradictory';
    if (lower.includes('exclu') || lower.includes('out of scope')) return 'Scope Exclusion';
    if (lower.includes('ambigu') || lower.includes('vague')) return 'Ambiguous';
    if (lower.includes('incomplet') || lower.includes('missing') || lower.includes('unresolved')) {
      return 'Incomplete';
    }
  }
  return 'Confirmed';
}

function asIssueKind(val: unknown): IssueKind {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    const exact = VALID_KINDS.find((k) => k.toLowerCase() === lower);
    if (exact) return exact;
    if (lower.includes('inconsisten') || lower.includes('conflict') || lower.includes('contradict')) {
      return 'Inconsistency';
    }
    if (lower.includes('recommend') || lower.includes('optional')) return 'Optional Recommendation';
    if (lower.includes('question') || lower.includes('assumpt')) return 'Unresolved Question';
    if (lower.includes('ambigu') || lower.includes('vague')) return 'Ambiguity';
  }
  return 'Missing Detail';
}

function asQualityLevel(val: unknown): QualityLevel {
  if (typeof val === 'string') {
    const found = VALID_QUALITY.find((q) => q.toLowerCase() === val.trim().toLowerCase());
    if (found) return found;
  }
  return 'Needs Refinement';
}

function asImportance(val: unknown, fallbackPriority: Severity): EdgeCaseImportance {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('essential') || lower.includes('critical')) return 'Essential';
    if (lower.includes('advanced') || lower.includes('optional')) return 'Advanced / Optional';
    if (lower.includes('important')) return 'Important';
  }
  if (fallbackPriority === 'High') return 'Essential';
  if (fallbackPriority === 'Low') return 'Advanced / Optional';
  return 'Important';
}

function asEdgeBasis(val: unknown): EdgeCaseBasis {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('contradict') || lower.includes('blocked')) return 'Blocked by Contradiction';
    if (lower.includes('clarif') || lower.includes('unresolved')) return 'Needs Clarification';
    if (lower.includes('proposed') || lower.includes('assum')) return 'Proposed Behavior';
  }
  return 'Confirmed Requirement';
}

function asStoryBasis(val: unknown): StoryBasis {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('contradict') || lower.includes('blocked')) return 'Blocked by Contradiction';
    if (lower.includes('clarif') || lower.includes('unresolved')) return 'Needs Clarification';
    if (lower.includes('assum')) return 'Depends on Assumption';
    if (lower.includes('implied')) return 'Implied Flow';
  }
  return 'Confirmed Requirement';
}

function asTestBasis(val: unknown): TestBasis {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('contradict') || lower.includes('blocked')) return 'Blocked by Contradiction';
    if (lower.includes('clarif') || lower.includes('unresolved')) return 'Needs Clarification';
    if (lower.includes('assum') || lower.includes('unconfirmed')) return 'Depends on Assumption';
  }
  return 'Confirmed Requirement';
}

function asTestType(val: unknown): TestType {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    const found = VALID_TEST_TYPES.find((t) => t.toLowerCase() === lower);
    if (found) return found;
    if (lower.includes('valid')) return 'Validation';
    if (lower.includes('fail') || lower.includes('error')) return 'Failure';
    if (lower.includes('bound') || lower.includes('limit')) return 'Boundary';
    if (lower.includes('neg')) return 'Negative';
  }
  return 'Positive';
}

function asAcStatus(
  val: unknown
): 'Confirmed' | 'Depends on Assumption' | 'Needs Clarification' | 'Blocked by Contradiction' {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower.includes('contradict') || lower.includes('blocked')) return 'Blocked by Contradiction';
    if (lower.includes('clarif') || lower.includes('unresolved')) return 'Needs Clarification';
    if (lower.includes('assum')) return 'Depends on Assumption';
  }
  return 'Confirmed';
}

// ---------- 1. Requirement Analysis (Authoritative Upstream Stage) ----------

const REQUIREMENT_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    projectTitle: {
      type: 'string',
      description: 'Concise 3-6 word title for this feature or specification.',
    },
    identifiedRequirements: {
      type: 'array',
      description: 'Every distinct requirement extracted at proper granularity (keep validation, security, feedback, compatibility, and scope exclusions distinct).',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Sequential ID: R1, R2, R3...' },
          statement: { type: 'string', description: 'Neutral restatement preserving exact original meaning.' },
          sourceQuote: { type: 'string', description: 'Verbatim quote from user input.' },
          category: {
            type: 'string',
            description: 'Concise category such as Functional, Validation, Security, Feedback, Compatibility, Performance, Business Rule, or Scope Exclusion.',
          },
          status: {
            type: 'string',
            enum: VALID_REQ_STATUS,
            description: 'Confirmed only when clear and conflict-free. Contradictory when conflicting with another R#. Ambiguous when vague. Incomplete when essential details are missing. Scope Exclusion for explicit out-of-scope statements.',
          },
          statusReason: {
            type: 'string',
            description: 'Concise reason if status is not Confirmed. Empty string if Confirmed.',
          },
          conflictWith: {
            type: 'array',
            items: { type: 'string' },
            description: 'Other requirement IDs (e.g. ["R4"]) that contradict this requirement. Empty array if none.',
          },
        },
        required: ['id', 'statement', 'sourceQuote', 'category', 'status', 'statusReason', 'conflictWith'],
      },
    },
    qualityAssessment: { type: 'string', enum: VALID_QUALITY },
    overallSummary: {
      type: 'string',
      description: 'Concise 2-3 sentence summary accurately reflecting confirmed vs unresolved/contradictory requirements.',
    },
    keyStrengths: { type: 'array', items: { type: 'string' } },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          kind: { type: 'string', enum: VALID_KINDS },
          requirementRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of IDs from identifiedRequirements (e.g. ["R1", "R4"]).',
          },
          relevantText: { type: 'string' },
          whatIsStated: { type: 'string' },
          whatIsUnclear: { type: 'string' },
          competingInterpretations: {
            type: 'array',
            items: { type: 'string' },
            description: 'For Inconsistency or Ambiguity, list the 2+ competing interpretations rather than picking one. Empty array otherwise.',
          },
          description: { type: 'string' },
          whyItMatters: { type: 'string' },
          suggestedImprovement: { type: 'string' },
          decisionNeeded: {
            type: 'string',
            description: 'Specific question or choice stakeholders must decide to resolve this finding. Empty string if not applicable.',
          },
          proposedDefault: {
            type: 'string',
            description: 'Any suggested numeric limit/timeout/format/default NOT in the input (explicitly marked as requiring confirmation). Empty string otherwise.',
          },
          requiresConfirmation: { type: 'boolean' },
          severity: { type: 'string', enum: VALID_SEVERITIES },
        },
        required: [
          'title',
          'kind',
          'requirementRefs',
          'relevantText',
          'whatIsStated',
          'whatIsUnclear',
          'competingInterpretations',
          'description',
          'whyItMatters',
          'suggestedImprovement',
          'decisionNeeded',
          'proposedDefault',
          'requiresConfirmation',
          'severity',
        ],
      },
    },
  },
  required: [
    'projectTitle',
    'identifiedRequirements',
    'qualityAssessment',
    'overallSummary',
    'keyStrengths',
    'issues',
  ],
};

function validateRequirementAnalysis(raw: unknown): RequirementAnalysisResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Requirement analysis response failed validation (expected JSON object).');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.identifiedRequirements) || obj.identifiedRequirements.length === 0) {
    throw new Error('Requirement analysis response failed validation (missing identifiedRequirements).');
  }

  const identifiedRequirements: IdentifiedRequirement[] = obj.identifiedRequirements
    .map((item, idx): IdentifiedRequirement | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const statement = asNonEmptyString(r.statement);
      if (!statement) return null;
      const status = asReqStatus(r.status);
      return {
        id: `R${idx + 1}`,
        statement,
        sourceQuote: asNonEmptyString(r.sourceQuote, statement),
        category: asOptionalString(r.category) ?? 'Functional',
        status,
        statusReason: asOptionalString(r.statusReason),
        conflictWith: parseRefList(r.conflictWith),
      };
    })
    .filter((x): x is IdentifiedRequirement => x !== null);

  if (identifiedRequirements.length === 0) {
    throw new Error('Requirement analysis response failed validation (no valid requirements extracted).');
  }

  const rawIssues = Array.isArray(obj.issues) ? obj.issues : [];
  const issues: RequirementIssue[] = rawIssues
    .map((item, idx): RequirementIssue | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const title = asNonEmptyString(r.title);
      const description = asNonEmptyString(r.description);
      if (!title || !description) return null;

      const kind = asIssueKind(r.kind);
      const reqRefs = parseRefList(r.requirementRefs);
      const proposedDefault = asOptionalString(r.proposedDefault);
      const competingInterpretations = Array.isArray(r.competingInterpretations)
        ? r.competingInterpretations.map((s) => asNonEmptyString(s)).filter(Boolean)
        : [];

      return {
        id: `REQ-${String(idx + 1).padStart(2, '0')}`,
        title,
        kind,
        requirementRefs: reqRefs,
        confirmedRequirementRef: reqRefs.join(', ') || undefined,
        relevantText: asNonEmptyString(r.relevantText, 'General specification scope'),
        whatIsStated: asOptionalString(r.whatIsStated),
        whatIsUnclear: asOptionalString(r.whatIsUnclear),
        competingInterpretations:
          competingInterpretations.length > 0 ? competingInterpretations : undefined,
        description,
        whyItMatters: asNonEmptyString(
          r.whyItMatters,
          'Could cause rework, defects, or inconsistent implementation.'
        ),
        suggestedImprovement: asNonEmptyString(
          r.suggestedImprovement,
          'Clarify this requirement with stakeholders before development.'
        ),
        decisionNeeded: asOptionalString(r.decisionNeeded),
        proposedDefault,
        requiresConfirmation:
          typeof r.requiresConfirmation === 'boolean'
            ? r.requiresConfirmation
            : kind === 'Inconsistency' ||
              kind === 'Unresolved Question' ||
              kind === 'Optional Recommendation' ||
              Boolean(proposedDefault),
        severity: asSeverity(r.severity),
      };
    })
    .filter((i): i is RequirementIssue => i !== null);

  // Run deterministic reconciliation so conflicts and ambiguities always sync to R# statuses
  return reconcileRequirementAnalysis({
    projectTitle: asNonEmptyString(obj.projectTitle, 'Requirement Specification Audit'),
    requirementCount: identifiedRequirements.length,
    identifiedRequirements,
    qualityAssessment: asQualityLevel(obj.qualityAssessment),
    overallSummary: asNonEmptyString(
      obj.overallSummary,
      'Review the extracted requirement statuses and findings before starting implementation.'
    ),
    keyStrengths: Array.isArray(obj.keyStrengths)
      ? obj.keyStrengths.map((s) => asNonEmptyString(s)).filter(Boolean).slice(0, 4)
      : [],
    issues,
  });
}

export async function analyzeRequirements(
  requirementsText: string
): Promise<RequirementAnalysisResult> {
  const prompt = `Analyze the following software requirements as the authoritative upstream audit stage.

Requirements:
"""
${requirementsText}
"""

Instructions:
1. Extract distinct requirements into "identifiedRequirements" (R1, R2, ...):
   - Keep separate behaviors distinct (validation, security, user feedback, device compatibility, explicit scope exclusions, etc.). Do NOT collapse unrelated behaviors into one entry.
   - Keep sentences that describe one single behavior together rather than artificially splitting them.
   - Mark explicit exclusions (e.g., "does not support X" / "out of scope") with status "Scope Exclusion".
2. Carefully check for contradictions between ANY two statements. If two requirements conflict:
   - Mark BOTH as status "Contradictory" with "conflictWith" pointing to each other's IDs.
   - Add an "Inconsistency" issue citing BOTH IDs in "requirementRefs" and preserving BOTH "competingInterpretations" without silently picking one.
3. Do NOT mark a requirement as "Confirmed" if its meaning or essential behavior is vague or missing key decisions. Use "Ambiguous" or "Incomplete" honestly.
4. Keep findings proportional to actual complexity (typically 2 to 9 focused findings; fewer for very clear specs, no filler).
5. Classify every finding accurately as: "Ambiguity", "Missing Detail", "Inconsistency", "Unresolved Question", or "Optional Recommendation".
6. Separate "whatIsStated" from "whatIsUnclear", provide "decisionNeeded" for unresolved items, and place any invented numeric default/limit/timeout ONLY inside "proposedDefault" (requires confirmation).`;

  return callStructuredGemini(prompt, REQUIREMENT_ANALYSIS_SCHEMA, validateRequirementAnalysis);
}

// ---------- 2. Edge-Case Detection ----------

const EDGE_CASE_SCHEMA = {
  type: 'object',
  properties: {
    edgeCases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: {
            type: 'string',
            enum: [
              'Empty or Missing Inputs',
              'Invalid Inputs & Formats',
              'Boundary Values & Limits',
              'Duplicate Submissions',
              'Authentication & Authorization',
              'Network & Server Errors',
              'Concurrent User Actions',
              'Unexpected User Behavior',
              'Data Consistency & Validation',
            ],
          },
          importance: { type: 'string', enum: VALID_IMPORTANCE },
          importanceReason: { type: 'string' },
          basis: { type: 'string', enum: VALID_EDGE_BASIS },
          requirementRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Actual requirement IDs (e.g. ["R1"]) that genuinely justify this edge case.',
          },
          findingRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Related finding IDs from Requirement Analysis (e.g. ["REQ-02"]), if any.',
          },
          sourceRequirementRef: { type: 'string' },
          triggerCondition: { type: 'string', description: 'Exact condition that triggers this scenario.' },
          whyItMatters: { type: 'string', description: 'Why handling or clarifying this scenario matters.' },
          description: { type: 'string' },
          confirmedExpectedBehavior: {
            type: 'string',
            description: 'ONLY behavior strictly supported by Confirmed requirements. Empty string if unresolved/contradictory.',
          },
          proposedBehavior: {
            type: 'string',
            description: 'Recommended fallback or proposed behavior when not confirmed by the specification. Empty string if already confirmed.',
          },
          decisionNeeded: {
            type: 'string',
            description: 'If correct behavior is not specified or conflicts, state the exact decision requiring clarification. Empty string otherwise.',
          },
          expectedBehavior: {
            type: 'string',
            description: 'Concise summary of confirmed behavior or clarification needed.',
          },
          assumptionNote: { type: 'string' },
          priority: { type: 'string', enum: VALID_SEVERITIES },
        },
        required: [
          'title',
          'category',
          'importance',
          'importanceReason',
          'basis',
          'requirementRefs',
          'findingRefs',
          'sourceRequirementRef',
          'triggerCondition',
          'whyItMatters',
          'description',
          'confirmedExpectedBehavior',
          'proposedBehavior',
          'decisionNeeded',
          'expectedBehavior',
          'assumptionNote',
          'priority',
        ],
      },
    },
  },
  required: ['edgeCases'],
};

function validateEdgeCases(
  raw: unknown,
  analysis?: RequirementAnalysisResult
): EdgeCaseResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Edge-case response failed validation (expected JSON object).');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.edgeCases) || obj.edgeCases.length === 0) {
    throw new Error('Edge-case response failed validation (missing edgeCases list).');
  }

  const edgeCases: EdgeCase[] = obj.edgeCases
    .map((item, idx): EdgeCase | null => {
      if (!item || typeof item !== 'object') return null;
      const e = item as Record<string, unknown>;
      const title = asNonEmptyString(e.title);
      const description = asNonEmptyString(e.description);
      if (!title || !description) return null;
      const priority = asSeverity(e.priority);
      const importance = asImportance(e.importance, priority);
      const confirmedExpectedBehavior = asOptionalString(e.confirmedExpectedBehavior);
      const proposedBehavior = asOptionalString(e.proposedBehavior);
      const expectedBehavior = asNonEmptyString(
        e.expectedBehavior,
        confirmedExpectedBehavior ?? proposedBehavior ?? 'Clarify expected system behavior with stakeholders.'
      );
      return {
        id: `EC-${String(idx + 1).padStart(2, '0')}`,
        title,
        category: asNonEmptyString(e.category, 'Unexpected User Behavior'),
        importance,
        importanceReason: asOptionalString(e.importanceReason),
        basis: asEdgeBasis(e.basis),
        requirementRefs: parseRefList(e.requirementRefs),
        findingRefs: parseRefList(e.findingRefs),
        sourceRequirementRef: asOptionalString(e.sourceRequirementRef),
        triggerCondition: asOptionalString(e.triggerCondition),
        whyItMatters: asOptionalString(e.whyItMatters),
        confirmedExpectedBehavior,
        proposedBehavior,
        decisionNeeded: asOptionalString(e.decisionNeeded),
        assumptionNote: asOptionalString(e.assumptionNote),
        description,
        expectedBehavior,
        priority,
      };
    })
    .filter((e): e is EdgeCase => e !== null);

  if (edgeCases.length === 0) {
    throw new Error('Edge-case response failed validation (no valid scenarios found).');
  }

  return { edgeCases: enforceEdgeCaseConsistency(edgeCases, analysis) };
}

export async function detectEdgeCases(
  requirementsText: string,
  requirementAnalysis?: RequirementAnalysisResult
): Promise<EdgeCaseResult> {
  const authoritativeBlock = buildAuthoritativeContextText(requirementAnalysis);

  const prompt = `Identify relevant, distinct edge cases and failure scenarios grounded in the requirements below and the authoritative Requirement Analysis.

Original Requirements:
"""
${requirementsText}
"""
${authoritativeBlock}
Instructions:
1. Generate a focused set of edge cases proportional to the specification's real scope (typically 4 to 9 distinct scenarios; do NOT combine unrelated scenarios into one entry and avoid redundant cases).
2. EVERY edge case must cite the exact requirement ID(s) ("requirementRefs") that genuinely justify it — never attach unrelated IDs.
3. For each edge case, provide "triggerCondition", "whyItMatters", and classify "importance" honestly ("Essential", "Important", or "Advanced / Optional") with a short "importanceReason".
4. Distinguish strictly between "confirmedExpectedBehavior" (ONLY when backed by Confirmed requirements) and "proposedBehavior" (when suggesting handling for unconfirmed gaps). Leave confirmedExpectedBehavior empty when unresolved or contradictory!
5. If an upstream requirement is [Contradictory], set "basis": "Blocked by Contradiction" and specify "decisionNeeded". Do NOT silently pick one side.
6. If an upstream requirement is [Ambiguous] or [Incomplete], set "basis": "Needs Clarification" and explain what decision is needed.
7. Respect explicit [Scope Exclusion] requirements — do NOT invent edge cases expecting excluded features to work.`;

  return callStructuredGemini(prompt, EDGE_CASE_SCHEMA, (parsed) =>
    validateEdgeCases(parsed, requirementAnalysis)
  );
}

// ---------- 3. User Stories & Acceptance Criteria ----------

const USER_STORY_SCHEMA = {
  type: 'object',
  properties: {
    userStories: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          functionality: { type: 'string' },
          benefit: { type: 'string' },
          storyText: {
            type: 'string',
            description: 'Grammatically natural format: "As a [user], I want [functionality], so that [benefit]."',
          },
          priority: { type: 'string', enum: VALID_SEVERITIES },
          basis: { type: 'string', enum: VALID_STORY_BASIS },
          requirementRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exact requirement IDs from Requirement Analysis (e.g. ["R1"]).',
          },
          findingRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Related finding IDs from Requirement Analysis (e.g. ["REQ-01"]), if applicable.',
          },
          sourceRequirementRef: { type: 'string' },
          decisionNeeded: { type: 'string' },
          assumptionNote: { type: 'string' },
          acceptanceCriteria: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                given: { type: 'string' },
                when: { type: 'string' },
                then: { type: 'string' },
                status: { type: 'string', enum: VALID_AC_STATUS },
                isAssumedDetail: { type: 'boolean' },
                note: { type: 'string' },
              },
              required: ['given', 'when', 'then', 'status', 'isAssumedDetail', 'note'],
            },
          },
        },
        required: [
          'role',
          'functionality',
          'benefit',
          'storyText',
          'priority',
          'basis',
          'requirementRefs',
          'findingRefs',
          'sourceRequirementRef',
          'decisionNeeded',
          'assumptionNote',
          'acceptanceCriteria',
        ],
      },
    },
  },
  required: ['userStories'],
};

function validateUserStories(
  raw: unknown,
  analysis?: RequirementAnalysisResult
): UserStoryResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('User stories response failed validation (expected JSON object).');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.userStories) || obj.userStories.length === 0) {
    throw new Error('User stories response failed validation (missing userStories list).');
  }

  const userStories: UserStory[] = obj.userStories
    .map((item, idx): UserStory | null => {
      if (!item || typeof item !== 'object') return null;
      const u = item as Record<string, unknown>;
      const role = asNonEmptyString(u.role, 'user');
      const functionality = asNonEmptyString(u.functionality);
      const benefit = asNonEmptyString(u.benefit);
      if (!functionality || !benefit) return null;

      const storyText = asNonEmptyString(
        u.storyText,
        `As a ${role}, I want ${functionality}, so that ${benefit}.`
      );

      const criteriaRaw = Array.isArray(u.acceptanceCriteria) ? u.acceptanceCriteria : [];
      const acceptanceCriteria: AcceptanceCriterion[] = criteriaRaw
        .map((c): AcceptanceCriterion | null => {
          if (!c || typeof c !== 'object') return null;
          const ac = c as Record<string, unknown>;
          const given = asNonEmptyString(ac.given).replace(/^given\s+/i, '');
          const when = asNonEmptyString(ac.when).replace(/^when\s+/i, '');
          const then = asNonEmptyString(ac.then).replace(/^then\s+/i, '');
          if (!given || !when || !then) return null;
          const status = asAcStatus(ac.status);
          return {
            given,
            when,
            then,
            status,
            isAssumedDetail: Boolean(ac.isAssumedDetail) || status !== 'Confirmed',
            note: asOptionalString(ac.note),
          };
        })
        .filter((c): c is AcceptanceCriterion => c !== null);

      if (acceptanceCriteria.length === 0) return null;

      return {
        id: `US-${String(idx + 1).padStart(2, '0')}`,
        role,
        functionality,
        benefit,
        storyText,
        priority: asSeverity(u.priority),
        basis: asStoryBasis(u.basis),
        requirementRefs: parseRefList(u.requirementRefs),
        findingRefs: parseRefList(u.findingRefs),
        sourceRequirementRef: asOptionalString(u.sourceRequirementRef),
        decisionNeeded: asOptionalString(u.decisionNeeded),
        assumptionNote: asOptionalString(u.assumptionNote),
        acceptanceCriteria,
      };
    })
    .filter((u): u is UserStory => u !== null);

  if (userStories.length === 0) {
    throw new Error('User stories response failed validation (no valid stories found).');
  }

  return { userStories: enforceUserStoryConsistency(userStories, analysis) };
}

export async function generateUserStories(
  requirementsText: string,
  requirementAnalysis?: RequirementAnalysisResult
): Promise<UserStoryResult> {
  const authoritativeBlock = buildAuthoritativeContextText(requirementAnalysis);

  const prompt = `Generate focused, well-scoped user stories with testable Given-When-Then acceptance criteria strictly aligned with the authoritative Requirement Analysis.

Original Requirements:
"""
${requirementsText}
"""
${authoritativeBlock}
Instructions:
1. Separate distinct functionalities into focused user stories rather than combining multiple unrelated workflows into one oversized story. Do NOT create filler stories just to raise the count.
2. Do NOT generate stories for explicit [Scope Exclusion] items or unstated features.
3. Follow grammatically natural wording: "As a [user], I want [functionality], so that [benefit]."
4. Cite exact upstream "requirementRefs" (and "findingRefs" where unresolved/conflicting).
5. Preserve upstream status strictly:
   - [Confirmed] requirement -> "basis": "Confirmed Requirement" (unless introducing an implied step).
   - [Contradictory] requirement -> "basis": "Blocked by Contradiction". NEVER pick one interpretation; describe the decision needed in "decisionNeeded" and mark acceptance criteria "status": "Blocked by Contradiction".
   - [Ambiguous] or [Incomplete] requirement -> "basis": "Needs Clarification" and mark dependent acceptance criteria accordingly.
6. Every acceptance criterion must be specific, testable, and explicitly marked if it depends on an assumption or unresolved decision.`;

  return callStructuredGemini(prompt, USER_STORY_SCHEMA, (parsed) =>
    validateUserStories(parsed, requirementAnalysis)
  );
}

// ---------- 4. Test Case Generator ----------

const TEST_CASE_SCHEMA = {
  type: 'object',
  properties: {
    testCases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          scenario: { type: 'string' },
          basis: { type: 'string', enum: VALID_TEST_BASIS },
          requirementRefs: {
            type: 'array',
            items: { type: 'string' },
          },
          findingRefs: {
            type: 'array',
            items: { type: 'string' },
          },
          relatedStoryIds: {
            type: 'array',
            items: { type: 'string' },
          },
          relatedEdgeCaseIds: {
            type: 'array',
            items: { type: 'string' },
          },
          sourceRequirementRef: { type: 'string' },
          testDataNote: {
            type: 'string',
            description: 'If using illustrative example values (e.g. sample email, password, or count) that are NOT hard requirements, clarify here that they are test data only. Empty string otherwise.',
          },
          decisionNeeded: { type: 'string' },
          assumptionNote: { type: 'string' },
          preconditions: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
          expectedResult: { type: 'string' },
          testType: { type: 'string', enum: VALID_TEST_TYPES },
          priority: { type: 'string', enum: VALID_SEVERITIES },
        },
        required: [
          'id',
          'scenario',
          'basis',
          'requirementRefs',
          'findingRefs',
          'relatedStoryIds',
          'relatedEdgeCaseIds',
          'sourceRequirementRef',
          'testDataNote',
          'decisionNeeded',
          'assumptionNote',
          'preconditions',
          'steps',
          'expectedResult',
          'testType',
          'priority',
        ],
      },
    },
  },
  required: ['testCases'],
};

function validateTestCases(
  raw: unknown,
  analysis?: RequirementAnalysisResult,
  stories?: UserStory[],
  edgeCases?: EdgeCase[]
): TestCaseResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Test cases response failed validation (expected JSON object).');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.testCases) || obj.testCases.length === 0) {
    throw new Error('Test cases response failed validation (missing testCases list).');
  }

  const testCases: TestCase[] = obj.testCases
    .map((item, idx): TestCase | null => {
      if (!item || typeof item !== 'object') return null;
      const t = item as Record<string, unknown>;
      const scenario = asNonEmptyString(t.scenario);
      const expectedResult = asNonEmptyString(t.expectedResult);
      const steps = Array.isArray(t.steps)
        ? t.steps.map((s) => asNonEmptyString(s)).filter(Boolean)
        : [];
      if (!scenario || !expectedResult || steps.length === 0) return null;
      return {
        id: `TC-${String(idx + 1).padStart(3, '0')}`,
        scenario,
        basis: asTestBasis(t.basis),
        requirementRefs: parseRefList(t.requirementRefs),
        findingRefs: parseRefList(t.findingRefs),
        relatedStoryIds: parseRefList(t.relatedStoryIds),
        relatedEdgeCaseIds: parseRefList(t.relatedEdgeCaseIds),
        sourceRequirementRef: asOptionalString(t.sourceRequirementRef),
        testDataNote: asOptionalString(t.testDataNote),
        decisionNeeded: asOptionalString(t.decisionNeeded),
        assumptionNote: asOptionalString(t.assumptionNote),
        preconditions: asNonEmptyString(
          t.preconditions,
          'System is available and in a clean initial state.'
        ),
        steps,
        expectedResult,
        testType: asTestType(t.testType),
        priority: asSeverity(t.priority),
      };
    })
    .filter((t): t is TestCase => t !== null);

  if (testCases.length === 0) {
    throw new Error('Test cases response failed validation (no valid test cases found).');
  }

  return {
    testCases: enforceTestCaseConsistency(testCases, analysis, stories, edgeCases),
  };
}

export async function generateTestCases(
  requirementsText: string,
  context?: {
    requirementAnalysis?: RequirementAnalysisResult;
    edgeCases?: EdgeCase[];
    userStories?: UserStory[];
  }
): Promise<TestCaseResult> {
  const authoritativeBlock = buildAuthoritativeContextText(
    context?.requirementAnalysis,
    context?.edgeCases,
    context?.userStories
  );

  const prompt = `Generate a non-repetitive, traceable QA test suite grounded in the authoritative Requirement Analysis, Edge Cases, and User Stories below.

Original Requirements:
"""
${requirementsText}
"""
${authoritativeBlock}
Instructions:
1. Scale test case count to the real scope and complexity of the requirements (typically 5 to 12 unique cases; avoid duplicates verifying the same rule twice).
2. Cover relevant test types accurately: "Positive", "Negative", "Validation", "Boundary" (only for true boundary/limit conditions), and "Failure".
3. Link every test case to exact upstream "requirementRefs", plus "findingRefs", "relatedStoryIds", and "relatedEdgeCaseIds" where applicable.
4. Preserve upstream classifications strictly:
   - Never treat a [Contradictory] requirement as confirmed! Set "basis": "Blocked by Contradiction", state "decisionNeeded", and do NOT write a definitive expectedResult favoring one side.
   - If a requirement is [Ambiguous] or [Incomplete], set "basis": "Needs Clarification" and explain what decision is required.
   - If a test relies on unconfirmed UI controls, limits, or defaults, set "basis": "Depends on Assumption" and fill "assumptionNote".
5. Do NOT invent system limits, validation rules, or response times. Whenever using example inputs (e.g., a sample string, number, or email), note in "testDataNote" that they are illustrative test data only — not system requirements.
6. Respect explicit [Scope Exclusion] requirements — test that excluded behaviors stay clearly out of scope only if relevant, never assume they exist.`;

  return callStructuredGemini(prompt, TEST_CASE_SCHEMA, (parsed) =>
    validateTestCases(
      parsed,
      context?.requirementAnalysis,
      context?.userStories,
      context?.edgeCases
    )
  );
}

export { mapGeminiError };
