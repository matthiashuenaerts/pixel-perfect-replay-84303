import { tr, tx } from "@/lib/i18n";
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Html, Lightformer, Line, useGLTF } from "@react-three/drei";
import { DoorClosed, DoorOpen, Move, Pencil, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { AlwaysStencilFunc, EqualStencilFunc, ReplaceStencilOp, BackSide, Box3, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Plane, MeshPhysicalMaterial, RepeatWrapping, Shape, SRGBColorSpace, TextureLoader, Vector2, Vector3, type Group, type InterleavedBufferAttribute, type Ray, type Texture } from "three";
import type { Material } from "@/lib/library";
import { rankPickCandidates } from "@/lib/planner/point-picker";
import { RoomPlateMesh } from "./RoomPlateMesh";
import { plateOutline } from "@/lib/planner/plates";
import type { RoomPlate } from "@/lib/planner/model";
import type { Scene, Room, Placed, Decor, RoomElement } from "@/lib/planner/model";
import { bounds, distance, projectOnWall, resizePlaced, snapGrid, snapPlacement, surfaceHeight, type Edge } from "@/lib/planner/geometry";
import { resolveSlots } from "@/lib/planner/finishes";
import { buildCabinet, deriveConfig, LIMITS, SHEEN_ROUGHNESS, type Mover, type Part, type Role } from "@/lib/planner/cabinet";
import { decorEntry, isProceduralDecor, type DecorEntry } from "@/lib/planner/decor";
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
  /** Called after a resize handle is released so UI can offer quick numeric edit. */
  onResizeEdit?: ((info: { id: string; field: "x"|"y"|"z"|"w"|"h"|"d"; value: number; label: string }) => void) | undefined;
  /** Doors and drawers standing open ("<cabinet id>:<component id>"); double-click toggles one. */
  open: string[];
  onToggle: (key: string) => void;
    onOpenSelected?: (() => void) | undefined;
    onCloseSelected?: (() => void) | undefined;
    onShowProperties?: (() => void) | undefined;
  isolatedItemId?: string | null | undefined;
  /** Exclude this item from snap targets (e.g. the item being moved/placed). */
  excludeSnapItemId?: string | null | undefined;
  selectedComponent?: string | null | undefined;
  exploded?: boolean | undefined;
  sectionView?: boolean | undefined;
  platePickMode?: boolean | undefined;
  platePreview?: RoomPlate | null | undefined;
  measureMode?: boolean | undefined;
  measurePoints?: [number, number, number][] | undefined;
  measureHoverPoints?: [number, number, number][] | undefined;
  measureHoverKinds?: ("point" | "edge")[] | undefined;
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
  viewMode?: "solid" | "wireframe" | "realism" | undefined;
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
  /** Right-click a door/drawer in the view to open or close just that part. */
  onToggleDoor?: ((cabinetId: string, moverId: string) => void) | undefined;
  /** Re-attach (move by an anchor point) for plates and decor. */
  anchorPickMode?: boolean | undefined;
  anchorTargetMode?: boolean | undefined;
  anchorHeight?: number | undefined;
  onAnchorGrabPoint?: ((point: [number, number, number]) => void) | undefined;
  onAnchorCursor?: ((point: [number, number, number]) => void) | undefined;
  onAnchorTargetPoint?: (() => void) | undefined;
  onMovePlate?: ((plateId: string) => void) | undefined;
  onMoveItem?: ((itemId: string) => void) | undefined;
  /** While picking a new anchor point for a plate/decor, only that object is shown (isolated, centred). */
  anchorFocusId?: string | null | undefined;
  onDeletePlate?: ((plateId: string) => void) | undefined;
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
    const roughness = sheen ?? material?.roughness ?? look.roughness, metalness = material?.metalness ?? look.metalness;
    // Physical material: lacquered/polished surfaces get a clearcoat layer; matte ones stay bare.
    const clearcoat = sheen !== undefined ? Math.max(0, 0.5 - roughness * 0.55) : material?.kind === "worktop" ? 0.35 : 0;
    const mat = new MeshPhysicalMaterial({ color, roughness, metalness, envMapIntensity: metalness > 0.5 ? 1.25 : material?.kind === "worktop" ? 1.0 : 0.65, clearcoat, clearcoatRoughness: 0.28, specularIntensity: 1 });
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
    result.map = pbr.map; result.normalMap = pbr.normalMap; result.roughnessMap = sheen === undefined ? pbr.roughnessMap : null; result.normalScale.set(0.8, 0.8);
    result.color.set(material?.color ?? fallback); result.roughness = sheen ?? (material?.has_grain ? 1 : 0.55); result.needsUpdate = true;
    if (drawn && drawn !== pbr.map) drawn.dispose();
  }, [pbr, result]);
  useEffect(() => { for (const t of [result.map, result.normalMap, result.roughnessMap]) if (t) { t.center.set(0.5, 0.5); t.rotation = turn ? Math.PI / 2 : 0; } }, [pbr, result, turn]);
  useEffect(() => {
    const loader = new TextureLoader(); loader.setCrossOrigin("anonymous"); let cancelled = false;
    const loaded: Texture[] = [];
    const paths: ["map" | "normalMap" | "roughnessMap", string | null | undefined][] = [["map", material?.albedo_path], ["normalMap", material?.normal_path], ["roughnessMap", material?.roughness_path]];
    for (const [key, path] of paths) {
      const raw = path ? (urls[path] ?? (/^https?:\/\//i.test(path) ? path : undefined)) : undefined;
      const url = raw ? raw.replace(/^https?:\/\/cdn\.egger\.com\//i, "/egger-cdn/") : undefined;
      if (!url) continue;
      const apply = (texture: Texture) => {
        if (cancelled) { texture.dispose(); return; }
        loaded.push(texture); texture.wrapS = texture.wrapT = RepeatWrapping; texture.anisotropy = 16;
        const scale = (material?.texture_scale_mm || 1000) / 1000; texture.repeat.set(size[0] / scale, size[1] / scale);
        if (key === "map") { texture.colorSpace = SRGBColorSpace; result.color.set("white"); result.map?.dispose(); }
        result[key] = texture; result.needsUpdate = true;
      };
      loader.load(url, apply, undefined, () => { if (!cancelled && raw && url !== raw) loader.load(raw, apply); });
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
  useFrame(() => { if (marker.current) { marker.current.scale.setScalar(worldSize()); marker.current.quaternion.copy(camera.quaternion); } });
  return <mesh ref={marker} position={point} scale={worldSize()} renderOrder={31} userData={{ helper: true }} raycast={() => null}>
    <ringGeometry args={[0.32, 0.5, 28]} />
    <meshBasicMaterial color={color} depthTest={false} depthWrite={false} side={2} />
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
  return (SHARED[role] ??= new MeshPhysicalMaterial({ color: look.color, roughness: look.roughness, metalness: look.metalness, envMapIntensity: look.metalness > 0.5 ? 1.3 : 0.9, clearcoat: role === "appliance" ? 0.5 : 0, clearcoatRoughness: 0.25, ...(look.opacity ? { transparent: true, opacity: look.opacity, depthWrite: false } : {}) }));
}
const tints = new Map<string, MeshStandardMaterial>();
const tinted = (hex: string) => { let m = tints.get(hex); if (!m) { m = new MeshStandardMaterial({ color: hex, roughness: 0.38, metalness: 0.8, envMapIntensity: 1.25 }); tints.set(hex, m); } return m; };
const componentFinishes = new Map<string, MeshStandardMaterial>();
const componentFinish = (part: Part) => {
  const key = `${part.role}:${part.color}`;
  let m = componentFinishes.get(key);
  if (!m) { m = new MeshStandardMaterial({ color: part.color ?? "#d8d5cf", roughness: part.role === "metal" || part.role === "steel" ? 0.32 : 0.55, metalness: part.role === "metal" || part.role === "steel" ? 0.75 : 0, envMapIntensity: part.role === "metal" || part.role === "steel" ? 1.25 : 0.65 }); componentFinishes.set(key, m); }
  return m;
};
type Mats = (part: Part) => MeshStandardMaterial;
const WIREFRAME_COLORS: Record<Role, string> = {
  carcass: "#22d3ee", interior: "#4ade80", shelf: "#a3e635", back: "#60a5fa", plinth: "#fb7185", front: "#fb923c", glass: "#38bdf8", drawer: "#c084fc", handle: "#facc15", metal: "#eab308", wire: "#e2e8f0", appliance: "#818cf8", steel: "#94a3b8", wood: "#84cc16", white: "#f8fafc", dark: "#f472b6", bottle: "#34d399",
};

function PartMesh({ part, mats, cabinetId, cabinetCenter, explodeFactor = 0, editable = false, selected = false, measureMode = false, movePickMode = false, anchorPickMode = false, sectionView = false, wireframeMode = false, axisLocks, onSelect, onMove, onCommit, onMeasurePoint, onMoveGrabPoint, onAnchorGrabPoint }: { part: Part; mats: Mats; cabinetId: string; cabinetCenter: [number, number, number]; explodeFactor?: number | undefined; editable?: boolean | undefined; selected?: boolean | undefined; measureMode?: boolean | undefined; movePickMode?: boolean | undefined; anchorPickMode?: boolean | undefined; sectionView?: boolean | undefined; wireframeMode?: boolean | undefined; axisLocks?: { x: boolean; y: boolean; z: boolean } | undefined; onSelect?: ((partId: string, edit: boolean) => void) | undefined; onMove?: ((cabinetId: string, partId: string, pos: [number, number, number]) => void) | undefined; onCommit?: (() => void) | undefined; onMeasurePoint?: ((point: [number, number, number]) => void) | undefined; onMoveGrabPoint?: ((point: [number, number, number]) => void) | undefined; onAnchorGrabPoint?: ((point: [number, number, number]) => void) | undefined }) {
  const material = mats(part), pos: [number, number, number] = [0, 1, 2].map((axis) => (part.pos[axis]! + (part.pos[axis]! - cabinetCenter[axis]!) * explodeFactor) / 1000) as [number, number, number], ry = part.ry ?? 0;
  const wireColor = WIREFRAME_COLORS[part.role];
  const size: [number, number, number] = [Math.max(0.001, part.size[0] / 1000), Math.max(0.001, part.size[1] / 1000), Math.max(0.001, part.size[2] / 1000)];
  const select = editable && onSelect ? { onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number, number, number]); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(part.id, false); }, onDoubleClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number, number, number]); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(part.id, true); } } : {};
  const drag = useDrag(editable && selected && !!onMove && !measureMode && !anchorPickMode,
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
function Moving({ mover, open, mats, cabinetId, cabinetCenter, explodeFactor = 0, editable = false, selectedComponent, measureMode = false, movePickMode = false, anchorPickMode = false, sectionView = false, wireframeMode = false, axisLocks, onSelectComponent, onMoveComponent, onCommitComponent, onMeasurePoint, onMoveGrabPoint, onAnchorGrabPoint, onToggleDoor }: { mover: Mover; open: boolean; mats: Mats; cabinetId: string; cabinetCenter: [number, number, number]; explodeFactor?: number | undefined; editable?: boolean | undefined; selectedComponent?: string | null | undefined; measureMode?: boolean | undefined; movePickMode?: boolean | undefined; anchorPickMode?: boolean | undefined; sectionView?: boolean | undefined; wireframeMode?: boolean | undefined; axisLocks?: { x: boolean; y: boolean; z: boolean } | undefined; onSelectComponent?: ((partId: string, edit: boolean) => void) | undefined; onMoveComponent?: ((cabinetId: string, partId: string, pos: [number, number, number]) => void) | undefined; onCommitComponent?: (() => void) | undefined; onMeasurePoint?: ((point: [number, number, number]) => void) | undefined; onMoveGrabPoint?: ((point: [number, number, number]) => void) | undefined; onAnchorGrabPoint?: ((point: [number, number, number]) => void) | undefined; onToggleDoor?: ((cabinetId: string, moverId: string) => void) | undefined }) {
  const toggleThis = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); const native = e as unknown as { preventDefault?: () => void; nativeEvent?: { preventDefault?: () => void } }; native.preventDefault?.(); native.nativeEvent?.preventDefault?.(); onToggleDoor?.(cabinetId, mover.id); };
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
    {mover.parts.map((p) => <PartMesh key={p.id} part={p} mats={mats} cabinetId={cabinetId} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={editable} selected={selectedComponent === p.id} measureMode={measureMode} movePickMode={movePickMode} anchorPickMode={anchorPickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelect={onSelectComponent} onMove={onMoveComponent} onCommit={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} onAnchorGrabPoint={onAnchorGrabPoint} />)}
    {mover.children.map((c) => <Moving key={c.id} mover={c} open={open} mats={mats} cabinetId={cabinetId} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={editable} selectedComponent={selectedComponent} measureMode={measureMode} movePickMode={movePickMode} anchorPickMode={anchorPickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelectComponent={onSelectComponent} onMoveComponent={onMoveComponent} onCommitComponent={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} onAnchorGrabPoint={onAnchorGrabPoint} onToggleDoor={onToggleDoor} />)}
  </>;
  if (m.type === "slide") return <group ref={ref} onContextMenu={toggleThis}>{tx(content)}</group>;
  const pivot: [number, number, number] = [m.pivot[0] / 1000, m.pivot[1] / 1000, m.pivot[2] / 1000];
  return <group position={pivot} onContextMenu={toggleThis}><group ref={ref}><group position={[-pivot[0], -pivot[1], -pivot[2]]}>{tx(content)}</group></group></group>;
}

function Cabinet({ item, scene, room, materials, urls, palette, selected, editable, onSelect, onDraft, onCommit, open, isolatedItemId, selectedComponent, exploded, measureMode, moveSelectMode, movePickMode, moveTargetMode, sectionView, wireframeMode, axisLocks, onMeasurePoint, onMoveGrabPoint, onMoveTargetPoint, onMoveItemSelected, onSelectComponent, onMoveComponent, onCommitComponent, onIsolate, onOpenSelected, onCloseSelected, onShowProperties, onToggleDoor, anchorPickMode, onAnchorGrabPoint, anchorTargetMode, onAnchorTargetPoint, onMoveItem, onResizeEdit }: SceneProps & { item: Placed }) {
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
  const own = useMemo(() => Object.fromEntries(Object.entries(config.colors).filter(([, c]) => /^#[0-9a-f]{6}$/i.test(c)).map(([role, color]) => [role, new MeshPhysicalMaterial({ color, roughness: sheen ?? 0.55, envMapIntensity: 0.65, clearcoat: sheen !== undefined ? Math.max(0, 0.5 - (sheen ?? 0.55) * 0.55) : 0, clearcoatRoughness: 0.28 })])), [colorKey, sheen]);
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
  const drag = useDrag(editable && isSelected && !isolatedItemId && !item.locked && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode && !anchorTargetMode && !anchorPickMode,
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
  const lastResize = useRef<{ field: "x"|"y"|"z"|"w"|"h"|"d"; label: string; value: number } | null>(null);
  const start = () => { origin.current = { item, base: scene, group: [item] }; lastResize.current = null; };
  const edge = (which: Edge) => (mm: number) => { const o = origin.current; if (!o) return; const next = resizePlaced(o.item, which, mm, room); const field = which === "left" || which === "right" ? "w" : (which === "front" || which === "back" ? "d" : "w"); const label = field === "w" ? "Width" : "Depth"; lastResize.current = { field, label, value: next[field] as number }; apply(next); };
  const lift = (mm: number) => { const o = origin.current; if (o && !axisLocks?.z) { const z = Math.max(0, snapGrid(o.item.z + mm, 10)); lastResize.current = { field: "z", label: "Floor height", value: z }; apply({ ...o.item, z }); } };
  const raise = (mm: number) => { const o = origin.current; if (!o) return; const s = o.item.snapshot, step = Math.max(1, s.height_step), [lo, hi] = o.item.config ? LIMITS.h : [Math.min(s.height_min, s.height_max), Math.max(s.height_max, s.height_min)]; const h = Math.max(lo, Math.min(hi, Math.round((o.item.h + mm) / step) * step)); lastResize.current = { field: "h", label: "Height", value: h }; apply({ ...o.item, h }); };
  const finishResize = () => {
    onCommit();
    const r = lastResize.current;
    if (r) onResizeEdit?.({ id: item.id, field: r.field, value: r.value, label: r.label });
    lastResize.current = null;
  };

  const componentEditable = editable && isolatedItemId === item.id && !item.locked;
  const selectComponent = (partId: string, edit: boolean) => onSelectComponent?.(partId, edit);
  const cabinetCenter: [number, number, number] = [item.w / 2, item.h / 2, item.d / 2], explodeFactor = exploded ? 0.6 : 0;
  return <group position={[item.x / 1000, item.z / 1000, item.y / 1000]} rotation-y={-item.rotation * Math.PI / 180} {...drag}
    userData={{ placedItemId: item.id }}
    onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorTargetMode) { if (e.delta < 5) onAnchorTargetPoint?.(); } else if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number, number, number]); else if (moveSelectMode) onMoveItemSelected?.(item.id); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (moveTargetMode) { if (e.delta < 5) onMoveTargetPoint?.(); } else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(item.id, e.shiftKey); }}
    onDoubleClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorTargetMode) { if (e.delta < 5) onAnchorTargetPoint?.(); } else if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number, number, number]); else if (moveSelectMode) onMoveItemSelected?.(item.id); else if (movePickMode) onMoveGrabPoint?.(e.point.toArray() as [number, number, number]); else if (!moveTargetMode && measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else if (!moveTargetMode && !isolatedItemId && !worktop) onIsolate?.(item.id); }}>
    {!built ? <Panel size={[w, h, d]} position={[w / 2, h / 2, d / 2]} material={worktop ? top : front} round={worktop ? 0.003 : 0} wireColor={wireframeMode ? WIREFRAME_COLORS.front : undefined} /> : <>
      {built.parts.map((p) => <PartMesh key={p.id} part={p} mats={mats} cabinetId={item.id} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={componentEditable} selected={selectedComponent === p.id} measureMode={!!measureMode} movePickMode={!!movePickMode} anchorPickMode={!!anchorPickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelect={selectComponent} onMove={onMoveComponent} onCommit={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} onAnchorGrabPoint={onAnchorGrabPoint} />)}
      {built.movers.map((m) => <Moving key={m.id} mover={m} open={open.includes(`${item.id}:${m.id}`)} mats={mats} cabinetId={item.id} cabinetCenter={cabinetCenter} explodeFactor={explodeFactor} editable={componentEditable} selectedComponent={selectedComponent} measureMode={!!measureMode} movePickMode={!!movePickMode} anchorPickMode={!!anchorPickMode} sectionView={sectionView} wireframeMode={wireframeMode} axisLocks={axisLocks} onSelectComponent={selectComponent} onMoveComponent={onMoveComponent} onCommitComponent={onCommitComponent} onMeasurePoint={onMeasurePoint} onMoveGrabPoint={onMoveGrabPoint} onAnchorGrabPoint={onAnchorGrabPoint} onToggleDoor={onToggleDoor} />)}
      {scene.appearance.underCabinet && mount === "wall" && <>
        <mesh position={[w / 2, -0.004, d - 0.05]}><boxGeometry args={[w - 0.04, 0.006, 0.014]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={4} /></mesh>
        <pointLight position={[w / 2, -0.06, d / 2]} color={palette.light} intensity={2.5 * scene.appearance.intensity} distance={2.2} decay={2} />
      </>}
    </>}
    {isSelected && <mesh position={[w / 2, h / 2, d / 2]} userData={{ helper: true }} raycast={() => null}><boxGeometry args={[w + 0.014, h + 0.014, d + 0.014]} /><meshBasicMaterial wireframe color="#f97316" depthTest={false} /></mesh>}
    {single && editable && !item.locked && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode && <>
      <Handle position={[w + 0.04, h / 2, d / 2]} axis={[1, 0, 0]} color={palette.front} onStart={start} onMove={edge("right")} onEnd={finishResize} />
      <Handle position={[-0.04, h / 2, d / 2]} axis={[-1, 0, 0]} color={palette.front} onStart={start} onMove={edge("left")} onEnd={finishResize} />
      <Handle position={[w / 2, h / 2, d + 0.06]} axis={[0, 0, 1]} color={palette.front} onStart={start} onMove={edge("front")} onEnd={finishResize} />
      {worktop && <Handle position={[w / 2, h / 2, -0.04]} axis={[0, 0, -1]} color={palette.front} onStart={start} onMove={edge("back")} onEnd={finishResize} />}
      {!worktop && <Handle position={[w / 2, h + 0.04, d / 2]} axis={[0, 1, 0]} color={palette.front} onStart={start} onMove={raise} onEnd={finishResize} />}
      {mount !== "floor" && mount !== "tall" && <Handle arrow position={[w / 2, h + 0.22, d / 2]} axis={[0, 1, 0]} color={palette.handle} onStart={start} onMove={lift} onEnd={finishResize} />}
    </>}
    {single && editable && !measureMode && !moveSelectMode && !movePickMode && !moveTargetMode && !isolatedItemId && <Html position={[w / 2, h / 2, d / 2]} center zIndexRange={[30, 0]}><div className="flex items-center gap-1 rounded-xl border border-border/70 bg-background/95 p-1 shadow-xl backdrop-blur" onPointerDown={(event) => event.stopPropagation()}>
      {(() => { const isOpen = open.some((k) => k.startsWith(`${item.id}:`)); return <Button type="button" size="icon" variant="ghost" className="size-8" title={isOpen ? tr("Close cabinet") : tr("Open cabinet")} aria-label={isOpen ? tr("Close cabinet") : tr("Open cabinet")} onClick={(event) => { event.stopPropagation(); if (isOpen) onCloseSelected?.(); else onOpenSelected?.(); }}>{isOpen ? <DoorClosed className="size-4" /> : <DoorOpen className="size-4" />}</Button>; })()}
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Move (re-attach anchor)")} aria-label={tr("Move (re-attach anchor)")} onClick={(event) => { event.stopPropagation(); onMoveItem?.(item.id); }}><Move className="size-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Show properties")} aria-label={tr("Show properties")} onClick={(event) => { event.stopPropagation(); onShowProperties?.(); }}><SlidersHorizontal className="size-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Edit cabinet")} aria-label={tr("Edit cabinet")} onClick={(event) => { event.stopPropagation(); onIsolate?.(item.id); }}><Pencil className="size-4" /></Button>
    </div></Html>}
  </group>;
}

/* ---------- room shell ---------- */

const WALL_LOOK: Record<Scene["appearance"]["wall"], { roughness: number; bump: number }> = { paint: { roughness: 0.92, bump: 0 }, plaster: { roughness: 0.97, bump: 0.6 }, limewash: { roughness: 0.96, bump: 0.5 }, wallpaper: { roughness: 0.9, bump: 0.2 }, brick: { roughness: 0.9, bump: 2.5 }, stone: { roughness: 0.88, bump: 1.8 }, concrete: { roughness: 0.85, bump: 0.8 }, microcement: { roughness: 0.78, bump: 0.45 }, wood_panels: { roughness: 0.72, bump: 0.8 } };
// Photo PBR where it matches; for others we still borrow normal/roughness from a similar real material.
const WALL_SET: Partial<Record<Scene["appearance"]["wall"], PbrKind>> = { paint: "wall_plaster", plaster: "wall_plaster", limewash: "wall_plaster", wallpaper: "wall_plaster", brick: "wall_brick", stone: "wall_brick", concrete: "wall_concrete", microcement: "wall_concrete", wood_panels: "wood_veneer" };
const WALL_USE_PHOTO_ALBEDO: Record<Scene["appearance"]["wall"], boolean> = { paint: false, plaster: true, limewash: false, wallpaper: false, brick: true, stone: false, concrete: true, microcement: false, wood_panels: true };
const FLOOR_SET: Partial<Record<Scene["appearance"]["floor"], PbrKind>> = { wood: "floor_wood", oak: "floor_wood", walnut: "floor_wood", herringbone: "floor_wood", tile: "floor_tile", marble: "floor_marble", limestone: "floor_marble", terrazzo: "floor_tile", concrete: "floor_concrete", microcement: "floor_concrete" };
const FLOOR_USE_PHOTO_ALBEDO: Record<Scene["appearance"]["floor"], boolean> = { wood: true, oak: true, walnut: true, herringbone: false, tile: true, marble: true, limestone: false, terrazzo: false, concrete: true, microcement: false };
const FLOOR_GLOSS: Record<Scene["appearance"]["floor"], number> = { wood: 0.9, oak: 0.82, walnut: 0.78, herringbone: 0.8, tile: 0.75, marble: 0.4, limestone: 0.62, terrazzo: 0.55, concrete: 1, microcement: 0.86 };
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
  const pbr = usePbr(WALL_SET[kind] ?? null, [w, h], [x - w / 2, y - h / 2]);
  const relief = kind === "paint" ? 0.18 : kind === "brick" ? 1.2 : 0.7;
  const wallEnv = kind === "microcement" ? 0.65 : kind === "wood_panels" ? 0.55 : kind === "stone" ? 0.35 : kind === "brick" ? 0.28 : kind === "paint" ? 0.25 : 0.35;
  const wallRough = kind === "microcement" ? 0.72 : kind === "wood_panels" ? 0.68 : kind === "paint" ? 0.92 : 1;
  const usePhotoAlbedo = WALL_USE_PHOTO_ALBEDO[kind] ?? false;
  return <mesh position={[x, y, 0]} castShadow receiveShadow><boxGeometry args={[w, h, thick]} />{wireframeMode ? <meshBasicMaterial color="#38bdf8" wireframe /> : pbr
    ? <meshPhysicalMaterial key={`photo-${kind}`} color={usePhotoAlbedo ? "#ffffff" : color} map={usePhotoAlbedo ? pbr.map : map} normalMap={pbr.normalMap} normalScale={[relief, relief]} roughnessMap={pbr.roughnessMap} roughness={wallRough} envMapIntensity={wallEnv} clearcoat={kind === "microcement" ? 0.12 : 0} clearcoatRoughness={0.3} />
    : <meshPhysicalMaterial key="drawn" color={color} map={map} bumpMap={look.bump ? map : null} bumpScale={look.bump} roughness={look.roughness} envMapIntensity={0.45} clearcoat={kind === "microcement" ? 0.08 : 0} clearcoatRoughness={0.35} />}</mesh>;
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

function LoadedDecor({ entry }: { entry: DecorEntry & { url: string } }) {
  const gltf = useGLTF(entry.url) as any;
  const fitted = useMemo(() => {
    const source = Array.isArray(gltf) ? gltf[0]?.scene : gltf.scene;
    const clone = source.clone(true);
    const box = new Box3().setFromObject(clone), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    const scale = entry.height ? entry.height / Math.max(0.001, size.y) : 1;
    clone.traverse((o: any) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.geometry = plainGeometry(o.geometry as BufferGeometry);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = mats.map((m: any) => {
        if (!m) return m;
        const mat = m.clone?.() ?? m;
        // Boost PBR response so real models read with color/structure/reflection under room lighting.
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1, 1.35);
        if ("roughness" in mat && typeof mat.roughness === "number") mat.roughness = Math.min(1, Math.max(0.04, mat.roughness));
        if ("metalness" in mat && typeof mat.metalness === "number") mat.metalness = Math.min(1, Math.max(0, mat.metalness));
        if (mat.map) { mat.map.colorSpace = SRGBColorSpace; mat.map.needsUpdate = true; }
        if (mat.emissiveMap) { mat.emissiveMap.colorSpace = SRGBColorSpace; mat.emissiveMap.needsUpdate = true; }
        mat.needsUpdate = true;
        return mat;
      });
      if (!Array.isArray(o.material)) o.material = (o.material as any);
      if (Array.isArray(mats) && mats.length === 1) o.material = (o.material as any[])[0];
    });
    return { clone, scale, offset: [-center.x * scale, -(entry.hang ? box.max.y : box.min.y) * scale, -center.z * scale] as [number, number, number], drop: size.y * scale };
  }, [gltf, entry.height, entry.hang]);
  return <>
    <group position={fitted.offset} scale={fitted.scale}><primitive object={fitted.clone} /></group>
    {entry.hang && <pointLight position={[0, -fitted.drop - 0.05, 0]} intensity={2.5} distance={5} decay={2} color="#ffe2b8" />}
  </>;
}

const _decorTex: Record<string, Texture> = {};
function decorTex(key: string, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, size = 128, repeat = 1): Texture {
  const k = key + ":" + size + ":" + repeat;
  if (_decorTex[k]) return _decorTex[k];
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  const ctx = c.getContext("2d")!; draw(ctx, size, size);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = SRGBColorSpace; t.needsUpdate = true;
  _decorTex[k] = t; return t;
}
const texWood = (tone = "#c79f72") => decorTex("wood:"+tone, (ctx,w,h) => {
  ctx.fillStyle = tone; ctx.fillRect(0,0,w,h);
  for (let i=0;i<120;i++){ ctx.strokeStyle = `rgba(70,40,20,${0.03+Math.random()*0.07})`; ctx.lineWidth = 1+Math.random()*2;
    ctx.beginPath(); const y=Math.random()*h; ctx.moveTo(0,y);
    for(let x=0;x<=w;x+=8) ctx.lineTo(x, y + Math.sin(x*0.08+i)*3 + (Math.random()-0.5)*2); ctx.stroke(); }
  for(let i=0;i<900;i++){ ctx.fillStyle=`rgba(255,245,225,${Math.random()*0.05})`; ctx.fillRect(Math.random()*w,Math.random()*h,1,1); }
});
const texFabric = (tone = "#efe9df") => decorTex("fabric:"+tone, (ctx,w,h) => {
  ctx.fillStyle = tone; ctx.fillRect(0,0,w,h);
  for(let y=0;y<h;y+=2){ for(let x=0;x<w;x+=2){ const a=0.03+Math.random()*0.05; ctx.fillStyle = (x+y)%4===0?`rgba(80,70,60,${a})`:`rgba(255,255,255,${a})`; ctx.fillRect(x,y,2,2);} }
});
const texCeramic = (tone = "#ddd4c8") => decorTex("ceramic:"+tone, (ctx,w,h) => {
  ctx.fillStyle=tone; ctx.fillRect(0,0,w,h);
  for(let i=0;i<700;i++){ ctx.fillStyle=`rgba(120,110,100,${Math.random()*0.04})`; ctx.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*2,1+Math.random()*2); }
  const g=ctx.createLinearGradient(0,0,w,0); g.addColorStop(0,"rgba(255,255,255,0.08)"); g.addColorStop(0.5,"rgba(255,255,255,0)"); g.addColorStop(1,"rgba(0,0,0,0.05)"); ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
});
const texStone = (tone = "#d8d3cb") => decorTex("stone:"+tone, (ctx,w,h) => {
  ctx.fillStyle=tone; ctx.fillRect(0,0,w,h);
  for(let i=0;i<50;i++){ ctx.strokeStyle=`rgba(120,115,110,${0.05+Math.random()*0.08})`; ctx.beginPath(); ctx.moveTo(Math.random()*w,Math.random()*h); ctx.bezierCurveTo(Math.random()*w,Math.random()*h,Math.random()*w,Math.random()*h,Math.random()*w,Math.random()*h); ctx.stroke(); }
  for(let i=0;i<1200;i++){ ctx.fillStyle=`rgba(90,85,80,${Math.random()*0.05})`; ctx.fillRect(Math.random()*w,Math.random()*h,1,1); }
});
const texLeaf = (tone = "#6f8a56") => decorTex("leaf:"+tone, (ctx,w,h) => {
  ctx.fillStyle=tone; ctx.fillRect(0,0,w,h);
  for(let i=0;i<18;i++){ ctx.strokeStyle=`rgba(30,50,25,${0.08+Math.random()*0.08})`; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(w/2,0); ctx.quadraticCurveTo(w/2 + (Math.random()-0.5)*20, h/2, w/2+(Math.random()-0.5)*8,h); ctx.stroke(); }
  for(let i=0;i<500;i++){ ctx.fillStyle=`rgba(180,210,140,${Math.random()*0.06})`; ctx.fillRect(Math.random()*w,Math.random()*h,1,1); }
});

function ProceduralDecorMesh({ kind, entry }: { kind: string; entry: DecorEntry | undefined }) {
  const h = entry?.height ?? 0.3;
  const wood = useMemo(() => texWood("#c9a06d"), []);
  const woodDark = useMemo(() => texWood("#8a5f42"), []);
  const fabric = useMemo(() => texFabric("#f0ebe2"), []);
  const ceramic = useMemo(() => texCeramic("#e3ddd2"), []);
  const stone = useMemo(() => texStone("#ddd8cf"), []);
  const leaf = useMemo(() => texLeaf("#6f8a56"), []);
  const mat = (color: string, rough = 0.6, metal = 0, extra: any = {}) => <meshPhysicalMaterial color={color} roughness={rough} metalness={metal} envMapIntensity={1.25} {...extra} />;
  const std = (color: string, rough = 0.6, metal = 0, extra: any = {}) => <meshStandardMaterial color={color} roughness={rough} metalness={metal} envMapIntensity={1.1} {...extra} />;
  const shadow = { castShadow: true, receiveShadow: true } as const;
  const alias: Record<string,string> = { plant:'p_plant_medium', potted_plant_02:'p_plant_tall', potted_plant_04:'p_plant_small', anthurium_botany_01:'p_plant_medium', calathea_orbifolia_01:'p_plant_tall', planter_box_01:'p_herbs', vase:'p_vase_ceramic', ceramic_vase_02:'p_vase_ceramic', ceramic_vase_03:'p_vase_tall', brass_vase_01:'p_vase_tall', antique_ceramic_vase_01:'p_vase_glass', jug_01:'p_vase_ceramic', bowl:'p_bowl_decor', wooden_bowl_02:'p_bowl_decor', tea_set_01:'p_coffee_set', wine_bottles_01:'p_wine_bottle', brass_goblets:'p_glasses', wooden_cutting_board:'p_bread_board', pot_enamel_01:'p_canisters', wooden_spoon:'p_utensil_holder', wicker_basket_01:'p_bowl_decor', food_apple_01:'p_fruit_bowl', lemon:'p_fruit_bowl', bananas:'p_fruit_bowl', croissant:'p_bread_board', carrot_cake:'p_bread_board', modern_ceiling_lamp_01:'p_pendant_globe', hanging_industrial_lamp:'p_pendant_black', wooden_candlestick:'p_candle', bar_chair_round_01:'p_stool', wooden_stool_01:'p_stool', dining_chair_02:'p_chair', round_wooden_table_01:'p_table_round', dining_table:'p_table_round', hanging_picture_frame_01:'p_frame', standing_picture_frame_01:'p_frame', book_encyclopedia_set_01:'p_books', glass:'p_vase_glass', pendant:'p_pendant_black' };
  const k = alias[kind] ?? kind;
  if (k === "p_plant_small" || k === "p_plant_medium" || k === "p_plant_tall" || k === "p_plant_floor" || k === "p_olive" || k === "p_herbs") {
    const potH = k==="p_herbs"?0.09:Math.min(0.3,h*0.3); const potR = k==="p_herbs"?0.07:Math.min(0.19,h*0.19);
    const plantH = h-potH; const r = plantH*0.34; const potC = k==="p_herbs"?"#b9a999":"#cbbba6"; const leafC = k==="p_olive"?"#7f8f63":"#5f7a4a";
    const leafs = k==="p_herbs" ? [[-0.05,potH+0.09,0,0.06],[0,potH+0.11,0.02,0.07],[0.05,potH+0.085,-0.01,0.055]] :
      Array.from({length: 18}).map((_,i)=>{ const a=(i/18)*Math.PI*2; const rr=r*(0.45+((i*7)%10)/20); const yy=potH+plantH*(0.35+((i*5)%10)/18); return [Math.cos(a)*rr*0.55, yy, Math.sin(a)*rr*0.55, rr*(0.28+((i%3)*0.06))] as any; });
    return <group>
      <mesh position={[0,potH/2,0]} {...shadow}><cylinderGeometry args={[potR*0.96,potR*0.78,potH,28]} />{mat(potC,0.72,0.02,{map:ceramic,clearcoat:0.08})}</mesh>
      <mesh position={[0,potH*0.82,0]} {...shadow}><torusGeometry args={[potR*0.95,0.012,12,32]} />{mat("#c2b2a0",0.65,0.02,{map:ceramic})}</mesh>
      <mesh position={[0,potH-0.015,0]} {...shadow}><cylinderGeometry args={[potR*0.84,potR*0.84,0.035,24]} />{mat("#4f3f31",0.95,0)}</mesh>
      {k!=="p_herbs" && <><mesh position={[0,potH+plantH*0.22,0]} {...shadow}><cylinderGeometry args={[0.018,0.024,plantH*0.5,10]} />{mat("#6a5642",0.9,0,{map:woodDark})}</mesh>
        <mesh position={[0.03,potH+plantH*0.42,0.02]} rotation-z={0.35} {...shadow}><cylinderGeometry args={[0.008,0.012,plantH*0.28,8]} />{mat("#6a5642",0.9,0,{map:woodDark})}</mesh></>}
      {leafs.map((p:any,i:number)=><mesh key={i} position={[p[0],p[1],p[2]]} rotation={[i*0.4, i*0.7, i*0.2]} {...shadow}><sphereGeometry args={[p[3],10,10]} />{std(leafC,0.95,0,{map:leaf})}</mesh>)}
      {k!=="p_herbs" && leafs.slice(0,8).map((p:any,i:number)=><mesh key={"l"+i} position={[p[0]*0.7,p[1]+0.02,p[2]*0.7]} rotation={[i*0.9, i*0.5, 0.3]}><planeGeometry args={[p[3]*1.4,p[3]*0.7]} /><meshStandardMaterial color="#73905a" map={leaf} roughness={0.95} side={DoubleSide} /></mesh>)}
    </group>;
  }
  if (k==="p_vase_ceramic" || k==="p_vase_tall" || k==="p_vase_glass") {
    const r=k==="p_vase_tall"?0.07:0.095; const body=k==="p_vase_glass"?"#d7e7ef":(k==="p_vase_tall"?"#d8cdc1":"#e2d8cc"); const accent=k==="p_vase_tall"?"#b8947a":"#caa98f";
    const profile = k==="p_vase_tall"
      ? [[r*0.72,0],[r*0.96,0.04],[r*0.82,h*0.18],[r*0.56,h*0.55],[r*0.42,h*0.84],[r*0.52,h*0.97],[r*0.46,h]]
      : [[r*0.78,0],[r*1.02,0.04],[r*0.95,h*0.2],[r*0.74,h*0.55],[r*0.58,h*0.82],[r*0.68,h*0.96],[r*0.62,h]];
    const pts = profile.map(([x,y]) => new Vector2(x,y));
    return <group>
      <mesh {...shadow}><latheGeometry args={[pts, 48]} />{k==="p_vase_glass"?mat(body,0.04,0,{transparent:true,opacity:0.38,transmission:0.96,thickness:0.02,ior:1.5,clearcoat:0.5,clearcoatRoughness:0.06,side:DoubleSide}):mat(body,0.32,0.02,{map:ceramic,clearcoat:0.38,clearcoatRoughness:0.16})}</mesh>
      <mesh position={[0,h*0.002,0]} rotation-x={-Math.PI/2} receiveShadow><circleGeometry args={[r*0.74,32]} />{mat("#8a7f74",0.82,0)}</mesh>
      {k!=="p_vase_glass" && <mesh position={[0,h*0.62,0]} {...shadow}><cylinderGeometry args={[r*0.76,r*0.92,h*0.16,40,1,true]} />{mat(accent,0.4,0.02,{map:ceramic,transparent:true,opacity:0.62})}</mesh>}
      {k!=="p_vase_glass" && <mesh position={[0,h*0.82,0]} {...shadow}><torusGeometry args={[r*0.58,0.008,12,40]} />{mat(accent,0.35,0.03,{map:ceramic})}</mesh>}
    </group>;
  }
  if (k==="p_bowl_decor") return <group><mesh position={[0,0.065,0]} {...shadow}><sphereGeometry args={[0.15,32,20,0,Math.PI*2,0,Math.PI/2]} />{mat("#d8d1c8",0.42,0.02,{map:ceramic,clearcoat:0.2,clearcoatRoughness:0.35})}</mesh><mesh position={[0,0.012,0]} {...shadow}><cylinderGeometry args={[0.085,0.095,0.024,24]} />{mat("#d2c9be",0.5,0,{map:ceramic})}</mesh><mesh position={[0,0.065,0]} scale={[0.96,0.96,0.96]}><sphereGeometry args={[0.145,32,20,0,Math.PI*2,0,Math.PI/2]} />{mat("#dcd5cb",0.75,0,{side:1})}</mesh></group>;
  if (k==="p_candle") return <group><mesh position={[0,0.018,0]} {...shadow}><cylinderGeometry args={[0.055,0.06,0.036,28]} />{mat("#d7d2ca",0.22,0.05,{clearcoat:0.5,clearcoatRoughness:0.2})}</mesh><mesh position={[0,0.095,0]} {...shadow}><cylinderGeometry args={[0.034,0.036,0.13,28]} />{mat("#f3eee6",0.62,0)}</mesh><mesh position={[0,0.162,0]} {...shadow}><cylinderGeometry args={[0.0015,0.0015,0.03,8]} />{mat("#2f2a26",0.8,0)}</mesh><mesh position={[0,0.182,0]}><sphereGeometry args={[0.012,10,10]} />{mat("#ffcf7a",0.35,0,{emissive:"#ff9a3c",emissiveIntensity:2.2})}</mesh><pointLight position={[0,0.2,0]} intensity={0.5} distance={1.5} decay={2} color="#ffcc88" /></group>;
  if (k==="p_diffuser") return <group><mesh position={[0,0.085,0]} {...shadow}><cylinderGeometry args={[0.038,0.045,0.17,28]} />{mat("#e7e2d8",0.12,0,{transparent:true,opacity:0.55,transmission:0.75,thickness:0.02,ior:1.45,clearcoat:0.2})}</mesh><mesh position={[0,0.16,0]} {...shadow}><cylinderGeometry args={[0.028,0.028,0.018,24]} />{mat("#c8bda8",0.35,0.35,{map:wood})}</mesh>{[0,1,2,3,4,5].map(i=><mesh key={i} position={[Math.sin(i)*0.01,0.25,Math.cos(i)*0.01]} rotation-z={(i-2.5)*0.09} rotation-x={(i%2)*0.08}><cylinderGeometry args={[0.0022,0.0022,0.2,6]} />{mat("#d8cdb8",0.85,0)}</mesh>)}</group>;
  if (k==="p_fruit_bowl") return <group><mesh position={[0,0.055,0]} {...shadow}><sphereGeometry args={[0.165,32,20,0,Math.PI*2,0,Math.PI/2]} />{mat("#d7cab8",0.5,0.02,{map:stone,clearcoat:0.08})}</mesh>{[[-0.04,0.11,0.03,"#d9a23a",0.046],[0.05,0.105,0.02,"#d98b2b",0.043],[0,0.13,-0.04,"#c8d06a",0.041],[-0.06,0.125,-0.02,"#e2b44b",0.041],[0.06,0.125,-0.03,"#d6a03a",0.039],[0.01,0.145,0.01,"#cf7f4a",0.036]].map((a:any,i:number)=><mesh key={i} position={[a[0],a[1],a[2]]} {...shadow}><sphereGeometry args={[a[4],18,18]} />{mat(a[3],0.55,0.02,{clearcoat:0.25,clearcoatRoughness:0.4})}</mesh>)}</group>;
  if (k==="p_bread_board") return <group><mesh position={[0,0.02,0]} {...shadow}><boxGeometry args={[0.34,0.035,0.22]} />{mat("#c8a77a",0.68,0,{map:wood})}</mesh><mesh position={[0.19,0.02,0]} {...shadow}><cylinderGeometry args={[0.04,0.04,0.035,24]} />{mat("#c8a77a",0.68,0,{map:wood})}</mesh><mesh position={[0.23,0.02,0]} {...shadow}><torusGeometry args={[0.018,0.004,10,20]} rotation-x={Math.PI/2} />{mat("#b89262",0.7,0)}</mesh></group>;
  if (k==="p_coffee_set") return <group>{[-0.05,0.05].map((x,i)=><group key={i} position={[x,0,0]}><mesh position={[0,0.036,0]} {...shadow}><cylinderGeometry args={[0.033,0.028,0.072,20]} />{mat("#ece7df",0.28,0.02,{map:ceramic,clearcoat:0.35})}</mesh><mesh position={[0,0.036,0]} scale={[0.92,0.95,0.92]}><cylinderGeometry args={[0.03,0.025,0.068,20,1,true]} />{mat("#e7e1d8",0.7,0,{side:1})}</mesh><mesh position={[0.04,0.04,0]} rotation-z={Math.PI/2} {...shadow}><torusGeometry args={[0.018,0.004,10,18,Math.PI]} />{mat("#ece7df",0.35,0,{map:ceramic})}</mesh></group>)}<mesh position={[0,0.006,0]} {...shadow}><cylinderGeometry args={[0.12,0.12,0.012,28]} />{mat("#ddd6ca",0.35,0.02,{map:ceramic,clearcoat:0.25})}</mesh></group>;
  if (k==="p_wine_bottle") return <group><mesh position={[0,0.14,0]} {...shadow}><cylinderGeometry args={[0.037,0.037,0.28,24]} />{mat("#2f4a3a",0.18,0.05,{transparent:true,opacity:0.92,clearcoat:0.3})}</mesh><mesh position={[0,0.31,0]} {...shadow}><cylinderGeometry args={[0.013,0.022,0.09,18]} />{mat("#2f4a3a",0.18,0.05,{transparent:true,opacity:0.92,clearcoat:0.3})}</mesh><mesh position={[0,0.355,0]} {...shadow}><cylinderGeometry args={[0.014,0.014,0.022,14]} />{mat("#6b4a3a",0.72,0)}</mesh><mesh position={[0,0.16,0.038]} {...shadow}><boxGeometry args={[0.05,0.07,0.002]} />{mat("#efe7d8",0.8,0)}</mesh></group>;
  if (k==="p_glasses") return <group>{[-0.05,0,0.05].map((x,i)=><group key={i} position={[x,0.075, i===1?0.03:0]}><mesh {...shadow}><cylinderGeometry args={[0.031,0.026,0.15,24,1,true]} />{mat("#dfe8ea",0.04,0,{transparent:true,opacity:0.28,transmission:0.95,thickness:0.004,ior:1.45})}</mesh><mesh position={[0,-0.072,0]} {...shadow}><cylinderGeometry args={[0.024,0.024,0.004,20]} />{mat("#dfe8ea",0.05,0,{transparent:true,opacity:0.25})}</mesh></group>)}</group>;
  if (k==="p_cookbook") return <group><mesh position={[0,0.016,0]} rotation-y={0.2} {...shadow}><boxGeometry args={[0.21,0.032,0.27]} />{mat("#ece7dd",0.82,0,{map:fabric})}</mesh><mesh position={[0,0.033,0]} rotation-y={0.2} {...shadow}><boxGeometry args={[0.19,0.0025,0.25]} />{mat("#8a9b7a",0.7,0)}</mesh><mesh position={[-0.102,0.016,0]} rotation-y={0.2} {...shadow}><boxGeometry args={[0.006,0.03,0.268]} />{mat("#d8d0c2",0.75,0)}</mesh></group>;
  if (k==="p_kettle") return <group><mesh position={[0,0.11,0]} {...shadow}><sphereGeometry args={[0.11,28,20]} scale={[1,0.85,1]} />{mat("#d7d9dc",0.22,0.85,{clearcoat:0.35,clearcoatRoughness:0.2})}</mesh><mesh position={[0,0.19,0]} {...shadow}><cylinderGeometry args={[0.055,0.075,0.05,24]} />{mat("#d7d9dc",0.22,0.85)}</mesh><mesh position={[0.1,0.12,0]} rotation-z={Math.PI/2} {...shadow}><torusGeometry args={[0.055,0.013,12,24,Math.PI]} />{mat("#2f3438",0.45,0.2)}</mesh><mesh position={[-0.03,0.22,0]} rotation-z={0.4} {...shadow}><cylinderGeometry args={[0.012,0.02,0.09,12]} />{mat("#d7d9dc",0.25,0.8)}</mesh><mesh position={[0,0.22,0]} {...shadow}><sphereGeometry args={[0.018,12,12]} />{mat("#2f3438",0.4,0.3)}</mesh></group>;
  if (k==="p_toaster") return <group><mesh position={[0,0.1,0]} {...shadow}><boxGeometry args={[0.29,0.18,0.17]} />{mat("#d8dbe0",0.24,0.65,{clearcoat:0.35})}</mesh><mesh position={[0,0.195,0]} {...shadow}><boxGeometry args={[0.2,0.012,0.035]} />{mat("#3a3f45",0.45,0.25)}</mesh><mesh position={[0.12,0.06,0.086]} {...shadow}><cylinderGeometry args={[0.015,0.015,0.01,16]} rotation-x={Math.PI/2} />{mat("#8f969d",0.3,0.7)}</mesh></group>;
  if (k==="p_coffee_machine") return <group><mesh position={[0,0.18,0]} {...shadow}><boxGeometry args={[0.22,0.36,0.3]} />{mat("#2f3338",0.28,0.35,{clearcoat:0.15})}</mesh><mesh position={[0,0.13,0.155]} {...shadow}><boxGeometry args={[0.14,0.08,0.02]} />{mat("#bfc5cc",0.18,0.85,{clearcoat:0.4})}</mesh><mesh position={[0,0.045,0.1]} {...shadow}><cylinderGeometry args={[0.032,0.028,0.055,20]} />{mat("#ece7df",0.35,0,{map:ceramic})}</mesh><mesh position={[0,0.27,0.08]} {...shadow}><boxGeometry args={[0.14,0.08,0.1]} />{mat("#3a3f45",0.35,0.2)}</mesh></group>;
  if (k==="p_canisters") return <group>{[-0.085,0,0.085].map((x,i)=><group key={i} position={[x,0,0]}><mesh position={[0,0.095,0]} {...shadow}><cylinderGeometry args={[0.052,0.052,0.19,28]} />{mat(["#e8e2d8","#dcd6cc","#efe9df"][i]!,0.4,0.02,{map:ceramic,clearcoat:0.18})}</mesh><mesh position={[0,0.195,0]} {...shadow}><cylinderGeometry args={[0.055,0.055,0.018,28]} />{mat("#c9b28a",0.5,0.1,{map:wood})}</mesh></group>)}</group>;
  if (k==="p_soap") return <group><mesh position={[0,0.1,0]} {...shadow}><cylinderGeometry args={[0.042,0.047,0.16,24]} />{mat("#eef2f3",0.08,0,{transparent:true,opacity:0.5,transmission:0.82,thickness:0.015,ior:1.45})}</mesh><mesh position={[0,0.19,0]} {...shadow}><cylinderGeometry args={[0.016,0.016,0.04,14]} />{mat("#c0c7cc",0.2,0.8)}</mesh><mesh position={[0.028,0.215,0]} rotation-z={Math.PI/2} {...shadow}><cylinderGeometry args={[0.008,0.008,0.055,10]} />{mat("#c0c7cc",0.2,0.8)}</mesh><mesh position={[0,0.09,0]} {...shadow}><cylinderGeometry args={[0.038,0.042,0.11,20]} />{mat("#e8efe8",0.3,0,{transparent:true,opacity:0.35})}</mesh></group>;
  if (k==="p_towel_stack") return <group>{[0,0.045,0.09].map((y,i)=><mesh key={i} position={[i*0.008,y+0.022,0]} {...shadow}><boxGeometry args={[0.28-i*0.01,0.045,0.18-i*0.01]} />{mat(["#f2eee8","#e8e2d8","#f7f3ec"][i]!,0.95,0,{map:fabric})}</mesh>)}</group>;
  if (k==="p_utensil_holder") return <group><mesh position={[0,0.09,0]} {...shadow}><cylinderGeometry args={[0.058,0.052,0.18,28]} />{mat("#d8d1c7",0.45,0.02,{map:ceramic,clearcoat:0.12})}</mesh>{[-0.015,0,0.015,0.03].map((x,i)=><mesh key={i} position={[x,0.22,(i-1.5)*0.01]} rotation-z={(i-1.5)*0.1}><cylinderGeometry args={[0.004,0.004,0.22,8]} />{mat("#8b8f94",0.28,0.8,{metalness:0.85,roughness:0.28})}</mesh>)}</group>;
  if (k==="p_pendant_black" || k==="p_pendant_globe" || k==="p_ceiling_spot") {
    const shade = k==="p_pendant_globe" ? "#f2eadf" : "#2f3438";
    return <group>
      <mesh position={[0,-0.45,0]}><cylinderGeometry args={[0.004,0.004,0.9,10]} />{mat("#3a3f45",0.35,0.5)}</mesh>
      {k==="p_ceiling_spot" ? <mesh position={[0,-0.92,0]} {...shadow}><cylinderGeometry args={[0.07,0.09,0.08,28]} />{mat("#f0ece6",0.35,0.15,{clearcoat:0.2})}</mesh> : k==="p_pendant_globe" ? <mesh position={[0,-0.95,0]} {...shadow}><sphereGeometry args={[0.145,28,22]} />{mat(shade,0.18,0,{transparent:true,opacity:0.78,transmission:0.25,thickness:0.02})}</mesh> : <mesh position={[0,-0.98,0]} {...shadow}><cylinderGeometry args={[0.16,0.22,0.22,32,1,true]} />{mat(shade,0.42,0.15,{side:2,clearcoat:0.1})}</mesh>}
      <mesh position={[0,-0.95,0]}><sphereGeometry args={[0.036,14,14]} />{mat("#fff2d6",0.25,0,{emissive:"#ffd89a",emissiveIntensity:3.2})}</mesh>
      <pointLight position={[0,-1.05,0]} intensity={2.8} distance={5} decay={2} color="#ffe2b8" />
    </group>;
  }
  if (k==="p_table_lamp") return <group><mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.095,0.105,0.04,28]} />{mat("#d8d2c8",0.4,0.05,{map:ceramic,clearcoat:0.15})}</mesh><mesh position={[0,0.19,0]} {...shadow}><cylinderGeometry args={[0.016,0.016,0.3,12]} />{mat("#b8aea2",0.35,0.3)}</mesh><mesh position={[0,0.35,0]} {...shadow}><cylinderGeometry args={[0.095,0.145,0.21,28,1,true]} />{mat("#efe8dc",0.9,0,{side:2,map:fabric})}</mesh><pointLight position={[0,0.33,0]} intensity={1.4} distance={3} decay={2} color="#ffe8c8" /></group>;
  if (k==="p_floor_lamp") return <group><mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.18,0.2,0.04,28]} />{mat("#2f3438",0.35,0.4)}</mesh><mesh position={[0,0.8,0]} {...shadow}><cylinderGeometry args={[0.016,0.016,1.56,12]} />{mat("#3a3f45",0.3,0.5)}</mesh><mesh position={[0,1.45,0]} {...shadow}><cylinderGeometry args={[0.16,0.22,0.28,28,1,true]} />{mat("#efe8dc",0.9,0,{side:2,map:fabric})}</mesh><pointLight position={[0,1.4,0]} intensity={2.0} distance={4.5} decay={2} color="#ffe8c8" /></group>;
  if (k==="p_stool") return <group>{[[-0.12,0,-0.12],[0.12,0,-0.12],[-0.12,0,0.12],[0.12,0,0.12]].map((p,i)=><mesh key={i} position={[p[0],0.36,p[2]] as any} {...shadow}><cylinderGeometry args={[0.016,0.018,0.72,12]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}<mesh position={[0,0.74,0]} {...shadow}><cylinderGeometry args={[0.19,0.19,0.055,28]} />{mat("#b98f67",0.58,0.02,{map:wood})}</mesh></group>;
  if (k==="p_chair") return <group><mesh position={[0,0.45,0]} {...shadow}><boxGeometry args={[0.44,0.055,0.44]} />{mat("#c8b39a",0.72,0,{map:fabric})}</mesh><mesh position={[0,0.78,-0.19]} {...shadow}><boxGeometry args={[0.42,0.6,0.055]} />{mat("#c8b39a",0.72,0,{map:fabric})}</mesh>{[[-0.18,0,-0.18],[0.18,0,-0.18],[-0.18,0,0.18],[0.18,0,0.18]].map((p,i)=><mesh key={i} position={[p[0],0.225,p[2]] as any} {...shadow}><cylinderGeometry args={[0.022,0.02,0.45,12]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}</group>;
  if (k==="p_table_round") return <group><mesh position={[0,0.73,0]} {...shadow}><cylinderGeometry args={[0.55,0.55,0.045,40]} />{mat("#caa77c",0.58,0.02,{map:wood,clearcoat:0.12,clearcoatRoughness:0.35})}</mesh><mesh position={[0,0.36,0]} {...shadow}><cylinderGeometry args={[0.065,0.085,0.72,20]} />{mat("#8a6248",0.55,0.05,{map:woodDark})}</mesh><mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.28,0.32,0.04,28]} />{mat("#8a6248",0.55,0.05,{map:woodDark})}</mesh></group>;
  if (k==="p_bench") return <group><mesh position={[0,0.43,0]} {...shadow}><boxGeometry args={[1.1,0.055,0.38]} />{mat("#c9ad86",0.62,0.02,{map:wood})}</mesh>{[[-0.48,0,-0.14],[0.48,0,-0.14],[-0.48,0,0.14],[0.48,0,0.14]].map((p,i)=><mesh key={i} position={[p[0],0.2,p[2]] as any} {...shadow}><boxGeometry args={[0.055,0.4,0.055]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}</group>;
  if (k==="p_frame" || k==="p_frame_large") { const w=k==="p_frame_large"?0.7:0.45; const hh=h; return <group position={[0,hh/2,0]}><mesh {...shadow}><boxGeometry args={[w,hh,0.045]} />{mat("#2f2f2f",0.45,0.1,{clearcoat:0.1})}</mesh><mesh position={[0,0,0.018]} {...shadow}><boxGeometry args={[w-0.06,hh-0.06,0.01]} />{mat("#f3efe8",0.85,0)}</mesh><mesh position={[0,0,0.024]}><boxGeometry args={[w-0.12,hh-0.12,0.003]} />{mat("#b8c4bf",0.7,0,{map:stone})}</mesh></group>; }
  if (k==="p_mirror_round") return <group position={[0,h/2,0]}><mesh rotation-y={Math.PI/2} {...shadow}><cylinderGeometry args={[h*0.42,h*0.42,0.045,40]} />{mat("#d2c8b8",0.28,0.25,{metalness:0.35,roughness:0.28})}</mesh><mesh position={[0.024,0,0]} rotation-y={Math.PI/2}><cylinderGeometry args={[h*0.36,h*0.36,0.006,40]} />{mat("#d7e0e6",0.05,0.9,{metalness:1,roughness:0.05,envMapIntensity:1.2})}</mesh></group>;
  if (k==="p_shelf_decor") return <group position={[0,0.05,0]}><mesh {...shadow}><boxGeometry args={[0.8,0.045,0.2]} />{mat("#caa77c",0.58,0.02,{map:wood})}</mesh><mesh position={[-0.22,0.1,0]} {...shadow}><boxGeometry args={[0.06,0.15,0.12]} />{mat("#d8d2c8",0.75,0)}</mesh><mesh position={[0.12,0.12,0]} {...shadow}><cylinderGeometry args={[0.05,0.06,0.15,20]} />{mat("#dfe6e8",0.35,0.02,{map:ceramic,clearcoat:0.15})}</mesh><mesh position={[0.28,0.09,0.02]} {...shadow}><boxGeometry args={[0.12,0.1,0.08]} />{mat("#8a6a55",0.8,0)}</mesh></group>;
  if (k==="p_clock") return <group position={[0,h/2,0]}><mesh rotation-y={Math.PI/2} {...shadow}><cylinderGeometry args={[h*0.5,h*0.5,0.045,40]} />{mat("#f2eee8",0.55,0.05,{map:ceramic})}</mesh><mesh position={[0.024,0,0]} rotation-y={Math.PI/2}><cylinderGeometry args={[h*0.44,h*0.44,0.005,40]} />{mat("#fbf8f2",0.85,0)}</mesh><mesh position={[0.028,0.06,0]}><boxGeometry args={[0.01,0.14,0.012]} />{mat("#2f3438",0.35,0.3)}</mesh><mesh position={[0.028,-0.04,0]} rotation-z={Math.PI/2}><boxGeometry args={[0.01,0.1,0.012]} />{mat("#2f3438",0.35,0.3)}</mesh></group>;
  if (k==="p_succulent") return <group>
    <mesh position={[0,0.05,0]} {...shadow}><cylinderGeometry args={[0.065,0.055,0.1,24]} />{mat("#d7d0c6",0.72,0.02,{map:ceramic,clearcoat:0.1})}</mesh>
    <mesh position={[0,0.095,0]} rotation-x={-Math.PI/2} receiveShadow><circleGeometry args={[0.058,24]} />{std("#5a4638",0.96)}</mesh>
    {Array.from({length:10}).map((_,i)=>{const a=i/10*Math.PI*2; const r=0.028+(i%2)*0.008; return <mesh key={i} position={[Math.cos(a)*0.02,0.12+ (i%3)*0.01,Math.sin(a)*0.02]} rotation={[0.5*Math.sin(a),a,0.5*Math.cos(a)]} {...shadow}><sphereGeometry args={[r,10,10,0,Math.PI]} />{std(i%2?"#7fa07a":"#6a8d66",0.7,0)}</mesh>;})}
  </group>;
  if (k==="p_monstera") return <group>
    <mesh position={[0,0.14,0]} {...shadow}><cylinderGeometry args={[0.16,0.13,0.28,28]} />{mat("#d2c8bc",0.75,0.02,{map:ceramic,clearcoat:0.08})}</mesh>
    <mesh position={[0,0.27,0]} rotation-x={-Math.PI/2} receiveShadow><circleGeometry args={[0.145,28]} />{std("#4a3b2f",0.96)}</mesh>
    {[0,1,2,3,4,5].map(i=>{const a=i*1.05; const h2=0.42+i*0.07; return <group key={i} rotation-y={a}><mesh position={[0.02,0.42+h2*0.25,0]} rotation-z={0.55}><cylinderGeometry args={[0.006,0.008,h2*0.55,8]} />{mat("#6a7a52",0.8,0)}</mesh><mesh position={[0.12,0.45+h2*0.35,0]} rotation={[0.2,0.2,0.95]} {...shadow}><sphereGeometry args={[0.13,12,10]} />{std(i%2?"#58764a":"#6a8a57",0.9,0,{map:leaf})}</mesh></group>;})}
  </group>;
  if (k==="p_bamboo") return <group>
    <mesh position={[0,0.13,0]} {...shadow}><cylinderGeometry args={[0.13,0.11,0.26,28]} />{mat("#d7d1c8",0.7,0.02,{map:ceramic,clearcoat:0.1})}</mesh>
    <mesh position={[0,0.25,0]} rotation-x={-Math.PI/2} receiveShadow><circleGeometry args={[0.115,28]} />{std("#6a5a44",0.95)}</mesh>
    {[-0.03,0,0.03].map((x,i)=><mesh key={i} position={[x,0.62+i*0.05,(i-1)*0.015]} {...shadow}><cylinderGeometry args={[0.012,0.014,0.78+i*0.08,12]} />{mat("#8ea06a",0.55,0.02)}</mesh>)}
    {Array.from({length:14}).map((_,i)=>{const si=i%3; const xs=[-0.03,0,0.03]; const x=xs[si] ?? 0; return <mesh key={i} position={[x+(i%2?0.05:-0.05),0.45+i*0.05,(si-1)*0.02]} rotation={[0.5, i*0.5, (i%2?0.7:-0.7)]} {...shadow}><planeGeometry args={[0.08,0.22]} />{std(i%2?"#7ea06a":"#6a8b58",0.88,0,{map:leaf,side:DoubleSide})}</mesh>;})}
  </group>;
  if (k==="p_flowers") return <group>
    <mesh position={[0,0.14,0]} {...shadow}><cylinderGeometry args={[0.055,0.075,0.28,28,1,true]} />{mat("#dbe7ea",0.05,0,{transparent:true,opacity:0.38,transmission:0.92,thickness:0.01,ior:1.5,side:DoubleSide})}</mesh>
    <mesh position={[0,0.005,0]} {...shadow}><cylinderGeometry args={[0.07,0.078,0.01,24]} />{mat("#dbe7ea",0.06,0,{transparent:true,opacity:0.35})}</mesh>
    {Array.from({length:7}).map((_,i)=>{const a=i/7*Math.PI*2; return <group key={i}><mesh position={[Math.cos(a)*0.015,0.28,Math.sin(a)*0.015]} rotation={[Math.sin(a)*0.15,0,Math.cos(a)*0.15]}><cylinderGeometry args={[0.003,0.003,0.34,8]} />{mat("#6f8d5a",0.8,0)}</mesh><mesh position={[Math.cos(a)*0.03,0.43,Math.sin(a)*0.03]} {...shadow}><sphereGeometry args={[0.028,12,12]} />{std(["#f2d7dd","#efe2c8","#f4e8ef","#e8d6df","#f3ead2","#ead6de","#f0dfc9"][i]!,0.72,0)}</mesh></group>;})}
  </group>;
  if (k==="p_hanging_plant") return <group>
    <mesh position={[0,-0.15,0]}><cylinderGeometry args={[0.003,0.003,0.3,8]} />{mat("#8a7f74",0.5,0.2)}</mesh>
    <mesh position={[0,-0.36,0]} {...shadow}><sphereGeometry args={[0.16,24,18,0,Math.PI*2,0,Math.PI/2]} />{mat("#d2c6b8",0.72,0.02,{map:ceramic,clearcoat:0.1})}</mesh>
    <mesh position={[0,-0.38,0]} rotation-x={-Math.PI/2} receiveShadow><circleGeometry args={[0.13,24]} />{std("#4a3b2f",0.96)}</mesh>
    {Array.from({length:12}).map((_,i)=>{const a=i/12*Math.PI*2; const len=0.18+(i%4)*0.05; return <mesh key={i} position={[Math.cos(a)*0.12,-0.44-len*0.35,Math.sin(a)*0.12]} rotation={[0.6, a, 0]} {...shadow}><sphereGeometry args={[0.05,10,10]} />{std(i%2?"#6f8d57":"#58784a",0.92,0,{map:leaf})}</mesh>;})}
  </group>;
  if (k==="p_vase_bud") return <group>
    <mesh {...shadow}><sphereGeometry args={[0.065,28,20]} />{mat("#e6ddd2",0.35,0.02,{map:ceramic,clearcoat:0.3,clearcoatRoughness:0.2})}</mesh>
    <mesh position={[0,0.075,0]} {...shadow}><cylinderGeometry args={[0.018,0.03,0.06,20]} />{mat("#e6ddd2",0.35,0.02,{map:ceramic,clearcoat:0.3})}</mesh>
    <mesh position={[0,0.11,0]} {...shadow}><torusGeometry args={[0.02,0.005,10,24]} />{mat("#e6ddd2",0.35,0.02,{map:ceramic})}</mesh>
    <mesh position={[0,0.18,0]}><cylinderGeometry args={[0.0025,0.0025,0.2,8]} />{mat("#7a8f63",0.8,0)}</mesh>
    <mesh position={[0.01,0.29,0]} {...shadow}><sphereGeometry args={[0.022,12,12]} />{std("#f0dfd8",0.7,0)}</mesh>
  </group>;
  if (k==="p_sculpture") return <group>
    <mesh position={[0,0.02,0]} {...shadow}><boxGeometry args={[0.12,0.04,0.12]} />{mat("#2f2f2f",0.3,0.15,{metalness:0.2,roughness:0.3})}</mesh>
    <mesh position={[0,0.16,0]} {...shadow}><torusKnotGeometry args={[0.07,0.024,100,16]} />{mat("#d6c9b8",0.28,0.05,{map:stone,clearcoat:0.25,clearcoatRoughness:0.25})}</mesh>
  </group>;
  if (k==="p_tray_decor") return <group>
    <mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.17,0.16,0.03,36]} />{mat("#c8a77a",0.58,0.03,{map:wood,clearcoat:0.12})}</mesh>
    <mesh position={[0,0.036,0]} rotation-x={-Math.PI/2}><ringGeometry args={[0.145,0.168,36]} />{mat("#b99267",0.55,0.03,{map:wood})}</mesh>
    <mesh position={[-0.04,0.055,0]} {...shadow}><sphereGeometry args={[0.032,18,18]} />{mat("#e2d8ca",0.35,0.02,{map:ceramic,clearcoat:0.2})}</mesh>
    <mesh position={[0.05,0.05,0.02]} {...shadow}><cylinderGeometry args={[0.024,0.028,0.06,20]} />{mat("#d7c7b0",0.45,0.02,{map:ceramic})}</mesh>
  </group>;
  if (k==="p_candle_holder") return <group>
    <mesh position={[0,0.015,0]} {...shadow}><cylinderGeometry args={[0.06,0.07,0.03,28]} />{mat("#c7a77e",0.28,0.45,{metalness:0.55,roughness:0.28,clearcoat:0.2})}</mesh>
    <mesh position={[0,0.12,0]} {...shadow}><cylinderGeometry args={[0.01,0.018,0.2,14]} />{mat("#c7a77e",0.28,0.45,{metalness:0.55,roughness:0.28})}</mesh>
    <mesh position={[0,0.24,0]} {...shadow}><cylinderGeometry args={[0.03,0.024,0.07,20]} />{mat("#f1ece4",0.6,0)}</mesh>
    <mesh position={[0,0.285,0]}><sphereGeometry args={[0.01,10,10]} />{mat("#ffcf7a",0.35,0,{emissive:"#ff9a3c",emissiveIntensity:1.8})}</mesh>
    <pointLight position={[0,0.3,0]} intensity={0.35} distance={1.2} decay={2} color="#ffcc88" />
  </group>;
  if (k==="p_mug") return <group>
    <mesh position={[0,0.05,0]} {...shadow}><cylinderGeometry args={[0.042,0.036,0.1,24]} />{mat("#e8e2d9",0.35,0.02,{map:ceramic,clearcoat:0.25})}</mesh>
    <mesh position={[0,0.05,0]} scale={[0.9,0.95,0.9]}><cylinderGeometry args={[0.038,0.032,0.095,24,1,true]} />{mat("#ddd6ca",0.7,0,{side:1})}</mesh>
    <mesh position={[0.048,0.05,0]} rotation-z={Math.PI/2} {...shadow}><torusGeometry args={[0.024,0.006,10,20,Math.PI]} />{mat("#e8e2d9",0.35,0.02,{map:ceramic})}</mesh>
  </group>;
  if (k==="p_plate_stack") return <group>
    {[0,1,2,3,4].map(i=><mesh key={i} position={[0,0.008+i*0.012,0]} {...shadow}><cylinderGeometry args={[0.11-i*0.002,0.1-i*0.002,0.012,32]} />{mat(i%2?"#f1ede7":"#e8e2da",0.32,0.02,{map:ceramic,clearcoat:0.2})}</mesh>)}
  </group>;
  if (k==="p_serving_tray") return <group>
    <mesh position={[0,0.02,0]} {...shadow}><boxGeometry args={[0.42,0.035,0.28]} />{mat("#c9a77a",0.58,0.03,{map:wood,clearcoat:0.12})}</mesh>
    <mesh position={[0,0.04,0]} {...shadow}><boxGeometry args={[0.38,0.01,0.24]} />{mat("#be9768",0.62,0.03,{map:wood})}</mesh>
    {[-0.18,0.18].map((x,i)=><mesh key={i} position={[x,0.05,0]} rotation={[Math.PI/2,0,0]} {...shadow}><torusGeometry args={[0.03,0.006,10,18,Math.PI]} />{mat("#b48a5d",0.3,0.35,{metalness:0.35})}</mesh>)}
  </group>;
  if (k==="p_oil_bottles") return <group>
    {[-0.05,0.05].map((x,i)=><group key={i} position={[x,0,0]}><mesh position={[0,0.13,0]} {...shadow}><cylinderGeometry args={[0.035,0.04,0.24,24]} />{mat(i===0?"#c9d8b8":"#d8c9a8",0.08,0,{transparent:true,opacity:0.45,transmission:0.86,thickness:0.015,ior:1.45})}</mesh><mesh position={[0,0.27,0]} {...shadow}><cylinderGeometry args={[0.012,0.018,0.05,14]} />{mat("#c8b48a",0.35,0.25,{map:wood})}</mesh><mesh position={[0,0.12,0]} {...shadow}><cylinderGeometry args={[0.03,0.034,0.14,20]} />{mat(i===0?"#a9bf84":"#c6a56c",0.35,0,{transparent:true,opacity:0.55})}</mesh></group>)}
  </group>;
  if (k==="p_salt_pepper") return <group>
    {[-0.03,0.03].map((x,i)=><group key={i} position={[x,0,0]}><mesh position={[0,0.065,0]} {...shadow}><cylinderGeometry args={[0.024,0.026,0.13,20]} />{mat(i?"#2f3338":"#f1ece6",0.25, i?0.2:0.02,{clearcoat:i?0.15:0.2})}</mesh><mesh position={[0,0.135,0]} {...shadow}><cylinderGeometry args={[0.02,0.024,0.015,20]} />{mat("#b8b2a8",0.3,0.4,{metalness:0.5})}</mesh></group>)}
  </group>;
  if (k==="p_cutting_boards") return <group>
    <mesh position={[-0.04,0.16,0]} rotation-z={0.06} {...shadow}><boxGeometry args={[0.2,0.32,0.025]} />{mat("#d0b289",0.66,0.02,{map:wood})}</mesh>
    <mesh position={[0.07,0.14,0.02]} rotation-z={-0.1} {...shadow}><boxGeometry args={[0.18,0.28,0.022]} />{mat("#b98e67",0.66,0.02,{map:woodDark})}</mesh>
    <mesh position={[0.01,0.01,0]} {...shadow}><boxGeometry args={[0.28,0.02,0.1]} />{mat("#caa77c",0.62,0.02,{map:wood})}</mesh>
  </group>;
  if (k==="p_dish_brush") return <group>
    <mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.085,0.085,0.04,28]} />{mat("#e6ddd0",0.52,0.02,{map:ceramic,clearcoat:0.12})}</mesh>
    <mesh position={[-0.02,0.12,0]} rotation-z={0.18} {...shadow}><cylinderGeometry args={[0.016,0.016,0.2,14]} />{mat("#caa77c",0.6,0.02,{map:wood})}</mesh>
    <mesh position={[-0.04,0.24,0]} rotation-z={0.18} {...shadow}><boxGeometry args={[0.05,0.06,0.04]} />{mat("#efe9df",0.85,0,{map:fabric})}</mesh>
    <mesh position={[0.03,0.1,0.01]} rotation-z={-0.1} {...shadow}><cylinderGeometry args={[0.01,0.01,0.16,10]} />{mat("#caa77c",0.6,0.02,{map:wood})}</mesh>
  </group>;
  if (k==="p_perfume") return <group>
    {[[-0.04,0.08,0,"#f2dfe2",0.04,0.16],[0.03,0.065,-0.02,"#dce9ef",0.032,0.13],[0.08,0.05,0.03,"#efe6cf",0.024,0.1]].map((b:any,i)=><group key={i} position={[b[0],0,b[2]]}><mesh position={[0,b[1],0]} {...shadow}><boxGeometry args={[b[4],b[5],b[4]*0.7]} />{mat(b[3],0.06,0,{transparent:true,opacity:0.42,transmission:0.88,thickness:0.02,ior:1.45,clearcoat:0.25})}</mesh><mesh position={[0,b[5]+0.015,0]} {...shadow}><boxGeometry args={[b[4]*0.45,0.03,b[4]*0.35]} />{mat("#d4c4a8",0.25,0.45,{metalness:0.6,roughness:0.25})}</mesh></group>)}
  </group>;
  if (k==="p_bath_towels") return <group>
    {[0,1,2].map(i=><mesh key={i} position={[i*0.09-0.09,0.08,0]} rotation-z={Math.PI/2} {...shadow}><cylinderGeometry args={[0.07,0.07,0.26,24]} />{mat(["#f2eee8","#e7ddd0","#f6f2ec"][i]!,0.96,0,{map:fabric})}</mesh>)}
  </group>;
  if (k==="p_basket") return <group>
    <mesh position={[0,0.11,0]} {...shadow}><cylinderGeometry args={[0.16,0.13,0.22,28,1,true]} />{mat("#c8a97f",0.9,0,{map:texFabric("#c8a97f"),side:DoubleSide})}</mesh>
    <mesh position={[0,0.005,0]} {...shadow}><cylinderGeometry args={[0.13,0.13,0.01,28]} />{mat("#c09f74",0.9,0,{map:texFabric("#c09f74")})}</mesh>
    <mesh position={[0,0.2,0]} {...shadow}><torusGeometry args={[0.155,0.008,10,32]} />{mat("#b99367",0.85,0)}</mesh>
    {[-0.07,0.07].map((x,i)=><mesh key={i} position={[x,0.24,0]} rotation-z={i? -0.25:0.25} {...shadow}><torusGeometry args={[0.06,0.008,10,20,Math.PI]} />{mat("#b99367",0.85,0)}</mesh>)}
  </group>;
  if (k==="p_wall_sconce") return <group position={[0,0,0]}>
    <mesh position={[0,0,0.03]} {...shadow}><cylinderGeometry args={[0.05,0.06,0.04,20]} rotation-x={Math.PI/2} />{mat("#c8b28d",0.3,0.45,{metalness:0.55})}</mesh>
    <mesh position={[0,0,0.08]} {...shadow}><sphereGeometry args={[0.07,20,16]} />{mat("#f2eadf",0.2,0,{transparent:true,opacity:0.72,emissive:"#ffe6b8",emissiveIntensity:0.6})}</mesh>
    <pointLight position={[0,0,0.12]} intensity={1.2} distance={3} decay={2} color="#ffe6c0" />
  </group>;
  if (k==="p_lantern") return <group>
    <mesh position={[0,0.17,0]} {...shadow}><boxGeometry args={[0.16,0.28,0.16]} />{mat("#2f3438",0.35,0.45,{metalness:0.55})}</mesh>
    <mesh position={[0,0.17,0]} {...shadow}><boxGeometry args={[0.13,0.22,0.13]} />{mat("#f6ecd8",0.15,0,{transparent:true,opacity:0.2,emissive:"#ffcf86",emissiveIntensity:0.8})}</mesh>
    <mesh position={[0,0.33,0]} {...shadow}><coneGeometry args={[0.11,0.1,4]} rotation-y={Math.PI/4} />{mat("#2f3438",0.35,0.45,{metalness:0.55})}</mesh>
    <mesh position={[0,0.4,0]} {...shadow}><torusGeometry args={[0.03,0.006,10,20]} rotation-y={Math.PI/2} />{mat("#2f3438",0.35,0.45,{metalness:0.55})}</mesh>
    <pointLight position={[0,0.16,0]} intensity={0.8} distance={2.5} decay={2} color="#ffcc88" />
  </group>;
  if (k==="p_side_table") return <group>
    <mesh position={[0,0.48,0]} {...shadow}><cylinderGeometry args={[0.26,0.26,0.035,32]} />{mat("#d2c4b0",0.35,0.03,{map:stone,clearcoat:0.18,clearcoatRoughness:0.25})}</mesh>
    <mesh position={[0,0.24,0]} {...shadow}><cylinderGeometry args={[0.035,0.045,0.48,16]} />{mat("#8a6a4f",0.5,0.05,{map:woodDark})}</mesh>
    <mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.18,0.2,0.04,24]} />{mat("#8a6a4f",0.5,0.05,{map:woodDark})}</mesh>
  </group>;
  if (k==="p_ottoman") return <group>
    <mesh position={[0,0.28,0]} {...shadow}><cylinderGeometry args={[0.28,0.28,0.22,32]} />{mat("#d8cfc2",0.85,0,{map:fabric})}</mesh>
    <mesh position={[0,0.4,0]} {...shadow}><cylinderGeometry args={[0.285,0.285,0.05,32]} />{mat("#dcd3c7",0.82,0,{map:fabric})}</mesh>
    <mesh position={[0,0.08,0]} {...shadow}><cylinderGeometry args={[0.24,0.24,0.06,24]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>
  </group>;
  if (k==="p_mirror_arch") return <group position={[0,h/2,0]}>
    <mesh {...shadow}><boxGeometry args={[0.7,h*0.72,0.04]} />{mat("#cfae7a",0.3,0.25,{metalness:0.35,roughness:0.3})}</mesh>
    <mesh position={[0,h*0.36,0]} rotation-y={Math.PI/2} {...shadow}><cylinderGeometry args={[0.35,0.35,0.04,40,1,false,0,Math.PI]} />{mat("#cfae7a",0.3,0.25,{metalness:0.35,roughness:0.3})}</mesh>
    <mesh position={[0.012,0,0]}><boxGeometry args={[0.6,h*0.68,0.005]} />{mat("#d8e2e8",0.04,0.9,{metalness:1,roughness:0.04,envMapIntensity:1.3})}</mesh>
    <mesh position={[0.012,h*0.34,0]} rotation-y={Math.PI/2}><cylinderGeometry args={[0.3,0.3,0.005,40,1,false,0,Math.PI]} />{mat("#d8e2e8",0.04,0.9,{metalness:1,roughness:0.04,envMapIntensity:1.3})}</mesh>
  </group>;
  if (k==="p_wall_art_set") return <group position={[0,h/2,0]}>
    {([[-0.28,0.1,0.24,0.32],[0.05,0.15,0.34,0.42],[0.34,-0.05,0.22,0.28]] as number[][]).map((f,i)=>{
      const x=f[0]??0; const y=f[1]??0; const w=f[2]??0.24; const hh2=f[3]??0.32;
      const frame=(["#2f2f2f","#c8a77a","#3a3f45"] as string[])[i] ?? "#333";
      const art=(["#d8d2c8","#b7c7bf","#ddd5c8"] as string[])[i] ?? "#ddd";
      return <group key={i} position={[x,y,0]}><mesh {...shadow}><boxGeometry args={[w,hh2,0.035]} />{mat(frame,0.4,0.1)}</mesh><mesh position={[0,0,0.015]}><boxGeometry args={[w-0.05,hh2-0.05,0.004]} />{mat(art,0.75,0,{map:stone})}</mesh></group>;
    })}
  </group>;
  if (k==="p_floating_shelf") return <group position={[0,0.05,0]}>
    <mesh {...shadow}><boxGeometry args={[0.9,0.04,0.22]} />{mat("#caa77c",0.58,0.02,{map:wood,clearcoat:0.1})}</mesh>
    <mesh position={[-0.28,0.11,0]} {...shadow}><boxGeometry args={[0.06,0.18,0.12]} />{mat("#d8d2c8",0.75,0)}</mesh>
    <mesh position={[0,0.12,0]} {...shadow}><cylinderGeometry args={[0.05,0.06,0.16,20]} />{mat("#e1d8cc",0.38,0.02,{map:ceramic,clearcoat:0.2})}</mesh>
    <mesh position={[0.26,0.09,0]} {...shadow}><boxGeometry args={[0.16,0.12,0.1]} />{mat("#7f8b6c",0.82,0,{map:fabric})}</mesh>
  </group>;
  if (k==="p_fruit_apple" || k==="p_fruit_lime" || k==="p_fruit_kiwi") {
    const c = k==="p_fruit_lime" ? "#8fb45f" : k==="p_fruit_kiwi" ? "#8a6a42" : "#c65b4a";
    return <group><mesh position={[0,h*0.5,0]} {...shadow}><sphereGeometry args={[h*0.5,24,20]} />{mat(c,0.45,0.02,{clearcoat:0.25,clearcoatRoughness:0.35})}</mesh><mesh position={[0,h*0.92,0]} {...shadow}><cylinderGeometry args={[0.004,0.004,h*0.18,8]} />{mat("#6a533f",0.8,0)}</mesh></group>;
  }
  if (k==="p_bottle_clear" || k==="p_carafe") return <group>
    <mesh position={[0,h*0.35,0]} {...shadow}><cylinderGeometry args={[h*0.16,h*0.2,h*0.7,28]} />{mat("#d7e6ea",0.04,0,{transparent:true,opacity:0.3,transmission:0.92,thickness:0.015,ior:1.5,clearcoat:0.25})}</mesh>
    <mesh position={[0,h*0.78,0]} {...shadow}><cylinderGeometry args={[h*0.06,h*0.1,h*0.22,24]} />{mat("#d7e6ea",0.04,0,{transparent:true,opacity:0.28,transmission:0.92,thickness:0.012,ior:1.5})}</mesh>
    <mesh position={[0,h*0.92,0]} {...shadow}><cylinderGeometry args={[h*0.07,h*0.07,h*0.04,20]} />{mat("#cfd8da",0.2,0.2,{transparent:true,opacity:0.45})}</mesh>
    {k==="p_carafe" && <mesh position={[h*0.18,h*0.42,0]} rotation-z={Math.PI/2} {...shadow}><torusGeometry args={[h*0.16, h*0.018, 12, 24, Math.PI]} />{mat("#d7e6ea",0.05,0,{transparent:true,opacity:0.28})}</mesh>}
  </group>;
  if (k==="p_bottle_wine_set") return <group>
    {[[-0.07,0,0,"#2f4a3a"],[0.02,0,0.03,"#6a3a2f"],[0.1,0,-0.02,"#3f5a45"]].map((b,i)=><group key={i} position={[b[0] as number,0,b[2] as number]}><mesh position={[0,0.14,0]} {...shadow}><cylinderGeometry args={[0.034,0.036,0.28,24]} />{mat(b[3] as string,0.18,0.05,{transparent:true,opacity:0.9,clearcoat:0.3})}</mesh><mesh position={[0,0.31,0]} {...shadow}><cylinderGeometry args={[0.012,0.02,0.08,18]} />{mat(b[3] as string,0.18,0.05,{transparent:true,opacity:0.9,clearcoat:0.3})}</mesh><mesh position={[0,0.355,0]} {...shadow}><cylinderGeometry args={[0.013,0.013,0.02,14]} />{mat("#6b4a3a",0.72,0)}</mesh></group>)}
  </group>;
  if (k==="p_sofa_modern") return <group>
    <mesh position={[0,0.22,0]} {...shadow}><boxGeometry args={[2.3,0.24,0.95]} />{mat("#d8d2c8",0.88,0,{map:fabric})}</mesh>
    <mesh position={[0,0.56,-0.38]} {...shadow}><boxGeometry args={[2.3,0.5,0.18]} />{mat("#ddd7cd",0.88,0,{map:fabric})}</mesh>
    <mesh position={[-1.05,0.4,0]} {...shadow}><boxGeometry args={[0.2,0.34,0.95]} />{mat("#ddd7cd",0.88,0,{map:fabric})}</mesh>
    <mesh position={[1.05,0.4,0]} {...shadow}><boxGeometry args={[0.2,0.34,0.95]} />{mat("#ddd7cd",0.88,0,{map:fabric})}</mesh>
    {[[-0.55,0.42,0.02],[0.55,0.42,0.02]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><boxGeometry args={[0.75,0.14,0.72]} />{mat("#e6e0d6",0.86,0,{map:fabric})}</mesh>)}
    <mesh position={[0,0.03,0]} {...shadow}><boxGeometry args={[2.25,0.04,0.92]} />{mat("#2f2f2f",0.35,0.2,{metalness:0.25})}</mesh>
  </group>;
  if (k==="p_lounge_chair") return <group>
    <mesh position={[0,0.26,0]} {...shadow}><boxGeometry args={[0.92,0.26,0.9]} />{mat("#cdbfae",0.86,0,{map:fabric})}</mesh>
    <mesh position={[0,0.62,-0.33]} {...shadow}><boxGeometry args={[0.92,0.6,0.18]} />{mat("#d8cbbc",0.86,0,{map:fabric})}</mesh>
    <mesh position={[-0.4,0.42,0]} {...shadow}><boxGeometry args={[0.12,0.34,0.9]} />{mat("#d8cbbc",0.86,0,{map:fabric})}</mesh>
    <mesh position={[0.4,0.42,0]} {...shadow}><boxGeometry args={[0.12,0.34,0.9]} />{mat("#d8cbbc",0.86,0,{map:fabric})}</mesh>
    {[[-0.32,0.1,-0.32],[0.32,0.1,-0.32],[-0.32,0.1,0.32],[0.32,0.1,0.32]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.02,0.018,0.2,12]} />{mat("#8a6a4f",0.45,0.1,{metalness:0.2,map:woodDark})}</mesh>)}
  </group>;
  if (k==="p_console_tv") return <group>
    <mesh position={[0,0.28,0]} {...shadow}><boxGeometry args={[1.8,0.42,0.42]} />{mat("#6f5a48",0.6,0.03,{map:woodDark})}</mesh>
    <mesh position={[0,0.5,0]} {...shadow}><boxGeometry args={[1.82,0.04,0.44]} />{mat("#7a6451",0.55,0.03,{map:wood})}</mesh>
    {[-0.55,0,0.55].map((x,i)=><mesh key={i} position={[x,0.25,0.215]} {...shadow}><boxGeometry args={[0.52,0.3,0.02]} />{mat("#5f4d3f",0.62,0.03,{map:woodDark})}</mesh>)}
    {[[-0.75,0.06,-0.18],[0.75,0.06,-0.18],[-0.75,0.06,0.18],[0.75,0.06,0.18]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><boxGeometry args={[0.05,0.12,0.05]} />{mat("#2f2f2f",0.35,0.3,{metalness:0.4})}</mesh>)}
  </group>;
  if (k==="p_coffee_table_modern") return <group>
    <mesh position={[0,0.36,0]} {...shadow}><cylinderGeometry args={[0.55,0.55,0.035,48]} />{mat("#d8d2c8",0.28,0.04,{map:stone,clearcoat:0.2,clearcoatRoughness:0.2})}</mesh>
    <mesh position={[0,0.18,0]} {...shadow}><cylinderGeometry args={[0.07,0.09,0.36,20]} />{mat("#2f2f2f",0.35,0.25,{metalness:0.35})}</mesh>
    <mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.28,0.32,0.04,28]} />{mat("#2f2f2f",0.35,0.25,{metalness:0.35})}</mesh>
  </group>;
  if (k==="p_dining_set") return <group>
    <mesh position={[0,0.73,0]} {...shadow}><boxGeometry args={[1.8,0.05,0.95]} />{mat("#d2c7b8",0.42,0.02,{map:stone,clearcoat:0.18,clearcoatRoughness:0.25})}</mesh>
    {[[-0.8,0.36,-0.38],[0.8,0.36,-0.38],[-0.8,0.36,0.38],[0.8,0.36,0.38]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.035,0.03,0.72,16]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}
    {[[-0.55,0,-0.75],[0.55,0,-0.75],[-0.55,0,0.75],[0.55,0,0.75]].map((p,i)=><group key={i} position={[p[0],0,p[2]] as any} rotation-y={(p[2] ?? 0) > 0 ? Math.PI : 0}><mesh position={[0,0.45,0]} {...shadow}><boxGeometry args={[0.42,0.04,0.42]} />{mat("#d8d0c4",0.75,0,{map:fabric})}</mesh><mesh position={[0,0.76,-0.17]} {...shadow}><boxGeometry args={[0.4,0.5,0.05]} />{mat("#d8d0c4",0.75,0,{map:fabric})}</mesh>{[[-0.16,0.225,-0.16],[0.16,0.225,-0.16],[-0.16,0.225,0.16],[0.16,0.225,0.16]].map((lp,j)=><mesh key={j} position={[lp[0],lp[1],lp[2]] as any} {...shadow}><cylinderGeometry args={[0.018,0.016,0.45,10]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}</group>)}
  </group>;
  if (k==="p_arc_floor_lamp") return <group>
    <mesh position={[0,0.02,0]} {...shadow}><cylinderGeometry args={[0.2,0.24,0.04,28]} />{mat("#2f2f2f",0.3,0.4,{metalness:0.6})}</mesh>
    <mesh position={[0,1.0,0]} {...shadow}><cylinderGeometry args={[0.018,0.02,2.0,16]} />{mat("#3a3a3a",0.25,0.55,{metalness:0.75})}</mesh>
    <mesh position={[0.35,1.75,0]} rotation-z={-Math.PI/2.8} {...shadow}><cylinderGeometry args={[0.014,0.014,0.9,14]} />{mat("#3a3a3a",0.25,0.55,{metalness:0.75})}</mesh>
    <mesh position={[0.75,1.45,0]} {...shadow}><cylinderGeometry args={[0.22,0.28,0.2,28,1,true]} />{mat("#ece7de",0.7,0.05,{side:DoubleSide})}</mesh>
    <pointLight position={[0.75,1.35,0]} intensity={2.2} distance={5} decay={2} color="#ffe8c8" />
  </group>;
  if (k==="p_pendant_linear") return <group>
    <mesh position={[0,-0.45,0]}><cylinderGeometry args={[0.003,0.003,0.9,8]} />{mat("#2f2f2f",0.4,0.3)}</mesh>
    <mesh position={[0,-0.92,0]} {...shadow}><boxGeometry args={[0.9,0.05,0.08]} />{mat("#2f2f2f",0.35,0.35,{metalness:0.45})}</mesh>
    <mesh position={[0,-0.95,0]} {...shadow}><boxGeometry args={[0.84,0.015,0.05]} />{mat("#ffeecf",0.3,0,{emissive:"#ffdca0",emissiveIntensity:2.2})}</mesh>
    <pointLight position={[0,-1.0,0]} intensity={2.0} distance={4.5} decay={2} color="#ffe6bf" />
  </group>;
  if (k==="p_dining_table") return <group>
    <mesh position={[0,0.73,0]} {...shadow}><boxGeometry args={[1.6,0.05,0.9]} />{mat("#caa77c",0.58,0.02,{map:wood,clearcoat:0.12,clearcoatRoughness:0.35})}</mesh>
    {[[-0.72,0,-0.38],[0.72,0,-0.38],[-0.72,0,0.38],[0.72,0,0.38]].map((p,i)=><mesh key={i} position={[p[0],0.36,p[2]] as any} {...shadow}><boxGeometry args={[0.06,0.72,0.06]} />{mat("#7a5a43",0.55,0.05,{map:woodDark})}</mesh>)}
    <mesh position={[0,0.12,0]} {...shadow}><boxGeometry args={[1.35,0.04,0.65]} />{mat("#8a6248",0.55,0.05,{map:woodDark})}</mesh>
  </group>;
  if (k==="p_rug" || k==="p_carpet_round" || k==="p_runner") {
    const isRound = k==="p_carpet_round"; const isRunner = k==="p_runner";
    const w = isRunner ? 2.2 : 1.8; const d = isRunner ? 0.8 : 1.2;
    return <group position={[0,0.01,0]}>
      {isRound ? <mesh rotation-x={-Math.PI/2} receiveShadow><cylinderGeometry args={[0.9,0.9,0.02,48]} />{mat("#cfc3af",0.95,0,{map:fabric})}</mesh>
      : <mesh rotation-x={-Math.PI/2} receiveShadow><boxGeometry args={[w,0.02,d]} />{mat("#d2c8b6",0.95,0,{map:fabric})}</mesh>}
      <mesh rotation-x={-Math.PI/2} position={[0,0.011,0]} receiveShadow>{isRound ? <ringGeometry args={[0.72,0.82,48]} /> : <planeGeometry args={[w*0.86,d*0.82]} />}{mat("#bba98f",0.96,0,{map:fabric})}</mesh>
      {!isRound && <mesh rotation-x={-Math.PI/2} position={[0,0.012,0]} receiveShadow><planeGeometry args={[w*0.72,d*0.64]} />{mat("#d8cfbf",0.96,0,{map:fabric})}</mesh>}
    </group>;
  }
  if (k==="p_sofa" || k==="p_armchair" || k==="p_armchair_modern" || k==="p_dining_chair_wood" || k==="p_coffee_table" || k==="p_chandelier" || k==="p_chandelier_ornate") {
    // high-quality fallback if real GLB fails to load
    if (k==="p_sofa") return <group>
      <mesh position={[0,0.25,0]} {...shadow}><boxGeometry args={[2.1,0.28,0.9]} />{mat("#cfc6b8",0.9,0,{map:fabric})}</mesh>
      <mesh position={[0,0.62,-0.35]} {...shadow}><boxGeometry args={[2.1,0.55,0.2]} />{mat("#d6cdc0",0.9,0,{map:fabric})}</mesh>
      <mesh position={[-0.95,0.42,0]} {...shadow}><boxGeometry args={[0.2,0.35,0.9]} />{mat("#d6cdc0",0.9,0,{map:fabric})}</mesh>
      <mesh position={[0.95,0.42,0]} {...shadow}><boxGeometry args={[0.2,0.35,0.9]} />{mat("#d6cdc0",0.9,0,{map:fabric})}</mesh>
      {[[-0.45,0.45,0],[0.45,0.45,0]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><boxGeometry args={[0.7,0.14,0.7]} />{mat("#ddd4c8",0.88,0,{map:fabric})}</mesh>)}
      {[[-0.9,0.08,-0.35],[0.9,0.08,-0.35],[-0.9,0.08,0.35],[0.9,0.08,0.35]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.03,0.025,0.16,12]} />{mat("#8a6a4f",0.5,0.05,{map:woodDark})}</mesh>)}
    </group>;
    if (k==="p_armchair" || k==="p_armchair_modern") return <group>
      <mesh position={[0,0.25,0]} {...shadow}><boxGeometry args={[0.9,0.28,0.85]} />{mat(k==="p_armchair_modern"?"#bfae9a":"#cfc2b2",0.9,0,{map:fabric})}</mesh>
      <mesh position={[0,0.6,-0.32]} {...shadow}><boxGeometry args={[0.9,0.55,0.2]} />{mat(k==="p_armchair_modern"?"#c8b8a5":"#d8ccbe",0.9,0,{map:fabric})}</mesh>
      <mesh position={[-0.38,0.42,0]} {...shadow}><boxGeometry args={[0.14,0.32,0.85]} />{mat(k==="p_armchair_modern"?"#c8b8a5":"#d8ccbe",0.9,0,{map:fabric})}</mesh>
      <mesh position={[0.38,0.42,0]} {...shadow}><boxGeometry args={[0.14,0.32,0.85]} />{mat(k==="p_armchair_modern"?"#c8b8a5":"#d8ccbe",0.9,0,{map:fabric})}</mesh>
      <mesh position={[0,0.43,0.02]} {...shadow}><boxGeometry args={[0.62,0.14,0.62]} />{mat("#e2d8ca",0.88,0,{map:fabric})}</mesh>
      {[[-0.32,0.08,-0.3],[0.32,0.08,-0.3],[-0.32,0.08,0.3],[0.32,0.08,0.3]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.03,0.025,0.16,12]} />{mat("#6f5a46",0.55,0.05,{map:woodDark})}</mesh>)}
    </group>;
    if (k==="p_dining_chair_wood") return <group>
      <mesh position={[0,0.45,0]} {...shadow}><boxGeometry args={[0.44,0.05,0.42]} />{mat("#c89f72",0.62,0.02,{map:wood})}</mesh>
      <mesh position={[0,0.78,-0.18]} {...shadow}><boxGeometry args={[0.42,0.58,0.05]} />{mat("#c89f72",0.62,0.02,{map:wood})}</mesh>
      {[[-0.17,0.225,-0.17],[0.17,0.225,-0.17],[-0.17,0.225,0.17],[0.17,0.225,0.17]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.02,0.018,0.45,10]} />{mat("#8a6248",0.55,0.05,{map:woodDark})}</mesh>)}
    </group>;
    if (k==="p_coffee_table") return <group>
      <mesh position={[0,0.4,0]} {...shadow}><boxGeometry args={[1.1,0.04,0.6]} />{mat("#caa77c",0.55,0.02,{map:wood,clearcoat:0.12})}</mesh>
      <mesh position={[0,0.2,0]} {...shadow}><boxGeometry args={[1.0,0.03,0.5]} />{mat("#b89267",0.6,0.02,{map:woodDark})}</mesh>
      {[[-0.5,0.2,-0.25],[0.5,0.2,-0.25],[-0.5,0.2,0.25],[0.5,0.2,0.25]].map((p,i)=><mesh key={i} position={p as any} {...shadow}><cylinderGeometry args={[0.025,0.025,0.4,12]} />{mat("#7a5a43",0.45,0.1,{metalness:0.2})}</mesh>)}
    </group>;
    // chandeliers fallback
    return <group>
      <mesh position={[0,-0.2,0]}><cylinderGeometry args={[0.004,0.004,0.4,10]} />{mat("#8c7a62",0.35,0.5,{metalness:0.7})}</mesh>
      <mesh position={[0,-0.45,0]} rotation-x={Math.PI/2} {...shadow}><torusGeometry args={[0.22,0.02,12,40]} />{mat("#bfa06a",0.3,0.6,{metalness:0.75,roughness:0.25})}</mesh>
      {[0,1,2,3,4,5].map((i)=>{ const a=(i/6)*Math.PI*2; return <mesh key={i} position={[Math.cos(a)*0.22,-0.5,Math.sin(a)*0.22]} {...shadow}><sphereGeometry args={[0.035,12,12]} />{mat("#ffe8b8",0.3,0.05,{emissive:"#ffdca8",emissiveIntensity:1.5})}</mesh>; })}
    </group>;
  }
  if (k==="p_books") {
    const xs = [-0.09,-0.03,0.04,0.11];
    const cols = ["#8a6a55","#c8c0b2","#6f7f67","#b8a48a"];
    return <group>{xs.map((x,i)=><mesh key={i} position={[x,0.13,i%2?0.012:0]} rotation-y={i===1?0.08:0} {...shadow}><boxGeometry args={[0.052,0.26-i*0.025,0.17]} />{mat(cols[i] ?? "#c8c0b2",0.78,0,{map:fabric,clearcoat:0.05})}</mesh>)}</group>;
  }
  if (k==="p_bowl_decor") return <group>
    <mesh position={[0,0.055,0]} {...shadow}><sphereGeometry args={[0.17,36,24,0,Math.PI*2,0,Math.PI/2]} />{mat("#d8cec2",0.36,0.02,{map:ceramic,clearcoat:0.28,clearcoatRoughness:0.18,side:DoubleSide})}</mesh>
    <mesh position={[0,0.012,0]} {...shadow}><cylinderGeometry args={[0.1,0.12,0.024,32]} />{mat("#d2c7ba",0.42,0.02,{map:ceramic})}</mesh>
    <mesh position={[0,0.056,0]} rotation-x={-Math.PI/2}><ringGeometry args={[0.145,0.168,36]} />{mat("#cdbfae",0.38,0.02,{map:ceramic,side:DoubleSide})}</mesh>
  </group>;
  return <MissingDecor entry={{ kind, label: kind, category: (entry?.category ?? "Vases") as any, height: h }} />;
}
function MissingDecor({ entry }: { entry: DecorEntry }) {
  const height = entry.height ?? 0.24;
  const color: Record<string,string> = { Plants: "#718258", Vases: "#c8b9a8", "Table & food": "#c69b56", "Kitchen & bath": "#b8c2c8", Lighting: "#c5b88b", Furniture: "#94775b", "Wall & shelf": "#8d9297" };
  const c = color[entry.category] ?? "#b8b2aa";
  const y = (entry.hang ? -1 : 1) * height / 2;
  if (entry.category === "Plants") return <group position={[0,0,0]}><mesh position={[0,height*0.12,0]} castShadow receiveShadow><cylinderGeometry args={[height*0.18,height*0.14,height*0.24,20]} /><meshPhysicalMaterial color="#cbbba6" roughness={0.7} map={texCeramic("#d8cec2")} /></mesh><mesh position={[0,height*0.55,0]} castShadow><sphereGeometry args={[height*0.28,14,14]} /><meshStandardMaterial color={c} roughness={0.95} map={texLeaf(c)} /></mesh></group>;
  return <group position={[0,y,0]}><mesh castShadow receiveShadow>{entry.category === "Furniture" || entry.category === "Wall & shelf" ? <boxGeometry args={[height * 0.7, height, height * 0.4]} /> : entry.category === "Lighting" ? <sphereGeometry args={[height * 0.28, 20, 16]} /> : <cylinderGeometry args={[height * 0.18, height * 0.24, height, 24]} />}<meshPhysicalMaterial color={c} roughness={0.55} metalness={entry.category==="Lighting"?0.2:0.03} clearcoat={entry.category==="Vases"?0.2:0.05} map={entry.category==="Furniture"?texWood(c):texCeramic(c)} /></mesh></group>;
}

function Decoration({ decor, scene, room, palette, selected, editable, onSelect, onDraft, onCommit, measureMode, moveTargetMode, axisLocks, onMeasurePoint, onMoveTargetPoint, anchorPickMode, onAnchorGrabPoint, anchorTargetMode, onAnchorTargetPoint }: Omit<SceneProps, "materials" | "urls"> & { decor: Decor }) {
  const entry = decorEntry(decor.kind);
  const origin = useRef<{ decor: Decor; base: Scene } | null>(null);
  const isSelected = selected.includes(decor.id);
  const drag = useDrag(editable && isSelected && !measureMode && !moveTargetMode && !anchorTargetMode && !anchorPickMode,
    (e) => { origin.current = { decor, base: scene }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone() }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const x = snapGrid(o.decor.x + (axisLocks?.x ? 0 : (p.x - s.grab.x) * 1000), 10), y = snapGrid(o.decor.y + (axisLocks?.y ? 0 : (p.z - s.grab.z) * 1000), 10);
      const z = entry?.hang || entry?.wall || decor.kind === "pendant" ? o.decor.z : surfaceHeight({ x, y }, o.base.items, room.id);
      onDraft({ ...o.base, decor: o.base.decor.map((d) => (d.id === decor.id ? { ...d, x, y, z } : d)) });
    }, onCommit);
  const procedural = !entry?.url || entry?.procedural || isProceduralDecor(decor.kind) || entry.url.startsWith('/__l5e/');
  return <group position={[decor.x / 1000, decor.z / 1000, decor.y / 1000]} rotation-y={-decor.rotation * Math.PI / 180} scale={decor.scale} {...drag} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number, number, number]); else if (anchorTargetMode) { if (e.delta < 5) onAnchorTargetPoint?.(); } else if (moveTargetMode) { if (e.delta < 5) onMoveTargetPoint?.(); } else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number, number, number]); else onSelect(decor.id, e.shiftKey); }}>
    {procedural ? <ProceduralDecorMesh kind={decor.kind} entry={entry} /> : entry?.url ? <SceneAssetErrorBoundary key={entry.url} fallback={<ProceduralDecorMesh kind={decor.kind} entry={entry} />}><Suspense fallback={null}><LoadedDecor entry={entry as DecorEntry & { url: string }} /></Suspense></SceneAssetErrorBoundary> : decor.kind === "glass" ? <mesh position={[0, 0.06, 0]} castShadow><cylinderGeometry args={[0.035, 0.025, 0.12, 32, 1, true]} /><meshPhysicalMaterial color={palette.carcass} transmission={0.96} roughness={0.04} thickness={0.003} side={DoubleSide} /></mesh> : decor.kind === "pendant" ? <>
      <mesh position={[0, 0.15, 0]} castShadow><sphereGeometry args={[0.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={palette.handle} metalness={0.6} roughness={0.3} side={DoubleSide} /></mesh>
      <mesh position={[0, 0.02, 0]}><sphereGeometry args={[0.028, 16, 12]} /><meshStandardMaterial emissive={palette.light} emissiveIntensity={5} color={palette.light} /></mesh>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.003, 0.003, 0.7, 8]} /><meshStandardMaterial color={palette.handle} /></mesh>
      <pointLight position={[0, -0.02, 0]} intensity={3} color={palette.light} distance={4} decay={2} />
    </> : <MissingDecor entry={({ kind: decor.kind, label: decor.kind, category: (entry?.category ?? "Vases") as any, ...(entry?.height != null ? { height: entry.height } : {}) }) as DecorEntry} />}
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



function RoomElement3D({ el, selected, editable, onSelect, onDraft, onCommit, scene, room, moveTargetMode, measureMode, axisLocks, onMeasurePoint, onMoveTargetPoint, anchorPickMode, onAnchorGrabPoint, anchorTargetMode, onAnchorTargetPoint }: Omit<SceneProps, "materials" | "urls"> & { el: RoomElement }) {
  const origin = useRef<{ el: RoomElement; base: Scene } | null>(null);
  const isSelected = selected.includes(el.id);
  const drag = useDrag(editable && isSelected && !measureMode && !moveTargetMode && !anchorTargetMode && !anchorPickMode,
    (e) => { origin.current = { el, base: scene }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone() }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const x = snapGrid(o.el.x + (axisLocks?.x ? 0 : (p.x - s.grab.x) * 1000), 10), y = snapGrid(o.el.y + (axisLocks?.y ? 0 : (p.z - s.grab.z) * 1000), 10);
      onDraft({ ...o.base, elements: (o.base.elements ?? []).map((d) => (d.id === el.id ? { ...d, x, y } : d)) });
    }, onCommit);
  const w = el.width/1000, h = el.height/1000, d = Math.max(0.02, el.depth/1000);
  const frame = el.frameColor || '#d6cec3';
  const color = el.color || '#e8e2d8';
  const open = (el.open ?? 0) / 100;
  const variant = el.variant || 'modern';
  const shadow = { castShadow: true, receiveShadow: true } as const;
  const woodTex = useMemo(() => texWood(color), [color]);
  const frameTex = useMemo(() => texWood(frame), [frame]);
  const metalTex = useMemo(() => texStone('#c9ced3'), []);
  const mat = (c:string, rough=0.45, metal=0.05, extra:any={}) => <meshPhysicalMaterial color={c} roughness={rough} metalness={metal} envMapIntensity={1.4} {...extra} />;
  const woodMat = (c:string, rough=0.62, extra:any={}) => <meshPhysicalMaterial color={c} roughness={rough} metalness={0.02} map={texWood(c)} envMapIntensity={1.15} clearcoat={0.06} clearcoatRoughness={0.35} {...extra} />;
  const metalMat = (c:string, rough=0.22, metal=0.85, extra:any={}) => <meshPhysicalMaterial color={c} roughness={rough} metalness={metal} envMapIntensity={1.8} clearcoat={0.15} clearcoatRoughness={0.18} {...extra} />;
  const glass = (t=0.9, o=0.18) => <meshPhysicalMaterial color="#dce9ef" roughness={0.03} metalness={0} transparent opacity={o} transmission={t} thickness={0.012} ior={1.52} envMapIntensity={1.8} reflectivity={1} clearcoat={0.2} clearcoatRoughness={0.05} />;

  const Door = () => {
    const leafW = Math.max(0.1, w - 0.1); const leafH = Math.max(0.1, h - 0.06); const leafD = Math.max(0.035, d*0.55);
    const hingeX = -leafW/2;
    const handleMat = metalMat('#bfc6cc',0.18,0.9);
    const frameMat = woodMat(frame,0.58);
    const leafMat = woodMat(color,0.6);
    const leaf = <group position={[hingeX, 0, 0]} rotation-y={-open * Math.PI * 0.55}>
      <group position={[leafW/2, leafH/2 + 0.02, 0]}>
        <mesh {...shadow}><boxGeometry args={[leafW, leafH, leafD]} />{variant==='industrial' || variant==='steel_frame' ? metalMat(color,0.28,0.7) : leafMat}</mesh>
        {/* panel details */}
        {(variant==='panel' || variant==='classic' || variant==='pivot_wood') && <>
          {[leafH*0.2, -leafH*0.2].map((yy,i)=><group key={i}><mesh position={[0,yy,leafD/2+0.004]} {...shadow}><boxGeometry args={[leafW*0.72, leafH*0.28, 0.012]} />{woodMat(color,0.58)}</mesh><mesh position={[0,yy,leafD/2+0.011]}><boxGeometry args={[leafW*0.64, leafH*0.22, 0.003]} />{woodMat('#000000',0.75,{color,opacity:0.0,transparent:true})}</mesh></group>)}
          {[leafH*0.2, -leafH*0.2].map((yy,i)=><mesh key={'b'+i} position={[0,yy,-leafD/2-0.004]} {...shadow}><boxGeometry args={[leafW*0.72, leafH*0.28, 0.012]} />{woodMat(color,0.58)}</mesh>)}
          <mesh position={[0,0,leafD/2+0.009]}><boxGeometry args={[leafW*0.74,0.012,0.003]} />{mat('#8f7f6d',0.6,0.02)}</mesh>
        </>}
        {(variant==='glass' || variant==='french') && <>
          <mesh position={[0,0,0]} {...shadow}><boxGeometry args={[leafW*0.72, leafH*0.78, leafD*0.35]} />{glass(0.92,0.14)}</mesh>
          {[-leafH*0.18,0,leafH*0.18].map((yy,i)=><mesh key={i} position={[0,yy,leafD/2+0.002]}><boxGeometry args={[leafW*0.74,0.018,0.01]} />{frameMat}</mesh>)}
          <mesh position={[0,0,leafD/2+0.002]}><boxGeometry args={[0.018,leafH*0.8,0.01]} />{frameMat}</mesh>
          <mesh position={[0,0,-leafD/2-0.002]}><boxGeometry args={[0.018,leafH*0.8,0.01]} />{frameMat}</mesh>
        </>}
        {(variant==='industrial' || variant==='steel_frame') && <>
          <mesh position={[0,0,leafD/2+0.003]} {...shadow}><boxGeometry args={[leafW*0.92, leafH*0.92, 0.012]} />{metalMat('#2f3438',0.3,0.7)}</mesh>
          <mesh position={[0,0.02,leafD/2+0.009]} {...shadow}><boxGeometry args={[leafW*0.66, leafH*0.56, 0.006]} />{glass(0.82,0.18)}</mesh>
          {[-leafH*0.26,0,leafH*0.26].map((yy,i)=><mesh key={i} position={[0,yy,leafD/2+0.012]}><boxGeometry args={[leafW*0.68,0.016,0.01]} />{metalMat('#1f2428',0.28,0.75)}</mesh>)}
          {[-leafW*0.16,leafW*0.16].map((xx,i)=><mesh key={'v'+i} position={[xx,0.02,leafD/2+0.012]}><boxGeometry args={[0.016,leafH*0.58,0.01]} />{metalMat('#1f2428',0.28,0.75)}</mesh>)}
        </>}
        {variant==='modern' && <>
          <mesh position={[leafW*0.2,0,leafD/2+0.004]} {...shadow}><boxGeometry args={[0.012,leafH*0.6,0.008]} />{mat('#a8a29a',0.45,0.08)}</mesh>
        </>}
        {/* handle set */}
        <mesh position={[leafW*0.35, 0, leafD/2 + 0.032]} rotation-x={Math.PI/2} {...shadow}><cylinderGeometry args={[0.012,0.012,0.14,14]} />{handleMat}</mesh>
        <mesh position={[leafW*0.35, 0, leafD/2 + 0.018]} rotation-x={Math.PI/2} {...shadow}><cylinderGeometry args={[0.014,0.014,0.03,14]} />{handleMat}</mesh>
        <mesh position={[leafW*0.35, -0.06, leafD/2 + 0.01]} {...shadow}><boxGeometry args={[0.04,0.08,0.01]} />{metalMat('#c8ced3',0.2,0.85)}</mesh>
      </group>
    </group>;

    return <group>
      {/* frame */}
      <mesh position={[-w/2+0.03,h/2,d/2- d*0.1]} {...shadow}><boxGeometry args={[0.06,h,d]} />{frameMat}</mesh>
      <mesh position={[w/2-0.03,h/2,d/2- d*0.1]} {...shadow}><boxGeometry args={[0.06,h,d]} />{frameMat}</mesh>
      <mesh position={[0,h-0.03,d/2- d*0.1]} {...shadow}><boxGeometry args={[w,0.06,d]} />{frameMat}</mesh>
      <mesh position={[0,0.01,d/2- d*0.1]} {...shadow}><boxGeometry args={[w,0.02,d]} />{frameMat}</mesh>
      {/* threshold */}
      <mesh position={[0,0.005,d/2-d*0.1]} {...shadow}><boxGeometry args={[w-0.08,0.01,d*0.9]} />{mat('#9c948a',0.55,0.03)}</mesh>
      {variant==='double' ? <>
        <group position={[-leafW/4,0,0]}>{leaf}</group>
        <group position={[leafW/4,0,0]} scale-x={-1}>{leaf}</group>
      </> : leaf}
    </group>;
  };

  const WindowEl = () => {
    const frameT = Math.max(0.04, Math.min(0.09, d*0.5));
    const paneW = w - frameT*2; const paneH = h - frameT*2;
    const sillD = d + 0.1;
    const frameMat = variant==='industrial' ? metalMat(frame,0.26,0.7) : woodMat(frame,0.55);
    return <group>
      {/* outer frame */}
      <mesh position={[-w/2+frameT/2,h/2,0]} {...shadow}><boxGeometry args={[frameT,h,d]} />{frameMat}</mesh>
      <mesh position={[w/2-frameT/2,h/2,0]} {...shadow}><boxGeometry args={[frameT,h,d]} />{frameMat}</mesh>
      <mesh position={[0,frameT/2,0]} {...shadow}><boxGeometry args={[w,frameT,d]} />{frameMat}</mesh>
      <mesh position={[0,h-frameT/2,0]} {...shadow}><boxGeometry args={[w,frameT,d]} />{frameMat}</mesh>
      {/* sill */}
      <mesh position={[0,frameT/2, d*0.15]} {...shadow}><boxGeometry args={[w+0.05,frameT*0.65,sillD]} />{frameMat}</mesh>
      <mesh position={[0,frameT*0.8, d*0.15+sillD/2-0.01]} {...shadow}><boxGeometry args={[w+0.06,0.015,0.02]} />{mat('#bdb5aa',0.5,0.03)}</mesh>
      {/* glass / panes */}
      {variant==='sliding' ? <>
        <mesh position={[-paneW/4,h/2, -d*0.05]} {...shadow}><boxGeometry args={[paneW/2-0.01,paneH,0.012]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[paneW/4,h/2, d*0.05]} {...shadow}><boxGeometry args={[paneW/2-0.01,paneH,0.012]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.03,paneH,d*0.8]} />{frameMat}</mesh>
        <mesh position={[0,h*0.52,d*0.09]} {...shadow}><boxGeometry args={[0.16,0.018,0.02]} />{metalMat('#b8bec4',0.2,0.85)}</mesh>
      </> : variant==='casement' ? <>
        <mesh position={[-paneW/4,h/2,0]} {...shadow}><boxGeometry args={[paneW/2-0.02,paneH,0.014]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[paneW/4,h/2,0]} {...shadow}><boxGeometry args={[paneW/2-0.02,paneH,0.014]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.03,paneH, d*0.7]} />{frameMat}</mesh>
        <mesh position={[paneW*0.18,h/2, d*0.08]} {...shadow}><boxGeometry args={[0.06,0.015,0.03]} />{metalMat('#aeb6bc',0.22,0.8)}</mesh>
      </> : variant==='arched' ? <>
        <mesh position={[0,h*0.42,0]} {...shadow}><boxGeometry args={[paneW,h*0.72,0.014]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[0,h*0.78,0]} rotation-x={Math.PI/2} {...shadow}><cylinderGeometry args={[paneW/2,paneW/2,0.014,40,1,false,0,Math.PI]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.025,paneH*0.85,d*0.5]} />{frameMat}</mesh>
        <mesh position={[0,h*0.55,0]} {...shadow}><boxGeometry args={[paneW*0.9,0.025,d*0.5]} />{frameMat}</mesh>
      </> : variant==='industrial' ? <>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[paneW,paneH,0.014]} />{glass(0.86,0.16)}</mesh>
        {Array.from({length: Math.max(2, Math.round(w/0.35)) - 1}).map((_,i,arr)=>{const x = -paneW/2 + ((i+1)*paneW/(arr.length+1)); return <mesh key={'v'+i} position={[x,h/2,0]} {...shadow}><boxGeometry args={[0.018,paneH,0.03]} />{metalMat('#4a4f55',0.32,0.6)}</mesh>;})}
        {Array.from({length: Math.max(2, Math.round(h/0.35)) - 1}).map((_,i,arr)=>{const y = frameT + ((i+1)*paneH/(arr.length+1)); return <mesh key={'h'+i} position={[0,y,0]} {...shadow}><boxGeometry args={[paneW,0.018,0.03]} />{metalMat('#4a4f55',0.32,0.6)}</mesh>;})}
      </> : variant==='tilt_turn' ? <>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[paneW,paneH,0.014]} />{glass(0.92,0.14)}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.03,paneH,d*0.65]} />{frameMat}</mesh>
        <mesh position={[-paneW*0.22,h*0.45,d*0.08]} {...shadow}><boxGeometry args={[0.06,0.015,0.03]} />{metalMat('#aeb6bc',0.22,0.8)}</mesh>
      </> : variant==='skylight_frame' ? <>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[paneW,paneH,0.014]} />{glass(0.9,0.16)}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[paneW*0.94,0.03,d*0.7]} />{frameMat}</mesh>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.03,paneH*0.92,d*0.7]} />{frameMat}</mesh>
      </> : variant==='bay' ? <>
        {[-paneW*0.28,0,paneW*0.28].map((x,i)=><mesh key={i} position={[x,h/2, i===1?0.06:0]} rotation-y={i===0?0.28:i===2?-0.28:0} {...shadow}><boxGeometry args={[paneW*0.3,paneH,0.014]} />{glass(0.92,0.14)}</mesh>)}
        <mesh position={[-paneW*0.14,h/2,0.03]} rotation-y={0.14} {...shadow}><boxGeometry args={[0.03,paneH,d*0.7]} />{frameMat}</mesh>
        <mesh position={[paneW*0.14,h/2,0.03]} rotation-y={-0.14} {...shadow}><boxGeometry args={[0.03,paneH,d*0.7]} />{frameMat}</mesh>
      </> : <>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[paneW,paneH,0.014]} />{glass(0.92,0.14)}</mesh>
        {variant!=='fixed' && <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[0.02,paneH,d*0.6]} />{frameMat}</mesh>}
        {variant==='modern' && <mesh position={[0,h*0.55,0]} {...shadow}><boxGeometry args={[paneW,0.02,d*0.55]} />{frameMat}</mesh>}
        <mesh position={[0,h*0.55,d*0.08]} {...shadow}><boxGeometry args={[0.08,0.016,0.02]} />{metalMat('#aeb6bc',0.22,0.8)}</mesh>
      </>}
    </group>;
  };

  const Radiator = () => {
    const bodyD = Math.max(0.05, d);
    const radMat = metalMat(color, variant==='cast_iron'?0.42:0.28, variant==='cast_iron'?0.35:0.55);
    if (variant==='column' || variant==='classic' || variant==='cast_iron') {
      const cols = Math.max(4, Math.round(w/0.06));
      return <group>
        {Array.from({length: cols}).map((_,i)=>{
          const x = -w/2 + 0.04 + i*((w-0.08)/Math.max(1,cols-1));
          return <group key={i} position={[x,h/2,0]}>
            <mesh {...shadow}><cylinderGeometry args={[bodyD*0.28,bodyD*0.28,h*0.92,16]} />{radMat}</mesh>
            <mesh position={[0,h*0.45,0]} {...shadow}><sphereGeometry args={[bodyD*0.28,14,10,0,Math.PI*2,0,Math.PI/2]} />{radMat}</mesh>
            <mesh position={[0,-h*0.45,0]} rotation-x={Math.PI} {...shadow}><sphereGeometry args={[bodyD*0.28,14,10,0,Math.PI*2,0,Math.PI/2]} />{radMat}</mesh>
          </group>;
        })}
        <mesh position={[0,h*0.25,0]} rotation-z={Math.PI/2} {...shadow}><cylinderGeometry args={[0.012,0.012,w*0.95,10]} />{metalMat('#b8bcc0',0.3,0.65)}</mesh>
        <mesh position={[0,-h*0.25,0]} rotation-z={Math.PI/2} {...shadow}><cylinderGeometry args={[0.012,0.012,w*0.95,10]} />{metalMat('#b8bcc0',0.3,0.65)}</mesh>
        <mesh position={[w/2-0.03,-h*0.25,bodyD*0.35]} {...shadow}><boxGeometry args={[0.04,0.06,0.05]} />{metalMat('#c9ccd0',0.22,0.75)}</mesh>
      </group>;
    }
    if (variant==='towel') {
      const bars = Math.max(6, Math.round(h/0.12));
      return <group>
        <mesh position={[-w/2+0.03,h/2,0]} {...shadow}><cylinderGeometry args={[0.02,0.02,h,16]} />{radMat}</mesh>
        <mesh position={[w/2-0.03,h/2,0]} {...shadow}><cylinderGeometry args={[0.02,0.02,h,16]} />{radMat}</mesh>
        {Array.from({length: bars}).map((_,i)=>{ const y = 0.08 + i*((h-0.16)/Math.max(1,bars-1)); return <mesh key={i} position={[0,y,0]} rotation-z={Math.PI/2} {...shadow}><cylinderGeometry args={[0.012,0.012,w-0.06,12]} />{radMat}</mesh>; })}
        <mesh position={[w/2-0.08,0.15,bodyD*0.3]} {...shadow}><boxGeometry args={[0.05,0.04,0.05]} />{metalMat('#cfd3d6',0.22,0.8)}</mesh>
      </group>;
    }
    if (variant==='convector') {
      return <group>
        <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[w,h,bodyD]} />{metalMat(color,0.42,0.25)}</mesh>
        <mesh position={[0,h-0.01,0]} {...shadow}><boxGeometry args={[w+0.02,0.02,bodyD+0.02]} />{metalMat(color,0.4,0.25)}</mesh>
        {Array.from({length: Math.max(8, Math.round(w/0.05))}).map((_,i,arr)=>{ const x=-w/2+0.05+i*((w-0.1)/Math.max(1,arr.length-1)); return <mesh key={i} position={[x,h-0.03,0]}><boxGeometry args={[0.008,0.01,bodyD*0.75]} />{mat('#9aa0a6',0.4,0.2)}</mesh>; })}
        <mesh position={[w/2-0.05,h*0.25,bodyD/2+0.01]} {...shadow}><boxGeometry args={[0.06,0.05,0.02]} />{metalMat('#cfd3d6',0.22,0.8)}</mesh>
      </group>;
    }
    // panel horizontal / vertical / designer
    const fins = Math.max(6, Math.round((variant==='vertical'?h:w)/0.045));
    return <group>
      <mesh position={[0,h/2,0]} {...shadow}><boxGeometry args={[w,h,bodyD*0.35]} />{radMat}</mesh>
      {Array.from({length:fins}).map((_,i)=>{
        if (variant==='vertical') { const y = -h/2 + 0.04 + i*((h-0.08)/Math.max(1,fins-1)); return <mesh key={i} position={[0,y, -bodyD*0.15]} {...shadow}><boxGeometry args={[w*0.96,0.012,bodyD*0.35]} />{metalMat(color,0.38,0.35)}</mesh>; }
        const x = -w/2 + 0.04 + i*((w-0.08)/Math.max(1,fins-1)); return <mesh key={i} position={[x,h/2,-bodyD*0.15]} {...shadow}><boxGeometry args={[0.012,h*0.94,bodyD*0.35]} />{metalMat(color,0.38,0.35)}</mesh>;
      })}
      <mesh position={[0,h-0.03,0]} {...shadow}><boxGeometry args={[w+0.02,0.035,bodyD*0.6]} />{radMat}</mesh>
      <mesh position={[w/2-0.05,h*0.2,bodyD*0.3]} rotation-x={Math.PI/2} {...shadow}><cylinderGeometry args={[0.018,0.018,0.03,14]} />{metalMat('#d2d6da',0.2,0.8)}</mesh>
      <mesh position={[-w/2+0.05,h*0.2,bodyD*0.3]} rotation-x={Math.PI/2} {...shadow}><cylinderGeometry args={[0.014,0.014,0.03,14]} />{metalMat('#d2d6da',0.2,0.8)}</mesh>
    </group>;
  };

  return <group position={[el.x/1000, el.z/1000, el.y/1000]} rotation-y={-el.rotation * Math.PI/180} {...drag} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (anchorPickMode) onAnchorGrabPoint?.(e.point.toArray() as [number,number,number]); else if (anchorTargetMode) { if (e.delta < 5) onAnchorTargetPoint?.(); } else if (moveTargetMode) { if (e.delta < 5) onMoveTargetPoint?.(); } else if (measureMode) onMeasurePoint?.(e.point.toArray() as [number,number,number]); else onSelect(el.id, e.shiftKey); }}>
    {el.kind === 'door' ? <Door /> : el.kind === 'window' ? <WindowEl /> : <Radiator />}
    {isSelected && <mesh rotation-x={-Math.PI/2} position={[0,0.004,0]} renderOrder={20} userData={{helper:true}} raycast={() => null}><ringGeometry args={[Math.max(w,d)*0.45, Math.max(w,d)*0.45+0.03, 48]} /><meshBasicMaterial color="#7a9a86" depthTest={false} transparent side={DoubleSide} /></mesh>}
  </group>;
}
export function RoomScene(props: SceneProps) {
  const { camera, size, scene: threeScene } = useThree();
  const { scene, room, palette, viewMode = "realism" } = props;
  const wireframeMode = viewMode === "wireframe";
  const solidMode = viewMode === "solid";
  const b = bounds(room), appearance = scene.appearance;
  const shape = useMemo(() => {
    const shape = new Shape();
    const points = room.walls.length >= 3 ? room.walls.map((w) => w.a) : [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
    points.forEach((p, i) => { if (i === 0) shape.moveTo(p.x / 1000, -p.y / 1000); else shape.lineTo(p.x / 1000, -p.y / 1000); }); shape.closePath(); return shape;
  }, [room.walls, b.x, b.y, b.width, b.height]);
  const floorKind: SurfaceKind = appearance.floor === "wood" ? "planks" : (appearance.floor as SurfaceKind);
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
  const floorPhoto = usePbr(FLOOR_SET[appearance.floor] ?? null, [1, 1]);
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
  const floorLook = { wood: [0.48, 0.5], oak: [0.52, 0.45], walnut: [0.46, 0.55], herringbone: [0.5, 0.5], tile: [0.28, 1.2], marble: [0.12, 0], limestone: [0.34, 0.35], terrazzo: [0.26, 0.25], concrete: [0.6, 0.4], microcement: [0.52, 0.35] }[appearance.floor] ?? [0.5, 0];
  const floorCoat = { wood: [0.22, 0.35], oak: [0.2, 0.38], walnut: [0.18, 0.42], herringbone: [0.22, 0.34], tile: [0.55, 0.18], marble: [0.65, 0.12], limestone: [0.3, 0.28], terrazzo: [0.45, 0.2], concrete: [0.08, 0.5], microcement: [0.14, 0.32] }[appearance.floor] ?? [0.15, 0.35];
  const proceduralEnvironment = <Environment resolution={256}>
    <Lightformer intensity={2.4 * appearance.intensity} position={[center[0], 5, center[2]]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
    <Lightformer intensity={2.2} position={[center[0] - 5, 2, center[2]]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} color={palette.sky} />
    <Lightformer intensity={1.1} position={[center[0] + 5, 2, center[2]]} rotation-y={-Math.PI / 2} scale={[5, 4, 1]} color={palette.light} />
    <Lightformer intensity={0.9} position={[center[0], 2, center[2] + 5]} rotation-y={Math.PI} scale={[6, 3, 1]} color={palette.light} />
    <Lightformer intensity={0.5} position={[center[0], 0.2, center[2]]} rotation-x={-Math.PI / 2} scale={[8, 8, 1]} color={appearance.floorColor} />
  </Environment>;
  const layoutLines = useMemo(() => {
    const out: [number, number, number][] = [];
    for (const r of room.references) {
      if (r.text !== undefined) continue;
      for (let i = 1; i < r.points.length && out.length < 16000; i++) { const p = r.points[i - 1], q = r.points[i]; if (p && q) out.push([p.x / 1000, (r.z ?? 0) / 1000 + 0.006, p.y / 1000], [q.x / 1000, (r.z ?? 0) / 1000 + 0.006, q.y / 1000]); }
    }
    return out;
  }, [room.references]);
  const lastSnapRef = useRef<[number, number, number] | null>(null);
  const reportMeasureHover = (event: ThreeEvent<PointerEvent>) => {
    const isConfirm = event.type === "click" || event.type === "pointerdown";
    if (props.anchorTargetMode && props.onAnchorCursor) {
      const height = props.anchorHeight ?? 0, free = event.ray.intersectPlane(new Plane(UP, -height), new Vector3());
      if (free) props.onAnchorCursor([free.x, height, free.z]);
    }
    if ((!props.measureMode && !props.movePickMode && !props.moveTargetMode && !props.anchorPickMode) || !props.onMeasureHover) return;
    const pointerX = (event.pointer.x + 1) * size.width / 2, pointerY = (1 - event.pointer.y) * size.height / 2;
    const cameraPosition = camera.getWorldPosition(new Vector3());
    type Candidate = { point: [number, number, number]; depth: number; screenDistance: number; kind: "point" | "edge"; edge?: { a: [number, number, number]; b: [number, number, number] } | undefined };
    const candidates = new Map<string, Candidate>();
    const SNAP_RADIUS = isConfirm ? 9999 : 180; // hover snaps within radius; click confirms nearest point
    const addCorner = (point: Vector3, kind: "point" | "edge" = "point", edge?: { a: [number, number, number]; b: [number, number, number] } | undefined) => {
      const projected = point.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return;
      const x = (projected.x + 1) * size.width / 2, y = (1 - projected.y) * size.height / 2;
      const screenDistance = Math.hypot(x - pointerX, y - pointerY);
      if (screenDistance > SNAP_RADIUS) return;
      const effective = screenDistance + (kind === "edge" ? 14 : 0); // corners/end/midpoints are primary attachment
      const coordinates = point.toArray() as [number, number, number], key = coordinates.map((value) => Math.round(value * 1000)).join(",");
      const depth = cameraPosition.distanceTo(point), current = candidates.get(key);
      const currentEffective = current ? (current.screenDistance + (current.kind === "edge" ? 14 : 0)) : Infinity;
      if (!current || effective < currentEffective || (effective === currentEffective && depth < current.depth)) candidates.set(key, { point: coordinates, depth, screenDistance, kind, ...(edge ? { edge } : {}) });
    };
    if (props.moveTargetMode && props.onMoveCursor) {
      const height = props.moveHeight ?? 0, free = event.ray.intersectPlane(new Plane(UP, -height), new Vector3());
      if (free) props.onMoveCursor([Math.min((b.x + b.width + 3000) / 1000, Math.max((b.x - 3000) / 1000, free.x)), height, Math.min((b.y + b.height + 3000) / 1000, Math.max((b.y - 3000) / 1000, free.z))]);
    }
    const pick = !!props.movePickMode || !!props.anchorPickMode;
    const isolatedOnly = !!(props.isolatedItemId || (props.anchorPickMode && props.anchorFocusId));
    if (!isolatedOnly && (pick || props.moveTargetMode)) for (const point of props.moveTargetPoints ?? []) addCorner(new Vector3(...point));
    if (props.anchorPickMode && props.anchorFocusId) {
      const plate = scene.plates.find((p) => p.id === props.anchorFocusId);
      if (plate) {
        const heights = [plate.z, plate.z + plate.height / 2, plate.z + plate.height];
        for (const pt of plateOutline(plate.path, plate.depth)) for (const y of heights) addCorner(new Vector3(pt.x / 1000, y / 1000, pt.y / 1000));
        for (let i = 1; i < plate.path.length; i++) { const a = plate.path[i - 1]!, c = plate.path[i]!; for (const y of heights) addCorner(new Vector3((a.x + c.x) / 2000, y / 1000, (a.y + c.y) / 2000)); }
      } else {
        const decor = scene.decor.find((d) => d.id === props.anchorFocusId);
        if (decor) {
          const hgt = (decorEntry(decor.kind)?.height ?? 0.6) * 1000 * decor.scale, hw = 220 * decor.scale;
          for (const xx of [decor.x - hw, decor.x + hw]) for (const yy of [decor.z, decor.z + hgt / 2, decor.z + hgt]) for (const zz of [decor.y - hw, decor.y + hw]) addCorner(new Vector3(xx / 1000, yy / 1000, zz / 1000));
          addCorner(new Vector3(decor.x / 1000, decor.z / 1000, decor.y / 1000));
        }
      }
    }
    const layoutCorners = room.walls.length >= 3 ? room.walls.flatMap((wall) => [wall.a, wall.b]) : [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
    if (!isolatedOnly) {
      for (const corner of layoutCorners) for (const height of [0, room.height / 1000]) addCorner(new Vector3(corner.x / 1000, height, corner.y / 1000));
      for (let i = 0; i < room.walls.length; i++) { const w = room.walls[i]!; for (const hgt of [0, room.height / 1000]) addCorner(new Vector3((w.a.x + w.b.x) / 2000, hgt, (w.a.y + w.b.y) / 2000)); }
    }
    // Global scene snap points (works even when pointer is not over a cabinet mesh).
    const addBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY = 0, includeMid = false) => {
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const toLocal = (wx: number, wy: number, wz: number) => { const dx = wx - cx, dy = wy - cy, dz = wz - cz; return [dx * cos - dz * sin, dy, dx * sin + dz * cos] as [number, number, number]; };
      const camLocal = toLocal(cameraPosition.x, cameraPosition.y, cameraPosition.z);
      const frontFacing = (p: [number, number, number]) => {
        if (!isolatedOnly) return true;
        const [lx, ly, lz] = toLocal(p[0], p[1], p[2]);
        // keep points on faces oriented toward the camera (or very near silhouette)
        const nx = Math.abs(lx) > sx * 0.49 ? Math.sign(lx) : 0;
        const ny = Math.abs(ly) > sy * 0.49 ? Math.sign(ly) : 0;
        const nz = Math.abs(lz) > sz * 0.49 ? Math.sign(lz) : 0;
        const score = (nx ? nx * (camLocal[0] - lx) : 0) + (ny ? ny * (camLocal[1] - ly) : 0) + (nz ? nz * (camLocal[2] - lz) : 0);
        return score >= -0.05;
      };
      const pts: [number, number, number][] = [];
      for (const dx of [-sx / 2, sx / 2]) for (const dy of [-sy / 2, sy / 2]) for (const dz of [-sz / 2, sz / 2]) pts.push([cx + dx * cos + dz * sin, cy + dy, cz - dx * sin + dz * cos]);
      for (const p of pts) if (frontFacing(p)) addCorner(new Vector3(p[0], p[1], p[2]));
      if (includeMid) {
        const mids: [number, number, number][] = [[cx - (sx/2)*cos, cy, cz + (sx/2)*sin],[cx + (sx/2)*cos, cy, cz - (sx/2)*sin],[cx, cy - sy/2, cz],[cx, cy + sy/2, cz],[cx + (sz/2)*sin, cy, cz + (sz/2)*cos],[cx - (sz/2)*sin, cy, cz - (sz/2)*cos]];
        for (const p of mids) if (frontFacing(p)) addCorner(new Vector3(p[0], p[1], p[2]));
      }
    };
    const itemAllowed = (id: string) => (!props.isolatedItemId || props.isolatedItemId === id) && id !== props.excludeSnapItemId;
    if (!isolatedOnly && !(props.anchorPickMode && props.anchorFocusId)) for (const item of scene.items) {
      if (item.roomId !== room.id || item.hidden || !itemAllowed(item.id)) continue;
      const cx = (item.x + item.w / 2) / 1000, cy = (item.z + item.h / 2) / 1000, cz = (item.y + item.d / 2) / 1000;
      addBox(cx, cy, cz, item.w / 1000, item.h / 1000, item.d / 1000, item.rotation * Math.PI / 180, true);
    }
    // Use actual displayed part panel meshes (endpoints + edge midpoints + ribbon edges) so side-approach works.
    if (isolatedOnly || props.measureMode || props.movePickMode || props.moveTargetMode) {
      const focus = isolatedOnly ? (props.anchorFocusId ?? props.isolatedItemId) : null;
      threeScene.traverse((obj) => {
        if (!(obj instanceof Mesh) || !obj.geometry || obj.userData["helper"]) return;
        let ownerId: string | null = null; let parent: any = obj.parent;
        while (parent) { if (parent.userData?.["placedItemId"]) { ownerId = String(parent.userData["placedItemId"]); break; } parent = parent.parent; }
        if (!ownerId) return;
        if (focus && ownerId !== focus) return;
        if (!focus && (props.excludeSnapItemId === ownerId || !itemAllowed(ownerId))) return;
        const geometry = obj.geometry as BufferGeometry;
        if (/^(Sphere|Cylinder|Cone|Torus|Capsule|Shape)Geometry$/.test(geometry.type)) return;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox; if (!box) return;
        for (let corner = 0; corner < 8; corner++) addCorner(obj.localToWorld(new Vector3(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z)));
        for (let axis = 0; axis < 3; axis++) for (let side = 0; side < 4; side++) {
          const low = box.min.toArray(), high = box.max.toArray(), v: [number, number, number] = [0, 0, 0]; let bit = 0;
          for (let k = 0; k < 3; k++) v[k] = k === axis ? ((low[k] ?? 0) + (high[k] ?? 0)) / 2 : ((side >> bit++) & 1 ? high[k] : low[k]) ?? 0;
          addCorner(obj.localToWorld(new Vector3(...v)));
        }
        const boxCorner = (mask: number) => obj.localToWorld(new Vector3(mask & 1 ? box.max.x : box.min.x, mask & 2 ? box.max.y : box.min.y, mask & 4 ? box.max.z : box.min.z));
        const edgePairs: [number, number][] = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
        for (const [aMask, bMask] of edgePairs) {
          const a = boxCorner(aMask), c = boxCorner(bMask);
          const pa = a.clone().project(camera), pc = c.clone().project(camera);
          if (pa.z < -1 || pa.z > 1 || pc.z < -1 || pc.z > 1) continue;
          const ax = (pa.x + 1) * size.width / 2, ay = (1 - pa.y) * size.height / 2;
          const cx = (pc.x + 1) * size.width / 2, cy = (1 - pc.y) * size.height / 2;
          const dx = cx - ax, dy = cy - ay, len2 = dx * dx + dy * dy;
          if (len2 < 1) continue;
          const t = Math.max(0, Math.min(1, ((pointerX - ax) * dx + (pointerY - ay) * dy) / len2));
          addCorner(new Vector3(a.x + (c.x - a.x) * t, a.y + (c.y - a.y) * t, a.z + (c.z - a.z) * t), "edge", { a: a.toArray() as [number,number,number], b: c.toArray() as [number,number,number] });
        }
      });
    }
    if (!isolatedOnly) for (const plate of scene.plates) {
      if (plate.roomId !== room.id) continue;
      const heights = [plate.z / 1000, (plate.z + plate.height / 2) / 1000, (plate.z + plate.height) / 1000];
      for (const pt of plateOutline(plate.path, plate.depth)) for (const y of heights) addCorner(new Vector3(pt.x / 1000, y, pt.y / 1000));
      for (let i = 1; i < plate.path.length; i++) { const a = plate.path[i - 1]!, c = plate.path[i]!; for (const y of heights) addCorner(new Vector3((a.x + c.x) / 2000, y, (a.y + c.y) / 2000)); }
    }
    // Mesh-based refinement for exact visible geometry (panel corners + edge midpoints).
    for (const hit of event.intersections) {
      if (hit.object.userData["helper"] || !(hit.object instanceof Mesh) || !(hit.object.geometry instanceof BufferGeometry)) continue;
      let ownerId: string | null = null; let parent: any = hit.object.parent;
      while (parent) { if (parent.userData?.["placedItemId"]) { ownerId = String(parent.userData["placedItemId"]); break; } parent = parent.parent; }
      if (isolatedOnly) {
        const focus = props.anchorFocusId ?? props.isolatedItemId;
        if (!focus || ownerId !== focus) continue;
      }
      if (props.excludeSnapItemId && ownerId === props.excludeSnapItemId) continue;
      if (props.platePickMode) { if (!ownerId) continue; }
      const geometry = hit.object.geometry;
      if (/^(Sphere|Cylinder|Cone|Torus|Capsule|Shape)Geometry$/.test(geometry.type)) continue;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox; if (!box) continue;
      // End points and middle points from all panel edges (ribbons).
      for (let corner = 0; corner < 8; corner++) addCorner(hit.object.localToWorld(new Vector3(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z)));
      for (let axis = 0; axis < 3; axis++) for (let side = 0; side < 4; side++) {
        const low = box.min.toArray(), high = box.max.toArray(), v: [number, number, number] = [0, 0, 0]; let bit = 0;
        for (let k = 0; k < 3; k++) v[k] = k === axis ? ((low[k] ?? 0) + (high[k] ?? 0)) / 2 : ((side >> bit++) & 1 ? high[k] : low[k]) ?? 0;
        addCorner(hit.object.localToWorld(new Vector3(...v)));
      }
      // Any point along a ribbon edge (closest screen projection) so cursor can snap/click along the edge.
      const boxCorner = (mask: number) => hit.object.localToWorld(new Vector3(mask & 1 ? box.max.x : box.min.x, mask & 2 ? box.max.y : box.min.y, mask & 4 ? box.max.z : box.min.z));
      const edgePairs: [number, number][] = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
      for (const [aMask, bMask] of edgePairs) {
        const a = boxCorner(aMask), c = boxCorner(bMask);
        const pa = a.clone().project(camera), pc = c.clone().project(camera);
        if (pa.z < -1 || pa.z > 1 || pc.z < -1 || pc.z > 1) continue;
        const ax = (pa.x + 1) * size.width / 2, ay = (1 - pa.y) * size.height / 2;
        const cx = (pc.x + 1) * size.width / 2, cy = (1 - pc.y) * size.height / 2;
        const dx = cx - ax, dy = cy - ay, len2 = dx * dx + dy * dy;
        if (len2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((pointerX - ax) * dx + (pointerY - ay) * dy) / len2));
        const wx = a.x + (c.x - a.x) * t, wy = a.y + (c.y - a.y) * t, wz = a.z + (c.z - a.z) * t;
        addCorner(new Vector3(wx, wy, wz));
      }
    }
    const rankedRaw = rankPickCandidates([...candidates.values()] as any, SNAP_RADIUS).slice(0, 16) as Array<{ point: [number, number, number]; kind?: "point" | "edge"; edge?: { a: [number, number, number]; b: [number, number, number] } }>;
    const ranked = rankedRaw.map(({ point }) => point);
    const kinds = rankedRaw.map(({ kind }) => kind ?? "point");
    const edges = rankedRaw.map(({ edge }) => edge);
    lastSnapRef.current = ranked[0] ?? null;
    (props.onMeasureHover as any)(ranked, [pointerX, pointerY], kinds, edges);
    return ranked[0] ?? null;
  };
  return <>
    <color attach="background" args={[palette.sky]} />
    <group onPointerMove={reportMeasureHover} onPointerDown={reportMeasureHover as unknown as (e: ThreeEvent<PointerEvent>) => void} onClick={(event: ThreeEvent<MouseEvent>) => { const snapped = reportMeasureHover(event as unknown as ThreeEvent<PointerEvent>) ?? lastSnapRef.current; if (props.anchorTargetMode) { if (event.delta < 5) props.onAnchorTargetPoint?.(); return; } if (props.moveTargetMode) { event.stopPropagation(); if (event.delta < 5) props.onMoveTargetPoint?.(); return; } if (props.anchorPickMode) { event.stopPropagation(); if (snapped) props.onAnchorGrabPoint?.(snapped); return; } if (props.movePickMode) { event.stopPropagation(); if (snapped) props.onMoveGrabPoint?.(snapped); return; } if (props.measureMode) { event.stopPropagation(); props.onMeasurePoint?.(snapped ?? (event.point.toArray() as [number, number, number])); } }}>
    {(props.measureMode || props.movePickMode || props.moveTargetMode || props.anchorPickMode || props.anchorTargetMode) && <mesh rotation-x={-Math.PI / 2} position={[center[0], 0.001, center[2]]} userData={{ helper: true }} onPointerMove={reportMeasureHover} onPointerDown={reportMeasureHover as unknown as (e: ThreeEvent<PointerEvent>) => void} onClick={(event: ThreeEvent<MouseEvent>) => { const snapped = reportMeasureHover(event as unknown as ThreeEvent<PointerEvent>) ?? lastSnapRef.current; if (props.anchorTargetMode) { if (event.delta < 5) props.onAnchorTargetPoint?.(); return; } if (props.moveTargetMode) { event.stopPropagation(); if (event.delta < 5) props.onMoveTargetPoint?.(); return; } if (props.anchorPickMode) { event.stopPropagation(); if (snapped) props.onAnchorGrabPoint?.(snapped); return; } if (props.movePickMode) { event.stopPropagation(); if (snapped) props.onMoveGrabPoint?.(snapped); return; } if (props.measureMode) { event.stopPropagation(); props.onMeasurePoint?.(snapped ?? (event.point.toArray() as [number, number, number])); } }}>
      <planeGeometry args={[Math.max(80, b.width / 1000 + 40), Math.max(80, b.height / 1000 + 40)]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>}
    {/* The surroundings exist only behind window glass: each view is drawn where its windows are visible. */}
    {!props.isolatedItemId && views.map((v, i) => <Outlook key={v} view={v} stencil={i + 1} primary={i === 0} center={center} fallback={sky} />)}
    {solidMode ? <>
      <ambientLight intensity={0.85} />
      <hemisphereLight args={["#ffffff", "#d8d8d8", 0.35]} />
      <directionalLight position={[center[0] + 4, 8, center[2] + 4]} target-position={center} intensity={0.9} color="#ffffff" />
    </> : <>
      <ambientLight intensity={outside.hdr ? (evening ? 0.12 : closed ? 0.3 : 0.2) : evening ? 0.28 : closed ? 0.7 : 0.5} />
      <hemisphereLight args={[palette.sky, appearance.floorColor, outside.hdr ? (evening ? 0.15 : 0.3) : evening ? 0.3 : 0.6]} />
      <directionalLight position={[center[0] + 6 * Math.cos(angle), evening ? 2.2 : 5, center[2] + 6 * Math.sin(angle)]} target-position={center} intensity={(evening ? 0.6 : 3) * appearance.intensity} color={evening ? "#ffb27a" : palette.light} castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={0.5} shadow-camera-far={30} shadow-bias={-0.00025} shadow-normalBias={0.02} shadow-radius={6} />
      <directionalLight position={[center[0] - 6 * Math.cos(angle), 3.5, center[2] - 6 * Math.sin(angle)]} target-position={center} intensity={0.35 * appearance.intensity} color={palette.sky} />
      {outside.hdr ? <SceneAssetErrorBoundary key={outside.hdr} fallback={proceduralEnvironment}><Suspense fallback={null}><Environment files={outside.hdr} environmentIntensity={(evening ? 0.6 : studio ? 1.0 : 0.85) * Math.min(2, appearance.intensity)} /></Suspense></SceneAssetErrorBoundary> : tx(proceduralEnvironment)}
    </>}
    {!props.isolatedItemId && !backdrop && <mesh rotation-x={-Math.PI / 2} position={[center[0], -0.02, center[2]]} receiveShadow raycast={() => null}><circleGeometry args={[40, 48]} />{studio ? <meshStandardMaterial color={palette.wall} roughness={1} /> : <meshStandardMaterial map={lawn} roughness={1} />}</mesh>}
    {!props.isolatedItemId && <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={(e: ThreeEvent<MouseEvent>) => { if (!props.measureMode) return; e.stopPropagation(); props.onMeasurePoint?.(e.point.toArray() as [number, number, number]); }}><shapeGeometry args={[shape]} />{wireframeMode ? <meshBasicMaterial color="#2dd4bf" wireframe /> : floorPhoto
      ? <meshPhysicalMaterial key={`photo-${appearance.floor}`} color={(FLOOR_USE_PHOTO_ALBEDO[appearance.floor] ?? false) ? "#ffffff" : appearance.floorColor} map={(FLOOR_USE_PHOTO_ALBEDO[appearance.floor] ?? false) ? floorPhoto.map : floor} normalMap={floorPhoto.normalMap} normalScale={[0.9, 0.9]} roughnessMap={floorPhoto.roughnessMap} roughness={FLOOR_GLOSS[appearance.floor]} envMapIntensity={appearance.floor === "marble" ? 1.35 : appearance.floor === "terrazzo" || appearance.floor === "microcement" || appearance.floor === "limestone" ? 1.05 : 0.9} clearcoat={floorCoat[0] ?? 0.15} clearcoatRoughness={floorCoat[1] ?? 0.35} />
      : <meshPhysicalMaterial key="drawn" color={appearance.floorColor} map={floor} bumpMap={floorLook[1] ? floor : null} bumpScale={(floorLook[1] ?? 0) * 0.9} roughness={floorLook[0] ?? 0.5} envMapIntensity={appearance.floor === "marble" || appearance.floor === "terrazzo" ? 1.15 : 0.85} clearcoat={floorCoat[0] ?? 0.15} clearcoatRoughness={floorCoat[1] ?? 0.35} />}</mesh>}
    {!props.isolatedItemId && appearance.ceiling && <mesh rotation-x={-Math.PI / 2} position={[0, ceiling, 0]} castShadow={closed} raycast={() => null}><shapeGeometry args={[shape]} />{wireframeMode ? <meshBasicMaterial color="#e2e8f0" wireframe side={BackSide} /> : <meshStandardMaterial color="#fbfaf7" roughness={0.95} side={BackSide} />}</mesh>}
    {!props.isolatedItemId && appearance.ceiling && appearance.spots && spots.map(([x, z], i) => <group key={i} position={[x, ceiling - 0.004, z]}>
      <mesh rotation-x={Math.PI / 2} raycast={() => null}><ringGeometry args={[0.04, 0.055, 24]} /><meshStandardMaterial color="#e9e8e4" metalness={0.6} roughness={0.3} /></mesh>
      <mesh rotation-x={Math.PI / 2} raycast={() => null}><circleGeometry args={[0.04, 24]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={evening ? 9 : 4} /></mesh>
      {i % lit === 0 && <pointLight position={[0, -0.1, 0]} color={palette.light} intensity={(evening ? 5 : closed ? 3 : 1.5) * appearance.intensity} distance={6} decay={2} />}
    </group>)}
    {!props.isolatedItemId && <Walls room={room} scene={scene} palette={palette} wireframeMode={wireframeMode} parallelView={props.parallelView} viewRef={(view) => views.indexOf(resolve(view)) + 1} />}
    {scene.items.filter((i) => i.roomId === room.id && !i.hidden && !props.anchorFocusId && (!props.isolatedItemId || i.id === props.isolatedItemId)).map((item) => <Cabinet key={item.id} {...props} wireframeMode={wireframeMode} item={item} />)}
    {!props.isolatedItemId && scene.decor.filter((d) => d.roomId === room.id && (!props.anchorFocusId || d.id === props.anchorFocusId)).map((decor) => <Decoration key={decor.id} {...props} decor={decor} />)}
    {!props.isolatedItemId && ((scene as any).elements ?? []).filter((el: any) => el.roomId === room.id && (!props.anchorFocusId || el.id === props.anchorFocusId)).map((el: any) => <RoomElement3D key={el.id} {...props} el={el} />)}
    {(props.measureMode || props.movePickMode || props.moveTargetMode || props.anchorPickMode) && props.measureHoverPoints?.map((point, index) => index === (props.measureDepthIndex ?? 0) ? <MeasureMarker key={`measure-hover-${index}`} point={point} color={(props.measureHoverKinds?.[index] ?? "point") === "edge" ? "#38bdf8" : "#ef4444"} pixels={10} /> : null)}
    {!props.isolatedItemId && scene.plates.filter((p) => p.roomId === room.id && (!props.anchorFocusId || p.id === props.anchorFocusId)).map((plate) => {
      const plateSelected = props.selected.includes(plate.id), centroid = plate.path.reduce((a, p) => ({ x: a.x + p.x / plate.path.length, y: a.y + p.y / plate.path.length }), { x: 0, y: 0 });
      return <group key={plate.id}>
        <RoomPlateMesh plate={plate} selected={plateSelected} onSelect={props.editable && !props.platePickMode && !props.moveTargetMode && !props.anchorTargetMode ? (id) => props.onSelect(id) : undefined} onAnchorGrabPoint={props.anchorPickMode ? props.onAnchorGrabPoint : undefined} />
        {plateSelected && props.editable && !props.platePickMode && !props.anchorTargetMode && !props.moveTargetMode && <Html position={[centroid.x / 1000, (plate.z + plate.height) / 1000 + 0.05, centroid.y / 1000]} center zIndexRange={[30, 0]}><div className="flex items-center gap-1 rounded-xl border border-border/70 bg-background/95 p-1 shadow-xl backdrop-blur" onPointerDown={(event) => event.stopPropagation()}>
          <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Re-attach anchor / move")} aria-label={tr("Re-attach anchor / move")} onClick={(event) => { event.stopPropagation(); props.onMovePlate?.(plate.id); }}><Move className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Show properties")} aria-label={tr("Show properties")} onClick={(event) => { event.stopPropagation(); props.onShowProperties?.(); }}><SlidersHorizontal className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-8 text-destructive" title={tr("Delete plate")} aria-label={tr("Delete plate")} onClick={(event) => { event.stopPropagation(); props.onDeletePlate?.(plate.id); }}><Trash2 className="size-4" /></Button>
        </div></Html>}
      </group>;
    })}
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
    {(props.moveTargetMode || props.movePickMode || props.anchorPickMode) && props.moveGuide && <group userData={{ helper: true }}>
      <Line points={[props.moveGuide.a, props.moveGuide.b]} color="#ea580c" lineWidth={4} depthTest={false} renderOrder={28} raycast={() => null} />
      <MeasureMarker point={props.moveGuide.corner} color="#ea580c" pixels={18} />
      <MeasureLine a={props.moveGuide.corner} b={props.moveGuide.point} live />
      <MeasureMarker point={props.moveGuide.point} color="#f97316" pixels={10} />
    </group>}
    {props.measurePoints?.map((point, index) => <MeasureMarker key={`measure-point-${index}`} point={point} color={index === 0 ? "#f97316" : "#06b6d4"} pixels={12} />)}
    {props.measureMode && props.measurements?.map((m, index) => <MeasureLine key={`measure-${index}`} a={m[0]} b={m[1]} />)}
    {props.measureMode && props.measurePoints?.[0] && props.measureHoverPoints?.[props.measureDepthIndex ?? 0] && <MeasureLine a={props.measurePoints[0]} b={props.measureHoverPoints[props.measureDepthIndex ?? 0]!} live />}
    {!props.isolatedItemId && room.features.filter((f) => ["column", "obstacle"].includes(f.kind)).map((f) => <mesh key={f.id} position={[(f.x + f.width / 2) / 1000, (f.height || room.height) / 2000, (f.y + f.depth / 2) / 1000]} rotation-y={-f.rotation * Math.PI / 180} castShadow receiveShadow><boxGeometry args={[f.width / 1000, (f.height || room.height) / 1000, f.depth / 1000]} />{wireframeMode ? <meshBasicMaterial color="#fb7185" wireframe /> : <meshStandardMaterial color={appearance.wallColor} />}</mesh>)}
    </group>
  </>;
}
