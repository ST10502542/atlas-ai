import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSourceLink } from "@/components/documents/source-panel";
import { citationHref, type ViewCitation } from "@/lib/citations";
import { AgentBadge } from "./agent-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CitationChip, sourceLocation } from "./citation-chip";

export type AnswerMessage = {
  content: string;
  mode: string | null;
  answered: boolean | null;
  citations: ViewCitation[];
};

const MODE_HINT: Record<string, string> = {
  extractive: "Extractive: the answer is quoted directly from your documents, with no AI model.",
  "local-ai": "Local AI: a model running on this machine wrote the answer from your documents.",
};

const MODE_LABEL: Record<string, string> = {
  extractive: "Extractive",
  "local-ai": "Local AI",
};

function SourceRow({ c, ns }: { c: Extract<ViewCitation, { available: true }>; ns: number[] }) {
  const { onClick } = useSourceLink(c);
  return (
    <Link
      href={citationHref(c)}
      onClick={onClick}
      className="-mx-2 flex items-baseline gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="cite-chip">{ns.join(", ")}</span>
      <span className="font-medium">{c.documentName}</span>
      <span className="font-mono text-muted-foreground">
        {sourceLocation(c)}
      </span>
    </Link>
  );
}

// One row per passage: citations sharing a chunk list all their chip numbers (row opens the first quote).
function sourceRows(citations: ViewCitation[]) {
  const rows: { c: ViewCitation; ns: number[] }[] = [];
  const byChunk = new Map<string, { c: ViewCitation; ns: number[] }>();
  for (const c of citations) {
    const key = c.available ? `${c.documentId}:${c.chunkId}` : null;
    const row = key && byChunk.get(key);
    if (row) row.ns.push(c.n);
    else {
      const r = { c, ns: [c.n] };
      rows.push(r);
      if (key) byChunk.set(key, r);
    }
  }
  return rows;
}

export function AnswerCard({ message, agentName, agentKey }: { message: AnswerMessage; agentName?: string | null; agentKey?: string }) {
  const { content, mode, answered, citations } = message;
  const byN = new Map(citations.map((c) => [c.n, c]));
  return (
    <article className="space-y-4">
      <div className="answer-prose">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          disallowedElements={["img"]}
          components={{
            table: ({ children }) => (
              <div className="overflow-x-auto">
                <table>{children}</table>
              </div>
            ),
            // Only #cite-n links render as chips; every other link is plain text.
            a: ({ href, children }) => {
              const m = /^#cite-(\d{1,2})$/.exec(href ?? "");
              return m ? (
                <CitationChip
                  n={Number(m[1])}
                  citation={byN.get(Number(m[1]))}
                />
              ) : (
                <>{children}</>
              );
            },
          }}
        >
          {answered === false
            ? content
            : content.replace(/\[(\d{1,2})\]/g, "[$1](#cite-$1)")}
        </ReactMarkdown>
      </div>
      {answered === false && (
        <p className="text-sm text-muted-foreground">
          {agentName
            ? `${agentName} only searches its own collections. Start a new chat with All documents or another agent.`
            : "Try rephrasing, or ask about a different document or collection."}
        </p>
      )}
      {citations.length > 0 && (
        <section aria-label="Sources" className="space-y-2 border-t pt-3">
          <h3 className="label-meta">Sources</h3>
          <ol className="space-y-1">
            {sourceRows(citations).map(({ c, ns }) => (
              <li key={c.n}>
                {c.available ? (
                  <SourceRow c={c} ns={ns} />
                ) : (
                  <span className="-mx-2 flex items-baseline gap-2 px-2 py-1 text-sm text-muted-foreground">
                    <span className="cite-chip line-through opacity-60">
                      {c.n}
                    </span>
                    This source is no longer available
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {(mode || agentName) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {agentName && (
            <span className="inline-flex items-center gap-1.5 text-xs">
              <span className="sr-only">Answered by </span>
              <AgentBadge name={agentName} agentKey={agentKey} />
            </span>
          )}
          {mode && (
            <Tooltip>
              <TooltipTrigger render={<p tabIndex={0} className="label-meta" />}>
                <span className="sr-only">Answer mode: </span>
                {MODE_LABEL[mode] ?? mode}
                {MODE_HINT[mode] && <span className="sr-only">. {MODE_HINT[mode]}</span>}
              </TooltipTrigger>
              {MODE_HINT[mode] && <TooltipContent>{MODE_HINT[mode]}</TooltipContent>}
            </Tooltip>
          )}
        </div>
      )}
    </article>
  );
}
