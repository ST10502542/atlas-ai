export const metadata = { title: "Chat" };

const SUGGESTIONS = [
  "What is our refund policy?",
  "How many vacation days do employees get?",
  "How do we roll back a deployment?",
];

export default function ChatPage() {
  return (
    <div className="max-w-180 space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl leading-tight font-medium">Ask anything about your company&apos;s documents.</h1>
        <p className="text-base text-muted-foreground">
          Answers will cite the page they came from. Chat is arriving in the next release.
        </p>
      </div>
      <section aria-labelledby="try-heading" className="space-y-2">
        <h2 id="try-heading" className="label-meta">
          Questions you will be able to ask
        </h2>
        <ul className="divide-y border-y">
          {SUGGESTIONS.map((s) => (
            <li key={s} className="py-3 text-base text-muted-foreground">
              {s}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
