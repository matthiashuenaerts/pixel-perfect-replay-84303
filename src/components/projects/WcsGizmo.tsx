import { tr } from "@/lib/i18n";
import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Quaternion, Vector3 } from "three";
import type { ViewPreset } from "./RenderViewport";

/** WCS axes in the 3D view: X to the right of the plan, Y to the back of the plan, Z up. */
const AXES: { key: string; label: string; color: string; dir: [number, number, number]; view: ViewPreset; name: string }[] = [
  { key: "x", label: "X", color: "#dc2626", dir: [1, 0, 0], view: "right", name: "Look along X (right side)" },
  { key: "y", label: "Y", color: "#16a34a", dir: [0, 0, -1], view: "back", name: "Look along Y (back)" },
  { key: "z", label: "Z", color: "#2563eb", dir: [0, 1, 0], view: "top", name: "Look along Z (top)" },
  { key: "-x", label: "", color: "#dc2626", dir: [-1, 0, 0], view: "left", name: "Look from the left" },
  { key: "-y", label: "", color: "#16a34a", dir: [0, 0, 1], view: "front", name: "Look from the front" },
  { key: "-z", label: "", color: "#2563eb", dir: [0, -1, 0], view: "bottom", name: "Look from below" },
];
const SIZE = 104, R = 36;

/** Lives inside the canvas: turns the gizmo with the camera on every frame. */
export function WcsTracker({ target }: { target: RefObject<SVGSVGElement | null> }) {
  const q = useRef(new Quaternion()), v = useRef(new Vector3());
  useFrame(({ camera }) => {
    const svg = target.current;
    if (!svg) return;
    q.current.copy(camera.quaternion).invert();
    const order: { el: Element; z: number }[] = [];
    for (const axis of AXES) {
      const el = svg.querySelector(`[data-axis="${axis.key}"]`);
      if (!el) continue;
      v.current.set(...axis.dir).applyQuaternion(q.current);
      const x = SIZE / 2 + v.current.x * R, y = SIZE / 2 - v.current.y * R;
      el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      el.setAttribute("opacity", (0.55 + 0.45 * Math.max(0, Math.min(1, (v.current.z + 1) / 2))).toFixed(2));
      const line = svg.querySelector(`[data-line="${axis.key}"]`);
      if (line) { line.setAttribute("x2", x.toFixed(1)); line.setAttribute("y2", y.toFixed(1)); }
      order.push({ el, z: v.current.z });
    }
    // Ends that point at the viewer are drawn last, so they stay clickable.
    order.sort((a, b) => a.z - b.z).forEach((o) => svg.appendChild(o.el));
  });
  return null;
}
/** The clickable WCS in the corner of the 3D view: click an axis end to look along it, the centre for the 3D view. */
export function WcsGizmo({ svgRef, onView }: { svgRef: RefObject<SVGSVGElement | null>; onView: (view: ViewPreset) => void }) {
  return <svg ref={svgRef} width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label={tr("WCS: click an axis to turn the view")} className="select-none drop-shadow-sm">
    <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 2} className="fill-background/70 stroke-border" />
    {AXES.filter((a) => a.label).map((a) => <line key={a.key} data-line={a.key} x1={SIZE / 2} y1={SIZE / 2} x2={SIZE / 2} y2={SIZE / 2} stroke={a.color} strokeWidth="3" strokeLinecap="round" />)}
    <circle cx={SIZE / 2} cy={SIZE / 2} r="7" className="cursor-pointer fill-background stroke-foreground" strokeWidth="1.5" role="button" tabIndex={0} aria-label={tr("3D view")} onClick={() => onView("3d")} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onView("3d"); } }}><title>{tr("3D view")}</title></circle>
    {AXES.map((a) => <g key={a.key} data-axis={a.key} className="cursor-pointer" role="button" tabIndex={0} aria-label={tr(a.name)} onClick={() => onView(a.view)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onView(a.view); } }}>
      <title>{tr(a.name)}</title>
      <circle r={a.label ? 11 : 7} fill={a.label ? a.color : "var(--background)"} stroke={a.color} strokeWidth="2" />
      {a.label && <text textAnchor="middle" dy="4" fontSize="11" fontWeight="700" fill="#fff">{a.label}</text>}
    </g>)}
  </svg>;
}
