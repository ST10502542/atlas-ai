"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useRunAction } from "@/hooks/use-run-action";
import type { ViewCitation } from "@/lib/citations";
import { ask } from "@/server/actions/chat";
import { AnswerCard } from "./answer-card";
import { Composer } from "./composer";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: string | null;
  answered: boolean | null;
  citations: ViewCitation[];
};

const SUGGESTIONS = [
  "What is our refund policy?",
  "How many vacation days do employees get?",
  "How do we roll back a deployment?",
];

const YouAsked = ({ text }: { text: string }) => (
  <div className="space-y-1">
    <p className="label-meta">You asked</p>
    <p className="text-base font-medium">{text}</p>
  </div>
);

export function ChatView({
  conversationId,
  initial,
}: {
  conversationId: string | null;
  initial: ChatMessage[];
}) {
  const [messages, setMessages] = useState(initial);
  const [convId, setConvId] = useState(conversationId);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState("");
  const { pending, run } = useRunAction();
  const endRef = useRef<HTMLDivElement>(null);

  // After the first answer we router.replace to /chat/<id>. A click on any <Link href="/chat"> (nav item or
  // New chat) before that lands supersedes it: the router stays on /chat and reuses this instance, with the
  // old thread. So "answered, still on /chat, navigation no longer in flight" means the user went back: reset.
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startNav] = useTransition();
  const [epoch, setEpoch] = useState(0); // bumped on reset so a late answer to a pre-reset question is ignored
  const epochRef = useRef(epoch);
  useEffect(() => {
    epochRef.current = epoch;
  }, [epoch]);
  if (convId && conversationId === null && pathname === "/chat" && !navigating) {
    setEpoch(epoch + 1);
    setMessages([]);
    setConvId(null);
    setDraft("");
    setAsking("");
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending]);

  function send(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    setAsking(q);
    const myEpoch = epoch;
    // On failure useRunAction toasts the message (validation, rate limit, not found) and the draft stays in the composer.
    run(() => ask({ conversationId: convId ?? undefined, question: q }), {
      onOk: (d) => {
        if (myEpoch !== epochRef.current) return;
        setMessages((m) => [
          ...m,
          {
            id: `u-${d.message.id}`,
            role: "user",
            content: q,
            mode: null,
            answered: null,
            citations: [],
          },
          {
            id: d.message.id,
            role: "assistant",
            content: d.message.content,
            mode: d.message.mode,
            answered: d.message.answered,
            citations: d.message.citations,
          },
        ]);
        if (!convId) startNav(() => router.replace(`/chat/${d.conversationId}`));
        setConvId(d.conversationId);
        setDraft("");
        setAsking("");
      },
    });
  }

  return (
    <>
      <div className="flex min-h-[calc(100svh-9rem)] max-w-180 flex-col gap-8">
        <div className="flex-1 space-y-8" aria-live="polite">
          {messages.length === 0 && !pending && (
            <>
              <div className="space-y-3">
                <h1 className="text-3xl leading-tight font-medium">
                  Ask anything about your company&apos;s documents.
                </h1>
                <p className="text-base text-muted-foreground">
                  Answers cite the page they came from.
                </p>
              </div>
              <section aria-labelledby="try-heading" className="space-y-2">
                <h2 id="try-heading" className="label-meta">
                  Try asking
                </h2>
                <ul className="divide-y border-y">
                  {SUGGESTIONS.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => send(s)}
                        className="-mx-2 w-full rounded-md px-2 py-3 text-left text-base text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
          {messages.map((m) =>
            m.role === "user" ? (
              <YouAsked key={m.id} text={m.content} />
            ) : (
              <AnswerCard key={m.id} message={m} />
            ),
          )}
          {pending && asking && (
            <>
              <YouAsked text={asking} />
              <div aria-busy="true" className="space-y-3">
                <p className="label-meta">Searching your documents</p>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-[92%]" />
                <Skeleton className="h-4 w-[64%]" />
              </div>
            </>
          )}
          <div ref={endRef} />
        </div>
        <div className="sticky bottom-0 bg-background pb-4">
          <Composer
            value={draft}
            onChange={setDraft}
            onSubmit={() => send(draft)}
            pending={pending}
          />
        </div>
      </div>
    </>
  );
}
