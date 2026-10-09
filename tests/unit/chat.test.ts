import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { askEvent, collection, conversation, document, message } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ask, askSchema, deleteConversation, getConversation, listConversations, renameConversation } from "@/server/services/chat";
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

describe("conversation history", () => {
  it("lists only own conversations, newest first; rename and delete are owner-only", async () => {
    const ws = makeWorkspace();
    const admin = addMember(ws, "admin");
    const a = await ask(ws.ctx, { question: "first walrus question" });
    const b = await ask(ws.ctx, { question: "second walrus question" });
    await ask(admin.ctx, { question: "admin question" });
    expect(listConversations(ws.ctx).map((c) => c.id)).toEqual([b.conversationId, a.conversationId]);
    expect(listConversations(ws.ctx)[0]).toMatchObject({ title: "second walrus question", agentName: null });

    expect(() => renameConversation(admin.ctx, { id: a.conversationId, title: "x" })).toThrowError(/Not found/);
    expect(() => deleteConversation(admin.ctx, { id: a.conversationId })).toThrowError(/Not found/);
    expect(() => renameConversation(ws.ctx, { id: a.conversationId, title: "  " })).toThrow();

    expect(renameConversation(ws.ctx, { id: a.conversationId, title: " Renamed " })).toEqual({ id: a.conversationId, title: "Renamed" });
    expect(listConversations(ws.ctx).map((c) => c.id)).toEqual([b.conversationId, a.conversationId]); // rename keeps order

    deleteConversation(ws.ctx, { id: a.conversationId });
    expect(listConversations(ws.ctx).map((c) => c.id)).toEqual([b.conversationId]);
    expect(db.select().from(message).where(eq(message.conversationId, a.conversationId)).all()).toHaveLength(0);
    expect(() => getConversation(ws.ctx, a.conversationId)).toThrowError(/Not found/);
  });

  it("follow-up merges the previous question's terms only for short questions", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws).id;
    await uploadAndIngest(ws.ctx, col, "w.txt", TEXT);
    await uploadAndIngest(ws.ctx, col, "o.txt", "Otters sleep holding hands in the river every night.");
    const first = await ask(ws.ctx, { question: Q });
    const short = await ask(ws.ctx, { conversationId: first.conversationId, question: "and at dusk?" });
    expect(short.message.citations[0].documentName).toBe("w.txt");
    const long = await ask(ws.ctx, { conversationId: first.conversationId, question: "where do otters sleep every night river hands" });
    expect(long.message.citations.map((c) => c.documentName)).toEqual(["o.txt"]);
  });

  it("citations carry collectionName", async () => {
    const ws = makeWorkspace();
    await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    const r = await ask(ws.ctx, { question: Q });
    const col = tenant(ws.ctx).list(collection)[0];
    expect(r.message.citations[0].collectionName).toBe(col.name);
    expect(getConversation(ws.ctx, r.conversationId).messages[1].citations[0]).toMatchObject({ collectionName: col.name });
  });

  it("revoked collection access hides the citation's collection and document names on reopen", async () => {
    const ws = makeWorkspace();
    const mem = addMember(ws, "member");
    const col = makeCollection(ws, "Secret Payroll", true);
    await uploadAndIngest(ws.ctx, col.id, "w.txt", TEXT);
    const r = await ask(mem.ctx, { question: Q });
    expect(r.message.citations[0].collectionName).toBe("Secret Payroll");
    tenant(ws.ctx).update(collection, col.id, { membersCanView: false });
    const reopened = getConversation(mem.ctx, r.conversationId);
    expect(reopened.messages[1].citations[0]).toEqual({ n: 1, available: false });
    expect(JSON.stringify(reopened)).not.toContain("Secret Payroll");
  });
});
