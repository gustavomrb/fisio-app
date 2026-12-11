import { describe, expect, it } from "vitest";
import {
  buildClinicalDraftKey,
  clearAllClinicalDrafts,
  CLINICAL_DRAFT_PREFIX,
  findLatestPatientComposerDraft,
  loadClinicalDraft,
  removeClinicalDraft,
  saveClinicalDraft,
  type StorageLike,
} from "@/lib/clinical-drafts";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

describe("Rascunhos clínicos temporários em localStorage (Avaliação e Evolução)", () => {
  it("salva e restaura rascunho de Avaliação avulsa e de Evolução isolados por paciente e consulta", () => {
    const storage = createMemoryStorage();

    const evalScope = {
      kind: "new" as const,
      mode: "avaliacao" as const,
      patientId: "pat-1",
      consultationId: null,
    };
    const evolScope = {
      kind: "new" as const,
      mode: "evolucao" as const,
      patientId: "pat-1",
      consultationId: "cons-9",
    };

    saveClinicalDraft(
      evalScope,
      { content: "Queixa de dor lombar há 3 semanas.", assessmentDate: "2026-12-11" },
      storage,
    );
    saveClinicalDraft(
      evolScope,
      { content: "Mobilização articular e exercícios de estabilização." },
      storage,
    );

    const restoredEval = loadClinicalDraft(evalScope, storage);
    const restoredEvol = loadClinicalDraft(evolScope, storage);

    expect(restoredEval?.content).toBe("Queixa de dor lombar há 3 semanas.");
    expect(restoredEval?.assessmentDate).toBe("2026-12-11");
    expect(restoredEvol?.content).toBe(
      "Mobilização articular e exercícios de estabilização.",
    );
  });

  it("remove o rascunho quando o texto fica vazio ou quando explicitamente removido após salvar no servidor", () => {
    const storage = createMemoryStorage();
    const scope = {
      kind: "edit" as const,
      mode: "evolucao" as const,
      recordId: "evol-42",
    };

    saveClinicalDraft(scope, { content: "Texto em andamento" }, storage);
    expect(loadClinicalDraft(scope, storage)?.content).toBe("Texto em andamento");

    saveClinicalDraft(scope, { content: "   " }, storage);
    expect(loadClinicalDraft(scope, storage)).toBeNull();

    saveClinicalDraft(scope, { content: "Novo texto" }, storage);
    removeClinicalDraft(scope, storage);
    expect(loadClinicalDraft(scope, storage)).toBeNull();
  });

  it("limpa todos os rascunhos clínicos no logout sem remover chaves alheias (ex.: tema)", () => {
    const storage = createMemoryStorage({
      theme: "dark",
      "other-app-key": "keep-me",
    });

    saveClinicalDraft(
      { kind: "new", mode: "avaliacao", patientId: "p1", consultationId: null },
      { content: "Avaliação 1" },
      storage,
    );
    saveClinicalDraft(
      { kind: "new", mode: "evolucao", patientId: "p2", consultationId: "c1" },
      { content: "Evolução 1" },
      storage,
    );
    saveClinicalDraft(
      { kind: "edit", mode: "avaliacao", recordId: "a1" },
      { content: "Edição 1" },
      storage,
    );

    const removed = clearAllClinicalDrafts(storage);

    expect(removed).toBe(3);
    expect(storage.getItem("theme")).toBe("dark");
    expect(storage.getItem("other-app-key")).toBe("keep-me");
    expect(storage.length).toBe(2);
  });

  it("tolera JSON corrompido ou erro de quota sem lançar exceção", () => {
    const scope = {
      kind: "new" as const,
      mode: "avaliacao" as const,
      patientId: "pat-err",
      consultationId: null,
    };
    const key = buildClinicalDraftKey(scope);
    expect(key.startsWith(CLINICAL_DRAFT_PREFIX)).toBe(true);

    const corruptedStorage = createMemoryStorage({ [key]: "{not-valid-json" });
    expect(loadClinicalDraft(scope, corruptedStorage)).toBeNull();

    const failingStorage: StorageLike = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };

    expect(() =>
      saveClinicalDraft(scope, { content: "Texto" }, failingStorage),
    ).not.toThrow();
    expect(loadClinicalDraft(scope, failingStorage)).toBeNull();
    expect(clearAllClinicalDrafts(failingStorage)).toBe(0);
  });

  it("localiza o rascunho mais recente do compositor de um paciente para restauração após recarregamento", () => {
    const storage = createMemoryStorage();
    const olderKey = buildClinicalDraftKey({
      kind: "new",
      mode: "avaliacao",
      patientId: "pat-9",
      consultationId: null,
    });
    const newerKey = buildClinicalDraftKey({
      kind: "new",
      mode: "evolucao",
      patientId: "pat-9",
      consultationId: "cons-77",
    });

    storage.setItem(
      olderKey,
      JSON.stringify({ content: "Rascunho antigo", updatedAt: 1000 }),
    );
    storage.setItem(
      newerKey,
      JSON.stringify({ content: "Rascunho mais recente", updatedAt: 2000 }),
    );

    const found = findLatestPatientComposerDraft("pat-9", storage);
    expect(found).toEqual({
      mode: "evolucao",
      consultationId: "cons-77",
      draft: {
        content: "Rascunho mais recente",
        assessmentDate: undefined,
        updatedAt: 2000,
      },
    });
  });
});
