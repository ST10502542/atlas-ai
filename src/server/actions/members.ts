"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import * as svc from "@/server/services/members";

const userId = z.string().min(1);

export const changeRole = defineAction(z.object({ userId, role: z.enum(["admin", "member"]) }), (ctx, input) => svc.changeRole(ctx, input));
export const removeMember = defineAction(z.object({ userId }), (ctx, input) => svc.removeMember(ctx, input));
