import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { sceneSchema, type Scene } from "./planner/model";
import { resolveScene } from "./planner/finishes";
export type Project = Tables<"projects">;
export const projectsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["projects", orgId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*, clients(name,email,phone)")
        .eq("organization_id", orgId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
export const clientsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["clients", orgId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .eq("organization_id", orgId)
        .is("deleted_at", null)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
export const projectQuery = (id: string) =>
  queryOptions({
    queryKey: ["project", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*, clients(name,email,phone)")
        .eq("id", id)
        .is("deleted_at", null)
        .single();
      if (error) throw error;
      return data;
    },
  });
export const versionsQuery = (id: string) =>
  queryOptions({
    queryKey: ["project-versions", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_versions")
        .select("id,version,created_at")
        .eq("project_id", id)
        .order("version", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
export async function saveScene(id: string, version: number, scene: Scene) {
  const valid = sceneSchema.parse(resolveScene(scene));
  const { data, error } = await supabase.rpc("save_project_scene", {
    _project: id,
    _expected_version: version,
    _scene: valid as unknown as Json,
  });
  if (error) throw error;
  return data;
}
export async function uploadProjectFile(orgId: string, projectId: string, file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const path = `${orgId}/${projectId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("projects")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw error;
  return path;
}
