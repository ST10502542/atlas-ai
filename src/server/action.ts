import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireCtx, type Ctx } from "@/server/context";
import { AppError } from "@/server/errors";

export type ActionError = {
  code: AppError["code"] | "INTERNAL";
  message: string;
  fieldErrors?: Record<string, string[]>;
};
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

/** Callable as `action(input)` or as a useActionState action `action(prevState, formData)`. */
export type Action<I, T> = {
  (input: I): Promise<ActionResult<T>>;
  (prevState: unknown, formData: FormData): Promise<ActionResult<T>>;
};

export function defineAction<S extends z.ZodType, T>(
  schema: S,
  handler: (ctx: Ctx, input: z.output<S>) => Promise<T> | T,
): Action<z.input<S>, T>;
export function defineAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>) => Promise<T> | T,
  opts: { public: true },
): Action<z.input<S>, T>;
export function defineAction(
  schema: z.ZodType,
  handler: (...args: any[]) => unknown, // eslint-disable-line @typescript-eslint/no-explicit-any
  opts?: { public?: boolean },
) {
  return async (...args: unknown[]): Promise<ActionResult<unknown>> => {
    try {
      const last = args[args.length - 1];
      const raw = last instanceof FormData ? Object.fromEntries(last.entries()) : last;
      const ctx = opts?.public ? undefined : await requireCtx();
      const parsed = schema.safeParse(raw ?? {});
      if (!parsed.success) {
        const { fieldErrors } = z.flattenError(parsed.error);
        const first = Object.values<string[]>(fieldErrors).flat()[0]; // zod messages are our own schema text, safe to show
        return {
          ok: false,
          error: { code: "VALIDATION", message: first ?? "Invalid input", fieldErrors: fieldErrors as Record<string, string[]> },
        };
      }
      const data = await (opts?.public ? handler(parsed.data) : handler(ctx, parsed.data));
      return { ok: true, data };
    } catch (e) {
      unstable_rethrow(e); // redirect() / notFound() must propagate
      if (e instanceof AppError) {
        return { ok: false, error: { code: e.code, message: e.message, fieldErrors: e.fieldErrors } };
      }
      console.error("[action] unexpected error:", e instanceof Error ? e.name : typeof e);
      return { ok: false, error: { code: "INTERNAL", message: "Something went wrong. Please try again." } };
    }
  };
}
