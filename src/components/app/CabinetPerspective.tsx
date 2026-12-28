import { tr } from "@/lib/i18n";

type Props = { w: number; h: number; d?: number | undefined; doors: number; drawers: number; color?: string | undefined; mount?: string | undefined; className?: string | undefined; open?: boolean | undefined };

/** Simple perspective (cabinet) view for library cards: front + side + top, scaled to fit. */
export function CabinetPerspective({ w, h, d, doors, drawers, color = "#d8d2c8", mount = "floor", className = "", open = false }: Props) {
  const W = Number.isFinite(w) ? Math.max(1, w) : 1;
  const H = Number.isFinite(h) ? Math.max(1, h) : 1;
  const D = Number.isFinite(d) ? Math.max(1, d as number) : (mount === "wall" ? 350 : mount === "worktop" ? 600 : 560);
  const plinth = mount === "floor" || mount === "tall" ? Math.min(100, H * 0.1) : 0;
  const bodyH = H - plinth;

  // Isometric-ish projection: depth goes to the right and slightly up.
  const px = D * 0.42;
  const py = D * 0.24;
  const totalW = W + px;
  const totalH = H + py;
  const s = 88 / Math.max(totalW, totalH, 1);
  const ox = (100 - (W + px) * s) / 2;
  const oy = (100 + (H - py) * s) / 2;

  const T = (x: number, y: number, z: number) => [ox + (x + z * 0.42) * s, oy - (y + z * 0.24) * s] as const; // x right, y up, z depth
  const pts = (arr: readonly (readonly [number, number])[]) => arr.map((p) => p.join(",")).join(" ");

  const front = pts([T(0, 0, 0), T(W, 0, 0), T(W, H, 0), T(0, H, 0)]);
  const top = pts([T(0, H, 0), T(W, H, 0), T(W, H, D), T(0, H, D)]);
  const side = pts([T(W, 0, 0), T(W, 0, D), T(W, H, D), T(W, H, 0)]);
  const plinthFront = plinth > 0 ? pts([T(0, 0, 0), T(W, 0, 0), T(W, plinth, 0), T(0, plinth, 0)]) : null;
  const plinthSide = plinth > 0 ? pts([T(W, 0, 0), T(W, 0, D), T(W, plinth, D), T(W, plinth, 0)]) : null;

  // front panels (doors/drawers)
  const gap = Math.max(6, W * 0.012);
  const panels: { x: number; y: number; w: number; h: number; kind: "door" | "drawer"; doorIndex?: number }[] = [];
  let y = plinth;
  const drawerH = drawers > 0 ? (doors > 0 ? Math.min(bodyH * 0.24, 180) : bodyH / drawers) : 0;
  for (let i = 0; i < drawers; i++) { panels.push({ x: 0, y, w: W, h: drawerH, kind: "drawer" }); y += drawerH; }
  const doorH = H - y;
  if (doors > 0 && doorH > 1) for (let i = 0; i < doors; i++) panels.push({ x: (W / doors) * i, y, w: W / doors, h: doorH, kind: "door", doorIndex: i });
  if (doors === 0 && drawers === 0) panels.push({ x: 0, y: plinth, w: W, h: bodyH, kind: "door", doorIndex: 0 });

  const innerRect = (p: { x: number; y: number; w: number; h: number }) => {
    const x1 = p.x + gap, x2 = p.x + p.w - gap, y1 = p.y + gap, y2 = p.y + p.h - gap;
    if (x2 <= x1 || y2 <= y1) return null;
    return { x1, x2, y1, y2 };
  };
  const panelRect = (p: { x: number; y: number; w: number; h: number }) => {
    const r = innerRect(p); if (!r) return null;
    return pts([T(r.x1, r.y1, 0), T(r.x2, r.y1, 0), T(r.x2, r.y2, 0), T(r.x1, r.y2, 0)]);
  };
  const handleFor = (p: { x: number; y: number; w: number; h: number; kind: "door" | "drawer" }) => {
    if (p.w < 80 || p.h < 80) return null;
    if (p.kind === "drawer") {
      const hx = p.x + p.w / 2, hy = p.y + p.h * 0.65, len = Math.min(p.w * 0.28, 120);
      return { x1: T(hx - len / 2, hy, -2), x2: T(hx + len / 2, hy, -2) };
    }
    const hx = p.x + p.w * 0.82, len = Math.min(p.h * 0.18, 160), hy = p.y + p.h * 0.45;
    return { x1: T(hx, hy - len / 2, -2), x2: T(hx, hy + len / 2, -2) };
  };

  const stroke = "rgba(60,55,50,0.45)";
  const strokeSoft = "rgba(60,55,50,0.25)";

  const openDoor = (p: { x: number; y: number; w: number; h: number; doorIndex?: number }) => {
    const r = innerRect(p); if (!r) return null;
    const hingeLeft = doors <= 1 || (p.doorIndex ?? 0) === 0;
    const swing = Math.min(p.w * 0.85, D * 0.75);
    if (hingeLeft) {
      const face = pts([T(r.x1, r.y1, 0), T(r.x1 - swing * 0.15, r.y1, -swing), T(r.x1 - swing * 0.15, r.y2, -swing), T(r.x1, r.y2, 0)]);
      return { face };
    }
    const face = pts([T(r.x2, r.y1, 0), T(r.x2 + swing * 0.25, r.y1, -swing * 0.7), T(r.x2 + swing * 0.25, r.y2, -swing * 0.7), T(r.x2, r.y2, 0)]);
    return { face };
  };

  const openDrawer = (p: { x: number; y: number; w: number; h: number }) => {
    const r = innerRect(p); if (!r) return null;
    const pull = Math.min(D * 0.55, 220);
    const frontFace = pts([T(r.x1, r.y1, -pull), T(r.x2, r.y1, -pull), T(r.x2, r.y2, -pull), T(r.x1, r.y2, -pull)]);
    const topFace = pts([T(r.x1, r.y2, 0), T(r.x2, r.y2, 0), T(r.x2, r.y2, -pull), T(r.x1, r.y2, -pull)]);
    const sideFace = pts([T(r.x2, r.y1, 0), T(r.x2, r.y1, -pull), T(r.x2, r.y2, -pull), T(r.x2, r.y2, 0)]);
    const hx = p.x + p.w / 2, hy = p.y + p.h * 0.65, len = Math.min(p.w * 0.28, 120);
    return { front: frontFace, top: topFace, side: sideFace, handle: { x1: T(hx - len / 2, hy, -pull - 2), x2: T(hx + len / 2, hy, -pull - 2) } };
  };

  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={tr(`Cabinet ${Math.round(W)} × ${Math.round(H)} mm`)}>
      <defs>
        <linearGradient id="cab-front" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.98" />
          <stop offset="100%" stopColor={color} stopOpacity="0.78" />
        </linearGradient>
        <linearGradient id="cab-side" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.62" />
          <stop offset="100%" stopColor={color} stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="cab-top" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#f7f4ef" stopOpacity="0.95" />
          <stop offset="100%" stopColor={color} stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="cab-inner" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#6a6560" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#2f2b28" stopOpacity="0.5" />
        </linearGradient>
      </defs>
      {/* side */}
      <polygon points={side} fill="url(#cab-side)" stroke={stroke} strokeWidth={0.7} />
      {/* top */}
      <polygon points={top} fill="url(#cab-top)" stroke={stroke} strokeWidth={0.7} />
      {/* front */}
      <polygon points={front} fill="url(#cab-front)" stroke={stroke} strokeWidth={0.8} />
      {/* panels */}
      {panels.map((p, i) => {
        const r = innerRect(p);
        const poly = panelRect(p);
        const handle = handleFor(p);
        const isOpen = open && (p.kind === "drawer" || p.kind === "door");
        if (isOpen && r && p.kind === "drawer") {
          const d = openDrawer(p)!;
          return <g key={i}>
            <polygon points={poly!} fill="url(#cab-inner)" stroke={strokeSoft} strokeWidth={0.5} />
            <polygon points={d.side} fill="rgba(210,205,198,0.75)" stroke={strokeSoft} strokeWidth={0.5} />
            <polygon points={d.top} fill="rgba(235,232,226,0.8)" stroke={strokeSoft} strokeWidth={0.5} />
            <polygon points={d.front} fill="url(#cab-front)" stroke={stroke} strokeWidth={0.7} />
            <line x1={d.handle.x1[0]} y1={d.handle.x1[1]} x2={d.handle.x2[0]} y2={d.handle.x2[1]} stroke="rgba(80,75,70,0.6)" strokeWidth={1.2} strokeLinecap="round" />
          </g>;
        }
        if (isOpen && r && p.kind === "door") {
          const od = openDoor(p);
          return <g key={i}>
            <polygon points={poly!} fill="url(#cab-inner)" stroke={strokeSoft} strokeWidth={0.5} />
            {od && <polygon points={od.face} fill="url(#cab-front)" stroke={stroke} strokeWidth={0.7} />}
          </g>;
        }
        return <g key={i}>
          {poly && <polygon points={poly} fill="rgba(255,255,255,0.16)" stroke={strokeSoft} strokeWidth={0.6} />}
          {handle && <line x1={handle.x1[0]} y1={handle.x1[1]} x2={handle.x2[0]} y2={handle.x2[1]} stroke="rgba(80,75,70,0.55)" strokeWidth={1.2} strokeLinecap="round" />}
        </g>;
      })}
      {/* plinth */}
      {plinthFront && <polygon points={plinthFront} fill="rgba(40,40,40,0.72)" stroke="rgba(0,0,0,0.25)" strokeWidth={0.5} />}
      {plinthSide && <polygon points={plinthSide} fill="rgba(20,20,20,0.62)" stroke="rgba(0,0,0,0.2)" strokeWidth={0.5} />}
    </svg>
  );
}
