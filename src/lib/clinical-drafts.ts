export const CLINICAL_DRAFT_PREFIX = "fisio:clinical-draft:v1:";

export type ClinicalDraftMode = "avaliacao" | "evolucao";

export type ClinicalDraftScope =
  | {
      kind: "new";
      mode: "avaliacao";
      patientId: string;
      consultationId: string | null;
    }
  | {
      kind: "new";
      mode: "evolucao";
      patientId: string;
      consultationId: string;
    }
  | {
      kind: "edit";
      mode: ClinicalDraftMode;
      recordId: string;
    };

export interface ClinicalDraftInput {
  content: string;
  assessmentDate?: string;
}

export interface ClinicalDraft {
  content: string;
  assessmentDate?: string;
  updatedAt: number;
}

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RestoredComposerDraft {
  mode: ClinicalDraftMode;
  consultationId: string | null;
  draft: ClinicalDraft;
}

function getStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildClinicalDraftKey(scope: ClinicalDraftScope): string {
  if (scope.kind === "edit") {
    return `${CLINICAL_DRAFT_PREFIX}edit:${scope.mode}:${scope.recordId}`;
  }
  const targetId = scope.consultationId ?? "avulsa";
  return `${CLINICAL_DRAFT_PREFIX}new:${scope.mode}:${scope.patientId}:${targetId}`;
}

function parseDraft(raw: string | null): ClinicalDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ClinicalDraft> | null;
    if (
      !parsed ||
      typeof parsed.content !== "string" ||
      parsed.content.trim().length === 0
    ) {
      return null;
    }
    return {
      content: parsed.content,
      assessmentDate:
        typeof parsed.assessmentDate === "string"
          ? parsed.assessmentDate
          : undefined,
      updatedAt:
        typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveClinicalDraft(
  scope: ClinicalDraftScope,
  input: ClinicalDraftInput,
  storage?: StorageLike,
): void {
  const store = getStorage(storage);
  if (!store) return;

  const key = buildClinicalDraftKey(scope);
  try {
    if (input.content.trim().length === 0) {
      store.removeItem(key);
      return;
    }
    const payload: ClinicalDraft = {
      content: input.content,
      assessmentDate: input.assessmentDate,
      updatedAt: Date.now(),
    };
    store.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore QuotaExceededError / SecurityError to never interrupt typing.
  }
}

export function loadClinicalDraft(
  scope: ClinicalDraftScope,
  storage?: StorageLike,
): ClinicalDraft | null {
  const store = getStorage(storage);
  if (!store) return null;

  try {
    return parseDraft(store.getItem(buildClinicalDraftKey(scope)));
  } catch {
    return null;
  }
}

export function removeClinicalDraft(
  scope: ClinicalDraftScope,
  storage?: StorageLike,
): void {
  const store = getStorage(storage);
  if (!store) return;

  try {
    store.removeItem(buildClinicalDraftKey(scope));
  } catch {
    // Ignore storage errors.
  }
}

export function clearAllClinicalDrafts(storage?: StorageLike): number {
  const store = getStorage(storage);
  if (!store) return 0;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(CLINICAL_DRAFT_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const key of keysToRemove) {
      store.removeItem(key);
    }
    return keysToRemove.length;
  } catch {
    return 0;
  }
}

export function findLatestPatientComposerDraft(
  patientId: string,
  storage?: StorageLike,
): RestoredComposerDraft | null {
  const store = getStorage(storage);
  if (!store) return null;

  let latest: RestoredComposerDraft | null = null;
  const prefixAvaliacao = `${CLINICAL_DRAFT_PREFIX}new:avaliacao:${patientId}:`;
  const prefixEvolucao = `${CLINICAL_DRAFT_PREFIX}new:evolucao:${patientId}:`;

  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key) continue;

      let mode: ClinicalDraftMode | null = null;
      let suffix = "";
      if (key.startsWith(prefixAvaliacao)) {
        mode = "avaliacao";
        suffix = key.slice(prefixAvaliacao.length);
      } else if (key.startsWith(prefixEvolucao)) {
        mode = "evolucao";
        suffix = key.slice(prefixEvolucao.length);
      } else {
        continue;
      }

      const draft = parseDraft(store.getItem(key));
      if (!draft) continue;

      const consultationId = suffix === "avulsa" || !suffix ? null : suffix;
      if (!latest || draft.updatedAt >= latest.draft.updatedAt) {
        latest = { mode, consultationId, draft };
      }
    }
  } catch {
    return null;
  }

  return latest;
}
