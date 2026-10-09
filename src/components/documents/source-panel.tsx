"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { XIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { citationHref, type Citation } from "@/lib/citations";

type PanelCtx = {
  current: Citation | null;
  open: (c: Citation, opener: HTMLElement) => void;
};
const SourceCtx = createContext<PanelCtx | null>(null);

const subscribe = (q: string) => (cb: () => void) => {
  const m = window.matchMedia(q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
function useMedia(q: string) {
  return useSyncExternalStore(
    subscribe(q),
    () => window.matchMedia(q).matches,
    () => false,
  );
}

/** Props for a citation link: a plain click opens the panel, modified clicks keep default behaviour. Outside a provider it is a normal link. */
export function useSourceLink(c: Citation) {
  const ctx = useContext(SourceCtx);
  if (!ctx) return {};
  return {
    "aria-current":
      ctx.current?.chunkId === c.chunkId ? ("true" as const) : undefined,
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      e.preventDefault();
      ctx.open(c, e.currentTarget);
    },
  };
}

const where = (c: Citation) =>
  c.page ? `p. ${c.page}` : `passage ${c.ord + 1}`;

function Body({
  c,
  title,
  onClose,
}: {
  c: Citation;
  title: ReactNode;
  onClose?: () => void;
}) {
  return (
    <>
      <header className="relative space-y-1 border-b p-4 pr-14">
        {title}
        {onClose && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close source"
            data-autofocus
            className="absolute top-3 right-3"
          >
            <XIcon />
          </Button>
        )}
        <p className="label-meta">
          {c.collectionName ? `${c.collectionName} · ${where(c)}` : where(c)}
        </p>
        <Link
          href={citationHref(c)}
          className="text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Open full document
        </Link>
      </header>
      <iframe
        key={c.chunkId}
        title={`Source: ${c.documentName}`}
        src={`/preview/${c.documentId}?chunk=${c.chunkId}${c.page ? `&page=${c.page}` : ""}${c.quoteStart !== undefined ? `&quote=${c.quoteStart}-${c.quoteEnd}` : ""}`}
        className="min-h-0 w-full flex-1 bg-card"
      />
    </>
  );
}

export function SourcePanelProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Citation | null>(null);
  // Close when the open conversation changes (id->id, id->/chat). Keep it on the first-answer /chat -> /chat/<id> move.
  const convId = /^\/chat\/([^/]+)/.exec(usePathname())?.[1] ?? null;
  const [prevConv, setPrevConv] = useState(convId);
  if (convId !== prevConv) {
    setPrevConv(convId);
    if (prevConv !== null) setCurrent(null);
  }
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  const wide = useMedia("(min-width: 1280px)");
  const narrow = useMedia("(max-width: 767px)");

  const close = () => {
    setCurrent(null);
    opener.current?.focus();
  };
  // Escape inside the framed preview cannot bubble out of the iframe; it posts a message instead.
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data?.type === "atlas:close-source") {
        setCurrent(null);
        opener.current?.focus();
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  useEffect(() => {
    if (current && wide)
      panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [current, wide]);

  return (
    <SourceCtx.Provider
      value={{
        current,
        open: (c, el) => {
          opener.current = el;
          setCurrent(c);
        },
      }}
    >
      <div className="flex items-start gap-8">
        <div className="min-w-0 flex-1">{children}</div>
        {current && wide && (
          <aside
            ref={panel}
            aria-label="Source"
            onKeyDown={(e) => e.key === "Escape" && close()}
            className="sticky top-20 flex h-[calc(100svh-6rem)] w-110 shrink-0 flex-col overflow-hidden rounded-md bg-card shadow-panel"
          >
            <Body
              c={current}
              title={
                <h2 className="font-heading text-base font-medium">
                  {current.documentName}
                </h2>
              }
              onClose={close}
            />
          </aside>
        )}
      </div>
      {!wide && (
        <Sheet open={!!current} onOpenChange={(o) => !o && close()}>
          <SheetContent
            side={narrow ? "bottom" : "right"}
            className="gap-0 p-0 shadow-panel data-[side=bottom]:h-[85svh] data-[side=right]:w-110 data-[side=right]:sm:max-w-110"
          >
            {current && (
              <Body
                c={current}
                title={<SheetTitle>{current.documentName}</SheetTitle>}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
    </SourceCtx.Provider>
  );
}
