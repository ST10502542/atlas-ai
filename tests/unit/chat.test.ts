import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { askEvent, conversation, document, message } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ask, askSchema, getConversation } from "@/server/services/chat";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TEXT = "Walrus feeding happens at dawn and dusk every single day.";
const Q = "When does walrus feeding happen?";

describe("ask", () => {
  it("rejects empty and over-long questions", async () => {
    const ws = makeWorkspace();
    await expect(ask(ws.ctx, { question: "   " })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(ask(ws.ctx, { question: "x".repeat(2001) })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(askSchema.safeParse({ question: "x".repeat(2000) }).success).toBe(true);
  });

  it("rate limits the 31st ask in a minute", async () => {
    const ws = makeWorkspace();
    for (let i = 0; i < 30; i++) await ask(ws.ctx, { question: "anything at all" });
    await expect(ask(ws.ctx, { question: "anything at all" })).rejects.toMatchObject({ code: "RATE_LIMITED", message: "Too many requests, try again shortly." });
  });

  it("persists conversation, messages, mode and citations; ask_event has no question text", async () => {
    const ws = makeWorkspace();
    const docId = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    const r = await ask(ws.ctx, { question: Q });
    expect(r.message).toMatchObject({ mode: "extractive", answered: true });
    expect(r.message.citations[0].documentId).toBe(docId);

    expect(tenant(ws.ctx).get(conversation, r.conversationId).title).toBe(Q);
    const full = getConversation(ws.ctx, r.conversationId);
    expect(full.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(full.messages[1].citations[0]).toMatchObject({ available: true, documentName: "w.txt" });

    const ev = db.select().from(askEvent).where(eq(askEvent.workspaceId, ws.ctx.workspaceId)).all();
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ answered: true, mode: "extractive", userId: ws.ctx.userId });
    expect(JSON.stringify(ev[0]).toLowerCase()).not.toContain("walrus");
    expect(JSON.parse(ev[0].citedDocsJson)).toEqual([{ id: docId, name: "w.txt" }]);
  });

  it("follow-up reuses the conversation and the previous question", async () => {
    const ws = makeWorkspace();
    await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    const first = await ask(ws.ctx, { question: Q });
    const next = await ask(ws.ctx, { conversationId: first.conversationId, question: "and at dusk?" });
    expect(next.conversationId).toBe(first.conversationId);
    expect(next.message.answered).toBe(true);
    expect(db.select().from(message).where(eq(message.conversationId, first.conversationId)).all()).toHaveLength(4);
  });

  it("other users (including admins) get NOT_FOUND on ask and get", async () => {
    const ws = makeWorkspace();
    const other = addMember(ws, "admin");
    const r = await ask(ws.ctx, { question: Q });
    await expect(ask(other.ctx, { conversationId: r.conversationId, question: Q })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(() => getConversation(other.ctx, r.conversationId)).toThrowError(/Not found/);
  });

  it("a deleted document becomes available:false with no name", async () => {
    const ws = makeWorkspace();
    const docId = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    const r = await ask(ws.ctx, { question: Q });
    tenant(ws.ctx).remove(document, docId);
    expect(getConversation(ws.ctx, r.conversationId).messages[1].citations[0]).toEqual({ n: 1, available: false });
  });
});
