import { cn } from "@/lib/utils";

/** Wordmark: a spruce tag with a serif "A", then the name. Collapses to the tag in the icon rail. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 font-heading text-lg font-semibold", className)}>
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-sm bg-primary text-base text-primary-foreground"
      >
        A
      </span>
      <span className="group-data-[collapsible=icon]:hidden">Atlas AI</span>
    </span>
  );
}
