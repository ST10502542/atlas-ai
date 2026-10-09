import { EmptyState } from "@/components/app/empty-state";
import { Forbidden } from "@/components/app/forbidden";
import { PageHeader } from "@/components/app/page-header";
import { CollectionDialog } from "@/components/collections/collection-dialog";
import { CollectionsTable } from "@/components/collections/collections-table";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { grantableMembers, list } from "@/server/services/collections";

export const metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const ctx = await requirePageCtx();
  if (!can(ctx.role, "collection.manage")) return <Forbidden />;
  const rows = list(ctx);
  const members = grantableMembers(ctx);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections"
        description="Group documents and choose who can see each group. Owners and admins always see everything."
        actions={rows.length ? <CollectionDialog /> : undefined}
      />
      {rows.length ? (
        <CollectionsTable rows={rows} members={members} />
      ) : (
        <EmptyState compact title="No collections yet" description="Create a collection, then upload documents into it." action={<CollectionDialog />} />
      )}
    </div>
  );
}
