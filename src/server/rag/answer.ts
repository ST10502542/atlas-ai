import type { Citation } from "@/lib/citations";
import type { Passage } from "./retrieve";
import { aiStatus, ollamaChat, type ChatMessage } from "./ollama";
import { UNIFORM, type Weigh } from "./relevance";
import { buildMessages } from "./prompts";
import { contentTokens, escapeMd, stem, termMatches } from "./text";

export const NOT_FOUND_TEXT = "Atlas couldn't find this in your documents.";
const QUOTE_PASSAGES = 3;
const SENTENCES_PER_PASSAGE = 2;
const MAX_QUOTE = 400;

export const toCitation = (n: number, p: Passage, q?: { start: number; end: number }): Citation => ({
  n,
  chunkId: p.chunkId,
  documentId: p.documentId,
  documentName: p.documentName,
  collectionName: p.collectionName,
  page: p.page,
  ord: p.ord,
  ...(q && { quoteStart: p.charStart + q.start, quoteEnd: p.charStart + q.end }), // absolute in the document text
});

/** Drops every [n] marker whose n is outside 1..k. */
export const filterCitations = (text: string, k: number) =>
  text.replace(/\[(\d{1,6})\]/g, (m, d: string) => (+d >= 1 && +d <= k ? m : ""));

/** Best match of one query term in a sentence: 2 for a stem match, 1 for prefix-only ("refunded" for "refund"), else 0. */
const termScore = (toks: string[], t: string) => toks.reduce((m, w) => Math.max(m, stem(w) === t ? 2 : termMatches(w, t) ? 1 : 0), 0);

/** Sentence score: sum over DISTINCT query terms of that term's best match (word variants of one term never add up). */
const hitsOf = (s: string, qTerms: string[], w: Weigh) => {
  const toks = contentTokens(s);
  return [...new Set(qTerms)].reduce((n, t) => n + w(t) * termScore(toks, t), 0);
};

const MIN_REL_COVERAGE = 0.75; // a passage must score at least this share of the top passage score
const WORDS_IN_HEADING = 8;

/** Heading = a markdown "#" line, or a short block with no terminal punctuation that is followed by another block. Bullets are content. */
const isHeading = (para: string, hasNext: boolean) =>
  /^#/.test(para) ||
  (hasNext && !/^([-*+]|\d+[.)])\s/.test(para) && !/[.!?:;]["')\]]?$/.test(para) && para.length <= 80 && para.split(" ").length <= WORDS_IN_HEADING);

const FUNCTION_WORDS = new Set("is are to of with for and or the a an in on by must may will can should be that".split(" "));
const VERBS = new Set("is are must may will can should be".split(" "));

/** A glued first line is only a title if it is short, unpunctuated, ends on a content word and has no verb/modal (else it is wrapped prose). */
const looksLikeTitle = (line: string) => {
  const words = line.split(/\s+/).map((w) => w.toLowerCase());
  const raw = line.split(/\s+/);
  const titleCase = line.length <= 40 && raw.every((w, i) => /^[A-Z0-9]/.test(w) || (i > 0 && FUNCTION_WORDS.has(words[i])));
  return (words.length <= 4 || titleCase) && !/[.!?:;,]$/.test(line) && !FUNCTION_WORDS.has(words[words.length - 1]) && !words.some((w) => VERBS.has(w));
};

export type Sentence = { s: string; start: number; end: number; hits?: number }; // start/end: offsets in the raw passage text

/** Non-heading sentences, whitespace-collapsed for quoting, with their raw offsets so the source can highlight them. */
export const sentencesOf = (text: string): Sentence[] => {
  const paras = [...text.matchAll(/(?:[^\n]|\n(?![ \t]*\n))+/g)].map((m) => ({ raw: m[0], at: m.index })).filter((x) => x.raw.trim());
  return paras.flatMap(({ raw, at }, i) => {
    let body = raw.trim();
    if (isHeading(body.replace(/\s+/g, " "), i < paras.length - 1)) return [];
    let base = at + raw.indexOf(body);
    // Peel heading lines glued directly above their body; the next line must start uppercase so hard-wrapped prose stays intact.
    for (let nl = body.indexOf("\n"); nl > 0; nl = body.indexOf("\n")) {
      const first = body.slice(0, nl).trim();
      const next = body.slice(nl + 1).trimStart();
      if (!/^[A-Z]/.test(next) || !looksLikeTitle(first) || !isHeading(first, true)) break;
      base += body.length - next.length;
      body = next;
    }
    const out: Sentence[] = [];
    let from = 0;
    for (const m of [...body.matchAll(/(?<=[.!?])\s+/g), { index: body.length, 0: "" }]) {
      const piece = body.slice(from, m.index);
      if (piece) out.push({ s: piece.replace(/\s+/g, " "), start: base + from, end: base + m.index });
      from = m.index + m[0].length;
    }
    return out;
  });
};

/**
 * Extractive answer: the best question-matching sentences of the passages that cover the question best, quoted verbatim
 * (whitespace collapsed) and escaped, each followed by its [n]. Only passages that contribute a quote are cited; each
 * citation carries the offsets of its best-matching quoted sentence.
 */
export function extractiveAnswer(passages: Passage[], qTerms: string[], w: Weigh = UNIFORM) {
  if (!passages.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const quote = (p: Passage) => {
    const sents = sentencesOf(p.text)
      .map((x, idx) => ({ ...x, idx, hits: hitsOf(x.s, qTerms, w) }))
      .filter((x) => x.hits > 0);
    // Passage score: per distinct term, its best match over all quotable sentences, so an answer split over two sentences gets full credit.
    // The document name is an extra (never quoted) source at half credit, so a title-only match can't tip selection against a real sentence match.
    const toks = sents.map((x) => contentTokens(x.s));
    const title = contentTokens(p.documentName);
    const score = [...new Set(qTerms)].reduce((n, t) => n + w(t) * Math.max(0, termScore(title, t) / 2, ...toks.map((k) => termScore(k, t))), 0);
    const quotes = sents
      .sort((a, b) => b.hits - a.hits || a.idx - b.idx)
      .slice(0, SENTENCES_PER_PASSAGE)
      .sort((a, b) => a.idx - b.idx)
      .map(({ s, start, end, hits }) => ({ s: s.length > MAX_QUOTE ? s.slice(0, MAX_QUOTE) + "..." : s, start, end, hits }));
    return { p, quotes, score };
  };
  const scored = passages.map(quote).filter((x) => x.quotes.length);
  if (!scored.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const topScore = Math.max(...scored.map((x) => x.score));
  const strong = scored
    .filter((x) => x.score >= topScore * MIN_REL_COVERAGE)
    .sort((a, b) => b.score - a.score)
    .slice(0, QUOTE_PASSAGES);
  const lines = strong.flatMap(({ quotes }, i) => quotes.map(({ s }) => '- "' + escapeMd(s) + '" [' + (i + 1) + "]"));
  return {
    content: "Here is what your documents say:\n\n" + lines.join("\n"),
    answered: true,
    citations: strong.map(({ p, quotes }, i) => toCitation(i + 1, p, quotes.reduce((a, b) => ((b.hits ?? 0) > (a.hits ?? 0) ? b : a)))),
  };
}

const MAX_LLM_TEXT = 4000;

/**
 * Model output is untrusted and, unlike document text, is not escaped. Drops <think> blocks, angle brackets, every markdown
 * link/image (a link whose text is just a number becomes a plain [n]) and every [n] outside 1..k. null = over the size cap.
 */
export function cleanModelText(raw: string, k: number): string | null {
  const text = raw.replace(/<think>[\s\S]*?(<\/think>|$)/gi, "").trim();
  if (text.length > MAX_LLM_TEXT) return null;
  const noLinks = text
    .replace(/[<>]/g, "")
    .replace(/!?\[([^\]\n]{0,200})\]\([^)\n]{0,2000}\)/g, (_, t: string) => (/^\d{1,6}$/.test(t.trim()) ? `[${t.trim()}]` : t));
  return filterCitations(noLinks, k).trim();
}

export type LocalAnswer = { notFound: true } | { notFound: false; content: string; cited: number[] };

/** Local AI answer over the passages (source n = index + 1), or null to fall back to extractive (off, busy, error, over cap, no valid [n]). */
export async function localAnswer(question: string, passages: Passage[], history: ChatMessage[], instructions?: string | null): Promise<LocalAnswer | null> {
  if (!passages.length || !(await aiStatus()).chat) return null;
  const raw = await ollamaChat(buildMessages(question, passages, history, instructions));
  if (raw === null) return null;
  const text = cleanModelText(raw, passages.length);
  if (!text) return null;
  if (/^NOT_FOUND\W*$/.test(text)) return { notFound: true };
  // Renumber by first appearance (like extractive): cited[i] is the passage number now shown as [i+1].
  const cited = [...new Set([...text.matchAll(/\[(\d{1,6})\]/g)].map((m) => +m[1]))];
  const content = text.replace(/\[(\d{1,6})\]/g, (_, d: string) => `[${cited.indexOf(+d) + 1}]`);
  return cited.length ? { notFound: false, content, cited } : null;
}

/** Offsets (relative to the passage text) of the sentence that best matches the question, or undefined if none matches. */
export function bestQuote(p: Passage, qTerms: string[], w: Weigh = UNIFORM): { start: number; end: number } | undefined {
  let best: { start: number; end: number } | undefined;
  let top = 0;
  for (const x of sentencesOf(p.text)) {
    const hits = hitsOf(x.s, qTerms, w);
    if (hits > top) [top, best] = [hits, x];
  }
  return best && { start: best.start, end: best.end };
}
