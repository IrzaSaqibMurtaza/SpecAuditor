import type {
  EdgeCase,
  EdgeCaseBasis,
  IdentifiedRequirement,
  RequirementAnalysisResult,
  RequirementIssue,
  RequirementStatus,
  StoryBasis,
  TestBasis,
  TestCase,
  UserStory,
} from '../src/types/audit';

/**
 * Shared deterministic consistency engine.
 *
 * Ensures that Requirement Analysis is the single authoritative source of truth
 * and that downstream sections (Edge Cases, User Stories, Test Cases) cannot
 * silently override contradictions, ambiguities, or unresolved decisions.
 */

export function parseRefList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => (typeof item === 'string' ? item.trim().toUpperCase() : ''))
          .filter(Boolean)
      )
    );
  }
  if (typeof raw === 'string' && raw.trim()) {
    return Array.from(
      new Set(
        raw
          .split(/[\s,;]+/)
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^(R\d+|REQ-\d+|US-\d+|EC-\d+)$/.test(s))
      )
    );
  }
  return [];
}

function normalizeTextForDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an|is|are|be|to|of|in|on|for|with|when|user|users|system|should|must|can|attempt|attempting|verify|check|test)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapRatio(a: string, b: string): number {
  const wordsA = new Set(normalizeTextForDedup(a).split(' ').filter((w) => w.length > 2));
  const wordsB = new Set(normalizeTextForDedup(b).split(' ').filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let shared = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) shared += 1;
  }
  return shared / Math.min(wordsA.size, wordsB.size);
}

function deduplicateBySimilarity<T>(items: T[], getText: (item: T) => string, threshold = 0.86): T[] {
  const kept: T[] = [];
  for (const item of items) {
    const candidate = getText(item);
    const isDuplicate = kept.some((existing) => tokenOverlapRatio(getText(existing), candidate) >= threshold);
    if (!isDuplicate) kept.push(item);
  }
  return kept;
}

/**
 * Reconciles Requirement Analysis so that:
 * - Every requirement referenced by an Inconsistency finding is marked Contradictory.
 * - Every requirement referenced by an Ambiguity finding (not already Contradictory) is marked Ambiguous.
 * - Every requirement referenced by an Unresolved Question / Missing Detail (not already Contradictory/Ambiguous) is marked Incomplete (unless explicitly a Scope Exclusion).
 * - requirementCount always equals identifiedRequirements.length.
 */
export function reconcileRequirementAnalysis(
  analysis: RequirementAnalysisResult
): RequirementAnalysisResult {
  const requirements: IdentifiedRequirement[] = (analysis.identifiedRequirements ?? []).map((req) => {
    const isScopeExclusion =
      req.status === 'Scope Exclusion' ||
      (typeof req.category === 'string' && /scope\s*exclus|out\s*of\s*scope/i.test(req.category));
    return {
      ...req,
      status: isScopeExclusion ? 'Scope Exclusion' : req.status,
      conflictWith: Array.isArray(req.conflictWith)
        ? Array.from(new Set(req.conflictWith.map((c) => c.trim().toUpperCase()).filter((c) => c && c !== req.id)))
        : [],
    };
  });

  const reqById = new Map<string, IdentifiedRequirement>();
  for (const req of requirements) {
    reqById.set(req.id.toUpperCase(), req);
  }

  const normalizedIssues: RequirementIssue[] = analysis.issues.map((issue) => {
    const refs = parseRefList(issue.requirementRefs?.length ? issue.requirementRefs : issue.confirmedRequirementRef)
      .filter((id) => reqById.has(id));

    return {
      ...issue,
      requirementRefs: refs,
      confirmedRequirementRef: refs.length > 0 ? refs.join(', ') : issue.confirmedRequirementRef,
      competingInterpretations: Array.isArray(issue.competingInterpretations)
        ? issue.competingInterpretations.map((s) => s.trim()).filter(Boolean)
        : undefined,
    };
  });

  // Escalate upstream requirement status deterministically based on findings
  for (const issue of normalizedIssues) {
    const refs = issue.requirementRefs ?? [];
    if (refs.length === 0) continue;

    if (issue.kind === 'Inconsistency') {
      for (const id of refs) {
        const req = reqById.get(id);
        if (!req || req.status === 'Scope Exclusion') continue;
        req.status = 'Contradictory';
        req.statusReason = req.statusReason || issue.title;
        const others = refs.filter((other) => other !== id);
        if (others.length > 0) {
          req.conflictWith = Array.from(new Set([...(req.conflictWith ?? []), ...others]));
        }
      }
    } else if (issue.kind === 'Ambiguity') {
      for (const id of refs) {
        const req = reqById.get(id);
        if (!req || req.status === 'Scope Exclusion' || req.status === 'Contradictory') continue;
        req.status = 'Ambiguous';
        req.statusReason = req.statusReason || issue.title;
      }
    } else if (issue.kind === 'Missing Detail' || issue.kind === 'Unresolved Question') {
      for (const id of refs) {
        const req = reqById.get(id);
        if (
          !req ||
          req.status === 'Scope Exclusion' ||
          req.status === 'Contradictory' ||
          req.status === 'Ambiguous'
        ) {
          continue;
        }
        // Only escalate Confirmed to Incomplete when the finding explicitly requires confirmation
        // or identifies a blocking unresolved question.
        if (issue.kind === 'Unresolved Question' || issue.severity === 'High') {
          req.status = 'Incomplete';
          req.statusReason = req.statusReason || issue.title;
        }
      }
    }
  }

  // Ensure bidirectional conflict links
  for (const req of requirements) {
    if (!req.conflictWith) continue;
    for (const otherId of req.conflictWith) {
      const other = reqById.get(otherId);
      if (other) {
        other.status = other.status === 'Scope Exclusion' ? other.status : 'Contradictory';
        other.conflictWith = Array.from(new Set([...(other.conflictWith ?? []), req.id]));
      }
    }
  }

  const requirementCount = requirements.length > 0 ? requirements.length : 1;

  return {
    ...analysis,
    revisionId: analysis.revisionId || `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    requirementCount,
    identifiedRequirements: requirements,
    issues: normalizedIssues,
  };
}

interface UpstreamSignal {
  hasContradiction: boolean;
  hasAmbiguousOrIncomplete: boolean;
  hasUnresolvedFinding: boolean;
  reasons: string[];
  decisions: string[];
  validReqRefs: string[];
  validFindingRefs: string[];
  validStoryRefs: string[];
  validEdgeRefs: string[];
}

function inspectUpstreamSignal(
  rawReqRefs: string[],
  rawFindingRefs: string[],
  analysis: RequirementAnalysisResult | undefined,
  rawStoryRefs: string[] = [],
  rawEdgeRefs: string[] = [],
  validStoryIds?: Set<string>,
  validEdgeIds?: Set<string>
): UpstreamSignal {
  if (!analysis) {
    return {
      hasContradiction: false,
      hasAmbiguousOrIncomplete: false,
      hasUnresolvedFinding: false,
      reasons: [],
      decisions: [],
      validReqRefs: rawReqRefs,
      validFindingRefs: rawFindingRefs,
      validStoryRefs: rawStoryRefs,
      validEdgeRefs: rawEdgeRefs,
    };
  }

  const reqById = new Map<string, IdentifiedRequirement>();
  for (const r of analysis.identifiedRequirements ?? []) {
    reqById.set(r.id.toUpperCase(), r);
  }
  const issueById = new Map<string, RequirementIssue>();
  for (const issue of analysis.issues) {
    issueById.set(issue.id.toUpperCase(), issue);
  }

  const validReqRefs = rawReqRefs.filter((id) => reqById.has(id));
  const validFindingRefs = rawFindingRefs.filter((id) => issueById.has(id));
  const validStoryRefs = validStoryIds
    ? rawStoryRefs.filter((id) => validStoryIds.has(id))
    : rawStoryRefs;
  const validEdgeRefs = validEdgeIds
    ? rawEdgeRefs.filter((id) => validEdgeIds.has(id))
    : rawEdgeRefs;

  let hasContradiction = false;
  let hasAmbiguousOrIncomplete = false;
  let hasUnresolvedFinding = false;
  const reasons: string[] = [];
  const decisions: string[] = [];

  for (const id of validReqRefs) {
    const req = reqById.get(id)!;
    const st: RequirementStatus = req.status;
    if (st === 'Contradictory') {
      hasContradiction = true;
      const conflictNote =
        req.conflictWith && req.conflictWith.length > 0
          ? ` (conflicts with ${req.conflictWith.join(', ')})`
          : '';
      reasons.push(`${req.id} is marked Contradictory${conflictNote}: ${req.statusReason ?? req.statement}`);
      decisions.push(`Resolve contradiction involving ${req.id}${conflictNote} before finalizing behavior.`);
    } else if (st === 'Ambiguous' || st === 'Incomplete') {
      hasAmbiguousOrIncomplete = true;
      reasons.push(`${req.id} is marked ${st}: ${req.statusReason ?? req.statement}`);
      decisions.push(`Clarify ${req.id} (${req.statusReason ?? 'unspecified detail'}).`);
    }
  }

  for (const fid of validFindingRefs) {
    const issue = issueById.get(fid)!;
    if (issue.kind === 'Inconsistency') {
      hasContradiction = true;
      reasons.push(`${issue.id} identifies an inconsistency: ${issue.title}`);
      decisions.push(issue.decisionNeeded || issue.suggestedImprovement);
    } else if (issue.kind === 'Unresolved Question' || issue.kind === 'Ambiguity') {
      hasUnresolvedFinding = true;
      reasons.push(`${issue.id} (${issue.kind}): ${issue.title}`);
      decisions.push(issue.decisionNeeded || issue.suggestedImprovement);
    }
  }

  return {
    hasContradiction,
    hasAmbiguousOrIncomplete,
    hasUnresolvedFinding,
    reasons: Array.from(new Set(reasons)),
    decisions: Array.from(new Set(decisions.filter(Boolean))),
    validReqRefs,
    validFindingRefs,
    validStoryRefs,
    validEdgeRefs,
  };
}

/**
 * Enforces authoritative upstream Requirement Analysis status on all Edge Cases,
 * removes duplicate scenarios, and strips invalid references.
 */
export function enforceEdgeCaseConsistency(
  edgeCases: EdgeCase[],
  analysis?: RequirementAnalysisResult
): EdgeCase[] {
  const deduped = deduplicateBySimilarity(edgeCases, (e) => `${e.title} ${e.description}`, 0.84);

  return deduped.map((ec, idx): EdgeCase => {
    const rawReqRefs = parseRefList(
      ec.requirementRefs?.length ? ec.requirementRefs : ec.sourceRequirementRef
    );
    const rawFindingRefs = parseRefList(ec.findingRefs);
    const sig = inspectUpstreamSignal(rawReqRefs, rawFindingRefs, analysis);

    let basis: EdgeCaseBasis = ec.basis ?? (ec.assumptionNote ? 'Proposed Behavior' : 'Confirmed Requirement');
    let decisionNeeded = ec.decisionNeeded;
    let assumptionNote = ec.assumptionNote;
    let confirmedExpectedBehavior = ec.confirmedExpectedBehavior;
    let proposedBehavior = ec.proposedBehavior;

    if (sig.hasContradiction) {
      basis = 'Blocked by Contradiction';
      confirmedExpectedBehavior = undefined;
      proposedBehavior = proposedBehavior ?? ec.expectedBehavior;
      decisionNeeded =
        decisionNeeded ??
        sig.decisions[0] ??
        'Resolve the upstream requirement contradiction before finalizing expected behavior.';
      assumptionNote = [assumptionNote, sig.reasons[0]].filter(Boolean).join(' ');
    } else if (sig.hasAmbiguousOrIncomplete || sig.hasUnresolvedFinding) {
      if (basis === 'Confirmed Requirement') {
        basis = 'Needs Clarification';
      }
      if (!decisionNeeded && sig.decisions[0]) {
        decisionNeeded = sig.decisions[0];
      }
      if (!proposedBehavior && ec.expectedBehavior) {
        proposedBehavior = ec.expectedBehavior;
        confirmedExpectedBehavior = undefined;
      }
      if (!assumptionNote && sig.reasons[0]) {
        assumptionNote = sig.reasons[0];
      }
    }

    const expectedBehavior =
      basis === 'Blocked by Contradiction'
        ? `Unresolved due to upstream contradiction. ${decisionNeeded ?? ''}`.trim()
        : ec.expectedBehavior;

    return {
      ...ec,
      id: `EC-${String(idx + 1).padStart(2, '0')}`,
      basis,
      requirementRefs: sig.validReqRefs,
      findingRefs: sig.validFindingRefs,
      confirmedExpectedBehavior,
      proposedBehavior,
      decisionNeeded,
      assumptionNote: assumptionNote || undefined,
      expectedBehavior,
    };
  });
}

/**
 * Enforces authoritative upstream Requirement Analysis status on all User Stories
 * and their acceptance criteria so conflicting or unresolved requirements are
 * never presented as confirmed functionality.
 */
export function enforceUserStoryConsistency(
  stories: UserStory[],
  analysis?: RequirementAnalysisResult
): UserStory[] {
  const deduped = deduplicateBySimilarity(stories, (s) => s.storyText, 0.88);

  return deduped.map((story, idx): UserStory => {
    const rawReqRefs = parseRefList(
      story.requirementRefs?.length ? story.requirementRefs : story.sourceRequirementRef
    );
    const rawFindingRefs = parseRefList(story.findingRefs);
    const sig = inspectUpstreamSignal(rawReqRefs, rawFindingRefs, analysis);

    let basis: StoryBasis = story.basis ?? 'Confirmed Requirement';
    let decisionNeeded = story.decisionNeeded;
    let assumptionNote = story.assumptionNote;

    if (sig.hasContradiction) {
      basis = 'Blocked by Contradiction';
      decisionNeeded =
        decisionNeeded ??
        sig.decisions[0] ??
        'Resolve the contradicting requirements before finalizing this user story.';
      assumptionNote = [assumptionNote, sig.reasons[0]].filter(Boolean).join(' ');
    } else if (sig.hasAmbiguousOrIncomplete || sig.hasUnresolvedFinding) {
      if (basis === 'Confirmed Requirement' || basis === 'Implied Flow') {
        basis = 'Needs Clarification';
      }
      decisionNeeded = decisionNeeded ?? sig.decisions[0];
      assumptionNote = assumptionNote ?? sig.reasons[0];
    }

    const acceptanceCriteria = story.acceptanceCriteria.map((ac) => {
      if (basis === 'Blocked by Contradiction') {
        return {
          ...ac,
          status: 'Blocked by Contradiction' as const,
          isAssumedDetail: true,
          note: ac.note || decisionNeeded || 'Blocked until upstream contradiction is resolved.',
        };
      }
      if (basis === 'Needs Clarification' && (ac.status === 'Confirmed' || !ac.status)) {
        return {
          ...ac,
          status: 'Needs Clarification' as const,
          isAssumedDetail: true,
          note: ac.note || decisionNeeded || 'Depends on clarifying the upstream requirement.',
        };
      }
      if (ac.isAssumedDetail && (!ac.status || ac.status === 'Confirmed')) {
        return {
          ...ac,
          status: 'Depends on Assumption' as const,
        };
      }
      return {
        ...ac,
        status: ac.status ?? 'Confirmed',
      };
    });

    return {
      ...story,
      id: `US-${String(idx + 1).padStart(2, '0')}`,
      basis,
      requirementRefs: sig.validReqRefs,
      findingRefs: sig.validFindingRefs,
      decisionNeeded,
      assumptionNote: assumptionNote || undefined,
      acceptanceCriteria,
    };
  });
}

/**
 * Enforces authoritative upstream Requirement Analysis (and upstream Story / Edge Case
 * statuses) on all Test Cases, preventing speculative or conflicting behaviors from
 * appearing as confirmed QA scope.
 */
export function enforceTestCaseConsistency(
  testCases: TestCase[],
  analysis?: RequirementAnalysisResult,
  stories?: UserStory[],
  edgeCases?: EdgeCase[]
): TestCase[] {
  const deduped = deduplicateBySimilarity(
    testCases,
    (t) => `${t.scenario} ${t.expectedResult}`,
    0.84
  );

  const storyById = new Map<string, UserStory>();
  const validStoryIds = new Set<string>();
  for (const s of stories ?? []) {
    storyById.set(s.id.toUpperCase(), s);
    validStoryIds.add(s.id.toUpperCase());
  }
  const edgeById = new Map<string, EdgeCase>();
  const validEdgeIds = new Set<string>();
  for (const e of edgeCases ?? []) {
    edgeById.set(e.id.toUpperCase(), e);
    validEdgeIds.add(e.id.toUpperCase());
  }

  return deduped.map((tc, idx): TestCase => {
    const rawReqRefs = parseRefList(
      tc.requirementRefs?.length ? tc.requirementRefs : tc.sourceRequirementRef
    );
    const rawFindingRefs = parseRefList(tc.findingRefs);
    const rawStoryRefs = parseRefList(tc.relatedStoryIds);
    const rawEdgeRefs = parseRefList(tc.relatedEdgeCaseIds);

    const sig = inspectUpstreamSignal(
      rawReqRefs,
      rawFindingRefs,
      analysis,
      rawStoryRefs,
      rawEdgeRefs,
      validStoryIds.size > 0 ? validStoryIds : undefined,
      validEdgeIds.size > 0 ? validEdgeIds : undefined
    );

    // Also inherit blocked/unresolved status from linked User Stories and Edge Cases
    for (const sid of sig.validStoryRefs) {
      const s = storyById.get(sid);
      if (!s) continue;
      if (s.basis === 'Blocked by Contradiction') {
        sig.hasContradiction = true;
        sig.reasons.push(`Linked story ${s.id} is blocked by a contradiction.`);
        if (s.decisionNeeded) sig.decisions.push(s.decisionNeeded);
      } else if (s.basis === 'Needs Clarification' || s.basis === 'Depends on Assumption') {
        sig.hasAmbiguousOrIncomplete = true;
        sig.reasons.push(`Linked story ${s.id} is marked ${s.basis}.`);
        if (s.decisionNeeded) sig.decisions.push(s.decisionNeeded);
      }
    }
    for (const eid of sig.validEdgeRefs) {
      const e = edgeById.get(eid);
      if (!e) continue;
      if (e.basis === 'Blocked by Contradiction') {
        sig.hasContradiction = true;
        sig.reasons.push(`Linked edge case ${e.id} is blocked by a contradiction.`);
        if (e.decisionNeeded) sig.decisions.push(e.decisionNeeded);
      } else if (e.basis === 'Needs Clarification') {
        sig.hasAmbiguousOrIncomplete = true;
        sig.reasons.push(`Linked edge case ${e.id} needs clarification.`);
        if (e.decisionNeeded) sig.decisions.push(e.decisionNeeded);
      }
    }

    let basis: TestBasis = tc.basis ?? 'Confirmed Requirement';
    let decisionNeeded = tc.decisionNeeded;
    let assumptionNote = tc.assumptionNote;

    if (sig.hasContradiction) {
      basis = 'Blocked by Contradiction';
      decisionNeeded =
        decisionNeeded ??
        sig.decisions[0] ??
        'Resolve the upstream requirement contradiction before finalizing the expected result.';
      assumptionNote = assumptionNote || sig.reasons[0];
    } else if (sig.hasAmbiguousOrIncomplete || sig.hasUnresolvedFinding) {
      if (basis === 'Confirmed Requirement') {
        basis = 'Needs Clarification';
      }
      decisionNeeded = decisionNeeded ?? sig.decisions[0];
      assumptionNote = assumptionNote || sig.reasons[0];
    } else if (basis === 'Depends on Assumption' && !assumptionNote) {
      assumptionNote = 'Relies on a behavior or limit not explicitly confirmed in the requirements.';
    }

    const expectedResult =
      basis === 'Blocked by Contradiction'
        ? `Pending resolution of upstream contradiction: ${decisionNeeded ?? 'Confirm which requirement takes precedence.'}`
        : tc.expectedResult;

    return {
      ...tc,
      id: `TC-${String(idx + 1).padStart(3, '0')}`,
      basis,
      requirementRefs: sig.validReqRefs,
      findingRefs: sig.validFindingRefs,
      relatedStoryIds: sig.validStoryRefs,
      relatedEdgeCaseIds: sig.validEdgeRefs,
      decisionNeeded,
      assumptionNote: assumptionNote || undefined,
      expectedResult,
    };
  });
}

/**
 * Formats authoritative Requirement Analysis context cleanly for downstream AI prompts.
 */
export function buildAuthoritativeContextText(
  analysis?: RequirementAnalysisResult,
  edgeCases?: EdgeCase[],
  stories?: UserStory[]
): string {
  if (!analysis) return '';

  const reqLines = (analysis.identifiedRequirements ?? [])
    .map((r) => {
      const conflict = r.conflictWith?.length ? ` [CONFLICTS WITH: ${r.conflictWith.join(', ')}]` : '';
      const reason = r.statusReason ? ` — ${r.statusReason}` : '';
      return `- ${r.id} [${r.status}]${conflict}: ${r.statement}${reason}`;
    })
    .join('\n');

  const issueLines = analysis.issues
    .filter((i) => i.kind === 'Inconsistency' || i.kind === 'Ambiguity' || i.kind === 'Unresolved Question' || i.requiresConfirmation)
    .map((i) => {
      const refs = i.requirementRefs?.length ? ` (refs: ${i.requirementRefs.join(', ')})` : '';
      const alts = i.competingInterpretations?.length
        ? ` | Competing interpretations: ${i.competingInterpretations.join(' OR ')}`
        : '';
      const def = i.proposedDefault ? ` | Proposed default (NOT confirmed): ${i.proposedDefault}` : '';
      return `- ${i.id} [${i.kind}]${refs}: ${i.title}${alts}${def}`;
    })
    .join('\n');

  const storyLines =
    stories && stories.length > 0
      ? `\nAuthoritative User Stories:\n${stories
          .map(
            (s) =>
              `- ${s.id} [${s.basis ?? 'Confirmed Requirement'}] (refs: ${(s.requirementRefs ?? []).join(', ') || 'none'}): ${s.storyText}`
          )
          .join('\n')}\n`
      : '';

  const edgeLines =
    edgeCases && edgeCases.length > 0
      ? `\nAuthoritative Edge Cases:\n${edgeCases
          .map(
            (e) =>
              `- ${e.id} [${e.basis ?? 'Confirmed Requirement'} | ${e.importance ?? e.priority}] (refs: ${(e.requirementRefs ?? []).join(', ') || 'none'}): ${e.title}`
          )
          .join('\n')}\n`
      : '';

  return `
AUTHORITATIVE REQUIREMENT ANALYSIS (Single Source of Truth — DO NOT override or silently resolve conflicts):
Extracted Requirements:
${reqLines || '(none)'}

Unresolved Findings, Ambiguities & Contradictions:
${issueLines || '(none)'}
${edgeLines}${storyLines}
MANDATORY RULES:
- Reference actual requirement IDs (R1, R2, ...) and finding IDs (REQ-01, ...) wherever applicable.
- If a requirement is [Contradictory], NEVER treat either side as confirmed. Mark dependent items as "Blocked by Contradiction" and preserve competing interpretations.
- If a requirement is [Ambiguous] or [Incomplete], mark dependent items as "Needs Clarification" or "Depends on Assumption" — NEVER "Confirmed Requirement".
- If a requirement is [Scope Exclusion], do NOT generate edge cases, user stories, or test cases that treat the excluded capability as in-scope expected behavior or missing functionality.
- Proposed defaults are NOT confirmed requirements.
`;
}
