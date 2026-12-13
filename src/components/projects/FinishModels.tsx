import { tr, tx } from "@/lib/i18n";
import { useState } from "react";
import { Copy, Plus, Trash2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Material } from "@/lib/library";
import type { FinishModel, Scene } from "@/lib/planner/model";
import { resolveSlots } from "@/lib/planner/finishes";

export function FinishModels({ scene, materials, selected, readonly, onChange }: {
  scene: Scene; materials: Material[]; selected: string[]; readonly: boolean; onChange: (scene: Scene) => void;
}) {
  const [active, setActive] = useState(scene.models[0]?.id ?? "");
  const model = scene.models.find((m) => m.id === active) ?? scene.models[0];
  function create(copy?: FinishModel) {
    const first = scene.items.find((i) => selected.includes(i.id)) ?? scene.items[0];
    const slots = first ? resolveSlots(first, scene.models) : Object.fromEntries(
      ["carcass", "front", "worktop", "handle", "back", "edge"].flatMap((slot) => {
        const m = materials.find((m) => m.kind === ({ carcass: "board", front: "front", worktop: "worktop", handle: "metal", back: "board", edge: "edge" } as Record<string, string>)[slot]);
        return m ? [[slot, m.id]] : [];
      }),
    );
    const next: FinishModel = { id: crypto.randomUUID(), name: copy ? `${copy.name} copy` : `Model ${scene.models.length + 1}`, slots: copy ? { ...copy.slots } : slots, style: copy?.style ?? "flat", handle: copy?.handle ?? "bar" };
    onChange({ ...scene, models: [...scene.models, next], defaultModelId: scene.defaultModelId ?? next.id });
    setActive(next.id);
  }
  const patch = (patch: Partial<FinishModel>) => {
    if (model) onChange({ ...scene, models: scene.models.map((m) => m.id === model.id ? { ...m, ...patch } : m) });
  };
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><h3 className="text-sm font-medium">{tr("Cabinet models")}</h3><Button size="icon" variant="ghost" aria-label={tr("Create finish model")} title={tr("Create finish model")} disabled={readonly} onClick={() => create()}><Plus /></Button></div>
    {scene.models.length > 0 && <Select value={model?.id ?? ""} onValueChange={setActive}><SelectTrigger aria-label={tr("Edit finish model")}><SelectValue /></SelectTrigger><SelectContent>{scene.models.map((m) => <SelectItem key={m.id} value={m.id}>{tx(m.name)}</SelectItem>)}</SelectContent></Select>}
    {model && <>
      <Label className="text-xs">{tr("Model name")}</Label><Input aria-label={tr("Model name")} disabled={readonly} value={model.name} onChange={(e) => { if (e.target.value.trim()) patch({ name: e.target.value }); }} />
      <Label className="text-xs">{tr("Front profile")}</Label><Select disabled={readonly} value={model.style} onValueChange={(style) => patch({ style: style === "shaker" ? "shaker" : "flat" })}><SelectTrigger aria-label={tr("Front profile")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="flat">{tr("Flat front")}</SelectItem><SelectItem value="shaker">{tr("Shaker frame")}</SelectItem></SelectContent></Select>
      <Label className="text-xs">{tr("Handles")}</Label><Select disabled={readonly} value={model.handle} onValueChange={(handle) => patch({ handle: handle === "knob" ? "knob" : handle === "none" ? "none" : "bar" })}><SelectTrigger aria-label={tr("Handles")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="bar">{tr("Bar handle")}</SelectItem><SelectItem value="knob">{tr("Knob")}</SelectItem><SelectItem value="none">{tr("Handleless")}</SelectItem></SelectContent></Select>
      {[...new Set(["carcass", "front", "worktop", "handle", "back", "edge", ...Object.keys(model.slots)])].map((slot) => <div key={slot} className="space-y-1"><Label className="text-xs capitalize">{tr(slot)}</Label><Select disabled={readonly} value={model.slots[slot] ?? "inherit"} onValueChange={(v) => { const slots = { ...model.slots }; if (v === "inherit") delete slots[slot]; else slots[slot] = v; patch({ slots }); }}><SelectTrigger aria-label={tr`Model ${slot}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="inherit">{tr("Use cabinet default")}</SelectItem>{materials.map((m) => <SelectItem key={m.id} value={m.id}>{tx(m.name)}</SelectItem>)}</SelectContent></Select></div>)}
      <p className="text-xs text-muted-foreground">{tx(scene.items.filter((i) => i.modelId === model.id).length)} {tr("linked cabinets")}</p>
      <Button className="w-full" size="sm" disabled={readonly || !selected.length} onClick={() => onChange({ ...scene, items: scene.items.map((i) => selected.includes(i.id) ? { ...i, modelId: model.id } : i) })}><Layers />{tr("Apply to selection")}</Button>
      <Button className="w-full" size="sm" variant="outline" disabled={readonly || !scene.items.length} onClick={() => onChange({ ...scene, defaultModelId: model.id, items: scene.items.map((i) => ({ ...i, modelId: model.id })) })}>{tr("Apply to entire project")}</Button>
      <Label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={scene.defaultModelId === model.id} disabled={readonly} onChange={(e) => onChange({ ...scene, defaultModelId: e.target.checked ? model.id : null })} />{tr("Default for new cabinets")}</Label>
      <div className="flex gap-2"><Button variant="outline" size="icon" disabled={readonly} aria-label={tr("Duplicate finish model")} title={tr("Duplicate finish model")} onClick={() => create(model)}><Copy /></Button><Button variant="outline" size="icon" disabled={readonly} aria-label={tr("Delete finish model")} title={tr("Delete finish model")} onClick={() => { if (!window.confirm(tr`Delete ${model.name}? Linked cabinets will retain their current finishes.`)) return; onChange({ ...scene, defaultModelId: scene.defaultModelId === model.id ? null : scene.defaultModelId, models: scene.models.filter((m) => m.id !== model.id), items: scene.items.map((i) => i.modelId === model.id ? { ...i, slots: resolveSlots(i, scene.models), modelId: null } : i) }); }}><Trash2 /></Button></div>
    </>}
  </div>;
}