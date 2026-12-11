export const CHARGE_STATUS_LABELS = {
  pendente: "Pendente",
  paga: "Paga",
  cancelada: "Cancelada",
} as const;

export const CHARGE_ORIGIN_LABELS = {
  consulta_avulsa: "Consulta avulsa",
  pacote: "Pacote",
} as const;

export function formatCentsToBrlInput(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  const reais = Math.floor(safeCents / 100);
  const remainder = safeCents % 100;
  return `${reais.toLocaleString("pt-BR")},${String(remainder).padStart(2, "0")}`;
}

export function formatCentsToBrl(cents: number): string {
  return `R$ ${formatCentsToBrlInput(cents)}`;
}

export function parseBrlInputToCents(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s+/g, "");

  if (!cleaned) return 0;

  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replaceAll(".", "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // PT-BR thousands-only format (e.g., "1.500" -> 1500.00)
    normalized = cleaned.replaceAll(".", "");
  } else {
    normalized = cleaned;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 100);
}

export function formatBrazilianPhone(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, "");
  if (!digitsOnly) return "";

  const normalized =
    (digitsOnly.length === 12 || digitsOnly.length === 13) &&
    digitsOnly.startsWith("55")
      ? digitsOnly.slice(2)
      : digitsOnly.slice(0, 11);

  if (normalized.length <= 2) {
    return `(${normalized}`;
  }
  if (normalized.length <= 6) {
    return `(${normalized.slice(0, 2)}) ${normalized.slice(2)}`;
  }
  if (normalized.length <= 10) {
    return `(${normalized.slice(0, 2)}) ${normalized.slice(2, 6)}-${normalized.slice(6)}`;
  }
  return `(${normalized.slice(0, 2)}) ${normalized.slice(2, 7)}-${normalized.slice(7, 11)}`;
}
