"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-09" -> "Oct 9" (string math only, so the workspace-tz bucket is never shifted by the browser tz). */
const label = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

const config = { count: { label: "Questions", color: "var(--chart-1)" } } satisfies ChartConfig;

/** Questions per day. The SVG is hidden from AT; the caption and the table carry the same data. */
export function QuestionsPerDay({ days, timezone }: { days: { date: string; count: number }[]; timezone: string }) {
  const total = days.reduce((s, d) => s + d.count, 0);
  const peak = days.reduce((a, d) => (d.count > a.count ? d : a), days[0]);
  const data = days.map((d) => ({ ...d, day: label(d.date) }));
  return (
    <figure className="space-y-3">
      <figcaption className="text-sm text-muted-foreground">
        {total === 0
          ? "No questions in the last 30 days."
          : `${total} questions in 30 days. Busiest day: ${label(peak.date)} with ${peak.count}. Days are in ${timezone}.`}
      </figcaption>
      {total > 0 && (
        <>
      <ChartContainer config={config} className="aspect-auto h-56 w-full" aria-hidden>
        <BarChart accessibilityLayer={false} data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={24} className="font-mono" />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} className="font-mono" />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ChartContainer>
      <div className="sr-only">
<table>
        <caption>Questions per day, last 30 days ({timezone})</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Questions</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <th scope="row">{d.date}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
</div>
        </>
      )}
    </figure>
  );
}
