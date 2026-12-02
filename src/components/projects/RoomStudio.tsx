import { useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping } from "three";
import { Camera, Download, Expand, Image, Loader2, Pause, Play, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { uploadProjectFile } from "@/lib/projects";
import type { Material } from "@/lib/library";
import type { Scene, Room, Decor } from "@/lib/planner/model";
import { bounds } from "@/lib/planner/geometry";
import { RoomScene, type SurfacePalette } from "./RoomScene";
import { RenderViewport, type ViewportApi } from "./RenderViewport";

type Props = { scene: Scene; room: Room; materials: Material[]; projectId: string; orgId: string; selected: string[]; readonly: boolean; onChange: (scene: Scene) => void; onSelect: (id: string) => void };
export function RoomStudio(props: Props) {
  const { scene, room, readonly, onChange } = props;
  const [urls, setUrls] = useState<Record<string, string>>({}), [renderUrls, setRenderUrls] = useState<Record<string, string>>({});
  const [rendering, setRendering] = useState(false), [progress, setProgress] = useState(0), [samples, setSamples] = useState(128), [width, setWidth] = useState(1920), [fov, setFov] = useState(50), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [showroom, setShowroom] = useState(false), [cameraName, setCameraName] = useState("");
  const api = useRef<ViewportApi | null>(null), container = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState("");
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
  function addDecor(kind: Decor["kind"]) {
    const item = scene.items.find((i) => props.selected.includes(i.id));
    const decor: Decor = { id: crypto.randomUUID(), roomId: room.id, kind, x: item ? item.x + item.w / 2 : target[0] * 1000, y: item ? item.y + item.d / 2 : target[2] * 1000, z: kind === "pendant" ? room.height - 850 : item ? item.z + item.h : 0, rotation: 0, scale: 1 };
    onChange({ ...scene, decor: [...scene.decor, decor] }); props.onSelect(decor.id);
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
  return <div ref={container} className={showroom ? "fixed inset-0 z-50 bg-background" : "min-w-0"}>
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-2">
      <span className="mr-auto text-sm font-medium">{room.name} <span className="text-muted-foreground">/ {rendering ? `Render · ${progress}/${samples} samples` : "Live 3D"}</span></span>
      <Button size="icon" variant="ghost" title="Save viewpoint" aria-label="Save viewpoint" disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success("Viewpoint saved"); } }}><Camera /></Button>
      <Button size="icon" variant="ghost" title="Download current image" aria-label="Download current image" disabled={!ready || busy} onClick={() => void capture(false)}><Download /></Button>
      <Button size="icon" variant="ghost" title="Showroom" aria-label="Showroom" onClick={() => { if (showroom) { setShowroom(false); if (document.fullscreenElement) void document.exitFullscreen(); } else { setShowroom(true); void container.current?.requestFullscreen().catch(() => undefined); } }}>{showroom ? <X /> : <Expand />}</Button>
    </div>
    <div className={showroom ? "h-[calc(100dvh-54px)]" : "grid min-w-0 lg:grid-cols-[minmax(0,1fr)_220px]"}>
      <div className={showroom ? "relative h-full" : "relative h-[600px] min-w-0 lg:h-[calc(100dvh-340px)] lg:min-h-[500px]"} {...(ready ? { "data-scene-ready": "true" } : {})}>
        {palette.sky && <Canvas shadows dpr={[1, 1.5]} gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping }} camera={{ position: [target[0] + Math.max(3, b.width / 1300), 3.8, target[2] + Math.max(4, b.height / 1000)], fov, near: 0.05, far: 100 }} onPointerMissed={() => props.onSelect("")}>
          <RoomScene {...props} scene={draft ?? scene} selected={rendering ? [] : props.selected} urls={urls} palette={{ ...palette, light: temperatureColor(appearance.kelvin) }} editable={!readonly && !rendering} onDraft={(next) => { pending.current = next; setDraft(next); }} onCommit={() => { const next = pending.current; pending.current = null; setDraft(null); if (next) onChange(next); }} />
          <RenderViewport target={target} rendering={rendering} samples={samples} width={width} fov={fov} onApi={onApi} onProgress={setProgress} onError={onError} onReady={onReady} />
        </Canvas>}
        {!ready && <div className="absolute inset-0 flex items-center justify-center bg-card text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Loading room…</div>}
        {rendering && <div className="absolute bottom-4 left-4 right-4 flex items-center gap-3 rounded-md border border-border bg-background p-3"><div className="h-1.5 flex-1 overflow-hidden rounded bg-muted"><div className="h-full bg-accent" style={{ width: `${Math.min(100, progress / samples * 100)}%` }} /></div><span className="text-xs tabular-nums">{progress}/{samples}</span><Button size="sm" variant="outline" onClick={() => setRendering(false)}><Pause />Live view</Button></div>}
      </div>
      {!showroom && <aside className="border-t border-border bg-background p-3 lg:max-h-[calc(100dvh-290px)] lg:overflow-y-auto lg:border-l lg:border-t-0">
        <Tabs defaultValue="room"><TabsList className="w-full"><TabsTrigger value="room">Style</TabsTrigger><TabsTrigger value="decor">Decor</TabsTrigger><TabsTrigger value="render">Render</TabsTrigger></TabsList>
          <TabsContent value="room" className="space-y-4">
            <ColorField label="Wall colour" value={appearance.wallColor} disabled={readonly || rendering} onChange={(wallColor) => patchAppearance({ wallColor })} />
            <ColorField label="Floor colour" value={appearance.floorColor} disabled={readonly || rendering} onChange={(floorColor) => patchAppearance({ floorColor })} />
            <Choice label="Floor finish" value={appearance.floor} values={["wood", "tile"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ floor: v === "tile" ? "tile" : "wood" })} />
            <Choice label="Lighting" value={appearance.lighting} values={["day", "evening", "studio"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ lighting: v === "evening" ? "evening" : v === "studio" ? "studio" : "day" })} />
            <Range label="Brightness" value={appearance.intensity} min={0.2} max={5} step={0.1} disabled={readonly || rendering} onChange={(intensity) => patchAppearance({ intensity })} />
            <Range label="Light temperature (K)" value={appearance.kelvin} min={2200} max={6500} step={100} disabled={readonly || rendering} onChange={(kelvin) => patchAppearance({ kelvin })} />
            <Range label="Sun direction (°)" value={appearance.sunAngle} min={0} max={360} step={5} disabled={readonly || rendering} onChange={(sunAngle) => patchAppearance({ sunAngle })} />
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.underCabinet} onChange={(e) => patchAppearance({ underCabinet: e.target.checked })} />Under-cabinet lights</Label>
            <Label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={readonly || rendering} checked={appearance.cutaway} onChange={(e) => patchAppearance({ cutaway: e.target.checked })} />Cutaway walls</Label>
            <Range label="Camera field of view" value={fov} min={25} max={85} step={1} disabled={rendering} onChange={setFov} />
          </TabsContent>
          <TabsContent value="decor" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">{(["plant", "vase", "glass", "bowl", "pendant"] as const).map((kind) => <Button key={kind} size="sm" variant="outline" className="capitalize" disabled={readonly || rendering} onClick={() => addDecor(kind)}><Plus className="size-3" />{kind}</Button>)}</div>
            {selectedDecor && <div className="space-y-3 border-t border-border pt-3"><h3 className="text-sm capitalize">{selectedDecor.kind}</h3>{(["x", "y", "z", "rotation", "scale"] as const).map((key) => <div key={key}><Label className="text-xs">{key === "rotation" ? "Angle (°)" : key === "scale" ? "Scale" : `${key.toUpperCase()} (mm)`}</Label><Input type="number" aria-label={`Decor ${key}`} key={`${selectedDecor.id}-${key}-${selectedDecor[key]}`} defaultValue={selectedDecor[key]} step={key === "scale" ? 0.1 : 10} disabled={readonly || rendering} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && (key !== "z" || value >= 0) && (key !== "scale" || value >= 0.05 && value <= 5)) editDecor({ [key]: value }); }} /></div>)}<Button variant="outline" size="sm" disabled={readonly || rendering} onClick={() => onChange({ ...scene, decor: scene.decor.filter((d) => d.id !== selectedDecor.id) })}><Trash2 />Remove</Button></div>}
            {scene.decor.filter((d) => d.roomId === room.id).map((d, i) => <Button key={d.id} size="sm" variant={props.selected.includes(d.id) ? "secondary" : "ghost"} className="w-full justify-start capitalize" onClick={() => props.onSelect(d.id)}>{d.kind} {i + 1}</Button>)}
          </TabsContent>
          <TabsContent value="render" className="space-y-3">
            <Choice label="Image width" value={String(width)} values={["1280", "1920", "3840"]} disabled={rendering} onChange={(v) => setWidth(Number(v))} />
            <Choice label="Samples" value={String(samples)} values={["32", "128", "256", "512"]} disabled={rendering} onChange={(v) => setSamples(Number(v))} />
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