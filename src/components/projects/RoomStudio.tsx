import { useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping } from "three";
import { Camera, Copy, DoorClosed, DoorOpen, Download, Expand, Image, Loader2, Pause, Play, Plus, RotateCcw, RotateCw, ScanLine, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { uploadProjectFile } from "@/lib/projects";
import type { Material } from "@/lib/library";
import { appearanceSchema, type Scene, type Room, type Decor } from "@/lib/planner/model";
import { bounds, edgeGap, itemCenter, resizeEdge, resizePlaced, surfaceHeight, type Edge } from "@/lib/planner/geometry";
import { DECOR, DECOR_CATEGORIES, decorEntry, type DecorCategory } from "@/lib/planner/decor";
import { RoomScene, type SurfacePalette } from "./RoomScene";
import { cabinetName } from "@/lib/planner/cabinet";
import { openKeys } from "@/lib/planner/cabinet-item";
import { RenderViewport, type ViewportApi } from "./RenderViewport";

type Props = { scene: Scene; room: Room; materials: Material[]; projectId: string; orgId: string; selected: string[]; readonly: boolean; onChange: (scene: Scene) => void; onSelect: (id: string, add?: boolean) => void; onDropItem: (id: string, p: { x: number; y: number }) => void; onCountertop: (mode: "auto" | "piece") => void; onRotate: (deg: number) => void; onDuplicate: () => void; onRemove: () => void; /** Doors and drawers standing open. */ open: string[]; onOpen: (next: string[]) => void; panel?: "build" | "room" | "decor" | "render" | null };
export function RoomStudio(props: Props) {
  const { scene, room, readonly, onChange } = props;
  const [urls, setUrls] = useState<Record<string, string>>({}), [renderUrls, setRenderUrls] = useState<Record<string, string>>({});
  const [rendering, setRendering] = useState(false), [progress, setProgress] = useState(0), [samples, setSamples] = useState(256), [width, setWidth] = useState(1920), [fov, setFov] = useState(50), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [showroom, setShowroom] = useState(false), [cameraName, setCameraName] = useState("");
  const [tab, setTab] = useState("build"); const panel = props.panel === undefined ? tab : props.panel;
  const api = useRef<ViewportApi | null>(null), container = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState(""), [category, setCategory] = useState<DecorCategory>("Plants");
  const [draft, setDraft] = useState<Scene | null>(null), pending = useRef<Scene | null>(null);
  const [palette, setPalette] = useState<SurfacePalette>({ carcass: "", front: "", handle: "", floor: "", wall: "", sky: "", light: "" });
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const canvas = document.createElement("canvas"); canvas.width = 1; canvas.height = 1; const ctx = canvas.getContext("2d");
    const color = (token: string) => {
      if (!ctx) return "white";
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = css.getPropertyValue(token).trim(); ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data; return `#${[data[0] ?? 0, data[1] ?? 0, data[2] ?? 0].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
    };
    setPalette({ carcass: color("--scene-carcass"), front: color("--scene-front"), handle: color("--scene-handle"), floor: color("--scene-floor"), wall: color("--scene-wall"), sky: color("--scene-sky"), light: color("--scene-light") });
  }, []);
  useEffect(() => {
    let cancelled = false;
    const paths = [...new Set(props.materials.flatMap((m) => [m.albedo_path, m.normal_path, m.roughness_path]).filter((p): p is string => !!p))];
    void Promise.all(paths.map(async (path) => { const { data, error } = await supabase.storage.from("library").createSignedUrl(path, 3600); return !error && data ? [path, data.signedUrl] : null; })).then((rows) => { if (!cancelled) setUrls(Object.fromEntries(rows.filter((r): r is string[] => r !== null))); });
    return () => { cancelled = true; };
  }, [props.materials]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all(scene.renders.map(async (r) => { const { data } = await supabase.storage.from("projects").createSignedUrl(r.path, 3600); return data ? [r.id, data.signedUrl] : null; })).then((rows) => { if (!cancelled) setRenderUrls(Object.fromEntries(rows.filter((r): r is string[] => r !== null))); });
    return () => { cancelled = true; };
  }, [scene.renders]);
  useEffect(() => {
    const listener = () => { if (!document.fullscreenElement) setShowroom(false); };
    document.addEventListener("fullscreenchange", listener); return () => document.removeEventListener("fullscreenchange", listener);
  }, []);
  const b = bounds(room);
  const target: [number, number, number] = [(b.x + b.width / 2) / 1000, 0.8, (b.y + b.height / 2) / 1000];
  const appearance = scene.appearance;
  const patchAppearance = (patch: Partial<Scene["appearance"]>) => onChange({ ...scene, appearance: { ...appearance, ...patch } });
  const onApi = useCallback((value: ViewportApi | null) => { api.current = value; }, []);
  const onError = useCallback((message: string) => { setRendering(false); setRenderError(message); toast.error(`Render stopped: ${message}`); }, []);
  const onReady = useCallback(() => setReady(true), []);
  const selectedItem = props.selected.length === 1 ? scene.items.find((i) => props.selected.includes(i.id)) : undefined;
  function addDecor(kind: string, p?: { x: number; y: number }) {
    const entry = decorEntry(kind), item = scene.items.find((i) => props.selected.includes(i.id));
    const at = p ?? (item ? itemCenter(item) : { x: target[0] * 1000, y: target[2] * 1000 });
    const z = entry?.hang ? room.height : entry?.wall ? 1500 : surfaceHeight(at, scene.items, room.id);
    const decor: Decor = { id: crypto.randomUUID(), roomId: room.id, kind, x: Math.round(at.x), y: Math.round(at.y), z, rotation: 0, scale: 1 };
    onChange({ ...scene, decor: [...scene.decor, decor] }); props.onSelect(decor.id);
  }
  const editItem = (next: Scene["items"][number]) => onChange({ ...scene, items: scene.items.map((i) => (i.id === next.id ? next : i)) });
  function extend(edge: Edge, mm: number | "wall") {
    if (!selectedItem) return;
    if (mm === "wall") { const gap = edgeGap(selectedItem, edge, room); if (gap === null) { toast.error("No wall on that side"); return; } editItem(resizeEdge(selectedItem, edge, gap)); }
    else editItem(selectedItem.snapshot.mount === "worktop" ? resizeEdge(selectedItem, edge, mm) : resizePlaced(selectedItem, edge, mm, room));
  }
  async function capture(save: boolean) {
    if (!api.current) return;
    setBusy(true);
    try {
      const blob = await api.current.capture();
      if (save) {
        const name = `${room.name} · ${new Date().toLocaleString()}`;
        const path = await uploadProjectFile(props.orgId, props.projectId, new File([blob], "render.png", { type: "image/png" }));
        onChange({ ...scene, renders: [...scene.renders, { id: crypto.randomUUID(), roomId: room.id, name, path, createdAt: new Date().toISOString() }] }); toast.success("Image added to project gallery");
      } else {
        const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = `${room.name}-render.png`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save image"); } finally { setBusy(false); }
  }
  const selectedDecor = scene.decor.find((d) => props.selected.includes(d.id));
  const editDecor = (patch: Partial<Decor>) => { if (selectedDecor) onChange({ ...scene, decor: scene.decor.map((d) => d.id === selectedDecor.id ? { ...d, ...patch } : d) }); };
  return <div ref={container} className={showroom ? "fixed inset-0 z-50 bg-background" : "flex h-full min-h-0 min-w-0 flex-col"}>
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-1">
      <span className="mr-auto text-sm font-medium">{room.name} <span className="text-muted-foreground">/ {rendering ? `Render · ${progress}/${samples} samples` : "Live 3D"}</span></span>
      <div className="flex gap-1">{([["3d", "3D"], ["top", "Top"], ["front", "Front"]] as const).map(([v, label]) => <Button key={v} size="sm" variant="outline" disabled={rendering} onClick={() => api.current?.view(v)}>{label}</Button>)}</div>
      {!readonly && !rendering && <Button size="sm" variant="outline" title="Detect countertop surfaces" onClick={() => props.onCountertop("auto")}><ScanLine />Countertop</Button>}
      {!rendering && <div className="flex gap-1">
        <Button size="sm" variant="outline" title="Open every door and drawer" onClick={() => props.onOpen(openKeys(scene.items.filter((i) => i.roomId === room.id), scene.models))}><DoorOpen />Open All</Button>
        <Button size="sm" variant="outline" title="Close every door and drawer" onClick={() => props.onOpen([])}><DoorClosed />Close All</Button>
      </div>}
      {!rendering && selectedItem && <div className="flex gap-1 rounded-md border border-border px-1">
        <Button size="icon" variant="ghost" title="Open this cabinet" aria-label="Open this cabinet" onClick={() => props.onOpen([...new Set([...props.open, ...openKeys([selectedItem], scene.models)])])}><DoorOpen /></Button>
        <Button size="icon" variant="ghost" title="Close this cabinet" aria-label="Close this cabinet" onClick={() => props.onOpen(props.open.filter((key) => !key.startsWith(`${selectedItem.id}:`)))}><DoorClosed /></Button>
      </div>}
      {!readonly && !rendering && props.selected.length > 0 && <div className="flex gap-1 rounded-md border border-border px-1">
        <Button size="icon" variant="ghost" title="Turn left" aria-label="Turn left" onClick={() => props.onRotate(-90)}><RotateCcw /></Button>
        <Button size="icon" variant="ghost" title="Turn right" aria-label="Turn right" onClick={() => props.onRotate(90)}><RotateCw /></Button>
        <Button size="icon" variant="ghost" title="Duplicate" aria-label="Duplicate" onClick={props.onDuplicate}><Copy /></Button>
        <Button size="icon" variant="ghost" title="Delete" aria-label="Delete" onClick={props.onRemove}><Trash2 /></Button>
      </div>}
      <Button size="icon" variant="ghost" title="Save viewpoint" aria-label="Save viewpoint" disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success("Viewpoint saved"); } }}><Camera /></Button>
      <Button size="icon" variant="ghost" title="Download current image" aria-label="Download current image" disabled={!ready || busy} onClick={() => void capture(false)}><Download /></Button>
      <Button size="icon" variant="ghost" title="Showroom" aria-label="Showroom" onClick={() => { if (showroom) { setShowroom(false); if (document.fullscreenElement) void document.exitFullscreen(); } else { setShowroom(true); void container.current?.requestFullscreen().catch(() => undefined); } }}>{showroom ? <X /> : <Expand />}</Button>
    </div>
    <div className={showroom ? "h-[calc(100dvh-46px)]" : "flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row"}>
      <div className={showroom ? "relative h-full" : "relative min-h-0 min-w-0 flex-1"} {...(ready ? { "data-scene-ready": "true" } : {})} onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
        e.preventDefault(); if (readonly || rendering) return;
        const p = api.current?.floorPoint(e.clientX, e.clientY); if (!p) return;
        const id = e.dataTransfer.getData("application/kitchenflow-item"), kind = e.dataTransfer.getData("application/kitchenflow-decor");
        if (id) props.onDropItem(id, p); else if (kind) addDecor(kind, p);
      }}>
        {palette.sky && <div className="absolute inset-0"><Canvas shadows dpr={[1, 1.5]} gl={{ antialias: true, stencil: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping }} camera={{ position: [target[0] + Math.max(3, b.width / 1300), 3.8, target[2] + Math.max(4, b.height / 1000)], fov, near: 0.05, far: 100 }} onPointerMissed={() => props.onSelect("")}>
          <RoomScene {...props} scene={draft ?? scene} selected={rendering ? [] : props.selected} urls={urls} palette={{ ...palette, light: temperatureColor(appearance.kelvin) }} editable={!readonly && !rendering} open={props.open} onToggle={(key) => props.onOpen(props.open.includes(key) ? props.open.filter((o) => o !== key) : [...props.open, key])} onDraft={(next) => { pending.current = next; setDraft(next); }} onCommit={() => { const next = pending.current; pending.current = null; setDraft(null); if (next) onChange(next); }} />
          <RenderViewport target={target} rendering={rendering} samples={samples} width={width} fov={fov} onApi={onApi} onProgress={setProgress} onError={onError} onReady={onReady} />
        </Canvas></div>}
        {!ready && <div className="absolute inset-0 flex items-center justify-center bg-card text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Loading room…</div>}
        {rendering && <div className="absolute bottom-4 left-4 right-4 flex items-center gap-3 rounded-md border border-border bg-background p-3"><div className="h-1.5 flex-1 overflow-hidden rounded bg-muted"><div className="h-full bg-accent" style={{ width: `${Math.min(100, progress / samples * 100)}%` }} /></div><span className="text-xs tabular-nums">{progress}/{samples}</span><Button size="sm" variant="outline" onClick={() => setRendering(false)}><Pause />Live view</Button></div>}
      </div>
      {!showroom && panel && <aside className="order-first max-h-[40dvh] w-full shrink-0 overflow-y-auto border-b border-border bg-background p-3 lg:max-h-none lg:w-64 lg:border-b-0 lg:border-r">
        <Tabs value={panel} onValueChange={setTab}>{props.panel === undefined && <TabsList className="w-full"><TabsTrigger value="build">Build</TabsTrigger><TabsTrigger value="room">Style</TabsTrigger><TabsTrigger value="decor">Decor</TabsTrigger><TabsTrigger value="render">Render</TabsTrigger></TabsList>}
          <TabsContent value="build" className="space-y-3">
            <p className="text-xs text-muted-foreground">Drag a cabinet from the library into the room. Drag it to move; it turns its back to the wall and locks against its neighbours. Pull the dots to resize. Double-click a door or drawer to open it.</p>
            <div className="space-y-2 border-t border-border pt-3">
              <h3 className="text-sm font-medium">Countertop</h3>
              <Button className="w-full" size="sm" disabled={readonly || rendering} onClick={() => props.onCountertop("auto")}><ScanLine />Detect surfaces</Button>
              <Button className="w-full" size="sm" variant="outline" disabled={readonly || rendering} onClick={() => props.onCountertop("piece")}><Plus />Add a piece</Button>
              <p className="text-xs text-muted-foreground">Rows that meet in a corner are joined into L and U shapes. Select a piece to extend it.</p>
            </div>
            {selectedItem && <div className="space-y-2 border-t border-border pt-3">
              <h3 className="text-sm font-medium">{cabinetName(selectedItem)}</h3>
              <div className="grid grid-cols-2 gap-2">{([["w", "Width"], ["d", "Depth"], ["h", "Height"], ["z", "From floor"]] as const).map(([key, label]) => <div key={key}><Label className="text-xs">{label} (mm)</Label><Input type="number" aria-label={label} key={`${selectedItem.id}-${key}-${selectedItem[key]}`} defaultValue={selectedItem[key]} step={10} disabled={readonly || rendering} onBlur={(e) => { const value = Math.round(Number(e.target.value)); if (!Number.isFinite(value) || value === selectedItem[key]) return; if (key === "w") extend("right", value - selectedItem.w); else if (key === "d") extend("front", value - selectedItem.d); else if (key === "h") { if (value > 0) editItem({ ...selectedItem, h: value }); } else if (value >= 0) editItem({ ...selectedItem, z: value }); }} /></div>)}</div>
              {selectedItem.snapshot.mount === "worktop" && <div className="space-y-1">
                <Label className="text-xs">Extend an edge</Label>
                {(["left", "right", "back", "front"] as const).map((edge) => <div key={edge} className="grid grid-cols-[52px_1fr_1fr_1fr] items-center gap-1 text-xs"><span className="capitalize">{edge}</span>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={`Shorten ${edge} edge`} disabled={readonly || rendering} onClick={() => extend(edge, -50)}>−50</Button>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={`Extend ${edge} edge`} disabled={readonly || rendering} onClick={() => extend(edge, 50)}>+50</Button>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={`Extend ${edge} edge to the wall`} disabled={readonly || rendering} onClick={() => extend(edge, "wall")}>To wall</Button>
                </div>)}
              </div>}
            </div>}
          </TabsContent>
          <TabsContent value="room" className="space-y-4">
            <ColorField label="Wall colour" value={appearance.wallColor} disabled={readonly || rendering} onChange={(wallColor) => patchAppearance({ wallColor })} />
            <ColorField label="Floor colour" value={appearance.floorColor} disabled={readonly || rendering} onChange={(floorColor) => patchAppearance({ floorColor })} />
            <Choice label="Wall finish" value={appearance.wall} values={["paint", "plaster", "brick", "concrete"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ wall: appearanceSchema.shape.wall.parse(v) })} />
            <Choice label="Floor finish" value={appearance.floor} values={["wood", "tile", "marble", "concrete"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ floor: appearanceSchema.shape.floor.parse(v) })} />
            <Choice label="Lighting" value={appearance.lighting} values={["day", "evening", "studio"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ lighting: v === "evening" ? "evening" : v === "studio" ? "studio" : "day" })} />
            <Range label="Brightness" value={appearance.intensity} min={0.2} max={5} step={0.1} disabled={readonly || rendering} onChange={(intensity) => patchAppearance({ intensity })} />
            <Range label="Light temperature (K)" value={appearance.kelvin} min={2200} max={6500} step={100} disabled={readonly || rendering} onChange={(kelvin) => patchAppearance({ kelvin })} />
            <Range label="Sun direction (°)" value={appearance.sunAngle} min={0} max={360} step={5} disabled={readonly || rendering} onChange={(sunAngle) => patchAppearance({ sunAngle })} />
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.underCabinet} onChange={(e) => patchAppearance({ underCabinet: e.target.checked })} />Under-cabinet lights</Label>
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.cutaway} onChange={(e) => patchAppearance({ cutaway: e.target.checked })} />Cutaway walls</Label>
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.ceiling} onChange={(e) => patchAppearance({ ceiling: e.target.checked })} />Ceiling</Label>
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.spots} onChange={(e) => patchAppearance({ spots: e.target.checked })} />Ceiling spotlights</Label>
            <Range label="Camera field of view" value={fov} min={25} max={85} step={1} disabled={rendering} onChange={setFov} />
          </TabsContent>
          <TabsContent value="decor" className="space-y-3">
            <div className="flex flex-wrap gap-1">{DECOR_CATEGORIES.map((c) => <Button key={c} size="sm" variant={c === category ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setCategory(c)}>{c}</Button>)}</div>
            <div className="grid grid-cols-3 gap-2">{DECOR.filter((d) => d.category === category).map((d) => <button key={d.kind} type="button" title={d.label} aria-label={`Add ${d.label}`} disabled={readonly || rendering} draggable={!readonly && !rendering} onDragStart={(e) => e.dataTransfer.setData("application/kitchenflow-decor", d.kind)} onClick={() => addDecor(d.kind)} className="overflow-hidden rounded-md border border-border bg-card transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><img src={d.thumb} alt={d.label} loading="lazy" draggable={false} className="aspect-square w-full object-contain" /></button>)}</div>
            <p className="text-xs text-muted-foreground">Click to add, or drag a picture into the room. It lands on the cabinet or countertop underneath.</p>
            {selectedDecor && <div className="space-y-3 border-t border-border pt-3"><h3 className="text-sm capitalize">{decorEntry(selectedDecor.kind)?.label ?? selectedDecor.kind}</h3>{(["x", "y", "z", "rotation", "scale"] as const).map((key) => <div key={key}><Label className="text-xs">{key === "rotation" ? "Angle (°)" : key === "scale" ? "Scale" : `${key.toUpperCase()} (mm)`}</Label><Input type="number" aria-label={`Decor ${key}`} key={`${selectedDecor.id}-${key}-${selectedDecor[key]}`} defaultValue={selectedDecor[key]} step={key === "scale" ? 0.1 : 10} disabled={readonly || rendering} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && (key !== "z" || value >= 0) && (key !== "scale" || value >= 0.05 && value <= 5)) editDecor({ [key]: value }); }} /></div>)}<Button variant="outline" size="sm" disabled={readonly || rendering} onClick={() => onChange({ ...scene, decor: scene.decor.filter((d) => d.id !== selectedDecor.id) })}><Trash2 />Remove</Button></div>}
            {scene.decor.some((d) => d.roomId === room.id) && <div className="border-t border-border pt-3"><h3 className="mb-2 text-sm font-medium">In this room</h3><div className="grid grid-cols-4 gap-1">{scene.decor.filter((d) => d.roomId === room.id).map((d) => { const entry = decorEntry(d.kind); return <button key={d.id} type="button" title={entry?.label ?? d.kind} aria-label={`Select ${entry?.label ?? d.kind}`} onClick={() => props.onSelect(d.id)} className={`overflow-hidden rounded-md border bg-card ${props.selected.includes(d.id) ? "border-accent" : "border-border"}`}>{entry ? <img src={entry.thumb} alt={entry.label} loading="lazy" className="aspect-square w-full object-contain" /> : <span className="flex aspect-square items-center justify-center text-[10px] capitalize">{d.kind}</span>}</button>; })}</div></div>}
          </TabsContent>
          <TabsContent value="render" className="space-y-3">
            <Choice label="Image width" value={String(width)} values={["1280", "1920", "3840"]} disabled={rendering} onChange={(v) => setWidth(Number(v))} />
            <Choice label="Samples" value={String(samples)} values={["64", "256", "512", "1024", "2048"]} disabled={rendering} onChange={(v) => setSamples(Number(v))} />
            <Button className="w-full" size="sm" disabled={!ready} onClick={() => { setRenderError(""); setProgress(0); setRendering(!rendering); }}>{rendering ? <Pause /> : <Play />}{rendering ? "Stop rendering" : "Path-traced render"}</Button>
            {renderError && <p role="alert" className="text-xs text-destructive">{renderError}</p>}
            <Button variant="outline" className="w-full" size="sm" disabled={!ready || readonly || busy} onClick={() => void capture(true)}>{busy ? <Loader2 className="animate-spin" /> : <Image />}Save to gallery</Button>
            <div className="border-t border-border pt-3"><Input aria-label="Viewpoint name" value={cameraName} onChange={(e) => setCameraName(e.target.value)} placeholder="Viewpoint name" disabled={readonly} /></div>
            {scene.cameras.filter((c) => c.roomId === room.id).map((c) => <div key={c.id} className="flex items-center gap-1"><Button variant="outline" size="sm" className="min-w-0 flex-1 justify-start truncate" disabled={rendering} onClick={() => { api.current?.restore(c); setFov(c.fov); }}><Camera />{c.name}</Button><Button variant="ghost" size="icon" aria-label={`Delete ${c.name}`} disabled={readonly} onClick={() => onChange({ ...scene, cameras: scene.cameras.filter((v) => v.id !== c.id) })}><Trash2 /></Button></div>)}
            <h3 className="text-sm font-medium">Project gallery</h3>
            {scene.renders.filter((r) => r.roomId === room.id).map((r) => <div key={r.id} className="space-y-1">{renderUrls[r.id] && <a href={renderUrls[r.id]} target="_blank" rel="noopener noreferrer"><img src={renderUrls[r.id]} alt={r.name} className="aspect-video w-full rounded object-cover" /></a>}<div className="flex items-center gap-1"><span className="min-w-0 flex-1 truncate text-xs">{r.name}</span><Button size="icon" variant="ghost" className="size-7" aria-label={`Remove image ${r.name}`} disabled={readonly} onClick={() => onChange({ ...scene, renders: scene.renders.filter((v) => v.id !== r.id) })}><Trash2 className="size-3" /></Button></div></div>)}
          </TabsContent>
        </Tabs>
      </aside>}
    </div>
  </div>;
}

function Choice({ label, value, values, disabled, onChange }: { label: string; value: string; values: string[]; disabled: boolean; onChange: (v: string) => void }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label><Select value={value} disabled={disabled} onValueChange={onChange}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent>{values.map((v) => <SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent></Select></div>;
}
function ColorField({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return <Label className="flex items-center justify-between text-xs">{label}<input aria-label={label} type="color" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-input bg-background" /></Label>;
}
function Range({ label, value, min, max, step, disabled, onChange }: { label: string; value: number; min: number; max: number; step: number; disabled: boolean; onChange: (v: number) => void }) {
  return <div className="space-y-1"><Label className="flex justify-between text-xs">{label}<span className="tabular-nums text-muted-foreground">{value}</span></Label><input aria-label={label} type="range" className="w-full accent-accent" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}
function temperatureColor(kelvin: number): string {
  const t = kelvin / 100;
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${clamp(t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.133))}${clamp(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755))}${clamp(t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04)}`;
}