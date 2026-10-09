"use server";

import { defineAction } from "@/server/action";
import { summarizeDocument as summarizeService, summarizeSchema } from "@/server/services/summaries";

// defineAction calls requireCtx() before the handler.
export const summarizeDocument = defineAction(summarizeSchema, (ctx, input) => summarizeService(ctx, input));
