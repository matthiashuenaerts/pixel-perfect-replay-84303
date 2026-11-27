// Loads the global starter library. Run: bun supabase/seed/load.ts (needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
import { createClient } from "@supabase/supabase-js";
import data from "./starter_library.json";

const sb = createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, { auth: { persistSession: false } });
const order = ["library_categories", "library_collections", "suppliers", "materials", "material_prices", "hardware", "labor_operations", "library_items", "library_item_components"] as const;
const { count } = await sb.from("library_items").select("id", { count: "exact", head: true }).is("organization_id", null);
if ((count ?? 0) > 0) {
  console.log("Starter library already present, skipping");
  process.exit(0);
}
for (const t of order) {
  const rows = (data as Record<string, unknown[]>)[t] ?? [];
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await sb.from(t).insert(rows.slice(i, i + 200) as never);
    if (error) throw new Error(`${t}: ${error.message}`);
  }
  console.log(t, rows.length);
}
