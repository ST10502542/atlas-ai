import Link from "next/link";

export type SearchHit = { chunkId: number; documentId: string; documentName: string; collectionName: string | null; page: number | null; ord: number; segments: { text: string; mark: boolean }[]; href: string };

/** Segments render as text nodes and <mark>, never as HTML. */
export function SearchResults({ hits }: { hits: SearchHit[] }) {
  return (
    <section aria-label="Search results" className="space-y-3">
      <p className="label-meta text-muted-foreground">
        <span className="tabular-nums">{hits.length}</span> {hits.length === 1 ? "result" : "results"}
      </p>
      <ul className="space-y-3">
        {hits.map((h) => (
          <li key={h.chunkId} className="surface relative space-y-1.5 p-4 transition-colors hover:bg-muted/50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
            <Link href={h.href} className="font-heading text-lg font-medium leading-snug outline-none after:absolute after:inset-0 after:content-['']">
              {h.documentName}
            </Link>
            <p className="label-meta text-muted-foreground">
              {[h.collectionName, h.page ? `Page ${h.page}` : `Passage ${h.ord + 1}`].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm text-foreground/90 [overflow-wrap:anywhere]">
              {h.segments.map((s, i) =>
                s.mark ? (
                  <mark key={i} className="mark-term">
                    {s.text}
                  </mark>
                ) : (
                  <span key={i}>{s.text}</span>
                ),
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
