import type { ImportedDraft } from './normalizeImported';

/**
 * The editor reads this on open. It is not cleared on read: React strict
 * mode mounts twice, and a take-and-clear would lose the draft.
 * Cleared when she starts a blank recipe, or after a successful save.
 */
let pending: ImportedDraft | null = null;

export function setPendingImport(draft: ImportedDraft): void {
  pending = draft;
}

export function peekPendingImport(): ImportedDraft | null {
  return pending;
}

export function clearPendingImport(): void {
  pending = null;
}
