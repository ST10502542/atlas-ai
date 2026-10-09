import { PageHeader } from "@/components/app/page-header";
import {
  loadPreview,
  locationLabel,
  SourceView,
} from "@/components/documents/source-view";
import { requirePageCtx } from "@/server/context";

export const metadata = { title: "Document" };

export default async function DocumentPage({
  params,
  searchParams,
}: PageProps<"/documents/[documentId]">) {
  const ctx = await requirePageCtx();
  const [{ documentId }, sp] = await Promise.all([params, searchParams]);
  const p = loadPreview(ctx, documentId, sp);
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
      <SourceView p={p} />
    </div>
  );
}
