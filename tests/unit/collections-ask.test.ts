import { describe, expect, it } from "vitest";
import { ask } from "@/server/services/chat";
import * as c from "@/server/services/collections";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TEXT = "Narwhal tusk inspections happen every March without exception.";
const Q = "When do narwhal tusk inspections happen?";

describe("AC-S6-4/S6-5: ask follows grants", () => {
  it("member is answered only while granted; revoke (personal and all-members) takes effect on the next ask", async () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const { id } = makeCollection(ws, "Locked");
    await uploadAndIngest(ws.ctx, id, "n.txt", TEXT);

    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(false); // no grant
    expect((await ask(ws.ctx, { question: Q })).message.answered).toBe(true); // owner sees all

    c.grant(ws.ctx, id, m.ctx.userId);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(true);
    c.revoke(ws.ctx, id, m.ctx.userId);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(false);

    c.setMembersCanView(ws.ctx, id, true);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(true);
    c.setMembersCanView(ws.ctx, id, false);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(false);
  });
});
