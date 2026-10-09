"use server";

import { defineAction } from "@/server/action";
import { ask as askService, askSchema } from "@/server/services/chat";

// defineAction calls requireCtx() before the handler: unauthenticated callers never reach the service.
export const ask = defineAction(askSchema, (ctx, input) => askService(ctx, input));
