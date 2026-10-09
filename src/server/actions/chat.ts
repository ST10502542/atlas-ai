"use server";

import { defineAction } from "@/server/action";
import { ask as askService, askSchema, deleteConversation as deleteConversationService, deleteSchema, renameConversation as renameConversationService, renameSchema } from "@/server/services/chat";

// defineAction calls requireCtx() before the handler: unauthenticated callers never reach the service.
export const ask = defineAction(askSchema, (ctx, input) => askService(ctx, input));
export const renameConversation = defineAction(renameSchema, (ctx, input) => renameConversationService(ctx, input));
export const deleteConversation = defineAction(deleteSchema, (ctx, input) => deleteConversationService(ctx, input));
