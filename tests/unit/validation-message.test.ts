import { expect, it } from "vitest";
import { ask } from "@/server/services/chat";
import { makeWorkspace } from "../helpers";

it("ask validation error carries the field message, not 'Invalid input'", async () => {
  const { ctx } = makeWorkspace();
  await expect(ask(ctx, { question: "x".repeat(2001) })).rejects.toMatchObject({ code: "VALIDATION", message: "Questions can be at most 2000 characters" });
});
