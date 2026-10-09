"use server";

import { defineAction } from "@/server/action";
import { agentSchema, update } from "@/server/services/agents";

// Reads (call after requirePageCtx): agents.listVisible(ctx) for the picker, agents.listForAdmin(ctx) for the editor.
export const updateAgent = defineAction(agentSchema, (ctx, input) => update(ctx, input));
