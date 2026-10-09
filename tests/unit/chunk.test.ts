import { describe, expect, it } from "vitest";
import { chunk, MAX } from "@/server/rag/chunk";

const sentence = "The quick brown fox jumps over the lazy dog. ";

describe("chunk", () => {
  it("keeps offsets exact: slice(charStart, charEnd) === text", () => {
    const text = `Intro paragraph here.\n\n${sentence.repeat(60)}\n\n  \tIndented last one.  \n\n\n\nEnd.`;
    const out = chunk([{ page: null, text }]);
    expect(out.length).toBeGreaterThan(2);
    out.forEach((c, i) => {
      expect(text.slice(c.charStart, c.charEnd)).toBe(c.text);
      expect(c.ord).toBe(i);
      expect(c.text).toBe(c.text.trim());
    });
  });
  it("never crosses PDF pages and numbers ord globally", () => {
    const out = chunk([
      { page: 1, text: "Page one text." },
      { page: 2, text: "Page two text.\n\nMore of page two." },
      { page: 3, text: "   " },
    ]);
    expect(out.map((c) => c.page)).toEqual([1, 2]);
    expect(out.map((c) => c.ord)).toEqual([0, 1]);
    expect(out[1].text).toBe("Page two text.\n\nMore of page two.");
  });
  it("splits long paragraphs at sentences and hard-cuts sentence-less text, each <= MAX", () => {
    for (const text of [sentence.repeat(100), "x".repeat(5000)]) {
      const out = chunk([{ page: null, text }]);
      expect(out.length).toBeGreaterThan(1);
      for (const c of out) {
        expect(c.text.length).toBeLessThanOrEqual(MAX);
        expect(text.slice(c.charStart, c.charEnd)).toBe(c.text);
      }
    }
  });
  it("drops chunks without letters or digits", () => {
    expect(chunk([{ page: null, text: "--- *** !!!" }])).toEqual([]);
  });
  it("handles 500-char adversarial input quickly", () => {
    for (const text of ["\n".repeat(500), " \n".repeat(250), ". ".repeat(250), "a\n \n".repeat(125)]) {
      const t0 = performance.now();
      chunk([{ page: null, text }]);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  });
});
