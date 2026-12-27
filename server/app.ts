import express, { type Request, type Response } from 'express';
import {
  analyzeRequirements,
  detectEdgeCases,
  generateTestCases,
  generateUserStories,
  mapGeminiError,
} from './gemini.js';
import type {
  EdgeCase,
  FullAuditResponse,
  RequirementAnalysisResult,
  UserStory,
} from '../src/types/audit';

const MIN_REQUIREMENTS_LENGTH = 10;
const MAX_REQUIREMENTS_LENGTH = 15000;

function validateRequirementsInput(
  body: unknown
): { ok: true; text: string } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid request body. Expected JSON object.' };
  }
  const raw = (body as Record<string, unknown>).requirementsText;
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Please provide your software requirements as text.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: 'Requirements text cannot be empty. Enter a feature description or load a sample.',
    };
  }
  if (trimmed.length < MIN_REQUIREMENTS_LENGTH) {
    return {
      ok: false,
      error: `Please enter at least ${MIN_REQUIREMENTS_LENGTH} characters describing your feature or requirement.`,
    };
  }
  if (trimmed.length > MAX_REQUIREMENTS_LENGTH) {
    return {
      ok: false,
      error: `Requirements text exceeds the ${MAX_REQUIREMENTS_LENGTH.toLocaleString()}-character limit. Please shorten it and retry.`,
    };
  }
  return { ok: true, text: trimmed };
}

function asRequirementAnalysis(val: unknown): RequirementAnalysisResult | undefined {
  if (
    val &&
    typeof val === 'object' &&
    Array.isArray((val as RequirementAnalysisResult).issues) &&
    Array.isArray((val as RequirementAnalysisResult).identifiedRequirements)
  ) {
    return val as RequirementAnalysisResult;
  }
  return undefined;
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/audit/requirements', async (req: Request, res: Response) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    try {
      const result = await analyzeRequirements(check.text);
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/audit/edge-cases', async (req: Request, res: Response) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const requirementAnalysis = asRequirementAnalysis(body.requirementAnalysis);
    try {
      const result = await detectEdgeCases(check.text, requirementAnalysis);
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/audit/user-stories', async (req: Request, res: Response) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const requirementAnalysis = asRequirementAnalysis(body.requirementAnalysis);
    try {
      const result = await generateUserStories(check.text, requirementAnalysis);
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/audit/test-cases', async (req: Request, res: Response) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const requirementAnalysis = asRequirementAnalysis(body.requirementAnalysis);
    const edgeCases = Array.isArray(body.edgeCases) ? (body.edgeCases as EdgeCase[]) : undefined;
    const userStories = Array.isArray(body.userStories)
      ? (body.userStories as UserStory[])
      : undefined;
    try {
      const result = await generateTestCases(check.text, {
        requirementAnalysis,
        edgeCases,
        userStories,
      });
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  /**
   * Authoritative 3-stage audit pipeline:
   * 1. Requirement Analysis establishes requirement IDs, statuses, contradictions, and unresolved decisions.
   * 2. Edge Cases & User Stories run concurrently grounded in Stage 1's authoritative analysis.
   * 3. Test Cases run grounded in Stage 1 + Stage 2 (preserving all blocked/unresolved statuses).
   */
  app.post('/api/audit/full', async (req: Request, res: Response) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    try {
      const reqResult = await analyzeRequirements(check.text);

      const [edgeResult, storyResult] = await Promise.all([
        detectEdgeCases(check.text, reqResult),
        generateUserStories(check.text, reqResult),
      ]);

      const testResult = await generateTestCases(check.text, {
        requirementAnalysis: reqResult,
        edgeCases: edgeResult.edgeCases,
        userStories: storyResult.userStories,
      });

      const payload: FullAuditResponse = {
        requirementAnalysis: reqResult,
        edgeCases: edgeResult.edgeCases,
        userStories: storyResult.userStories,
        testCases: testResult.testCases,
      };
      res.json(payload);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  return app;
}
