// Labels on journal entries: each one matches entries by its pattern (a
// case-insensitive regex like "sleep|slept|tired") and can also be put on
// an entry by hand.
export interface JournalLabel {
  id: string;
  name: string;
  // Empty for a label that's only put on by hand.
  pattern: string;
  created_at: string;
}

// A label put on an entry by hand.
export interface EntryLabel {
  entry_id: string;
  label_id: string;
}

// A label shown on an entry, and whether it was put there by hand.
export interface ShownLabel {
  id: string;
  name: string;
  manual: boolean;
}

// The database wraps matches in these private-use characters (see
// JournalEntry), and so do label highlights.
const MATCH_START = "\ue000";
const MATCH_END = "\ue001";

// The pattern as a regex, or null when it's empty or not a valid regex.
export function labelRegex(pattern: string, global = false): RegExp | null {
  const source = pattern.trim();
  if (!source) return null;
  try {
    return new RegExp(source, global ? "gi" : "i");
  } catch {
    return null;
  }
}

// Whether the pattern can't be read as a regex (empty is fine).
export const badPattern = (pattern: string) =>
  pattern.trim() !== "" && labelRegex(pattern) === null;

// "sleep, slept, tired" is read as "sleep|slept|tired", so a plain list of
// words works too.
export function normalizePattern(pattern: string): string {
  const trimmed = pattern.trim();
  if (/[|\\()[\]^$*+?{}]/.test(trimmed)) return trimmed;
  return trimmed
    .split(/\s*,\s*/)
    .filter(Boolean)
    .join("|");
}

// The labels on an entry: those its text matches, then those put on it by
// hand, each once, in the order of `labels`.
export function labelsFor(
  entry: { id: string; text: string },
  labels: JournalLabel[],
  manual: EntryLabel[],
): ShownLabel[] {
  const byHand = new Set(
    manual.filter((m) => m.entry_id === entry.id).map((m) => m.label_id),
  );
  return labels.flatMap((l) => {
    const matched = labelRegex(l.pattern)?.test(entry.text) ?? false;
    if (!matched && !byHand.has(l.id)) return [];
    return [{ id: l.id, name: l.name, manual: !matched }];
  });
}

// The text with the pattern's matches wrapped for highlighting.
export function highlightMatches(text: string, pattern: string): string {
  const re = labelRegex(pattern, true);
  if (!re) return text;
  return text.replace(re, (m) =>
    m ? `${MATCH_START}${m}${MATCH_END}` : m,
  );
}
