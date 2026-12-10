export function formatCentsToBrlInput(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  const reais = Math.floor(safeCents / 100);
  const remainder = safeCents % 100;
  return `${reais.toLocaleString("pt-BR")},${String(remainder).padStart(2, "0")}`;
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
