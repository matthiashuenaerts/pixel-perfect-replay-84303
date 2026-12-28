import { describe, expect, it } from "vitest";
import { assignableRoles, can, canEditMatrixRow, type MatrixRow } from "@/lib/permissions";

// Default matrix created by create_organization
const matrix: MatrixRow[] = (["admin", "designer", "sales", "production", "viewer"] as const).flatMap((role) =>
  ["organization.manage", "members.manage", "costs.view", "audit.view"].map((permission) => ({
    role,
    permission,
    allowed: role === "admin" || (permission === "costs.view" && (role === "designer" || role === "production")),
  })),
);

describe("permissions", () => {
  it("owner can do everything", () => expect(can("owner", "audit.view", [])).toBe(true));
  it("project editing follows the organization permission matrix", () => {
    const projectMatrix: MatrixRow[] = [
      { role: "designer", permission: "projects.manage", allowed: true },
      { role: "sales", permission: "projects.manage", allowed: true },
      { role: "viewer", permission: "projects.manage", allowed: false },
    ];
    expect(can("owner", "projects.manage", [])).toBe(true);
    expect(can("designer", "projects.manage", projectMatrix)).toBe(true);
    expect(can("sales", "projects.manage", projectMatrix)).toBe(true);
    expect(can("viewer", "projects.manage", projectMatrix)).toBe(false);
  });
  it("admin can manage members", () => expect(can("admin", "members.manage", matrix)).toBe(true));
  it("sales cannot see cost prices by default", () => expect(can("sales", "costs.view", matrix)).toBe(false));
  it("viewer cannot see cost prices by default", () => expect(can("viewer", "costs.view", matrix)).toBe(false));
  it("designer and production see cost prices", () => {
    expect(can("designer", "costs.view", matrix)).toBe(true);
    expect(can("production", "costs.view", matrix)).toBe(true);
  });
  it("no role means no access (other tenant)", () => expect(can(null, "costs.view", matrix)).toBe(false));
  it("nobody can change their own role", () => expect(assignableRoles("owner", "owner", true)).toEqual([]));
  it("admins cannot grant owner", () => expect(assignableRoles("admin", "sales", false)).not.toContain("owner"));
  it("admins cannot change an owner", () => expect(assignableRoles("admin", "owner", false)).toEqual([]));
  it("admins cannot edit admin permissions", () => expect(canEditMatrixRow("admin", "admin")).toBe(false));
  it("sales cannot edit permissions", () => expect(canEditMatrixRow("sales", "viewer")).toBe(false));
});
