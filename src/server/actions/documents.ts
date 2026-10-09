"use server";

import { after } from "next/server";
import { z } from "zod";
import { defineAction } from "@/server/action";
import { enqueueIngest } from "@/server/rag/ingest";
import { move, reprocess, remove } from "@/server/services/documents";

export const deleteDocument = defineAction(z.object({ id: z.string().min(1) }), (ctx, { id }) => remove(ctx, id));

export const reprocessDocument = defineAction(z.object({ id: z.string().min(1).max(64) }), (ctx, { id }) => {
  const { started, ...res } = reprocess(ctx, id);
  if (started) after(() => enqueueIngest(ctx.workspaceId, id));
  return res;
});

export const moveDocument = defineAction(z.object({ id: z.string().min(1).max(64), collectionId: z.string().min(1).max(64) }), (ctx, { id, collectionId }) => move(ctx, id, collectionId));
