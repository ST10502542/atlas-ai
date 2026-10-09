"use client";

import { SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const MAX_QUESTION = 2000;

export function Composer({
  value,
  onChange,
  onSubmit,
  pending,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  pending: boolean;
}) {
  const over = value.length > MAX_QUESTION;
  const blank = !value.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending && !over && !blank) onSubmit();
      }}
      className="rounded-xl border bg-card p-2 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
    >
      <label htmlFor="question" className="sr-only">
        Ask a question about your documents
      </label>
      <Textarea
        id="question"
        value={value}
        readOnly={pending}
        aria-invalid={over}
        placeholder="Ask a question about your documents"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="max-h-60 overflow-y-auto border-0 bg-transparent focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="flex items-center justify-between gap-2 pt-1">
        <span
          className={`font-mono text-xs ${over ? "text-destructive" : "text-muted-foreground"}`}
        >
          {value.length} / {MAX_QUESTION}
          {over && " - too long"}
        </span>
        <Button type="submit" size="sm" disabled={pending || over || blank}>
          <SendIcon data-icon="inline-start" />
          Ask
        </Button>
      </div>
    </form>
  );
}
