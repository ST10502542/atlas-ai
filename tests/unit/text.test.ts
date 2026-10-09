import { describe, expect, it } from "vitest";
import { cosine, embedHash } from "@/server/rag/embed";
import { stem, terms, tokenize } from "@/server/rag/text";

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
