import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping } from "three";
import { ArrowLeft, Box, Camera, Copy, DoorClosed, DoorOpen, Download, Expand, Image, Layers, Loader2, Move, Pause, Play, Plus, RotateCcw, RotateCw, Ruler, ScanLine, Scissors, SlidersHorizontal, Trash2, X, ZoomIn, ZoomOut, Maximize } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { uploadProjectFile } from "@/lib/projects";
import type { Material } from "@/lib/library";
import { appearanceSchema, type Scene, type Room, type Decor } from "@/lib/planner/model";
import { alignItemAnchor, bounds, canAttachItem, edgeGap, footprint, itemAttachment, itemCenter, resolveItemAttachments, resizeEdge, resizePlaced, surfaceHeight, syncItemAttachments, type Edge } from "@/lib/planner/geometry";
import { DECOR, DECOR_CATEGORIES, decorEntry, type DecorCategory } from "@/lib/planner/decor";
import { RoomScene, type SurfacePalette } from "./RoomScene";
import { buildCabinet, cabinetName, deriveConfig, type Mover, type Part } from "@/lib/planner/cabinet";
import { openKeys } from "@/lib/planner/cabinet-item";
import { RenderViewport, type CameraView, type ViewportApi, type ViewPreset } from "./RenderViewport";

type Props = { scene: Scene; room: Room; materials: Material[]; projectId: string; orgId: string; selected: string[]; readonly: boolean; onChange: (scene: Scene) => void; onSelect: (id: string, add?: boolean) => void; onDropItem: (id: string, p: { x: number; y: number }) => void; onCountertop: (mode: "auto" | "piece") => void; onRotate: (deg: number) => void; onDuplicate: () => void; onRemove: () => void; /** Switch the project workspace to the build inspector. */ onMoveMode?: () => void; /** Doors and drawers standing open. */ open: string[]; onOpen: (next: string[]) => void; panel?: "build" | "room" | "decor" | "render" | null };
type MoveStep = "idle" | "choose-item" | "choose-method" | "choose-reference" | "grab" | "target" | "offset";
export function RoomStudio(props: Props) {
  const { scene, room, readonly, onChange, onMoveMode } = props;
  const selectedKey = props.selected.join(",");
  const [urls, setUrls] = useState<Record<string, string>>({}), [renderUrls, setRenderUrls] = useState<Record<string, string>>({});
  const [rendering, setRendering] = useState(false), [progress, setProgress] = useState(0), [samples, setSamples] = useState(256), [width, setWidth] = useState(1920), [fov, setFov] = useState(50), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [showroom, setShowroom] = useState(false), [cameraName, setCameraName] = useState("");
  const [tab, setTab] = useState("build"); const panel = props.panel === undefined ? tab : props.panel;
  const [moveStep, setMoveStep] = useState<MoveStep>("idle"), [moveMethod, setMoveMethod] = useState<"manual" | "reference">("manual");
  const [moveItemId, setMoveItemId] = useState<string | null>(null), [moveReferenceId, setMoveReferenceId] = useState<string | null>(null);
  const [moveGrabPoint, setMoveGrabPoint] = useState<[number, number, number] | null>(null), [pendingMoveItem, setPendingMoveItem] = useState<Scene["items"][number] | null>(null);
  const [moveOffset, setMoveOffset] = useState<[number, number, number]>([0, 0, 0]);
  const [moveDistanceMode, setMoveDistanceMode] = useState(false), [moveEdgeAxis, setMoveEdgeAxis] = useState<"x" | "y" | "z">("x"), [moveEdgeSign, setMoveEdgeSign] = useState<1 | -1>(1), [moveEdgeDistance, setMoveEdgeDistance] = useState(0);
  const api = useRef<ViewportApi | null>(null), container = useRef<HTMLDivElement>(null), inspector = useRef<HTMLElement>(null);
  const savedCamera = useRef<CameraView | null>(null);
  const [isolatedItemId, setIsolatedItemId] = useState<string | null>(null), [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewPreset>("3d");
  const [projection, setProjection] = useState<"perspective" | "parallel">("perspective"), [wireframeMode, setWireframeMode] = useState(false);
  const [sectionEnabled, setSectionEnabled] = useState(false), [sectionAxis, setSectionAxis] = useState<"x" | "y" | "z">("x"), [sectionFraction, setSectionFraction] = useState(0.5), [sectionFlip, setSectionFlip] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [sectionView, setSectionView] = useState(false);
  const [measureMode, setMeasureMode] = useState(false), [measurePoints, setMeasurePoints] = useState<[number, number, number][]>([]);
  const [measurements, setMeasurements] = useState<[[number, number, number], [number, number, number]][]>([]), [measureChain, setMeasureChain] = useState(false);
  const [measureHoverPoints, setMeasureHoverPoints] = useState<[number, number, number][]>([]), [measureDepthIndex, setMeasureDepthIndex] = useState(0);
  const [axisLocks, setAxisLocks] = useState({ x: false, y: false, z: false });
  const [renderError, setRenderError] = useState(""), [category, setCategory] = useState<DecorCategory>("Plants");
  const [draft, setDraft] = useState<Scene | null>(null), pending = useRef<Scene | null>(null);
  const lastMeasureCursor = useRef<[number, number] | null>(null);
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
  useEffect(() => {
    if (!measureMode && moveStep !== "grab" && moveStep !== "target") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.code !== "Space" || event.repeat || (target instanceof HTMLElement && target.isContentEditable) || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || measureHoverPoints.length < 2) return;
      event.preventDefault();
      setMeasureDepthIndex((current) => Math.min(current + 1, measureHoverPoints.length - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [measureMode, measureHoverPoints.length, moveStep]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.key.toLowerCase() !== "m" || event.repeat || event.ctrlKey || event.metaKey || event.altKey || readonly || rendering || measureMode || moveStep !== "idle" || (target instanceof HTMLElement && target.isContentEditable) || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      event.preventDefault();
      onMoveMode?.();
      const selectedItem = props.selected.length === 1 ? scene.items.find((item) => item.id === props.selected[0] && !item.locked) : undefined;
      setMoveItemId(selectedItem?.id ?? null);
      setMoveReferenceId(null); setMoveGrabPoint(null); setPendingMoveItem(null); setMoveOffset([0, 0, 0]);
      setMoveStep(selectedItem ? "choose-method" : "choose-item");
      requestAnimationFrame(() => inspector.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [measureMode, moveStep, onMoveMode, props.selected, readonly, rendering, scene.items]);
  useEffect(() => { if (moveStep === "idle") setMoveReferenceId(null); }, [moveStep, selectedKey]);
  const b = bounds(room);
  const movingItem = scene.items.find((item) => item.id === moveItemId);
  const sectionDomain: [number, number] = sectionAxis === "x" ? [b.x, b.x + b.width] : sectionAxis === "y" ? [0, room.height] : [b.y, b.y + b.height];
  const sectionPosition = Math.round(sectionDomain[0] + (sectionDomain[1] - sectionDomain[0]) * sectionFraction);
  const moveTargetPoints = useMemo<[number, number, number][]>(() => {
    if (moveStep === "grab") {
      const moving = scene.items.find((item) => item.id === moveItemId);
      if (!moving) return [];
      const xs = [0, moving.w], ys = [0, moving.h], zs = [0, moving.d];
      const corners = xs.flatMap((x) => ys.flatMap((y) => zs.map((z) => [x, y, z] as [number, number, number])));
      const midpoints = [
        ...ys.flatMap((y) => zs.map((z) => [moving.w / 2, y, z] as [number, number, number])),
        ...xs.flatMap((x) => zs.map((z) => [x, moving.h / 2, z] as [number, number, number])),
        ...xs.flatMap((x) => ys.map((y) => [x, y, moving.d / 2] as [number, number, number])),
      ];
      const angle = moving.rotation * Math.PI / 180, points = moveDistanceMode ? corners : [...corners, ...midpoints];
      return points.map(([x, y, z]) => [(moving.x + x * Math.cos(angle) - z * Math.sin(angle)) / 1000, (moving.z + y) / 1000, (moving.y + x * Math.sin(angle) + z * Math.cos(angle)) / 1000]);
    }
    if (moveStep !== "target") return [];
    if (moveMethod === "reference") {
      const reference = scene.items.find((item) => item.id === moveReferenceId);
      if (!reference) return [];
      const corners = footprint(reference), points = [...corners, ...corners.map((corner, index) => {
        const next = corners[(index + 1) % corners.length]!;
        return { x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 };
      })];
      return points.flatMap((point) => [reference.z, reference.z + reference.h].map((height) => [point.x / 1000, height / 1000, point.y / 1000] as [number, number, number]));
    }
    const edges = room.walls.length > 0
      ? room.walls.map((wall) => [wall.a, wall.b] as const)
      : [[{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }], [{ x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }], [{ x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }], [{ x: b.x, y: b.y + b.height }, { x: b.x, y: b.y }]] as const;
    const points = edges.flatMap(([a, end]) => [a, { x: (a.x + end.x) / 2, y: (a.y + end.y) / 2 }]);
    const unique = [...new Map(points.map((point) => [`${point.x},${point.y}`, point])).values()];
    return unique.flatMap((point) => [0, room.height].map((height) => [point.x / 1000, height / 1000, point.y / 1000] as [number, number, number]));
  }, [b.height, b.width, b.x, b.y, moveDistanceMode, moveItemId, moveMethod, moveReferenceId, moveStep, room.height, room.walls, scene.items]);
  const target = useMemo<[number, number, number]>(() => [(b.x + b.width / 2) / 1000, 0.8, (b.y + b.height / 2) / 1000], [b.x, b.y, b.width, b.height]);
  const appearance = scene.appearance;
  const patchAppearance = (patch: Partial<Scene["appearance"]>) => onChange({ ...scene, appearance: { ...appearance, ...patch } });
  const onApi = useCallback((value: ViewportApi | null) => { api.current = value; }, []);
  const onError = useCallback((message: string) => { setRendering(false); setRenderError(message); toast.error(`Render stopped: ${message}`); }, []);
  const onReady = useCallback(() => setReady(true), []);
  const selectedItem = props.selected.length === 1 ? scene.items.find((i) => props.selected.includes(i.id)) : undefined;
  const selectionLocked = scene.items.some((i) => props.selected.includes(i.id) && i.locked);
  const isolatedItem = isolatedItemId ? scene.items.find((i) => i.id === isolatedItemId) : undefined;
  const componentParts = useMemo(() => {
    if (!selectedItem || selectedItem.snapshot.mount === "worktop" || selectedItem.w < 100 || selectedItem.h < 120 || selectedItem.d < 100) return [] as Part[];
    const config = selectedItem.config ?? deriveConfig(selectedItem.snapshot, { w: selectedItem.w, h: selectedItem.h, d: selectedItem.d });
    const built = buildCabinet(config, { w: selectedItem.w, h: selectedItem.h, d: selectedItem.d }, { mount: selectedItem.snapshot.mount === "wall" ? "wall" : selectedItem.snapshot.mount === "tall" ? "tall" : "floor", handle: scene.models.find((m) => m.id === selectedItem.modelId)?.handle ?? "bar", style: scene.models.find((m) => m.id === selectedItem.modelId)?.style ?? "flat", z: selectedItem.z });
    const flatten = (movers: Mover[]): Part[] => movers.flatMap((m) => [...m.parts, ...flatten(m.children)]);
    return [...built.parts, ...flatten(built.movers)];
  }, [selectedItem, scene.models]);
  const selectedPart = componentParts.find((p) => p.id === selectedPartId);
  useEffect(() => {
    if (!isolatedItemId || !isolatedItem) return;
    api.current?.frame([(isolatedItem.x + isolatedItem.w / 2) / 1000, (isolatedItem.z + isolatedItem.h / 2) / 1000, (isolatedItem.y + isolatedItem.d / 2) / 1000], [isolatedItem.w / 1000, isolatedItem.h / 1000, isolatedItem.d / 1000]);
  }, [isolatedItemId, isolatedItem?.x, isolatedItem?.y, isolatedItem?.z, isolatedItem?.w, isolatedItem?.h, isolatedItem?.d]);
  function addDecor(kind: string, p?: { x: number; y: number }) {
    const entry = decorEntry(kind), item = scene.items.find((i) => props.selected.includes(i.id));
    const at = p ?? (item ? itemCenter(item) : { x: target[0] * 1000, y: target[2] * 1000 });
    const z = entry?.hang ? room.height : entry?.wall ? 1500 : surfaceHeight(at, scene.items, room.id);
    const decor: Decor = { id: crypto.randomUUID(), roomId: room.id, kind, x: Math.round(at.x), y: Math.round(at.y), z, rotation: 0, scale: 1 };
    onChange({ ...scene, decor: [...scene.decor, decor] }); props.onSelect(decor.id);
  }
  const editItem = (next: Scene["items"][number]) => onChange({ ...scene, items: scene.items.map((i) => (i.id === next.id ? next : i)) });
  const isolate = (id: string) => {
    if (!isolatedItemId) savedCamera.current = api.current?.camera() ?? null;
    setSelectedPartId(null); setExploded(false); setSectionView(false); setMeasureMode(false); setMeasurePoints([]); props.onSelect(id); setIsolatedItemId(id);
  };
  const leaveIsolation = () => {
    setSelectedPartId(null); setExploded(false); setSectionView(false); setMeasureMode(false); setMeasurePoints([]); setIsolatedItemId(null);
    const view = savedCamera.current; savedCamera.current = null;
    if (view) requestAnimationFrame(() => api.current?.restore(view));
  };
  const finishMoveWorkflow = () => {
    setMoveStep("idle"); setMoveItemId(null); setMoveReferenceId(null); setMoveGrabPoint(null); setPendingMoveItem(null); setMoveOffset([0, 0, 0]);
    setMeasureHoverPoints([]); setMeasureDepthIndex(0); setMoveDistanceMode(false); setMoveEdgeDistance(0);
  };
  const cancelMoveWorkflow = () => { if (isolatedItemId) leaveIsolation(); pending.current = null; setDraft(null); finishMoveWorkflow(); };
  const startMoveWorkflow = () => {
    if (readonly || rendering) return;
    const item = selectedItem && !selectedItem.locked ? selectedItem : undefined;
    onMoveMode?.(); setMoveItemId(item?.id ?? null); setMoveReferenceId(null); setMoveGrabPoint(null); setPendingMoveItem(null); setMoveOffset([0, 0, 0]);
    setMoveStep(item ? "choose-method" : "choose-item");
  };
  const beginGrabPick = (itemId: string) => {
    setMoveItemId(itemId); setMoveGrabPoint(null); setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureDepthIndex(0); setMoveDistanceMode(false); setMoveEdgeDistance(0); setMoveEdgeAxis("x"); setMoveEdgeSign(1);
    setMoveStep("grab"); isolate(itemId);
  };
  const chooseMoveMethod = (method: "manual" | "reference") => {
    setMoveMethod(method);
    if (method === "manual") { setMoveReferenceId(null); if (moveItemId) beginGrabPick(moveItemId); }
    else setMoveStep("choose-reference");
  };
  const chooseMoveReference = (referenceId: string) => {
    setMoveReferenceId(referenceId);
    if (moveItemId) beginGrabPick(moveItemId);
  };
  const selectMoveCabinet = (itemId: string) => {
    if (moveStep === "choose-item") {
      const item = scene.items.find((candidate) => candidate.id === itemId && candidate.roomId === room.id && !candidate.hidden && !candidate.locked);
      if (!item) return;
      setMoveItemId(item.id); props.onSelect(item.id); setMoveStep("choose-method");
    } else if (moveStep === "choose-reference" && moveItemId && itemId !== moveItemId && canAttachItem(scene.items, moveItemId, itemId)) chooseMoveReference(itemId);
  };
  const receiveMoveGrabPoint = (point: [number, number, number]) => {
    const moving = scene.items.find((item) => item.id === moveItemId), snapPoint = measureHoverPoints[measureDepthIndex] ?? point;
    if (!moving) return;
    if (moveDistanceMode) {
      const angle = moving.rotation * Math.PI / 180, distance = moveEdgeDistance * moveEdgeSign / 1000, adjusted = [...snapPoint] as [number, number, number];
      if (moveEdgeAxis === "x") { adjusted[0] += distance * Math.cos(angle); adjusted[2] += distance * Math.sin(angle); }
      else if (moveEdgeAxis === "y") adjusted[1] += distance;
      else { adjusted[0] -= distance * Math.sin(angle); adjusted[2] += distance * Math.cos(angle); }
      setMoveGrabPoint(adjusted);
    } else setMoveGrabPoint(snapPoint);
    leaveIsolation(); setMoveStep("target"); setMeasureHoverPoints([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null;
  };
  const receiveMoveTargetPoint = () => {
    const moving = scene.items.find((item) => item.id === moveItemId), point = measureHoverPoints[measureDepthIndex];
    if (!moving || !moveGrabPoint || !point) return;
    const positioned = alignItemAnchor(moving, moveGrabPoint, point);
    if (moveMethod === "manual") {
      props.onChange({ ...scene, items: scene.items.map((item) => item.id === moving.id ? positioned : item) });
      props.onSelect(moving.id); finishMoveWorkflow(); return;
    }
    const reference = scene.items.find((item) => item.id === moveReferenceId);
    if (!reference || !canAttachItem(scene.items, moving.id, reference.id)) return;
    setPendingMoveItem({ ...positioned, attachedTo: itemAttachment(positioned, reference) });
    setMoveOffset([0, 0, 0]); setMoveStep("offset");
  };
  const setMoveOffsetValue = (axis: 0 | 1 | 2, value: number) => {
    if (!Number.isFinite(value)) return;
    setMoveOffset((current) => { const next = [...current] as [number, number, number]; next[axis] = value; return next; });
  };
  const finishReferenceMove = () => {
    const pendingItem = pendingMoveItem, attachment = pendingItem?.attachedTo;
    if (!pendingItem || !attachment) return;
    const attachedTo = { ...attachment, offset: attachment.offset.map((value, axis) => value + moveOffset[axis]!) as [number, number, number] };
    props.onChange({ ...scene, items: scene.items.map((item) => item.id === pendingItem.id ? { ...pendingItem, attachedTo } : item) });
    props.onSelect(pendingItem.id); finishMoveWorkflow();
  };
  const editComponent = (patch: Partial<Pick<Part, "pos" | "size" | "ry" | "color">>) => {
    if (!selectedItem || selectedItem.locked || !selectedPart) return;
    const config = selectedItem.config ?? deriveConfig(selectedItem.snapshot, { w: selectedItem.w, h: selectedItem.h, d: selectedItem.d });
    const previous = config.partOverrides[selectedPart.id] ?? {};
    const parent = previous.attachment && componentParts.find((p) => p.id === previous.attachment?.parentPartId);
    const next = patch.pos && previous.attachment && parent ? { ...patch, attachment: { ...previous.attachment, offset: [patch.pos[0] - parent.pos[0], patch.pos[1] - parent.pos[1], patch.pos[2] - parent.pos[2]] as [number, number, number] } } : patch;
    editItem({ ...selectedItem, config: { ...config, partOverrides: { ...config.partOverrides, [selectedPart.id]: { ...previous, ...next } } } });
  };
  const resetComponentFinish = () => {
    if (!selectedItem || selectedItem.locked || !selectedPart) return;
    const config = selectedItem.config ?? deriveConfig(selectedItem.snapshot, { w: selectedItem.w, h: selectedItem.h, d: selectedItem.d }), previous = { ...(config.partOverrides[selectedPart.id] ?? {}) };
    delete previous.color;
    editItem({ ...selectedItem, config: { ...config, partOverrides: { ...config.partOverrides, [selectedPart.id]: previous } } });
  };
  const setComponentAttachment = (parentPartId: string | null, offset?: [number, number, number]) => {
    if (!selectedItem || selectedItem.locked || !selectedPart) return;
    const config = selectedItem.config ?? deriveConfig(selectedItem.snapshot, { w: selectedItem.w, h: selectedItem.h, d: selectedItem.d }), previous = config.partOverrides[selectedPart.id] ?? {};
    if (!parentPartId) {
      const kept = { ...previous }; delete kept.attachment;
      editItem({ ...selectedItem, config: { ...config, partOverrides: { ...config.partOverrides, [selectedPart.id]: { ...kept, pos: selectedPart.pos } } } });
      return;
    }
    const parent = componentParts.find((p) => p.id === parentPartId); if (!parent) return;
    editItem({ ...selectedItem, config: { ...config, partOverrides: { ...config.partOverrides, [selectedPart.id]: { ...previous, attachment: { parentPartId, offset: offset ?? [selectedPart.pos[0] - parent.pos[0], selectedPart.pos[1] - parent.pos[1], selectedPart.pos[2] - parent.pos[2]] } } } } });
  };
  const moveComponent = (cabinetId: string, partId: string, pos: [number, number, number]) => {
    const source = draft ?? scene, item = source.items.find((i) => i.id === cabinetId);
    if (!item) return;
    const config = item.config ?? deriveConfig(item.snapshot, { w: item.w, h: item.h, d: item.d }), previous = config.partOverrides[partId] ?? {}, parent = previous.attachment && componentParts.find((p) => p.id === previous.attachment?.parentPartId);
    const override = parent && previous.attachment ? { ...previous, attachment: { ...previous.attachment, offset: [pos[0] - parent.pos[0], pos[1] - parent.pos[1], pos[2] - parent.pos[2]] as [number, number, number] } } : { ...previous, pos };
    const next = { ...source, items: source.items.map((i) => i.id === cabinetId ? { ...i, config: { ...config, partOverrides: { ...config.partOverrides, [partId]: override } } } : i) };
    pending.current = next; setDraft(next);
  };
  const commitDraft = () => { const next = pending.current; pending.current = null; setDraft(null); if (next) onChange(next); };
  const previewScene = useMemo(() => {
    const current = draft ?? scene;
    if (moveStep === "offset" && pendingMoveItem?.attachedTo) {
      const attachment = pendingMoveItem.attachedTo;
      const attachedTo = { ...attachment, offset: attachment.offset.map((value, axis) => value + moveOffset[axis]!) as [number, number, number] };
      return { ...current, items: resolveItemAttachments(current.items.map((item) => item.id === pendingMoveItem.id ? { ...pendingMoveItem, attachedTo } : item)) };
    }
    return { ...current, items: resolveItemAttachments(current.items) };
  }, [draft, moveOffset, moveStep, pendingMoveItem, scene]);
  const updateMeasureHover = (points: [number, number, number][], cursor: [number, number]) => {
    const snapped = [...new Map(points.map((point) => {
      const key = point.map((coordinate) => Math.round(coordinate * 1000)).join(",");
      return [key, point];
    })).values()].slice(0, 24);
    const previousCursor = lastMeasureCursor.current, moved = !previousCursor || Math.hypot(cursor[0] - previousCursor[0], cursor[1] - previousCursor[1]) > 6;
    lastMeasureCursor.current = cursor;
    const unchanged = snapped.length === measureHoverPoints.length && snapped.every((point, index) => point.every((coordinate, axis) => coordinate === measureHoverPoints[index]?.[axis]));
    if (unchanged) { if (moved) setMeasureDepthIndex(0); return; }
    setMeasureDepthIndex((current) => snapped.length ? moved ? 0 : Math.min(current, snapped.length - 1) : 0);
    setMeasureHoverPoints(snapped);
  };
  const addMeasurePoint = (_point: [number, number, number]) => {
    const snapped = measureHoverPoints[measureDepthIndex];
    if (!snapped) return;
    const first = measurePoints[0];
    if (!first) { setMeasurePoints([snapped]); return; }
    if (first.every((v, axis) => v === snapped[axis])) return;
    setMeasurements((list) => [...list, [first, snapped] as [[number, number, number], [number, number, number]]].slice(-40));
    setMeasurePoints(measureChain ? [snapped] : []);
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const el = event.target;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape" && measureMode) setMeasurePoints([]);
      else if (event.key === "+" || event.key === "=") api.current?.zoom(0.75);
      else if (event.key === "-") api.current?.zoom(1 / 0.75);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [measureMode]);
  const editPlacement = (key: "x" | "y" | "z" | "w" | "h" | "d" | "rotation", value: number) => {
    if (!selectedItem || selectedItem.locked || !Number.isFinite(value)) return;
    if (key === "w") { if (value > 0) editItem({ ...selectedItem, w: Math.round(value) }); }
    else if (key === "d") { if (value > 0) editItem({ ...selectedItem, d: Math.round(value) }); }
    else if (key === "h") { if (value > 0) editItem({ ...selectedItem, h: Math.round(value) }); }
    else if (key === "z") { if (value >= 0) editItem({ ...selectedItem, z: Math.round(value) }); }
    else if (key === "rotation") editItem({ ...selectedItem, rotation: value });
    else editItem({ ...selectedItem, [key]: Math.round(value) });
  };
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
  const openSelected = () => { if (selectedItem) props.onOpen([...new Set([...props.open, ...openKeys([selectedItem], scene.models)])]); };
  const closeSelected = () => { if (selectedItem) props.onOpen(props.open.filter((key) => !key.startsWith(`${selectedItem.id}:`))); };
  const showProperties = () => { onMoveMode?.(); requestAnimationFrame(() => inspector.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); };
  const editDecor = (patch: Partial<Decor>) => { if (selectedDecor) onChange({ ...scene, decor: scene.decor.map((d) => d.id === selectedDecor.id ? { ...d, ...patch } : d) }); };
  const changeView = (value: string) => { const next = value as ViewPreset; setActiveView(next); api.current?.view(next); };
  return <div ref={container} className={showroom ? "fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" : "flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-muted/30"}>
    <header className="relative z-10 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-background/95 px-3 py-2 shadow-sm backdrop-blur md:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {isolatedItemId && <Button size="sm" variant="ghost" className="shrink-0 gap-1.5 px-2" onClick={leaveIsolation}><ArrowLeft className="size-4" /><span className="hidden sm:inline">Kitchen</span></Button>}
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Layers className="size-4" /></div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2"><h1 className="truncate text-sm font-semibold tracking-tight">{isolatedItem ? cabinetName(isolatedItem) : room.name}</h1><span className="hidden text-xs text-muted-foreground sm:inline">/</span><span className="hidden text-xs text-muted-foreground sm:inline">{isolatedItem ? "Cabinet editor" : "3D workspace"}</span></div>
          <p className="truncate text-[11px] text-muted-foreground">{rendering ? `Rendering · ${progress} of ${samples} samples` : isolatedItem ? "Edit parts and inspect construction" : "Design, inspect and refine your kitchen"}</p>
        </div>
        <Badge variant="outline" className="ml-1 hidden shrink-0 items-center gap-1.5 border-emerald-600/20 bg-emerald-600/5 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:text-emerald-400"><span className={`size-1.5 rounded-full ${ready ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />{ready ? "Live" : "Loading"}</Badge>
      </div>
      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-border/70 bg-muted/40 p-1">
        <Select value={activeView} disabled={rendering} onValueChange={changeView}>
          <SelectTrigger aria-label="Camera view" className="h-8 w-[132px] border-0 bg-transparent text-xs shadow-none focus:ring-0"><SelectValue placeholder="View" /></SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="3d">Isometric</SelectItem><SelectItem value="front">Front</SelectItem><SelectItem value="back">Back</SelectItem><SelectItem value="left">Left</SelectItem><SelectItem value="right">Right</SelectItem><SelectItem value="top">Top</SelectItem><SelectItem value="bottom">Bottom</SelectItem><SelectItem value="inside">Interior</SelectItem>
          </SelectContent>
        </Select>
        <Select value={projection} disabled={rendering} onValueChange={(value) => setProjection(value as "perspective" | "parallel")}>
          <SelectTrigger aria-label="Projection" className="h-8 w-[116px] border-0 bg-transparent text-xs shadow-none focus:ring-0"><SelectValue /></SelectTrigger>
          <SelectContent align="end"><SelectItem value="perspective">Perspective</SelectItem><SelectItem value="parallel">Parallel</SelectItem></SelectContent>
        </Select>
        <span className="hidden h-5 w-px bg-border sm:block" />
        <Button size="sm" variant={wireframeMode ? "secondary" : "ghost"} className="h-8 gap-1.5 px-2 text-xs" title="Show cabinet parts as color-coded wireframe" aria-pressed={wireframeMode} onClick={() => setWireframeMode((value) => !value)}><Box className="size-3.5" /><span>Wireframe</span></Button>
        <Button size="sm" variant={sectionEnabled ? "secondary" : "ghost"} className="h-8 gap-1.5 px-2 text-xs" title="Create a movable cross-section through the room" aria-pressed={sectionEnabled} onClick={() => setSectionEnabled((value) => !value)}><Scissors className="size-3.5" /><span>Section</span></Button>
        {!rendering && <Button size="sm" variant={measureMode ? "secondary" : "ghost"} className="h-9 gap-2 px-3 text-xs font-medium" title="Measure corner to corner. Hover near a corner, press Space for a deeper point, then click." aria-pressed={measureMode} onClick={() => { setMeasureMode(!measureMode); setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null; }}><Ruler className="size-4" /><span>{measureMode ? "Finish measuring" : "Measure corners"}</span></Button>}
        {isolatedItemId && <>
          <Button size="sm" variant={exploded ? "secondary" : "ghost"} className="h-8 px-2 text-xs" title="Separate parts to inspect construction" onClick={() => setExploded(!exploded)}>{exploded ? "Assembled" : "Explode"}</Button>
          <Button size="sm" variant={sectionView ? "secondary" : "ghost"} className="h-8 px-2 text-xs" title="Hide fronts to inspect the interior" onClick={() => setSectionView(!sectionView)}>{sectionView ? "Section on" : "Section"}</Button>
        </>}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button size="icon" variant="ghost" className="size-8" title="Save viewpoint" aria-label="Save viewpoint" disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success("Viewpoint saved"); } }}><Camera className="size-4" /></Button>
        <Button size="icon" variant="ghost" className="size-8" title="Download current image" aria-label="Download current image" disabled={!ready || busy} onClick={() => void capture(false)}><Download className="size-4" /></Button>
        <Button size="icon" variant="ghost" className="size-8" title={showroom ? "Exit full screen" : "Full screen"} aria-label={showroom ? "Exit full screen" : "Full screen"} onClick={() => { if (showroom) { setShowroom(false); if (document.fullscreenElement) void document.exitFullscreen(); } else { setShowroom(true); void container.current?.requestFullscreen().catch(() => undefined); } }}>{showroom ? <X className="size-4" /> : <Expand className="size-4" />}</Button>
      </div>
    </header>
    {props.selected.length > 0 && !showroom && <div className="z-[1] flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-primary/10 bg-primary/[0.035] px-3 py-1.5 md:px-4">
      <div className="flex min-w-0 items-center gap-2"><Badge variant="secondary" className="shrink-0 text-[10px]">{props.selected.length} selected</Badge><span className="truncate text-xs font-medium">{selectedPart?.name ?? (selectedItem ? cabinetName(selectedItem) : selectedDecor ? decorEntry(selectedDecor.kind)?.label ?? selectedDecor.kind : "Selection")}</span>{selectedPart && <span className="hidden text-[11px] text-muted-foreground sm:inline">{selectedPart.size.map((v) => Math.round(v)).join(" × ")} mm</span>}</div>
      {!readonly && <div className="flex items-center gap-0.5">
        <Button size="icon" variant="ghost" className="size-7" title="Show properties" aria-label="Show properties" onClick={() => inspector.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })}><SlidersHorizontal className="size-3.5" /></Button>
        <Button size="icon" variant={moveStep !== "idle" ? "secondary" : "ghost"} className="size-7" title="Start guided move (M)" aria-label="Start guided move" aria-pressed={moveStep !== "idle"} onClick={() => moveStep === "idle" ? startMoveWorkflow() : cancelMoveWorkflow()}><Move className="size-3.5" /></Button>
        {selectedPart ? <span className="px-2 text-[10px] text-muted-foreground">Component settings are in the Inspector</span> : <>
        {selectedItem && !rendering && <>
          <Button size="icon" variant="ghost" className="size-7" title="Open this cabinet" aria-label="Open this cabinet" onClick={() => props.onOpen([...new Set([...props.open, ...openKeys([selectedItem], scene.models)])])}><DoorOpen className="size-3.5" /></Button>
          <Button size="icon" variant="ghost" className="size-7" title="Close this cabinet" aria-label="Close this cabinet" onClick={() => props.onOpen(props.open.filter((key) => !key.startsWith(`${selectedItem.id}:`)))}><DoorClosed className="size-3.5" /></Button>
          {!isolatedItemId && selectedItem.snapshot.mount !== "worktop" && <Button size="icon" variant="ghost" className="size-7" title="Isolate cabinet" aria-label="Isolate cabinet" onClick={() => isolate(selectedItem.id)}><Layers className="size-3.5" /></Button>}
          <span className="mx-1 h-5 w-px bg-border" />
        </>}
        <Button size="icon" variant="ghost" className="size-7" title="Turn left" aria-label="Turn left" disabled={selectionLocked} onClick={() => props.onRotate(-90)}><RotateCcw className="size-3.5" /></Button>
        <Button size="icon" variant="ghost" className="size-7" title="Turn right" aria-label="Turn right" disabled={selectionLocked} onClick={() => props.onRotate(90)}><RotateCw className="size-3.5" /></Button>
        <Button size="icon" variant="ghost" className="size-7" title="Duplicate selection" aria-label="Duplicate selection" disabled={selectionLocked} onClick={props.onDuplicate}><Copy className="size-3.5" /></Button>
        <Button size="icon" variant="ghost" className="size-7 text-destructive hover:text-destructive" title="Delete selection" aria-label="Delete selection" disabled={selectionLocked} onClick={props.onRemove}><Trash2 className="size-3.5" /></Button>
        </>}
      </div>}
    </div>}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:gap-3 lg:p-3">
      <div className={showroom ? "relative min-h-0 min-w-0 flex-1" : "relative min-h-[320px] min-w-0 flex-1 overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm"} {...(ready ? { "data-scene-ready": "true" } : {})} onPointerLeave={() => { setMeasureHoverPoints([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null; }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
        e.preventDefault(); if (readonly || rendering) return;
        const p = api.current?.floorPoint(e.clientX, e.clientY); if (!p) return;
        const id = e.dataTransfer.getData("application/kitchenflow-item"), kind = e.dataTransfer.getData("application/kitchenflow-decor");
        if (id) props.onDropItem(id, p); else if (kind) addDecor(kind, p);
      }}>
        {palette.sky && <div className="absolute inset-0"><Canvas shadows dpr={[1, 2]} gl={{ antialias: true, stencil: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping }} camera={{ position: [target[0] + Math.max(3, b.width / 1300), 3.8, target[2] + Math.max(4, b.height / 1000)], fov, near: 0.05, far: 100 }} onPointerMissed={() => { if (!isolatedItemId) props.onSelect(""); setSelectedPartId(null); }}>
          <RoomScene {...props} scene={previewScene} selected={rendering ? [] : props.selected} urls={urls} palette={{ ...palette, light: temperatureColor(appearance.kelvin) }} editable={!readonly && !rendering} open={props.open} isolatedItemId={isolatedItemId} selectedComponent={selectedPartId} exploded={exploded} sectionView={sectionView} measureMode={measureMode} movePickMode={moveStep === "grab"} moveTargetMode={moveStep === "target"} moveTargetPoints={moveTargetPoints} measurePoints={measurePoints} measurements={measurements} measureHoverPoints={measureHoverPoints} measureDepthIndex={measureDepthIndex} wireframeMode={wireframeMode} parallelView={projection === "parallel"} axisLocks={axisLocks} onMeasurePoint={addMeasurePoint} onMeasureHover={updateMeasureHover} onMoveGrabPoint={receiveMoveGrabPoint} onMoveTargetPoint={receiveMoveTargetPoint} onSelectComponent={(partId) => setSelectedPartId(partId)} onMoveComponent={moveComponent} onCommitComponent={commitDraft} onIsolate={isolate} onOpenSelected={openSelected} onCloseSelected={closeSelected} onShowProperties={showProperties} onToggle={(key) => props.onOpen(props.open.includes(key) ? props.open.filter((o) => o !== key) : [...props.open, key])} onDraft={(next) => { const updated = { ...next, items: syncItemAttachments(scene.items, next.items) }; pending.current = updated; setDraft(updated); }} onCommit={commitDraft} />
          <RenderViewport target={target} rendering={rendering} samples={samples} width={width} fov={fov} projection={projection} section={sectionEnabled ? { axis: sectionAxis, position: sectionPosition / 1000, flip: sectionFlip } : null} measureMode={measureMode} onApi={onApi} onProgress={setProgress} onError={onError} onReady={onReady} />
        </Canvas></div>}
        {isolatedItem && moveStep === "idle" && <div className="absolute left-3 top-3 max-w-[calc(100%-24px)] rounded-xl border border-border/70 bg-background/85 px-3 py-2 text-xs shadow-lg backdrop-blur-md"><span className="font-semibold">Isolated cabinet</span><span className="mx-1.5 text-muted-foreground">·</span><span className="text-muted-foreground">Double-click a part to edit it</span></div>}
        {moveStep !== "idle" && <div className="absolute left-3 top-3 z-20 max-h-[calc(100%-24px)] w-[min(360px,calc(100%-24px))] overflow-y-auto rounded-lg border border-primary/30 bg-background/95 p-3 shadow-xl backdrop-blur" aria-live="polite"><div className="mb-3 flex items-start justify-between gap-3"><div><p className="text-xs font-semibold">Move cabinet</p><p className="mt-0.5 text-[10px] text-muted-foreground">{movingItem ? cabinetName(movingItem) : "Choose a cabinet"}</p></div><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={cancelMoveWorkflow}>Cancel</Button></div>
          {moveStep === "choose-item" && <div className="space-y-1"><p className="text-[11px] font-medium">Select the cabinet in the room</p><p className="text-[10px] leading-relaxed text-muted-foreground">Click the cabinet you want to move.</p></div>}
          {moveStep === "choose-method" && <div className="space-y-2"><p className="text-[11px]">Choose how to place it.</p><div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" size="sm" className="h-auto min-h-12 flex-col gap-1 py-2 text-xs" onClick={() => chooseMoveMethod("manual")}>Manual<span className="text-[9px] font-normal text-muted-foreground">Grab and place freely</span></Button><Button type="button" variant="outline" size="sm" className="h-auto min-h-12 flex-col gap-1 py-2 text-xs" onClick={() => chooseMoveMethod("reference")}>Reference of<span className="text-[9px] font-normal text-muted-foreground">Attach to another cabinet</span></Button></div></div>}
          {moveStep === "choose-reference" && <div className="space-y-1"><p className="text-[11px] font-medium">Select the reference cabinet in the room</p><p className="text-[10px] leading-relaxed text-muted-foreground">Click the cabinet this one will attach to.</p></div>}
          {moveStep === "grab" && <div className="space-y-2"><p className="text-[11px] font-medium">1 · Pick a grab point</p><p className="text-[10px] leading-relaxed text-muted-foreground">The cabinet is isolated. Click a highlighted corner or edge midpoint.</p><div className="grid grid-cols-2 gap-1"><Button type="button" size="sm" variant={!moveDistanceMode ? "secondary" : "outline"} className="h-8 px-2 text-[10px]" onClick={() => setMoveDistanceMode(false)}>Corner / midpoint</Button><Button type="button" size="sm" variant={moveDistanceMode ? "secondary" : "outline"} className="h-8 px-2 text-[10px]" onClick={() => { setMoveDistanceMode(true); setMeasureHoverPoints([]); setMeasureDepthIndex(0); }}>Distance from corner</Button></div>{moveDistanceMode && <><p className="text-[10px] text-muted-foreground">Pick the closest highlighted corner, then set the distance along its edge.</p><div className="grid grid-cols-[1fr_auto_96px] items-center gap-1.5"><Select value={moveEdgeAxis} onValueChange={(value) => setMoveEdgeAxis(value as "x" | "y" | "z")}><SelectTrigger className="h-8 text-[10px]" aria-label="Grab edge axis"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="x">Width · X</SelectItem><SelectItem value="y">Height · Y</SelectItem><SelectItem value="z">Depth · Z</SelectItem></SelectContent></Select><div className="flex gap-0.5"><Button type="button" size="icon" variant={moveEdgeSign < 0 ? "secondary" : "outline"} className="size-8" aria-label="Negative edge direction" onClick={() => setMoveEdgeSign(-1)}>−</Button><Button type="button" size="icon" variant={moveEdgeSign > 0 ? "secondary" : "outline"} className="size-8" aria-label="Positive edge direction" onClick={() => setMoveEdgeSign(1)}>+</Button></div><Input type="number" min={0} step={1} value={moveEdgeDistance} className="h-8 text-right font-mono text-xs" aria-label="Distance from closest corner in millimetres" onChange={(event) => setMoveEdgeDistance(Math.max(0, Number(event.target.value) || 0))} /></div></>}</div>}
          {moveStep === "target" && <div className="space-y-1"><p className="text-[11px] font-medium">2 · Snap the grab point</p><p className="text-[10px] leading-relaxed text-muted-foreground">Return to the room, hover a highlighted corner or line midpoint, then click. Press Space to cycle deeper snap points.</p><p className="font-mono text-[10px] text-primary">{measureHoverPoints[measureDepthIndex] ? formatXYZ(measureHoverPoints[measureDepthIndex]!) : "Move the pointer near a highlighted snap point"}</p></div>}
          {moveStep === "offset" && <div className="space-y-3"><p className="text-[11px] font-medium">3 · Set reference offset</p><p className="text-[10px] text-muted-foreground">Offset from the chosen snap point in the reference cabinet’s local axes.</p><div className="grid grid-cols-3 gap-2">{([0, 1, 2] as const).map((axis) => <div key={axis}><Label className="mb-1 block text-[9px] text-muted-foreground">{(["X", "Y", "Z"] as const)[axis]} · mm</Label><Input type="number" step={1} value={moveOffset[axis]} aria-label={`Reference offset ${(["X", "Y", "Z"] as const)[axis]}`} onChange={(event) => setMoveOffsetValue(axis, Number(event.target.value))} /></div>)}</div><Button type="button" size="sm" className="w-full" onClick={finishReferenceMove}>Finish placement</Button></div>}
        </div>}
        {selectedPart && isolatedItemId && <div className="absolute bottom-14 left-1/2 -translate-x-1/2 rounded-xl border border-primary/20 bg-background/90 px-3 py-2 text-xs font-medium shadow-lg backdrop-blur-md" aria-live="polite">{selectedPart.name}<span className="mx-2 text-muted-foreground">·</span><span className="font-mono text-muted-foreground">{selectedPart.size.map((v) => Math.round(v)).join(" × ")} mm</span></div>}
        {measureMode && <div className="absolute right-3 top-3 flex max-w-[calc(100%-24px)] items-start gap-3 rounded-xl border border-border/70 bg-background/90 px-3 py-2 text-xs shadow-lg backdrop-blur-md"><span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Ruler className="size-3.5" /></span><span className="min-w-0 space-y-1">{measureHoverPoints[measureDepthIndex] ? <><span className="block text-[10px] font-semibold text-primary">{measureHoverPoints.length > 1 ? `CORNER ${measureDepthIndex + 1}/${measureHoverPoints.length} · SPACE: DEEPER` : "CORNER SNAP"}</span><span className="block font-mono text-[10px]">{formatXYZ(measureHoverPoints[measureDepthIndex]!)}</span></> : <span className="block text-[10px] text-muted-foreground">Hover close to a part or layout corner to snap</span>}{measurePoints.length > 0 && <><span className="block text-[10px] text-muted-foreground">MEASURED CORNERS</span>{measurePoints.map((point, index) => <span key={index} className="block font-mono text-[10px]">P{index + 1} {formatXYZ(point)}</span>)}{measurePoints.length === 2 && <><span className="block font-mono text-[10px] text-muted-foreground">{formatDelta(measurePoints[0]!, measurePoints[1]!)}</span><strong className="block font-mono text-sm">STRAIGHT LINE {Math.round(Math.hypot(measurePoints[1]![0] - measurePoints[0]![0], measurePoints[1]![1] - measurePoints[0]![1], measurePoints[1]![2] - measurePoints[0]![2]) * 1000)} mm</strong></>}</>}</span><Button className="h-7 px-2 text-xs" size="sm" variant="ghost" onClick={() => { setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureDepthIndex(0); }}>Clear</Button></div>}
        {sectionEnabled && <div className="absolute bottom-3 right-3 z-10 w-[min(320px,calc(100%-24px))] space-y-3 rounded-lg border border-border/80 bg-background/95 p-3 text-xs shadow-xl backdrop-blur"><div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Scissors className="size-4 text-primary" /><div><p className="font-semibold">Cross section</p><p className="text-[10px] text-muted-foreground">Drag the plane or enter a position</p></div></div><div className="flex shrink-0 items-center gap-1"><Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => setSectionFlip((value) => !value)}>Flip side</Button><Button size="icon" variant="ghost" className="size-7" aria-label="Close cross section" onClick={() => setSectionEnabled(false)}><X className="size-3.5" /></Button></div></div><div className="grid grid-cols-[1fr_104px] items-center gap-2"><Select value={sectionAxis} disabled={rendering} onValueChange={(value) => setSectionAxis(value as "x" | "y" | "z")}><SelectTrigger className="h-8 text-xs" aria-label="Cross-section axis"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="x">Width · X axis</SelectItem><SelectItem value="y">Height · Y axis</SelectItem><SelectItem value="z">Depth · Z axis</SelectItem></SelectContent></Select><Input className="h-8 bg-background text-right font-mono text-xs tabular-nums" aria-label="Cross-section position in millimetres" type="number" min={sectionDomain[0]} max={sectionDomain[1]} step={1} value={sectionPosition} disabled={rendering} onChange={(event) => { if (event.target.value === "") return; const value = Number(event.target.value); if (Number.isFinite(value)) setSectionFraction(Math.max(0, Math.min(1, (value - sectionDomain[0]) / (sectionDomain[1] - sectionDomain[0])))); }} /></div><input className="w-full accent-primary" aria-label="Move cross-section plane" type="range" min={sectionDomain[0]} max={sectionDomain[1]} step={1} value={sectionPosition} disabled={rendering} onChange={(event) => setSectionFraction((Number(event.target.value) - sectionDomain[0]) / (sectionDomain[1] - sectionDomain[0]))} /><p className="text-[10px] text-muted-foreground">Clips one side of the model along {sectionAxis.toUpperCase()}.</p></div>}
        {ready && !measureMode && !rendering && <div className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-3 rounded-xl border border-border/60 bg-background/75 px-3 py-2 text-[10px] text-muted-foreground shadow-sm backdrop-blur-md sm:flex"><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">Drag</kbd> Orbit</span><span className="h-3 w-px bg-border" /><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">Wheel</kbd> Zoom</span><span className="h-3 w-px bg-border" /><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">Middle</kbd> Pan</span></div>}
        {!ready && <div className="absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur-sm"><div className="flex flex-col items-center gap-2 rounded-2xl border border-border/70 bg-card/90 px-6 py-5 text-center shadow-lg"><Loader2 className="size-5 animate-spin text-primary" /><div><p className="text-sm font-medium">Preparing your 3D workspace</p><p className="mt-1 text-xs text-muted-foreground">Loading the room and cabinet details…</p></div></div></div>}
        {ready && !rendering && <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background/90 shadow-sm backdrop-blur-md">
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title="Zoom in (+)" aria-label="Zoom in" onClick={() => api.current?.zoom(0.75)}><ZoomIn /></Button>
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title="Zoom out (-)" aria-label="Zoom out" onClick={() => api.current?.zoom(1 / 0.75)}><ZoomOut /></Button>
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title="Show the whole room" aria-label="Show the whole room" onClick={() => api.current?.frame(target, [b.width / 1000, room.height / 1000, b.height / 1000])}><Maximize /></Button>
        </div>}
        {measureMode && !rendering && <div className="absolute bottom-3 left-3 max-h-[45%] w-64 max-w-[calc(100%-80px)] overflow-y-auto rounded-xl border border-border/70 bg-background/90 p-2 text-xs shadow-lg backdrop-blur-md">
          <div className="mb-1 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Measurements</span><label className="flex cursor-pointer items-center gap-1 text-[10px]"><input type="checkbox" checked={measureChain} onChange={(e) => setMeasureChain(e.target.checked)} />Chain</label></div>
          {measurements.length === 0 && <p className="text-[10px] leading-relaxed text-muted-foreground">Click two points. Every measurement stays in view until you remove it. Esc cancels the started one.</p>}
          {measurements.map((m, index) => <div key={index} className="flex items-center gap-1 border-t border-border/50 py-1"><span className="min-w-0 flex-1"><strong className="block font-mono text-[11px]">{index + 1}. {Math.round(Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]) * 1000)} mm</strong><span className="block truncate font-mono text-[9px] text-muted-foreground">{formatDelta(m[0], m[1])}</span></span><Button size="icon" variant="ghost" className="size-6 shrink-0" aria-label={`Remove measurement ${index + 1}`} onClick={() => setMeasurements((list) => list.filter((_, i) => i !== index))}><X /></Button></div>)}
          {measurements.length > 0 && <div className="mt-1 grid grid-cols-2 gap-1"><Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => { void navigator.clipboard?.writeText(measurements.map((m, i) => `${i + 1}\t${Math.round(Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]) * 1000)} mm\t${formatDelta(m[0], m[1])}`).join("\n")); toast.success("Measurements copied"); }}><Copy />Copy</Button><Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => { setMeasurements([]); setMeasurePoints([]); }}><Trash2 />Clear all</Button></div>}
        </div>}
        {rendering && <div className="absolute bottom-3 left-3 right-3 flex items-center gap-3 rounded-xl border border-border/70 bg-background/90 p-3 shadow-lg backdrop-blur-md"><div className="min-w-0 flex-1"><div className="mb-1.5 flex items-center justify-between text-[11px]"><span className="font-medium">Rendering preview</span><span className="font-mono text-muted-foreground">{progress} / {samples}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.min(100, progress / samples * 100)}%` }} /></div></div><Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setRendering(false)}><Pause className="size-3.5" />Live view</Button></div>}
      </div>
          {!showroom && panel && <aside ref={inspector} className="order-first max-h-[40dvh] w-full shrink-0 overflow-y-auto rounded-2xl border border-border/70 bg-background/95 p-3 shadow-sm lg:max-h-none lg:w-[320px] lg:p-4">
        <div className="mb-3 flex items-center justify-between px-1"><div><p className="text-sm font-semibold tracking-tight">Inspector</p><p className="text-[11px] text-muted-foreground">{selectedItem ? cabinetName(selectedItem) : selectedDecor ? decorEntry(selectedDecor.kind)?.label ?? selectedDecor.kind : "Room and selection"}</p></div>{readonly ? <Badge variant="outline" className="text-[9px]">Read only</Badge> : <span className="text-[10px] text-muted-foreground">MM · DEG</span>}</div>
        <Tabs value={panel} onValueChange={setTab}>{props.panel === undefined && <TabsList className="grid h-9 w-full grid-cols-4 rounded-xl bg-muted/60 p-1"><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="build">Build</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="room">Style</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="decor">Decor</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="render">Render</TabsTrigger></TabsList>}
          <TabsContent value="build" className="mt-3 space-y-3">
            <div className="rounded-xl border border-primary/10 bg-primary/[0.035] p-3"><div className="mb-1.5 flex items-center gap-2 text-xs font-semibold"><span className="flex size-6 items-center justify-center rounded-lg bg-primary/10 text-primary"><Layers className="size-3.5" /></span>Navigate the model</div><p className="text-[11px] leading-relaxed text-muted-foreground">Click to select. Drag a selected cabinet to move it. Drag empty space to orbit, scroll to zoom and use the middle mouse button to pan. Double-click a cabinet to edit its parts.</p></div>
            {!isolatedItemId && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">Doors & drawers</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Preview moving parts in the room</p></div>
              <div className="grid grid-cols-2 gap-2"><Button size="sm" variant="outline" className="h-8 text-xs" disabled={rendering} title="Open every door and drawer" onClick={() => props.onOpen(openKeys(scene.items.filter((i) => i.roomId === room.id), scene.models))}><DoorOpen className="size-3.5" />Open all</Button><Button size="sm" variant="outline" className="h-8 text-xs" disabled={rendering} title="Close every door and drawer" onClick={() => props.onOpen([])}><DoorClosed className="size-3.5" />Close all</Button></div>
            </div>}
            {!isolatedItemId && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">Countertops</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Create and refine worktop surfaces</p></div>
              <Button className="w-full" size="sm" disabled={readonly || rendering} onClick={() => props.onCountertop("auto")}><ScanLine />Detect surfaces</Button>
              <Button className="w-full" size="sm" variant="outline" disabled={readonly || rendering} onClick={() => props.onCountertop("piece")}><Plus />Add a piece</Button>
              <p className="text-[10px] leading-relaxed text-muted-foreground">Corners join into L or U shapes. Select a piece to refine its edges.</p>
            </div>}
            {!isolatedItemId && scene.items.some((i) => i.roomId === room.id && i.hidden) && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">Hidden cabinets</h3>{scene.items.filter((i) => i.roomId === room.id && i.hidden).map((item) => <Button key={item.id} size="sm" variant="outline" className="h-8 w-full justify-start text-xs" onClick={() => props.onSelect(item.id)}>{cabinetName(item)} · Show</Button>)}</div>}
            {selectedItem && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-xs font-semibold">{cabinetName(selectedItem)}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{selectedItem.snapshot.mount} cabinet · dimensions in mm</p></div><Badge variant="outline" className="shrink-0 text-[9px]">Selected</Badge></div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg bg-muted/35 px-2.5 py-2"><Label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={!selectedItem.hidden} disabled={readonly || rendering} onChange={(e) => editItem({ ...selectedItem, hidden: !e.target.checked })} />Visible</Label><Label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={!!selectedItem.locked} disabled={readonly || rendering} onChange={(e) => editItem({ ...selectedItem, locked: e.target.checked })} />Lock object</Label></div>
              <div className="flex items-center justify-between rounded-lg bg-muted/35 px-2.5 py-2 text-[11px]"><span className="text-muted-foreground">Lock movement axis</span><div className="flex gap-2">{(["x", "y", "z"] as const).map((axis) => <Label key={axis} className="flex items-center gap-1"><input type="checkbox" aria-label={`Lock ${axis.toUpperCase()} axis`} checked={axisLocks[axis]} disabled={readonly || rendering || !!selectedItem.locked} onChange={(e) => setAxisLocks((current) => ({ ...current, [axis]: e.target.checked }))} />{axis.toUpperCase()}</Label>)}</div></div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-2">{([["x", "X position"], ["y", "Y position"], ["z", "Floor height"], ["w", "Width"], ["h", "Height"], ["d", "Depth"], ["rotation", "Rotation"]] as const).map(([key, label]) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{label} <span className="text-[9px]">{key === "rotation" ? "°" : "mm"}</span></Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={label} key={`${selectedItem.id}-${key}-${selectedItem[key]}`} defaultValue={selectedItem[key]} step={key === "rotation" || key === "x" || key === "y" || key === "z" ? 1 : 10} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && value !== selectedItem[key]) editPlacement(key, value); }} /></div>)}</div>
              {isolatedItemId === selectedItem.id && <div className="space-y-2 rounded-xl border border-border/70 bg-muted/15 p-2.5">
                <div className="flex items-center justify-between"><h4 className="flex items-center gap-2 text-xs font-semibold"><Layers className="size-3.5 text-primary" />Cabinet components</h4><span className="text-[10px] text-muted-foreground">{componentParts.length} parts</span></div>
                <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-border/60 bg-background p-1">
                  {componentParts.map((part) => <button key={part.id} type="button" className={`flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-muted ${selectedPartId === part.id ? "bg-primary/10 font-medium text-primary ring-1 ring-inset ring-primary/15" : ""}`} onClick={() => setSelectedPartId(part.id)}><span className="truncate">{part.name}</span><span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] capitalize text-muted-foreground">{part.role}</span></button>)}
                </div>
                {selectedPart && <div className="space-y-3 rounded-xl border border-primary/15 bg-background p-3 shadow-sm">
                  <div><h4 className="text-xs font-semibold">{selectedPart.name}</h4><p className="mt-0.5 text-[10px] capitalize text-muted-foreground">{selectedPart.role} · cabinet-local coordinates</p></div>
                  <div className="grid grid-cols-3 gap-1.5">{(["pos", "size"] as const).flatMap((kind) => ([0, 1, 2] as const).map((axis) => {
                    const labels = kind === "pos" ? ["X", "Y", "Z"] : ["Width", "Height", "Depth"];
                    const values = kind === "pos" ? selectedPart.pos : selectedPart.size;
                    return <div key={`${kind}-${axis}`}><Label className="mb-1 block text-[9px] text-muted-foreground">{kind === "pos" ? `Pos ${labels[axis]}` : labels[axis]}</Label><Input className="h-8 bg-background px-2 text-[11px] tabular-nums" type="number" aria-label={`${selectedPart.name} ${kind} ${labels[axis]}`} key={`${selectedPart.id}-${kind}-${axis}-${values[axis]}`} defaultValue={Math.round(values[axis])} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (!Number.isFinite(value) || value === values[axis] || (kind === "size" && value <= 0)) return; const tuple = [...values] as [number, number, number]; tuple[axis] = value; editComponent(kind === "pos" ? { pos: tuple } : { size: tuple }); }} /></div>;
                  }))}</div>
                  <div><Label className="mb-1 block text-[9px] text-muted-foreground">Rotation · degrees</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={`${selectedPart.name} rotation`} key={`${selectedPart.id}-ry-${selectedPart.ry ?? 0}`} defaultValue={((selectedPart.ry ?? 0) * 180 / Math.PI).toFixed(1)} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value)) editComponent({ ry: value * Math.PI / 180 }); }} /></div>
                  <div className="space-y-2 rounded-lg bg-muted/30 p-2"><div><Label className="text-[10px] font-medium">Attachment</Label><p className="text-[9px] text-muted-foreground">Keep this part linked to another component</p></div><Select value={selectedItem.config?.partOverrides[selectedPart.id]?.attachment?.parentPartId ?? "none"} disabled={readonly || rendering || !!selectedItem.locked} onValueChange={(value) => setComponentAttachment(value === "none" ? null : value)}><SelectTrigger className="h-8 bg-background text-xs" aria-label="Attach to component"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No attachment</SelectItem>{componentParts.filter((part) => part.id !== selectedPart.id).map((part) => <SelectItem key={part.id} value={part.id}>{part.name} · {part.role}</SelectItem>)}</SelectContent></Select>
                    {selectedItem.config?.partOverrides[selectedPart.id]?.attachment && <><p className="text-[10px] text-muted-foreground">Offsets from the reference component centre (mm).</p><div className="grid grid-cols-3 gap-1">{([0, 1, 2] as const).map((axis) => { const attachment = selectedItem.config?.partOverrides[selectedPart.id]?.attachment; if (!attachment) return null; return <div key={axis}><Label className="text-[10px]">Offset {(["X", "Y", "Z"] as const)[axis]}</Label><Input type="number" aria-label={`Attachment offset ${axis}`} key={`${selectedPart.id}-offset-${axis}-${attachment.offset[axis]}`} defaultValue={Math.round(attachment.offset[axis])} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (!Number.isFinite(value) || value === attachment.offset[axis]) return; const offset = [...attachment.offset] as [number, number, number]; offset[axis] = value; setComponentAttachment(attachment.parentPartId, offset); }} /></div>; })}</div></>}
                  </div>
                  <ColorField label="Component finish" value={selectedPart.color ?? selectedItem.config?.colors[selectedPart.role] ?? "#d8d5cf"} disabled={readonly || rendering || !!selectedItem.locked} onChange={(color) => editComponent({ color })} />
                  {selectedPart.color && <Button className="h-7 px-2 text-[10px]" size="sm" variant="ghost" disabled={readonly || rendering || !!selectedItem.locked} onClick={resetComponentFinish}>Use linked finish</Button>}
                </div>}
              </div>}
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
          <TabsContent value="room" className="mt-3 space-y-3">
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">Room finishes</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Set the surfaces around your design</p></div><div className="grid grid-cols-2 gap-3"><ColorField label="Wall colour" value={appearance.wallColor} disabled={readonly || rendering} onChange={(wallColor) => patchAppearance({ wallColor })} /><ColorField label="Floor colour" value={appearance.floorColor} disabled={readonly || rendering} onChange={(floorColor) => patchAppearance({ floorColor })} /></div><Choice label="Wall finish" value={appearance.wall} values={["paint", "plaster", "brick", "concrete"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ wall: appearanceSchema.shape.wall.parse(v) })} /><Choice label="Floor finish" value={appearance.floor} values={["wood", "tile", "marble", "concrete"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ floor: appearanceSchema.shape.floor.parse(v) })} /></div>
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">Lighting</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Balance the scene for a natural preview</p></div><Choice label="Lighting mood" value={appearance.lighting} values={["day", "evening", "studio"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ lighting: v === "evening" ? "evening" : v === "studio" ? "studio" : "day" })} /><Range label="Brightness" value={appearance.intensity} min={0.2} max={5} step={0.1} disabled={readonly || rendering} onChange={(intensity) => patchAppearance({ intensity })} /><Range label="Light temperature" value={appearance.kelvin} min={2200} max={6500} step={100} disabled={readonly || rendering} onChange={(kelvin) => patchAppearance({ kelvin })} /><Range label="Sun direction" value={appearance.sunAngle} min={0} max={360} step={5} disabled={readonly || rendering} onChange={(sunAngle) => patchAppearance({ sunAngle })} /></div>
            <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">Room details</h3>{[["Under-cabinet lights", appearance.underCabinet, (underCabinet: boolean) => patchAppearance({ underCabinet })], ["Cutaway walls", appearance.cutaway, (cutaway: boolean) => patchAppearance({ cutaway })], ["Ceiling", appearance.ceiling, (ceiling: boolean) => patchAppearance({ ceiling })], ["Ceiling spotlights", appearance.spots, (spots: boolean) => patchAppearance({ spots })]].map(([label, checked, onChange]) => <Label key={label as string} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-[11px] text-muted-foreground hover:bg-muted/40"><span>{label as string}</span><input type="checkbox" disabled={readonly || rendering} checked={checked as boolean} onChange={(e) => (onChange as (checked: boolean) => void)(e.target.checked)} /></Label>)}</div>
            <div className="rounded-xl border border-border/70 bg-card p-3"><Range label="Camera field of view" value={fov} min={25} max={85} step={1} disabled={rendering} onChange={setFov} /></div>
          </TabsContent>
          <TabsContent value="decor" className="mt-3 space-y-3">
            <div className="rounded-xl border border-border/70 bg-card p-3"><div className="mb-2.5"><h3 className="text-xs font-semibold">Add an object</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Choose a category, then click or drag into the room</p></div><div className="flex gap-1 overflow-x-auto pb-2">{DECOR_CATEGORIES.map((c) => <Button key={c} size="sm" variant={c === category ? "secondary" : "ghost"} className="h-7 shrink-0 rounded-lg px-2 text-[10px]" onClick={() => setCategory(c)}>{c}</Button>)}</div>
              <div className="grid grid-cols-3 gap-2">{DECOR.filter((d) => d.category === category).map((d) => <button key={d.kind} type="button" title={d.label} aria-label={`Add ${d.label}`} disabled={readonly || rendering} draggable={!readonly && !rendering} onDragStart={(e) => e.dataTransfer.setData("application/kitchenflow-decor", d.kind)} onClick={() => addDecor(d.kind)} className="group min-w-0 overflow-hidden rounded-xl border border-border/70 bg-background p-1.5 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><span className="relative block aspect-square overflow-hidden rounded-lg bg-muted/50"><span className="absolute inset-0 flex items-center justify-center text-lg font-semibold text-muted-foreground/50">{d.label.slice(0, 1)}</span><img src={d.thumb} alt={d.label} loading="lazy" draggable={false} className="absolute inset-0 size-full object-contain transition-transform group-hover:scale-105" /></span><span className="mt-1.5 block truncate px-0.5 text-[10px] font-medium">{d.label}</span></button>)}</div></div>
            {selectedDecor && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold capitalize">{decorEntry(selectedDecor.kind)?.label ?? selectedDecor.kind}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Placement and orientation</p></div><div className="grid grid-cols-2 gap-2">{(["x", "y", "z", "rotation", "scale"] as const).map((key) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{key === "rotation" ? "Angle · °" : key === "scale" ? "Scale" : `Position ${key.toUpperCase()} · mm`}</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={`Decor ${key}`} key={`${selectedDecor.id}-${key}-${selectedDecor[key]}`} defaultValue={selectedDecor[key]} step={key === "scale" ? 0.1 : 1} disabled={readonly || rendering} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && (key !== "z" || value >= 0) && (key !== "scale" || value >= 0.05 && value <= 5)) editDecor({ [key]: value }); }} /></div>)}</div><Button variant="outline" size="sm" className="h-8 w-full text-xs" disabled={readonly || rendering} onClick={() => onChange({ ...scene, decor: scene.decor.filter((d) => d.id !== selectedDecor.id) })}><Trash2 className="size-3.5" />Remove object</Button></div>}
            {scene.decor.some((d) => d.roomId === room.id) && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">In this room</h3><div className="grid grid-cols-4 gap-1.5">{scene.decor.filter((d) => d.roomId === room.id).map((d) => { const entry = decorEntry(d.kind); return <button key={d.id} type="button" title={entry?.label ?? d.kind} aria-label={`Select ${entry?.label ?? d.kind}`} onClick={() => props.onSelect(d.id)} className={`overflow-hidden rounded-lg border bg-background p-0.5 transition ${props.selected.includes(d.id) ? "border-primary ring-2 ring-primary/15" : "border-border hover:border-primary/40"}`}>{entry ? <img src={entry.thumb} alt={entry.label} loading="lazy" className="aspect-square w-full object-contain" /> : <span className="flex aspect-square items-center justify-center text-[10px] capitalize">{d.kind}</span>}</button>; })}</div></div>}
          </TabsContent>
          <TabsContent value="render" className="mt-3 space-y-3">
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">Render quality</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Balance detail and render time</p></div><div className="grid grid-cols-4 gap-1">{([["Draft", 1280, 64], ["Good", 1920, 256], ["High", 2560, 1024], ["Ultra", 3840, 2048]] as const).map(([name, w, n]) => <Button key={name} type="button" size="sm" variant={width === w && samples === n ? "secondary" : "outline"} className="h-8 px-1 text-[11px]" disabled={rendering} onClick={() => { setWidth(w); setSamples(n); }}>{name}</Button>)}</div><Choice label="Image width" value={String(width)} values={["1280", "1920", "2560", "3840"]} disabled={rendering} onChange={(v) => setWidth(Number(v))} /><Choice label="Samples" value={String(samples)} values={["64", "256", "512", "1024", "2048", "4096"]} disabled={rendering} onChange={(v) => setSamples(Number(v))} /><Button className="w-full" size="sm" disabled={!ready} onClick={() => { setRenderError(""); setProgress(0); setRendering(!rendering); }}>{rendering ? <Pause /> : <Play />}{rendering ? "Stop rendering" : "Start path-traced render"}</Button>{renderError && <p role="alert" className="text-xs text-destructive">{renderError}</p>}<Button variant="outline" className="w-full" size="sm" disabled={!ready || readonly || busy} onClick={() => void capture(true)}>{busy ? <Loader2 className="animate-spin" /> : <Image />}Save image to gallery</Button></div>
            <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">Saved viewpoints</h3><p className="mt-0.5 text-[10px] text-muted-foreground">Return to a useful camera angle</p></div><div className="flex gap-2"><Input className="h-8 bg-background text-xs" aria-label="Viewpoint name" value={cameraName} onChange={(e) => setCameraName(e.target.value)} placeholder="Name this view" disabled={readonly} /><Button size="sm" variant="outline" className="h-8 shrink-0" aria-label="Save viewpoint" disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success("Viewpoint saved"); } }}><Camera className="size-3.5" /></Button></div>
            </div>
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
function formatXYZ([x, y, z]: [number, number, number]) { return `X ${Math.round(x * 1000)} · Y ${Math.round(y * 1000)} · Z ${Math.round(z * 1000)} mm`; }
function formatDelta(from: [number, number, number], to: [number, number, number]) { return `ΔX ${Math.round((to[0] - from[0]) * 1000)} · ΔY ${Math.round((to[1] - from[1]) * 1000)} · ΔZ ${Math.round((to[2] - from[2]) * 1000)} mm`; }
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
