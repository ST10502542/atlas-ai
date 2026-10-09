import { gte } from "drizzle-orm";
import type { Ctx } from "@/server/context";
import { askEvent, collection, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { addDays, dateIn, todayIn } from "@/server/domain/dates";
import { aiStatus } from "@/server/rag/ollama";
import { assertCan } from "@/server/rbac";

const DAY_MS = 86_400_000;
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/** Counts only: ask_event stores no question text. Not tracked (no event type in the schema): summary generations, searches. */
export async function stats(ctx: Ctx, now: Date = new Date()) {
  assertCan(ctx, "usage.view");
  const t = tenant(ctx);
  const tz = ctx.timezone;
  const today = todayIn(tz, now);
  const days = Array.from({ length: 30 }, (_, i) => ({ date: addDays(today, i - 29), count: 0 }));
  const byDate = new Map(days.map((d) => [d.date, d]));

  const events = t
    .select({ userId: askEvent.userId, agentName: askEvent.agentName, answered: askEvent.answered, mode: askEvent.mode, citedDocsJson: askEvent.citedDocsJson, createdAt: askEvent.createdAt }, askEvent, gte(askEvent.createdAt, new Date(now.getTime() - 31 * DAY_MS)))
    .all();

  const users = new Set<string>();
  const agents = new Map<string, number>();
  const cited = new Map<string, { id: string; name: string; count: number }>();
  const modes = { extractive: 0, "local-ai": 0 };
  let total = 0;
  let unanswered = 0;
  for (const e of events) {
    const day = byDate.get(dateIn(tz, e.createdAt.getTime()));
    if (!day) continue; // older than 30 local days (or in the future)
    day.count++;
    total++;
    users.add(e.userId);
    bump(agents, e.agentName ?? "All documents");
    if (!e.answered) {
      unanswered++;
      continue; // couldn't-find answers are labelled "extractive" even with Local AI up; counting them would skew the mode split
    }
    modes[e.mode]++;
    try {
      for (const d of JSON.parse(e.citedDocsJson) as { id: string; name: string }[]) {
        const c = cited.get(d.id) ?? { id: d.id, name: d.name, count: 0 };
        c.count++;
        cited.set(d.id, c);
      }
    } catch {
      /* corrupt snapshot: skip */
    }
  }

  const colNames = new Map(t.select({ id: collection.id, name: collection.name }, collection).all().map((c) => [c.id, c.name]));
  const docsByStatus = { processing: 0, ready: 0, failed: 0 };
  const perCol = new Map([...colNames.keys()].map((id) => [id, 0]));
  for (const d of t.select({ status: document.status, collectionId: document.collectionId }, document).all()) {
    docsByStatus[d.status]++;
    perCol.set(d.collectionId, (perCol.get(d.collectionId) ?? 0) + 1);
  }
  const byCountThenName = (a: { name: string; count: number }, b: { name: string; count: number }) => b.count - a.count || a.name.localeCompare(b.name);

  return {
    days,
    activeUsers: users.size,
    unanswered: { count: unanswered, rate: total ? unanswered / total : 0 },
    topDocuments: [...cited.values()].sort(byCountThenName).slice(0, 5),
    perAgent: [...agents].map(([name, count]) => ({ name, count })).sort(byCountThenName),
    docsByStatus,
    docsByCollection: [...perCol].map(([id, count]) => ({ name: colNames.get(id) ?? "Unknown", count })).sort(byCountThenName),
    modes, // answered questions only
    ai: await aiStatus(),
  };
}
