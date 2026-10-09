import { agent, agentCollection, collection, type AGENT_KEYS } from "@/server/db/schema";
import type { Tenant } from "@/server/db/tenant";

type Preset = { key: (typeof AGENT_KEYS)[number]; name: string; description: string; instructions: string; collectionName: string };

// Instructions are style guidance only: they are appended after the fixed answer rules and cannot change them.
export const PRESETS: Preset[] = [
  { key: "hr", name: "HR Agent", description: "Policies, leave, benefits and workplace questions.", collectionName: "HR Policies", instructions: "Use a warm, professional tone. Be precise about eligibility and dates." },
  { key: "legal", name: "Legal Agent", description: "Contracts, terms and compliance questions.", collectionName: "Legal Contracts", instructions: "Use a formal, careful tone. Quote clause wording exactly and note any conditions." },
  { key: "support", name: "Support Agent", description: "Customer-facing answers: shipping, refunds, FAQs.", collectionName: "Customer Support", instructions: "Use a friendly, concise tone suitable for replying to a customer." },
  { key: "technical", name: "Technical Agent", description: "Engineering runbooks and technical procedures.", collectionName: "Engineering", instructions: "Use a direct, technical tone. Present steps in order." },
];

/** Idempotent: inserts only missing presets (never rebinds or overwrites an admin's edits). Binds to the collection whose nameKey matches, if any. */
export function seedAgentPresets(t: Tenant) {
  const have = new Set(t.select({ key: agent.key }, agent).all().map((r) => r.key));
  const cols = new Map(t.select({ id: collection.id, nameKey: collection.nameKey }, collection).all().map((c) => [c.nameKey, c.id]));
  for (const p of PRESETS.filter((p) => !have.has(p.key))) {
    const { collectionName, ...fields } = p;
    const row = t.insert(agent, fields);
    const cid = cols.get(collectionName.toLowerCase());
    if (cid) t.insertMany(agentCollection, [{ agentId: row.id, collectionId: cid }]);
  }
}
