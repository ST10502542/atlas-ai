import { hasContent } from "./text";

export type Segment = { page: number | null; text: string };
export type Chunk = { ord: number; page: number | null; charStart: number; charEnd: number; text: string };

export const TARGET = 900;
export const MAX = 1400;

type Span = { s: number; e: number };

/** Shrinks [s,e) to exclude surrounding whitespace; null if nothing is left. */
function trim(text: string, s: number, e: number): Span | null {
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return s < e ? { s, e } : null;
}

/** Splits [s,e) wherever `re` matches inside it, returning the trimmed pieces between matches. */
function splitBy(text: string, s: number, e: number, re: RegExp): Span[] {
  const out: Span[] = [];
  const sub = text.slice(s, e);
  let last = 0;
  for (const m of sub.matchAll(re)) {
    const piece = trim(text, s + last, s + m.index);
    if (piece) out.push(piece);
    last = m.index + m[0].length;
  }
  const tail = trim(text, s + last, e);
  if (tail) out.push(tail);
  return out;
}

/** Paragraphs, then sentences for any paragraph over MAX, then hard cuts: every atom is <= MAX. */
function atoms(text: string): Span[] {
  const out: Span[] = [];
  for (const p of splitBy(text, 0, text.length, /\n[ \t]*\n/g)) {
    const pieces = p.e - p.s <= MAX ? [p] : splitBy(text, p.s, p.e, /(?<=[.!?])\s+/g);
    for (const a of pieces)
      for (let s = a.s; s < a.e; s += MAX) {
        const cut = trim(text, s, Math.min(s + MAX, a.e));
        if (cut) out.push(cut);
      }
  }
  return out;
}

/** Greedy packing up to TARGET chars, no overlap. PDF chunks never cross pages. `segment.text.slice(charStart, charEnd) === text`. */
export function chunk(segments: Segment[]): Chunk[] {
  const out: Chunk[] = [];
  for (const seg of segments) {
    let cur: Span | null = null;
    const flush = () => {
      if (!cur) return;
      const text = seg.text.slice(cur.s, cur.e);
      if (hasContent(text)) out.push({ ord: out.length, page: seg.page, charStart: cur.s, charEnd: cur.e, text });
      cur = null;
    };
    for (const a of atoms(seg.text)) {
      if (cur && a.e - cur.s > TARGET) flush();
      cur = cur ? { s: cur.s, e: a.e } : a;
    }
    flush();
  }
  return out;
}
