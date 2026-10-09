import { describe, expect, it } from "vitest";
import { cosine, embedHash } from "@/server/rag/embed";
import { coverage, hasStemHit, idfWeights, passes } from "@/server/rag/relevance";
import { stem, termMatches, terms, tokenize } from "@/server/rag/text";

describe("text", () => {
  it("tokenizes unicode letters and digits, lowercase", () => {
    expect(tokenize("Café 25-days, A.B!")).toEqual(["café", "25", "days", "a", "b"]);
  });
  it("stems plurals", () => {
    expect(stem("days")).toBe("day");
    expect(stem("employees")).toBe("employee");
    expect(stem("policies")).toBe("policy");
    expect(stem("business")).toBe("business");
    expect(stem("gas")).toBe("gas");
  });
  it("matches deploy variants and roll back / rollback", () => {
    for (const w of ["deploys", "deployment", "deploying"]) expect(stem(w)).toBe("deploy");
    expect(stem("shipping")).toBe("ship");
    expect(terms("How do we roll back a deployment?")).toEqual(["rollback", "deploy"]);
    expect(terms("rollbacks")).toEqual(["rollback"]);
  });
  it("terms drops stopwords and dedupes", () => {
    expect(terms("How many vacation days do employees get? Days!")).toEqual(["vacation", "day", "employee"]);
    expect(terms("what is the")).toEqual([]);
  });
  it("is linear-time on adversarial input", () => {
    for (const s of ["a".repeat(500), " ".repeat(500), "a. ".repeat(170), "\n \n".repeat(170)]) {
      const t0 = performance.now();
      terms(s);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  });
});

describe("hash embedder", () => {
  it("is deterministic, unit length, and ranks overlapping text higher", () => {
    const a = embedHash("refund within thirty days");
    expect(embedHash("refund within thirty days")).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1);
    expect(cosine(a, embedHash("refund days"))).toBeGreaterThan(cosine(a, embedHash("shipping tracking email")));
    expect(cosine(embedHash(""), a)).toBe(0);
  });
});

describe("termMatches", () => {
  it("stem equality or 4+ letter prefix; coverage agrees", () => {
    expect(termMatches("refunded", "refund")).toBe(true);
    expect(termMatches("refundable", "refund")).toBe(true);
    expect(termMatches("day", "da")).toBe(false);
    expect(termMatches("cat", "catalog")).toBe(false);
    expect(coverage(["refund"], ["issued", "refunded"])).toBe(0.5); // prefix-only = half a hit
    expect(coverage(["refund"], ["refunds"])).toBe(1);
    expect(hasStemHit(["refund"], ["refunded"])).toBe(false);
  });

  it("strict gate needs a stem-exact term; loose gate only coverage > 0", () => {
    expect(passes(0.5, "hash-v1", undefined, false, false)).toBe(false);
    expect(passes(0.5, "hash-v1", undefined, false, true)).toBe(true);
    expect(passes(0.5, "hash-v1", undefined, true, false)).toBe(true);
  });
});

describe("idfWeights", () => {
  it("rare/unknown terms outweigh common ones, so a matched generic term alone fails the strict coverage gate", () => {
    const w = idfWeights(["refund policy", "shipping policy", "returns policy", "vacation days"], ["policy", "privacy"]);
    expect(w("privacy")).toBeGreaterThan(w("policy")); // df=0 -> max
    expect(coverage(["privacy", "policy"], ["policy"], w)).toBeLessThan(0.35);
    expect(coverage(["privacy", "policy"], ["privacy", "policy"], w)).toBe(1);
  });
});
