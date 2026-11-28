export const ROLES = ["owner", "admin", "designer", "sales", "production", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const PERMISSIONS = [
  { key: "organization.manage", label: "Manage organization settings" },
  { key: "members.manage", label: "Invite and manage team members" },
  { key: "costs.view", label: "See cost prices and margins" },
  { key: "audit.view", label: "View the audit log" },
  { key: "library.manage", label: "Edit library, materials and prices" },
  { key: "projects.manage", label: "Create and edit projects and room plans" },
] as const;
export type Permission = (typeof PERMISSIONS)[number]["key"];
export type MatrixRow = { role: Role; permission: string; allowed: boolean };

/** Mirrors public.has_permission: owners always pass, others follow the matrix. */
export function can(role: Role | null | undefined, perm: Permission, matrix: MatrixRow[]): boolean {
  if (!role) return false;
  if (role === "owner") return true;
  return matrix.some((m) => m.role === role && m.permission === perm && m.allowed);
}

/** Mirrors set_member_role: which roles may the actor assign to the target? */
export function assignableRoles(actor: Role, target: Role, isSelf: boolean): Role[] {
  if (isSelf) return [];
  if (actor === "owner") return [...ROLES];
  if (target === "owner") return [];
  return ROLES.filter((r) => r !== "owner");
}

/** Mirrors the permission_matrix update policy: admins cannot edit admin rows; owner rows don't exist. */
export function canEditMatrixRow(actor: Role, rowRole: Role): boolean {
  if (actor === "owner") return rowRole !== "owner";
  if (actor === "admin") return rowRole !== "admin" && rowRole !== "owner";
  return false;
}
