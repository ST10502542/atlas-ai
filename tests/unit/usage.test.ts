import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { askEvent, document } from "@/server/db/schema";
import { stats } from "@/server/services/usage";
import { addMember, makeCollection, makeWorkspace } from "../helpers";

const NOW = new Date("2026-03-10T12:00:00Z");
type WS = ReturnType<typeof makeWorkspace>;
const ev = (ws: WS, at: Date, o: Partial<typeof askEvent.$inferInsert> = {}) =>
  db.insert(askEvent).values({ workspaceId: ws.ctx.workspaceId, userId: ws.ctx.userId, answered: true, mode: "extractive", latencyMs: 1, citedDocsJson: "[]", createdAt: at, ...o }).run();

describe("usage.stats", () => {
  it("is admin-only", async () => {
    const ws = makeWorkspace();
    await expect(stats(addMember(ws, "member").ctx, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("empty workspace is all zeros", async () => {
    const s = await stats(makeWorkspace().ctx, NOW);
    expect(s.days).toHaveLength(30);
    expect(s.days.at(-1)).toEqual({ date: "2026-03-10", count: 0 });
    expect(s.days.every((d) => d.count === 0)).toBe(true);
    expect(s).toMatchObject({ activeUsers: 0, unanswered: { count: 0, rate: 0 }, topDocuments: [], perAgent: [], docsByCollection: [], docsByStatus: { processing: 0, ready: 0, failed: 0 }, modes: { extractive: 0, "local-ai": 0 } });
    expect(s.ai.mode).toBe("extractive");
  });

  it("buckets by workspace timezone, not UTC", async () => {
    const ws = makeWorkspace({ tz: "America/New_York" });
    ev(ws, new Date("2026-03-10T03:30:00Z")); // 23:30 Mar 9 in New York (UTC-4)
    ev(ws, new Date("2026-03-10T04:30:00Z")); // 00:30 Mar 10 local
    const s = await stats(ws.ctx, NOW);
    expect(s.days.find((d) => d.date === "2026-03-09")!.count).toBe(1);
    expect(s.days.find((d) => d.date === "2026-03-10")!.count).toBe(1);
    expect(s.days[0].date).toBe("2026-02-09");
  });

  it("UTC midnight lands on the previous local day for a western zone, same day for UTC", async () => {
    const at = new Date("2026-03-10T00:00:00Z");
    const utc = makeWorkspace();
    const ny = makeWorkspace({ tz: "America/New_York" });
    ev(utc, at);
    ev(ny, at);
    expect((await stats(utc.ctx, NOW)).days.find((d) => d.count)!.date).toBe("2026-03-10");
    expect((await stats(ny.ctx, NOW)).days.find((d) => d.count)!.date).toBe("2026-03-09");
  });

  it("drops events older than 30 local days", async () => {
    const ws = makeWorkspace();
    ev(ws, new Date("2026-02-08T23:59:00Z")); // 31 days back
    ev(ws, new Date("2026-02-09T00:00:00Z")); // first bucket
    const s = await stats(ws.ctx, NOW);
    expect(s.days[0]).toEqual({ date: "2026-02-09", count: 1 });
    expect(s.days.reduce((n, d) => n + d.count, 0)).toBe(1);
  });

  it("aggregates agents, unanswered, modes, top documents, docs by status/collection", async () => {
    const ws = makeWorkspace();
    const other = addMember(ws, "member");
    const c1 = makeCollection(ws, "Alpha");
    makeCollection(ws, "Empty");
    for (const status of ["ready", "ready", "failed"] as const)
      db.insert(document).values({ workspaceId: ws.ctx.workspaceId, collectionId: c1.id, uploaderName: "x", originalName: "n", storedName: "s", mimeType: "text/plain", ext: "txt", sizeBytes: 1, contentHash: crypto.randomUUID(), status }).run();
    const at = new Date("2026-03-09T10:00:00Z");
    ev(ws, at, { agentName: "HR", citedDocsJson: JSON.stringify([{ id: "a", name: "A.pdf" }]) });
    ev(ws, at, { userId: other.ctx.userId, citedDocsJson: JSON.stringify([{ id: "a", name: "A.pdf" }, { id: "b", name: "B.pdf" }]) });
    ev(ws, at, { agentName: "HR", answered: false });
    ev(ws, at, { mode: "local-ai", citedDocsJson: JSON.stringify([{ id: "b", name: "B.pdf" }]) });
    const s = await stats(ws.ctx, NOW);
    expect(s.activeUsers).toBe(2);
    expect(s.unanswered).toEqual({ count: 1, rate: 0.25 });
    expect(s.perAgent).toEqual([{ name: "All documents", count: 2 }, { name: "HR", count: 2 }]);
    expect(s.modes).toEqual({ extractive: 2, "local-ai": 1 });
    expect(s.topDocuments).toEqual([{ id: "a", name: "A.pdf", count: 2 }, { id: "b", name: "B.pdf", count: 2 }]);
    expect(s.docsByStatus).toEqual({ processing: 0, ready: 2, failed: 1 });
    expect(s.docsByCollection).toEqual([{ name: "Alpha", count: 3 }, { name: "Empty", count: 0 }]);
  });

  it("ignores other workspaces", async () => {
    const a = makeWorkspace();
    ev(makeWorkspace(), new Date("2026-03-09T10:00:00Z"));
    const s = await stats(a.ctx, NOW);
    expect(s.activeUsers).toBe(0);
    expect(s.days.every((d) => d.count === 0)).toBe(true);
  });
});
