export type Severity = 'High' | 'Medium' | 'Low';
export type EdgeCaseImportance = 'Essential' | 'Important' | 'Advanced / Optional';
export type TestType = 'Positive' | 'Negative' | 'Boundary' | 'Validation' | 'Failure';
export type QualityLevel = 'Strong' | 'Needs Refinement' | 'Incomplete' | 'High Risk';

export type RequirementStatus =
  | 'Confirmed'
  | 'Ambiguous'
  | 'Contradictory'
  | 'Incomplete'
  | 'Scope Exclusion';

export type ModuleKey = 'requirements' | 'edge-cases' | 'user-stories' | 'test-cases';
export type ModuleStatus = 'not_run' | 'completed' | 'outdated' | 'failed';

export type NavSection =
  | 'dashboard'
  | 'requirements'
  | 'edge-cases'
  | 'user-stories'
  | 'test-cases'
  | 'history';

export type IssueKind =
  | 'Ambiguity'
  | 'Missing Detail'
  | 'Inconsistency'
  | 'Unresolved Question'
  | 'Optional Recommendation';

export type StoryBasis =
  | 'Confirmed Requirement'
  | 'Implied Flow'
  | 'Needs Clarification'
  | 'Depends on Assumption'
  | 'Blocked by Contradiction';

export type TestBasis =
  | 'Confirmed Requirement'
  | 'Depends on Assumption'
  | 'Needs Clarification'
  | 'Blocked by Contradiction';

export type EdgeCaseBasis =
  | 'Confirmed Requirement'
  | 'Proposed Behavior'
  | 'Needs Clarification'
  | 'Blocked by Contradiction';

export interface IdentifiedRequirement {
  id: string;
  statement: string;
  sourceQuote: string;
  category?: string;
  status: RequirementStatus;
  /** Short note explaining why it is Ambiguous, Contradictory, Incomplete, or Excluded. */
  statusReason?: string;
  /** IDs of other requirements this item conflicts with (e.g. ["R4"]). */
  conflictWith?: string[];
}

export interface RequirementIssue {
  id: string;
  title: string;
  kind: IssueKind;
  confirmedRequirementRef?: string;
  requirementRefs?: string[];
  relevantText: string;
  whatIsStated?: string;
  whatIsUnclear?: string;
  /** Preserved competing interpretations when kind is Inconsistency or Ambiguity. */
  competingInterpretations?: string[];
  description: string;
  whyItMatters: string;
  suggestedImprovement: string;
  decisionNeeded?: string;
  proposedDefault?: string;
  requiresConfirmation?: boolean;
  severity: Severity;
}

export interface RequirementAnalysisResult {
  revisionId?: string;
  projectTitle: string;
  requirementCount: number;
  identifiedRequirements?: IdentifiedRequirement[];
  qualityAssessment: QualityLevel;
  overallSummary: string;
  keyStrengths: string[];
  issues: RequirementIssue[];
}

export interface EdgeCase {
  id: string;
  title: string;
  category: string;
  importance?: EdgeCaseImportance;
  importanceReason?: string;
  basis?: EdgeCaseBasis;
  requirementRefs?: string[];
  findingRefs?: string[];
  sourceRequirementRef?: string;
  triggerCondition?: string;
  whyItMatters?: string;
  confirmedExpectedBehavior?: string;
  proposedBehavior?: string;
  decisionNeeded?: string;
  assumptionNote?: string;
  description: string;
  expectedBehavior: string;
  priority: Severity;
}

export interface EdgeCaseResult {
  edgeCases: EdgeCase[];
}

export interface AcceptanceCriterion {
  given: string;
  when: string;
  then: string;
  status?: 'Confirmed' | 'Depends on Assumption' | 'Needs Clarification' | 'Blocked by Contradiction';
  isAssumedDetail?: boolean;
  note?: string;
}

export interface UserStory {
  id: string;
  role: string;
  functionality: string;
  benefit: string;
  storyText: string;
  priority: Severity;
  basis?: StoryBasis;
  requirementRefs?: string[];
  findingRefs?: string[];
  sourceRequirementRef?: string;
  decisionNeeded?: string;
  assumptionNote?: string;
  acceptanceCriteria: AcceptanceCriterion[];
}

export interface UserStoryResult {
  userStories: UserStory[];
}

export interface TestCase {
  id: string;
  scenario: string;
  basis?: TestBasis;
  requirementRefs?: string[];
  findingRefs?: string[];
  relatedStoryIds?: string[];
  relatedEdgeCaseIds?: string[];
  sourceRequirementRef?: string;
  testDataNote?: string;
  decisionNeeded?: string;
  assumptionNote?: string;
  preconditions: string;
  steps: string[];
  expectedResult: string;
  testType: TestType;
  priority: Severity;
}

export interface TestCaseResult {
  testCases: TestCase[];
}

export interface SectionSources {
  requirements?: string;
  edgeCases?: string;
  userStories?: string;
  testCases?: string;
}

export interface UpstreamRevisionRefs {
  edgeCases?: string;
  userStories?: string;
  testCases?: string;
}

export interface AuditRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  requirementsText: string;
  requirementAnalysis: RequirementAnalysisResult | null;
  edgeCases: EdgeCase[] | null;
  userStories: UserStory[] | null;
  testCases: TestCase[] | null;
  sources?: SectionSources;
  upstreamRevisions?: UpstreamRevisionRefs;
}

export interface WorkspaceState {
  sourceHistoryId: string | null;
  title: string;
  requirementsText: string;
  requirementAnalysis: RequirementAnalysisResult | null;
  edgeCases: EdgeCase[] | null;
  userStories: UserStory[] | null;
  testCases: TestCase[] | null;
  sources: SectionSources;
  upstreamRevisions: UpstreamRevisionRefs;
  failedForText: Partial<Record<ModuleKey, string>>;
}

export interface FullAuditResponse {
  requirementAnalysis: RequirementAnalysisResult;
  edgeCases: EdgeCase[];
  userStories: UserStory[];
  testCases: TestCase[];
}
