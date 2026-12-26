import { tr, tx } from "@/lib/i18n";
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Html, Lightformer, Line, useGLTF } from "@react-three/drei";
import { DoorClosed, DoorOpen, Pencil, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { AlwaysStencilFunc, EqualStencilFunc, ReplaceStencilOp, BackSide, Box3, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Plane, RepeatWrapping, Shape, SRGBColorSpace, TextureLoader, Vector3, type Group, type InterleavedBufferAttribute, type Ray, type Texture } from "three";
import type { Material } from "@/lib/library";
import { rankPickCandidates } from "@/lib/planner/point-picker";
import { RoomPlateMesh } from "./RoomPlateMesh";
import type { RoomPlate } from "@/lib/planner/model";
import type { Scene, Room, Placed, Decor } from "@/lib/planner/model";
import { bounds, distance, projectOnWall, resizePlaced, snapGrid, snapPlacement, surfaceHeight, type Edge } from "@/lib/planner/geometry";
import { resolveSlots } from "@/lib/planner/finishes";
import { buildCabinet, deriveConfig, LIMITS, SHEEN_ROUGHNESS, type Mover, type Part, type Role } from "@/lib/planner/cabinet";
import { decorEntry, type DecorEntry } from "@/lib/planner/decor";
import { SURFACE_SIZE, surfaceTexture, type SurfaceKind } from "./surfaces";
import { skyUrls, viewUrl, useImageTexture, usePbr, type PbrKind } from "./textures";

export type SurfacePalette = { carcass: string; front: string; handle: string; floor: string; wall: string; sky: string; light: string };
export type SceneProps = {
  scene: Scene; room: Room; materials: Material[]; urls: Record<string, string>; palette: SurfacePalette; selected: string[];
  /** Cabinets and decor can be dragged and resized directly in the view. */
  editable: boolean;
  onSelect: (id: string, add?: boolean) => void;
  /** A change in progress (while dragging); onCommit makes the last one permanent. */
  onDraft: (scene: Scene) => void;
  onCommit: () => void;
  /** Doors and drawers standing open ("<cabinet id>:<component id>"); double-click toggles one. */
  open: string[];
  onToggle: (key: string) => void;
    onOpenSelected?: (() => void) | undefined;
    onCloseSelected?: (() => void) | undefined;
    onShowProperties?: (() => void) | undefined;
  isolatedItemId?: string | null | undefined;
  selectedComponent?: string | null | undefined;
  exploded?: boolean | undefined;
  sectionView?: boolean | undefined;
  platePickMode?: boolean | undefined;
  platePreview?: RoomPlate | null | undefined;
  measureMode?: boolean | undefined;
  measurePoints?: [number, number, number][] | undefined;
  measureHoverPoints?: [number, number, number][] | undefined;
  /** Finished measurements that stay in view while measuring. */
  measurements?: [[number, number, number], [number, number, number]][] | undefined;
  measureDepthIndex?: number | undefined;
  moveSelectMode?: boolean | undefined;
  movePickMode?: boolean | undefined;
  moveTargetMode?: boolean | undefined;
  moveTargetPoints?: [number, number, number][] | undefined;
  /** Height (m) of the grab point of a cabinet that hangs on the pointer. */
  moveHeight?: number | undefined;
  /** The line a hanging cabinet will land on, its closest corner and the landing point (metres). */
  moveGuide?: { a: [number, number, number]; b: [number, number, number]; corner: [number, number, number]; point: [number, number, number] } | undefined;
  onMoveCursor?: ((point: [number, number, number]) => void) | undefined;
  wireframeMode?: boolean | undefined;
  /** Show the world axes (WCS) at the room origin. */
  wcs?: boolean | undefined;
  parallelView?: boolean | undefined;
  axisLocks?: { x: boolean; y: boolean; z: boolean };
  onMeasurePoint?: ((point: [number, number, number]) => void) | undefined;
  onMeasureHover?: ((points: [number, number, number][], cursor: [number, number]) => void) | undefined;
  onMoveGrabPoint?: ((point: [number, number, number]) => void) | undefined;
  onMoveTargetPoint?: (() => void) | undefined;
  onMoveItemSelected?: ((itemId: string) => void) | undefined;
  onSelectComponent?: ((partId: string, edit: boolean) => void) | undefined;
  onMoveComponent?: ((cabinetId: string, partId: string, pos: [number, number, number]) => void) | undefined;
  onCommitComponent?: (() => void) | undefined;
  onIsolate?: ((itemId: string) => void) | undefined;
};

/** React Suspense handles pending loads, but unavailable hosted assets also need render fallbacks. */
class SceneAssetErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const UP = new Vector3(0, 1, 0);
function useSurface(material: Material | undefined, fallback: string, urls: Record<string, string>, size: [number, number] = [1, 1], look: { roughness: number; metalness: number } = { roughness: 0.6, metalness: 0 }, /** Fixed sheen that replaces the material's own gloss. */ sheen?: number, /** Grain runs horizontally. */ turn = false) {
  const result = useMemo(() => {
    const color = material?.color ?? fallback;
    const mat = new MeshStandardMaterial({ color, roughness: sheen ?? material?.roughness ?? look.roughness, metalness: material?.metalness ?? look.metalness });
    if (material?.has_grain || material?.kind === "worktop") {
      mat.map = surfaceTexture(material.has_grain ? "wood" : "stone", color); mat.color.set("white");
      const scale = (material.texture_scale_mm || 1000) / 1000;
      mat.map.repeat.set(size[0] / scale, size[1] / scale);
    }
    return mat;
  }, [material, fallback, size[0], size[1], look.roughness, look.metalness, sheen]);
  // Photographed grain or stone replaces the drawn pattern once it has loaded; the material's colour tints it.
  const pbr = usePbr(material?.albedo_path ? null : material?.has_grain ? "wood_veneer" : material?.kind === "worktop" ? "floor_marble" : null, size);
  useEffect(() => {
    if (!pbr) return;
    const drawn = result.map;
    result.map = pbr.map; result.normalMap = pbr.normalMap; result.roughnessMap = sheen === undefined ? pbr.roughnessMap : null; result.normalScale.set(0.5, 0.5);
    result.color.set(material?.color ?? fallback); result.roughness = sheen ?? (material?.has_grain ? 1 : 0.55); result.needsUpdate = true;
    if (drawn && drawn !== pbr.map) drawn.dispose();
  }, [pbr, result]);
  useEffect(() => { for (const t of [result.map, result.normalMap, result.roughnessMap]) if (t) { t.center.set(0.5, 0.5); t.rotation = turn ? Math.PI / 2 : 0; } }, [pbr, result, turn]);
  useEffect(() => {
    const loader = new TextureLoader(); let cancelled = false;
    const loaded: Texture[] = [];
    const paths: ["map" | "normalMap" | "roughnessMap", string | null | undefined][] = [["map", material?.albedo_path], ["normalMap", material?.normal_path], ["roughnessMap", material?.roughness_path]];
    for (const [key, path] of paths) {
      const url = path ? urls[path] : undefined; if (!url) continue;
      loader.load(url, (texture) => {
        if (cancelled) { texture.dispose(); return; }
        loaded.push(texture); texture.wrapS = texture.wrapT = RepeatWrapping;
        const scale = (material?.texture_scale_mm || 1000) / 1000; texture.repeat.set(size[0] / scale, size[1] / scale);
        if (key === "map") { texture.colorSpace = SRGBColorSpace; result.color.set("white"); result.map?.dispose(); }
        result[key] = texture; result.needsUpdate = true;
      });
    }
    return () => { cancelled = true; loaded.forEach((t) => t.dispose()); };
  }, [result, material, urls, size[0], size[1]]);
  useEffect(() => () => { result.map?.dispose(); result.dispose(); }, [result]);
  return result;
}

/* ---------- direct manipulation ---------- */

type Pointer = ThreeEvent<PointerEvent>;
const capture = (e: Pointer, on: boolean) => { const el = e.target as unknown as Element; if (on) el.setPointerCapture(e.pointerId); else el.releasePointerCapture(e.pointerId); };
const cursor = (value: string) => { document.body.style.cursor = value; };

/** Pointer drag on a 3D object: the orbit camera pauses while the drag lasts. */
function useDrag<S>(enabled: boolean, begin: (e: Pointer) => S, move: (state: S, e: Pointer) => void, end: () => void) {
  const active = useRef<{ state: S; x: number; y: number; moved: boolean } | null>(null);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  if (!enabled) return {};
  const finish = (e: Pointer) => {
    const a = active.current; if (!a) return;
    active.current = null; capture(e, false);
    if (controls) controls.enabled = true;
    if (a.moved) end();
  };
  return {
    onPointerDown: (e: Pointer) => {
      if (e.button !== 0) return;
      e.stopPropagation(); capture(e, true);
      active.current = { state: begin(e), x: e.clientX, y: e.clientY, moved: false };
      if (controls) controls.enabled = false;
    },
    onPointerMove: (e: Pointer) => {
      const a = active.current; if (!a) return;
      e.stopPropagation();
      if (!a.moved && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4) return;
      a.moved = true; move(a.state, e);
    },
    onPointerUp: finish, onPointerCancel: finish,
    onPointerOver: (e: Pointer) => { e.stopPropagation(); cursor("grab"); },
    onPointerOut: () => cursor(""),
  };
}
/** How far along an axis (m) the pointer ray has travelled from the grab point. */
function axisTravel(origin: Vector3, axis: Vector3, ray: Ray): number | null {
  const w = origin.clone().sub(ray.origin), b = axis.dot(ray.direction), d = axis.dot(w), e = ray.direction.dot(w), den = 1 - b * b;
  return den < 1e-4 ? null : (b * e - d) / den;
}
function Handle({ position, axis, arrow, color, onStart, onMove, onEnd }: { position: [number, number, number]; axis: [number, number, number]; arrow?: boolean; color: string; onStart: () => void; onMove: (mm: number) => void; onEnd: () => void }) {
  const drag = useDrag(true, (e) => { onStart(); return { origin: e.point.clone(), axis: new Vector3(...axis).transformDirection(e.eventObject.matrixWorld) }; }, (s, e) => { const t = axisTravel(s.origin, s.axis, e.ray); if (t !== null) onMove(t * 1000); }, onEnd);
  return <mesh position={position} renderOrder={20} userData={{ helper: true }} {...drag}>
    {arrow ? <coneGeometry args={[0.045, 0.11, 20]} /> : <sphereGeometry args={[0.034, 20, 14]} />}
    <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.95} />
  </mesh>;
}

function MeasureMarker({ point, color, pixels }: { point: [number, number, number]; color: string; pixels: number }) {
  const marker = useRef<Mesh>(null), { camera, size } = useThree();
  const worldSize = () => camera instanceof PerspectiveCamera
    ? 2 * camera.position.distanceTo(new Vector3(...point)) * Math.tan(camera.fov * Math.PI / 360) * pixels / size.height
    : camera instanceof OrthographicCamera ? (camera.top - camera.bottom) * pixels / (camera.zoom * size.height) : 0.02;
  useFrame(() => { marker.current?.scale.setScalar(worldSize()); });
  return <mesh ref={marker} position={point} scale={worldSize()} renderOrder={31} userData={{ helper: true }} raycast={() => null}>
    <sphereGeometry args={[0.5, 16, 12]} />
    <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
  </mesh>;
}

/** A measured distance: the line, its length and, when it runs at an angle, the width, height and depth parts. */
function MeasureLine({ a, b, live = false }: { a: [number, number, number]; b: [number, number, number]; live?: boolean }) {
  const mm = (v: number) => Math.round(v * 1000), length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (length < 0.0005) return null;
  const c1: [number, number, number] = [b[0], a[1], a[2]], c2: [number, number, number] = [b[0], a[1], b[2]];
  const skew = [b[0] - a[0], b[1] - a[1], b[2] - a[2]].filter((v) => Math.abs(v) > 0.0005).length > 1;
  const tag = (at: [number, number, number], text: string, strong: boolean) => <Html position={at} center zIndexRange={[30, 0]} style={{ pointerEvents: "none" }}><div className={strong ? "whitespace-nowrap rounded-md bg-foreground px-1.5 py-0.5 font-mono text-[11px] font-semibold text-background shadow" : "whitespace-nowrap rounded bg-background/90 px-1 font-mono text-[9px] text-foreground shadow-sm"}>{tx(text)}</div></Html>;
  const mid = (p: [number, number, number], q: [number, number, number]): [number, number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  return <group userData={{ helper: true }}>
    <MeasureMarker point={a} color="#f97316" pixels={10} /><MeasureMarker point={b} color="#f97316" pixels={10} />
    <Line points={[a, b]} color="#f97316" lineWidth={live ? 1.5 : 2.5} depthTest={false} renderOrder={30} {...(live ? { dashed: true, dashSize: 0.03, gapSize: 0.02 } : {})} />
    {tag(mid(a, b), `${mm(length)} mm`, true)}
    {skew && <>
      {Math.abs(b[0] - a[0]) > 0.0005 && <><Line points={[a, c1]} color="#ef4444" lineWidth={1} depthTest={false} renderOrder={29} />{tag(mid(a, c1), `X ${Math.abs(mm(b[0] - a[0]))}`, false)}</>}
      {Math.abs(b[2] - a[2]) > 0.0005 && <><Line points={[c1, c2]} color="#3b82f6" lineWidth={1} depthTest={false} renderOrder={29} />{tag(mid(c1, c2), `Z ${Math.abs(mm(b[2] - a[2]))}`, false)}</>}
      {Math.abs(b[1] - a[1]) > 0.0005 && <><Line points={[c2, b]} color="#22c55e" lineWidth={1} depthTest={false} renderOrder={29} />{tag(mid(c2, b), `Y ${Math.abs(mm(b[1] - a[1]))}`, false)}</>}
    </>}
  </group>;
}

/* ---------- cabinets ---------- */

function Panel({ position, size, material, round = 0, turn = 0, shadow = true, wireColor }: { position: [number, number, number]; size: [number, number, number]; material: MeshStandardMaterial; /** Edge radius (m): eased edges catch the light like real fronts. */ round?: number; turn?: number; shadow?: boolean; wireColor?: string | undefined }) {
  const eased = useMemo(() => (round > 0 && Math.min(size[0], size[1], size[2]) > round * 3 ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, round) : null), [size[0], size[1], size[2], round]);
  useEffect(() => () => eased?.dispose(), [eased]);
  return <mesh position={position} rotation-y={turn} castShadow={shadow} receiveShadow {...(eased ? { geometry: eased } : {})}>{!eased && <boxGeometry args={size} />}{wireColor ? <meshBasicMaterial color={wireColor} wireframe /> : <primitive object={material} attach="material" />}</mesh>;
}
/** Materials shared by every cabinet for hardware, glass and contents. */
const SHARED: Partial<Record<Role, MeshStandardMaterial>> = {};
const LOOK: Partial<Record<Role, { color: string; roughness: number; metalness: number; opacity?: number }>> = {
  glass: { color: "#dcebf0", roughness: 0.04, metalness: 0, opacity: 0.22 }, metal: { color: "#9a9da0", roughness: 0.35, metalness: 0.9 }, wire: { color: "#c9ccce", roughness: 0.25, metalness: 0.95 },
  appliance: { color: "#141517", roughness: 0.1, metalness: 0.45 }, steel: { color: "#b9bcbe", roughness: 0.28, metalness: 0.9 }, wood: { color: "#c9a878", roughness: 0.7, metalness: 0 },
  white: { color: "#f1efea", roughness: 0.35, metalness: 0 }, dark: { color: "#2a2b2d", roughness: 0.55, metalness: 0.2 }, bottle: { color: "#31513a", roughness: 0.15, metalness: 0.1 },
};
function shared(role: Role): MeshStandardMaterial | undefined {
  const look = LOOK[role]; if (!look) return undefined;
  return (SHARED[role] ??= new MeshStandardMaterial({ color: look.color, roughness: look.roughness, metalness: look.metalness, ...(look.opacity ? { transparent: true, opacity: look.opacity, depthWrite: false } : {}) }));
}
const tints = new Map<string, MeshStandardMaterial>();
const tinted = (hex: string) => { let m = tints.get(hex); if (!m) { m = new MeshStandardMaterial({ color: hex, roughness: 0.42, metalness: 0.75 }); tints.set(hex, m); } return m; };
const componentFinishes = new Map<string, MeshStandardMaterial>();
const componentFinish = (part: Part) => {
  const key = `${part.role}:${part.color}`;
  let m = componentFinishes.get(key);
  if (!m) { m = new MeshStandardMaterial({ color: part.color ?? "#d8d5cf", roughness: part.role === "metal" || part.role === "steel" ? 0.35 : 0.65, metalness: part.role === "metal" || part.role === "steel" ? 0.7 : 0 }); componentFinishes.set(key, m); }
  return m;
};
type Mats = (part: Part) => MeshStandardMaterial;
const WIREFRAME_COLORS: Record<Role, string> = {
  carcass: "#22d3ee", interior: "#4ade80", shelf: "#a3e635", back: "#60a5fa", plinth: "#fb7185", front: "#fb923c", glass: "#38bdf8", drawer: "#c084fc", handle: "#facc15", metal: "#eab308", wire: "#e2e8f0", appliance: "#818cf8", steel: "#94a3b8", wood: "#84cc16", white: "#f8fafc", dark: "#f472b6", bottle: "#34d399",
};

function PartMesh({ part, mats, cabinetId, cabinetCenter, explodeFactor = 0, editable = false, selected = false, measureMode = false, movePickMode = false, sectionView = false, wireframeMode = false, axisLocks, onSelect, onMove, onCommit, onMeasurePoint, onMoveGrabPoint }: { part: Part; mats: Mats; cabinetId: string; cabinetCenter: [number, number, number]; explodeFactor?: number | undefined; editable?: boolean | undefined; selected?: boolean | undefined; measureMode?: boolean | undefined; movePickMode?: boolean | undefined; sectionView?: boolean | undefined; wireframeMode?: boolean | undefined; axisLocks?: { x: boolean; y: boolean; z: boolean } | undefined; onSelect?: ((partId: string, edit: boolean) => void) | undefined; onMove?: ((cabinetId: string, partId: string, pos: [number, number, number]) => void) | undefined; onCommit?: (() => void) | undefined; onMeasurePoint?: ((point: [number, number, number]) => void) | undefined; onMoveGrabPoint?: ((point: [number, number, number]) => void) | undefined }) {
  const material = mats(part), pos: [number, number, number] = [0, 1, 2].map((axis) => (part.pos[axis]! + (part.pos[axis]! - cabinetCenter[axis]!) * explodeFactor) / 1000) as [number, number, number], ry = part.ry ?? 0;
  const wireColor = WIREFRAME_COLORS[part.role];
  const size: [number, number, number] = [Math.max(0.001, part.size[0] / 1000), Math.max(0.001, part.size[1] / 1000), Math.max(0.001, part.size[2] / 1000)];
  const select = editable && onSelect ? { onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(part.id, false); }, onDoubleClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(part.id, true); } } : {};
  const drag = useDrag(editable && selected && !!onMove && !measureMode,
    (e) => { const parent = e.eventObject.parent, origin = parent ? parent.worldToLocal(e.point.clone()) : e.point.clone(); return { parent, origin, plane: new Plane(UP, -e.point.y), start: part.pos }; },
    (s, e) => { const point = e.ray.intersectPlane(s.plane, new Vector3()); if (!point) return; const local = s.parent ? s.parent.worldToLocal(point) : point; onMove?.(cabinetId, part.id, [snapGrid(s.start[0] + (axisLocks?.x ? 0 : (local.x - s.origin.x) * 1000), 10), snapGrid(s.start[1] + (axisLocks?.y ? 0 : (local.y - s.origin.y) * 1000), 10), snapGrid(s.start[2] + (axisLocks?.z ? 0 : (local.z - s.origin.z) * 1000), 10)]); },
    () => onCommit?.());
  if (sectionView && (part.role === "front" || part.role === "glass")) return null;
  return <group position={pos} rotation-y={ry} {...drag} {...select}>
    {part.shape === "cyl" ? <mesh rotation={part.axis === "x" ? [0, 0, Math.PI / 2] : part.axis === "z" ? [Math.PI / 2, 0, 0, "YXZ"] : [0, 0, 0]} castShadow>{<cylinderGeometry args={[part.size[0] / 2000, part.size[0] / 2000, part.size[1] / 1000, 20]} />}{wireframeMode ? <meshBasicMaterial color={wireColor} wireframe /> : <primitive object={material} attach="material" />}</mesh>
      : <Panel position={[0, 0, 0]} size={size} material={material} round={part.round ? 0.0015 : 0} shadow={part.role !== "glass"} wireColor={wireframeMode ? wireColor : undefined} />}
    {selected && <mesh userData={{ helper: true }} raycast={() => null}><boxGeometry args={size.map((v) => v + 0.008) as [number, number, number]} /><meshBasicMaterial color="#f97316" wireframe depthTest={false} transparent /></mesh>}
  </group>;
}
/** A door, flap or drawer: swings about its real hinge line or slides on its runners, easing into place. */
function Moving({ mover, open, mats, cabinetId, cabinetCenter, explodeFactor = 0, editable = false, selectedComponent, measureMode = false, movePickMode = false, sectionView = false, wireframeMode = false, axisLocks, onSelectComponent, onMoveComponent, onCommitComponent, onMeasurePoint, onMoveGrabPoint }: { mover: Mover; open: boolean; mats: Mats; cabinetId: string; cabinetCenter: [number, number, number]; explodeFactor?: number | undefined; editable?: boolean | undefined; selectedComponent?: string | null | undefined; measureMode?: boolean | undefined; movePickMode?: boolean | undefined; sectionView?: boolean | undefined; wireframeMode?: boolean | undefined; axisLocks?: { x: boolean; y: boolean; z: boolean } | undefined; onSelectComponent?: ((partId: string, edit: boolean) => void) | undefined; onMoveComponent?: ((cabinetId: string, partId: string, pos: [number, number, number]) => void) | undefined; onCommitComponent?: (() => void) | undefined; onMeasurePoint?: ((point: [number, number, number]) => void) | undefined; onMoveGrabPoint?: ((point: [number, number, number]) => void) | undefined }) {
  const ref = useRef<Group>(null), t = useRef(open ? 1 : 0);
  const m = mover.motion;
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    const target = open ? 1 : 0, gap = target - t.current;
    // Opening is brisk; closing slows down towards the end like a soft-close damper.
    if (Math.abs(gap) > 0.0008) t.current += gap * (1 - Math.exp(-Math.min(0.1, dt) * (open ? 5.5 : mover.soft ? 3 : 7))); else t.current = target;
    const k = t.current;
    if (m.type === "hinge") { const a = (m.angle * Math.PI / 180) * k; if (m.axis === "y") g.rotation.y = a; else g.rotation.x = a; }
    else g.position.set(m.by[0] / 1000 * k, m.by[1] / 1000 * k, m.by[2] / 1000 * k);
  });
  const content = <>
    {mover.parts.map((p) => <PartMesh key={p.id} part={p} mats={mats} cabinetId={cabinetId} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={editable} selected={selectedComponent === p.id} measureMode={measureMode} movePickMode={movePickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelect={onSelectComponent} onMove={onMoveComponent} onCommit={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} />)}
    {mover.children.map((c) => <Moving key={c.id} mover={c} open={open} mats={mats} cabinetId={cabinetId} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={editable} selectedComponent={selectedComponent} measureMode={measureMode} movePickMode={movePickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelectComponent={onSelectComponent} onMoveComponent={onMoveComponent} onCommitComponent={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} />)}
  </>;
  if (m.type === "slide") return <group ref={ref}>{tx(content)}</group>;
  const pivot: [number, number, number] = [m.pivot[0] / 1000, m.pivot[1] / 1000, m.pivot[2] / 1000];
  return <group position={pivot}><group ref={ref}><group position={[-pivot[0], -pivot[1], -pivot[2]]}>{tx(content)}</group></group></group>;
}

function Cabinet({ item, scene, room, materials, urls, palette, selected, editable, onSelect, onDraft, onCommit, open, isolatedItemId, selectedComponent, exploded, measureMode, moveSelectMode, movePickMode, moveTargetMode, sectionView, wireframeMode, axisLocks, onMeasurePoint, onMoveGrabPoint, onMoveTargetPoint, onMoveItemSelected, onSelectComponent, onMoveComponent, onCommitComponent, onIsolate, onOpenSelected, onCloseSelected, onShowProperties }: SceneProps & { item: Placed }) {
  const slots = resolveSlots(item, scene.models);
  const get = (slot: string) => materials.find((m) => m.id === slots[slot]);
  const [w, h, d] = [item.w / 1000, item.h / 1000, item.d / 1000];
  const mount = item.snapshot.mount, worktop = mount === "worktop", simple = worktop || h < 0.12 || w < 0.1 || d < 0.1;
  const model = scene.models.find((m) => m.id === item.modelId);
  const style = model?.style ?? "flat", pull = model?.handle ?? "bar";
  const config = useMemo(() => item.config ?? deriveConfig(item.snapshot, { w: item.w, h: item.h, d: item.d }), [item.config, item.snapshot, item.w, item.h, item.d]);
  const built = useMemo(() => (simple ? null : buildCabinet(config, { w: item.w, h: item.h, d: item.d }, { mount: mount === "wall" ? "wall" : mount === "tall" ? "tall" : "floor", handle: pull, style, z: item.z })), [simple, config, item.w, item.h, item.d, item.z, mount, pull, style]);
  const sheen = SHEEN_ROUGHNESS[config.finish.sheen], turn = config.finish.grain === "horizontal";
  const body = useSurface(get("carcass"), palette.carcass, urls, [w, h]);
  const front = useSurface(get("front"), palette.front, urls, [w, h], undefined, sheen, turn);
  const handle = useSurface(get("handle"), palette.handle, urls, [1, 1], { roughness: 0.3, metalness: 0.85 });
  const top = useSurface(get("worktop"), palette.carcass, urls, [w, d], { roughness: 0.35, metalness: 0 });
  const inside = useSurface(get("interior") ?? get("carcass"), palette.carcass, urls, [w, h]);
  const shelf = useSurface(get("shelf") ?? get("interior") ?? get("carcass"), palette.carcass, urls, [w, d]);
  const back = useSurface(get("back") ?? get("interior") ?? get("carcass"), palette.carcass, urls, [w, h]);
  const plinth = useSurface(get("plinth") ?? get("front"), palette.front, urls, [w, h], undefined, sheen);
  const colorKey = JSON.stringify(config.colors);
  const own = useMemo(() => Object.fromEntries(Object.entries(config.colors).filter(([, c]) => /^#[0-9a-f]{6}$/i.test(c)).map(([role, color]) => [role, new MeshStandardMaterial({ color, roughness: sheen ?? 0.55 })])), [colorKey, sheen]);
  useEffect(() => () => { Object.values(own).forEach((m) => m.dispose()); }, [own]);
  const mats: Mats = (part) => {
    if (part.tint) return tinted(part.tint);
    if (part.color) return componentFinish(part);
    const custom = own[part.role === "handle" ? "handle" : part.role]; if (custom) return custom;
    return shared(part.role) ?? ({ carcass: body, interior: own["carcass"] && !get("interior") ? own["carcass"] : inside, shelf: own["interior"] ?? shelf, back: own["interior"] ?? back, plinth: own["front"] ?? plinth, front, handle } as Partial<Record<Role, MeshStandardMaterial>>)[part.role] ?? body;
  };
  const isSelected = selected.includes(item.id), single = isSelected && selected.length === 1;

  const origin = useRef<{ item: Placed; base: Scene; group: Placed[] } | null>(null);
  const apply = (next: Placed) => { const o = origin.current; if (o) onDraft({ ...o.base, items: o.base.items.map((i) => (i.id === next.id ? next : i)) }); };
  const drag = useDrag(editable && isSelected && !isolatedItemId && !item.locked && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode,
    (e) => { const group = selected.length > 1 ? scene.items.filter((i) => i.roomId === room.id && !i.hidden && !i.locked && selected.includes(i.id)) : [item]; origin.current = { item, base: scene, group }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone(), group }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const dx = axisLocks?.x ? 0 : (p.x - s.grab.x) * 1000, dy = axisLocks?.y ? 0 : (p.z - s.grab.z) * 1000, selectedIds = new Set(s.group.map((i) => i.id));
      const external = o.base.items.filter((i) => !selectedIds.has(i.id));
      const anchor = s.group[0]; if (!anchor) return;
      const candidate = { ...anchor, x: anchor.x + dx, y: anchor.y + dy };
      const snapped = anchor.snapshot.mount === "worktop" ? { ...candidate, x: snapGrid(candidate.x, 10), y: snapGrid(candidate.y, 10) } : snapPlacement(candidate, room, external, 160);
      const actualX = snapped.x - anchor.x, actualY = snapped.y - anchor.y;
      const moved = s.group.map((source) => source.id === anchor.id ? snapped : { ...source, x: source.x + actualX, y: source.y + actualY });
      const byId = new Map(moved.map((i) => [i.id, i]));
      onDraft({ ...o.base, items: o.base.items.map((i) => byId.get(i.id) ?? i) });
    }, onCommit);
  const start = () => { origin.current = { item, base: scene, group: [item] }; };
  const edge = (which: Edge) => (mm: number) => { const o = origin.current; if (o) apply(resizePlaced(o.item, which, mm, room)); };
  const lift = (mm: number) => { const o = origin.current; if (o && !axisLocks?.z) apply({ ...o.item, z: Math.max(0, snapGrid(o.item.z + mm, 10)) }); };
  const raise = (mm: number) => { const o = origin.current; if (!o) return; const s = o.item.snapshot, step = Math.max(1, s.height_step), [lo, hi] = o.item.config ? LIMITS.h : [Math.min(s.height_min, s.height_max), Math.max(s.height_max, s.height_min)]; apply({ ...o.item, h: Math.max(lo, Math.min(hi, Math.round((o.item.h + mm) / step) * step)) }); };

  const componentEditable = editable && isolatedItemId === item.id && !item.locked;
  const selectComponent = (partId: string, edit: boolean) => onSelectComponent?.(partId, edit);
  const cabinetCenter: [number, number, number] = [item.w / 2, item.h / 2, item.d / 2], explodeFactor = exploded ? 0.6 : 0;
  return <group position={[item.x / 1000, item.z / 1000, item.y / 1000]} rotation-y={-item.rotation * Math.PI / 180} {...drag}
    userData={{ placedItemId: item.id }}
    onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (moveSelectMode) onMoveItemSelected?.(item.id); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (moveTargetMode) { if (e.delta < 5) onMoveTargetPoint?.(); } else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(item.id, e.shiftKey); }}
    onDoubleClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (moveSelectMode) onMoveItemSelected?.(item.id); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (!moveTargetMode && measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else if (!moveTargetMode && !isolatedItemId && !worktop) onIsolate?.(item.id); }}>
    {!built ? <Panel size={[w, h, d]} position={[w / 2, h / 2, d / 2]} material={worktop ? top : front} round={worktop ? 0.003 : 0} wireColor={wireframeMode ? WIREFRAME_COLORS.front : undefined} /> : <>
      {built.parts.map((p) => <PartMesh key={p.id} part={p} mats={mats} cabinetId={item.id} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={componentEditable} selected={selectedComponent === p.id} measureMode={!!measureMode} movePickMode={!!movePickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelect={selectComponent} onMove={onMoveComponent} onCommit={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} />)}
      {built.movers.map((m) => <Moving key={m.id} mover={m} open={open.includes(`${item.id}:${m.id}`)} mats={mats} cabinetId={item.id} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={componentEditable} selectedComponent={selectedComponent} measureMode={!!measureMode} movePickMode={!!movePickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelectComponent={selectComponent} onMoveComponent={onMoveComponent} onCommitComponent={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} />)}
      {scene.appearance.underCabinet && mount === "wall" && <>
        <mesh position={[w / 2, -0.004, d - 0.05]}><boxGeometry args={[w - 0.04, 0.006, 0.014]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={4} /></mesh>
        <pointLight position={[w / 2, -0.06, d / 2]} color={palette.light} intensity={1.2 * scene.appearance.intensity} distance={2} decay={2} />
      </>}
    </>}
    {isSelected && <mesh position={[w / 2, h / 2, d / 2]} userData={{ helper: true }} raycast={() => null}><boxGeometry args={[w + 0.014, h + 0.014, d + 0.014]} /><meshBasicMaterial wireframe color="#f97316" depthTest={false} /></mesh>}
    {single && editable && !item.locked && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode && <>
      <Handle position={[w + 0.04, h / 2, d / 2]} axis={[1, 0, 0]} color={palette.front} onStart={start} onMove={edge("right")} onEnd={onCommit} />
      <Handle position={[-0.04, h / 2, d / 2]} axis={[-1, 0, 0]} color={palette.front} onStart={start} onMove={edge("left")} onEnd={onCommit} />
      <Handle position={[w / 2, h / 2, d + 0.06]} axis={[0, 0, 1]} color={palette.front} onStart={start} onMove={edge("front")} onEnd={onCommit} />
      {worktop && <Handle position={[w / 2, h / 2, -0.04]} axis={[0, 0, -1]} color={palette.front} onStart={start} onMove={edge("back")} onEnd={onCommit} />}
      {!worktop && <Handle position={[w / 2, h + 0.04, d / 2]} axis={[0, 1, 0]} color={palette.front} onStart={start} onMove={raise} onEnd={onCommit} />}
      {mount !== "floor" && mount !== "tall" && <Handle arrow position={[w / 2, h + 0.22, d / 2]} axis={[0, 1, 0]} color={palette.handle} onStart={start} onMove={lift} onEnd={onCommit} />}
    </>}
    {single && editable && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode && !isolatedItemId && <Html position={[w / 2, h / 2, d / 2]} center zIndexRange={[30, 0]}><div className="flex items-center gap-1 rounded-xl border border-border/70 bg-background/95 p-1 shadow-xl backdrop-blur" onPointerDown={(event) => event.stopPropagation()}>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Open cabinet")} aria-label={tr("Open cabinet")} onClick={(event) => { event.stopPropagation(); onOpenSelected?.(); }}><DoorOpen className="size-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Close cabinet")} aria-label={tr("Close cabinet")} onClick={(event) => { event.stopPropagation(); onCloseSelected?.(); }}><DoorClosed className="size-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Show properties")} aria-label={tr("Show properties")} onClick={(event) => { event.stopPropagation(); onShowProperties?.(); }}><SlidersHorizontal className="size-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Edit cabinet")} aria-label={tr("Edit cabinet")} onClick={(event) => { event.stopPropagation(); onIsolate?.(item.id); }}><Pencil className="size-4" /></Button>
    </div></Html>}
  </group>;
}

/* ---------- room shell ---------- */

const WALL_LOOK: Record<Scene["appearance"]["wall"], { roughness: number; bump: number }> = { paint: { roughness: 0.92, bump: 0 }, plaster: { roughness: 0.97, bump: 0.6 }, brick: { roughness: 0.9, bump: 2.5 }, concrete: { roughness: 0.85, bump: 0.8 } };
const WALL_SET: Record<Scene["appearance"]["wall"], PbrKind> = { paint: "wall_plaster", plaster: "wall_plaster", brick: "wall_brick", concrete: "wall_concrete" };
const FLOOR_SET: Record<Scene["appearance"]["floor"], PbrKind> = { wood: "floor_wood", tile: "floor_tile", marble: "floor_marble", concrete: "floor_concrete" };
const FLOOR_GLOSS: Record<Scene["appearance"]["floor"], number> = { wood: 0.9, tile: 0.75, marble: 0.4, concrete: 1 };
/** Plain float copies of compressed model geometry: the photo render cannot read packed or interleaved attributes. */
const plainCache = new WeakMap<BufferGeometry, BufferGeometry>();
function plainGeometry(source: BufferGeometry): BufferGeometry {
  let out = plainCache.get(source);
  if (out) return out;
  out = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const a = attribute as BufferAttribute | InterleavedBufferAttribute, n = a.itemSize, data = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(i, c);
    out.setAttribute(name, new BufferAttribute(data, n));
  }
  if (source.index) out.setIndex(new BufferAttribute(Uint32Array.from(source.index.array), 1));
  for (const g of source.groups) out.addGroup(g.start, g.count, g.materialIndex);
  plainCache.set(source, out);
  return out;
}
/** One solid stretch of wall; the finish continues unbroken across neighbouring stretches. */
function WallPiece({ x, y, w, h, thick, kind, color, wireframeMode = false }: { x: number; y: number; w: number; h: number; thick: number; kind: Scene["appearance"]["wall"]; color: string; wireframeMode?: boolean }) {
  const map = useMemo(() => {
    const t = surfaceTexture(kind, color), size = SURFACE_SIZE[kind];
    t.repeat.set(w / size, h / size); t.offset.set((x - w / 2) / size, (y - h / 2) / size); return t;
  }, [kind, color, x, y, w, h]);
  useEffect(() => () => map.dispose(), [map]);
  const look = WALL_LOOK[kind];
  const pbr = usePbr(WALL_SET[kind], [w, h], [x - w / 2, y - h / 2]);
  const relief = kind === "paint" ? 0.18 : kind === "brick" ? 1.2 : 0.7;
  return <mesh position={[x, y, 0]} castShadow receiveShadow><boxGeometry args={[w, h, thick]} />{wireframeMode ? <meshBasicMaterial color="#38bdf8" wireframe /> : pbr
    ? <meshStandardMaterial key={`photo-${kind}`} color={color} map={kind === "paint" ? null : pbr.map} normalMap={pbr.normalMap} normalScale={[relief, relief]} roughnessMap={pbr.roughnessMap} roughness={1} envMapIntensity={0.5} />
    : <meshStandardMaterial key="drawn" map={map} bumpMap={look.bump ? map : null} bumpScale={look.bump} roughness={look.roughness} />}</mesh>;
}

function WindowUnit({ fw, fh, thick, low, trim, glass, metal }: { fw: number; fh: number; thick: number; low: boolean; trim: React.ReactNode; glass: React.ReactNode; metal: React.ReactNode }) {
  const sashes = fw > 1.2 ? 2 : 1, sw = (fw - 0.1 - (sashes - 1) * 0.05) / sashes;
  return <>
    {[-1, 1].map((s) => <mesh key={`j${s}`} position={[s * (fw / 2 - 0.025), 0, 0]} castShadow><boxGeometry args={[0.05, fh, 0.075]} />{tx(trim)}</mesh>)}
    {[-1, 1].map((s) => <mesh key={`r${s}`} position={[0, s * (fh / 2 - 0.025), 0]} castShadow><boxGeometry args={[fw, 0.05, 0.075]} />{tx(trim)}</mesh>)}
    {sashes === 2 && <mesh castShadow><boxGeometry args={[0.05, fh - 0.1, 0.075]} />{tx(trim)}</mesh>}
    {Array.from({ length: sashes }, (_, i) => {
      const cx = sashes === 1 ? 0 : (i === 0 ? -1 : 1) * (sw / 2 + 0.025), sh = fh - 0.1, inner = sashes === 1 ? 1 : i === 0 ? 1 : -1;
      return <group key={i} position={[cx, 0, 0]}>
        {[-1, 1].map((s) => <mesh key={`a${s}`} position={[s * (sw / 2 - 0.022), 0, 0]} castShadow><boxGeometry args={[0.044, sh, 0.056]} />{tx(trim)}</mesh>)}
        {[-1, 1].map((s) => <mesh key={`b${s}`} position={[0, s * (sh / 2 - 0.022), 0]} castShadow><boxGeometry args={[sw - 0.088, 0.044, 0.056]} />{tx(trim)}</mesh>)}
        {[-0.01, 0.01].map((z) => <mesh key={z} position={[0, 0, z]}><boxGeometry args={[sw - 0.086, sh - 0.086, 0.004]} />{tx(glass)}</mesh>)}
        {[-1, 1].map((s) => <group key={`h${s}`} position={[inner * (sw / 2 - 0.022), 0, s * 0.034]}>
          <mesh><boxGeometry args={[0.026, 0.07, 0.012]} />{tx(metal)}</mesh>
          <mesh position={[0, -0.05, s * 0.016]}><boxGeometry args={[0.016, 0.12, 0.014]} />{tx(metal)}</mesh>
        </group>)}
      </group>;
    })}
    {!low && [-1, 1].map((s) => <mesh key={`s${s}`} position={[0, -fh / 2 - 0.016, s * (thick / 2 + 0.03)]} castShadow receiveShadow><boxGeometry args={[fw + 0.1, 0.032, 0.11]} />{tx(trim)}</mesh>)}
  </>;
}

function DoorUnit({ fw, fh, thick, trim, metal }: { fw: number; fh: number; thick: number; trim: React.ReactNode; metal: React.ReactNode }) {
  const lw = fw - 0.07, lh = fh - 0.04, handleY = 1.02 - fh / 2;
  return <>
    {[-1, 1].map((s) => <mesh key={`l${s}`} position={[s * (fw / 2 - 0.015), 0, 0]} castShadow><boxGeometry args={[0.03, fh, thick + 0.004]} />{tx(trim)}</mesh>)}
    <mesh position={[0, fh / 2 - 0.015, 0]} castShadow><boxGeometry args={[fw, 0.03, thick + 0.004]} />{tx(trim)}</mesh>
    {[-1, 1].flatMap((side) => [
      ...[-1, 1].map((s) => <mesh key={`a${side}${s}`} position={[s * (fw / 2 + 0.02), 0.035, side * (thick / 2 + 0.008)]} castShadow><boxGeometry args={[0.075, fh + 0.07, 0.016]} />{tx(trim)}</mesh>),
      <mesh key={`t${side}`} position={[0, fh / 2 + 0.035, side * (thick / 2 + 0.008)]} castShadow><boxGeometry args={[fw + 0.115, 0.075, 0.016]} />{tx(trim)}</mesh>,
    ])}
    <mesh position={[0, -0.02, 0]} castShadow receiveShadow><boxGeometry args={[lw, lh, 0.04]} />{tx(trim)}</mesh>
    {[-1, 1].flatMap((side) => [
      <mesh key={`u${side}`} position={[0, lh * 0.2 - 0.02, side * 0.023]} castShadow><boxGeometry args={[lw - 0.24, lh * 0.46, 0.008]} />{tx(trim)}</mesh>,
      <mesh key={`d${side}`} position={[0, -lh * 0.28 - 0.02, side * 0.023]} castShadow><boxGeometry args={[lw - 0.24, lh * 0.3, 0.008]} />{tx(trim)}</mesh>,
      <group key={`h${side}`} position={[lw / 2 - 0.075, handleY, side * 0.02]}>
        <mesh position={[0, 0, side * 0.006]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.026, 0.026, 0.01, 24]} />{tx(metal)}</mesh>
        <mesh position={[0, 0, side * 0.03]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.009, 0.009, 0.045, 12]} />{tx(metal)}</mesh>
        <mesh position={[-0.055, 0, side * 0.05]} castShadow><boxGeometry args={[0.13, 0.018, 0.016]} />{tx(metal)}</mesh>
      </group>,
    ])}
    {[-lh / 2 + 0.2, 0, lh / 2 - 0.2].map((y) => <mesh key={y} position={[-lw / 2 - 0.004, y - 0.02, 0.024]}><cylinderGeometry args={[0.007, 0.007, 0.09, 10]} />{tx(metal)}</mesh>)}
  </>;
}

function Walls({ room, scene, palette, wireframeMode = false, parallelView = false, viewRef }: Pick<SceneProps, "room" | "scene" | "palette" | "wireframeMode" | "parallelView"> & { viewRef: (view: string) => number }) {
  const groups = useRef<(Group | null)[]>([]);
  const { camera } = useThree();
  useFrame(() => {
    room.walls.forEach((wall, i) => {
      const group = groups.current[i]; if (!group) return;
      const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y;
      const dot = (camera.position.x * 1000 - (wall.a.x + wall.b.x) / 2) * -dy + (camera.position.z * 1000 - (wall.a.y + wall.b.y) / 2) * dx;
      group.visible = !(scene.appearance.cutaway || parallelView) || dot >= 0;
    });
  });
  const trim = wireframeMode ? <meshBasicMaterial color="#facc15" wireframe /> : <meshStandardMaterial color={palette.carcass} roughness={0.45} />;
  const metal = wireframeMode ? <meshBasicMaterial color="#fb923c" wireframe /> : <meshStandardMaterial color={palette.handle} metalness={0.85} roughness={0.3} />;
  const glass = wireframeMode ? <meshBasicMaterial color="#a78bfa" wireframe /> : <meshStandardMaterial color="#dfeef5" roughness={0.03} metalness={0} transparent opacity={0.1} depthWrite={false} />;
  const kind = scene.appearance.wall, color = scene.appearance.wallColor;
  return <>{room.walls.map((wall, i) => {
    const length = distance(wall.a, wall.b) / 1000, height = wall.height / 1000, thick = wall.thickness / 1000;
    // Walls run slightly past their end points so corners close without a notch.
    const ext = Math.max(0, thick / 2 - 0.001);
    const openings = room.features.filter((f) => ["door", "window", "opening"].includes(f.kind) && distance(f, projectOnWall(f, wall)) <= Math.max(250, wall.thickness)).map((f) => ({ ...f, offset: distance(wall.a, projectOnWall(f, wall)) / 1000 })).sort((a, b) => a.offset - b.offset);
    const segments: { x: number; w: number; y: number; h: number }[] = [], skirting: { x: number; w: number }[] = []; let cursor = -ext, floor = 0;
    for (const f of openings) {
      const start = Math.max(cursor, Math.min(length, f.offset)), end = Math.min(length, start + f.width / 1000);
      if (start > cursor) segments.push({ x: (start + cursor) / 2, w: start - cursor, y: height / 2, h: height });
      const bottom = Math.min(height, f.sill / 1000), top = Math.min(height, bottom + f.height / 1000);
      if (bottom > 0) segments.push({ x: (start + end) / 2, w: end - start, y: bottom / 2, h: bottom });
      if (top < height) segments.push({ x: (start + end) / 2, w: end - start, y: (height + top) / 2, h: height - top });
      if (bottom < 0.07) { if (start > floor) skirting.push({ x: (start + floor) / 2, w: start - floor }); floor = end; }
      cursor = end;
    }
    if (cursor < length + ext) segments.push({ x: (length + ext + cursor) / 2, w: length + ext - cursor, y: height / 2, h: height });
    if (floor < length) skirting.push({ x: (length + floor) / 2, w: length - floor });
    return <group key={wall.id} ref={(g) => { groups.current[i] = g; }} position={[wall.a.x / 1000, 0, wall.a.y / 1000]} rotation-y={-Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x)}>
      {segments.filter((s) => s.w > 0 && s.h > 0).map((s, j) => <WallPiece key={j} {...s} thick={thick} kind={kind} color={color} wireframeMode={wireframeMode} />)}
      {skirting.filter((s) => s.w > 0.02).flatMap((s, j) => [-1, 1].map((side) => <mesh key={`k${j}${side}`} position={[s.x, 0.045, side * (thick / 2 + 0.007)]} castShadow receiveShadow><boxGeometry args={[s.w, 0.09, 0.014]} />{tx(trim)}</mesh>))}
      {openings.filter((f) => f.kind !== "opening").map((f) => {
        const fw = f.width / 1000, fh = Math.min(height - f.sill / 1000, f.height / 1000);
        return <group key={f.id} position={[f.offset + fw / 2, f.sill / 1000 + fh / 2, 0]}>
          {/* Marks the window opening: the outdoor view is drawn only where this is visible, never on walls or cabinets. */}
          {f.kind === "window" && <mesh renderOrder={1} userData={{ helper: true }} raycast={() => null}><planeGeometry args={[Math.max(0.01, fw - 0.04), Math.max(0.01, fh - 0.04)]} /><meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide} stencilWrite stencilRef={viewRef(f.view)} stencilFunc={AlwaysStencilFunc} stencilZPass={ReplaceStencilOp} /></mesh>}
          {f.kind === "window" ? <WindowUnit fw={fw} fh={fh} thick={thick} low={f.sill < 60} trim={trim} glass={glass} metal={metal} /> : <DoorUnit fw={fw} fh={fh} thick={thick} trim={trim} metal={metal} />}
        </group>;
      })}
    </group>;
  })}</>;
}

/* ---------- decor ---------- */

function LoadedDecor({ entry }: { entry: DecorEntry }) {
  const gltf = useGLTF(entry.url);
  const fitted = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const box = new Box3().setFromObject(clone), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    const scale = entry.height ? entry.height / Math.max(0.001, size.y) : 1;
    clone.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; o.geometry = plainGeometry(o.geometry as BufferGeometry); } });
    return { clone, scale, offset: [-center.x * scale, -(entry.hang ? box.max.y : box.min.y) * scale, -center.z * scale] as [number, number, number], drop: size.y * scale };
  }, [gltf.scene, entry.height, entry.hang]);
  return <>
    <group position={fitted.offset} scale={fitted.scale}><primitive object={fitted.clone} /></group>
    {entry.hang && <pointLight position={[0, -fitted.drop - 0.05, 0]} intensity={2.5} distance={5} decay={2} color="#ffe2b8" />}
  </>;
}

function MissingDecor({ entry }: { entry: DecorEntry }) {
  const height = entry.height ?? 0.24;
  const color = {
    Plants: "#718258",
    Vases: "#c8b9a8",
    "Table & food": "#c69b56",
    Lighting: "#c5b88b",
    Furniture: "#94775b",
    "Wall & shelf": "#8d9297",
  }[entry.category];
  const geometry = entry.category === "Furniture" || entry.category === "Wall & shelf"
    ? <boxGeometry args={[height * 0.7, height, height * 0.4]} />
    : entry.category === "Plants"
      ? <coneGeometry args={[height * 0.28, height, 8]} />
      : entry.category === "Lighting"
        ? <sphereGeometry args={[height * 0.28, 16, 12]} />
        : <cylinderGeometry args={[height * 0.18, height * 0.24, height, 16]} />;
  return <mesh position={[0, (entry.hang ? -1 : 1) * height / 2, 0]} castShadow receiveShadow>{tx(geometry)}<meshStandardMaterial color={color} roughness={0.7} /></mesh>;
}

function Decoration({ decor, scene, room, palette, selected, editable, onSelect, onDraft, onCommit, measureMode, moveTargetMode, axisLocks, onMeasurePoint, onMoveTargetPoint }: Omit<SceneProps, "materials" | "urls"> & { decor: Decor }) {
  const entry = decorEntry(decor.kind);
  const origin = useRef<{ decor: Decor; base: Scene } | null>(null);
  const isSelected = selected.includes(decor.id);
  const drag = useDrag(editable && isSelected && !measureMode && !moveTargetMode,
    (e) => { origin.current = { decor, base: scene }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone() }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const x = snapGrid(o.decor.x + (axisLocks?.x ? 0 : (p.x - s.grab.x) * 1000), 10), y = snapGrid(o.decor.y + (axisLocks?.y ? 0 : (p.z - s.grab.z) * 1000), 10);
      const z = entry?.hang || entry?.wall || decor.kind === "pendant" ? o.decor.z : surfaceHeight({ x, y }, o.base.items, room.id);
      onDraft({ ...o.base, decor: o.base.decor.map((d) => (d.id === decor.id ? { ...d, x, y, z } : d)) });
    }, onCommit);
  return <group position={[decor.x / 1000, decor.z / 1000, decor.y / 1000]} rotation-y={-decor.rotation * Math.PI / 180} scale={decor.scale} {...drag} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (moveTargetMode) { if (e.delta < 5) onMoveTargetPoint?.(); } else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(decor.id, e.shiftKey); }}>
    {entry ? <SceneAssetErrorBoundary key={entry.url} fallback={<MissingDecor entry={entry} />}><Suspense fallback={null}><LoadedDecor entry={entry} /></Suspense></SceneAssetErrorBoundary> : decor.kind === "glass" ? <mesh position={[0, 0.06, 0]} castShadow><cylinderGeometry args={[0.035, 0.025, 0.12, 32, 1, true]} /><meshPhysicalMaterial color={palette.carcass} transmission={0.96} roughness={0.04} thickness={0.003} side={DoubleSide} /></mesh> : decor.kind === "pendant" ? <>
      <mesh position={[0, 0.15, 0]} castShadow><sphereGeometry args={[0.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={palette.handle} metalness={0.6} roughness={0.3} side={DoubleSide} /></mesh>
      <mesh position={[0, 0.02, 0]}><sphereGeometry args={[0.028, 16, 12]} /><meshStandardMaterial emissive={palette.light} emissiveIntensity={5} color={palette.light} /></mesh>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.003, 0.003, 0.7, 8]} /><meshStandardMaterial color={palette.handle} /></mesh>
      <pointLight position={[0, -0.02, 0]} intensity={3} color={palette.light} distance={4} decay={2} />
    </> : null}
    {selected.includes(decor.id) && <mesh rotation-x={-Math.PI / 2} position={[0, entry?.hang ? -0.01 : 0.006, 0]} renderOrder={20} userData={{ helper: true }} raycast={() => null}><ringGeometry args={[0.16, 0.185, 48]} /><meshBasicMaterial color={palette.front} depthTest={false} transparent side={DoubleSide} /></mesh>}
  </group>;
}

function Outlook({ view, stencil, primary, center, fallback }: { view: string; stencil: number; primary: boolean; center: [number, number, number]; fallback: Texture }) {
  const photo = useImageTexture(viewUrl(view));
  return <mesh position={[center[0], 1.5, center[2]]} scale={[-1, 1, 1]} renderOrder={2} userData={photo && primary ? { helper: true, backdrop: true } : { helper: true }} raycast={() => null}>
    <sphereGeometry args={[70, 48, 24]} />
    <meshBasicMaterial key={photo ? "photo" : "sky"} map={photo ?? fallback} side={BackSide} fog={false} toneMapped={false} depthWrite={false} stencilWrite stencilRef={stencil} stencilFunc={EqualStencilFunc} />
  </mesh>;
}

export function RoomScene(props: SceneProps) {
  const { camera, size } = useThree();
  const { scene, room, palette, wireframeMode = false } = props;
  const b = bounds(room), appearance = scene.appearance;
  const shape = useMemo(() => {
    const shape = new Shape();
    const points = room.walls.length >= 3 ? room.walls.map((w) => w.a) : [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
    points.forEach((p, i) => { if (i === 0) shape.moveTo(p.x / 1000, -p.y / 1000); else shape.lineTo(p.x / 1000, -p.y / 1000); }); shape.closePath(); return shape;
  }, [room.walls, b.x, b.y, b.width, b.height]);
  const floorKind: SurfaceKind = appearance.floor === "wood" ? "planks" : appearance.floor;
  const floor = useMemo(() => { const t = surfaceTexture(floorKind, appearance.floorColor), k = 1 / SURFACE_SIZE[floorKind]; t.repeat.set(k, k); return t; }, [floorKind, appearance.floorColor]);
  useEffect(() => () => floor.dispose(), [floor]);
  const angle = appearance.sunAngle * Math.PI / 180, evening = appearance.lighting === "evening", studio = appearance.lighting === "studio";
  const lawn = useMemo(() => { const t = surfaceTexture("lawn", evening ? "#2c3a2a" : "#6f8f52"); t.repeat.set(80 / SURFACE_SIZE.lawn, 80 / SURFACE_SIZE.lawn); return t; }, [evening]);
  useEffect(() => () => lawn.dispose(), [lawn]);
  const sky = useMemo(() => {
    const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const [top, horizon] = studio ? ["#cfd2d6", "#f1f1f0"] : evening ? ["#0f1830", "#e2a071"] : ["#4f8fd6", "#dbe9f4"];
      const g = ctx.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, top); g.addColorStop(1, horizon);
      ctx.fillStyle = horizon; ctx.fillRect(0, 0, 4, 256); ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
    }
    const t = new CanvasTexture(canvas); t.colorSpace = SRGBColorSpace; return t;
  }, [evening, studio]);
  useEffect(() => () => sky.dispose(), [sky]);
  const outside = skyUrls(appearance.lighting);
  const resolve = (view: string) => (view !== "auto" && viewUrl(view) ? view : appearance.lighting === "evening" ? "sunset" : "garden");
  const views = [...new Set(room.features.filter((f) => f.kind === "window").map((f) => resolve(f.view)))].sort();
  const backdrop = views.length > 0;
  const floorPhoto = usePbr(FLOOR_SET[appearance.floor], [1, 1]);
  const center: [number, number, number] = [(b.x + b.width / 2) / 1000, 0, (b.y + b.height / 2) / 1000];
  const ceiling = room.height / 1000, reach = Math.max(b.width, b.height) / 2000 + 2.5;
  // With every wall standing the ceiling blocks the sun, so daylight only falls in through the windows.
  const closed = appearance.ceiling && !appearance.cutaway;
  const spots = useMemo(() => {
    const nx = Math.max(1, Math.min(4, Math.round(b.width / 1500))), nz = Math.max(1, Math.min(3, Math.round(b.height / 1500))), list: [number, number][] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) list.push([(b.x + (b.width * (i + 0.5)) / nx) / 1000, (b.y + (b.height * (j + 0.5)) / nz) / 1000]);
    return list;
  }, [b.x, b.y, b.width, b.height]);
  const lit = Math.max(1, Math.ceil(spots.length / 4));
  const floorLook = { wood: [0.48, 0.5], tile: [0.28, 1.2], marble: [0.12, 0], concrete: [0.6, 0.4] }[appearance.floor] ?? [0.5, 0];
  const proceduralEnvironment = <Environment resolution={128}><Lightformer intensity={3 * appearance.intensity} position={[center[0], 5, center[2]]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} /><Lightformer intensity={1.5} position={[center[0] - 5, 2, center[2]]} rotation-y={Math.PI / 2} scale={[5, 4, 1]} color={palette.sky} /><Lightformer intensity={1} position={[center[0] + 5, 2, center[2]]} rotation-y={-Math.PI / 2} scale={[5, 4, 1]} color={palette.light} /></Environment>;
  const layoutLines = useMemo(() => {
    const out: [number, number, number][] = [];
    for (const r of room.references) {
      if (r.text !== undefined) continue;
      for (let i = 1; i < r.points.length && out.length < 16000; i++) { const p = r.points[i - 1], q = r.points[i]; if (p && q) out.push([p.x / 1000, (r.z ?? 0) / 1000 + 0.006, p.y / 1000], [q.x / 1000, (r.z ?? 0) / 1000 + 0.006, q.y / 1000]); }
    }
    return out;
  }, [room.references]);
  const reportMeasureHover = (event: ThreeEvent<PointerEvent>) => {
    if ((!props.measureMode && !props.movePickMode && !props.moveTargetMode) || !props.onMeasureHover) return;
    const pointerX = (event.pointer.x + 1) * size.width / 2, pointerY = (1 - event.pointer.y) * size.height / 2;
    const cameraPosition = camera.getWorldPosition(new Vector3());
    const candidates = new Map<string, { point: [number, number, number]; depth: number; screenDistance: number }>();
    const addCorner = (point: Vector3) => {
      const projected = point.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return;
      const x = (projected.x + 1) * size.width / 2, y = (1 - projected.y) * size.height / 2;
      const screenDistance = Math.hypot(x - pointerX, y - pointerY);
      if (screenDistance > 26) return;
      const coordinates = point.toArray() as [number, number, number], key = coordinates.map((value) => Math.round(value * 1000)).join(",");
      const depth = cameraPosition.distanceTo(point), current = candidates.get(key);
      if (!current || depth < current.depth) candidates.set(key, { point: coordinates, depth, screenDistance });
    };
    if (props.moveTargetMode && props.onMoveCursor) {
      // Where the pointer is in the room at the height of the grab point; the hanging cabinet follows it.
      const height = props.moveHeight ?? 0, free = event.ray.intersectPlane(new Plane(UP, -height), new Vector3());
      if (free) props.onMoveCursor([Math.min((b.x + b.width + 3000) / 1000, Math.max((b.x - 3000) / 1000, free.x)), height, Math.min((b.y + b.height + 3000) / 1000, Math.max((b.y - 3000) / 1000, free.z))]);
    }
    const pick = !!props.movePickMode;
    if (pick || props.moveTargetMode) for (const point of props.moveTargetPoints ?? []) addCorner(new Vector3(...point));
    if (!props.moveTargetMode) {
      const layoutCorners = room.walls.length >= 3 ? room.walls.flatMap((wall) => [wall.a, wall.b]) : [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
      if (!pick && !props.platePickMode) for (const corner of layoutCorners) for (const height of [0, room.height / 1000]) addCorner(new Vector3(corner.x / 1000, height, corner.y / 1000));
      for (const hit of event.intersections) {
        if (hit.object.userData["helper"] || !(hit.object instanceof Mesh) || !(hit.object.geometry instanceof BufferGeometry)) continue;
        if (props.platePickMode) {
          let parent = hit.object.parent;
          while (parent && !parent.userData["placedItemId"]) parent = parent.parent;
          if (!parent) continue;
        }
        const geometry = hit.object.geometry;
        if (/^(Sphere|Cylinder|Cone|Torus|Capsule|Shape)Geometry$/.test(geometry.type)) continue;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        if (!box) continue;
        for (let corner = 0; corner < 8; corner++) {
          const point = new Vector3(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z);
          addCorner(hit.object.localToWorld(point));
        }
        // Curved panels expose their actual surface vertices, not only bounding-box corners.
        if (props.platePickMode && geometry.type !== "BoxGeometry") {
          const positions = geometry.getAttribute("position");
          if (positions) for (let i = 0; i < positions.count; i += Math.max(1, Math.ceil(positions.count / 512))) {
            addCorner(hit.object.localToWorld(new Vector3().fromBufferAttribute(positions, i)));
          }
        }
        // A grab point can also be the middle of any edge of a panel.
        if (pick || props.measureMode) for (let axis = 0; axis < 3; axis++) for (let side = 0; side < 4; side++) {
          const low = box.min.toArray(), high = box.max.toArray(), v: [number, number, number] = [0, 0, 0];
          let bit = 0;
          for (let k = 0; k < 3; k++) v[k] = k === axis ? ((low[k] ?? 0) + (high[k] ?? 0)) / 2 : ((side >> bit++) & 1 ? high[k] : low[k]) ?? 0;
          addCorner(hit.object.localToWorld(new Vector3(...v)));
        }
      }
    }
    props.onMeasureHover(rankPickCandidates([...candidates.values()]).map(({ point }) => point), [pointerX, pointerY]);
  };
  return <>
    <color attach="background" args={[palette.sky]} />
    <group onPointerMove={reportMeasureHover} onClick={(event: ThreeEvent<MouseEvent>) => { if (!props.moveTargetMode) return; event.stopPropagation(); if (event.delta < 5) props.onMoveTargetPoint?.(); }}>
    {/* The surroundings exist only behind window glass: each view is drawn where its windows are visible. */}
    {!props.isolatedItemId && views.map((v, i) => <Outlook key={v} view={v} stencil={i + 1} primary={i === 0} center={center} fallback={sky} />)}
    <ambientLight intensity={outside.hdr ? (evening ? 0.12 : closed ? 0.3 : 0.2) : evening ? 0.28 : closed ? 0.7 : 0.5} />
    <hemisphereLight args={[palette.sky, appearance.floorColor, outside.hdr ? (evening ? 0.15 : 0.3) : evening ? 0.3 : 0.6]} />
    <directionalLight position={[center[0] + 6 * Math.cos(angle), evening ? 2.2 : 5, center[2] + 6 * Math.sin(angle)]} target-position={center} intensity={(evening ? 0.6 : 3) * appearance.intensity} color={evening ? "#ffb27a" : palette.light} castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={0.5} shadow-camera-far={30} shadow-bias={-0.0003} shadow-normalBias={0.03} shadow-radius={3} />
    {outside.hdr ? <SceneAssetErrorBoundary key={outside.hdr} fallback={proceduralEnvironment}><Suspense fallback={null}><Environment files={outside.hdr} environmentIntensity={(evening ? 0.5 : studio ? 0.9 : 0.7) * Math.min(2, appearance.intensity)} /></Suspense></SceneAssetErrorBoundary> : tx(proceduralEnvironment)}
    {!props.isolatedItemId && !backdrop && <mesh rotation-x={-Math.PI / 2} position={[center[0], -0.02, center[2]]} receiveShadow raycast={() => null}><circleGeometry args={[40, 48]} />{studio ? <meshStandardMaterial color={palette.wall} roughness={1} /> : <meshStandardMaterial map={lawn} roughness={1} />}</mesh>}
    {!props.isolatedItemId && <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={(e: ThreeEvent<MouseEvent>) => { if (!props.measureMode) return; e.stopPropagation(); props.onMeasurePoint?.(e.point.toArray() as [number, number, number]); }}><shapeGeometry args={[shape]} />{wireframeMode ? <meshBasicMaterial color="#2dd4bf" wireframe /> : floorPhoto
      ? <meshStandardMaterial key={`photo-${appearance.floor}`} color={appearance.floorColor} map={floorPhoto.map} normalMap={floorPhoto.normalMap} normalScale={[0.6, 0.6]} roughnessMap={floorPhoto.roughnessMap} roughness={FLOOR_GLOSS[appearance.floor]} envMapIntensity={appearance.floor === "marble" ? 1.2 : 0.8} />
      : <meshStandardMaterial key="drawn" map={floor} bumpMap={floorLook[1] ? floor : null} bumpScale={floorLook[1] ?? 0} roughness={floorLook[0] ?? 0.5} envMapIntensity={appearance.floor === "marble" ? 1.2 : 0.7} />}</mesh>}
    {!props.isolatedItemId && appearance.ceiling && <mesh rotation-x={-Math.PI / 2} position={[0, ceiling, 0]} castShadow={closed} raycast={() => null}><shapeGeometry args={[shape]} />{wireframeMode ? <meshBasicMaterial color="#e2e8f0" wireframe side={BackSide} /> : <meshStandardMaterial color="#fbfaf7" roughness={0.95} side={BackSide} />}</mesh>}
    {!props.isolatedItemId && appearance.ceiling && appearance.spots && spots.map(([x, z], i) => <group key={i} position={[x, ceiling - 0.004, z]}>
      <mesh rotation-x={Math.PI / 2} raycast={() => null}><ringGeometry args={[0.04, 0.055, 24]} /><meshStandardMaterial color="#e9e8e4" metalness={0.6} roughness={0.3} /></mesh>
      <mesh rotation-x={Math.PI / 2} raycast={() => null}><circleGeometry args={[0.04, 24]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={evening ? 9 : 4} /></mesh>
      {i % lit === 0 && <pointLight position={[0, -0.1, 0]} color={palette.light} intensity={(evening ? 5 : closed ? 3 : 1.5) * appearance.intensity} distance={6} decay={2} />}
    </group>)}
    {!props.isolatedItemId && <Walls room={room} scene={scene} palette={palette} wireframeMode={wireframeMode} parallelView={props.parallelView} viewRef={(view) => views.indexOf(resolve(view)) + 1} />}
    {scene.items.filter((i) => i.roomId === room.id && !i.hidden && (!props.isolatedItemId || i.id === props.isolatedItemId)).map((item) => <Cabinet key={item.id} {...props} item={item} />)}
    {!props.isolatedItemId && scene.decor.filter((d) => d.roomId === room.id).map((decor) => <Decoration key={decor.id} {...props} decor={decor} />)}
    {(props.measureMode || props.movePickMode || props.moveTargetMode) && props.measureHoverPoints?.map((point, index) => index === (props.measureDepthIndex ?? 0) ? <group key={`measure-hover-${index}`}>
      <MeasureMarker point={point} color="#06b6d4" pixels={8} />
      <Html position={point} center style={{ pointerEvents: "none" }} zIndexRange={[40, 0]}><div className="relative flex size-9 items-center justify-center rounded-full border-[3px] border-primary bg-background/20 shadow-[0_0_0_3px_white]">
        <span className="absolute h-0.5 w-12 bg-primary" /><span className="absolute h-12 w-0.5 bg-primary" />
        <div className="absolute left-12 top-0 min-w-44 rounded-lg border-2 border-primary bg-background px-3 py-2 text-foreground shadow-xl"><strong className="block whitespace-nowrap text-xs">{tr("Click to select this point")}</strong><span className="block whitespace-nowrap font-mono text-[10px]">X {Math.round(point[0]*1000)} · Y {Math.round(-point[2]*1000)} · Z {Math.round(point[1]*1000)}</span>{(props.measureHoverPoints?.length ?? 0) > 1 && <span className="block text-[10px]">{tr`Point ${index+1} of ${props.measureHoverPoints?.length ?? 0} · Tab: next`}</span>}</div>
      </div></Html>
    </group> : null)}
    {!props.isolatedItemId && scene.plates.filter((p) => p.roomId === room.id).map((plate) => <RoomPlateMesh key={plate.id} plate={plate} />)}
    {props.platePreview && <RoomPlateMesh plate={props.platePreview} preview />}
    {props.wcs && <group userData={{ helper: true }}>
      {([["X", "#dc2626", [0.6, 0, 0]], ["Y", "#16a34a", [0, 0, -0.6]], ["Z", "#2563eb", [0, 0.6, 0]]] as const).map(([name, color, tip]) => <group key={name}>
        <Line points={[[0, 0.004, 0], [tip[0], tip[1] + 0.004, tip[2]]]} color={color} lineWidth={3.5} depthTest={false} renderOrder={30} raycast={() => null} />
        <Html position={[tip[0] * 1.12, tip[1] * 1.12 + 0.004, tip[2] * 1.12]} center style={{ pointerEvents: "none", color, fontWeight: 700, fontSize: 12, textShadow: "0 0 3px #fff, 0 0 3px #fff" }}>{name}</Html>
      </group>)}
      <mesh position={[0, 0.004, 0]} raycast={() => null} renderOrder={30}><boxGeometry args={[0.05, 0.05, 0.05]} /><meshBasicMaterial color="#f8fafc" depthTest={false} /></mesh>
      {room.layouts.map((l) => <Html key={l.source} position={[l.x / 1000, l.z / 1000 + 0.01, l.y / 1000]} center style={{ pointerEvents: "none", fontSize: 10, color: "#0ea5e9", whiteSpace: "nowrap", textShadow: "0 0 3px #fff" }}>⌖ {l.source}</Html>)}
    </group>}
    {(props.moveTargetMode || props.wcs) && layoutLines.length > 1 && <Line points={layoutLines} segments color="#0ea5e9" lineWidth={1.2} depthTest={false} renderOrder={25} userData={{ helper: true }} raycast={() => null} />}
    {props.moveTargetMode && props.moveGuide && <group userData={{ helper: true }}>
      <Line points={[props.moveGuide.a, props.moveGuide.b]} color="#ea580c" lineWidth={4} depthTest={false} renderOrder={28} raycast={() => null} />
      <MeasureMarker point={props.moveGuide.corner} color="#ea580c" pixels={18} />
      <MeasureLine a={props.moveGuide.corner} b={props.moveGuide.point} live />
    </group>}
    {props.measurePoints?.map((point, index) => <MeasureMarker key={`measure-point-${index}`} point={point} color={index === 0 ? "#f97316" : "#06b6d4"} pixels={12} />)}
    {props.measureMode && props.measurements?.map((m, index) => <MeasureLine key={`measure-${index}`} a={m[0]} b={m[1]} />)}
    {props.measureMode && props.measurePoints?.[0] && props.measureHoverPoints?.[props.measureDepthIndex ?? 0] && <MeasureLine a={props.measurePoints[0]} b={props.measureHoverPoints[props.measureDepthIndex ?? 0]!} live />}
    {!props.isolatedItemId && room.features.filter((f) => ["column", "obstacle"].includes(f.kind)).map((f) => <mesh key={f.id} position={[(f.x + f.width / 2) / 1000, (f.height || room.height) / 2000, (f.y + f.depth / 2) / 1000]} rotation-y={-f.rotation * Math.PI / 180} castShadow receiveShadow><boxGeometry args={[f.width / 1000, (f.height || room.height) / 1000, f.depth / 1000]} />{wireframeMode ? <meshBasicMaterial color="#fb7185" wireframe /> : <meshStandardMaterial color={appearance.wallColor} />}</mesh>)}
    </group>
  </>;
}
