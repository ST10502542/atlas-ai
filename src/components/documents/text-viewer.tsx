"use client";

import { useEffect, useRef } from "react";

const valid = (s: number | null, e: number | null, len: number) =>
  s !== null &&
  e !== null &&
  Number.isInteger(s) &&
  Number.isInteger(e) &&
  s >= 0 &&
  s < e &&
  e <= len;

/** Plain text only (React escapes it). The quoted sentence is marked; the rest of its chunk is tinted context. Bad offsets -> no mark / no tint. */
export function TextViewer({
  text,
  chunkStart,
  chunkEnd,
  quoteStart,
  quoteEnd,
  framed = false,
}: {
  text: string;
  chunkStart: number | null;
  chunkEnd: number | null;
  quoteStart: number | null;
  quoteEnd: number | null;
  framed?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const chunkOk = valid(chunkStart, chunkEnd, text.length);
  const cs = chunkOk ? chunkStart! : 0;
  const ce = chunkOk ? chunkEnd! : 0;
  const qs = quoteStart ?? 0;
  const qe = quoteEnd ?? 0;
  const quoteOk = chunkOk && valid(quoteStart, quoteEnd, text.length) && qs >= cs && qe <= ce;
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [chunkStart, chunkEnd, quoteStart, quoteEnd]);
  const tint = "bg-highlight/30";
  return (
    <pre
      className={`font-sans text-sm leading-relaxed wrap-break-word whitespace-pre-wrap ${framed ? "" : "surface rounded-md border p-4"}`}
    >
      {!chunkOk ? (
        text
      ) : quoteOk ? (
        <>
          <span className="text-muted-foreground">{text.slice(0, cs)}</span>
          <span>{text.slice(cs, qs)}</span>
          <mark ref={ref} className="mark-passage">
            {text.slice(qs, qe)}
          </mark>
          <span>{text.slice(qe, ce)}</span>
          <span className="text-muted-foreground">{text.slice(ce)}</span>
        </>
      ) : (
        <>
          {text.slice(0, cs)}
          <span ref={ref} className={tint}>
            {text.slice(cs, ce)}
          </span>
          {text.slice(ce)}
        </>
      )}
    </pre>
  );
}
