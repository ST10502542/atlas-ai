// Pure text helpers shared by chunking, embedding and (later) retrieval. All regexes are linear-time.
const STOPWORDS = new Set(
  `a an and are as at be been but by can could did do does for from get gets had has have how i if in into is it its me my of on or our
  should so than that the their them then there these they this those to us was we were what when where which who whom why will with would you your
  many much any some about`.split(/\s+/),
);

export const tokenize = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Light English stemmer: plurals (days -> day, policies -> policy) and -ment/-ing (deployment, deploying -> deploy). Matching only, never shown. */
export function stem(w: string): string {
  let s = w;
  if (s.length > 4 && s.endsWith("ies")) s = s.slice(0, -3) + "y";
  else if (s.length > 4 && /(ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith("s") && !/(ss|us|is)$/.test(s)) s = s.slice(0, -1);
  const base = s.length > 6 && s.endsWith("ment") ? s.slice(0, -4) : s.length > 5 && s.endsWith("ing") ? s.slice(0, -3) : s;
  return base === s ? s : base.replace(/([^aeiou])\1$/, "$1"); // shipping -> shipp -> ship
}

/** Distinct unstemmed content tokens ("roll back" -> "rollback"); FTS applies its own porter stemming to these. */
export const contentTokens = (s: string): string[] => [
  ...new Set(
    tokenize(s.replace(/\broll\s+back\b/gi, "rollback")).filter((t) => !STOPWORDS.has(t)),
  ),
];

/** Distinct content terms: contentTokens -> stem. */
export const terms = (s: string): string[] => [...new Set(contentTokens(s).map(stem))];

/** One matching rule for coverage gate and highlighter: stem equality, or (4+ letters) token starts with a 4+ letter query stem ("refunded" for "refund"), mirroring FTS porter matching. */
export const termMatches = (token: string, queryStem: string): boolean => {
  const l = token.toLowerCase();
  return stem(l) === queryStem || (l.length >= 4 && queryStem.length >= 4 && l.startsWith(queryStem));
};

export const hasContent = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Backslash-escapes markdown/HTML-significant characters so document text cannot forge citation markers, links or images. */
export const escapeMd = (s: string) => s.replace(/[\\`*_[\]()#>!|<]/g, "\\$&");

export type Segment = { text: string; mark: boolean };

/** ~240-char window around the first matching token, split into marked/unmarked segments (React renders <mark>; no HTML).
 * A token matches if its stem is a query stem, or (4+ letters) it starts with a 4+ letter query stem ("refunded" for "refund"), mirroring FTS porter matching.
 * Blocks (lines) are joined with " · " so a heading never glues onto the body; the window snaps to word boundaries with "…" when truncated. */
export function highlightSnippet(raw: string, qTerms: string[], size = 240): Segment[] {
  const text = raw.trim().replace(/\s*\n\s*/g, " · ");
  const hits = [...text.matchAll(/[\p{L}\p{N}]+/gu)].filter((m) => qTerms.some((t) => termMatches(m[0], t)));
  const room = size - 2; // reserve the two ellipses
  const first = hits[0]?.index ?? 0;
  let start = Math.max(0, Math.min(first - 60, text.length - room));
  let end = Math.min(text.length, start + room);
  if (start > 0) start = text.indexOf(" ", start) < 0 || text.indexOf(" ", start) > first ? start : text.indexOf(" ", start) + 1;
  if (end < text.length) end = text.lastIndexOf(" ", end) > Math.max(start, first) ? text.lastIndexOf(" ", end) : end;
  const out: Segment[] = [];
  let at = start;
  const push = (to: number, mark: boolean) => to > at && (out.push({ text: text.slice(at, to), mark }), (at = to));
  for (const m of hits) {
    const s = m.index!;
    if (s < start || s + m[0].length > end) continue;
    push(s, false);
    push(s + m[0].length, true);
  }
  push(end, false);
  if (start > 0) out.unshift({ text: "…", mark: false });
  if (end < text.length) out.push({ text: "…", mark: false });
  return out;
}
