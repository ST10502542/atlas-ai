"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import { remove } from "@/server/services/documents";

export const deleteDocument = defineAction(z.object({ id: z.string().min(1) }), (ctx, { id }) => remove(ctx, id));
