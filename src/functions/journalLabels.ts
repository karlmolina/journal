// Labels on journal entries: each one matches entries by its words (a comma
// list like "sleep, tired, work out", each also matching its other forms
// like sleeping or worked out) and can also be put on an entry by hand.
export interface JournalLabel {
  id: string;
  name: string;
  // Its words, comma separated: "sleep, tired". A word ending in * matches
  // any ending ("bed*" is bedtime too), and a part with other regex
  // characters is read as a regex. Empty for a label only put on by hand.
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

// A label's words: the comma list split up.
export const labelWords = (pattern: string) =>
  pattern
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean);

// A part of the list that's plain words (with an optional * at the end),
// rather than a regex.
const PLAIN = /^[\p{L}\p{N}' -]+\*?$/u;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const VOWEL = /[aeiou]/;

// A word and its other forms, as regex alternatives: walk, walks, walked,
// walking, walker; bake, baked, baking; jog, jogged, jogging; cry, cried,
// cries. Loose on purpose: extra forms that aren't words never match.
export function wordForms(word: string): string[] {
  const w = word.toLowerCase();
  const forms = new Set([w]);
  if (!/^\p{L}+$/u.test(w) || w.length < 2) return [...forms];
  for (const end of ["s", "es", "ed", "ing", "er", "ers", "y"])
    forms.add(w + end);
  const last = w[w.length - 1];
  const stem = w.slice(0, -1);
  if (last === "e") {
    for (const end of ["d", "r", "rs"]) forms.add(w + end);
    forms.add(stem + "ing");
    forms.add(stem + "y");
  }
  if (last === "y" && !VOWEL.test(w[w.length - 2])) {
    for (const end of ["ies", "ied", "ier"]) forms.add(stem + end);
  }
  // A short vowel before one consonant doubles it: jog -> jogged.
  if (
    w.length >= 3 &&
    !VOWEL.test(last) &&
    !"wxy".includes(last) &&
    VOWEL.test(w[w.length - 2]) &&
    !VOWEL.test(w[w.length - 3])
  ) {
    for (const end of ["ed", "ing", "er", "y"]) forms.add(w + last + end);
  }
  // Longest first, so the whole word is what's highlighted.
  return [...forms].sort((a, b) => b.length - a.length);
}

// One part of the list as a regex source.
function wordSource(part: string): string {
  if (!PLAIN.test(part)) return part;
  const wild = part.endsWith("*");
  const words = (wild ? part.slice(0, -1) : part)
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  const body = words
    .map((w, i) =>
      wild && i === words.length - 1
        ? `${escape(w.toLowerCase())}\\w*`
        : `(?:${wordForms(w).map(escape).join("|")})`,
    )
    .join("[\\s-]+");
  return `\\b${body}\\b`;
}

// The words as one regex source (JavaScript's syntax; \b is \y in
// Postgres), or "" when there are none.
export function patternSource(pattern: string): string {
  return labelWords(pattern).map(wordSource).filter(Boolean).join("|");
}

// The pattern as a regex, or null when it's empty or not a valid regex.
export function labelRegex(pattern: string, global = false): RegExp | null {
  const source = patternSource(pattern);
  if (!source) return null;
  try {
    return new RegExp(source, global ? "gi" : "i");
  } catch {
    return null;
  }
}

// Whether the pattern can't be read as a regex (empty is fine).
export const badPattern = (pattern: string) =>
  patternSource(pattern) !== "" && labelRegex(pattern) === null;

// Tidies the words into "a, b, c". An old "a|b|c" list of plain words
// becomes commas too; a real regex is left alone.
export function normalizePattern(pattern: string): string {
  const trimmed = pattern.trim();
  const pipes = trimmed.split(/\s*\|\s*/);
  const parts =
    pipes.length > 1 && pipes.every((p) => p === "" || PLAIN.test(p))
      ? pipes
      : labelWords(trimmed);
  return parts.filter(Boolean).join(", ");
}

// The words with one more added, unless it's already there.
export function addWord(pattern: string, word: string): string {
  const words = labelWords(normalizePattern(pattern));
  const w = word.trim().replace(/\s+/g, " ");
  if (!w || words.some((x) => x.toLowerCase() === w.toLowerCase()))
    return words.join(", ");
  return [...words, w].join(", ");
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
  return text.replace(re, (m) => (m ? `${MATCH_START}${m}${MATCH_END}` : m));
}
