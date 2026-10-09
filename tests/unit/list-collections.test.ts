import { describe, expect, it } from "vitest";
import { listCollections } from "@/server/services/access";
import { addMember, makeCollection, makeWorkspace } from "../helpers";

describe("listCollections", () => {
  it("admin sees all own-workspace collections sorted; member only open ones; no foreign", () => {
    const ws = makeWorkspace();
    const b = makeCollection(ws, "Beta", true);
    const a = makeCollection(ws, "Alpha", false);
    makeCollection(makeWorkspace(), "Foreign", true);
    expect(listCollections(ws.ctx)).toEqual([{ id: a.id, name: "Alpha" }, { id: b.id, name: "Beta" }]);
    expect(listCollections(addMember(ws, "member").ctx)).toEqual([{ id: b.id, name: "Beta" }]);
  });
});
