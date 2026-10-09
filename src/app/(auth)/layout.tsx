import { redirect } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { requireCtx } from "@/server/context";

/** Static specimen of a cited answer: explains the product without a marketing hero. */
function Specimen() {
  return (
    <figure className="relative max-w-md space-y-6" aria-label="Example of a cited answer">
      <figcaption className="label-meta">You asked</figcaption>
      <p className="-mt-4 text-base font-medium">How long do customers have to return a physical product?</p>
      <p className="answer-prose">
        Physical products can be refunded in full within 30 days of delivery
        <span className="cite-chip" aria-hidden>
          1
        </span>
        . The refund goes back to the original payment method within five business days
        <span className="cite-chip" aria-hidden>
          2
        </span>
        .
      </p>
      <div className="surface space-y-2 p-4">
        <p className="label-meta">Refund Policy.pdf, p. 2</p>
        <p className="font-heading text-base">
          Customers may request{" "}
          <mark className="mark-passage">a full refund within 30 days of delivery</mark> for unused products in original
          packaging.
        </p>
      </div>
    </figure>
  );
}

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  // Signed-in users have no business on /login or /signup.
  if (await requireCtx().then(() => true, () => false)) redirect("/chat");
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-2">
      <div className="flex flex-col">
        <div className="flex items-center justify-between p-4 md:px-8">
          <Logo />
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-start px-4 pt-8 pb-16 md:px-8 lg:items-center lg:pt-0">
          <div className="w-full max-w-100">{children}</div>
        </main>
      </div>
      <aside className="relative hidden items-center bg-muted p-12 lg:flex">
        <div className="bg-grid absolute inset-0" aria-hidden />
        <Specimen />
      </aside>
    </div>
  );
}
