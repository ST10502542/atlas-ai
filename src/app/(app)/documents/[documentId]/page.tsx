import { PageHeader } from "@/components/app/page-header";
import {
  loadPreview,
  locationLabel,
  SourceView,
} from "@/components/documents/source-view";
import { SummaryPanel } from "@/components/documents/summary-panel";
import { can } from "@/server/rbac";
import { requirePageCtx } from "@/server/context";
import { getSummary } from "@/server/services/summaries";

export const metadata = { title: "Document" };

export default async function DocumentPage({
  params,
  searchParams,
}: PageProps<"/documents/[documentId]">) {
  const ctx = await requirePageCtx();
  const [{ documentId }, sp] = await Promise.all([params, searchParams]);
  const p = loadPreview(ctx, documentId, sp);
  const cached = p.status === "ready" ? getSummary(ctx, documentId) : null;
  return (
    <div className="flex max-w-180 flex-col gap-6">
      <PageHeader
        title={p.name}
        description={
          <span className="label-meta">
            {[p.collectionName, locationLabel(p)].filter(Boolean).join(" · ")}
          </span>
        }
      />
      {p.status === "ready" && (
        <SummaryPanel documentId={p.id} canRegenerate={can(ctx.role, "document.manage")} initialSummary={cached} />
      )}
      <SourceView p={p} />
    </div>
  );
}
