import type { ReactNode } from "react";
import Link from "next/link";

export type BarRow = { key: string; label: string; count: number; color?: string; href?: string; mark?: ReactNode };

/** Labelled horizontal bars. The visible label and number are the text alternative; bars are decoration. */
export function BarList({ rows, empty, name }: { rows: BarRow[]; empty: string; name: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul aria-label={name} className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <div className="flex min-w-0 items-center gap-2">
              {r.mark}
              {r.href ? (
                <Link href={r.href} className="min-w-0 truncate font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  {r.label}
                </Link>
              ) : (
                <span className="min-w-0 truncate font-medium">{r.label}</span>
              )}
            </div>
            <span className="tabular font-mono text-muted-foreground">{r.count}</span>
          </div>
          <div aria-hidden className="h-1.5 rounded-sm bg-muted">
            <div className="h-full rounded-r-sm" style={{ width: `${(r.count / max) * 100}%`, background: r.color ?? "var(--chart-1)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
