export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function matchesSearchQuery(text: string, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query.trim());
  if (!normalizedQuery) return true;
  return normalizeSearchText(text).includes(normalizedQuery);
}

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

/**
 * Splits `text` into highlighted and non-highlighted segments matching `query`
 * case-insensitively and accent-insensitively, preserving original characters.
 */
export function splitHighlightSegments(
  text: string,
  query: string,
): HighlightSegment[] {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return [{ text, highlighted: false }];
  }

  const normalizedQuery = normalizeSearchText(trimmedQuery);
  if (!normalizedQuery) {
    return [{ text, highlighted: false }];
  }

  // Build normalized string alongside a map from each normalized character index
  // back to its original UTF-16 index in `text`.
  const normalizedChars: string[] = [];
  const originalIndices: number[] = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const norm = ch
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    for (let j = 0; j < norm.length; j++) {
      normalizedChars.push(norm[j]);
      originalIndices.push(i);
    }
  }

  const normalizedText = normalizedChars.join("");
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  let searchFrom = 0;

  while (searchFrom <= normalizedText.length - normalizedQuery.length) {
    const matchStart = normalizedText.indexOf(normalizedQuery, searchFrom);
    if (matchStart === -1) break;

    const matchEnd = matchStart + normalizedQuery.length - 1;
    const origStart = originalIndices[matchStart];
    const origEnd = originalIndices[matchEnd] + 1;

    if (origStart > cursor) {
      segments.push({
        text: text.slice(cursor, origStart),
        highlighted: false,
      });
    }

    segments.push({
      text: text.slice(origStart, origEnd),
      highlighted: true,
    });

    cursor = origEnd;
    searchFrom = matchStart + normalizedQuery.length;
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      highlighted: false,
    });
  }

  return segments.length > 0 ? segments : [{ text, highlighted: false }];
}
