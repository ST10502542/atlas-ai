import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { AutoRefresh } from "@/components/documents/auto-refresh";
import { DocumentsTable } from "@/components/documents/documents-table";
import { UploadDialog } from "@/components/documents/upload-dialog";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { listCollections } from "@/server/services/access";
import { list } from "@/server/services/documents";

export const metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const ctx = await requirePageCtx();
  const canManage = can(ctx.role, "document.manage");
  const rows = list(ctx).map((r) => ({ ...r, createdAt: r.createdAt.getTime() }));
  const collections = canManage ? listCollections(ctx) : [];
  return (
    <div className="space-y-6">
      <AutoRefresh active={rows.some((r) => r.status === "processing")} />
      <PageHeader
        title="Documents"
        description="Everything you can ask about, with its processing status."
        actions={canManage && rows.length ? <UploadDialog collections={collections} /> : undefined}
      />
      {rows.length ? (
        <DocumentsTable rows={rows} canManage={canManage} timezone={ctx.timezone} />
      ) : (
        <EmptyState
          compact
          title="No documents yet"
          description={canManage ? "Upload a PDF, DOCX, TXT or MD file to start asking questions." : "Documents you can access will appear here."}
          action={canManage ? <UploadDialog collections={collections} /> : undefined}
        />
      )}
    </div>
  );
}
