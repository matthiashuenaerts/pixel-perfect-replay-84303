import { tr, tx } from "@/lib/i18n";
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
import { isImageUrl, type Material } from "@/lib/library";
import { appearanceSchema, type Scene, type Room, type Decor, type RoomPlate, type RoomElement } from "@/lib/planner/model";
import { alongSegment, referenceSegments, resolveSnap, segmentAngle, snapSegments, type Segment } from "@/lib/planner/layout";
import { bounds, edgeGap, hangItem, isSkew, itemLocalPoint, itemCenter, resolveItemAttachments, resizeEdge, resizePlaced, surfaceHeight, syncItemAttachments, type Edge } from "@/lib/planner/geometry";
import { DECOR, DECOR_CATEGORIES, decorEntry, type DecorCategory } from "@/lib/planner/decor";
import { RoomScene, type SurfacePalette } from "./RoomScene";
import { buildCabinet, cabinetName, deriveConfig, type Mover, type Part } from "@/lib/planner/cabinet";
import { openKeys } from "@/lib/planner/cabinet-item";
import { RenderViewport, type CameraView, type ViewportApi, type ViewPreset } from "./RenderViewport";
import { platePath } from "@/lib/planner/plates";
import { WcsGizmo, WcsTracker } from "./WcsGizmo";

type Props = { scene: Scene; room: Room; materials: Material[]; projectId: string; orgId: string; selected: string[]; readonly: boolean; onChange: (scene: Scene) => void; onSelect: (id: string, add?: boolean) => void; onDropItem: (id: string, p: { x: number; y: number }) => void; onCountertop: (mode: "auto" | "piece") => void; onRotate: (deg: number) => void; onDuplicate: () => void; onRemove: () => void; /** Switch the project workspace to the build inspector. */ onMoveMode?: () => void; /** Doors and drawers standing open. */ open: string[]; onOpen: (next: string[]) => void; panel?: "build" | "room" | "decor" | "render" | null; /** A just-added cabinet id: hang it on the cursor until placed. */ hangItemId?: string | null | undefined; onHangPlaced?: (() => void) | undefined };
type MoveStep = "idle" | "choose-item" | "grab" | "target";
export function RoomStudio(props: Props) {
  const { scene, room, readonly, onChange, onMoveMode } = props;
  const selectedKey = props.selected.join(",");
  const [urls, setUrls] = useState<Record<string, string>>({}), [renderUrls, setRenderUrls] = useState<Record<string, string>>({});
  const [rendering, setRendering] = useState(false), [progress, setProgress] = useState(0), [samples, setSamples] = useState(512), [width, setWidth] = useState(1920), [fov, setFov] = useState(50), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [showroom, setShowroom] = useState(false), [cameraName, setCameraName] = useState("");
  const [tab, setTab] = useState("build"); const panel = props.panel === undefined ? tab : props.panel;
  /** Quick properties popup (replaces hover inspector panel). */
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const prevPanel = useRef(panel);
  const inspectorOpen = propertiesOpen;
  const setInspectorPinned = (v: boolean | ((p: boolean) => boolean)) => setPropertiesOpen((p) => typeof v === "function" ? v(p) : v);
  const setInspectorHover = (_v: boolean) => {};
  const openInspector = () => setPropertiesOpen(true);
  const closeInspectorSoon = () => {};
  useEffect(() => { if (prevPanel.current !== panel) { prevPanel.current = panel; if (panel) setPropertiesOpen(true); } }, [panel]);
  const [moveStep, setMoveStep] = useState<MoveStep>("idle"), [moveItemId, setMoveItemId] = useState<string | null>(null);
  /** Grab point in the cabinet's own millimetres, the pointer's place in the room (m) and extra quarter turns. */
  const [moveGrab, setMoveGrab] = useState<[number, number, number] | null>(null), [moveCursor, setMoveCursor] = useState<[number, number, number] | null>(null), [moveTurn, setMoveTurn] = useState(0);
  const [moveFree, setMoveFree] = useState(false);
  const [moveAsk, setMoveAsk] = useState<{ segment: Segment; corner: { x: number; y: number }; value: string } | null>(null);
  const [grabAsk, setGrabAsk] = useState<{ edgeA: [number,number,number]; edgeB: [number,number,number]; corner: [number,number,number]; value: string } | null>(null);
  const [targetAsk, setTargetAsk] = useState<{ edgeA: [number,number,number]; edgeB: [number,number,number]; corner: [number,number,number]; value: string } | null>(null);
  const [moveDistanceMode, setMoveDistanceMode] = useState(false), [moveEdgeAxis, setMoveEdgeAxis] = useState<"x" | "y" | "z">("x"), [moveEdgeSign, setMoveEdgeSign] = useState<1 | -1>(1), [moveEdgeDistance, setMoveEdgeDistance] = useState(0);
  const wcsRef = useRef<SVGSVGElement>(null), [wcs, setWcs] = useState(true);
  const api = useRef<ViewportApi | null>(null), container = useRef<HTMLDivElement>(null), inspector = useRef<HTMLElement>(null);
  const savedCamera = useRef<CameraView | null>(null);
  const [isolatedItemId, setIsolatedItemId] = useState<string | null>(null), [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewPreset>("3d");
  const [projection, setProjection] = useState<"perspective" | "parallel">("perspective"), [viewMode, setViewMode] = useState<"solid" | "wireframe" | "realism">("realism");
  const wireframeMode = viewMode === "wireframe";
  const [sectionEnabled, setSectionEnabled] = useState(false), [sectionAxis, setSectionAxis] = useState<"x" | "y" | "z">("x"), [sectionFraction, setSectionFraction] = useState(0.5), [sectionFlip, setSectionFlip] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [sectionView, setSectionView] = useState(false);
  const [measureMode, setMeasureMode] = useState(false), [measurePoints, setMeasurePoints] = useState<[number, number, number][]>([]);
  const [measurements, setMeasurements] = useState<[[number, number, number], [number, number, number]][]>([]), [measureChain, setMeasureChain] = useState(false);
  const [measureHoverPoints, setMeasureHoverPoints] = useState<[number, number, number][]>([]), [measureHoverKinds, setMeasureHoverKinds] = useState<("point" | "edge")[]>([]), [measureHoverEdges, setMeasureHoverEdges] = useState<({a:[number,number,number]; b:[number,number,number]}|undefined)[]>([]), [measureDepthIndex, setMeasureDepthIndex] = useState(0);
  const hoverRef = useRef<{ points: [number, number, number][]; kinds: ("point" | "edge")[]; edges: ({a:[number,number,number]; b:[number,number,number]}|undefined)[]; index: number }>({ points: [], kinds: [], edges: [], index: 0 });
  hoverRef.current = { points: measureHoverPoints, kinds: measureHoverKinds, edges: measureHoverEdges, index: measureDepthIndex };
  const [plateKind, setPlateKind] = useState<"toe" | "ceiling" | null>(null);
  const [platePoints, setPlatePoints] = useState<[number, number, number][]>([]);
  const [plateCurve, setPlateCurve] = useState(false), [plateDepth, setPlateDepth] = useState(18), [plateHeight, setPlateHeight] = useState(100), [plateZ, setPlateZ] = useState(0), [plateSide, setPlateSide] = useState(1), [plateColor, setPlateColor] = useState("#c8b9a8");
  /** Chain plate segments like a polyline: each placed segment starts the next one. */
  const [plateChain, setPlateChain] = useState(false);
  const [resizeEdit, setResizeEdit] = useState<{ id: string; field: "x"|"y"|"z"|"w"|"h"|"d"; value: number; label: string } | null>(null);
  /** Re-attach (move by an anchor point) for plates and decor, which have no guided cabinet move. */
  type AnchorMove = { kind: "plate" | "decor"; id: string; phase: "grab" | "target"; grab: [number, number, number] | null; cursor: [number, number, number] | null };
  const [anchorMove, setAnchorMove] = useState<AnchorMove | null>(null);
  const anchorOrig = useRef<Scene | null>(null), anchorGrabBase = useRef<[number, number, number] | null>(null);
  /** Id of a cabinet added this session that still hangs on the cursor; cancelling removes it again. */
  const pendingNewId = useRef<string | null>(null), handledHang = useRef<string | null>(null);
  const placeAfterSnapRef = useRef(false);
  const plateCount = plateCurve ? 3 : 2;
  const platePreview = useMemo<RoomPlate | null>(() => {
    const first = platePoints[0], end = platePoints[1] ?? measureHoverPoints[measureDepthIndex];
    if (!plateKind || !first || !end) return null;
    const path = platePath({ start: { x: first[0]*1000, y: first[2]*1000 }, end: { x: end[0]*1000, y: end[2]*1000 }, via: plateCurve ? (platePoints[2] ?? (platePoints.length === 2 ? measureHoverPoints[measureDepthIndex] : undefined)) ? { x: (platePoints[2] ?? measureHoverPoints[measureDepthIndex])![0]*1000, y: (platePoints[2] ?? measureHoverPoints[measureDepthIndex])![2]*1000 } : null : null });
    if (path.length < 2 || plateDepth <= 0 || plateHeight <= 0) return null;
    // A ceiling plate sits on top of the picked cabinets (like a toe kick sits below base cabinets), not at the room ceiling.
    const heights = [...platePoints.map((p) => p[1]), ...(platePoints.length < plateCount ? [measureHoverPoints[measureDepthIndex]?.[1] ?? 0] : [])];
    const z = plateKind === "ceiling" ? Math.round(Math.max(0, ...heights) * 1000) : plateZ;
    return { id: "00000000-0000-4000-8000-000000000000", roomId: room.id, kind: plateKind, path, depth: plateDepth * plateSide, height: plateHeight, z, color: plateColor };
  }, [plateKind, platePoints, plateCurve, plateCount, measureHoverPoints, measureDepthIndex, plateDepth, plateSide, plateHeight, plateZ, plateColor, room.id]);
  const stopPlate = () => { setPlateKind(null); setPlatePoints([]); setMeasureHoverPoints([]); };
  const startPlate = (kind: "toe" | "ceiling") => { cancelAnchorMove(); cancelMoveWorkflow(); if (isolatedItemId) leaveIsolation(); setMeasureMode(false); setPlatePoints([]); setMeasureHoverPoints([]); setPlateKind(kind); setPlateDepth(18); setPlateHeight(kind === "toe" ? 100 : 120); setPlateZ(0); setPlateSide(1); };
  useEffect(() => {
    if (!plateKind) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); stopPlate(); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [plateKind]);
  useEffect(() => {
    if (!anchorMove) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); cancelAnchorMove(); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorMove]);
  const [axisLocks, setAxisLocks] = useState({ x: false, y: false, z: false });
  const [renderError, setRenderError] = useState(""), [category, setCategory] = useState<DecorCategory>("Plants");
  const [draft, setDraft] = useState<Scene | null>(null), pending = useRef<Scene | null>(null);
  const lastMeasureCursor = useRef<[number, number] | null>(null);
  /** Cursor position where Space-cycling last happened: nearby moves keep the cycled point, moving away re-refines to the closest. */
  const cycleAnchor = useRef<[number, number] | null>(null);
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
    void Promise.all(paths.map(async (path) => { if (isImageUrl(path)) return [path, path]; const { data, error } = await supabase.storage.from("library").createSignedUrl(path, 3600); return !error && data ? [path, data.signedUrl] : null; })).then((rows) => { if (!cancelled) setUrls(Object.fromEntries(rows.filter((r): r is string[] => r !== null))); });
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
    if (!measureMode && !plateKind && moveStep === "idle" && !anchorMove) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if ((target instanceof HTMLElement && target.isContentEditable) || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      if (event.key === "Escape" && moveStep !== "idle") { event.preventDefault(); cancelMoveWorkflow(); return; }
      // A hanging cabinet turns a quarter with Space (Shift turns the other way).
      if (moveStep === "target" && event.code === "Space") { event.preventDefault(); if (!event.repeat) setMoveTurn((turn) => (turn + (event.shiftKey ? 270 : 90)) % 360); return; }
      if (moveStep === "choose-item" || (event.code !== "Space" && event.code !== "Tab") || event.repeat || measureHoverPoints.length < 2) return;
      if (target instanceof HTMLButtonElement) target.blur();
      event.preventDefault();
      cycleAnchor.current = lastMeasureCursor.current;
      setMeasureDepthIndex((current) => {
        const next = (current + 1) % measureHoverPoints.length;
        hoverRef.current = { ...hoverRef.current, index: next };
        return next;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.key.toLowerCase() !== "m" || event.repeat || event.ctrlKey || event.metaKey || event.altKey || readonly || rendering || measureMode || plateKind || moveStep !== "idle" || (target instanceof HTMLElement && target.isContentEditable) || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      event.preventDefault();
      startMoveWorkflow();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  const b = bounds(room);
  const placedItems = useMemo(() => resolveItemAttachments(scene.items), [scene.items]);
  const movingItem = useMemo(() => placedItems.find((item) => item.id === moveItemId), [placedItems, moveItemId]);
  const sectionDomain: [number, number] = sectionAxis === "x" ? [b.x, b.x + b.width] : sectionAxis === "y" ? [0, room.height] : [b.y, b.y + b.height];
  const sectionPosition = Math.round(sectionDomain[0] + (sectionDomain[1] - sectionDomain[0]) * sectionFraction);
  /** Everything the hanging cabinet can catch on: corners and midpoints of the walls and of every other cabinet, each with the direction of its line. */
  const moveSnaps = useMemo(() => {
    const out: { point: [number, number, number]; angle: number }[] = [];
    if (moveStep !== "target") return out;
    const edges = room.walls.length > 0
      ? room.walls.map((wall) => [wall.a, wall.b] as const)
      : [[{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }], [{ x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }], [{ x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }], [{ x: b.x, y: b.y + b.height }, { x: b.x, y: b.y }]] as const;
    // Midpoints first: a corner is shared by two walls, a midpoint names its wall without doubt.
    for (const [a, end] of edges) { const angle = Math.atan2(end.y - a.y, end.x - a.x) * 180 / Math.PI; for (const height of [0, room.height]) out.push({ point: [(a.x + end.x) / 2000, height / 1000, (a.y + end.y) / 2000], angle }); }
    for (const [a, end] of edges) { const angle = Math.atan2(end.y - a.y, end.x - a.x) * 180 / Math.PI; for (const corner of [a, end]) for (const height of [0, room.height]) out.push({ point: [corner.x / 1000, height / 1000, corner.y / 1000], angle }); }
    for (const item of placedItems) {
      if (item.roomId !== room.id || item.hidden || item.id === moveItemId) continue;
      for (const point of boxPoints(item, true)) out.push({ point, angle: item.rotation });
    }
    // Ends and middles of the layout lines, at the height the cabinet is held so it keeps its height.
    const grabHeight = movingItem && moveGrab ? (movingItem.z + moveGrab[1]) / 1000 : 0;
    for (const line of referenceSegments(room.references, 20).slice(0, 4000)) {
      const angle = segmentAngle(line);
      for (const point of [line.a, line.b, { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 }]) out.push({ point: [point.x / 1000, grabHeight, point.y / 1000], angle });
    }
    return out;
  }, [b.height, b.width, b.x, b.y, moveItemId, moveStep, placedItems, room.height, room.id, room.walls, room.references, movingItem, moveGrab]);
  const moveSegs = useMemo(() => moveStep === "target" ? snapSegments(room, placedItems, moveItemId ?? undefined) : [], [moveStep, room, placedItems, moveItemId]);
  /** Away from every corner and middle: the nearest line, with the distance from its closest corner. */
  const moveLine = useMemo(() => {
    if (moveStep !== "target" || !moveCursor) return null;
    if (moveAsk) { const measure = Math.max(0, Number(moveAsk.value) || 0); return { segment: moveAsk.segment, corner: moveAsk.corner, measure, point: alongSegment(moveAsk.segment, moveAsk.corner, measure), angle: segmentAngle(moveAsk.segment) }; }
    if (measureHoverPoints[measureDepthIndex] || moveFree) return null;
    const found = resolveSnap({ x: moveCursor[0] * 1000, y: moveCursor[2] * 1000 }, moveSegs, 0, Infinity);
    return found.kind === "line" ? found : null;
  }, [measureDepthIndex, measureHoverPoints, moveAsk, moveCursor, moveFree, moveSegs, moveStep]);
  const moveTargetPoints = useMemo<[number, number, number][]>(() => {
    if (moveStep === "grab") return movingItem ? boxPoints(movingItem, !moveDistanceMode) : [];
    return moveSnaps.map((snap) => snap.point);
  }, [moveDistanceMode, moveSnaps, moveStep, movingItem]);
  /** The cabinet as it hangs on the pointer: grab point on the snap point or the free pointer position, turned as asked. */
  const hung = useMemo(() => {
    if (moveStep !== "target" || !movingItem || !moveGrab || !moveCursor) return null;
    const snap = moveAsk ? undefined : measureHoverPoints[measureDepthIndex], at = snap ?? (moveLine ? [moveLine.point.x / 1000, moveCursor[1], moveLine.point.y / 1000] as [number, number, number] : moveCursor);
    const line = snap ? moveSnaps.find((candidate) => pointKey(candidate.point) === pointKey(snap))?.angle : moveLine?.angle;
    const base = line !== undefined && isSkew(line) ? line : movingItem.rotation;
    return hangItem(movingItem, moveGrab, { x: at[0] * 1000, y: at[2] * 1000, z: at[1] * 1000 }, base + moveTurn);
  }, [measureDepthIndex, measureHoverPoints, moveAsk, moveCursor, moveGrab, moveLine, moveSnaps, moveStep, moveTurn, movingItem]);
  const moveHeight = movingItem && moveGrab ? (movingItem.z + moveGrab[1]) / 1000 : 0;
  const cursorFrame = useRef(0), cursorNext = useRef<[number, number, number] | null>(null);
  const receiveMoveCursor = useCallback((point: [number, number, number]) => {
    cursorNext.current = point;
    if (cursorFrame.current) return;
    cursorFrame.current = requestAnimationFrame(() => { cursorFrame.current = 0; if (cursorNext.current) setMoveCursor(cursorNext.current); });
  }, []);
  const target = useMemo<[number, number, number]>(() => [(b.x + b.width / 2) / 1000, 0.8, (b.y + b.height / 2) / 1000], [b.x, b.y, b.width, b.height]);
  const appearance = scene.appearance;
  const patchAppearance = (patch: Partial<Scene["appearance"]>) => onChange({ ...scene, appearance: { ...appearance, ...patch } });
  const onApi = useCallback((value: ViewportApi | null) => { api.current = value; }, []);
  const onError = useCallback((message: string) => { setRendering(false); setRenderError(message); toast.error(tr`Render stopped: ${message}`); }, []);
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
    // Keep current camera view when isolating/selecting grab point (no auto-zoom/frame).
    if (!isolatedItemId || !isolatedItem) return;
  }, [isolatedItemId]);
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
    setMoveStep("idle"); setMoveItemId(null); setMoveGrab(null); setMoveCursor(null); setMoveTurn(0);
    setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); setMoveDistanceMode(false); setMoveEdgeDistance(0); setMoveAsk(null); setGrabAsk(null); setTargetAsk(null);
  };
  const cancelMoveWorkflow = () => {
    if (isolatedItemId) leaveIsolation(); pending.current = null; setDraft(null); finishMoveWorkflow();
    // Cancelling the placement of a just-added cabinet removes it again instead of leaving it dropped somewhere.
    const freshId = pendingNewId.current; pendingNewId.current = null;
    if (freshId) onChange({ ...scene, items: scene.items.filter((i) => i.id !== freshId) });
  };
  /* ----- re-attach anchor move (plates & decor) ----- */
  const cancelAnchorMove = () => { setAnchorMove(null); anchorOrig.current = null; anchorGrabBase.current = null; setMeasureHoverPoints([]); setMeasureDepthIndex(0); };
  const anchorOffsetMm = (): [number, number] => {
    if (!anchorMove || anchorMove.phase !== "target" || !anchorMove.grab || !anchorMove.cursor) return [0, 0];
    return [Math.round((anchorMove.cursor[0] - anchorMove.grab[0]) * 1000), Math.round((anchorMove.cursor[2] - anchorMove.grab[2]) * 1000)];
  };
  const anchorShiftedScene = (base: Scene): Scene => {
    if (!anchorMove) return base;
    const [dx, dy] = anchorOffsetMm();
    if (!dx && !dy) return base;
    if (anchorMove.kind === "decor") return { ...base, decor: base.decor.map((d) => d.id === anchorMove.id ? { ...d, x: d.x + dx, y: d.y + dy } : d) };
    return { ...base, plates: base.plates.map((p) => p.id === anchorMove.id ? { ...p, path: p.path.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) } : p) };
  };
  /** Centre the camera on a plate/decor object so its anchor point can be picked precisely. */
  const frameAnchorObject = (kind: "plate" | "decor", id: string, base: Scene) => {
    if (kind === "plate") {
      const plate = base.plates.find((p) => p.id === id); if (!plate?.path.length) return;
      const xs = plate.path.map((p) => p.x), ys = plate.path.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      api.current?.frame([(minX + maxX) / 2000, (plate.z + plate.height / 2) / 1000, (minY + maxY) / 2000], [Math.max(0.7, (maxX - minX) / 1000 + Math.abs(plate.depth) / 1000), Math.max(0.5, plate.height / 1000), Math.max(0.7, (maxY - minY) / 1000 + Math.abs(plate.depth) / 1000)]);
    } else {
      const decor = base.decor.find((d) => d.id === id); if (!decor) return;
      api.current?.frame([decor.x / 1000, decor.z / 1000 + 0.3, decor.y / 1000], [1.1, 1.1, 1.1]);
    }
  };
  /** Like a cabinet move: first isolate + centre the object and pick the anchor point, then place it. */
  const startAnchorMove = (kind: "plate" | "decor", id: string) => {
    cancelMoveWorkflowSilent(); stopPlateSilent();
    const base = scene; anchorOrig.current = base;
    let grab: [number, number, number];
    if (kind === "plate") { const plate = base.plates.find((p) => p.id === id); if (!plate?.path[0]) return; grab = [plate.path[0].x / 1000, (plate.z + plate.height / 2) / 1000, plate.path[0].y / 1000]; }
    else { const decor = base.decor.find((d) => d.id === id); if (!decor) return; grab = [decor.x / 1000, decor.z / 1000, decor.y / 1000]; }
    anchorGrabBase.current = grab; props.onSelect(id);
    setAnchorMove({ kind, id, phase: "grab", grab: null, cursor: null });
    setMeasureHoverPoints([]); setMeasureDepthIndex(0);
    // Keep current camera view (no auto-zoom/frame).
  };
  /** Skip the anchor pick and move by the object's default point. */
  const useDefaultAnchorPoint = () => {
    if (!anchorMove || !anchorGrabBase.current) return;
    const grab = anchorGrabBase.current;
    setAnchorMove({ ...anchorMove, phase: "target", grab, cursor: grab }); setMeasureHoverPoints([]); setMeasureDepthIndex(0);
  };
  const cancelMoveWorkflowSilent = () => { finishMoveWorkflow(); pending.current = null; setDraft(null); };
  const stopPlateSilent = () => { setPlateKind(null); setPlatePoints([]); };
  const defaultAnchorGrab = (kind: "plate" | "decor", id: string, base: Scene): [number, number, number] | null => {
    if (kind === "plate") { const plate = base.plates.find((p) => p.id === id); return plate?.path[0] ? [plate.path[0].x / 1000, (plate.z + plate.height / 2) / 1000, plate.path[0].y / 1000] : null; }
    const decor = base.decor.find((d) => d.id === id); return decor ? [decor.x / 1000, decor.z / 1000, decor.y / 1000] : null;
  };
  const reselectAnchorGrab = () => {
    if (!anchorMove) return;
    // Freeze the current offset as the new starting point, then isolate the object and pick a new anchor on it (no camera move).
    anchorOrig.current = anchorShiftedScene(anchorOrig.current ?? scene);
    anchorGrabBase.current = defaultAnchorGrab(anchorMove.kind, anchorMove.id, anchorOrig.current) ?? anchorGrabBase.current;
    setAnchorMove({ ...anchorMove, phase: "grab", grab: null, cursor: null }); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0);
  };
  const receiveAnchorGrabPoint = (point: [number, number, number]) => {
    if (!anchorMove || anchorMove.phase !== "grab") return;
    const snapped = hoverRef.current.points[hoverRef.current.index] ?? point;
    anchorGrabBase.current = snapped;
    setAnchorMove({ ...anchorMove, phase: "target", grab: snapped, cursor: snapped }); setMeasureHoverPoints([]); setMeasureDepthIndex(0);
  };
  const receiveAnchorTargetPoint = () => {
    if (!anchorMove || anchorMove.phase !== "target") return;
    onChange(anchorShiftedScene(anchorOrig.current ?? scene));
    cancelAnchorMove();
  };
  const beginGrabPick = (itemId: string) => {
    const focused = document.activeElement; if (focused instanceof HTMLElement) focused.blur();
    setMoveItemId(itemId); setMoveGrab(null); setMoveCursor(null); setMoveTurn(0); setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); setMoveDistanceMode(false); setMoveEdgeDistance(0); setMoveEdgeAxis("x"); setMoveEdgeSign(1);
    setMoveStep("grab"); isolate(itemId);
  };
  /** Floating Move button on a cabinet: isolate + centre it, then pick a (new) anchor point — exactly like the guided move. */
  const moveItemById = (id: string) => {
    if (readonly || rendering) return;
    onMoveMode?.();
    const target = scene.items.find((i) => i.id === id && i.roomId === room.id);
    if (!target) return;
    if (target.locked) { toast.error(tr("This cabinet is locked")); return; }
    props.onSelect(id); beginGrabPick(id);
  };
  const startMoveWorkflow = () => {
    if (readonly || rendering) return;
    onMoveMode?.();
    // Plates and decor re-attach by an anchor point too (see anchorMove); cabinets/worktops use the guided grab move.
    const plate = scene.plates.find((p) => props.selected.includes(p.id) && p.roomId === room.id);
    if (plate) { startAnchorMove("plate", plate.id); return; }
    const decor = scene.decor.find((d) => props.selected.includes(d.id) && d.roomId === room.id);
    if (decor) { startAnchorMove("decor", decor.id); return; }
    const item = selectedItem && !selectedItem.locked && selectedItem.roomId === room.id ? selectedItem : undefined;
    if (item) beginGrabPick(item.id); else { setMoveItemId(null); setMoveStep("choose-item"); }
  };
  /** A just-added cabinet hangs on the cursor by its bottom-left-back point, exactly like a guided move. */
  useEffect(() => {
    const id = props.hangItemId;
    if (!id || handledHang.current === id || readonly || rendering) return;
    const item = scene.items.find((i) => i.id === id && i.roomId === room.id);
    if (!item) return;
    handledHang.current = id; pendingNewId.current = id;
    cancelAnchorMove(); stopPlate();
    const a = item.rotation * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    setMoveItemId(id); setMoveGrab([0, 0, 0]); setMoveCursor([item.x / 1000, item.z / 1000, item.y / 1000]); setMoveTurn(0);
    setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); setMoveDistanceMode(false); setMoveFree(false); setMoveAsk(null); setGrabAsk(null); setTargetAsk(null);
    setMoveStep("target");
    props.onHangPlaced?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.hangItemId, scene.items]);
  /** Back to picking the grab point (isolated), as in a guided move. */
  const reselectGrabPoint = () => {
    if (!movingItem) return;
    setMoveGrab(null); setMoveCursor(null); setMoveAsk(null); setGrabAsk(null); setTargetAsk(null); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0);
    setMoveStep("grab"); isolate(movingItem.id);
  };
  /** Skip the grab pick: hang by the bottom-left-back point ([0,0,0] in cabinet-local mm). */
  const useDefaultGrabPoint = () => {
    if (!movingItem) return;
    const a = movingItem.rotation * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const gx = 0, gy = 0, gz = 0;
    const world: [number, number, number] = [movingItem.x / 1000 + (gx / 1000) * cos + (gz / 1000) * sin, movingItem.z / 1000 + gy / 1000, movingItem.y / 1000 - (gx / 1000) * sin + (gz / 1000) * cos];
    setMoveGrab([gx, gy, gz]); setMoveCursor(world); setMeasureHoverPoints([]); setMeasureDepthIndex(0);
    if (isolatedItemId) leaveIsolation();
    setMoveStep("target");
  };
  const selectMoveCabinet = (itemId: string) => {
    if (moveStep !== "choose-item") return;
    const item = scene.items.find((candidate) => candidate.id === itemId && candidate.roomId === room.id && !candidate.hidden);
    if (!item) return;
    if (item.locked) { toast.error(tr("This cabinet is locked")); return; }
    beginGrabPick(item.id);
  };
  const nearestRibbonEdge = (item: any, p: [number, number, number]) => {
    const cos = Math.cos(item.rotation * Math.PI / 180), sin = Math.sin(item.rotation * Math.PI / 180);
    const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [(item.x + lx) / 1000 + 0, (item.z + ly) / 1000, (item.y + lz) / 1000].map((v, i) => i === 0 ? (item.x / 1000 + (lx / 1000) * cos + (lz / 1000) * sin) : i === 1 ? (item.z + ly) / 1000 : (item.y / 1000 - (lx / 1000) * sin + (lz / 1000) * cos)) as [number, number, number];
    const W = (lx: number, ly: number, lz: number): [number, number, number] => [item.x / 1000 + (lx / 1000) * cos + (lz / 1000) * sin, (item.z + ly) / 1000, item.y / 1000 - (lx / 1000) * sin + (lz / 1000) * cos];
    const xs = [0, item.w], ys = [0, item.h], zs = [0, item.d];
    const corners = xs.flatMap((x) => ys.flatMap((y) => zs.map((z) => W(x, y, z))));
    // edges by axis
    const edges: [[number,number,number],[number,number,number]][] = [];
    for (const x of xs) for (const y of ys) edges.push([W(x,y,0), W(x,y,item.d)]);
    for (const x of xs) for (const z of zs) edges.push([W(x,0,z), W(x,item.h,z)]);
    for (const y of ys) for (const z of zs) edges.push([W(0,y,z), W(item.w,y,z)]);
    let best: { a:[number,number,number]; b:[number,number,number]; proj:[number,number,number]; corner:[number,number,number]; dist:number; measure:number } | null = null;
    for (const [a,b] of edges) {
      const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]] as const; const ap = [p[0]-a[0], p[1]-a[1], p[2]-a[2]] as const;
      const ab2 = ab[0]*ab[0]+ab[1]*ab[1]+ab[2]*ab[2]; if (ab2 < 1e-9) continue;
      const t = Math.max(0, Math.min(1, (ap[0]*ab[0]+ap[1]*ab[1]+ap[2]*ab[2]) / ab2));
      const proj: [number,number,number] = [a[0]+ab[0]*t, a[1]+ab[1]*t, a[2]+ab[2]*t];
      const dist = Math.hypot(p[0]-proj[0], p[1]-proj[1], p[2]-proj[2]);
      const da = Math.hypot(proj[0]-a[0], proj[1]-a[1], proj[2]-a[2]);
      const db = Math.hypot(proj[0]-b[0], proj[1]-b[1], proj[2]-b[2]);
      const corner = da <= db ? a : b;
      const measure = Math.min(da, db) * 1000;
      if (!best || dist < best.dist) best = { a, b, proj, corner, dist, measure };
    }
    return best;
  };

  const receiveMoveGrabPoint = (point: [number, number, number]) => {
    const moving = movingItem, snapPoint = [...(hoverRef.current.points[hoverRef.current.index] ?? point)] as [number, number, number];
    if (!moving || moveStep !== "grab") return;
    const kind = hoverRef.current.kinds[hoverRef.current.index] ?? "point";
    if (!moveDistanceMode && kind === "edge") {
      const hoveredEdge = hoverRef.current.edges[hoverRef.current.index];
      const edge = hoveredEdge ? (() => { const a = hoveredEdge.a, b = hoveredEdge.b; const da = Math.hypot(snapPoint[0]-a[0], snapPoint[1]-a[1], snapPoint[2]-a[2]); const db = Math.hypot(snapPoint[0]-b[0], snapPoint[1]-b[1], snapPoint[2]-b[2]); const corner = da <= db ? a : b; return { a, b, corner, measure: Math.min(da, db) * 1000 }; })() : nearestRibbonEdge(moving, snapPoint);
      if (edge) { setGrabAsk({ edgeA: edge.a, edgeB: edge.b, corner: edge.corner, value: String(Math.round(edge.measure)) }); return; }
    }
    if (moveDistanceMode) {
      const angle = moving.rotation * Math.PI / 180, distance = moveEdgeDistance * moveEdgeSign / 1000;
      if (moveEdgeAxis === "x") { snapPoint[0] += distance * Math.cos(angle); snapPoint[2] += distance * Math.sin(angle); }
      else if (moveEdgeAxis === "y") snapPoint[1] += distance;
      else { snapPoint[0] -= distance * Math.sin(angle); snapPoint[2] += distance * Math.cos(angle); }
    }
    applyMoveGrabPoint(snapPoint);
  };

  const applyMoveGrabPoint = (snapPoint: [number, number, number]) => {
    const moving = movingItem;
    if (!moving || moveStep !== "grab") return;
    setMoveGrab(itemLocalPoint(moving, { x: snapPoint[0] * 1000, y: snapPoint[2] * 1000, z: snapPoint[1] * 1000 }));
    setMoveCursor(snapPoint); setMoveTurn(0); setGrabAsk(null);
    leaveIsolation(); setMoveStep("target"); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null;
  };

  const confirmGrabAsk = () => {
    if (!grabAsk) return;
    const { edgeA: a, edgeB: b, corner, value } = grabAsk;
    const other = (Math.hypot(corner[0]-a[0], corner[1]-a[1], corner[2]-a[2]) < Math.hypot(corner[0]-b[0], corner[1]-b[1], corner[2]-b[2])) ? b : a;
    const from = corner;
    const len = Math.hypot(other[0]-from[0], other[1]-from[1], other[2]-from[2]);
    const mm = Number(value) || 0;
    const t = len < 1e-6 ? 0 : (mm / 1000) / len;
    const p: [number, number, number] = [from[0] + (other[0]-from[0])*t, from[1] + (other[1]-from[1])*t, from[2] + (other[2]-from[2])*t];
    applyMoveGrabPoint(p);
  };
  const receiveMoveTargetPoint = () => {
    if (moveStep !== "target" || !hung || moveAsk || targetAsk) return;
    const idx = hoverRef.current.index;
    const kind = hoverRef.current.kinds[idx] ?? "point";
    const snapPoint = hoverRef.current.points[idx];
    if (snapPoint && kind === "edge") {
      const hoveredEdge = hoverRef.current.edges[idx];
      if (hoveredEdge) {
        const a = hoveredEdge.a, b = hoveredEdge.b; const da = Math.hypot(snapPoint[0]-a[0], snapPoint[1]-a[1], snapPoint[2]-a[2]); const db = Math.hypot(snapPoint[0]-b[0], snapPoint[1]-b[1], snapPoint[2]-b[2]); const corner = da <= db ? a : b;
        setTargetAsk({ edgeA: a, edgeB: b, corner, value: String(Math.round(Math.min(da, db) * 1000)) });
        return;
      }
    }
    // Not on a corner or middle: ask the distance from the closest corner of the nearest line first.
    if (!hoverRef.current.points[hoverRef.current.index] && moveLine) { setMoveAsk({ segment: moveLine.segment, corner: moveLine.corner, value: String(Math.round(moveLine.measure)) }); return; }
    placeHung();
  };
  const placeHung = () => {
    if (moveStep !== "target" || !hung) return;
    pendingNewId.current = null;
    props.onChange({ ...scene, items: scene.items.map((item) => item.id === hung.id ? hung : item) });
    props.onSelect(hung.id); finishMoveWorkflow();
  };
  const confirmTargetAsk = () => {
    if (!targetAsk) return;
    const { edgeA: a, edgeB: b, corner, value } = targetAsk;
    const other = (Math.hypot(corner[0]-a[0], corner[1]-a[1], corner[2]-a[2]) < Math.hypot(corner[0]-b[0], corner[1]-b[1], corner[2]-b[2])) ? b : a;
    const len = Math.hypot(other[0]-corner[0], other[1]-corner[1], other[2]-corner[2]);
    const mm = Number(value) || 0;
    const t = len < 1e-6 ? 0 : (mm / 1000) / len;
    const p: [number, number, number] = [corner[0] + (other[0]-corner[0])*t, corner[1] + (other[1]-corner[1])*t, corner[2] + (other[2]-corner[2])*t];
    setMeasureHoverPoints([p]); setMeasureHoverKinds(["point"]); setMeasureHoverEdges([undefined]); setMeasureDepthIndex(0);
    hoverRef.current = { points: [p], kinds: ["point"], edges: [undefined], index: 0 };
    setTargetAsk(null);
    placeAfterSnapRef.current = true;
  };
  useEffect(() => {
    if (!placeAfterSnapRef.current) return;
    if (moveStep !== "target" || !hung) return;
    placeAfterSnapRef.current = false;
    placeHung();
  });
  const toggleDoor = (cabinetId: string, moverId: string) => {
    if (readonly || rendering) return;
    const key = `${cabinetId}:${moverId}`;
    props.onOpen(props.open.includes(key) ? props.open.filter((o) => o !== key) : [...props.open, key]);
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
  const applyResizeEdit = () => {
    if (!resizeEdit) return;
    const item = scene.items.find((i) => i.id === resizeEdit.id);
    if (!item) { setResizeEdit(null); return; }
    const v = Math.round(Number(resizeEdit.value));
    if (!Number.isFinite(v)) return;
    const nextVal = (resizeEdit.field === 'z') ? Math.max(0, v) : Math.max(80, v);
    const nextItem = { ...item, [resizeEdit.field]: nextVal };
    onChange({ ...scene, items: syncItemAttachments(scene.items, scene.items.map((i) => i.id === item.id ? nextItem : i)) });
    setResizeEdit(null);
  };
  const previewScene = useMemo(() => {
    const current = anchorMove ? anchorShiftedScene(anchorOrig.current ?? scene) : draft ?? scene;
    return { ...current, items: resolveItemAttachments(hung ? current.items.map((item) => item.id === hung.id ? hung : item) : current.items) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, hung, scene, anchorMove]);
  const updateMeasureHover = (points: [number, number, number][], cursor: [number, number], kinds?: ("point" | "edge")[], edges?: ({a:[number,number,number]; b:[number,number,number]}|undefined)[]) => {
    const deduped = [...new Map(points.map((point, i) => {
      const key = point.map((coordinate) => Math.round(coordinate * 1000)).join(",");
      return [key, { point, kind: (kinds?.[i] ?? "point") as "point" | "edge", edge: edges?.[i] }];
    })).values()].slice(0, 24);
    const snapped = deduped.map((d) => d.point);
    const snappedKinds = deduped.map((d) => d.kind);
    const snappedEdges = deduped.map((d) => d.edge);
    lastMeasureCursor.current = cursor;
    const unchanged = snapped.length === measureHoverPoints.length && snapped.every((point, index) => point.every((coordinate, axis) => coordinate === measureHoverPoints[index]?.[axis]) && (snappedKinds[index] ?? "point") === (measureHoverKinds[index] ?? "point"));
    const anchor = cycleAnchor.current;
    const movedFarFromCycle = !!(anchor && snapped.length && Math.hypot(cursor[0] - anchor[0], cursor[1] - anchor[1]) > 24);
    if (unchanged && !movedFarFromCycle) return;
    // Always refine to the closest point while moving — except keep the Space/Tab-cycled choice
    // while the cursor stays near where cycling happened (small moves must not reset the cycle).
    let nextIndex = 0;
    if (!snapped.length) { cycleAnchor.current = null; nextIndex = 0; }
    else if (movedFarFromCycle) { cycleAnchor.current = null; nextIndex = 0; }
    else if (unchanged) nextIndex = 0; // same candidates but cycle anchor cleared
    else nextIndex = Math.min(hoverRef.current.index, snapped.length - 1);
    // Keep ref in sync eagerly so a click in the same gesture reads the point the user sees.
    hoverRef.current = { points: snapped, kinds: snappedKinds, edges: snappedEdges, index: nextIndex };
    setMeasureDepthIndex(nextIndex);
    if (!unchanged) { setMeasureHoverPoints(snapped); setMeasureHoverKinds(snappedKinds); setMeasureHoverEdges(snappedEdges); }
  };
  const addMeasurePoint = (point: [number, number, number]) => {
    const chosen = hoverRef.current.points[hoverRef.current.index] ?? point;
    if (plateKind) {
      if (platePoints.length >= plateCount || platePoints.some((p) => p.every((v, i) => v === chosen[i]))) return;
      const points = [...platePoints, chosen];
      setMeasureHoverPoints([]); setMeasureDepthIndex(0);
      if (points.length < plateCount) { setPlatePoints(points); return; }
      // Last point picked: place the plate right away, no confirmation button. Chaining starts the next segment at this end point.
      const toPoint = (p: [number, number, number]) => ({ x: p[0] * 1000, y: p[2] * 1000 });
      const path = platePath({ start: toPoint(points[0]!), end: toPoint(points[1]!), via: plateCurve && points[2] ? toPoint(points[2]) : null });
      if (path.length >= 2 && plateDepth > 0 && plateHeight > 0) {
        const z = plateKind === "ceiling" ? Math.round(Math.max(...points.map((p) => p[1] * 1000))) : plateZ;
        onChange({ ...scene, plates: [...scene.plates, { id: crypto.randomUUID(), roomId: room.id, kind: plateKind, path, depth: plateDepth * plateSide, height: plateHeight, z, color: plateColor }] });
        if (plateChain) { setPlatePoints([points[1]!]); return; }
      }
      stopPlate();
      return;
    }
    const first = measurePoints[0];
    if (!first) { setMeasurePoints([chosen]); return; }
    if (first.every((v, axis) => v === chosen[axis])) return;
    setMeasurements((list) => [...list, [first, chosen] as [[number, number, number], [number, number, number]]].slice(-40));
    setMeasurePoints(measureChain ? [chosen] : []);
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
    if (mm === "wall") { const gap = edgeGap(selectedItem, edge, room); if (gap === null) { toast.error(tr("No wall on that side")); return; } editItem(resizeEdge(selectedItem, edge, gap)); }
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
        onChange({ ...scene, renders: [...scene.renders, { id: crypto.randomUUID(), roomId: room.id, name, path, createdAt: new Date().toISOString() }] }); toast.success(tr("Image added to project gallery"));
      } else {
        const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = `${room.name}-render.png`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("Could not save image")); } finally { setBusy(false); }
  }
  const selectedDecor = scene.decor.find((d) => props.selected.includes(d.id));
  const selectedPlate = scene.plates.find((p) => props.selected.includes(p.id));
  const selectedElement = (((scene as any).elements ?? []) as RoomElement[]).find((e) => props.selected.includes(e.id));
  const editPlate = (patch: Partial<RoomPlate>) => { if (selectedPlate) onChange({ ...scene, plates: scene.plates.map((p) => p.id === selectedPlate.id ? { ...p, ...patch } : p) }); };
  const openSelected = () => { if (selectedItem) props.onOpen([...new Set([...props.open, ...openKeys([selectedItem], scene.models)])]); };
  const closeSelected = () => { if (selectedItem) props.onOpen(props.open.filter((key) => !key.startsWith(`${selectedItem.id}:`))); };
  const showProperties = () => { onMoveMode?.(); setInspectorPinned(true); requestAnimationFrame(() => inspector.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); };
  const editDecor = (patch: Partial<Decor>) => { if (selectedDecor) onChange({ ...scene, decor: scene.decor.map((d) => d.id === selectedDecor.id ? { ...d, ...patch } : d) }); };
  const editElement = (patch: Partial<RoomElement>) => { if (selectedElement) onChange({ ...scene, elements: (((scene as any).elements ?? []) as RoomElement[]).map((e) => e.id === selectedElement.id ? { ...e, ...patch } : e) } as any); };
  const addElement = (kind: RoomElement["kind"], variant: string) => {
    const cx = b.x + b.width/2, cy = b.y + b.height/2;
    const defaults: Record<string, Partial<RoomElement>> = {
      door: { width: 900, height: 2100, depth: 120, color: "#d7c4a8", frameColor: "#bfa98d", z: 0 },
      window: { width: 1200, height: 1200, depth: 120, color: "#d9e7ef", frameColor: "#cfc6ba", z: 900 },
      radiator: { width: 1000, height: 600, depth: 100, color: "#e7e4df", frameColor: "#cfcac2", z: 80 },
    };
    const d = defaults[kind] ?? defaults["door"]!;
    const el: RoomElement = { id: crypto.randomUUID(), roomId: room.id, kind, variant, x: Math.round(cx), y: Math.round(cy), z: d.z ?? 0, width: d.width ?? 900, height: d.height ?? 2100, depth: d.depth ?? 120, rotation: 0, color: d.color ?? "#e8e2d8", frameColor: d.frameColor ?? "#d6cec3", open: 0 };
    onChange({ ...scene, elements: [(((scene as any).elements ?? []) as RoomElement[]), el].flat() } as any); props.onSelect(el.id);
  };
  const changeView = (value: string) => { const next = value as ViewPreset; setActiveView(next); api.current?.view(next); };
  return <div ref={container} className={showroom ? "fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" : "flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-muted/30"}>
    <header className="relative z-10 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-background/95 px-3 py-2 shadow-sm backdrop-blur md:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {isolatedItemId && <Button size="sm" variant="ghost" className="shrink-0 gap-1.5 px-2" onClick={leaveIsolation}><ArrowLeft className="size-4" /><span className="hidden sm:inline">{tr("Kitchen")}</span></Button>}
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Layers className="size-4" /></div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2"><h1 className="truncate text-sm font-semibold tracking-tight">{isolatedItem ? cabinetName(isolatedItem) : tx(room.name)}</h1><span className="hidden text-xs text-muted-foreground sm:inline">/</span><span className="hidden text-xs text-muted-foreground sm:inline">{isolatedItem ? tr("Cabinet editor") : tr("3D workspace")}</span></div>
          <p className="truncate text-[11px] text-muted-foreground">{rendering ? tr`Rendering · ${progress} of ${samples} samples` : isolatedItem ? tr("Edit parts and inspect construction") : tr("Design, inspect and refine your kitchen")}</p>
        </div>
        <Badge variant="outline" className="ml-1 hidden shrink-0 items-center gap-1.5 border-emerald-600/20 bg-emerald-600/5 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:text-emerald-400"><span className={`size-1.5 rounded-full ${ready ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />{ready ? tr("Live") : tr("Loading")}</Badge>
      </div>
      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-border/70 bg-muted/40 p-1">
        <Select value={activeView} disabled={rendering} onValueChange={changeView}>
          <SelectTrigger aria-label={tr("Camera view")} className="h-8 w-[132px] border-0 bg-transparent text-xs shadow-none focus:ring-0"><SelectValue placeholder={tr("View")} /></SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="3d">{tr("Isometric")}</SelectItem><SelectItem value="front">{tr("Front")}</SelectItem><SelectItem value="back">{tr("Back")}</SelectItem><SelectItem value="left">{tr("Left")}</SelectItem><SelectItem value="right">{tr("Right")}</SelectItem><SelectItem value="top">{tr("Top")}</SelectItem><SelectItem value="bottom">{tr("Bottom")}</SelectItem><SelectItem value="inside">{tr("Interior")}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={projection} disabled={rendering} onValueChange={(value) => setProjection(value as "perspective" | "parallel")}>
          <SelectTrigger aria-label={tr("Projection")} className="h-8 w-[116px] border-0 bg-transparent text-xs shadow-none focus:ring-0"><SelectValue /></SelectTrigger>
          <SelectContent align="end"><SelectItem value="perspective">{tr("Perspective")}</SelectItem><SelectItem value="parallel">{tr("Parallel")}</SelectItem></SelectContent>
        </Select>
        <span className="hidden h-5 w-px bg-border sm:block" />
        <div className="flex items-center rounded-md border border-border/60 p-0.5">
          <Button size="sm" variant={viewMode === "solid" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" aria-pressed={viewMode === "solid"} onClick={() => setViewMode("solid")}>{tr("Solid")}</Button>
          <Button size="sm" variant={viewMode === "wireframe" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" aria-pressed={viewMode === "wireframe"} onClick={() => setViewMode("wireframe")}>{tr("Wireframe")}</Button>
          <Button size="sm" variant={viewMode === "realism" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" aria-pressed={viewMode === "realism"} onClick={() => setViewMode("realism")}>{tr("Realism")}</Button>
        </div>
        <Button size="sm" variant={sectionEnabled ? "secondary" : "ghost"} className="h-8 gap-1.5 px-2 text-xs" title={tr("Create a movable cross-section through the room")} aria-pressed={sectionEnabled} onClick={() => setSectionEnabled((value) => !value)}><Scissors className="size-3.5" /><span>{tr("Section")}</span></Button>
        <Button size="sm" variant={propertiesOpen ? "secondary" : "ghost"} className="h-8 gap-1.5 px-2 text-xs" title={tr("Quick properties")} aria-pressed={propertiesOpen} onClick={() => setPropertiesOpen((v) => !v)}><SlidersHorizontal className="size-3.5" /><span>{tr("Properties")}</span></Button>
        {!rendering && <Button size="sm" variant={measureMode ? "secondary" : "ghost"} className="h-9 gap-2 px-3 text-xs font-medium" title={tr("Measure corner to corner. Hover near a corner, press Space for a deeper point, then click.")} aria-pressed={measureMode} onClick={() => { setMeasureMode(!measureMode); setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null; }}><Ruler className="size-4" /><span>{measureMode ? tr("Finish measuring") : tr("Measure corners")}</span></Button>}
        {!readonly && !rendering && <><Button size="sm" variant={plateKind === "toe" ? "secondary" : "ghost"} onClick={() => startPlate("toe")}>{tr("Baseboard")}</Button><Button size="sm" variant={plateKind === "ceiling" ? "secondary" : "ghost"} onClick={() => startPlate("ceiling")}>{tr("Top board")}</Button></>}
        {isolatedItemId && <>
          <Button size="sm" variant={exploded ? "secondary" : "ghost"} className="h-8 px-2 text-xs" title={tr("Separate parts to inspect construction")} onClick={() => setExploded(!exploded)}>{exploded ? tr("Assembled") : tr("Explode")}</Button>
          <Button size="sm" variant={sectionView ? "secondary" : "ghost"} className="h-8 px-2 text-xs" title={tr("Hide fronts to inspect the interior")} onClick={() => setSectionView(!sectionView)}>{sectionView ? tr("Section on") : tr("Section")}</Button>
        </>}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button size="icon" variant="ghost" className="size-8" title={tr("Save viewpoint")} aria-label={tr("Save viewpoint")} disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success(tr("Viewpoint saved")); } }}><Camera className="size-4" /></Button>
        <Button size="icon" variant="ghost" className="size-8" title={tr("Download current image")} aria-label={tr("Download current image")} disabled={!ready || busy} onClick={() => void capture(false)}><Download className="size-4" /></Button>
        <Button size="icon" variant="ghost" className="size-8" title={showroom ? tr("Exit full screen") : tr("Full screen")} aria-label={showroom ? tr("Exit full screen") : tr("Full screen")} onClick={() => { if (showroom) { setShowroom(false); if (document.fullscreenElement) void document.exitFullscreen(); } else { setShowroom(true); void container.current?.requestFullscreen().catch(() => undefined); } }}>{showroom ? <X className="size-4" /> : <Expand className="size-4" />}</Button>
      </div>
    </header>
    {props.selected.length > 0 && !showroom && <div className="relative z-30 h-0 shrink-0"><div className="absolute inset-x-0 top-2 flex flex-wrap items-center justify-between gap-2 border-b border-primary/10 bg-background/90 px-3 py-1.5 shadow-sm backdrop-blur md:px-4">
      <div className="flex min-w-0 items-center gap-2"><Badge variant="secondary" className="shrink-0 text-[10px]">{tx(props.selected.length)} {tr("selected")}</Badge><span className="truncate text-xs font-medium">{tx(selectedPart?.name) ?? (selectedItem ? cabinetName(selectedItem) : selectedPlate ? tr(selectedPlate.kind === "toe" ? "Toe kick" : "Ceiling plate") : selectedDecor ? tx(decorEntry(selectedDecor.kind)?.label) ?? tx(selectedDecor.kind) : selectedElement ? tr(selectedElement.kind === "door" ? "Door" : selectedElement.kind === "window" ? "Window" : "Radiator") + " · " + tx(selectedElement.variant) : tr("Selection"))}</span>{selectedPart && <span className="hidden text-[11px] text-muted-foreground sm:inline">{selectedPart.size.map((v) => Math.round(v)).join(" × ")} {tr("mm")}</span>}{selectedPlate && <span className="hidden text-[11px] text-muted-foreground sm:inline">{Math.abs(selectedPlate.depth)} × {selectedPlate.height} {tr("mm")}</span>}</div>
      {!readonly && <div className="flex items-center gap-0.5">
        <Button size="icon" variant="ghost" className="size-7" title={tr("Show properties")} aria-label={tr("Show properties")} onClick={showProperties}><SlidersHorizontal className="size-3.5" /></Button>
        <Button size="icon" variant={moveStep !== "idle" ? "secondary" : "ghost"} className="size-7" title={tr("Re-attach anchor / move (M)")} aria-label={tr("Re-attach anchor / move")} aria-pressed={moveStep !== "idle" || !!anchorMove} onClick={() => anchorMove ? cancelAnchorMove() : moveStep === "idle" ? startMoveWorkflow() : cancelMoveWorkflow()}><Move className="size-3.5" /></Button>
        {selectedPart ? <span className="px-2 text-[10px] text-muted-foreground">{tr("Component settings are in Properties")}</span> : <>
        {selectedItem && !rendering && <>
          {(() => { const keys = openKeys([selectedItem], scene.models); const isOpen = keys.some((k) => props.open.includes(k)); return <Button size="icon" variant="ghost" className="size-7" title={isOpen ? tr("Close this cabinet") : tr("Open this cabinet")} aria-label={isOpen ? tr("Close this cabinet") : tr("Open this cabinet")} onClick={() => props.onOpen(isOpen ? props.open.filter((key) => !key.startsWith(`${selectedItem.id}:`)) : [...new Set([...props.open, ...keys])])}>{isOpen ? <DoorClosed className="size-3.5" /> : <DoorOpen className="size-3.5" />}</Button>; })()}
          {!isolatedItemId && selectedItem.snapshot.mount !== "worktop" && <Button size="icon" variant="ghost" className="size-7" title={tr("Isolate cabinet")} aria-label={tr("Isolate cabinet")} onClick={() => isolate(selectedItem.id)}><Layers className="size-3.5" /></Button>}
          <span className="mx-1 h-5 w-px bg-border" />
        </>}
        {!selectedPlate && <><Button size="icon" variant="ghost" className="size-7" title={tr("Turn left")} aria-label={tr("Turn left")} disabled={selectionLocked} onClick={() => props.onRotate(-90)}><RotateCcw className="size-3.5" /></Button>
        <Button size="icon" variant="ghost" className="size-7" title={tr("Turn right")} aria-label={tr("Turn right")} disabled={selectionLocked} onClick={() => props.onRotate(90)}><RotateCw className="size-3.5" /></Button></>}
        <Button size="icon" variant="ghost" className="size-7" title={tr("Duplicate selection")} aria-label={tr("Duplicate selection")} disabled={selectionLocked} onClick={props.onDuplicate}><Copy className="size-3.5" /></Button>
        <Button size="icon" variant="ghost" className="size-7 text-destructive hover:text-destructive" title={tr("Delete selection")} aria-label={tr("Delete selection")} disabled={selectionLocked && !selectedElement} onClick={() => { if (selectedElement) { onChange({ ...scene, elements: (((scene as any).elements ?? []) as RoomElement[]).filter((e) => e.id !== selectedElement.id) } as any); props.onSelect(""); return; } props.onRemove(); }}><Trash2 className="size-3.5" /></Button>
        </>}
      </div>}
    </div></div>}
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-2 lg:p-3">
      <div className={showroom ? "relative min-h-0 min-w-0 flex-1" : "relative min-h-[320px] min-w-0 flex-1 overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm"} {...(ready ? { "data-scene-ready": "true" } : {})} onPointerLeave={() => { setMeasureHoverPoints([]); setMeasureDepthIndex(0); lastMeasureCursor.current = null; }} onContextMenu={(e) => { if (e.target instanceof HTMLElement && e.target.tagName === "CANVAS") e.preventDefault(); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
        e.preventDefault(); if (readonly || rendering) return;
        const p = api.current?.floorPoint(e.clientX, e.clientY); if (!p) return;
        const id = e.dataTransfer.getData("application/kitchenflow-item"), kind = e.dataTransfer.getData("application/kitchenflow-decor");
        if (id) props.onDropItem(id, p); else if (kind) addDecor(kind, p);
      }}>
        {palette.sky && <div className="absolute inset-0"><Canvas shadows="soft" dpr={[1, 2]} gl={{ antialias: true, stencil: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping, powerPreference: "high-performance" }} onCreated={({ gl }) => { gl.toneMappingExposure = 1.12; }} camera={{ position: [target[0] + Math.max(3, b.width / 1300), 3.8, target[2] + Math.max(4, b.height / 1000)], fov, near: 0.05, far: 100 }} onPointerMissed={() => { if (!isolatedItemId) props.onSelect(""); setSelectedPartId(null); }}>
          <WcsTracker target={wcsRef} />
          <RoomScene {...props} wcs={wcs && !rendering} scene={previewScene} selected={rendering ? [] : props.selected} urls={urls} palette={{ ...palette, light: temperatureColor(appearance.kelvin) }} editable={!readonly && !rendering} open={props.open} isolatedItemId={isolatedItemId} selectedComponent={selectedPartId} exploded={exploded} sectionView={sectionView} measureMode={measureMode || !!plateKind} platePickMode={!!plateKind} platePreview={platePreview} movePickMode={moveStep === "grab" || anchorMove?.phase === "grab"} anchorPickMode={anchorMove?.phase === "grab"} anchorTargetMode={anchorMove?.phase === "target"} anchorHeight={anchorMove?.grab?.[1] ?? 0} onAnchorGrabPoint={receiveAnchorGrabPoint} onAnchorCursor={(point) => setAnchorMove((current) => current && current.phase === "target" ? { ...current, cursor: point } : current)} onAnchorTargetPoint={receiveAnchorTargetPoint} anchorFocusId={anchorMove?.phase === "grab" ? anchorMove.id : null} onMoveItem={moveItemById} onToggleDoor={toggleDoor} onMovePlate={(id) => startAnchorMove("plate", id)} onDeletePlate={(id) => onChange({ ...scene, plates: scene.plates.filter((p) => p.id !== id) })} moveTargetMode={moveStep === "target"} moveTargetPoints={moveTargetPoints} excludeSnapItemId={moveStep !== "idle" ? moveItemId : null} measurePoints={measurePoints} measurements={measurements} measureHoverPoints={measureHoverPoints} measureHoverKinds={measureHoverKinds} measureDepthIndex={measureDepthIndex} viewMode={viewMode} parallelView={projection === "parallel"} axisLocks={axisLocks} onMeasurePoint={addMeasurePoint} onMeasureHover={updateMeasureHover} onMoveGrabPoint={receiveMoveGrabPoint} onMoveTargetPoint={receiveMoveTargetPoint} moveSelectMode={moveStep === "choose-item"} onMoveItemSelected={selectMoveCabinet} moveHeight={moveHeight} moveGuide={(grabAsk || targetAsk) ? (() => { const ask=(grabAsk||targetAsk)!; const a=ask.edgeA,b=ask.edgeB,c=ask.corner; const other=(Math.hypot(c[0]-a[0],c[1]-a[1],c[2]-a[2])<Math.hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]))?b:a; const len=Math.hypot(other[0]-c[0],other[1]-c[1],other[2]-c[2]); const mm=Number(ask.value)||0; const t=len<1e-6?0:(mm/1000)/len; const p:[number,number,number]=[c[0]+(other[0]-c[0])*t,c[1]+(other[1]-c[1])*t,c[2]+(other[2]-c[2])*t]; return { a, b, corner: c, point: p }; })() : (moveLine ? { a: [moveLine.segment.a.x / 1000, moveHeight, moveLine.segment.a.y / 1000], b: [moveLine.segment.b.x / 1000, moveHeight, moveLine.segment.b.y / 1000], corner: [moveLine.corner.x / 1000, moveHeight, moveLine.corner.y / 1000], point: [moveLine.point.x / 1000, moveHeight, moveLine.point.y / 1000] } : undefined)} onMoveCursor={receiveMoveCursor} onSelectComponent={(partId) => setSelectedPartId(partId)} onMoveComponent={moveComponent} onCommitComponent={commitDraft} onResizeEdit={(info) => setResizeEdit(info)} onIsolate={isolate} onOpenSelected={openSelected} onCloseSelected={closeSelected} onShowProperties={showProperties} onToggle={(key) => props.onOpen(props.open.includes(key) ? props.open.filter((o) => o !== key) : [...props.open, key])} onDraft={(next) => { const updated = { ...next, items: syncItemAttachments(scene.items, next.items) }; pending.current = updated; setDraft(updated); }} onCommit={commitDraft} />
          <RenderViewport target={target} rendering={rendering} samples={samples} width={width} fov={fov} projection={projection} section={sectionEnabled ? { axis: sectionAxis, position: sectionPosition / 1000, flip: sectionFlip } : null} measureMode={measureMode || !!plateKind} onApi={onApi} onProgress={setProgress} onError={onError} onReady={onReady} />
        </Canvas></div>}
        {plateKind && <div className="absolute left-3 top-3 z-20 w-72 space-y-3 rounded-xl border border-primary/40 bg-background/95 p-4 shadow-xl">
          <div className="flex items-center justify-between"><strong className="text-sm">{plateKind === "toe" ? tr("Draw baseboard (plinth)") : tr("Draw top board")}</strong><Button size="icon" variant="ghost" aria-label={tr("Cancel")} onClick={stopPlate}><X className="size-4" /></Button></div>
          <p className="text-xs font-semibold" aria-live="polite">{platePoints.length === 0 ? tr("1 � Click a start point (cabinet corner/edge)") : platePoints.length === 1 ? tr("2 � Click an end point � board is placed automatically") : plateCurve && platePoints.length === 2 ? tr("3 � Click a point on the rounded front") : tr("Placing�")}</p>
          <p className="text-[11px] text-muted-foreground">{plateKind === "ceiling" ? tr("Vertical board placed on top of the picked cabinets (same as a baseboard, but on top).") : tr("Vertical board placed at floor level along the picked edge.")}</p>
          <div className="flex flex-wrap gap-1.5"><Button size="sm" variant={!plateCurve ? "secondary" : "outline"} aria-pressed={!plateCurve} onClick={() => { setPlateCurve(false); setPlatePoints((p) => p.slice(0, 2)); }}>{tr("Straight")}</Button><Button size="sm" variant={plateCurve ? "secondary" : "outline"} aria-pressed={plateCurve} onClick={() => { setPlateCurve(true); setPlatePoints((p) => p.slice(0, 2)); }}>{tr("Curved")}</Button><Button size="sm" variant={plateChain ? "secondary" : "outline"} aria-pressed={plateChain} onClick={() => setPlateChain(!plateChain)}>{tr("Chain")}</Button></div>
          <div className="grid grid-cols-2 gap-2">
            <Label className="space-y-1 text-xs">{tr("Board height (mm)")}<Input type="number" min={1} max={3000} value={plateHeight} onChange={(e) => setPlateHeight(Number(e.target.value))} /></Label>
            <Label className="space-y-1 text-xs">{tr("Board thickness (mm)")}<Input type="number" min={1} max={300} value={plateDepth} onChange={(e) => setPlateDepth(Number(e.target.value))} /></Label>
            {plateKind === "toe" && <Label className="space-y-1 text-xs">{tr("Elevation (mm)")}<Input type="number" min={-500} max={3000} value={plateZ} onChange={(e) => setPlateZ(Number(e.target.value))} /></Label>}
            <Label className="space-y-1 text-xs">{tr("Color")}<Input type="color" value={plateColor} onChange={(e) => setPlateColor(e.target.value)} /></Label>
          </div>
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setPlateSide(-plateSide)}>{tr("Flip side")}</Button><Button size="sm" variant="outline" disabled={!platePoints.length} onClick={() => setPlatePoints((p) => p.slice(0,-1))}>{tr("Undo point")}</Button>{plateChain && <Button size="sm" variant="secondary" onClick={stopPlate}>{tr("Done")}</Button>}</div>
          <p className="text-[10px] text-muted-foreground">{plateChain ? tr("Chain: each segment is placed automatically and the next starts from its end point. Done/Esc stops.") : tr("The board is placed automatically when you pick the last point.")} {tr("Tab cycles snap points.")}</p>
        </div>}
        {isolatedItem && moveStep === "idle" && <div className="absolute left-3 top-3 max-w-[calc(100%-24px)] rounded-xl border border-border/70 bg-background/85 px-3 py-2 text-xs shadow-lg backdrop-blur-md"><span className="font-semibold">{tr("Isolated cabinet")}</span><span className="mx-1.5 text-muted-foreground">·</span><span className="text-muted-foreground">{tr("Double-click a part to edit it")}</span></div>}
        {moveStep !== "idle" && <div className="absolute left-3 top-3 z-20 max-h-[calc(100%-24px)] w-[min(360px,calc(100%-24px))] overflow-y-auto rounded-lg border border-primary/30 bg-background/95 p-3 shadow-xl backdrop-blur" aria-live="polite"><div className="mb-3 flex items-start justify-between gap-3"><div><p className="text-xs font-semibold">{tr("Move cabinet")}</p><p className="mt-0.5 text-[10px] text-muted-foreground">{movingItem ? cabinetName(movingItem) : tr("Choose a cabinet")}</p></div><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={cancelMoveWorkflow}>{tr("Cancel")}</Button></div>
          {moveStep === "choose-item" && <div className="space-y-1"><p className="text-[11px] font-medium">{tr("Select the cabinet to move")}</p><p className="text-[10px] leading-relaxed text-muted-foreground">{tr("Click a cabinet in the room.")}</p></div>}
          {moveStep === "grab" && <div className="space-y-2"><p className="text-[11px] font-medium">{tr("1 · Pick a grab point")}</p><p className="text-[10px] leading-relaxed text-muted-foreground">{tr("The cabinet is isolated. Click a corner or the middle of an edge of any panel. Space jumps to the next nearby point.")}</p><p className="font-mono text-[10px] font-semibold" style={{ color: measureHoverPoints[measureDepthIndex] ? "#16a34a" : "#ea580c" }}>{measureHoverPoints[measureDepthIndex] ? tr`Nearby point ${measureDepthIndex + 1}/${measureHoverPoints.length} · ${formatXYZ(measureHoverPoints[measureDepthIndex]!)} — click to use, Space: next nearby point` : tr("Move near a corner or edge middle to snap — or click any point on the cabinet. Red = end/midpoint, blue = on ribbon")}</p>{grabAsk && <form className="space-y-1.5 rounded-md border border-primary/40 p-2" onSubmit={(e) => { e.preventDefault(); confirmGrabAsk(); }}>
              <p className="text-[11px] font-medium">{tr("Distance from closest endpoint (mm)")}</p>
              <p className="text-[10px] text-muted-foreground">{tr("Blue point is on a ribbon edge. Enter exact distance from the closest endpoint.")}</p>
              <div className="flex gap-1"><Input autoFocus type="number" step={1} value={grabAsk.value} className="h-8 text-right font-mono text-xs" onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setGrabAsk(null); } }} onChange={(e) => setGrabAsk({ ...grabAsk, value: e.target.value })} />
              <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-[10px]" onClick={() => { const a=grabAsk.edgeA,b=grabAsk.edgeB; const other = (Math.hypot(grabAsk.corner[0]-a[0], grabAsk.corner[1]-a[1], grabAsk.corner[2]-a[2]) < Math.hypot(grabAsk.corner[0]-b[0], grabAsk.corner[1]-b[1], grabAsk.corner[2]-b[2])) ? b : a; const len=Math.hypot(other[0]-grabAsk.corner[0],other[1]-grabAsk.corner[1],other[2]-grabAsk.corner[2])*1000; setGrabAsk({ ...grabAsk, corner: other, value: String(Math.round(len - (Number(grabAsk.value)||0))) }); }}>{tr("Other end")}</Button></div>
              <div className="flex gap-1"><Button type="submit" size="sm" className="h-7 flex-1 text-[10px]">{tr("Use point")}</Button><Button type="button" size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => setGrabAsk(null)}>{tr("Cancel")}</Button></div>
            </form>}<Button type="button" size="sm" variant="outline" className="h-7 w-full px-2 text-[10px]" onClick={useDefaultGrabPoint}>{tr("Use bottom-left-back point")}</Button><div className="grid grid-cols-2 gap-1"><Button type="button" size="sm" variant={!moveDistanceMode ? "secondary" : "outline"} className="h-8 px-2 text-[10px]" onClick={() => setMoveDistanceMode(false)}>{tr("Corner / midpoint")}</Button><Button type="button" size="sm" variant={moveDistanceMode ? "secondary" : "outline"} className="h-8 px-2 text-[10px]" onClick={() => { setMoveDistanceMode(true); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); }}>{tr("Distance from corner")}</Button></div>{moveDistanceMode && <><p className="text-[10px] text-muted-foreground">{tr("Pick the closest highlighted corner, then set the distance along its edge.")}</p><div className="grid grid-cols-[1fr_auto_96px] items-center gap-1.5"><Select value={moveEdgeAxis} onValueChange={(value) => setMoveEdgeAxis(value as "x" | "y" | "z")}><SelectTrigger className="h-8 text-[10px]" aria-label={tr("Grab edge axis")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="x">{tr("Width · X")}</SelectItem><SelectItem value="y">{tr("Height · Y")}</SelectItem><SelectItem value="z">{tr("Depth · Z")}</SelectItem></SelectContent></Select><div className="flex gap-0.5"><Button type="button" size="icon" variant={moveEdgeSign < 0 ? "secondary" : "outline"} className="size-8" aria-label={tr("Negative edge direction")} onClick={() => setMoveEdgeSign(-1)}>−</Button><Button type="button" size="icon" variant={moveEdgeSign > 0 ? "secondary" : "outline"} className="size-8" aria-label={tr("Positive edge direction")} onClick={() => setMoveEdgeSign(1)}>+</Button></div><Input type="number" min={0} step={1} value={moveEdgeDistance} className="h-8 text-right font-mono text-xs" aria-label={tr("Distance from closest corner in millimetres")} onChange={(event) => setMoveEdgeDistance(Math.max(0, Number(event.target.value) || 0))} /></div></>}</div>}
          {moveStep === "target" && <div className="space-y-2"><p className="text-[11px] font-medium">{tr("2 · Place the cabinet")}</p><p className="text-[10px] leading-relaxed text-muted-foreground">{tr("The cabinet hangs on your pointer by the grab point. Move to a corner or midpoint of a cabinet, a wall or the room and click to drop it. Space turns it 90°; on a slanted line it lines up with that line. Tab jumps to the next nearby point, Esc cancels.")}</p><div className="flex items-center gap-1.5"><Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-[10px]" onClick={() => setMoveTurn((turn) => (turn + 270) % 360)}><RotateCcw className="size-3" />90°</Button><Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-[10px]" onClick={() => setMoveTurn((turn) => (turn + 90) % 360)}><RotateCw className="size-3" />90°</Button><span className="font-mono text-[10px] text-muted-foreground">{hung ? `${Math.round(hung.rotation)}°` : ""}</span></div><div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={reselectGrabPoint}>{tr("Reselect grab point")}</Button><Button type="button" size="sm" variant={pendingNewId.current ? "secondary" : "outline"} className="h-7 px-2 text-[10px]" onClick={useDefaultGrabPoint}>{tr("Bottom-left-back grab")}</Button><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" disabled={measureHoverPoints.length < 2} onClick={() => setMeasureDepthIndex((c) => (c + 1) % Math.max(1, measureHoverPoints.length))}>{tr("Next snap point")}</Button></div>{targetAsk ? <form className="space-y-1.5 rounded-md border border-primary/40 p-2" onSubmit={(event) => { event.preventDefault(); confirmTargetAsk(); }}>
              <p className="text-[11px] font-medium">{tr("Distance from closest endpoint (mm)")}</p>
              <p className="text-[10px] text-muted-foreground">{tr("Blue point is on a ribbon edge. Enter exact distance from the closest endpoint.")}</p>
              <div className="flex gap-1"><Input autoFocus type="number" step={1} value={targetAsk.value} className="h-8 text-right font-mono text-xs" onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setTargetAsk(null); } }} onChange={(e) => setTargetAsk({ ...targetAsk, value: e.target.value })} />
              <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-[10px]" onClick={() => { const a=targetAsk.edgeA,b=targetAsk.edgeB; const other = (Math.hypot(targetAsk.corner[0]-a[0], targetAsk.corner[1]-a[1], targetAsk.corner[2]-a[2]) < Math.hypot(targetAsk.corner[0]-b[0], targetAsk.corner[1]-b[1], targetAsk.corner[2]-b[2])) ? b : a; const len=Math.hypot(other[0]-targetAsk.corner[0],other[1]-targetAsk.corner[1],other[2]-targetAsk.corner[2])*1000; setTargetAsk({ ...targetAsk, corner: other, value: String(Math.round(len - (Number(targetAsk.value)||0))) }); }}>{tr("Other end")}</Button></div>
              <div className="flex gap-1"><Button type="submit" size="sm" className="h-7 flex-1 text-[10px]">{tr("Place")}</Button><Button type="button" size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => setTargetAsk(null)}>{tr("Cancel")}</Button></div>
            </form> : moveAsk ? <form className="space-y-1.5 rounded-md border border-primary/40 p-2" onSubmit={(event) => { event.preventDefault(); placeHung(); }}>
            <label className="block text-[11px] font-medium" htmlFor="move-distance">{tr("Distance from the marked corner (mm)")}</label>
            <div className="flex gap-1"><Input id="move-distance" autoFocus type="number" step={1} value={moveAsk.value} className="h-8 text-right font-mono text-xs" onFocus={(event) => event.target.select()} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setMoveAsk(null); setGrabAsk(null); setTargetAsk(null); } }} onChange={(event) => setMoveAsk({ ...moveAsk, value: event.target.value })} />
              <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-[10px]" onClick={() => { const s = moveAsk.segment, other = Math.hypot(moveAsk.corner.x - s.a.x, moveAsk.corner.y - s.a.y) < 1 ? s.b : s.a, length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y); setMoveAsk({ ...moveAsk, corner: other, value: String(Math.max(0, Math.round(length - (Number(moveAsk.value) || 0)))) }); }}>{tr("Other corner")}</Button></div>
            <div className="flex gap-1"><Button type="submit" size="sm" className="h-7 flex-1 text-[10px]">{tr("Place")}</Button><Button type="button" size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => setMoveAsk(null)}>{tr("Cancel")}</Button></div>
          </form> : <Button type="button" size="sm" variant={moveFree ? "secondary" : "outline"} className="h-7 px-2 text-[10px]" aria-pressed={moveFree} onClick={() => setMoveFree((v) => !v)}>{tr("Place freely (no line)")}</Button>}{!moveAsk && <p className="font-mono text-[10px] font-semibold" style={{ color: measureHoverPoints[measureDepthIndex] ? "#16a34a" : "#ea580c" }}>{measureHoverPoints[measureDepthIndex] ? tr`Nearby point ${measureDepthIndex + 1}/${measureHoverPoints.length} · ${formatXYZ(measureHoverPoints[measureDepthIndex]!)} — click to drop, Tab: next nearby point` : moveLine ? tr`On the nearest line · ${Math.round(moveLine.measure)} mm from the marked corner — click to type the distance` : tr("Free · move near a corner or midpoint to snap. Red = end/midpoint, blue = on ribbon")}</p>}</div>}
        </div>}
        {anchorMove && <div className="absolute left-3 top-3 z-20 w-[min(340px,calc(100%-24px))] space-y-2 rounded-lg border border-primary/30 bg-background/95 p-3 shadow-xl backdrop-blur" aria-live="polite">
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold">{tr("Re-attach anchor / move")}</p><p className="mt-0.5 text-[10px] text-muted-foreground">{anchorMove.kind === "plate" ? tr(selectedPlate?.kind === "toe" ? "Baseboard" : "Top board") : tr("Object")}</p></div><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={cancelAnchorMove}>{tr("Cancel")}</Button></div>
          {anchorMove.phase === "grab" ? <><p className="text-[11px] font-medium">{tr("Pick a grab point")}</p><p className="text-[10px] leading-relaxed text-muted-foreground">{tr("The object is isolated and centred. Click a corner or the middle of an edge of the object. Space jumps to the next nearby point.")}</p><p className="font-mono text-[10px] font-semibold" style={{ color: measureHoverPoints[measureDepthIndex] ? "#16a34a" : "#ea580c" }}>{measureHoverPoints[measureDepthIndex] ? tr`Nearby point ${measureDepthIndex + 1}/${measureHoverPoints.length} · ${formatXYZ(measureHoverPoints[measureDepthIndex]!)} — click to use, Space: next nearby point` : tr("Move near a corner or edge middle to snap — or click any point on the object. Red = end/midpoint, blue = on ribbon")}</p><div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={useDefaultAnchorPoint}>{tr("Use default anchor point")}</Button><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" disabled={measureHoverPoints.length < 2} onClick={() => setMeasureDepthIndex((c) => (c + 1) % Math.max(1, measureHoverPoints.length))}>{tr("Next snap point")}</Button></div></> : <><p className="text-[11px] font-medium">{tr("Place the object")}</p><p className="text-[10px] leading-relaxed text-muted-foreground">{tr("The object follows your pointer by the grab point. Click to drop it, Esc cancels.")}</p><div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={reselectAnchorGrab}>{tr("Reselect grab point")}</Button><Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" disabled={measureHoverPoints.length < 2} onClick={() => setMeasureDepthIndex((c) => (c + 1) % Math.max(1, measureHoverPoints.length))}>{tr("Next snap point")}</Button></div></>}
        </div>}
        {selectedPart && isolatedItemId && <div className="absolute bottom-14 left-1/2 -translate-x-1/2 rounded-xl border border-primary/20 bg-background/90 px-3 py-2 text-xs font-medium shadow-lg backdrop-blur-md" aria-live="polite">{tx(selectedPart.name)}<span className="mx-2 text-muted-foreground">·</span><span className="font-mono text-muted-foreground">{selectedPart.size.map((v) => Math.round(v)).join(" × ")} {tr("mm")}</span></div>}
        {measureMode && <div className="absolute right-3 top-3 flex max-w-[calc(100%-24px)] items-start gap-3 rounded-xl border border-border/70 bg-background/90 px-3 py-2 text-xs shadow-lg backdrop-blur-md"><span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Ruler className="size-3.5" /></span><span className="min-w-0 space-y-1">{measureHoverPoints[measureDepthIndex] ? <><span className="block text-[10px] font-semibold text-primary">{measureHoverPoints.length > 1 ? tr`CORNER ${measureDepthIndex + 1}/${measureHoverPoints.length} · SPACE: DEEPER` : tr("CORNER SNAP")}</span><span className="block font-mono text-[10px]">{formatXYZ(measureHoverPoints[measureDepthIndex]!)}</span></> : <span className="block text-[10px] text-muted-foreground">{tr("Hover close to a part or layout corner to snap. Red = end/midpoint, blue = on ribbon")}</span>}{measurePoints.length > 0 && <><span className="block text-[10px] text-muted-foreground">{tr("MEASURED CORNERS")}</span>{measurePoints.map((point, index) => <span key={index} className="block font-mono text-[10px]">P{index + 1} {formatXYZ(point)}</span>)}{measurePoints.length === 2 && <><span className="block font-mono text-[10px] text-muted-foreground">{formatDelta(measurePoints[0]!, measurePoints[1]!)}</span><strong className="block font-mono text-sm">{tr("STRAIGHT LINE")} {Math.round(Math.hypot(measurePoints[1]![0] - measurePoints[0]![0], measurePoints[1]![1] - measurePoints[0]![1], measurePoints[1]![2] - measurePoints[0]![2]) * 1000)} {tr("mm")}</strong></>}</>}</span><Button className="h-7 px-2 text-xs" size="sm" variant="ghost" onClick={() => { setMeasurePoints([]); setMeasureHoverPoints([]); setMeasureHoverKinds([]); setMeasureHoverEdges([]); setMeasureDepthIndex(0); }}>{tr("Clear")}</Button></div>}
        {sectionEnabled && <div className="absolute bottom-3 right-3 z-10 w-[min(320px,calc(100%-24px))] space-y-3 rounded-lg border border-border/80 bg-background/95 p-3 text-xs shadow-xl backdrop-blur"><div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Scissors className="size-4 text-primary" /><div><p className="font-semibold">{tr("Cross section")}</p><p className="text-[10px] text-muted-foreground">{tr("Drag the plane or enter a position")}</p></div></div><div className="flex shrink-0 items-center gap-1"><Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => setSectionFlip((value) => !value)}>{tr("Flip side")}</Button><Button size="icon" variant="ghost" className="size-7" aria-label={tr("Close cross section")} onClick={() => setSectionEnabled(false)}><X className="size-3.5" /></Button></div></div><div className="grid grid-cols-[1fr_104px] items-center gap-2"><Select value={sectionAxis} disabled={rendering} onValueChange={(value) => setSectionAxis(value as "x" | "y" | "z")}><SelectTrigger className="h-8 text-xs" aria-label={tr("Cross-section axis")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="x">{tr("Width · X axis")}</SelectItem><SelectItem value="y">{tr("Height · Y axis")}</SelectItem><SelectItem value="z">{tr("Depth · Z axis")}</SelectItem></SelectContent></Select><Input className="h-8 bg-background text-right font-mono text-xs tabular-nums" aria-label={tr("Cross-section position in millimetres")} type="number" min={sectionDomain[0]} max={sectionDomain[1]} step={1} value={sectionPosition} disabled={rendering} onChange={(event) => { if (event.target.value === "") return; const value = Number(event.target.value); if (Number.isFinite(value)) setSectionFraction(Math.max(0, Math.min(1, (value - sectionDomain[0]) / (sectionDomain[1] - sectionDomain[0])))); }} /></div><input className="w-full accent-primary" aria-label={tr("Move cross-section plane")} type="range" min={sectionDomain[0]} max={sectionDomain[1]} step={1} value={sectionPosition} disabled={rendering} onChange={(event) => setSectionFraction((Number(event.target.value) - sectionDomain[0]) / (sectionDomain[1] - sectionDomain[0]))} /><p className="text-[10px] text-muted-foreground">{tr("Clips one side of the model along")} {sectionAxis.toUpperCase()}.</p></div>}
        {!plateKind && !readonly && !rendering && scene.plates.some((p) => p.roomId === room.id) && <div className="absolute bottom-16 left-3 z-10 max-h-36 overflow-y-auto rounded-lg border bg-background/95 p-2 shadow">{scene.plates.filter((p) => p.roomId === room.id).map((p, i) => <div key={p.id} className="flex items-center gap-2 text-xs"><button type="button" className={`min-w-0 flex-1 truncate rounded px-1 py-0.5 text-left ${props.selected.includes(p.id) ? "bg-primary/10 font-semibold" : "hover:bg-muted"}`} onClick={() => props.onSelect(p.id)}>{p.kind === "toe" ? tr("Baseboard") : tr("Top board")} {i+1} · {Math.abs(p.depth)} mm</button><Button size="icon" variant="ghost" className="size-6" title={tr("Re-attach anchor / move")} aria-label={tr("Re-attach anchor / move")} onClick={() => startAnchorMove("plate", p.id)}><Move className="size-3" /></Button><Button size="icon" variant="ghost" className="size-6" aria-label={tr("Delete plate")} onClick={() => onChange({ ...scene, plates: scene.plates.filter((v) => v.id !== p.id) })}><Trash2 className="size-3" /></Button></div>)}</div>}
        {resizeEdit && <form className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-primary/40 bg-background/96 px-3 py-2 shadow-xl backdrop-blur" onSubmit={(e) => { e.preventDefault(); applyResizeEdit(); }}>
          <span className="text-[11px] font-medium text-muted-foreground">{tr(resizeEdit.label)}</span>
          <Input autoFocus type="number" className="h-8 w-28 text-right font-mono text-xs" value={resizeEdit.value} onFocus={(e) => e.target.select()} onChange={(e) => setResizeEdit({ ...resizeEdit, value: Number(e.target.value) })} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setResizeEdit(null); } }} />
          <span className="text-[11px] text-muted-foreground">mm</span>
          <Button type="submit" size="sm" className="h-8 px-2 text-xs">{tr("Apply")}</Button>
          <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => setResizeEdit(null)}>{tr("Cancel")}</Button>
        </form>}
        {ready && !measureMode && !rendering && <div className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-3 rounded-xl border border-border/60 bg-background/75 px-3 py-2 text-[10px] text-muted-foreground shadow-sm backdrop-blur-md sm:flex"><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">{tr("Drag")}</kbd> {tr("Orbit")}</span><span className="h-3 w-px bg-border" /><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">{tr("Wheel")}</kbd> {tr("Zoom")}</span><span className="h-3 w-px bg-border" /><span><kbd className="mr-1 rounded border bg-muted px-1 py-0.5 font-mono text-[9px] text-foreground">{tr("Middle")}</kbd> {tr("Pan")}</span></div>}
                {!ready && <div className="absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur-sm"><div className="flex flex-col items-center gap-2 rounded-2xl border border-border/70 bg-card/90 px-6 py-5 text-center shadow-lg"><Loader2 className="size-5 animate-spin text-primary" /><div><p className="text-sm font-medium">{tr("Preparing your 3D workspace")}</p><p className="mt-1 text-xs text-muted-foreground">{tr("Loading the room and cabinet details…")}</p></div></div></div>}
        {ready && !rendering && !sectionEnabled && <div className="absolute bottom-[132px] right-1 flex flex-col items-center gap-1">
          {wcs && <WcsGizmo svgRef={wcsRef} onView={(v) => changeView(v)} />}
          <Button size="sm" variant={wcs ? "secondary" : "outline"} className="h-6 px-2 text-[11px]" aria-pressed={wcs} title={tr("Show or hide the WCS axes")} onClick={() => setWcs((v) => !v)}>{tr("WCS")}</Button>
        </div>}
        {ready && !rendering && <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background/90 shadow-sm backdrop-blur-md">
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title={tr("Zoom in (+)")} aria-label={tr("Zoom in")} onClick={() => api.current?.zoom(0.75)}><ZoomIn /></Button>
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title={tr("Zoom out (-)")} aria-label={tr("Zoom out")} onClick={() => api.current?.zoom(1 / 0.75)}><ZoomOut /></Button>
          <Button size="icon" variant="ghost" className="size-9 rounded-none" title={tr("Show the whole room")} aria-label={tr("Show the whole room")} onClick={() => api.current?.frame(target, [b.width / 1000, room.height / 1000, b.height / 1000])}><Maximize /></Button>
        </div>}
        {measureMode && !rendering && <div className="absolute bottom-3 left-3 max-h-[45%] w-64 max-w-[calc(100%-80px)] overflow-y-auto rounded-xl border border-border/70 bg-background/90 p-2 text-xs shadow-lg backdrop-blur-md">
          <div className="mb-1 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Measurements")}</span><label className="flex cursor-pointer items-center gap-1 text-[10px]"><input type="checkbox" checked={measureChain} onChange={(e) => setMeasureChain(e.target.checked)} />{tr("Chain")}</label></div>
          {measurements.length === 0 && <p className="text-[10px] leading-relaxed text-muted-foreground">{tr("Click two points. Every measurement stays in view until you remove it. Esc cancels the started one.")}</p>}
          {measurements.map((m, index) => <div key={index} className="flex items-center gap-1 border-t border-border/50 py-1"><span className="min-w-0 flex-1"><strong className="block font-mono text-[11px]">{index + 1}. {Math.round(Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]) * 1000)} {tr("mm")}</strong><span className="block truncate font-mono text-[9px] text-muted-foreground">{formatDelta(m[0], m[1])}</span></span><Button size="icon" variant="ghost" className="size-6 shrink-0" aria-label={tr`Remove measurement ${index + 1}`} onClick={() => setMeasurements((list) => list.filter((_, i) => i !== index))}><X /></Button></div>)}
          {measurements.length > 0 && <div className="mt-1 grid grid-cols-2 gap-1"><Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => { void navigator.clipboard?.writeText(measurements.map((m, i) => `${i + 1}\t${Math.round(Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]) * 1000)} mm\t${formatDelta(m[0], m[1])}`).join("\n")); toast.success(tr("Measurements copied")); }}><Copy />{tr("Copy")}</Button><Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => { setMeasurements([]); setMeasurePoints([]); }}><Trash2 />{tr("Clear all")}</Button></div>}
        </div>}
        {rendering && <div className="absolute bottom-3 left-3 right-3 flex items-center gap-3 rounded-xl border border-border/70 bg-background/90 p-3 shadow-lg backdrop-blur-md"><div className="min-w-0 flex-1"><div className="mb-1.5 flex items-center justify-between text-[11px]"><span className="font-medium">{tr("Rendering preview")}</span><span className="font-mono text-muted-foreground">{tx(progress)} / {tx(samples)}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.min(100, progress / samples * 100)}%` }} /></div></div><Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setRendering(false)}><Pause className="size-3.5" />{tr("Live view")}</Button></div>}
      </div>
          {!showroom && panel && <>
            <aside ref={inspector} className={`absolute right-3 top-3 z-40 max-h-[calc(100%-1.5rem)] w-[340px] overflow-y-auto rounded-2xl border border-border/70 bg-background/96 p-3 shadow-2xl backdrop-blur transition-opacity ${inspectorOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <div className="mb-3 flex items-center justify-between px-1"><div><p className="text-sm font-semibold tracking-tight">{tr("Properties")}</p><p className="text-[11px] text-muted-foreground">{selectedItem ? cabinetName(selectedItem) : selectedPlate ? tr(selectedPlate.kind === "toe" ? "Toe kick" : "Ceiling plate") : selectedDecor ? tx(decorEntry(selectedDecor.kind)?.label) ?? tx(selectedDecor.kind) : tr("Room and selection")}</p></div>{readonly ? <Badge variant="outline" className="text-[9px]">{tr("Read only")}</Badge> : <span className="text-[10px] text-muted-foreground">{tr("MM · DEG")}</span>}<Button type="button" size="icon" variant="ghost" className="size-7" aria-label={tr("Close panel")} onClick={() => { setInspectorPinned(false); setInspectorHover(false); }}><X className="size-4" /></Button></div>
        <Tabs value={panel} onValueChange={setTab}>{props.panel === undefined && <TabsList className="grid h-9 w-full grid-cols-4 rounded-xl bg-muted/60 p-1"><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="build">{tr("Build")}</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="room">{tr("Style")}</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="decor">{tr("Decor")}</TabsTrigger><TabsTrigger className="rounded-lg px-1 text-[11px] data-[state=active]:shadow-sm" value="render">{tr("Render")}</TabsTrigger></TabsList>}
          <TabsContent value="build" className="mt-3 space-y-3">
            <div className="rounded-xl border border-primary/10 bg-primary/[0.035] p-3"><div className="mb-1.5 flex items-center gap-2 text-xs font-semibold"><span className="flex size-6 items-center justify-center rounded-lg bg-primary/10 text-primary"><Layers className="size-3.5" /></span>{tr("Navigate the model")}</div><p className="text-[11px] leading-relaxed text-muted-foreground">{tr("Click to select. Drag a selected cabinet to move it. Drag empty space to orbit, scroll to zoom and use the middle mouse button to pan. Double-click a cabinet to edit its parts.")}</p></div>
            {!isolatedItemId && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">{tr("Doors & drawers")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Preview moving parts in the room")}</p></div>
              <div>{(() => { const keys = openKeys(scene.items.filter((i) => i.roomId === room.id), scene.models); const allOpen = keys.length > 0 && keys.every((k) => props.open.includes(k)); return <Button size="sm" variant="outline" className="h-8 w-full text-xs" disabled={rendering} title={allOpen ? tr("Close every door and drawer") : tr("Open every door and drawer")} onClick={() => props.onOpen(allOpen ? [] : keys)}>{allOpen ? <DoorClosed className="size-3.5" /> : <DoorOpen className="size-3.5" />}{allOpen ? tr("Close all") : tr("Open all")}</Button>; })()}</div>
            </div>}
            {!isolatedItemId && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">{tr("Countertops")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Create and refine worktop surfaces")}</p></div>
              <Button className="w-full" size="sm" disabled={readonly || rendering} onClick={() => props.onCountertop("auto")}><ScanLine />{tr("Detect surfaces")}</Button>
              <Button className="w-full" size="sm" variant="outline" disabled={readonly || rendering} onClick={() => props.onCountertop("piece")}><Plus />{tr("Add a piece")}</Button>
              <p className="text-[10px] leading-relaxed text-muted-foreground">{tr("Corners join into L or U shapes. Select a piece to refine its edges.")}</p>
            </div>}
            {!isolatedItemId && scene.items.some((i) => i.roomId === room.id && i.hidden) && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">{tr("Hidden cabinets")}</h3>{scene.items.filter((i) => i.roomId === room.id && i.hidden).map((item) => <Button key={item.id} size="sm" variant="outline" className="h-8 w-full justify-start text-xs" onClick={() => props.onSelect(item.id)}>{cabinetName(item)} {tr("· Show")}</Button>)}</div>}
            {selectedItem && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-xs font-semibold">{cabinetName(selectedItem)}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tx(selectedItem.snapshot.mount)} {tr("cabinet · dimensions in mm")}</p></div><Badge variant="outline" className="shrink-0 text-[9px]">{tr("Selected")}</Badge></div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg bg-muted/35 px-2.5 py-2"><Label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={!selectedItem.hidden} disabled={readonly || rendering} onChange={(e) => editItem({ ...selectedItem, hidden: !e.target.checked })} />{tr("Visible")}</Label><Label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={!!selectedItem.locked} disabled={readonly || rendering} onChange={(e) => editItem({ ...selectedItem, locked: e.target.checked })} />{tr("Lock object")}</Label></div>
              <div className="flex items-center justify-between rounded-lg bg-muted/35 px-2.5 py-2 text-[11px]"><span className="text-muted-foreground">{tr("Lock movement axis")}</span><div className="flex gap-2">{(["x", "y", "z"] as const).map((axis) => <Label key={axis} className="flex items-center gap-1"><input type="checkbox" aria-label={tr`Lock ${axis.toUpperCase()} axis`} checked={axisLocks[axis]} disabled={readonly || rendering || !!selectedItem.locked} onChange={(e) => setAxisLocks((current) => ({ ...current, [axis]: e.target.checked }))} />{axis.toUpperCase()}</Label>)}</div></div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-2">{([["x", "X position"], ["y", "Y position"], ["z", "Floor height"], ["w", "Width"], ["h", "Height"], ["d", "Depth"], ["rotation", "Rotation"]] as const).map(([key, label]) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{tx(label)} <span className="text-[9px]">{key === "rotation" ? "°" : tr("mm")}</span></Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={tx(label)} key={`${selectedItem.id}-${key}-${selectedItem[key]}`} defaultValue={selectedItem[key]} step={key === "rotation" || key === "x" || key === "y" || key === "z" ? 1 : 10} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && value !== selectedItem[key]) editPlacement(key, value); }} /></div>)}</div>
              {isolatedItemId === selectedItem.id && <div className="space-y-2 rounded-xl border border-border/70 bg-muted/15 p-2.5">
                <div className="flex items-center justify-between"><h4 className="flex items-center gap-2 text-xs font-semibold"><Layers className="size-3.5 text-primary" />{tr("Cabinet components")}</h4><span className="text-[10px] text-muted-foreground">{tx(componentParts.length)} {tr("parts")}</span></div>
                <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-border/60 bg-background p-1">
                  {componentParts.map((part) => <button key={part.id} type="button" className={`flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-muted ${selectedPartId === part.id ? "bg-primary/10 font-medium text-primary ring-1 ring-inset ring-primary/15" : ""}`} onClick={() => setSelectedPartId(part.id)}><span className="truncate">{tx(part.name)}</span><span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] capitalize text-muted-foreground">{tr(part.role)}</span></button>)}
                </div>
                {selectedPart && <div className="space-y-3 rounded-xl border border-primary/15 bg-background p-3 shadow-sm">
                  <div><h4 className="text-xs font-semibold">{tx(selectedPart.name)}</h4><p className="mt-0.5 text-[10px] capitalize text-muted-foreground">{tx(selectedPart.role)} {tr("· cabinet-local coordinates")}</p></div>
                  <div className="grid grid-cols-3 gap-1.5">{(["pos", "size"] as const).flatMap((kind) => ([0, 1, 2] as const).map((axis) => {
                    const labels = kind === "pos" ? ["X", "Y", "Z"] : ["Width", "Height", "Depth"];
                    const values = kind === "pos" ? selectedPart.pos : selectedPart.size;
                    return <div key={`${kind}-${axis}`}><Label className="mb-1 block text-[9px] text-muted-foreground">{kind === "pos" ? tr`Pos ${labels[axis]}` : tx(labels[axis])}</Label><Input className="h-8 bg-background px-2 text-[11px] tabular-nums" type="number" aria-label={`${selectedPart.name} ${kind} ${labels[axis]}`} key={`${selectedPart.id}-${kind}-${axis}-${values[axis]}`} defaultValue={Math.round(values[axis])} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (!Number.isFinite(value) || value === values[axis] || (kind === "size" && value <= 0)) return; const tuple = [...values] as [number, number, number]; tuple[axis] = value; editComponent(kind === "pos" ? { pos: tuple } : { size: tuple }); }} /></div>;
                  }))}</div>
                  <div><Label className="mb-1 block text-[9px] text-muted-foreground">{tr("Rotation · degrees")}</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={tr`${selectedPart.name} rotation`} key={`${selectedPart.id}-ry-${selectedPart.ry ?? 0}`} defaultValue={((selectedPart.ry ?? 0) * 180 / Math.PI).toFixed(1)} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value)) editComponent({ ry: value * Math.PI / 180 }); }} /></div>
                  <div className="space-y-2 rounded-lg bg-muted/30 p-2"><div><Label className="text-[10px] font-medium">{tr("Attachment")}</Label><p className="text-[9px] text-muted-foreground">{tr("Keep this part linked to another component")}</p></div><Select value={selectedItem.config?.partOverrides[selectedPart.id]?.attachment?.parentPartId ?? "none"} disabled={readonly || rendering || !!selectedItem.locked} onValueChange={(value) => setComponentAttachment(value === "none" ? null : value)}><SelectTrigger className="h-8 bg-background text-xs" aria-label={tr("Attach to component")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">{tr("No attachment")}</SelectItem>{componentParts.filter((part) => part.id !== selectedPart.id).map((part) => <SelectItem key={part.id} value={part.id}>{tx(part.name)} · {tx(part.role)}</SelectItem>)}</SelectContent></Select>
                    {selectedItem.config?.partOverrides[selectedPart.id]?.attachment && <><p className="text-[10px] text-muted-foreground">{tr("Offsets from the reference component centre (mm).")}</p><div className="grid grid-cols-3 gap-1">{([0, 1, 2] as const).map((axis) => { const attachment = selectedItem.config?.partOverrides[selectedPart.id]?.attachment; if (!attachment) return null; return <div key={axis}><Label className="text-[10px]">{tr("Offset")} {tx((["X", "Y", "Z"] as const)[axis])}</Label><Input type="number" aria-label={tr`Attachment offset ${axis}`} key={`${selectedPart.id}-offset-${axis}-${attachment.offset[axis]}`} defaultValue={Math.round(attachment.offset[axis])} step={1} disabled={readonly || rendering || !!selectedItem.locked} onBlur={(e) => { const value = Number(e.target.value); if (!Number.isFinite(value) || value === attachment.offset[axis]) return; const offset = [...attachment.offset] as [number, number, number]; offset[axis] = value; setComponentAttachment(attachment.parentPartId, offset); }} /></div>; })}</div></>}
                  </div>
                  <ColorField label={tr("Component finish")} value={selectedPart.color ?? selectedItem.config?.colors[selectedPart.role] ?? "#d8d5cf"} disabled={readonly || rendering || !!selectedItem.locked} onChange={(color) => editComponent({ color })} />
                  {selectedPart.color && <Button className="h-7 px-2 text-[10px]" size="sm" variant="ghost" disabled={readonly || rendering || !!selectedItem.locked} onClick={resetComponentFinish}>{tr("Use linked finish")}</Button>}
                </div>}
              </div>}
              {selectedItem.snapshot.mount === "worktop" && <div className="space-y-1">
                <Label className="text-xs">{tr("Extend an edge")}</Label>
                {(["left", "right", "back", "front"] as const).map((edge) => <div key={edge} className="grid grid-cols-[52px_1fr_1fr_1fr] items-center gap-1 text-xs"><span className="capitalize">{tr(edge)}</span>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={tr`Shorten ${edge} edge`} disabled={readonly || rendering} onClick={() => extend(edge, -50)}>−50</Button>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={tr`Extend ${edge} edge`} disabled={readonly || rendering} onClick={() => extend(edge, 50)}>+50</Button>
                  <Button size="sm" variant="outline" className="h-7 px-1" aria-label={tr`Extend ${edge} edge to the wall`} disabled={readonly || rendering} onClick={() => extend(edge, "wall")}>{tr("To wall")}</Button>
                </div>)}
              </div>}
            </div>}
            {selectedPlate && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-xs font-semibold">{selectedPlate.kind === "toe" ? tr("Baseboard") : tr("Top board")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Selected plate · dimensions in mm")}</p></div><Badge variant="outline" className="shrink-0 text-[9px]">{tr("Selected")}</Badge></div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-2">{([["height", "Board height"], ["depth", "Board thickness"], ["z", "Elevation"]] as const).map(([key, label]) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{tr(label)} <span className="text-[9px]">{tr("mm")}</span></Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={tr(label)} key={`${selectedPlate.id}-${key}-${selectedPlate[key]}`} defaultValue={selectedPlate[key]} step={1} disabled={readonly || rendering} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && value !== selectedPlate[key] && (key === "z" || value !== 0)) editPlate(key === "depth" ? { depth: Math.abs(value) * Math.sign(selectedPlate.depth || 1) } : { [key]: value } as Partial<RoomPlate>); }} /></div>)}
                <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Color")}</Label><Input type="color" aria-label={tr("Color")} value={selectedPlate.color} disabled={readonly || rendering} onChange={(e) => editPlate({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded border border-input bg-background" /></div></div>
              <div className="grid grid-cols-2 gap-2"><Button size="sm" variant="outline" className="h-8 text-xs" disabled={readonly || rendering} onClick={() => startAnchorMove("plate", selectedPlate.id)}><Move className="size-3.5" />{tr("Re-attach / move")}</Button><Button size="sm" variant="outline" className="h-8 text-xs text-destructive" disabled={readonly || rendering} onClick={() => onChange({ ...scene, plates: scene.plates.filter((p) => p.id !== selectedPlate.id) })}><Trash2 className="size-3.5" />{tr("Delete plate")}</Button></div>
            </div>}

            {selectedElement && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-xs font-semibold">{tr(selectedElement.kind === "door" ? "Door" : selectedElement.kind === "window" ? "Window" : "Radiator")} · {tx(selectedElement.variant)}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Customizable dimensions, colors and placement")}</p></div><Badge variant="outline" className="shrink-0 text-[9px]">{tr("Selected")}</Badge></div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-2">
                {([["width","Width (mm)"],["height","Height (mm)"],["depth","Depth (mm)"],["z","Elevation (mm)"],["rotation","Rotation °"]] as const).map(([key,label]) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{tr(label)}</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={tr(label)} key={`${selectedElement.id}-${key}-${(selectedElement as any)[key]}`} defaultValue={(selectedElement as any)[key]} step={key==="rotation"?5:10} disabled={readonly||rendering} onBlur={(e)=>{ const v=Number(e.target.value); if(Number.isFinite(v)) editElement({ [key]: v } as any); }} /></div>)}
                <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Color")}</Label><Input type="color" aria-label={tr("Color")} value={selectedElement.color} disabled={readonly||rendering} onChange={(e)=>editElement({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded border border-input bg-background" /></div>
                <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Frame color")}</Label><Input type="color" aria-label={tr("Frame color")} value={selectedElement.frameColor} disabled={readonly||rendering} onChange={(e)=>editElement({ frameColor: e.target.value })} className="h-8 w-full cursor-pointer rounded border border-input bg-background" /></div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] text-muted-foreground">{tr("Model type")}</Label>
                <div className="flex flex-wrap gap-1.5">{((selectedElement.kind==="door"?[["modern","Modern"],["panel","Panel"],["classic","Classic"],["glass","Glass"],["french","French"],["sliding","Sliding"],["double","Double"],["industrial","Industrial"],["pivot_wood","Pivot wood"],["steel_frame","Steel frame"]]: selectedElement.kind==="window"?[["modern","Modern"],["fixed","Fixed"],["sliding","Sliding"],["casement","Casement"],["tilt_turn","Tilt & turn"],["arched","Arched"],["industrial","Industrial grid"],["skylight_frame","Skylight"],["bay","Bay window"]]: [["panel","Panel"],["vertical","Vertical"],["column","Column"],["towel","Towel warmer"],["convector","Convector"],["cast_iron","Cast iron"],["designer_black","Designer black"]]) as [string,string][]).map(([v,l]) => <Button key={v} size="sm" variant={selectedElement.variant===v?"secondary":"outline"} className="h-7 px-2 text-[10px]" disabled={readonly||rendering} onClick={()=>editElement({variant:v})}>{tr(l)}</Button>)}</div>
              </div>
              {(selectedElement.kind==="door" || selectedElement.kind==="window") && <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Open %")}</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" min={0} max={100} value={selectedElement.open ?? 0} disabled={readonly||rendering} onChange={(e)=>editElement({ open: Math.max(0, Math.min(100, Number(e.target.value))) })} /></div>}
              <Button size="sm" variant="outline" className="h-8 w-full text-xs text-destructive" disabled={readonly||rendering} onClick={() => { onChange({ ...scene, elements: (((scene as any).elements ?? []) as RoomElement[]).filter((e) => e.id !== selectedElement.id) } as any); props.onSelect(""); }}><Trash2 className="size-3.5" />{tr("Delete element")}</Button>
            </div>}
          </TabsContent>
          <TabsContent value="room" className="mt-3 space-y-3">
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">{tr("Room finishes")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Realistic materials with predefined color and structure")}</p></div>
              <Choice label={tr("Wall finish")} value={appearance.wall} values={["paint", "plaster", "limewash", "wallpaper", "brick", "stone", "concrete", "microcement", "wood_panels"]} disabled={readonly || rendering} onChange={(v) => { const wall = appearanceSchema.shape.wall.parse(v); patchAppearance({ wall, wallColor: WALL_PRESETS[wall]?.color ?? appearance.wallColor }); }} />
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Wall tone")}</Label><div className="flex items-center gap-2"><input aria-label={tr("Wall colour")} type="color" value={appearance.wallColor} disabled={readonly || rendering} onChange={(e) => patchAppearance({ wallColor: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-input bg-background" /><span className="text-[10px] text-muted-foreground">{WALL_PRESETS[appearance.wall]?.label ?? tr("Custom")}</span></div></div>
              </div>
              <Choice label={tr("Floor finish")} value={appearance.floor} values={["wood", "oak", "walnut", "herringbone", "tile", "marble", "limestone", "terrazzo", "concrete", "microcement"]} disabled={readonly || rendering} onChange={(v) => { const floor = appearanceSchema.shape.floor.parse(v); patchAppearance({ floor, floorColor: FLOOR_PRESETS[floor]?.color ?? appearance.floorColor }); }} />
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="mb-1 block text-[10px] text-muted-foreground">{tr("Floor tone")}</Label><div className="flex items-center gap-2"><input aria-label={tr("Floor colour")} type="color" value={appearance.floorColor} disabled={readonly || rendering} onChange={(e) => patchAppearance({ floorColor: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-input bg-background" /><span className="text-[10px] text-muted-foreground">{FLOOR_PRESETS[appearance.floor]?.label ?? tr("Custom")}</span></div></div>
              </div>
              <p className="text-[10px] text-muted-foreground">{tr("Each finish uses a realistic texture/structure. Tone adjusts the natural material color.")}</p>
            </div>
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3">
              <div><h3 className="text-xs font-semibold">{tr("Openings & technical points")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Add doors, windows and heating. Select an element in 3D to customize size, color and type.")}</p></div>
              {([
                ["door","Doors", [["modern","Modern","/thumbs/elements/door-modern.svg"],["panel","Panel","/thumbs/elements/door-panel.svg"],["classic","Classic","/thumbs/elements/door-classic.svg"],["glass","Glass","/thumbs/elements/door-glass.svg"],["french","French","/thumbs/elements/door-french.svg"],["sliding","Sliding","/thumbs/elements/door-sliding.svg"],["double","Double","/thumbs/elements/door-double.svg"],["industrial","Industrial","/thumbs/elements/door-industrial.svg"],["pivot_wood","Pivot wood","/thumbs/elements/door-pivot_wood.svg"],["steel_frame","Steel frame","/thumbs/elements/door-steel_frame.svg"]]],
                ["window","Windows", [["modern","Modern","/thumbs/elements/window-modern.svg"],["fixed","Fixed","/thumbs/elements/window-fixed.svg"],["sliding","Sliding","/thumbs/elements/window-sliding.svg"],["casement","Casement","/thumbs/elements/window-casement.svg"],["tilt_turn","Tilt & turn","/thumbs/elements/window-tilt_turn.svg"],["arched","Arched","/thumbs/elements/window-arched.svg"],["industrial","Industrial grid","/thumbs/elements/window-industrial.svg"],["skylight_frame","Skylight","/thumbs/elements/window-skylight_frame.svg"],["bay","Bay window","/thumbs/elements/window-bay.svg"]]],
                ["radiator","Heating", [["panel","Panel radiator","/thumbs/elements/radiator-panel.svg"],["vertical","Vertical radiator","/thumbs/elements/radiator-vertical.svg"],["column","Column radiator","/thumbs/elements/radiator-column.svg"],["towel","Towel warmer","/thumbs/elements/radiator-towel.svg"],["convector","Convector","/thumbs/elements/radiator-convector.svg"],["cast_iron","Cast iron","/thumbs/elements/radiator-cast_iron.svg"],["designer_black","Designer black","/thumbs/elements/radiator-designer_black.svg"]]],
              ] as [string,string,[string,string,string][]][]).map(([kind,label,items]) => (
                <div key={kind}><p className="mb-1 text-[10px] font-medium text-muted-foreground">{tr(label)}</p><div className="grid grid-cols-4 gap-1.5">{items.map(([v,l,img]) => <button key={v} type="button" title={tr(l)} aria-label={tr(`Add ${l}`)} disabled={readonly||rendering} onClick={() => addElement(kind as any, v)} className="group min-w-0 overflow-hidden rounded-xl border border-border/70 bg-background p-1 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm disabled:opacity-50"><span className="relative block aspect-square overflow-hidden rounded-lg bg-muted/40"><img src={img} alt={tr(l)} loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover transition-transform group-hover:scale-105" /></span><span className="mt-1 block truncate px-0.5 text-[9px] font-medium">{tr(l)}</span></button>)}</div></div>
              ))}
            </div>
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">{tr("Lighting")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Balance the scene for a natural preview")}</p></div><Choice label={tr("Lighting mood")} value={appearance.lighting} values={["day", "evening", "studio"]} disabled={readonly || rendering} onChange={(v) => patchAppearance({ lighting: v === "evening" ? "evening" : v === "studio" ? "studio" : "day" })} /><Range label={tr("Brightness")} value={appearance.intensity} min={0.2} max={5} step={0.1} disabled={readonly || rendering} onChange={(intensity) => patchAppearance({ intensity })} /><Range label={tr("Light temperature")} value={appearance.kelvin} min={2200} max={6500} step={100} disabled={readonly || rendering} onChange={(kelvin) => patchAppearance({ kelvin })} /><Range label={tr("Sun direction")} value={appearance.sunAngle} min={0} max={360} step={5} disabled={readonly || rendering} onChange={(sunAngle) => patchAppearance({ sunAngle })} /></div>
            <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">{tr("Room details")}</h3>{[["Under-cabinet lights", appearance.underCabinet, (underCabinet: boolean) => patchAppearance({ underCabinet })], ["Cutaway walls", appearance.cutaway, (cutaway: boolean) => patchAppearance({ cutaway })], ["Ceiling", appearance.ceiling, (ceiling: boolean) => patchAppearance({ ceiling })], ["Ceiling spotlights", appearance.spots, (spots: boolean) => patchAppearance({ spots })]].map(([label, checked, onChange]) => <Label key={label as string} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-[11px] text-muted-foreground hover:bg-muted/40"><span>{label as string}</span><input type="checkbox" disabled={readonly || rendering} checked={checked as boolean} onChange={(e) => (onChange as (checked: boolean) => void)(e.target.checked)} /></Label>)}</div>
            <div className="rounded-xl border border-border/70 bg-card p-3"><Range label={tr("Camera field of view")} value={fov} min={25} max={85} step={1} disabled={rendering} onChange={setFov} /></div>
          </TabsContent>
          <TabsContent value="decor" className="mt-3 space-y-3">
            <div className="rounded-xl border border-border/70 bg-card p-3 space-y-3">
              <div><h3 className="text-xs font-semibold">{tr("Doors, windows & heating")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Place realistic elements. Select to customize size, depth and color.")}</p></div>
              {([
                ["door","Doors", [["modern","Modern","/thumbs/elements/door-modern.svg"],["panel","Panel","/thumbs/elements/door-panel.svg"],["classic","Classic","/thumbs/elements/door-classic.svg"],["glass","Glass","/thumbs/elements/door-glass.svg"],["french","French","/thumbs/elements/door-french.svg"],["sliding","Sliding","/thumbs/elements/door-sliding.svg"],["double","Double","/thumbs/elements/door-double.svg"],["industrial","Industrial","/thumbs/elements/door-industrial.svg"],["pivot_wood","Pivot wood","/thumbs/elements/door-pivot_wood.svg"],["steel_frame","Steel frame","/thumbs/elements/door-steel_frame.svg"]]],
                ["window","Windows", [["modern","Modern","/thumbs/elements/window-modern.svg"],["fixed","Fixed","/thumbs/elements/window-fixed.svg"],["sliding","Sliding","/thumbs/elements/window-sliding.svg"],["casement","Casement","/thumbs/elements/window-casement.svg"],["tilt_turn","Tilt & turn","/thumbs/elements/window-tilt_turn.svg"],["arched","Arched","/thumbs/elements/window-arched.svg"],["industrial","Industrial grid","/thumbs/elements/window-industrial.svg"],["skylight_frame","Skylight","/thumbs/elements/window-skylight_frame.svg"],["bay","Bay window","/thumbs/elements/window-bay.svg"]]],
                ["radiator","Heating", [["panel","Panel radiator","/thumbs/elements/radiator-panel.svg"],["vertical","Vertical radiator","/thumbs/elements/radiator-vertical.svg"],["column","Column radiator","/thumbs/elements/radiator-column.svg"],["towel","Towel warmer","/thumbs/elements/radiator-towel.svg"],["convector","Convector","/thumbs/elements/radiator-convector.svg"],["cast_iron","Cast iron","/thumbs/elements/radiator-cast_iron.svg"],["designer_black","Designer black","/thumbs/elements/radiator-designer_black.svg"]]],
              ] as [string,string,[string,string,string][]][]).map(([kind,label,items]) => (
                <div key={kind}><p className="mb-1 text-[10px] font-medium text-muted-foreground">{tr(label)}</p><div className="grid grid-cols-4 gap-1.5">{items.map(([v,l,img]) => <button key={v} type="button" title={tr(l)} aria-label={tr(`Add ${l}`)} disabled={readonly||rendering} onClick={() => addElement(kind as any, v)} className="group min-w-0 overflow-hidden rounded-xl border border-border/70 bg-background p-1 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm disabled:opacity-50"><span className="relative block aspect-square overflow-hidden rounded-lg bg-muted/40"><img src={img} alt={tr(l)} loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover transition-transform group-hover:scale-105" /></span><span className="mt-1 block truncate px-0.5 text-[9px] font-medium">{tr(l)}</span></button>)}</div></div>
              ))}
            </div>
            <div className="rounded-xl border border-border/70 bg-card p-3"><div className="mb-2.5"><h3 className="text-xs font-semibold">{tr("Add an object")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Choose a category, then click or drag into the room")}</p></div><div className="flex gap-1 overflow-x-auto pb-2">{DECOR_CATEGORIES.map((c) => <Button key={c} size="sm" variant={c === category ? "secondary" : "ghost"} className="h-7 shrink-0 rounded-lg px-2 text-[10px]" onClick={() => setCategory(c)}>{tx(c)}</Button>)}</div>
              <div className="grid grid-cols-3 gap-2">{DECOR.filter((d) => d.category === category).map((d) => <button key={d.kind} type="button" title={tx(d.label)} aria-label={tr`Add ${d.label}`} disabled={readonly || rendering} draggable={!readonly && !rendering} onDragStart={(e) => e.dataTransfer.setData("application/kitchenflow-decor", d.kind)} onClick={() => addDecor(d.kind)} className="group min-w-0 overflow-hidden rounded-xl border border-border/70 bg-background p-1.5 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><span className="relative block aspect-square overflow-hidden rounded-lg bg-gradient-to-b from-muted/30 to-muted/70">{d.thumb ? <img src={d.thumb} alt={tx(d.label)} loading="lazy" draggable={false} className="absolute inset-0 size-full object-contain p-1 transition-transform group-hover:scale-105" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} /> : null}<span className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-1 text-muted-foreground/70"><svg viewBox="0 0 24 24" className="size-7 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{d.category==="Plants"?<><path d="M12 20V10"/><path d="M12 10c-3 0-6-2-7-6 4 0 7 2 7 6Z"/><path d="M12 12c3 0 6-2 7-6-4 0-7 2-7 6Z"/><path d="M8 20h8"/></>:d.category==="Lighting"?<><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12c.7.6 1 1.2 1 2h6c0-.8.3-1.4 1-2A7 7 0 0 0 12 2Z"/></>:d.category==="Furniture"?<><path d="M6 20v-6h12v6"/><path d="M6 14V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6"/><path d="M6 10h12"/></>:d.category==="Wall & shelf"?<><rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m21 15-4.5-4.5L5 22"/></>:<><path d="M8 3h8l1 7c0 5-2 9-5 9s-5-4-5-9l1-7Z"/><path d="M9 7h6"/></>}</svg></span></span><span className="mt-1.5 block truncate px-0.5 text-[10px] font-medium">{tx(d.label)}</span><span className="block truncate px-0.5 text-[9px] text-muted-foreground">{d.height ? `${Math.round(d.height*100)} cm` : d.hang ? tr("ceiling") : d.wall ? tr("wall") : ""}</span></button>)}</div></div>
            {selectedDecor && <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold capitalize">{tx(decorEntry(selectedDecor.kind)?.label) ?? tx(selectedDecor.kind)}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Placement and orientation")}</p></div><div className="grid grid-cols-2 gap-2">{(["x", "y", "z", "rotation", "scale"] as const).map((key) => <div key={key}><Label className="mb-1 block text-[10px] text-muted-foreground">{key === "rotation" ? tr("Angle · °") : key === "scale" ? tr("Scale") : tr`Position ${key.toUpperCase()} · mm`}</Label><Input className="h-8 bg-background text-xs tabular-nums" type="number" aria-label={tr`Decor ${key}`} key={`${selectedDecor.id}-${key}-${selectedDecor[key]}`} defaultValue={selectedDecor[key]} step={key === "scale" ? 0.1 : 1} disabled={readonly || rendering} onBlur={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && (key !== "z" || value >= 0) && (key !== "scale" || value >= 0.05 && value <= 5)) editDecor({ [key]: value }); }} /></div>)}</div><Button variant="outline" size="sm" className="h-8 w-full text-xs" disabled={readonly || rendering} onClick={() => onChange({ ...scene, decor: scene.decor.filter((d) => d.id !== selectedDecor.id) })}><Trash2 className="size-3.5" />{tr("Remove object")}</Button></div>}
            {scene.decor.some((d) => d.roomId === room.id) && <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><h3 className="text-xs font-semibold">{tr("In this room")}</h3><div className="grid grid-cols-4 gap-1.5">{scene.decor.filter((d) => d.roomId === room.id).map((d) => { const entry = decorEntry(d.kind); return <button key={d.id} type="button" title={tx(entry?.label) ?? tx(d.kind)} aria-label={tr`Select ${entry?.label ?? d.kind}`} onClick={() => props.onSelect(d.id)} className={`overflow-hidden rounded-lg border bg-background p-0.5 transition ${props.selected.includes(d.id) ? "border-primary ring-2 ring-primary/15" : "border-border hover:border-primary/40"}`}>{entry?.thumb ? <img src={entry.thumb} alt={tx(entry.label)} loading="lazy" className="aspect-square w-full object-contain" /> : <span className="flex aspect-square items-center justify-center rounded bg-muted/40 p-1 text-[9px] font-medium text-muted-foreground text-center leading-tight">{tx(entry?.label ?? d.kind)}</span>}</button>; })}</div></div>}
          </TabsContent>
          <TabsContent value="render" className="mt-3 space-y-3">
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">{tr("Render quality")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Balance detail and render time")}</p></div><div className="grid grid-cols-4 gap-1">{([["Draft", 1280, 128], ["Good", 1920, 512], ["High", 2560, 1536], ["Ultra", 3840, 4096]] as const).map(([name, w, n]) => <Button key={name} type="button" size="sm" variant={width === w && samples === n ? "secondary" : "outline"} className="h-8 px-1 text-[11px]" disabled={rendering} onClick={() => { setWidth(w); setSamples(n); }}>{tx(name)}</Button>)}</div><Choice label={tr("Image width")} value={String(width)} values={["1280", "1920", "2560", "3840"]} disabled={rendering} onChange={(v) => setWidth(Number(v))} /><Choice label={tr("Samples")} value={String(samples)} values={["64", "256", "512", "1024", "2048", "4096"]} disabled={rendering} onChange={(v) => setSamples(Number(v))} /><Button className="w-full" size="sm" disabled={!ready} onClick={() => { setRenderError(""); setProgress(0); setRendering(!rendering); }}>{rendering ? <Pause /> : <Play />}{rendering ? tr("Stop rendering") : tr("Start path-traced render")}</Button>{renderError && <p role="alert" className="text-xs text-destructive">{tx(renderError)}</p>}<Button variant="outline" className="w-full" size="sm" disabled={!ready || readonly || busy} onClick={() => void capture(true)}>{busy ? <Loader2 className="animate-spin" /> : <Image />}{tr("Save image to gallery")}</Button></div>
            <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3"><div><h3 className="text-xs font-semibold">{tr("Saved viewpoints")}</h3><p className="mt-0.5 text-[10px] text-muted-foreground">{tr("Return to a useful camera angle")}</p></div><div className="flex gap-2"><Input className="h-8 bg-background text-xs" aria-label={tr("Viewpoint name")} value={cameraName} onChange={(e) => setCameraName(e.target.value)} placeholder={tr("Name this view")} disabled={readonly} /><Button size="sm" variant="outline" className="h-8 shrink-0" aria-label={tr("Save viewpoint")} disabled={readonly || rendering} onClick={() => { const view = api.current?.camera(); if (view) { onChange({ ...scene, cameras: [...scene.cameras, { ...view, id: crypto.randomUUID(), roomId: room.id, name: cameraName || `View ${scene.cameras.length + 1}` }] }); setCameraName(""); toast.success(tr("Viewpoint saved")); } }}><Camera className="size-3.5" /></Button></div>
            </div>
            {scene.cameras.filter((c) => c.roomId === room.id).map((c) => <div key={c.id} className="flex items-center gap-1"><Button variant="outline" size="sm" className="min-w-0 flex-1 justify-start truncate" disabled={rendering} onClick={() => { api.current?.restore(c); setFov(c.fov); }}><Camera />{tx(c.name)}</Button><Button variant="ghost" size="icon" aria-label={tr`Delete ${c.name}`} disabled={readonly} onClick={() => onChange({ ...scene, cameras: scene.cameras.filter((v) => v.id !== c.id) })}><Trash2 /></Button></div>)}
            <h3 className="text-sm font-medium">{tr("Project gallery")}</h3>
            {scene.renders.filter((r) => r.roomId === room.id).map((r) => <div key={r.id} className="space-y-1">{renderUrls[r.id] && <a href={renderUrls[r.id]} target="_blank" rel="noopener noreferrer"><img src={renderUrls[r.id]} alt={tx(r.name)} className="aspect-video w-full rounded object-cover" /></a>}<div className="flex items-center gap-1"><span className="min-w-0 flex-1 truncate text-xs">{tx(r.name)}</span><Button size="icon" variant="ghost" className="size-7" aria-label={tr`Remove image ${r.name}`} disabled={readonly} onClick={() => onChange({ ...scene, renders: scene.renders.filter((v) => v.id !== r.id) })}><Trash2 className="size-3" /></Button></div></div>)}
          </TabsContent>
        </Tabs>
      </aside></>}
    </div>
  </div>;
}

function Choice({ label, value, values, disabled, onChange }: { label: string; value: string; values: string[]; disabled: boolean; onChange: (v: string) => void }) {
  return <div className="space-y-1"><Label className="text-xs">{tx(label)}</Label><Select value={value} disabled={disabled} onValueChange={onChange}><SelectTrigger aria-label={tx(label)}><SelectValue /></SelectTrigger><SelectContent>{values.map((v) => <SelectItem key={v} value={v} className="capitalize">{tr(v)}</SelectItem>)}</SelectContent></Select></div>;
}
const FLOOR_PRESETS: Record<string, { color: string; label: string }> = {
  wood: { color: "#c9a97a", label: "Natural oak planks" },
  oak: { color: "#d8c09a", label: "Light oak" },
  walnut: { color: "#8a6348", label: "Dark walnut" },
  herringbone: { color: "#c8a97a", label: "Herringbone oak" },
  tile: { color: "#d8d5cf", label: "Ceramic tile" },
  marble: { color: "#eceae6", label: "Carrara marble" },
  limestone: { color: "#ddd6c8", label: "Limestone" },
  terrazzo: { color: "#d9d4cb", label: "Terrazzo" },
  concrete: { color: "#b8b8b4", label: "Polished concrete" },
  microcement: { color: "#cfcfca", label: "Microcement" },
};
const WALL_PRESETS: Record<string, { color: string; label: string }> = {
  paint: { color: "#f2efe9", label: "Warm white paint" },
  plaster: { color: "#ece8df", label: "Fine plaster" },
  limewash: { color: "#e8e1d4", label: "Limewash" },
  wallpaper: { color: "#e7e1d8", label: "Textured wallpaper" },
  brick: { color: "#c57a63", label: "Brick" },
  stone: { color: "#d2ccc2", label: "Natural stone" },
  concrete: { color: "#c2c2be", label: "Concrete" },
  microcement: { color: "#d4d2cc", label: "Microcement" },
  wood_panels: { color: "#caa77d", label: "Wood panels" },
};

const pointKey = (point: [number, number, number]) => point.map((value) => Math.round(value * 1000)).join(",");
/** Corners (and the middles of the edges) of a placed item's box, in room metres. */
function boxPoints(item: Pick<Scene["items"][number], "x" | "y" | "z" | "w" | "h" | "d" | "rotation">, midpoints: boolean): [number, number, number][] {
  const xs = [0, item.w], ys = [0, item.h], zs = [0, item.d];
  const local = xs.flatMap((x) => ys.flatMap((y) => zs.map((z) => [x, y, z] as [number, number, number])));
  if (midpoints) local.push(...ys.flatMap((y) => zs.map((z) => [item.w / 2, y, z] as [number, number, number])), ...xs.flatMap((x) => zs.map((z) => [x, item.h / 2, z] as [number, number, number])), ...xs.flatMap((x) => ys.map((y) => [x, y, item.d / 2] as [number, number, number])));
  const angle = item.rotation * Math.PI / 180;
  return local.map(([x, y, z]) => [(item.x + x * Math.cos(angle) - z * Math.sin(angle)) / 1000, (item.z + y) / 1000, (item.y + x * Math.sin(angle) + z * Math.cos(angle)) / 1000]);
}
function formatXYZ([x, y, z]: [number, number, number]) { return `X ${Math.round(x * 1000)} · Y ${Math.round(y * 1000)} · Z ${Math.round(z * 1000)} mm`; }
function formatDelta(from: [number, number, number], to: [number, number, number]) { return `ΔX ${Math.round((to[0] - from[0]) * 1000)} · ΔY ${Math.round((to[1] - from[1]) * 1000)} · ΔZ ${Math.round((to[2] - from[2]) * 1000)} mm`; }
function ColorField({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return <Label className="flex items-center justify-between text-xs">{tx(label)}<input aria-label={tx(label)} type="color" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-input bg-background" /></Label>;
}
function Range({ label, value, min, max, step, disabled, onChange }: { label: string; value: number; min: number; max: number; step: number; disabled: boolean; onChange: (v: number) => void }) {
  return <div className="space-y-1"><Label className="flex justify-between text-xs">{tx(label)}<span className="tabular-nums text-muted-foreground">{tx(value)}</span></Label><input aria-label={tx(label)} type="range" className="w-full accent-accent" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}
function temperatureColor(kelvin: number): string {
  const t = kelvin / 100;
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${clamp(t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.133))}${clamp(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755))}${clamp(t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04)}`;
}
