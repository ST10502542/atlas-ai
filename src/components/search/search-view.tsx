"use client";

import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const ALL = "all";

/** URL-driven search form (`/search?q=&collection=`); `children` is the server-rendered result list. */
export function SearchView({ collections, q, collectionId, children }: { collections: { id: string; name: string }[]; q: string; collectionId?: string; children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState(q);
  const [coll, setColl] = useState(collectionId ?? ALL);
  const input = useRef<HTMLInputElement>(null);
  const items = [{ value: ALL, label: "All collections" }, ...collections.map((c) => ({ value: c.id, label: c.name }))];

  // "/" focuses the search box (DESIGN.md keyboard rules), unless typing somewhere already.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || t.closest("input,textarea,select,[contenteditable],[role=combobox]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const term = text.trim();
    if (!term) {
      input.current?.focus();
      return;
    }
    const p = new URLSearchParams({ q: term });
    if (coll !== ALL) p.set("collection", coll);
    start(() => router.push(`/search?${p}`));
  }

  return (
    <div className="space-y-6">
      <form role="search" onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="search-q" className="label-meta text-xs leading-4">
            Search
          </Label>
          <Input ref={input} id="search-q" name="q" type="search" autoComplete="off" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search your documents" className="h-10" />
        </div>
        <div className="space-y-1.5 [&>input]:absolute">
          <Label htmlFor="search-collection" className="label-meta text-xs leading-4">
            Collection
          </Label>
          <Select value={coll} items={items} onValueChange={(v) => setColl(v ?? ALL)}>
            <SelectTrigger id="search-collection" className="w-full data-[size=default]:h-10 sm:w-56">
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
        <Button type="submit" size="lg" disabled={pending} className="h-10">
          <SearchIcon aria-hidden /> Search
        </Button>
      </form>
      <div aria-live="polite" aria-busy={pending}>
        {pending ? (
          <div className="space-y-3">
            <p className="label-meta text-muted-foreground">Searching your documents</p>
            {[0, 1, 2].map((i) => (
              <div key={i} className="surface space-y-2 p-4">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-[64%]" />
              </div>
            ))}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
