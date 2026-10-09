import type { ReactNode } from "react";
import { AgentMark } from "@/components/chat/agent-mark";
import { Forbidden } from "@/components/app/forbidden";
import { PageHeader } from "@/components/app/page-header";
import { BarList } from "@/components/usage/bar-list";
import { QuestionsPerDay } from "@/components/usage/usage-charts";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { stats } from "@/server/services/usage";

export const metadata = { title: "Usage" };

// Server text wraps commands in backticks; render them as <code>.
const withCode = (t: string) => t.split("`").map((p, i) => (i % 2 ? <code key={i} className="font-mono text-foreground">{p}</code> : p));

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="surface space-y-4 p-4">
      <h2 className="label-meta text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

export default async function UsagePage() {
  const ctx = await requirePageCtx();
  if (!can(ctx.role, "usage.view")) return <Forbidden />;
  const s = await stats(ctx);
  const total = s.days.reduce((n, d) => n + d.count, 0);
  const answered = s.modes.extractive + s.modes["local-ai"];
  const docTotal = s.docsByStatus.processing + s.docsByStatus.ready + s.docsByStatus.failed;
  const kpis = [
    { label: "Questions, 30 days", value: String(total) },
    { label: "Active users", value: String(s.activeUsers) },
    { label: "Unanswered", value: total ? `${Math.round(s.unanswered.rate * 100)}%` : "—", note: total ? `${s.unanswered.count} of ${total}` : "No questions yet" },
    { label: "Documents ready", value: String(s.docsByStatus.ready) },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Usage" description="Counts only. Question text is never stored." />
      <dl className="surface grid grid-cols-2 gap-px overflow-hidden bg-border lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-card p-4">
            <dt className="label-meta text-muted-foreground">{k.label}</dt>
            <dd className="mt-1">
              <span className="numeric">{k.value}</span>
              {k.note && <span className="block font-mono text-xs text-muted-foreground">{k.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {total === 0 && <p className="text-sm text-muted-foreground">Nothing asked yet. Charts fill in once your team starts asking questions in Chat.</p>}
      <Panel title="Questions per day">
        <QuestionsPerDay days={s.days} timezone={ctx.timezone} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Questions per agent">
          <BarList name="Questions per agent" empty="No questions yet." rows={s.perAgent.map((a) => ({ key: a.name, label: a.name, count: a.count, mark: <AgentMark agent={a.name === "All documents" ? null : { name: a.name }} /> }))} />
        </Panel>
        <Panel title="Answered by">
          {total > 0 && <p className="text-sm text-muted-foreground">Answered questions only: {answered} of {total}.</p>}
          <BarList
            name="Answered questions by mode"
            empty="No answers yet."
            rows={answered === 0 ? [] : [
              { key: "local-ai", label: "Local AI", count: s.modes["local-ai"] },
              { key: "extractive", label: "Extractive", count: s.modes.extractive },
            ]}
          />
        </Panel>
        <Panel title="Most cited documents">
          <BarList name="Most cited documents" empty="No citations yet." rows={s.topDocuments.map((d) => ({ key: d.id, label: d.name, count: d.count, href: `/documents/${d.id}` }))} />
        </Panel>
        <Panel title="Documents by status">
          <BarList
            name="Documents by status"
            empty="No documents yet."
            rows={docTotal === 0 ? [] : [
              { key: "ready", label: "Ready", count: s.docsByStatus.ready },
              { key: "processing", label: "Processing", count: s.docsByStatus.processing },
              { key: "failed", label: "Failed", count: s.docsByStatus.failed, color: "var(--destructive)" },
            ]}
          />
        </Panel>
        <Panel title="Documents by collection">
          <BarList name="Documents by collection" empty="No collections yet." rows={s.docsByCollection.map((c) => ({ key: c.name, label: c.name, count: c.count }))} />
        </Panel>
        <Panel title="AI status">
          <p className="text-sm">
            <span className="label-meta rounded-sm bg-muted px-1.5 py-0.5">{s.ai.mode === "local-ai" ? "Local AI" : "Extractive"}</span>{" "}
            <span className="text-muted-foreground">{s.ai.off
                ? "Local AI is turned off (extractive mode)."
                : !s.ai.reachable
                  ? "Local AI is not reachable."
                  : `Local AI is reachable. Chat model: ${s.ai.chat ? "ready" : "missing"}. Embedding model: ${s.ai.embed ? "ready" : "missing"}.`}</span>
          </p>
          {s.ai.hint && (
            <p className="text-sm text-muted-foreground">
              {withCode(s.ai.hint)}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
