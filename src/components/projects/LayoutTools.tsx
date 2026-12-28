import { tr, tx } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { Upload, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DXF_UNITS, parseDxf, type DxfDrawing } from "@/lib/planner/dxf";
import { bounds } from "@/lib/planner/geometry";
import { autoWalls, dxfAt, dxfPlace, layoutPlace, layoutSources, type AutoWallOptions, type LayoutPlace, type Reference } from "@/lib/planner/layout";
import type { Room, Wall } from "@/lib/planner/model";

function Preview({ references, walls }: { references: Reference[]; walls: Wall[] }) {
  const pts = [...references.flatMap((r) => r.points), ...walls.flatMap((w) => [w.a, w.b])];
  if (!pts.length) return <div className="flex h-64 items-center justify-center border border-border bg-card text-sm text-muted-foreground">{tr("Nothing to show")}</div>;
  const x = Math.min(...pts.map((p) => p.x)), y = Math.min(...pts.map((p) => p.y)), w = Math.max(1000, Math.max(...pts.map((p) => p.x)) - x), h = Math.max(1000, Math.max(...pts.map((p) => p.y)) - y), pad = Math.max(w, h) * 0.06, hair = Math.max(w, h) / 500;
  return <svg viewBox={`${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`} className="h-64 w-full border border-border bg-card" role="img" aria-label={tr("Layout preview")}>
    <g fill="none">
      {walls.map((v) => <line key={v.id} x1={v.a.x} y1={v.a.y} x2={v.b.x} y2={v.b.y} className="stroke-primary" strokeOpacity="0.45" strokeWidth={v.thickness} strokeLinecap="square" />)}
      {references.map((r, i) => r.text !== undefined ? null : <polyline key={i} points={r.points.map((p) => `${p.x},${p.y}`).join(" ")} className="stroke-foreground" strokeWidth={hair} />)}
      {walls.map((v) => <line key={`c${v.id}`} x1={v.a.x} y1={v.a.y} x2={v.b.x} y2={v.b.y} className="stroke-primary" strokeWidth={hair * 1.5} strokeDasharray={`${hair * 8} ${hair * 5}`} />)}
    </g>
  </svg>;
}
function LayerList({ layers, chosen, onChange }: { layers: string[]; chosen: string[]; onChange: (next: string[]) => void }) {
  return <div className="max-h-64 space-y-1.5 overflow-auto rounded-md border border-border p-2">
    <p className="text-xs font-medium text-muted-foreground">{tr("Layers of the drawing")}</p>
    {layers.map((l) => <Label key={l} className="flex items-center gap-2 break-all text-xs font-normal"><Checkbox checked={chosen.includes(l)} onCheckedChange={(v) => onChange(v === true ? [...chosen, l] : chosen.filter((c) => c !== l))} />{tx(l) || tr("(no layer)")}</Label>)}
  </div>;
}

/** Import a DXF drawing as a layout in an existing room: lines to draw walls on and to attach cabinets to. */
export function LayoutImport({ room, open, onOpenChange, onAdd }: { room: Room; open: boolean; onOpenChange: (open: boolean) => void; onAdd: (added: { references: Reference[]; place: LayoutPlace; file: File; walls: boolean; replace?: string }) => void }) {
  const [file, setFile] = useState<File | null>(null), [drawing, setDrawing] = useState<DxfDrawing | null>(null);
  const [unit, setUnit] = useState("mm"), [scale, setScale] = useState(1), [chosen, setChosen] = useState<string[]>([]);
  const [pos, setPos] = useState("own"), [walls, setWalls] = useState(false);
  const existing = useMemo(() => layoutSources(room.references), [room.references]);
  const layers = useMemo(() => (drawing ? [...new Set(drawing.shapes.map((s) => s.layer))] : []), [drawing]);
  const place = useMemo<LayoutPlace | null>(() => {
    if (!drawing || !file || !Number.isFinite(scale) || scale <= 0) return null;
    // A newer file takes the exact place, height and turn of the layout it replaces.
    if (pos.startsWith("same:")) return { ...layoutPlace(room, pos.slice(5)), source: file.name, scale };
    const b = bounds({ ...room, references: [] });
    return dxfPlace(drawing, scale, chosen, file.name, pos === "corner" ? { x: room.walls.length ? b.x : 0, y: room.walls.length ? b.y : 0 } : undefined);
  }, [drawing, file, scale, chosen, pos, room]);
  const references = useMemo(() => (drawing && place ? dxfAt(drawing, chosen, place) : []), [drawing, place, chosen]);
  const heights = useMemo(() => (drawing ? [...new Set(drawing.shapes.flatMap((sh) => (sh.z ? [Math.round(sh.z * scale)] : [])))].sort((a, b) => a - b) : []), [drawing, scale]);
  async function load(f: File) {
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error(tr("DXF files must be smaller than 20 MB"));
      const d = parseDxf(await f.text());
      setFile(f); setDrawing(d); setUnit(d.unit === "unknown" ? "mm" : d.unit); setScale(d.scale ?? 1);
      setChosen([...new Set(d.shapes.map((s) => s.layer))]);
      setWalls(room.walls.length === 0);
    } catch (e) { toast.error(e instanceof Error ? tx(e.message) : tr("Could not import DXF")); }
  }
  const pts = references.flatMap((r) => r.points);
  const size = pts.length ? `${Math.round(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)))} × ${Math.round(Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)))} mm` : "";
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>{tr("Import a DXF layout")}</DialogTitle><DialogDescription>{tr("The drawing is laid under the room. Draw walls on it, let the walls be placed automatically, or attach cabinets to its lines.")}</DialogDescription></DialogHeader>
      <Label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 py-2 text-sm"><Upload className="size-4" />{file ? tx(file.name) : tr("Choose DXF file")}<input type="file" accept=".dxf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} /></Label>
      {drawing && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label>{tr("Drawing units")}</Label><Select value={unit} onValueChange={(v) => { setUnit(v); setScale(DXF_UNITS[v] ?? 1); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.keys(DXF_UNITS).map((u) => <SelectItem key={u} value={u}>{tx(u)}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>{tr("Millimetres per drawing unit")}</Label><Input type="number" min="0.001" step="any" value={scale} onChange={(e) => setScale(Number(e.target.value))} /></div>
          <div><Label>{tr("Position")}</Label><Select value={pos} onValueChange={setPos}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="own">{tr("Drawing origin (0,0,0) on the WCS origin")}</SelectItem><SelectItem value="corner">{tr("Top-left corner of the room")}</SelectItem>{existing.map((e) => <SelectItem key={e} value={`same:${e}`}>{tr`Replace “${e || tr("Imported drawing")}” at the same place`}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]"><Preview references={references} walls={[]} /><LayerList layers={layers} chosen={chosen} onChange={setChosen} /></div>
        <p className="text-sm text-muted-foreground">{tr`Detected units: ${drawing.unit}`} · {size} · {tr`${references.length} lines`}{heights.length > 0 && <> · {tr`Heights (Z): ${heights.slice(0, 6).join(", ")} mm`}</>}</p>
        {drawing.unsupported.length > 0 && <p className="text-sm text-destructive">{tr("Not imported:")} {drawing.unsupported.join(", ")}</p>}
        <Label className="flex items-center gap-2 text-sm font-normal"><Checkbox checked={walls} onCheckedChange={(v) => setWalls(v === true)} />{tr("Continue with placing the walls automatically")}</Label>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => onOpenChange(false)}>{tr("Cancel")}</Button><Button disabled={!references.length || !file} onClick={() => { if (file && place) onAdd({ references, place, file, walls, ...(pos.startsWith("same:") ? { replace: pos.slice(5) } : {}) }); onOpenChange(false); setFile(null); setDrawing(null); }}>{tr("Add layout")}</Button></div>
      </>}
    </DialogContent>
  </Dialog>;
}

/** Find the walls in the layout: on drawn wall thickness when it is there, otherwise on the closed outline. */
export function AutoWallsDialog({ room, open, onOpenChange, onApply }: { room: Room; open: boolean; onOpenChange: (open: boolean) => void; onApply: (walls: Wall[], replace: boolean) => void }) {
  const layers = useMemo(() => [...new Set(room.references.filter((r) => r.text === undefined).map((r) => r.layer ?? ""))], [room.references]);
  const [off, setOff] = useState<string[]>([]), [mode, setMode] = useState<NonNullable<AutoWallOptions["mode"]>>("auto");
  const [thickness, setThickness] = useState(100), [tolerance, setTolerance] = useState(60), [minLength, setMinLength] = useState(150), [inside, setInside] = useState(true), [replace, setReplace] = useState(true);
  const chosen = layers.filter((l) => !off.includes(l));
  const result = useMemo(() => open ? autoWalls(room.references, { height: room.height, thickness: Math.max(1, thickness), tolerance: Math.max(1, tolerance), minLength: Math.max(1, minLength), mode, inside, layers: chosen }) : null, [open, room.references, room.height, thickness, tolerance, minLength, mode, inside, off.join("|"), layers]);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>{tr("Place walls automatically")}</DialogTitle><DialogDescription>{tr("Walls are put on the layout. Where both faces of a wall are drawn, the wall gets that thickness and runs between the two lines; otherwise the walls follow the closed outline.")}</DialogDescription></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><Label>{tr("Method")}</Label><Select value={mode} onValueChange={(v) => setMode(v as NonNullable<AutoWallOptions["mode"]>)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">{tr("Automatic")}</SelectItem><SelectItem value="thickness">{tr("Drawn wall thickness (double lines)")}</SelectItem><SelectItem value="outline">{tr("Outline (single lines)")}</SelectItem></SelectContent></Select></div>
        <div><Label>{tr("Wall thickness (mm)")}</Label><Input type="number" min="1" value={thickness} onChange={(e) => setThickness(Number(e.target.value))} /></div>
        <div><Label>{tr("Join corners within (mm)")}</Label><Input type="number" min="1" max="500" value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} /></div>
        <div><Label>{tr("Ignore lines shorter than (mm)")}</Label><Input type="number" min="1" value={minLength} onChange={(e) => setMinLength(Number(e.target.value))} /></div>
        <Label className="flex items-center gap-2 text-sm font-normal sm:col-span-3"><Checkbox checked={inside} disabled={result?.thickness === true} onCheckedChange={(v) => setInside(v === true)} />{tr("The outline is the inside of the room (walls go outside it)")}</Label>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]"><Preview references={room.references.filter((r) => chosen.includes(r.layer ?? ""))} walls={result?.walls ?? []} /><LayerList layers={layers} chosen={chosen} onChange={(next) => setOff(layers.filter((l) => !next.includes(l)))} /></div>
      {result && <p className="text-sm">{result.walls.length === 0 ? <span className="text-destructive">{tr("No walls found. Switch off layers with furniture or dimensions, or lower the shortest line.")}</span>
        : result.thickness ? tr`${result.walls.length} walls on drawn wall thickness (${result.thicknesses.join(", ")} mm)` : tr`${result.walls.length} walls on the outline, ${Math.max(1, thickness)} mm thick`}</p>}
      <Label className="flex items-center gap-2 text-sm font-normal"><Checkbox checked={replace} onCheckedChange={(v) => setReplace(v === true)} />{tr`Replace the ${room.walls.length} walls that are in the room now`}</Label>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => onOpenChange(false)}>{tr("Cancel")}</Button><Button disabled={!result?.walls.length} onClick={() => { if (result) onApply(result.walls, replace); onOpenChange(false); }}><Wand2 />{tr("Place walls")}</Button></div>
    </DialogContent>
  </Dialog>;
}
