import { jsPDF } from 'jspdf';
import { getEdgeCaseImportance, getRequirementBreakdown } from './status';
import type {
  AuditRecord,
  EdgeCase,
  ModuleKey,
  RequirementAnalysisResult,
  TestCase,
  UserStory,
} from '../types/audit';

const PAGE_MARGIN_X = 44;
const PAGE_TOP = 46;
const PAGE_BOTTOM_BUFFER = 46;

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 44) || 'specauditor-report'
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

class PdfWriter {
  doc: jsPDF;
  y: number;
  pageWidth: number;
  pageHeight: number;
  contentWidth: number;

  constructor(title: string) {
    this.doc = new jsPDF({ unit: 'pt', format: 'a4' });
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.contentWidth = this.pageWidth - PAGE_MARGIN_X * 2;
    this.y = PAGE_TOP;
    this.doc.setProperties({ title });
  }

  ensureSpace(needed: number) {
    if (this.y + needed > this.pageHeight - PAGE_BOTTOM_BUFFER) {
      this.doc.addPage();
      this.y = PAGE_TOP;
    }
  }

  drawHeader(kicker: string, title: string, metaLine: string) {
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9);
    this.doc.setTextColor(29, 78, 216);
    this.doc.text(kicker, PAGE_MARGIN_X, this.y);
    this.y += 18;

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(18);
    this.doc.setTextColor(15, 23, 42);
    const titleLines = this.doc.splitTextToSize(title, this.contentWidth);
    this.doc.text(titleLines, PAGE_MARGIN_X, this.y);
    this.y += titleLines.length * 22;

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(100, 116, 139);
    const metaLines = this.doc.splitTextToSize(metaLine, this.contentWidth);
    this.doc.text(metaLines, PAGE_MARGIN_X, this.y);
    this.y += metaLines.length * 13 + 6;

    this.doc.setDrawColor(203, 213, 225);
    this.doc.setLineWidth(0.75);
    this.doc.line(PAGE_MARGIN_X, this.y, this.pageWidth - PAGE_MARGIN_X, this.y);
    this.y += 18;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(34);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(12.5);
    this.doc.setTextColor(15, 23, 42);
    this.doc.text(title, PAGE_MARGIN_X, this.y);
    this.y += 6;
    this.doc.setDrawColor(226, 232, 240);
    this.doc.setLineWidth(0.6);
    this.doc.line(PAGE_MARGIN_X, this.y, this.pageWidth - PAGE_MARGIN_X, this.y);
    this.y += 14;
  }

  drawParagraph(
    text: string,
    options?: {
      size?: number;
      color?: [number, number, number];
      bold?: boolean;
      indent?: number;
      gap?: number;
    }
  ) {
    const size = options?.size ?? 9.5;
    const color = options?.color ?? [51, 65, 85];
    const bold = options?.bold ?? false;
    const indent = options?.indent ?? 0;
    const gap = options?.gap ?? 6;
    const lineHeight = size * 1.38;
    const width = this.contentWidth - indent;

    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    this.doc.setFontSize(size);
    this.doc.setTextColor(color[0], color[1], color[2]);

    const lines = this.doc.splitTextToSize(text, width) as string[];
    for (const line of lines) {
      this.ensureSpace(lineHeight + 2);
      this.doc.text(line, PAGE_MARGIN_X + indent, this.y);
      this.y += lineHeight;
    }
    this.y += gap;
  }

  drawLabeledLine(
    label: string,
    value: string,
    indent = 8,
    valueColor: [number, number, number] = [30, 41, 59]
  ) {
    const size = 9;
    const lineHeight = size * 1.38;
    const fullText = `${label}: ${value}`;
    const lines = this.doc.splitTextToSize(fullText, this.contentWidth - indent) as string[];

    this.doc.setFontSize(size);
    for (let i = 0; i < lines.length; i++) {
      this.ensureSpace(lineHeight + 2);
      const line = lines[i];
      if (i === 0 && line.startsWith(`${label}: `)) {
        this.doc.setFont('helvetica', 'bold');
        this.doc.setTextColor(71, 85, 105);
        this.doc.text(`${label}: `, PAGE_MARGIN_X + indent, this.y);
        const labelW = this.doc.getTextWidth(`${label}: `);
        this.doc.setFont('helvetica', 'normal');
        this.doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
        this.doc.text(line.slice(label.length + 2), PAGE_MARGIN_X + indent + labelW, this.y);
      } else {
        this.doc.setFont('helvetica', 'normal');
        this.doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
        this.doc.text(line, PAGE_MARGIN_X + indent, this.y);
      }
      this.y += lineHeight;
    }
    this.y += 3;
  }

  drawDivider(spaceAfter = 10) {
    this.ensureSpace(12);
    this.doc.setDrawColor(226, 232, 240);
    this.doc.setLineWidth(0.5);
    this.doc.line(PAGE_MARGIN_X, this.y, this.pageWidth - PAGE_MARGIN_X, this.y);
    this.y += spaceAfter;
  }

  addPageNumbers() {
    const total = this.doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      this.doc.setPage(i);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.setTextColor(148, 163, 184);
      this.doc.text(
        `SpecAuditor  ·  Page ${i} of ${total}`,
        this.pageWidth / 2,
        this.pageHeight - 24,
        { align: 'center' }
      );
    }
  }

  save(filename: string) {
    this.addPageNumbers();
    this.doc.save(filename);
  }
}

function renderRequirementsSection(
  w: PdfWriter,
  analysis: RequirementAnalysisResult,
  heading: string
) {
  w.drawSectionTitle(heading);
  const b = getRequirementBreakdown(analysis);
  w.drawLabeledLine('Quality Assessment', analysis.qualityAssessment, 0, [15, 23, 42]);
  w.drawLabeledLine(
    'Extracted Requirements Breakdown',
    `${b.total} total  ·  ${b.confirmed} Confirmed  ·  ${b.contradictory} Contradictory  ·  ${b.ambiguousOrIncomplete} Ambiguous/Incomplete  ·  ${b.scopeExclusions} Scope Exclusions`,
    0
  );
  w.drawLabeledLine('Total Findings Identified', String(analysis.issues.length), 0);
  w.y += 4;
  w.drawParagraph(analysis.overallSummary, { size: 9.5, color: [51, 65, 85], gap: 8 });

  if (analysis.identifiedRequirements && analysis.identifiedRequirements.length > 0) {
    w.drawParagraph('Authoritative Extracted Requirements', {
      size: 9.5,
      bold: true,
      color: [15, 23, 42],
      gap: 3,
    });
    for (const req of analysis.identifiedRequirements) {
      const statusSuffix =
        req.conflictWith && req.conflictWith.length > 0
          ? `${req.status} — conflicts with ${req.conflictWith.join(', ')}`
          : req.status;
      w.drawLabeledLine(
        `${req.id} [${statusSuffix}]`,
        `${req.statement} ("${req.sourceQuote}")`,
        8,
        req.status === 'Contradictory'
          ? [185, 28, 28]
          : req.status === 'Ambiguous' || req.status === 'Incomplete'
            ? [180, 83, 9]
            : [30, 41, 59]
      );
    }
    w.y += 6;
  }

  if (analysis.keyStrengths.length > 0) {
    w.drawParagraph('What Is Already Clear', {
      size: 9.5,
      bold: true,
      color: [15, 23, 42],
      gap: 3,
    });
    for (const s of analysis.keyStrengths) {
      w.drawParagraph(`• ${s}`, { size: 9, indent: 8, gap: 2 });
    }
    w.y += 6;
  }

  w.drawParagraph('Findings, Conflicts & Clarifications', {
    size: 10,
    bold: true,
    color: [15, 23, 42],
    gap: 6,
  });

  for (const issue of analysis.issues) {
    w.ensureSpace(84);
    const refs = issue.requirementRefs?.length
      ? issue.requirementRefs.join(', ')
      : issue.confirmedRequirementRef;
    const meta = [
      issue.id,
      issue.kind,
      `${issue.severity} Severity`,
      refs ? `Ref: ${refs}` : '',
      issue.requiresConfirmation ? 'Requires Confirmation' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    w.drawParagraph(meta, { size: 8, bold: true, color: [100, 116, 139], gap: 1 });
    w.drawParagraph(issue.title, { size: 10.5, bold: true, color: [15, 23, 42], gap: 3 });
    w.drawLabeledLine('Relevant Text', `"${issue.relevantText}"`, 8, [71, 85, 105]);
    if (issue.whatIsStated) w.drawLabeledLine('What Is Stated', issue.whatIsStated, 8);
    if (issue.whatIsUnclear) w.drawLabeledLine('What Is Unclear', issue.whatIsUnclear, 8);
    if (issue.competingInterpretations && issue.competingInterpretations.length > 0) {
      w.drawParagraph('Competing Interpretations (Unresolved):', {
        size: 9,
        bold: true,
        color: [185, 28, 28],
        indent: 8,
        gap: 1.5,
      });
      issue.competingInterpretations.forEach((alt, idx) => {
        w.drawParagraph(`${idx + 1}. ${alt}`, { size: 8.8, indent: 14, gap: 1.5 });
      });
    }
    w.drawLabeledLine('Description', issue.description, 8);
    w.drawLabeledLine('Why It Matters', issue.whyItMatters, 8);
    if (issue.decisionNeeded) {
      w.drawLabeledLine('Decision Needed', issue.decisionNeeded, 8, [185, 28, 28]);
    }
    w.drawLabeledLine('Suggested Clarification', issue.suggestedImprovement, 8, [15, 23, 42]);
    if (issue.proposedDefault) {
      w.drawLabeledLine(
        'Proposed Default (Requires Confirmation)',
        issue.proposedDefault,
        8,
        [180, 83, 9]
      );
    }
    w.drawDivider(9);
  }
}

function renderEdgeCasesSection(w: PdfWriter, edgeCases: EdgeCase[], heading: string) {
  w.drawSectionTitle(heading);
  const essentialCount = edgeCases.filter((e) => getEdgeCaseImportance(e) === 'Essential').length;
  const importantCount = edgeCases.filter((e) => getEdgeCaseImportance(e) === 'Important').length;
  const optionalCount = edgeCases.filter(
    (e) => getEdgeCaseImportance(e) === 'Advanced / Optional'
  ).length;
  const blockedCount = edgeCases.filter((e) => e.basis === 'Blocked by Contradiction').length;
  w.drawParagraph(
    `Total: ${edgeCases.length} scenarios  ·  Essential: ${essentialCount}  ·  Important: ${importantCount}  ·  Advanced / Optional: ${optionalCount}${
      blockedCount > 0 ? `  ·  Blocked by Contradiction: ${blockedCount}` : ''
    }`,
    { size: 9, color: [71, 85, 105], gap: 8 }
  );

  for (const ec of edgeCases) {
    w.ensureSpace(72);
    const importance = getEdgeCaseImportance(ec);
    const meta = [
      ec.id,
      importance,
      ec.basis ?? 'Confirmed Requirement',
      ec.category,
      `${ec.priority} Priority`,
    ].join(' · ');
    w.drawParagraph(meta, { size: 8, bold: true, color: [100, 116, 139], gap: 1 });
    w.drawParagraph(ec.title, { size: 10.5, bold: true, color: [15, 23, 42], gap: 3 });
    if (ec.requirementRefs?.length) {
      w.drawLabeledLine('Requirement Refs', ec.requirementRefs.join(', '), 8, [71, 85, 105]);
    }
    if (ec.findingRefs?.length) {
      w.drawLabeledLine('Finding Refs', ec.findingRefs.join(', '), 8, [71, 85, 105]);
    }
    if (ec.triggerCondition) w.drawLabeledLine('Trigger Condition', ec.triggerCondition, 8);
    if (ec.importanceReason) w.drawLabeledLine(`Why ${importance}`, ec.importanceReason, 8);
    w.drawLabeledLine('Scenario', ec.description, 8);
    if (ec.confirmedExpectedBehavior) {
      w.drawLabeledLine('Confirmed Expected Behavior', ec.confirmedExpectedBehavior, 8, [21, 128, 61]);
    }
    if (ec.proposedBehavior) {
      w.drawLabeledLine('Proposed Behavior (Not Confirmed)', ec.proposedBehavior, 8, [180, 83, 9]);
    }
    if (!ec.confirmedExpectedBehavior && !ec.proposedBehavior) {
      w.drawLabeledLine('Expected Behavior', ec.expectedBehavior, 8, [15, 23, 42]);
    }
    if (ec.decisionNeeded) {
      w.drawLabeledLine('Decision Needed', ec.decisionNeeded, 8, [185, 28, 28]);
    }
    if (ec.assumptionNote) {
      w.drawLabeledLine('Note', ec.assumptionNote, 8, [180, 83, 9]);
    }
    w.drawDivider(9);
  }
}

function renderUserStoriesSection(w: PdfWriter, userStories: UserStory[], heading: string) {
  w.drawSectionTitle(heading);
  const blocked = userStories.filter((s) => s.basis === 'Blocked by Contradiction').length;
  const clarify = userStories.filter(
    (s) => s.basis === 'Needs Clarification' || s.basis === 'Depends on Assumption'
  ).length;
  w.drawParagraph(
    `Total Stories: ${userStories.length}${blocked > 0 ? `  ·  Blocked by Contradiction: ${blocked}` : ''}${
      clarify > 0 ? `  ·  Needs Clarification/Assumption: ${clarify}` : ''
    }`,
    { size: 9, color: [71, 85, 105], gap: 8 }
  );

  for (const story of userStories) {
    w.ensureSpace(76);
    const meta = [
      story.id,
      story.basis ?? 'Confirmed Requirement',
      `${story.priority} Priority`,
      `Actor: ${story.role}`,
    ].join(' · ');
    w.drawParagraph(meta, { size: 8, bold: true, color: [100, 116, 139], gap: 1 });
    w.drawParagraph(story.storyText, { size: 10.2, bold: true, color: [15, 23, 42], gap: 4 });
    if (story.requirementRefs?.length) {
      w.drawLabeledLine('Requirement Refs', story.requirementRefs.join(', '), 8, [71, 85, 105]);
    }
    if (story.findingRefs?.length) {
      w.drawLabeledLine('Finding Refs', story.findingRefs.join(', '), 8, [71, 85, 105]);
    }
    if (story.decisionNeeded) {
      w.drawLabeledLine('Decision Needed', story.decisionNeeded, 8, [185, 28, 28]);
    }
    if (story.assumptionNote) {
      w.drawLabeledLine('Clarification Note', story.assumptionNote, 8, [180, 83, 9]);
    }
    w.drawParagraph('Acceptance Criteria:', {
      size: 9,
      bold: true,
      color: [71, 85, 105],
      indent: 8,
      gap: 2,
    });
    story.acceptanceCriteria.forEach((ac, idx) => {
      const statusLabel = ac.status ?? (ac.isAssumedDetail ? 'Depends on Assumption' : 'Confirmed');
      const prefix = statusLabel === 'Confirmed' ? '' : `[${statusLabel}] `;
      const suffix = ac.note ? ` (${ac.note})` : '';
      w.drawParagraph(
        `${idx + 1}. ${prefix}Given ${ac.given}, When ${ac.when}, Then ${ac.then}.${suffix}`,
        { size: 9, indent: 14, gap: 2 }
      );
    });
    w.drawDivider(9);
  }
}

function renderTestCasesSection(w: PdfWriter, testCases: TestCase[], heading: string) {
  w.drawSectionTitle(heading);
  const confirmedCount = testCases.filter(
    (t) => (t.basis ?? 'Confirmed Requirement') === 'Confirmed Requirement'
  ).length;
  const blockedCount = testCases.filter((t) => t.basis === 'Blocked by Contradiction').length;
  const otherCount = testCases.length - confirmedCount - blockedCount;
  w.drawParagraph(
    `Total: ${testCases.length} test cases  ·  Confirmed: ${confirmedCount}  ·  Blocked by Contradiction: ${blockedCount}  ·  Assumption/Clarification: ${otherCount}`,
    { size: 9, color: [71, 85, 105], gap: 8 }
  );

  for (const tc of testCases) {
    w.ensureSpace(78);
    const basis = tc.basis ?? 'Confirmed Requirement';
    const meta = `${tc.id} · ${tc.testType} · ${tc.priority} Priority · ${basis}`;
    w.drawParagraph(meta, { size: 8, bold: true, color: [100, 116, 139], gap: 1 });
    w.drawParagraph(tc.scenario, { size: 10.2, bold: true, color: [15, 23, 42], gap: 3 });
    if (tc.requirementRefs?.length) {
      w.drawLabeledLine('Requirement Refs', tc.requirementRefs.join(', '), 8, [71, 85, 105]);
    }
    if (tc.relatedStoryIds?.length || tc.relatedEdgeCaseIds?.length) {
      const links = [
        tc.relatedStoryIds?.length ? `Stories: ${tc.relatedStoryIds.join(', ')}` : '',
        tc.relatedEdgeCaseIds?.length ? `Edge Cases: ${tc.relatedEdgeCaseIds.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('  ·  ');
      w.drawLabeledLine('Linked Outputs', links, 8, [71, 85, 105]);
    }
    if (tc.decisionNeeded) {
      w.drawLabeledLine('Decision Needed', tc.decisionNeeded, 8, [185, 28, 28]);
    }
    if (tc.assumptionNote) {
      w.drawLabeledLine('Status / Assumption Note', tc.assumptionNote, 8, [180, 83, 9]);
    }
    if (tc.testDataNote) {
      w.drawLabeledLine('Test Data Note (Not Requirement)', tc.testDataNote, 8, [71, 85, 105]);
    }
    w.drawLabeledLine('Preconditions', tc.preconditions, 8);
    w.drawParagraph('Test Steps:', {
      size: 9,
      bold: true,
      color: [71, 85, 105],
      indent: 8,
      gap: 2,
    });
    tc.steps.forEach((step, idx) => {
      w.drawParagraph(`${idx + 1}. ${step}`, { size: 9, indent: 14, gap: 1.5 });
    });
    w.y += 2;
    w.drawLabeledLine(
      'Expected Result',
      tc.expectedResult,
      8,
      basis === 'Blocked by Contradiction' ? [185, 28, 28] : [15, 23, 42]
    );
    w.drawDivider(9);
  }
}

export function exportFullAuditPdf(record: AuditRecord): { ok: boolean; error?: string } {
  const hasAny =
    record.requirementAnalysis !== null ||
    (record.edgeCases?.length ?? 0) > 0 ||
    (record.userStories?.length ?? 0) > 0 ||
    (record.testCases?.length ?? 0) > 0;

  if (!hasAny) {
    return { ok: false, error: 'No analysis results available to export yet.' };
  }

  const writer = new PdfWriter(`${record.title} - Full Audit Report`);
  writer.drawHeader(
    'SpecAuditor  ·  Full Requirement Audit Report',
    record.title || 'Requirement Audit Report',
    `Generated ${formatDate(record.updatedAt)}${
      record.requirementAnalysis
        ? `  ·  Quality: ${record.requirementAnalysis.qualityAssessment}`
        : ''
    }`
  );

  writer.drawSectionTitle('Submitted Requirements');
  writer.drawParagraph(record.requirementsText, { size: 9.5, color: [30, 41, 59], gap: 10 });

  if (record.requirementAnalysis) {
    renderRequirementsSection(writer, record.requirementAnalysis, '1. Requirement Analysis');
  }
  if (record.edgeCases && record.edgeCases.length > 0) {
    renderEdgeCasesSection(writer, record.edgeCases, '2. Edge Cases & Failure Scenarios');
  }
  if (record.userStories && record.userStories.length > 0) {
    renderUserStoriesSection(writer, record.userStories, '3. User Stories & Acceptance Criteria');
  }
  if (record.testCases && record.testCases.length > 0) {
    renderTestCasesSection(writer, record.testCases, '4. Test Cases');
  }

  writer.save(`${slugify(record.title)}-full-audit.pdf`);
  return { ok: true };
}

export function exportSectionPdf(
  section: ModuleKey,
  record: AuditRecord,
  options?: { isOutdated?: boolean }
): { ok: boolean; error?: string } {
  const sourceText =
    section === 'requirements'
      ? (record.sources?.requirements ?? record.requirementsText)
      : section === 'edge-cases'
        ? (record.sources?.edgeCases ?? record.requirementsText)
        : section === 'user-stories'
          ? (record.sources?.userStories ?? record.requirementsText)
          : (record.sources?.testCases ?? record.requirementsText);

  const outdatedNote = options?.isOutdated
    ? '  ·  Note: Outdated relative to current workspace or Requirement Analysis'
    : '';

  if (section === 'requirements') {
    if (!record.requirementAnalysis) {
      return { ok: false, error: 'Run Requirement Analysis first before exporting its PDF.' };
    }
    const w = new PdfWriter(`${record.title} - Requirement Analysis`);
    w.drawHeader(
      'SpecAuditor  ·  Requirement Analysis Report',
      record.requirementAnalysis.projectTitle || record.title,
      `Generated ${formatDate(record.updatedAt)}${outdatedNote}`
    );
    w.drawSectionTitle('Requirements Used for This Analysis');
    w.drawParagraph(sourceText, { size: 9.2, color: [51, 65, 85], gap: 10 });
    renderRequirementsSection(w, record.requirementAnalysis, 'Requirement Analysis Findings');
    w.save(`${slugify(record.title)}-requirement-analysis.pdf`);
    return { ok: true };
  }

  if (section === 'edge-cases') {
    if (!record.edgeCases || record.edgeCases.length === 0) {
      return { ok: false, error: 'Generate Edge Cases first before exporting its PDF.' };
    }
    const w = new PdfWriter(`${record.title} - Edge Cases Report`);
    w.drawHeader(
      'SpecAuditor  ·  Edge Cases Report',
      record.title || 'Edge Cases Report',
      `Generated ${formatDate(record.updatedAt)}${outdatedNote}`
    );
    w.drawSectionTitle('Requirements Used for This Analysis');
    w.drawParagraph(sourceText, { size: 9.2, color: [51, 65, 85], gap: 10 });
    renderEdgeCasesSection(w, record.edgeCases, 'Edge Cases & Failure Scenarios');
    w.save(`${slugify(record.title)}-edge-cases.pdf`);
    return { ok: true };
  }

  if (section === 'user-stories') {
    if (!record.userStories || record.userStories.length === 0) {
      return { ok: false, error: 'Generate User Stories first before exporting its PDF.' };
    }
    const w = new PdfWriter(`${record.title} - User Stories Report`);
    w.drawHeader(
      'SpecAuditor  ·  User Stories Report',
      record.title || 'User Stories Report',
      `Generated ${formatDate(record.updatedAt)}${outdatedNote}`
    );
    w.drawSectionTitle('Requirements Used for This Analysis');
    w.drawParagraph(sourceText, { size: 9.2, color: [51, 65, 85], gap: 10 });
    renderUserStoriesSection(w, record.userStories, 'User Stories & Acceptance Criteria');
    w.save(`${slugify(record.title)}-user-stories.pdf`);
    return { ok: true };
  }

  if (!record.testCases || record.testCases.length === 0) {
    return { ok: false, error: 'Generate Test Cases first before exporting its PDF.' };
  }
  const w = new PdfWriter(`${record.title} - Test Cases Report`);
  w.drawHeader(
    'SpecAuditor  ·  Test Cases Report',
    record.title || 'Test Cases Report',
    `Generated ${formatDate(record.updatedAt)}${outdatedNote}`
  );
  w.drawSectionTitle('Requirements Used for This Analysis');
  w.drawParagraph(sourceText, { size: 9.2, color: [51, 65, 85], gap: 10 });
  renderTestCasesSection(w, record.testCases, 'QA Test Cases');
  w.save(`${slugify(record.title)}-test-cases.pdf`);
  return { ok: true };
}
