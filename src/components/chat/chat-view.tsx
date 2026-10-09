"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRunAction } from "@/hooks/use-run-action";
import type { ViewCitation } from "@/lib/citations";
import { ask } from "@/server/actions/chat";
import { AgentBadge } from "./agent-mark";
import { AgentPicker, type AgentOption } from "./agent-picker";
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

const SUGGESTIONS_BY_AGENT: Record<string, string[]> = {
  hr: ["How many vacation days do employees get?"],
  legal: ["What is the notice period to terminate the agreement?"],
  support: ["How long does standard shipping take?", "What is our refund policy?"],
  technical: ["How do we roll back a deployment?"],
};
const SUGGESTIONS = [
  "What is our refund policy?",
  "How many vacation days do employees get?",
  "How do we roll back a deployment?",
];

// Mounted only while a question is pending, so it resets per question.
function SlowHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return slow ? (
    <p aria-live="polite" className="text-sm text-muted-foreground">
      Still working. The first answer after the AI model starts can take up to half a minute.
    </p>
  ) : null;
}

const YouAsked = ({ text }: { text: string }) => (
  <div className="space-y-1">
    <p className="label-meta">You asked</p>
    <p className="text-base font-medium">{text}</p>
  </div>
);

export function ChatView({
  conversationId,
  initial,
  agents,
  agentName = null,
  agentKey,
  agentAvailable = true,
  suggest = true,
}: {
  conversationId: string | null;
  initial: ChatMessage[];
  agents: AgentOption[];
  /** Name stored on an existing conversation (null = All documents). */
  agentName?: string | null;
  agentKey?: string;
  /** False when the conversation's agent is disabled, hidden or deleted (known on load). */
  agentAvailable?: boolean;
  /** Starter questions are written for the demo documents, so only the demo workspace shows them. */
  suggest?: boolean;
}) {
  const [messages, setMessages] = useState(initial);
  const [convId, setConvId] = useState(conversationId);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState("");
  const [agentId, setAgentId] = useState<string | null>(null); // chosen before the first question only
  const [lockedName, setLockedName] = useState(agentName); // the conversation's agent once it exists
  const [gone, setGone] = useState(!agentAvailable); // agent unavailable on load, or ask said NOT_FOUND for it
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
    setAgentId(null);
    setLockedName(null);
    setGone(false);
  }

  const picked = agents.find((a) => a.id === agentId);
  const suggestions = !suggest ? [] : picked ? (SUGGESTIONS_BY_AGENT[picked.key] ?? []) : SUGGESTIONS;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending]);

  function send(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    setAsking(q);
    const myEpoch = epoch;
    // On failure useRunAction toasts the message (validation, rate limit, not found) and the draft stays in the composer.
    run(() => ask({ conversationId: convId ?? undefined, agentId: convId ? undefined : agentId, question: q }), {
      onError: (e) => {
        // An existing conversation's agent was disabled, unbound or hidden: explain it instead of a bare toast.
        if (e.code !== "NOT_FOUND" || !convId || !lockedName) return;
        setGone(true);
        return true;
      },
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
        if (!convId) setLockedName(picked?.name ?? null);
        if (!convId) startNav(() => router.replace(`/chat/${d.conversationId}`));
        setConvId(d.conversationId);
        setDraft("");
        setAsking("");
      },
    });
  }

  // The old thread stays as it is; the question moves to a fresh All-documents chat.
  function continueWithout() {
    const q = draft.trim();
    if (!q || pending) return;
    run(() => ask({ question: q }), { onOk: (d) => router.push(`/chat/${d.conversationId}`) });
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
                  {picked
                    ? `${picked.name}: ${picked.description} Answers cite the page they came from.`
                    : "Searches every document you can access. Answers cite the page they came from."}
                </p>
              </div>
              {suggestions.length > 0 && (
              <section aria-labelledby="try-heading" className="space-y-2">
                <h2 id="try-heading" className="label-meta">
                  Try asking
                </h2>
                <ul className="divide-y border-y">
                  {suggestions.map((s) => (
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
              )}
            </>
          )}
          {messages.map((m) =>
            m.role === "user" ? (
              <YouAsked key={m.id} text={m.content} />
            ) : (
              <AnswerCard key={m.id} message={m} agentName={convId ? lockedName : null} agentKey={agentKey ?? picked?.key} />
            ),
          )}
          {pending && asking && (
            <>
              <YouAsked text={asking} />
              <div aria-busy="true" className="space-y-3">
                <p className="label-meta">Searching your documents</p>
                <SlowHint key={asking} />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-[92%]" />
                <Skeleton className="h-4 w-[64%]" />
              </div>
            </>
          )}
          <div ref={endRef} />
        </div>
        <div className="sticky bottom-0 space-y-3 bg-background pb-4">
          {gone && (
            <div role="alert" className="surface space-y-3 p-4">
              <p className="text-sm">
                <span className="font-medium">{lockedName} is no longer available to you.</span>{" "}
                <span className="text-muted-foreground">
                  An admin may have turned it off or changed its collections. This chat can&apos;t continue with it.
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" onClick={continueWithout} disabled={pending || !draft.trim()}>
                  Ask in a new chat without the agent
                </Button>
                <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/chat" />}>
                  Start a new chat
                </Button>
              </div>
              {!draft.trim() && <p className="text-xs text-muted-foreground">Type your question below first.</p>}
            </div>
          )}
          <Composer
            leading={
              convId ? (
                <AgentBadge name={lockedName} agentKey={agentKey ?? picked?.key} />
              ) : agents.length ? (
                <AgentPicker agents={agents} value={agentId} onChange={setAgentId} disabled={pending} />
              ) : undefined
            }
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
