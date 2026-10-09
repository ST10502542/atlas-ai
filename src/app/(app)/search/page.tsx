import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { SearchResults } from "@/components/search/search-results";
import { SearchView } from "@/components/search/search-view";
import { requirePageCtx } from "@/server/context";
import { AppError } from "@/server/errors";
import { listCollections } from "@/server/services/access";
import { search } from "@/server/services/search";

export const metadata = { title: "Search" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const ctx = await requirePageCtx();
  const sp = await searchParams;
  const q = one(sp.q)?.trim() ?? "";
  const collections = listCollections(ctx);
  // An unknown or foreign collection id behaves like no filter in the UI.
  const collectionId = collections.find((c) => c.id === one(sp.collection))?.id;

  let hits: Awaited<ReturnType<typeof search>> = [];
  let error: string | null = null;
  if (q) {
    try {
      hits = await search(ctx, { q, collectionId });
    } catch (e) {
      // Only user-facing codes are shown; anything else goes to error.tsx.
      if (!(e instanceof AppError) || (e.code !== "VALIDATION" && e.code !== "RATE_LIMITED")) throw e;
      error = e.code === "RATE_LIMITED" ? "Too many searches. Wait a moment and try again." : e.message;
    }
  }
  const body = error ? (
    <p role="alert" className="surface max-w-prose border-destructive/40 p-4 text-sm text-destructive">
      {error}
    </p>
  ) : !q ? (
    <EmptyState compact title="Enter a search term" description="Find passages by meaning or by exact phrase across the documents you can access." />
  ) : hits.length ? (
    <SearchResults hits={hits} />
  ) : (
    <EmptyState compact title={`No results for "${q}"`} description={`Try different words or a shorter phrase${collectionId ? ", or search all collections" : ""}.`} />
  );

  return (
    <div className="max-w-180 space-y-6">
      <PageHeader title="Search" description="Passages across your documents, ranked by relevance." />
      <SearchView key={`${q}|${collectionId ?? ""}`} collections={collections} q={q} collectionId={collectionId}>
        {body}
      </SearchView>
    </div>
  );
}
