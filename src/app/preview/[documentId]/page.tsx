import { loadPreview, SourceView } from "@/components/documents/source-view";
import { EscapeRelay } from "@/components/documents/escape-relay";
import { requirePageCtx } from "@/server/context";

export const metadata = { title: "Source" };

// Bare view (no app shell) that the chat source panel frames.
export default async function PreviewPage({
  params,
  searchParams,
}: PageProps<"/preview/[documentId]">) {
  const ctx = await requirePageCtx();
  const [{ documentId }, sp] = await Promise.all([params, searchParams]);
  return (
    <main className="flex h-svh flex-col overflow-auto bg-background p-3">
      <EscapeRelay />
      <SourceView p={loadPreview(ctx, documentId, sp)} framed />
    </main>
  );
}
