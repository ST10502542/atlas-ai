import { Forbidden } from "@/components/app/forbidden";
import { PageHeader } from "@/components/app/page-header";
import { InviteDialog } from "@/components/members/invite-dialog";
import { MembersTable } from "@/components/members/members-table";
import { PendingInvites } from "@/components/members/pending-invites";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { DEMO_SLUG } from "@/server/seed/constants";
import * as invites from "@/server/services/invites";
import * as members from "@/server/services/members";

export const metadata = { title: "Members" };

export default async function MembersPage() {
  const ctx = await requirePageCtx();
  if (!can(ctx.role, "member.manage")) return <Forbidden />;
  const demo = ctx.workspaceSlug === DEMO_SLUG;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Members"
        description={demo ? "Disabled in the demo workspace. Create your own workspace to invite people." : "Invite colleagues and choose what each person can do."}
        actions={<InviteDialog disabled={demo} />}
      />
      <MembersTable rows={members.list(ctx)} selfId={ctx.userId} demo={demo} timezone={ctx.timezone} />
      <PendingInvites rows={invites.list(ctx)} demo={demo} timezone={ctx.timezone} />
    </div>
  );
}
