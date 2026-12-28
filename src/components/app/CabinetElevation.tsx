import { tr } from "@/lib/i18n";
/** Simple parametric front elevation drawn from dimensions; scales to the box. */
export function CabinetElevation({ w, h, doors, drawers, color = "#b9b1a5", mount = "floor", className = "" }: { w: number; h: number; doors: number; drawers: number; color?: string | undefined; mount?: string; className?: string }) {
  const width = Number.isFinite(w) ? Math.max(0, w) : 0, height = Number.isFinite(h) ? Math.max(0, h) : 0;
  const pad = 6, plinth = mount === "floor" || mount === "tall" ? Math.min(100, height * 0.12) : 0;
  const scale = 100 / Math.max(width, height, 1);
  const W = width * scale, H = height * scale, P = plinth * scale, body = H - P;
  const parts: { x: number; y: number; w: number; h: number }[] = [];
  const gap = 0.8;
  let y = 0;
  const drawerH = drawers > 0 ? (doors > 0 ? Math.min(body * 0.25, 18) : body / drawers) : 0;
  for (let i = 0; i < drawers; i++) { parts.push({ x: 0, y, w: W, h: drawerH }); y += drawerH; }
  const doorH = body - y;
  if (doors > 0 && doorH > 1) for (let i = 0; i < doors; i++) parts.push({ x: (W / doors) * i, y, w: W / doors, h: doorH });
  return (
    <svg viewBox={`${-pad} ${-pad} ${100 + pad * 2} ${100 + pad * 2}`} className={className} role="img" aria-label={tr`Elevation ${width} × ${height} mm`}>
      <g transform={`translate(${(100 - W) / 2} ${100 - H})`}>
        <rect width={W} height={H} className="fill-muted stroke-foreground/40" strokeWidth={0.6} />
        {parts.map((p, i) => (
          <rect key={i} x={p.x + gap} y={p.y + gap} width={Math.max(0, p.w - gap * 2)} height={Math.max(0, p.h - gap * 2)} fill={color} className="stroke-foreground/50" strokeWidth={0.4} />
        ))}
        {doors === 0 && drawers === 0 && <rect x={gap} y={gap} width={W - gap * 2} height={Math.max(0, body - gap * 2)} fill={color} opacity={0.35} />}
        {P > 0 && <rect y={body} width={W} height={P} className="fill-foreground/70" />}
      </g>
    </svg>
  );
}
