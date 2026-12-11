import { useRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import type { Group } from "three";
import type { Built, Mover, Part, Role } from "@/lib/planner/cabinet";

/** Standalone 3D view of one cabinet: draws `buildCabinet` output, nothing else. */
export type PreviewProps = {
  built: Built; dims: { w: number; h: number; d: number };
  /** Colour per role from the chosen materials. */
  colors: Partial<Record<Role, string>>;
  /** Ids of opened doors and drawers. */
  open: string[]; onToggle: (id: string) => void;
  /** See-through panels so connections and fittings stand out. */
  xray: boolean; explode: number; onHover: (name: string | null) => void;
};
const BASE: Record<Role, string> = {
  carcass: "#e9e4da", interior: "#f1ede5", shelf: "#f1ede5", back: "#dcd5c7", plinth: "#8d877c", front: "#b9b1a5", glass: "#bfe0ea", drawer: "#6d7073", handle: "#2b2b2b", metal: "#b8bcc0",
  wire: "#c9cdd1", appliance: "#1c1c1e", steel: "#c5c8cb", wood: "#c89b5e", white: "#f5f5f2", dark: "#2a2a2a", bottle: "#4d6b3c",
};
const isFitting = (p: Part) => p.id.startsWith("cx-") || p.id.includes("-hinge") || p.role === "handle";
const accent = (p: Part) => (p.role === "wood" ? "#e07b1a" : p.role === "dark" ? "#7c3aed" : "#2563eb");

function PartView({ part, center, explode, colors, xray, onHover }: { part: Part; center: [number, number, number]; explode: number; colors: PreviewProps["colors"]; xray: boolean; onHover: PreviewProps["onHover"] }) {
  const fitting = isFitting(part), ghost = xray && !fitting, glass = part.role === "glass";
  const pos = [0, 1, 2].map((i) => ((part.pos[i] ?? 0) + ((part.pos[i] ?? 0) - (center[i] ?? 0)) * explode) / 1000) as [number, number, number];
  const color = fitting && (xray || part.id.startsWith("cx-")) ? accent(part) : part.color ?? part.tint ?? colors[part.role] ?? BASE[part.role];
  const metal = part.role === "metal" || part.role === "handle" || part.role === "steel" || part.role === "wire";
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(`${part.name} · ${part.size.map((v) => Math.round(v)).join(" × ")} mm`); };
  return <group position={pos} rotation-y={part.ry ?? 0}>
    <mesh rotation={part.shape === "cyl" ? (part.axis === "x" ? [0, 0, Math.PI / 2] : part.axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0]) : [0, 0, 0]} onPointerOver={over} onPointerOut={() => onHover(null)} renderOrder={fitting ? 2 : 1}>
      {part.shape === "cyl" ? <cylinderGeometry args={[part.size[0] / 2000, part.size[0] / 2000, part.size[1] / 1000, 20]} /> : <boxGeometry args={[Math.max(0.001, part.size[0] / 1000), Math.max(0.001, part.size[1] / 1000), Math.max(0.001, part.size[2] / 1000)]} />}
      <meshStandardMaterial color={color} roughness={metal ? 0.35 : 0.7} metalness={metal ? 0.7 : 0} transparent={ghost || glass} opacity={ghost ? 0.16 : glass ? 0.35 : 1} depthWrite={!ghost && !glass} />
      {part.shape === "box" && !fitting && <Edges threshold={20} color={ghost ? "#475569" : "#3f3a33"} />}
    </mesh>
  </group>;
}
function MoverView({ mover, open, top, ...rest }: { mover: Mover; open: boolean; top: boolean; center: [number, number, number]; explode: number; colors: PreviewProps["colors"]; xray: boolean; onHover: PreviewProps["onHover"]; onToggle: PreviewProps["onToggle"] }) {
  const ref = useRef<Group>(null), t = useRef(open ? 1 : 0), m = mover.motion;
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    const target = open ? 1 : 0, gap = target - t.current;
    if (Math.abs(gap) > 0.0008) t.current += gap * (1 - Math.exp(-Math.min(0.1, dt) * (open ? 5.5 : mover.soft ? 3 : 7))); else t.current = target;
    const k = t.current;
    if (m.type === "hinge") { const a = ((m.angle * Math.PI) / 180) * k; if (m.axis === "y") g.rotation.y = a; else g.rotation.x = a; }
    else g.position.set((m.by[0] / 1000) * k, (m.by[1] / 1000) * k, (m.by[2] / 1000) * k);
  });
  const click = top ? { onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); rest.onToggle(mover.id); } } : {};
  const content = <>
    {mover.parts.map((p) => <PartView key={p.id} part={p} center={rest.center} explode={rest.explode} colors={rest.colors} xray={rest.xray} onHover={rest.onHover} />)}
    {mover.children.map((c) => <MoverView key={c.id} mover={c} open={open} top={false} {...rest} />)}
  </>;
  if (m.type === "slide") return <group ref={ref} {...click}>{content}</group>;
  const pivot: [number, number, number] = [m.pivot[0] / 1000, m.pivot[1] / 1000, m.pivot[2] / 1000];
  return <group position={pivot} {...click}><group ref={ref}><group position={[-pivot[0], -pivot[1], -pivot[2]]}>{content}</group></group></group>;
}

export default function CabinetPreview({ built, dims, colors, open, onToggle, xray, explode, onHover }: PreviewProps) {
  const center: [number, number, number] = [dims.w / 2, dims.h / 2, dims.d / 2], reach = (Math.max(dims.w, dims.h, dims.d) / 1000) * (1 + explode * 0.5);
  const shared = { center, explode, colors, xray, onHover };
  return <Canvas dpr={[1, 2]} camera={{ position: [reach * 1.25, reach * 0.75, reach * 1.9], fov: 32, near: 0.01, far: 60 }} onPointerMissed={() => onHover(null)}>
    <color attach="background" args={["#f4f2ee"]} />
    <ambientLight intensity={1.1} />
    <directionalLight position={[3, 5, 4]} intensity={1.7} />
    <directionalLight position={[-4, 2, -3]} intensity={0.6} />
    <group position={[-center[0] / 1000, -center[1] / 1000, -center[2] / 1000]}>
      {built.parts.map((p) => <PartView key={p.id} part={p} {...shared} />)}
      {built.movers.map((m) => <MoverView key={m.id} mover={m} open={open.includes(m.id)} top onToggle={onToggle} {...shared} />)}
    </group>
    <gridHelper args={[6, 60, "#c9c4ba", "#e2ded6"]} position={[0, -dims.h / 2000 - 0.001, 0]} />
    <OrbitControls makeDefault enablePan zoomToCursor minDistance={0.15} maxDistance={12} />
  </Canvas>;
}
