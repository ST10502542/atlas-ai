"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import * as svc from "@/server/services/collections";

const id = z.string().min(1);
const grantInput = z.object({ id, userId: z.string().min(1) });

export const createCollection = defineAction(svc.collectionSchema, (ctx, input) => svc.create(ctx, input));
export const renameCollection = defineAction(svc.renameSchema, (ctx, { id, ...rest }) => svc.rename(ctx, id, rest));
export const deleteCollection = defineAction(z.object({ id }), (ctx, { id }) => svc.remove(ctx, id));
export const setMembersCanView = defineAction(z.object({ id, value: z.boolean() }), (ctx, { id, value }) => svc.setMembersCanView(ctx, id, value));
export const grantCollection = defineAction(grantInput, (ctx, { id, userId }) => svc.grant(ctx, id, userId));
export const revokeCollection = defineAction(grantInput, (ctx, { id, userId }) => svc.revoke(ctx, id, userId));
