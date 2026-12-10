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

  // Accept PT-BR ("1.250,50" or "150,00" or "150") and plain dot decimals ("150.50")
  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replaceAll(".", "").replace(",", ".");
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
