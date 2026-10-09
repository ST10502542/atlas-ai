import type { Citation } from "@/lib/citations";
import type { Passage } from "./retrieve";
import { coverage } from "./relevance";
import { escapeMd, terms } from "./text";

export const NOT_FOUND_TEXT = "Atlas couldn't find this in your documents.";
const QUOTE_PASSAGES = 3;
const SENTENCES_PER_PASSAGE = 2;
const MAX_QUOTE = 400;

export const toCitation = (n: number, p: Passage): Citation => ({
  n,
  chunkId: p.chunkId,
  documentId: p.documentId,
  documentName: p.documentName,
  page: p.page,
  ord: p.ord,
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

const sentencesOf = (text: string) => {
  const paras = text.split(/\n\s*\n/).map((para) => para.replace(/\s+/g, " ").trim()).filter(Boolean);
  return paras.filter((para, i) => !isHeading(para, i < paras.length - 1)).flatMap((para) => para.split(/(?<=[.!?])\s+/).filter(Boolean));
};

/**
 * Extractive answer: the best question-matching sentences of the passages that cover the question best, quoted verbatim
 * (whitespace collapsed) and escaped, each followed by its [n]. Only passages that contribute a quote are cited.
 */
export function extractiveAnswer(passages: Passage[], qTerms: string[]) {
  if (!passages.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const q = new Set(qTerms);
  // Document name counts: "Refund Policy.pdf" is evidence a passage about refunds answers a refund-policy question.
  const cov = passages.map((p) => coverage(qTerms, terms(p.text + " " + p.documentName)));
  const best = Math.max(...cov);
  const quote = (p: Passage, minHits: number) =>
    sentencesOf(p.text)
      .map((s, idx) => ({ s, idx, hits: terms(s).filter((t) => q.has(t)).length }))
      .filter((x) => x.hits >= minHits)
      .sort((a, b) => b.hits - a.hits || a.idx - b.idx)
      .slice(0, SENTENCES_PER_PASSAGE)
      .sort((a, b) => a.idx - b.idx)
      .map(({ s }) => (s.length > MAX_QUOTE ? s.slice(0, MAX_QUOTE) + "..." : s));
  const picked: { p: Passage; quotes: string[] }[] = [];
  passages.forEach((p, i) => {
    if (picked.length >= QUOTE_PASSAGES || cov[i] < best * MIN_REL_COVERAGE) return;
    const quotes = quote(p, 1);
    if (quotes.length) picked.push({ p, quotes });
  });
  if (!picked.length) picked.push({ p: passages[0], quotes: quote(passages[0], 0) });
  if (!picked[0].quotes.length) return { content: NOT_FOUND_TEXT, answered: false, citations: [] as Citation[] };
  const lines = picked.flatMap(({ quotes }, i) => quotes.map((s) => '- "' + escapeMd(s) + '" [' + (i + 1) + "]"));
  return {
    content: "Here is what your documents say:\n\n" + lines.join("\n"),
    answered: true,
    citations: picked.map(({ p }, i) => toCitation(i + 1, p)),
  };
}
