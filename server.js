// server.ts
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// server/gemini.ts
import { GoogleGenAI } from "@google/genai";
var MODEL_NAME = "gemini-3.5-flash-lite";
var SYSTEM_INSTRUCTION = `You are a senior software requirements analyst and QA engineer with 15+ years of experience auditing specifications before development.
Your analysis must be:
- Strictly grounded in the actual requirements submitted by the user (never return generic boilerplate checklists).
- Technically accurate, concrete, practical, and easy for software developers, students, and business analysts to understand.
- Focused on catching expensive implementation gaps, unstated business rules, security/privacy pitfalls, state transitions, and testable failure modes.
- Written clearly in plain, direct professional English with no fluff or buzzwords.
- Always return strictly valid JSON matching the provided schema.`;
var clientInstance = null;
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets."
    );
    err.statusCode = 500;
    throw err;
  }
  if (!clientInstance) {
    clientInstance = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return clientInstance;
}
function isRetryableError(error) {
  const err = error;
  const code = err?.status ?? err?.statusCode;
  if (code === 429 || code === 500 || code === 503 || code === 504) return true;
  const msg = String(err?.message ?? "").toLowerCase();
  return msg.includes("timeout") || msg.includes("overloaded") || msg.includes("unavailable");
}
function mapGeminiError(error) {
  const err = error;
  const rawMessage = String(err?.message ?? "Unexpected error while contacting Gemini API.");
  const code = err?.status ?? err?.statusCode;
  if (code === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Your Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets."
    };
  }
  if (code === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Gemini API rate limit or quota reached. Please wait a moment and try again, or check your quota in Settings > Secrets."
    };
  }
  if (code === 404 || rawMessage.includes("NOT_FOUND")) {
    return {
      status: 502,
      message: `The requested AI model (${MODEL_NAME}) was not found or is temporarily unavailable.`
    };
  }
  if (code === 400) {
    return {
      status: 400,
      message: `Invalid request sent to the AI service: ${rawMessage}`
    };
  }
  if (err?.statusCode === 500 && rawMessage.includes("GEMINI_API_KEY")) {
    return { status: 500, message: rawMessage };
  }
  if (rawMessage.includes("malformed JSON") || rawMessage.includes("failed validation")) {
    return { status: 502, message: rawMessage };
  }
  return {
    status: 502,
    message: `AI analysis request failed. Please try again. (${rawMessage.slice(0, 180)})`
  };
}
function parseJsonSafe(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new Error("The AI returned an empty response instead of valid JSON.");
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("The AI returned malformed JSON that could not be parsed.");
  }
}
async function callStructuredGemini(prompt, schema, validator) {
  const ai = getAiClient();
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema
        }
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
var VALID_SEVERITIES = ["High", "Medium", "Low"];
var VALID_KINDS = [
  "Ambiguity",
  "Missing Detail",
  "Inconsistency",
  "Implicit Assumption"
];
var VALID_QUALITY = [
  "Strong",
  "Needs Refinement",
  "Incomplete",
  "High Risk"
];
var VALID_TEST_TYPES = ["Positive", "Negative", "Boundary"];
function asNonEmptyString(val, fallback = "") {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : fallback;
}
function asSeverity(val) {
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (normalized === "high") return "High";
    if (normalized === "medium") return "Medium";
    if (normalized === "low") return "Low";
  }
  return "Medium";
}
function asIssueKind(val) {
  if (typeof val === "string") {
    const found = VALID_KINDS.find((k) => k.toLowerCase() === val.trim().toLowerCase());
    if (found) return found;
    const lower = val.toLowerCase();
    if (lower.includes("ambigu") || lower.includes("vague")) return "Ambiguity";
    if (lower.includes("inconsisten") || lower.includes("conflict")) return "Inconsistency";
    if (lower.includes("assumpt")) return "Implicit Assumption";
  }
  return "Missing Detail";
}
function asQualityLevel(val) {
  if (typeof val === "string") {
    const found = VALID_QUALITY.find((q) => q.toLowerCase() === val.trim().toLowerCase());
    if (found) return found;
  }
  return "Needs Refinement";
}
function asTestType(val) {
  if (typeof val === "string") {
    const found = VALID_TEST_TYPES.find((t) => t.toLowerCase() === val.trim().toLowerCase());
    if (found) return found;
  }
  return "Positive";
}
var REQUIREMENT_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    projectTitle: {
      type: "string",
      description: "Short 3-6 word descriptive title for this feature or requirement set."
    },
    requirementCount: {
      type: "integer",
      description: "Total number of distinct functional or non-functional requirements identified in the text."
    },
    qualityAssessment: {
      type: "string",
      enum: VALID_QUALITY,
      description: "Overall specification quality level based on completeness and clarity."
    },
    overallSummary: {
      type: "string",
      description: "Concise 2-3 sentence executive summary of requirement readiness and top risks."
    },
    keyStrengths: {
      type: "array",
      items: { type: "string" },
      description: "Up to 3 short strengths of the current specification."
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "Concise, specific issue title." },
          kind: {
            type: "string",
            enum: VALID_KINDS,
            description: "Classification of the requirement issue."
          },
          relevantText: {
            type: "string",
            description: "Exact phrase or sentence from the submitted requirements related to this issue."
          },
          description: {
            type: "string",
            description: "Clear explanation of what is vague, missing, inconsistent, or assumed."
          },
          whyItMatters: {
            type: "string",
            description: "Concrete risk or problem this could cause during development, security review, or testing."
          },
          suggestedImprovement: {
            type: "string",
            description: "Actionable rewrite or specific rule/question to add to the requirement."
          },
          severity: {
            type: "string",
            enum: VALID_SEVERITIES
          }
        },
        required: [
          "title",
          "kind",
          "relevantText",
          "description",
          "whyItMatters",
          "suggestedImprovement",
          "severity"
        ]
      }
    }
  },
  required: [
    "projectTitle",
    "requirementCount",
    "qualityAssessment",
    "overallSummary",
    "keyStrengths",
    "issues"
  ]
};
function validateRequirementAnalysis(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Requirement analysis response failed validation (expected JSON object).");
  }
  const obj = raw;
  if (!Array.isArray(obj.issues) || obj.issues.length === 0) {
    throw new Error("Requirement analysis response failed validation (missing issues list).");
  }
  const issues = obj.issues.map((item, idx) => {
    if (!item || typeof item !== "object") return null;
    const r = item;
    const title = asNonEmptyString(r.title);
    const description = asNonEmptyString(r.description);
    if (!title || !description) return null;
    return {
      id: `REQ-${String(idx + 1).padStart(2, "0")}`,
      title,
      kind: asIssueKind(r.kind),
      relevantText: asNonEmptyString(r.relevantText, "General specification scope"),
      description,
      whyItMatters: asNonEmptyString(r.whyItMatters, "Could cause rework or inconsistent behavior."),
      suggestedImprovement: asNonEmptyString(
        r.suggestedImprovement,
        "Clarify the expected behavior and constraints before development."
      ),
      severity: asSeverity(r.severity)
    };
  }).filter((i) => i !== null);
  if (issues.length === 0) {
    throw new Error("Requirement analysis response failed validation (no valid issues found).");
  }
  const reqCountRaw = Number(obj.requirementCount);
  const requirementCount = Number.isFinite(reqCountRaw) && reqCountRaw >= 1 ? Math.round(reqCountRaw) : 1;
  return {
    projectTitle: asNonEmptyString(obj.projectTitle, "Requirement Specification Audit"),
    requirementCount,
    qualityAssessment: asQualityLevel(obj.qualityAssessment),
    overallSummary: asNonEmptyString(
      obj.overallSummary,
      "The specification contains gaps that should be clarified before implementation."
    ),
    keyStrengths: Array.isArray(obj.keyStrengths) ? obj.keyStrengths.map((s) => asNonEmptyString(s)).filter(Boolean).slice(0, 4) : [],
    issues
  };
}
async function analyzeRequirements(requirementsText) {
  const prompt = `Audit the following software requirements carefully.

Requirements:
"""
${requirementsText}
"""

Instructions:
1. Count the distinct requirements stated in the text.
2. Identify 6 to 9 substantive issues across:
   - Ambiguity (vague terms, subjective wording, undefined states)
   - Missing Detail (unhandled errors, expiration windows, limits, permissions, notifications, recovery flows)
   - Inconsistency (contradictory statements or conflicting lifecycle rules)
   - Implicit Assumption (things developers would have to guess)
3. Anchor every issue to the actual wording in the submitted requirements using relevantText.
4. Assign realistic severity (High, Medium, Low). Reserve High for blockers, security/data loss risks, or core missing flows.
5. Make every suggestedImprovement concrete and immediately adoptable into a specification.`;
  return callStructuredGemini(prompt, REQUIREMENT_ANALYSIS_SCHEMA, validateRequirementAnalysis);
}
var EDGE_CASE_SCHEMA = {
  type: "object",
  properties: {
    edgeCases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          category: {
            type: "string",
            enum: [
              "Empty or Missing Inputs",
              "Invalid Inputs & Formats",
              "Boundary Values & Limits",
              "Duplicate Submissions",
              "Authentication & Authorization",
              "Network & Server Errors",
              "Concurrent User Actions",
              "Unexpected User Behavior",
              "Data Consistency & Validation"
            ]
          },
          description: {
            type: "string",
            description: "Specific failure scenario grounded in the actual requirements."
          },
          expectedBehavior: {
            type: "string",
            description: "Recommended safe, user-friendly, and consistent system behavior."
          },
          priority: {
            type: "string",
            enum: VALID_SEVERITIES
          }
        },
        required: ["title", "category", "description", "expectedBehavior", "priority"]
      }
    }
  },
  required: ["edgeCases"]
};
function validateEdgeCases(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Edge-case response failed validation (expected JSON object).");
  }
  const obj = raw;
  if (!Array.isArray(obj.edgeCases) || obj.edgeCases.length === 0) {
    throw new Error("Edge-case response failed validation (missing edgeCases list).");
  }
  const edgeCases = obj.edgeCases.map((item, idx) => {
    if (!item || typeof item !== "object") return null;
    const e = item;
    const title = asNonEmptyString(e.title);
    const description = asNonEmptyString(e.description);
    if (!title || !description) return null;
    return {
      id: `EC-${String(idx + 1).padStart(2, "0")}`,
      title,
      category: asNonEmptyString(e.category, "Unexpected User Behavior"),
      description,
      expectedBehavior: asNonEmptyString(
        e.expectedBehavior,
        "Handle gracefully with clear feedback and preserve consistent system state."
      ),
      priority: asSeverity(e.priority)
    };
  }).filter((e) => e !== null);
  if (edgeCases.length === 0) {
    throw new Error("Edge-case response failed validation (no valid scenarios found).");
  }
  return { edgeCases };
}
async function detectEdgeCases(requirementsText) {
  const prompt = `Analyze the following software requirements and uncover concrete, domain-specific edge cases and failure scenarios.

Requirements:
"""
${requirementsText}
"""

Instructions:
1. Generate 7 to 10 distinct edge cases directly tied to the submitted requirements (avoid generic filler).
2. Cover relevant categories from:
   - Empty or Missing Inputs
   - Invalid Inputs & Formats
   - Boundary Values & Limits
   - Duplicate Submissions
   - Authentication & Authorization
   - Network & Server Errors
   - Concurrent User Actions
   - Unexpected User Behavior
   - Data Consistency & Validation
3. For each scenario, describe what specifically triggers the edge case in this system and specify clear expected system behavior.
4. Assign realistic priority (High, Medium, Low).`;
  return callStructuredGemini(prompt, EDGE_CASE_SCHEMA, validateEdgeCases);
}
var USER_STORY_SCHEMA = {
  type: "object",
  properties: {
    userStories: {
      type: "array",
      items: {
        type: "object",
        properties: {
          role: { type: "string", description: "Specific user persona or actor (e.g., new user, returning customer, admin)." },
          functionality: { type: "string", description: "What the user wants to accomplish." },
          benefit: { type: "string", description: "Why it matters or the value gained." },
          storyText: {
            type: "string",
            description: 'Exact format: "As a [user], I want [functionality], so that [benefit]."'
          },
          priority: {
            type: "string",
            enum: VALID_SEVERITIES
          },
          acceptanceCriteria: {
            type: "array",
            items: {
              type: "object",
              properties: {
                given: { type: "string", description: 'Initial context or precondition (without the word "Given").' },
                when: { type: "string", description: 'Specific user or system action (without the word "When").' },
                then: { type: "string", description: 'Observable, verifiable outcome (without the word "Then").' }
              },
              required: ["given", "when", "then"]
            }
          }
        },
        required: ["role", "functionality", "benefit", "storyText", "priority", "acceptanceCriteria"]
      }
    }
  },
  required: ["userStories"]
};
function validateUserStories(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("User stories response failed validation (expected JSON object).");
  }
  const obj = raw;
  if (!Array.isArray(obj.userStories) || obj.userStories.length === 0) {
    throw new Error("User stories response failed validation (missing userStories list).");
  }
  const userStories = obj.userStories.map((item, idx) => {
    if (!item || typeof item !== "object") return null;
    const u = item;
    const role = asNonEmptyString(u.role, "user");
    const functionality = asNonEmptyString(u.functionality);
    const benefit = asNonEmptyString(u.benefit);
    if (!functionality || !benefit) return null;
    const storyText = asNonEmptyString(
      u.storyText,
      `As a ${role}, I want ${functionality}, so that ${benefit}.`
    );
    const criteriaRaw = Array.isArray(u.acceptanceCriteria) ? u.acceptanceCriteria : [];
    const acceptanceCriteria = criteriaRaw.map((c) => {
      if (!c || typeof c !== "object") return null;
      const ac = c;
      const given = asNonEmptyString(ac.given).replace(/^given\s+/i, "");
      const when = asNonEmptyString(ac.when).replace(/^when\s+/i, "");
      const then = asNonEmptyString(ac.then).replace(/^then\s+/i, "");
      if (!given || !when || !then) return null;
      return { given, when, then };
    }).filter((c) => c !== null);
    if (acceptanceCriteria.length === 0) return null;
    return {
      id: `US-${String(idx + 1).padStart(2, "0")}`,
      role,
      functionality,
      benefit,
      storyText,
      priority: asSeverity(u.priority),
      acceptanceCriteria
    };
  }).filter((u) => u !== null);
  if (userStories.length === 0) {
    throw new Error("User stories response failed validation (no valid stories found).");
  }
  return { userStories };
}
async function generateUserStories(requirementsText) {
  const prompt = `Convert the following software requirements into structured, testable user stories with Given-When-Then acceptance criteria.

Requirements:
"""
${requirementsText}
"""

Instructions:
1. Generate 4 to 8 focused user stories covering both primary flows and critical recovery/security flows implied by the requirements.
2. Each storyText MUST follow the exact pattern: "As a [user], I want [functionality], so that [benefit]."
3. Each user story must include 2 to 4 specific, verifiable acceptance criteria in Given-When-Then form (omit the leading words "Given", "When", "Then" in each field).
4. Include at least one failure/edge-case criterion where relevant so developers and testers know how exceptions behave.`;
  return callStructuredGemini(prompt, USER_STORY_SCHEMA, validateUserStories);
}
var TEST_CASE_SCHEMA = {
  type: "object",
  properties: {
    testCases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "Unique test case ID such as TC-001." },
          scenario: { type: "string", description: "Clear title describing what is being verified." },
          preconditions: { type: "string", description: "Required state before running the test." },
          steps: {
            type: "array",
            items: { type: "string" },
            description: "Ordered, concrete, reproducible test steps."
          },
          expectedResult: { type: "string", description: "Specific verifiable outcome." },
          testType: {
            type: "string",
            enum: VALID_TEST_TYPES
          },
          priority: {
            type: "string",
            enum: VALID_SEVERITIES
          }
        },
        required: [
          "id",
          "scenario",
          "preconditions",
          "steps",
          "expectedResult",
          "testType",
          "priority"
        ]
      }
    }
  },
  required: ["testCases"]
};
function validateTestCases(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Test cases response failed validation (expected JSON object).");
  }
  const obj = raw;
  if (!Array.isArray(obj.testCases) || obj.testCases.length === 0) {
    throw new Error("Test cases response failed validation (missing testCases list).");
  }
  const testCases = obj.testCases.map((item, idx) => {
    if (!item || typeof item !== "object") return null;
    const t = item;
    const scenario = asNonEmptyString(t.scenario);
    const expectedResult = asNonEmptyString(t.expectedResult);
    const steps = Array.isArray(t.steps) ? t.steps.map((s) => asNonEmptyString(s)).filter(Boolean) : [];
    if (!scenario || !expectedResult || steps.length === 0) return null;
    return {
      id: `TC-${String(idx + 1).padStart(3, "0")}`,
      scenario,
      preconditions: asNonEmptyString(t.preconditions, "System is available and in a clean initial state."),
      steps,
      expectedResult,
      testType: asTestType(t.testType),
      priority: asSeverity(t.priority)
    };
  }).filter((t) => t !== null);
  if (testCases.length === 0) {
    throw new Error("Test cases response failed validation (no valid test cases found).");
  }
  return { testCases };
}
async function generateTestCases(requirementsText, context) {
  const edgeContext = context?.edgeCases && context.edgeCases.length > 0 ? `
Identified Edge Cases to cover:
${context.edgeCases.slice(0, 10).map((e) => `- ${e.title} (${e.category}): ${e.description}`).join("\n")}
` : "";
  const storyContext = context?.userStories && context.userStories.length > 0 ? `
User Stories & Acceptance Criteria:
${context.userStories.slice(0, 6).map((s) => `- ${s.storyText}`).join("\n")}
` : "";
  const prompt = `Generate a non-repetitive, high-value QA test suite for the following software requirements.

Requirements:
"""
${requirementsText}
"""
${edgeContext}${storyContext}
Instructions:
1. Generate 8 to 12 unique test cases numbered TC-001, TC-002, etc.
2. Provide balanced coverage across Positive, Negative, and Boundary test types.
3. Avoid duplicate or trivially similar test cases; every case must verify a distinct behavior, rule, boundary, or failure mode.
4. Keep preconditions crisp, steps ordered and concrete, and expectedResult objectively verifiable.`;
  return callStructuredGemini(prompt, TEST_CASE_SCHEMA, validateTestCases);
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var MIN_REQUIREMENTS_LENGTH = 10;
var MAX_REQUIREMENTS_LENGTH = 15e3;
function validateRequirementsInput(body) {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request body. Expected JSON object." };
  }
  const raw = body.requirementsText;
  if (typeof raw !== "string") {
    return { ok: false, error: "Please provide your software requirements as text." };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Requirements text cannot be empty. Enter a feature description or load a sample." };
  }
  if (trimmed.length < MIN_REQUIREMENTS_LENGTH) {
    return {
      ok: false,
      error: `Please enter at least ${MIN_REQUIREMENTS_LENGTH} characters describing your feature or requirement.`
    };
  }
  if (trimmed.length > MAX_REQUIREMENTS_LENGTH) {
    return {
      ok: false,
      error: `Requirements text exceeds the ${MAX_REQUIREMENTS_LENGTH.toLocaleString()}-character limit. Please shorten it and retry.`
    };
  }
  return { ok: true, text: trimmed };
}
async function createApp() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.post("/api/audit/requirements", async (req, res) => {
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
  app.post("/api/audit/edge-cases", async (req, res) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    try {
      const result = await detectEdgeCases(check.text);
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });
  app.post("/api/audit/user-stories", async (req, res) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    try {
      const result = await generateUserStories(check.text);
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });
  app.post("/api/audit/test-cases", async (req, res) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const body = req.body;
    const edgeCases = Array.isArray(body.edgeCases) ? body.edgeCases : void 0;
    const userStories = Array.isArray(body.userStories) ? body.userStories : void 0;
    try {
      const result = await generateTestCases(check.text, { edgeCases, userStories });
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });
  app.post("/api/audit/full", async (req, res) => {
    const check = validateRequirementsInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    try {
      const [reqResult, edgeResult, storyResult, testResult] = await Promise.all([
        analyzeRequirements(check.text),
        detectEdgeCases(check.text),
        generateUserStories(check.text),
        generateTestCases(check.text)
      ]);
      const payload = {
        requirementAnalysis: reqResult,
        edgeCases: edgeResult.edgeCases,
        userStories: storyResult.userStories,
        testCases: testResult.testCases
      };
      res.json(payload);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });
  const isProd = process.env.NODE_ENV === "production" && fs.existsSync(path.resolve(__dirname, "dist"));
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }
  const port = Number(process.env.PORT) || 3e3;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Requirement & Edge-Case Auditor running on http://localhost:${port}`);
  });
}
createApp().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
