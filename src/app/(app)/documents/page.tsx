import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { CollectionFilter } from "@/components/documents/collection-filter";
import { AutoRefresh } from "@/components/documents/auto-refresh";
import { DocumentsTable } from "@/components/documents/documents-table";
import { UploadDialog } from "@/components/documents/upload-dialog";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { listCollections } from "@/server/services/access";
import { list } from "@/server/services/documents";

export const metadata = { title: "Documents" };

export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const ctx = await requirePageCtx();
  const canManage = can(ctx.role, "document.manage");
  const param = (await searchParams).collection;
  const filter = typeof param === "string" ? param : undefined;
  const rows = list(ctx, { collectionId: filter }).map((r) => ({ ...r, createdAt: r.createdAt.getTime() }));
  const visible = listCollections(ctx);
  const collections = canManage ? visible : [];
  const upload = <UploadDialog key={filter} collections={collections} defaultCollectionId={filter} />;
  const emptyUpload = <UploadDialog key={filter} collections={collections} defaultCollectionId={filter} inEmptyState />;
  const filterName = visible.find((c) => c.id === filter)?.name;
  return (
    <div className="space-y-6">
      <AutoRefresh active={rows.some((r) => r.status === "processing")} />
      <PageHeader
        title="Documents"
        description="Everything you can ask about, with its processing status."
        actions={canManage && rows.length ? upload : undefined}
      />
      {visible.length > 0 && <CollectionFilter collections={visible} value={filter} />}
      {rows.length ? (
        <DocumentsTable rows={rows} canManage={canManage} collections={collections} timezone={ctx.timezone} />
      ) : (
        <EmptyState
          compact
          title={filterName ? `No documents in ${filterName}` : "No documents yet"}
          description={
            filterName
              ? canManage ? "Upload a file into this collection to start asking questions." : "Nothing here yet."
              : canManage ? "Upload a PDF, DOCX, TXT or MD file to start asking questions." : "Documents you can access will appear here."
          }
          action={canManage ? emptyUpload : undefined}
        />
      )}
    </div>
  );
}
