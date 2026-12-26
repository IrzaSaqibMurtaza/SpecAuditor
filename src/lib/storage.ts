import type { AuditRecord } from '../types/audit';

const STORAGE_KEY = 'requirement_auditor_history_v1';
const MAX_HISTORY_ITEMS = 40;

export function loadAuditHistory(): AuditRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AuditRecord =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.requirementsText === 'string' &&
          typeof item.createdAt === 'string'
      )
      .map((item) => {
        const base = item.requirementsText.trim();
        const revId = item.requirementAnalysis?.revisionId;
        return {
          ...item,
          sources: {
            requirements: item.requirementAnalysis
              ? (item.sources?.requirements ?? base)
              : undefined,
            edgeCases: item.edgeCases ? (item.sources?.edgeCases ?? base) : undefined,
            userStories: item.userStories ? (item.sources?.userStories ?? base) : undefined,
            testCases: item.testCases ? (item.sources?.testCases ?? base) : undefined,
          },
          upstreamRevisions: {
            edgeCases: item.edgeCases ? (item.upstreamRevisions?.edgeCases ?? revId) : undefined,
            userStories: item.userStories ? (item.upstreamRevisions?.userStories ?? revId) : undefined,
            testCases: item.testCases ? (item.upstreamRevisions?.testCases ?? revId) : undefined,
          },
        };
      });
  } catch {
    return [];
  }
}

export function saveAuditHistory(records: AuditRecord[]): void {
  try {
    const trimmed = records.slice(0, MAX_HISTORY_ITEMS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function upsertAuditRecord(records: AuditRecord[], record: AuditRecord): AuditRecord[] {
  const existingIdx = records.findIndex((r) => r.id === record.id);
  let next: AuditRecord[];
  if (existingIdx >= 0) {
    next = [...records];
    next[existingIdx] = record;
    const [updated] = next.splice(existingIdx, 1);
    next.unshift(updated);
  } else {
    next = [record, ...records];
  }
  saveAuditHistory(next);
  return next;
}

export function deleteAuditRecord(records: AuditRecord[], id: string): AuditRecord[] {
  const next = records.filter((r) => r.id !== id);
  saveAuditHistory(next);
  return next;
}

export function generateAuditTitleFromText(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Untitled Requirement';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length < cleaned.length ? `${words}...` : words;
}

export function createAuditId(): string {
  return `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
