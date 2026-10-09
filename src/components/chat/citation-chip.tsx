import Link from "next/link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { citationHref, type ViewCitation } from "@/lib/citations";

export const sourceLocation = (c: Extract<ViewCitation, { available: true }>) => (c.page ? `p. ${c.page}` : `passage ${c.ord + 1}`);

export function CitationChip({ n, citation }: { n: number; citation?: ViewCitation }) {
  if (!citation) return <span>[{n}]</span>;
  if (!citation.available) {
    const msg = "This source is no longer available";
    return (
      <Tooltip>
        <TooltipTrigger render={<span tabIndex={0} className="cite-chip text-muted-foreground line-through opacity-60" />}>
          <span aria-hidden="true">{n}</span>
          <span className="sr-only">
            Source {n}: {msg}
          </span>
        </TooltipTrigger>
        <TooltipContent>{msg}</TooltipContent>
      </Tooltip>
    );
  }
  const label = `${citation.documentName}, ${sourceLocation(citation)}`;
  return (
    <Tooltip>
      <TooltipTrigger render={<Link href={citationHref(citation)} aria-label={`Source ${n}: ${label}`} className="cite-chip" />}>{n}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
