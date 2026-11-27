import { queryOptions, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { can, type MatrixRow, type Permission, type Role } from "./permissions";

const KEY = "kf.org";
const listeners = new Set<(id: string | null) => void>();

export function setActiveOrgId(id: string | null) {
  if (id) window.localStorage.setItem(KEY, id);
  else window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l(id));
}

export type OrgWithRole = Tables<"organizations"> & { role: Role };

export const myOrgsQuery = queryOptions({
  queryKey: ["my-orgs"],
  queryFn: async (): Promise<OrgWithRole[]> => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    if (!uid) return [];
    const [orgs, roles] = await Promise.all([
      supabase.from("organizations").select("*").is("deleted_at", null).order("name"),
      supabase.from("user_roles").select("organization_id, role").eq("user_id", uid),
    ]);
    if (orgs.error) throw orgs.error;
    if (roles.error) throw roles.error;
    return (orgs.data ?? []).flatMap((o) => {
      const r = roles.data?.find((x) => x.organization_id === o.id);
      return r ? [{ ...o, role: r.role as Role }] : [];
    });
  },
});

export const matrixQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["matrix", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("permission_matrix").select("id, role, permission, allowed").eq("organization_id", orgId);
      if (error) throw error;
      return data as (MatrixRow & { id: string })[];
    },
  });

export function useActiveOrg() {
  const orgsQ = useQuery(myOrgsQuery);
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    setStored(window.localStorage.getItem(KEY));
    const l = (id: string | null) => setStored(id);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  const orgs = orgsQ.data ?? [];
  const org = orgs.find((o) => o.id === stored) ?? orgs[0] ?? null;
  const matrixQ = useQuery({ ...matrixQuery(org?.id ?? "none"), enabled: !!org });
  const matrix = matrixQ.data ?? [];
  return {
    orgs,
    org,
    isLoading: orgsQ.isLoading,
    error: orgsQ.error,
    can: (p: Permission) => can(org?.role, p, matrix),
  };
}
