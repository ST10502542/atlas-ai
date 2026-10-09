import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Citation, ViewCitation } from "@/lib/citations";
import type { Ctx } from "@/server/context";
import { agent, askEvent, collection, conversation, document, message } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { AppError, notFound, validation } from "@/server/errors";
import { bestQuote, extractiveAnswer, localAnswer, NOT_FOUND_TEXT, toCitation } from "@/server/rag/answer";
import { RELEVANCE } from "@/server/rag/relevance";
import { queryWeights, retrieve } from "@/server/rag/retrieve";
import { terms } from "@/server/rag/text";
import { rateLimit } from "@/server/rate-limit";
import { permittedCollectionIds } from "./access";
import { listVisible, resolveAgent } from "./agents";

export const askSchema = z.object({
  conversationId: z.uuid().optional(),
  agentId: z.uuid().nullish(),
  question: z.string().trim().min(1, "Ask a question").max(2000, "Questions can be at most 2000 characters"),
});
export type AskInput = z.input<typeof askSchema>;

export async function ask(ctx: Ctx, raw: AskInput) {
  const started = Date.now();
  const parsed = askSchema.safeParse(raw);
  if (!parsed.success) throw validation(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { question } = parsed.data;
  try {
    rateLimit(`ask:${ctx.userId}`, 30, 60_000);
  } catch {
    throw new AppError("RATE_LIMITED", "Too many requests, try again shortly.");
  }

  const t = tenant(ctx);
  // Existing conversation: owner only (admins included). Its agent wins over the input.
  const conv = parsed.data.conversationId
    ? t.select({ id: conversation.id, agentId: conversation.agentId, agentName: conversation.agentName }, conversation, eq(conversation.id, parsed.data.conversationId), eq(conversation.userId, ctx.userId)).get()
    : undefined;
  if (parsed.data.conversationId && !conv) throw notFound();
  if (conv?.agentName && !conv.agentId) throw notFound(); // its agent was deleted: never fall back to All documents

  const agentId = conv ? conv.agentId : parsed.data.agentId;
  let agentName: string | null = null;
  let instructions: string | null = null;
  let ids = permittedCollectionIds(ctx);
  if (agentId) {
    const a = resolveAgent(ctx, agentId); // NOT_FOUND unless enabled and visible to this user
    agentName = a.name;
    instructions = a.instructions;
    ids = a.collectionIds; // already bound and permitted
  }

  // Follow-up: a very short question borrows the previous user question.
  let qTerms = terms(question);
  let queryText = question;
  if (conv && qTerms.length <= RELEVANCE.FOLLOWUP_MAX_TERMS) {
    const prev = t
      .select({ content: message.content }, message, eq(message.conversationId, conv.id), eq(message.role, "user"))
      .orderBy(desc(message.createdAt), desc(sql`${message}.rowid`))
      .limit(1)
      .get();
    if (prev) {
      queryText = `${prev.content} ${question}`;
      qTerms = terms(queryText);
    }
  }
  const w = queryWeights(ctx.workspaceId, ids, qTerms);
  const passages = await retrieve(ctx.workspaceId, ids, qTerms, queryText, w);
  // Local AI runs before the (sync) transaction; null = fall back to extractive inside it.
  const history = conv
    ? t.select({ role: message.role, content: message.content }, message, eq(message.conversationId, conv.id)).orderBy(desc(message.createdAt), desc(sql`${message}.rowid`)).limit(4).all().reverse()
    : [];
  const local = await localAnswer(question, passages, history, instructions);

  return t.transaction((tx) => {
    // Cited documents must still be ready at commit time; build the answer only from what survives.
    const live = new Set(
      passages.length
        ? tx.select({ id: document.id }, document, inArray(document.id, [...new Set(passages.map((p) => p.documentId))]), eq(document.status, "ready")).all().map((d) => d.id)
        : [],
    );
    const livePassages = passages.filter((p) => live.has(p.documentId));
    let mode: "extractive" | "local-ai" = "extractive";
    let answer: { content: string; answered: boolean; citations: Citation[] } | null = null;
    if (local?.notFound) {
      mode = "local-ai";
      answer = { content: NOT_FOUND_TEXT, answered: false, citations: [] };
    } else if (local && passages.every((p) => live.has(p.documentId))) { // the model read every passage, cited or not
      mode = "local-ai";
      answer = { content: local.content, answered: true, citations: local.cited.map((n, i) => toCitation(i + 1, passages[n - 1], bestQuote(passages[n - 1], qTerms, w))) };
    }
    answer ??= extractiveAnswer(livePassages, qTerms, w);
    const now = Date.now();
    const conversationId =
      conv?.id ??
      tx.insert(conversation, { userId: ctx.userId, agentId: agentId ?? null, agentName, title: question.slice(0, 80) }).id;
    tx.insert(message, { conversationId, role: "user", content: question, createdAt: new Date(now) });
    const reply = tx.insert(message, {
      conversationId,
      role: "assistant",
      content: answer.content,
      mode,
      answered: answer.answered,
      citationsJson: JSON.stringify(answer.citations),
      createdAt: new Date(now + 1),
    });
    tx.update(conversation, conversationId, { updatedAt: new Date(now + 1) });
    const docs = [...new Map(answer.citations.map((c) => [c.documentId, { id: c.documentId, name: c.documentName }])).values()];
    tx.insert(askEvent, { userId: ctx.userId, agentName, answered: answer.answered, mode, latencyMs: Date.now() - started, citedDocsJson: JSON.stringify(docs) });
    return {
      conversationId,
      message: { id: reply.id, content: reply.content, mode, answered: answer.answered, citations: answer.citations.map((c) => ({ ...c, available: true as const })) },
    };
  });
}

/** Owner-only read. Citations to documents that are gone, not ready or no longer permitted become `available: false` with no name. */
export function getConversation(ctx: Ctx, id: string) {
  const t = tenant(ctx);
  const conv = t.select({ id: conversation.id, title: conversation.title, agentId: conversation.agentId, agentName: conversation.agentName }, conversation, eq(conversation.id, id), eq(conversation.userId, ctx.userId)).get();
  if (!conv) throw notFound();
  // agentKey: preset key (stable colour). agentAvailable: no agent, or it is enabled and visible to the viewer (5.6).
  const agentKey = conv.agentId ? (t.select({ key: agent.key }, agent, eq(agent.id, conv.agentId)).get()?.key ?? null) : null;
  const agentAvailable = conv.agentName ? !!conv.agentId && listVisible(ctx).some((a) => a.id === conv.agentId) : true;
  const rows = t
    .select({ id: message.id, role: message.role, content: message.content, mode: message.mode, answered: message.answered, citationsJson: message.citationsJson }, message, eq(message.conversationId, id))
    .orderBy(asc(message.createdAt), asc(sql`${message}.rowid`))
    .all();
  const parsed = rows.map((r) => ({ r, cites: r.citationsJson ? (JSON.parse(r.citationsJson) as Citation[]) : [] }));
  const docIds = [...new Set(parsed.flatMap((p) => p.cites.map((c) => c.documentId)))];
  const permitted = permittedCollectionIds(ctx);
  // Live collection name per visible document: a moved document must not show the old snapshot.
  const colNames = new Map(t.select({ id: collection.id, name: collection.name }, collection).all().map((c) => [c.id, c.name]));
  const visible = new Map(
    docIds.length && permitted.length
      ? t.select({ id: document.id, collectionId: document.collectionId }, document, inArray(document.id, docIds), eq(document.status, "ready"), inArray(document.collectionId, permitted)).all().map((d) => [d.id, colNames.get(d.collectionId)] as const)
      : [],
  );
  return {
    id: conv.id,
    title: conv.title,
    agentName: conv.agentName,
    agentKey,
    agentAvailable,
    messages: parsed.map(({ r, cites }) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      mode: r.mode,
      answered: r.answered,
      citations: cites.map((c): ViewCitation => (visible.has(c.documentId) ? { ...c, collectionName: visible.get(c.documentId) ?? c.collectionName, available: true } : { n: c.n, available: false })),
    })),
  };
}

export const renameSchema = z.object({ id: z.uuid(), title: z.string().trim().min(1, "Enter a title").max(80, "Titles can be at most 80 characters") });
export const deleteSchema = z.object({ id: z.uuid() });
const LIST_CAP = 100; // shortcut: newest 100 only, add a cursor when users have more

/** Owner-only list, newest activity first. */
export function listConversations(ctx: Ctx) {
  return tenant(ctx)
    .select({ id: conversation.id, title: conversation.title, agentName: conversation.agentName, updatedAt: conversation.updatedAt }, conversation, eq(conversation.userId, ctx.userId))
    .orderBy(desc(conversation.updatedAt), desc(sql`${conversation}.rowid`))
    .limit(LIST_CAP)
    .all();
}

export function renameConversation(ctx: Ctx, raw: z.input<typeof renameSchema>) {
  const { id, title } = renameSchema.parse(raw);
  const row = tenant(ctx).update(conversation, id, { title }, eq(conversation.userId, ctx.userId));
  return { id: row.id, title: row.title };
}

export function deleteConversation(ctx: Ctx, raw: z.input<typeof deleteSchema>) {
  const { id } = deleteSchema.parse(raw);
  tenant(ctx).remove(conversation, id, eq(conversation.userId, ctx.userId)); // messages cascade
  return { id };
}
