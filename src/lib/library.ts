import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { PriceBook } from "./engine/cost";
import { articleMap, setPrice, type SetPart } from "./planner/hardware";

export type Item = Tables<"library_items">;
export type Material = Tables<"materials"> & { price: Tables<"material_prices"> | null };
export type ComponentRow = Tables<"library_item_components">;

const scoped = <T,>(rows: (T & { organization_id: string | null })[] | null, orgId: string) =>
  (rows ?? []).filter((r) => r.organization_id === null || r.organization_id === orgId);

export const categoriesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "categories", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("library_categories").select("*").order("sort");
      if (error) throw error;
      return scoped(data, orgId);
    },
  });
export const collectionsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "collections", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("library_collections").select("*").order("name");
      if (error) throw error;
      return scoped(data, orgId);
    },
  });
export const itemsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "items", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("library_items").select("*").is("deleted_at", null).order("name").limit(1000);
      if (error) throw error;
      return scoped(data, orgId);
    },
  });
async function fetchAllRows<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const pageSize = 1000;
  let from = 0;
  const out: T[] = [];
  for (;;) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return out;
}

export const materialsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "materials", orgId],
    queryFn: async (): Promise<Material[]> => {
      const [mats, prices] = await Promise.all([
        fetchAllRows<Tables<"materials">>((from, to) => supabase.from("materials").select("*").is("deleted_at", null).order("name").range(from, to)),
        fetchAllRows<Tables<"material_prices">>((from, to) => supabase.from("material_prices").select("*").range(from, to)),
      ]);
      return scoped(mats, orgId).map((x) => ({ ...x, price: prices.find((y) => y.material_id === x.id) ?? null }));
    },
  });
export const hardwareQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "hardware", orgId],
    queryFn: async () => {
      const { data } = await supabase.from("hardware").select("*").is("deleted_at", null).order("name");
      return scoped(data, orgId);
    },
  });
export const hardwarePartsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "hardware", "parts", orgId],
    queryFn: async () => {
      const { data } = await supabase.from("hardware_parts").select("*").order("sort"); // empty when the role can't see costs
      return scoped(data, orgId);
    },
  });
export const laborQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "labor", orgId],
    queryFn: async () => {
      const { data } = await supabase.from("labor_operations").select("*").is("deleted_at", null).order("name");
      return scoped(data, orgId);
    },
  });
export const suppliersQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "suppliers", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("*").is("deleted_at", null).order("name");
      if (error) throw error;
      return scoped(data, orgId);
    },
  });
export const marginsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["lib", "margins", orgId],
    queryFn: async () => {
      const { data } = await supabase.from("margin_rules").select("*").eq("organization_id", orgId);
      return data ?? [];
    },
  });
export const componentsQuery = (itemIds: string[] | "all", orgId: string) =>
  queryOptions({
    queryKey: ["lib", "components", orgId, itemIds === "all" ? "all" : itemIds.join(",")],
    queryFn: async () => {
      let q = supabase.from("library_item_components").select("*").order("sort");
      if (itemIds !== "all") q = q.in("item_id", itemIds);
      const { data } = await q.limit(5000);
      return scoped(data, orgId);
    },
  });

/** Hardware prices include the sub-articles of combined articles (a hinge with its mounting plate and cover cap). */
export function buildPriceBook(materials: Material[], hardware: Tables<"hardware">[], labor: Tables<"labor_operations">[], parts: SetPart[] = []): PriceBook {
  const articles = articleMap(hardware);
  return {
    materials: Object.fromEntries(
      materials.filter((m) => m.price).map((m) => [m.id, { id: m.id, name: m.name, price: m.price!.price, unit: m.price!.unit, waste_pct: m.price!.waste_pct, thickness_mm: m.thickness_mm }]),
    ),
    hardware: Object.fromEntries(hardware.map((h) => [h.id, { name: h.name, unit_price: parts.length ? setPrice(h.id, articles, parts).toString() : h.unit_price }])),
    labor: Object.fromEntries(labor.map((l) => [l.id, { name: l.name, hourly_rate: l.hourly_rate }])),
  };
}

/** Upload into the private library bucket under the organization's folder. */
export async function uploadLibraryFile(orgId: string, folder: string, file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const path = `${orgId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("library").upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw error;
  return path;
}

export function useSignedUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["signed", path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      if (isImageUrl(path)) return path!;
      const { data, error } = await supabase.storage.from("library").createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

export const SLOT_KINDS: Record<string, string[]> = {
  carcass: ["board"],
  back: ["board"],
  edge: ["edge"],
  front: ["front", "board", "glass"],
  worktop: ["worktop"],
  handle: ["metal", "other"],
};

export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v == null ? "" : Array.isArray(v) ? v.join("|") : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

export function parseCsv(text: string): Record<string, string>[] {
  text = text.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  const unquoted = firstLine.replace(/"(?:[^"]|"")*"/g, "");
  const separator = (unquoted.match(/;/g)?.length ?? 0) > (unquoted.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === separator) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (q) throw new Error("CSV contains an unclosed quoted field");
  if (row.some((x) => x !== "")) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

export function isImageUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}

export function validateImageReference(value: string | null | undefined) {
  if (value && (/^[a-z]+:/i.test(value) || value.startsWith("//")) && !isImageUrl(value)) throw new Error("Use a direct http or https image URL");
}

export function download(name: string, content: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
