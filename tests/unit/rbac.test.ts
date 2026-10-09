import { describe, expect, it } from "vitest";
import { ROLES, assertCan, assertNotDemo, can, canChangeRole, canInviteRole, canRemove, type Permission } from "@/server/rbac";
import { DEMO_SLUG } from "@/server/seed/constants";

describe("rbac matrix", () => {
  const perms: Permission[] = ["document.manage", "collection.manage", "agent.manage", "invite.manage", "member.manage", "usage.view"];

  it("can(): owner and admin only", () => {
    for (const p of perms) expect([can("owner", p), can("admin", p), can("member", p)]).toEqual([true, true, false]);
  });

  it("assertCan throws FORBIDDEN for members", () => {
    expect(() => assertCan({ role: "member" }, "usage.view")).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(() => assertCan({ role: "admin" }, "usage.view")).not.toThrow();
  });

  it("canInviteRole: owner/admin invite admin or member only", () => {
    for (const actor of ["owner", "admin"] as const) {
      expect(canInviteRole(actor, "admin")).toBe(true);
      expect(canInviteRole(actor, "member")).toBe(true);
      expect(canInviteRole(actor, "owner")).toBe(false);
    }
    expect(canInviteRole("member", "member")).toBe(false);
  });

  it("canChangeRole: owner is never changeable, nobody changes themselves", () => {
    expect(canChangeRole("owner", "member", "admin", false)).toBe(true);
    expect(canChangeRole("admin", "admin", "member", false)).toBe(true);
    expect(canChangeRole("admin", "owner", "member", false)).toBe(false);
    expect(canChangeRole("owner", "owner", "admin", false)).toBe(false);
    expect(canChangeRole("owner", "member", "owner", false)).toBe(false);
    expect(canChangeRole("owner", "admin", "member", true)).toBe(false);
    expect(canChangeRole("member", "member", "admin", false)).toBe(false);
  });

  it("canRemove: nobody removes the owner or themselves", () => {
    for (const actor of ROLES) expect(canRemove(actor, "owner", false)).toBe(false);
    expect(canRemove("owner", "admin", false)).toBe(true);
    expect(canRemove("admin", "member", false)).toBe(true);
    expect(canRemove("admin", "member", true)).toBe(false);
    expect(canRemove("member", "member", false)).toBe(false);
  });

  it("assertNotDemo blocks only the demo workspace", () => {
    expect(() => assertNotDemo({ workspaceSlug: DEMO_SLUG })).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(() => assertNotDemo({ workspaceSlug: "other" })).not.toThrow();
    expect(() => assertNotDemo({})).not.toThrow();
  });
});
