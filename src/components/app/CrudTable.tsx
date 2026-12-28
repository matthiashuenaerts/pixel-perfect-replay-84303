import { tr, tx } from "@/lib/i18n";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";

export type Field = {
  key: string;
  label: string;
  type?: "text" | "decimal" | "select";
  options?: { value: string; label: string }[];
  required?: boolean;
  format?: (v: unknown) => string;
};
type Row = { id: string; organization_id: string | null } & Record<string, unknown>;
const NONE = "__none";

/** Generic list + edit dialog for simple org-owned library tables. Starter rows are read-only. */
export function CrudTable({ table, rows, fields, orgId, canEdit, queryKey, softDelete = true, noun }: {
  table: "hardware" | "labor_operations" | "suppliers";
  rows: Row[];
  fields: Field[];
  orgId: string;
  canEdit: boolean;
  queryKey: unknown[];
  softDelete?: boolean;
  noun: string;
}) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Record<string, string> & { id?: string } | null>(null);
  const [q, setQ] = useState("");
  const shown = rows.filter((r) => !q || fields.some((f) => String(r[f.key] ?? "").toLowerCase().includes(q.toLowerCase())));

  async function save() {
    if (!edit) return;
    const payload: Record<string, unknown> = { organization_id: orgId };
    for (const f of fields) {
      const raw = (edit[f.key] ?? "").trim();
      if (f.required && !raw) { toast.error(tr`${f.label} is required`); return; }
      if (f.type === "decimal") {
        const v = raw.replace(",", ".");
        if (v && Number.isNaN(Number(v))) { toast.error(tr`${f.label} must be a number`); return; }
        payload[f.key] = v === "" ? 0 : v;
      } else payload[f.key] = raw === "" || raw === NONE ? null : raw;
    }
    const res = edit.id
      ? await supabase.from(table).update(payload as never).eq("id", edit.id)
      : await supabase.from(table).insert(payload as never);
    if (res.error) { toast.error(res.error.message); return; }
    await qc.invalidateQueries({ queryKey });
    setEdit(null);
    toast.success(tr("Saved"));
  }
  async function remove(id: string) {
    if (!window.confirm(tr`Delete this ${noun}?`)) return;
    const res = softDelete ? await supabase.from(table).update({ deleted_at: new Date().toISOString() } as never).eq("id", id) : await supabase.from(table).delete().eq("id", id);
    if (res.error) { toast.error(res.error.message); return; }
    await qc.invalidateQueries({ queryKey });
  }

  return (
    <>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3">
        <Input aria-label={tr`Search ${noun}`} placeholder={tr("Search")} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {canEdit && <Button size="sm" onClick={() => setEdit({})}><Plus /> {tr("New")} {tx(noun)}</Button>}
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>{fields.map((f) => <TableHead key={f.key}>{tx(f.label)}</TableHead>)}<TableHead>{tr("Source")}</TableHead><TableHead className="sr-only">{tr("Actions")}</TableHead></TableRow></TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.id}>
                {fields.map((f) => <TableCell key={f.key}>{f.format ? f.format(r[f.key]) : f.options ? tx(f.options.find((o) => o.value === r[f.key])?.label) ?? "—" : String(r[f.key] ?? "—")}</TableCell>)}
                <TableCell><Badge variant={r.organization_id ? "default" : "secondary"}>{r.organization_id ? tr("Mine") : tr("Starter")}</Badge></TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {canEdit && r.organization_id && (
                    <>
                      <Button size="icon" variant="ghost" aria-label={tr("Edit")} onClick={() => setEdit({ id: r.id, ...Object.fromEntries(fields.map((f) => [f.key, r[f.key] == null ? "" : String(r[f.key])])) })}><Pencil /></Button>
                      <Button size="icon" variant="ghost" aria-label={tr("Delete")} onClick={() => remove(r.id)}><Trash2 /></Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {shown.length === 0 && <p className="p-6 text-sm text-muted-foreground">{tr("Nothing here yet.")}</p>}
      </Card>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.id ? tr`Edit ${noun}` : tr`New ${noun}`}</DialogTitle></DialogHeader>
          <div className="grid gap-4">
            {fields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={`f-${f.key}`}>{tx(f.label)}</Label>
                {f.type === "select" ? (
                  <Select value={edit?.[f.key] || NONE} onValueChange={(v) => setEdit((e) => (e ? { ...e, [f.key]: v } : e))}>
                    <SelectTrigger id={`f-${f.key}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {!f.required && <SelectItem value={NONE}>{tr("None")}</SelectItem>}
                      {f.options?.map((o) => <SelectItem key={o.value} value={o.value}>{tx(o.label)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input id={`f-${f.key}`} inputMode={f.type === "decimal" ? "decimal" : undefined} value={edit?.[f.key] ?? ""} onChange={(e) => setEdit((x) => (x ? { ...x, [f.key]: e.target.value } : x))} />
                )}
              </div>
            ))}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>{tr("Cancel")}</Button><Button onClick={save}>{tr("Save")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const money = (v: unknown) => (v == null ? "—" : `€ ${Number(v).toFixed(2)}`);
