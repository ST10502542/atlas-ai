import { EmptyState } from "@/components/app/empty-state";
import { Forbidden } from "@/components/app/forbidden";
import { PageHeader } from "@/components/app/page-header";
import { AgentList } from "@/components/agents/agent-list";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { listCollections } from "@/server/services/access";
import { listForAdmin } from "@/server/services/agents";

export const metadata = { title: "Agents" };

export default async function AgentsPage() {
  const ctx = await requirePageCtx();
  if (!can(ctx.role, "agent.manage")) return <Forbidden />;
  const agents = listForAdmin(ctx);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Agents"
        description="Agents answer only from the collections you bind to them, and only from what each person may already see. Instructions change tone and wording, never what is searched."
      />
      {agents.length ? (
        <AgentList agents={agents} collections={listCollections(ctx)} />
      ) : (
        <EmptyState compact title="No agents yet" description="Agents are added when a workspace is created." />
      )}
    </div>
  );
}
