// Pure text helpers shared by chunking, embedding and (later) retrieval. All regexes are linear-time.
const STOPWORDS = new Set(
  `a an and are as at be been but by can could did do does for from get gets had has have how i if in into is it its me my of on or our
  should so than that the their them then there these they this those to us was we were what when where which who whom why will with would you your
  many much any some about`.split(/\s+/),
);

export const tokenize = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Light English stemmer: enough to match plurals (days -> day, employees -> employee, policies -> policy). */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && /(ss|sh|ch|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

/** Distinct content terms: tokenize -> drop stopwords -> stem. */
export const terms = (s: string): string[] => [...new Set(tokenize(s).filter((t) => !STOPWORDS.has(t)).map(stem))];

export const hasContent = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Backslash-escapes markdown/HTML-significant characters so document text cannot forge citation markers, links or images. */
export const escapeMd = (s: string) => s.replace(/[\\`*_[\]()#>!|<]/g, "\\$&");
