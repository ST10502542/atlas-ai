"use client";

import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "all";

/** URL-driven filter: `/documents?collection=<id>`. */
export function CollectionFilter({ collections, value }: { collections: { id: string; name: string }[]; value?: string }) {
  const router = useRouter();
  const items = [{ value: ALL, label: "All collections" }, ...collections.map((c) => ({ value: c.id, label: c.name }))];
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor="collection-filter" className="label-meta text-xs leading-4">
        Collection
      </Label>
      <Select value={value && collections.some((c) => c.id === value) ? value : ALL} items={items} onValueChange={(v) => router.push(v && v !== ALL ? `/documents?collection=${encodeURIComponent(v)}` : "/documents")}>
        <SelectTrigger id="collection-filter" className="w-full sm:w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
