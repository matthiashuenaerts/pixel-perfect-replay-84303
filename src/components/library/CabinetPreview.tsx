import { CameraWheelZoom } from "@/components/projects/CameraWheelZoom";
import { tr, tx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Edges, Html, Line, OrbitControls, OrthographicCamera, PerspectiveCamera, TransformControls } from "@react-three/drei";
import { DoubleSide, FrontSide, Plane, Vector3, type Group, type Object3D } from "three";
import type { Built, Mover, Part, Role } from "@/lib/planner/cabinet";
import { snapPoint, type PartPatch, type V3 } from "@/lib/planner/cabinet-edit";

/** Standalone 3D workbench for one cabinet: draws `buildCabinet` output and reports edits; it never changes geometry itself. */
export type Tool = "select" | "move" | "size" | "rotate" | "measure" | "shelf" | "divider";
export type ViewName = "iso" | "front" | "back" | "left" | "right" | "top";
export type Measure = { a: V3; b: V3 };
export type PreviewProps = {
  built: Built; dims: { w: number; h: number; d: number };
  /** Colour per role from the chosen materials. */
  colors: Partial<Record<Role, string>>;
  /** Ids of opened doors and drawers. */
  open: string[]; onToggle: (id: string) => void;
  /** See-through panels so connections and fittings stand out. */
  xray: boolean; explode: number; onHover: (name: string | null) => void;
  tool: Tool; selected: string | null; onSelect: (id: string | null) => void;
  /** A part was dragged, resized or turned with the handles (millimetres, radians). */
  onPart: (id: string, patch: PartPatch) => void;
  /** Grid step for dragging (mm). */
  step: number;
  /** Cut the cabinet open along an axis; `at` runs 0–1 over the cabinet size. */
  cut: { axis: "x" | "y" | "z" | null; at: number };
  view: { name: ViewName; n: number }; ortho: boolean; showDims: boolean;
  /** Show only the selected part solid. */
  focus: boolean;
  measures: Measure[]; onMeasure: (m: Measure) => void;
  /** A click with an "add" tool, in cabinet millimetres. */
  onPlace: (kind: "shelf" | "divider", point: V3) => void;
  /** Small action bar shown at the selected part. */
  bar?: React.ReactNode;
  /** Makes the main dimensions editable: drag the dot at the end of a dimension line or type the number. */
  onDims?: (patch: { w?: number; h?: number; d?: number }) => void;
};
const BASE: Record<Role, string> = {
  carcass: "#e9e4da", interior: "#f1ede5", shelf: "#f1ede5", back: "#dcd5c7", plinth: "#8d877c", front: "#b9b1a5", glass: "#bfe0ea", drawer: "#6d7073", handle: "#2b2b2b", metal: "#b8bcc0",
  wire: "#c9cdd1", appliance: "#1c1c1e", steel: "#c5c8cb", wood: "#c89b5e", white: "#f5f5f2", dark: "#2a2a2a", bottle: "#4d6b3c",
};
const SELECT = "#2563eb";
const isFitting = (p: Part) => p.id.startsWith("cx-") || p.id.includes("-hinge") || p.role === "handle";
const accent = (p: Part) => (p.role === "wood" ? "#e07b1a" : p.role === "dark" ? "#7c3aed" : "#2563eb");

type Shared = {
  center: V3; explode: number; colors: PreviewProps["colors"]; xray: boolean; onHover: PreviewProps["onHover"]; tool: Tool; selected: string | null; focus: boolean; planes: Plane[];
  onPick: (part: Part, e: ThreeEvent<MouseEvent>, loose: boolean) => void; onTarget: (o: Object3D | null) => void;
};
function PartView({ part, loose, s }: { part: Part; loose: boolean; s: Shared }) {
  const fitting = isFitting(part), picked = s.selected === part.id, ghost = (s.xray && !fitting) || (s.focus && !!s.selected && !picked), glass = part.role === "glass";
  const pos = [0, 1, 2].map((i) => ((part.pos[i] ?? 0) + ((part.pos[i] ?? 0) - (s.center[i] ?? 0)) * s.explode) / 1000) as V3;
  const color = fitting && (s.xray || part.id.startsWith("cx-")) ? accent(part) : part.color ?? part.tint ?? s.colors[part.role] ?? BASE[part.role];
  const metal = part.role === "metal" || part.role === "handle" || part.role === "steel" || part.role === "wire";
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); s.onHover(`${part.name} · ${part.size.map((v) => Math.round(v)).join(" × ")} mm`); };
  return <group position={pos} rotation-y={part.ry ?? 0} ref={picked ? s.onTarget : null}>
    <mesh rotation={part.shape === "cyl" ? (part.axis === "x" ? [0, 0, Math.PI / 2] : part.axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0]) : [0, 0, 0]} onPointerOver={over} onPointerOut={() => s.onHover(null)} onClick={(e) => s.onPick(part, e, loose)} renderOrder={fitting || picked ? 2 : 1}>
      {part.shape === "cyl" ? <cylinderGeometry args={[part.size[0] / 2000, part.size[0] / 2000, part.size[1] / 1000, 20]} /> : <boxGeometry args={[Math.max(0.001, part.size[0] / 1000), Math.max(0.001, part.size[1] / 1000), Math.max(0.001, part.size[2] / 1000)]} />}
      <meshStandardMaterial color={color} emissive={picked ? SELECT : "#000000"} emissiveIntensity={picked ? 0.35 : 0} roughness={metal ? 0.35 : 0.7} metalness={metal ? 0.7 : 0} transparent={ghost || glass} opacity={ghost ? (s.focus && !s.xray ? 0.08 : 0.16) : glass ? 0.35 : 1} depthWrite={!ghost && !glass}
        clippingPlanes={s.planes} side={s.planes.length ? DoubleSide : FrontSide} />
      {part.shape === "box" && (picked || !fitting) && <Edges threshold={20} color={picked ? SELECT : ghost ? "#475569" : "#3f3a33"} lineWidth={picked ? 2.5 : 1} />}
    </mesh>
  </group>;
}
function MoverView({ mover, open, top, s, onToggle }: { mover: Mover; open: boolean; top: boolean; s: Shared; onToggle: PreviewProps["onToggle"] }) {
  const ref = useRef<Group>(null), t = useRef(open ? 1 : 0), m = mover.motion;
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    const target = open ? 1 : 0, gap = target - t.current;
    if (Math.abs(gap) > 0.0008) t.current += gap * (1 - Math.exp(-Math.min(0.1, dt) * (open ? 5.5 : mover.soft ? 3 : 7))); else t.current = target;
    const k = t.current;
    if (m.type === "hinge") { const a = ((m.angle * Math.PI) / 180) * k; if (m.axis === "y") g.rotation.y = a; else g.rotation.x = a; }
    else g.position.set((m.by[0] / 1000) * k, (m.by[1] / 1000) * k, (m.by[2] / 1000) * k);
  });
  const click = top ? { onDoubleClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (s.tool === "select") onToggle(mover.id); } } : {};
  const content = <>
    {mover.parts.map((p) => <PartView key={p.id} part={p} loose={open} s={s} />)}
    {mover.children.map((c) => <MoverView key={c.id} mover={c} open={open} top={false} s={s} onToggle={onToggle} />)}
  </>;
  if (m.type === "slide") return <group ref={ref} {...click}>{tx(content)}</group>;
  const pivot: V3 = [m.pivot[0] / 1000, m.pivot[1] / 1000, m.pivot[2] / 1000];
  return <group position={pivot} {...click}><group ref={ref}><group position={[-pivot[0], -pivot[1], -pivot[2]]}>{tx(content)}</group></group></group>;
}

/** Puts the camera on a named view and keeps the orbit centre on the cabinet. */
function ViewRig({ view, reach, ortho }: { view: PreviewProps["view"]; reach: number; ortho: boolean }) {
  const camera = useThree((st) => st.camera), controls = useThree((st) => st.controls) as unknown as { target: Vector3; update: () => void } | null;
  useEffect(() => {
    const r = reach * 2.4, at: Record<ViewName, V3> = { iso: [reach * 1.25, reach * 0.75, reach * 1.9], front: [0, 0, r], back: [0, 0, -r], left: [-r, 0, 0], right: [r, 0, 0], top: [0, r, 0.001] };
    camera.position.set(...at[view.name]); camera.lookAt(0, 0, 0);
    if (controls) { controls.target.set(0, 0, 0); controls.update(); }
  }, [view.n, view.name, ortho, camera, controls, reach]);
  return null;
}
const mm = (v: V3, c: V3): V3 => [(v[0] - c[0]) / 1000, (v[1] - c[1]) / 1000, (v[2] - c[2]) / 1000];
function Tag({ at, children, tone = "#111827" }: { at: V3; children: React.ReactNode; tone?: string }) {
  return <Html position={at} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}><span style={{ background: tone, color: "#fff", font: "600 11px/1.2 ui-sans-serif, system-ui", padding: "2px 6px", borderRadius: 4, whiteSpace: "nowrap" }}>{children}</span></Html>;
}
function MeasureView({ m, center }: { m: Measure; center: V3 }) {
  const a = mm(m.a, center), b = mm(m.b, center), d = [m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]], len = Math.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
  const parts = [["B", d[0]], ["H", d[1]], ["D", d[2]]].filter(([, v]) => Math.abs(Number(v)) > 0.5).map(([k, v]) => `${k} ${Math.round(Math.abs(Number(v)))}`);
  return <>
    <Line points={[a, b]} color="#dc2626" lineWidth={2} depthTest={false} renderOrder={5} />
    {[a, b].map((p, i) => <mesh key={i} position={p} renderOrder={5}><sphereGeometry args={[0.006, 12, 12]} /><meshBasicMaterial color="#dc2626" depthTest={false} /></mesh>)}
    <Tag at={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} tone="#dc2626">{Math.round(len * 10) / 10} {tr("mm")}{parts.length > 1 ? ` · ${parts.join(" · ")}` : ""}</Tag>
  </>;
}
type Axis = 0 | 1 | 2;
/** A dot that is dragged along one axis; reports the distance in millimetres from where the drag started. */
function DragDot({ at, axis, onDelta, onEnd }: { at: V3; axis: Axis; onDelta: (mm: number) => void; onEnd: () => void }) {
  const controls = useThree((st) => st.controls) as unknown as { enabled: boolean } | null, start = useRef<Vector3 | null>(null), [hot, setHot] = useState(false);
  const dir = useMemo(() => new Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0), [axis]);
  const along = (e: ThreeEvent<PointerEvent>) => {
    const o = start.current; if (!o) return 0;
    const w0 = o.clone().sub(e.ray.origin), b = dir.dot(e.ray.direction), d = dir.dot(w0), f = e.ray.direction.dot(w0), den = 1 - b * b;
    return den < 1e-4 ? 0 : (b * f - d) / den;
  };
  const stop = (e: ThreeEvent<PointerEvent>) => { if (!start.current) return; e.stopPropagation(); (e.target as Element).releasePointerCapture?.(e.pointerId); start.current = null; if (controls) controls.enabled = true; onEnd(); };
  return <mesh position={at} renderOrder={6} onPointerOver={(e) => { e.stopPropagation(); setHot(true); }} onPointerOut={() => setHot(false)}
    onPointerDown={(e) => { e.stopPropagation(); start.current = new Vector3(...at); (e.target as Element).setPointerCapture?.(e.pointerId); if (controls) controls.enabled = false; }}
    onPointerMove={(e) => { if (start.current) { e.stopPropagation(); onDelta(Math.round(along(e) * 1000)); } }} onPointerUp={stop} onPointerCancel={stop}>
    <sphereGeometry args={[hot ? 0.022 : 0.017, 16, 16]} /><meshBasicMaterial color={SELECT} depthTest={false} />
  </mesh>;
}
function Dimensions({ dims, center, onDims }: { dims: PreviewProps["dims"]; center: V3; onDims?: PreviewProps["onDims"] }) {
  const o = 70, { w, h, d } = dims, [drag, setDrag] = useState<{ key: "w" | "h" | "d"; by: number } | null>(null), live = useRef(drag);
  live.current = drag;
  const lines: { key: "w" | "h" | "d"; a: V3; b: V3; text: string; axis: Axis; size: number; min: number; max: number }[] = [
    { key: "w", a: [0, -o, d + o], b: [w, -o, d + o], text: "B", axis: 0, size: w, min: 100, max: 3000 }, { key: "h", a: [-o, 0, d + o], b: [-o, h, d + o], text: "H", axis: 1, size: h, min: 100, max: 3000 },
    { key: "d", a: [w + o, -o, 0], b: [w + o, -o, d], text: "D", axis: 2, size: d, min: 100, max: 1200 },
  ];
  return <>{lines.map((l) => {
    const by = drag?.key === l.key ? drag.by : 0, end: V3 = [l.b[0] + (l.axis === 0 ? by : 0), l.b[1] + (l.axis === 1 ? by : 0), l.b[2] + (l.axis === 2 ? by : 0)], p = mm(l.a, center), q = mm(end, center), fixed = mm(l.b, center);
    const value = Math.max(l.min, Math.min(l.max, Math.round((l.size + by) / 5) * 5)), mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    return <group key={l.key}>
      <Line points={[p, q]} color={by ? SELECT : "#111827"} lineWidth={1.5} />
      {onDims ? <>
        {by ? <Tag at={mid} tone={SELECT}>{l.text} {value}</Tag> : <Html position={mid} center zIndexRange={[20, 0]}>
          <label style={{ display: "flex", alignItems: "center", gap: 3, background: "#111827", color: "#fff", font: "600 11px/1.2 ui-sans-serif, system-ui", padding: "2px 5px", borderRadius: 4 }}>{l.text}
            <input type="number" aria-label={l.key === "w" ? "Breedte" : l.key === "h" ? "Hoogte" : "Diepte"} key={l.size} defaultValue={Math.round(l.size)} style={{ width: 46, background: "transparent", color: "#fff", border: 0, outline: "none", font: "inherit" }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }}
              onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v !== Math.round(l.size)) onDims({ [l.key]: Math.max(l.min, Math.min(l.max, v)) }); else e.target.value = String(Math.round(l.size)); }} />
          </label></Html>}
        <DragDot at={by ? q : fixed} axis={l.axis} onDelta={(delta) => setDrag({ key: l.key, by: delta })}
          onEnd={() => { const cur = live.current; setDrag(null); if (cur && cur.key === l.key && cur.by) onDims({ [l.key]: Math.max(l.min, Math.min(l.max, Math.round((l.size + cur.by) / 5) * 5)) }); }} />
      </> : <Tag at={mid}>{l.text} {Math.round(l.size)}</Tag>}
    </group>;
  })}</>;
}

export default function CabinetPreview(p: PreviewProps) {
  const { built, dims, tool, selected, cut } = p;
  const center = useMemo<V3>(() => [dims.w / 2, dims.h / 2, dims.d / 2], [dims.w, dims.h, dims.d]), reach = (Math.max(dims.w, dims.h, dims.d) / 1000) * (1 + p.explode * 0.5);
  const [target, setTarget] = useState<Object3D | null>(null), [from, setFrom] = useState<V3 | null>(null);
  useEffect(() => { if (tool !== "measure") setFrom(null); }, [tool]);
  const planes = useMemo(() => {
    if (!cut.axis) return [];
    const i = cut.axis === "x" ? 0 : cut.axis === "y" ? 1 : 2, n = new Vector3(i === 0 ? -1 : 0, i === 1 ? -1 : 0, i === 2 ? -1 : 0);
    return [new Plane(n, ((cut.at - 0.5) * [dims.w, dims.h, dims.d][i]!) / 1000)];
  }, [cut.axis, cut.at, dims.w, dims.h, dims.d]);
  const local = (e: ThreeEvent<MouseEvent>): V3 => [e.point.x * 1000 + center[0], e.point.y * 1000 + center[1], e.point.z * 1000 + center[2]];
  const onPick = (part: Part, e: ThreeEvent<MouseEvent>, loose: boolean) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    if (tool === "measure") { const at = loose || p.explode > 0 ? local(e) : snapPoint(part, local(e)); if (from) { p.onMeasure({ a: from, b: at }); setFrom(null); } else setFrom(at); return; }
    if (tool === "shelf" || tool === "divider") { p.onPlace(tool, local(e)); return; }
    p.onSelect(part.id);
  };
  const shared: Shared = { center, explode: p.explode, colors: p.colors, xray: p.xray, onHover: p.onHover, tool, selected, focus: p.focus, planes, onPick, onTarget: setTarget };
  const picked = selected ? [...built.parts, ...built.movers.flatMap(function all(m: Mover): Part[] { return [...m.parts, ...m.children.flatMap(all)]; })].find((x) => x.id === selected) : undefined;
  const gizmo = picked && target && (tool === "move" || tool === "rotate" || (tool === "size" && picked.shape === "box"));
  const commit = () => {
    if (!target || !picked) return;
    if (tool === "move") p.onPart(picked.id, { pos: [target.position.x * 1000, target.position.y * 1000, target.position.z * 1000] });
    else if (tool === "rotate") p.onPart(picked.id, { ry: Math.round((target.rotation.y * 180) / Math.PI) * (Math.PI / 180) });
    else if (tool === "size") { const sc = target.scale; p.onPart(picked.id, { size: [Math.abs(picked.size[0] * sc.x), Math.abs(picked.size[1] * sc.y), Math.abs(picked.size[2] * sc.z)] }); target.scale.set(1, 1, 1); }
  };
  return <Canvas dpr={[1, 2]} onCreated={({ gl }) => { gl.localClippingEnabled = true; }} onPointerMissed={() => { p.onHover(null); if (tool === "select") p.onSelect(null); }} style={{ cursor: tool === "measure" || tool === "shelf" || tool === "divider" ? "crosshair" : "default" }}>
    {p.ortho ? <OrthographicCamera makeDefault position={[reach * 1.25, reach * 0.75, reach * 1.9]} zoom={260 / Math.max(0.3, reach)} near={-50} far={100} /> : <PerspectiveCamera makeDefault position={[reach * 1.25, reach * 0.75, reach * 1.9]} fov={32} near={0.001} far={10000} />}
    <color attach="background" args={["#f4f2ee"]} />
    <ambientLight intensity={1.1} />
    <directionalLight position={[3, 5, 4]} intensity={1.7} />
    <directionalLight position={[-4, 2, -3]} intensity={0.6} />
    <group position={[-center[0] / 1000, -center[1] / 1000, -center[2] / 1000]}>
      {built.parts.map((x) => <PartView key={x.id} part={x} loose={false} s={shared} />)}
      {built.movers.map((m) => <MoverView key={m.id} mover={m} open={p.open.includes(m.id)} top onToggle={p.onToggle} s={shared} />)}
    </group>
    {gizmo && <TransformControls object={target} mode={tool === "move" ? "translate" : tool === "rotate" ? "rotate" : "scale"} space={tool === "move" ? "world" : "local"} size={0.8}
      translationSnap={p.step > 0 ? p.step / 1000 : null} rotationSnap={Math.PI / 12} showX={tool !== "rotate"} showZ={tool !== "rotate"} onMouseUp={commit} />}
    {p.showDims && <Dimensions dims={dims} center={center} {...(p.onDims ? { onDims: p.onDims } : {})} />}
    {p.bar && picked && tool === "select" && <Html position={mm([picked.pos[0], picked.pos[1] + picked.size[1] / 2, picked.pos[2] + picked.size[2] / 2], center)} center zIndexRange={[30, 0]}><div style={{ transform: "translateY(-150%)" }} onPointerDown={(e) => e.stopPropagation()}>{p.bar}</div></Html>}
    {p.measures.map((m, i) => <MeasureView key={i} m={m} center={center} />)}
    {from && <mesh position={mm(from, center)} renderOrder={5}><sphereGeometry args={[0.008, 12, 12]} /><meshBasicMaterial color="#dc2626" depthTest={false} /></mesh>}
    <gridHelper args={[6, 60, "#c9c4ba", "#e2ded6"]} position={[0, -dims.h / 2000 - 0.001, 0]} />
    <OrbitControls makeDefault enablePan enableZoom={false} minDistance={0} maxDistance={Infinity} />
    <CameraWheelZoom />
    <ViewRig view={p.view} reach={reach} ortho={p.ortho} />
  </Canvas>;
}
