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

export const hasContent = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Backslash-escapes markdown/HTML-significant characters so document text cannot forge citation markers, links or images. */
export const escapeMd = (s: string) => s.replace(/[\\`*_[\]()#>!|<]/g, "\\$&");
