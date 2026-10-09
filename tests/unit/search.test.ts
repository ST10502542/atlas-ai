import { describe, expect, it } from "vitest";
import { highlightSnippet, terms } from "@/server/rag/text";
import { search } from "@/server/services/search";
import * as c from "@/server/services/collections";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TEXT = "Narwhal tusk inspections happen every March without exception.";

describe("highlightSnippet", () => {
  it("marks matching tokens, windows long text, returns plain segments", () => {
    const text = `${"filler ".repeat(100)}the narwhal swims ${"filler ".repeat(100)}`;
    const segs = highlightSnippet(text, terms("narwhal"));
    expect(segs.filter((s) => s.mark).map((s) => s.text)).toEqual(["narwhal"]);
    expect(segs.map((s) => s.text).join("").length).toBeLessThanOrEqual(240);
    expect(highlightSnippet("<b>x</b> hello", terms("zzz")).map((s) => s.mark)).toEqual([false]);
  });

  it("marks stem/prefix variants, separates blocks, snaps to words with ellipses", () => {
    const m = (t: string, q: string) => highlightSnippet(t, terms(q)).filter((s) => s.mark).map((s) => s.text);
    expect(m("Refunded and refundable items", "refund")).toEqual(["Refunded", "refundable"]);
    expect(m("cat catalog", "cat")).toEqual(["cat"]); // short terms do not prefix-match
    const joined = highlightSnippet("Rollback\nRollback: revert it", terms("rollback")).map((s) => s.text).join("");
    expect(joined).toBe("Rollback · Rollback: revert it");
    const text = `${"filler ".repeat(60)}the narwhal swims ${"filler ".repeat(60)}`;
    const segs = highlightSnippet(text, terms("narwhal"));
    expect(segs[0].text).toBe("…");
    expect(segs.at(-1)!.text).toBe("…");
    expect(segs[1].text).toMatch(/^filler/);
  });
});

describe("search", () => {
  it("finds, links to the preview with a quote, respects grants and collection filter, validates", async () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const { id } = makeCollection(ws, "Locked");
    const other = makeCollection(ws, "Open", true);
    await uploadAndIngest(ws.ctx, id, "n.txt", TEXT);

    const r = await search(ws.ctx, { q: "narwhal tusk inspections" });
    expect(r).toHaveLength(1);
    expect(r[0].collectionName).toBe("Locked");
    expect(r[0].segments.some((s) => s.mark)).toBe(true);
    expect(r[0].href).toMatch(/^\/documents\/[\w-]+\?chunk=\d+(&page=\d+)?&quote=\d+-\d+$/);

    expect(await search(m.ctx, { q: "narwhal tusk inspections" })).toEqual([]); // not granted
    expect(await search(m.ctx, { q: "narwhal", collectionId: id })).toEqual([]); // no oracle
    c.grant(ws.ctx, id, m.ctx.userId);
    expect(await search(m.ctx, { q: "narwhal tusk inspections", collectionId: id })).toHaveLength(1);
    expect(await search(m.ctx, { q: "narwhal tusk inspections", collectionId: other.id })).toEqual([]);
    expect(await search(ws.ctx, { q: "narwhal tusk inspections", collectionId: crypto.randomUUID() })).toEqual([]);

    // Search gate is loose (spec 5.7): one of three words present is enough.
    expect(await search(ws.ctx, { q: "narwhal zebra volcano" })).toHaveLength(1);

    // Hostile FTS syntax in q is neutralised (quoted alnum tokens only), not an error and not a widened match.
    expect(await search(ws.ctx, { q: '"narwhal" OR tusk* NEAR(' })).toHaveLength(1);
    expect(await search(ws.ctx, { q: '* OR col:x NEAR( ") ' })).toEqual([]);

    await expect(search(ws.ctx, { q: "   " })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(search(ws.ctx, { q: "x".repeat(501) })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("rate limits", async () => {
    const ws = makeWorkspace();
    for (let i = 0; i < 30; i++) await search(ws.ctx, { q: "anything" });
    await expect(search(ws.ctx, { q: "anything" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
