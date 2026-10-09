import type { Citation } from "@/lib/citations";
import type { Passage } from "./retrieve";
import { aiStatus, ollamaChat, type ChatMessage } from "./ollama";
import { buildMessages } from "./prompts";
import { coverage } from "./relevance";
import { escapeMd, terms } from "./text";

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

const MIN_REL_COVERAGE = 0.75; // a passage must cover at least this share of what the best passage covers
const WORDS_IN_HEADING = 8;

/** Heading = a markdown "#" line, or a short block with no terminal punctuation that is followed by another block. Bullets are content. */
const isHeading = (para: string, hasNext: boolean) =>
  /^#/.test(para) ||
  (hasNext && !/^([-*+]|\d+[.)])\s/.test(para) && !/[.!?:;]["')\]]?$/.test(para) && para.length <= 80 && para.split(" ").length <= WORDS_IN_HEADING);

type Sentence = { s: string; start: number; end: number; hits?: number }; // start/end: offsets in the raw passage text

/** Non-heading sentences, whitespace-collapsed for quoting, with their raw offsets so the source can highlight them. */
const sentencesOf = (text: string): Sentence[] => {
  const paras = [...text.matchAll(/(?:[^\n]|\n(?![ \t]*\n))+/g)].map((m) => ({ raw: m[0], at: m.index })).filter((x) => x.raw.trim());
  return paras.flatMap(({ raw, at }, i) => {
    const body = raw.trim();
    if (isHeading(body.replace(/\s+/g, " "), i < paras.length - 1)) return [];
    const base = at + raw.indexOf(body);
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
export function extractiveAnswer(passages: Passage[], qTerms: string[]) {
  if (!passages.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const q = new Set(qTerms);
  // Document name counts: "Refund Policy.pdf" is evidence a passage about refunds answers a refund-policy question.
  const cov = passages.map((p) => coverage(qTerms, terms(p.text + " " + p.documentName)));
  const best = Math.max(...cov);
  const quote = (p: Passage, minHits: number): Sentence[] =>
    sentencesOf(p.text)
      .map((x, idx) => ({ ...x, idx, hits: terms(x.s).filter((t) => q.has(t)).length }))
      .filter((x) => x.hits >= minHits)
      .sort((a, b) => b.hits - a.hits || a.idx - b.idx)
      .slice(0, SENTENCES_PER_PASSAGE)
      .sort((a, b) => a.idx - b.idx)
      .map(({ s, start, end, hits }) => ({ s: s.length > MAX_QUOTE ? s.slice(0, MAX_QUOTE) + "..." : s, start, end, hits }));
  const picked: { p: Passage; quotes: Sentence[] }[] = [];
  passages.forEach((p, i) => {
    if (picked.length >= QUOTE_PASSAGES || cov[i] < best * MIN_REL_COVERAGE) return;
    const quotes = quote(p, 1);
    if (quotes.length) picked.push({ p, quotes });
  });
  if (!picked.length) picked.push({ p: passages[0], quotes: quote(passages[0], 0) });
  if (!picked[0].quotes.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const lines = picked.flatMap(({ quotes }, i) => quotes.map(({ s }) => '- "' + escapeMd(s) + '" [' + (i + 1) + "]"));
  return {
    content: "Here is what your documents say:\n\n" + lines.join("\n"),
    answered: true,
    citations: picked.map(({ p, quotes }, i) => toCitation(i + 1, p, quotes.reduce((a, b) => ((b.hits ?? 0) > (a.hits ?? 0) ? b : a)))),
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
export function bestQuote(p: Passage, qTerms: string[]): { start: number; end: number } | undefined {
  const q = new Set(qTerms);
  let best: { start: number; end: number } | undefined;
  let top = 0;
  for (const x of sentencesOf(p.text)) {
    const hits = terms(x.s).filter((t) => q.has(t)).length;
    if (hits > top) [top, best] = [hits, x];
  }
  return best && { start: best.start, end: best.end };
}
