import { tr, tx } from "@/lib/i18n";
import { cabinetName } from "@/lib/planner/cabinet";
import type { Placed, Point, Room, SheetEntity, Viewport, Wall } from "@/lib/planner/model";
import { distance, footprint, itemCenter } from "@/lib/planner/geometry";
import { chain, heightChain, outward, sectionCut, viewFlip, wallItems, wallOpenings } from "@/lib/planner/drawing";

// Sheets are paper: fixed ink on white, independent of the app theme.
export const INK = "#1a1a1a", SOFT = "#707070", PICK = "#1d4ed8", PAPER = "#ffffff";
function wallData(room: Room, items: Placed[], wall: Wall) {
  const L = distance(wall.a, wall.b), flip = viewFlip(room, wall);
  const X = (u: number) => (flip ? L - u : u);
  return { L, H: room.height, X, its: wallItems(room, items, wall), ops: wallOpenings(room, wall) };
}
export function Dim({ a, b, n, off, k, text, color = INK }: { a: Point; b: Point; n: Point; off: number; k: number; text?: string | undefined; color?: string }) {
  const len = distance(a, b);
  if (len < 1) return null;
  const A = { x: a.x + n.x * off, y: a.y + n.y * off }, B = { x: b.x + n.x * off, y: b.y + n.y * off }, e = off + 1.5 * k, t = 0.9 * k;
  let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  const mid = { x: (A.x + B.x) / 2 + n.x * 1.9 * k, y: (A.y + B.y) / 2 + n.y * 1.9 * k };
  return (
    <g stroke={color} strokeWidth={0.18 * k}>
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} />
      {[a, b].map((p, i) => <line key={i} x1={p.x + n.x * k} y1={p.y + n.y * k} x2={p.x + n.x * e} y2={p.y + n.y * e} />)}
      {[A, B].map((p, i) => <line key={i} x1={p.x - t} y1={p.y + t} x2={p.x + t} y2={p.y - t} strokeWidth={0.35 * k} />)}
      <text x={mid.x} y={mid.y} transform={`rotate(${ang} ${mid.x} ${mid.y})`} fontSize={(len < 9 * k ? 1.8 : 2.4) * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={color}>
        {tx(text) || Math.round(len)}
      </text>
    </g>
  );
}
function Chain({ points, n, off, k }: { points: Point[]; n: Point; off: number; k: number }) {
  return <>{points.slice(1).map((p, i) => { const q = points[i]; return q ? <Dim key={i} a={q} b={p} n={n} off={off} k={k} /> : null; })}</>;
}
export function Balloon({ p, n, k }: { p: Point; n: number; k: number }) {
  return (
    <g>
      <circle cx={p.x} cy={p.y} r={2.6 * k} fill={PAPER} strokeWidth={0.25 * k} />
      <text x={p.x} y={p.y} fontSize={2.6 * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={INK}>{tx(n)}</text>
    </g>
  );
}
const TECH: Record<string, string> = { water: "W", drain: "D", gas: "G", electrical: "E", ventilation: "V" };

export function PlanArt({ room, items, nums, k, dims = true, numbers = true }: { room: Room; items: Placed[]; nums: Map<string, number>; k: number; dims?: boolean; numbers?: boolean }) {
  const mine = items.filter((i) => i.roomId === room.id).sort((p, q) => p.z - q.z);
  return (
    <>
      {room.walls.map((w) => <line key={w.id} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke="#3a3a3a" strokeWidth={w.thickness} strokeLinecap="square" />)}
      {room.walls.map((w) => {
        const L = distance(w.a, w.b) || 1, d = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }, o = outward(room, w), inn = { x: -o.x, y: -o.y };
        const at = (u: number) => ({ x: w.a.x + d.x * u, y: w.a.y + d.y * u });
        return wallOpenings(room, w).map((f) => {
          const p0 = at(f.u0), p1 = at(f.u1), width = f.u1 - f.u0, leaf = { x: p0.x + inn.x * width, y: p0.y + inn.y * width };
          return (
            <g key={f.id}>
              <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={PAPER} strokeWidth={w.thickness + k * 0.4} />
              {f.kind === "window" && [-0.5, 0, 0.5].map((s) => <line key={s} x1={p0.x + o.x * w.thickness * s} y1={p0.y + o.y * w.thickness * s} x2={p1.x + o.x * w.thickness * s} y2={p1.y + o.y * w.thickness * s} />)}
              {f.kind === "door" && <path d={`M${p0.x} ${p0.y}L${leaf.x} ${leaf.y}A${width} ${width} 0 0 ${inn.x * d.y - inn.y * d.x > 0 ? 1 : 0} ${p1.x} ${p1.y}`} />}
              {f.kind === "opening" && <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} strokeDasharray={`${k} ${k}`} />}
            </g>
          );
        });
      })}
      {room.features.filter((f) => !["door", "window", "opening"].includes(f.kind)).map((f) => {
        const mark = TECH[f.kind];
        return mark ? (
          <g key={f.id}>
            <circle cx={f.x} cy={f.y} r={1.8 * k} fill={PAPER} />
            <text x={f.x} y={f.y} fontSize={2.2 * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={INK}>{tx(mark)}</text>
          </g>
        ) : (
          <rect key={f.id} x={f.x} y={f.y} width={f.width} height={f.depth} transform={`rotate(${f.rotation} ${f.x} ${f.y})`} fill="#d4d4d4" />
        );
      })}
      {mine.map((i) => <polygon key={i.id} points={footprint(i).map((p) => `${p.x},${p.y}`).join(" ")} fill={PAPER} fillOpacity={0.85} strokeWidth={0.3 * k} {...(i.z > 0 ? { strokeDasharray: `${1.5 * k} ${k}` } : {})} />)}
      {numbers && mine.map((i) => <Balloon key={i.id} p={itemCenter(i)} n={nums.get(i.id) ?? 0} k={k} />)}
      {dims && room.walls.map((w) => {
        const L = distance(w.a, w.b);
        if (L < 1) return null;
        const d = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }, o = outward(room, w), base = w.thickness / 2;
        const at = (u: number) => ({ x: w.a.x + d.x * u, y: w.a.y + d.y * u });
        const stops = chain(L, [...wallItems(room, items, w), ...wallOpenings(room, w)]);
        return (
          <g key={w.id}>
            {stops.length > 2 && <Chain points={stops.map(at)} n={o} off={base + 7 * k} k={k} />}
            <Dim a={w.a} b={w.b} n={o} off={base + (stops.length > 2 ? 14 : 7) * k} k={k} />
          </g>
        );
      })}
    </>
  );
}
export function WallArt({ room, items, wall, nums, k, dims = true, numbers = true }: { room: Room; items: Placed[]; wall: Wall; nums: Map<string, number>; k: number; dims?: boolean; numbers?: boolean }) {
  const { L, H, X, its, ops } = wallData(room, items, wall);
  const xs = chain(L, [...its, ...ops].map((p) => ({ u0: Math.min(X(p.u0), X(p.u1)), u1: Math.max(X(p.u0), X(p.u1)) })));
  const hs = heightChain(H, its.map((p) => p.item));
  return (
    <>
      <rect x={0} y={-H} width={L} height={H} fill={PAPER} strokeWidth={0.35 * k} />
      {ops.map((o) => {
        const x = Math.min(X(o.u0), X(o.u1)), w = o.u1 - o.u0, y = -(o.sill + o.height), inset = 0.8 * k;
        return (
          <g key={o.id}>
            <rect x={x} y={y} width={w} height={o.height} fill="#f1f1f1" />
            {o.kind === "window" && <><rect x={x + inset} y={y + inset} width={Math.max(1, w - 2 * inset)} height={Math.max(1, o.height - 2 * inset)} /><line x1={x + w / 2} y1={y} x2={x + w / 2} y2={y + o.height} /></>}
            {o.kind === "door" && <path d={`M${x} ${y}L${x + w} ${y + o.height / 2}L${x} ${y + o.height}`} strokeDasharray={`${1.5 * k} ${k}`} />}
          </g>
        );
      })}
      {its.map(({ item: i, u0, u1 }) => {
        const x = Math.min(X(u0), X(u1)), w = u1 - u0, y = -(i.z + i.h), drawers = i.snapshot.drawer_count, doors = i.snapshot.door_count;
        return (
          <g key={i.id}>
            <rect x={x} y={y} width={w} height={i.h} fill={PAPER} strokeWidth={0.3 * k} />
            {drawers > 1 && Array.from({ length: drawers - 1 }, (_, n) => <line key={n} x1={x} x2={x + w} y1={y + (i.h * (n + 1)) / drawers} y2={y + (i.h * (n + 1)) / drawers} />)}
            {drawers < 1 && doors > 1 && Array.from({ length: doors - 1 }, (_, n) => <line key={n} y1={y} y2={y + i.h} x1={x + (w * (n + 1)) / doors} x2={x + (w * (n + 1)) / doors} />)}
            {numbers && i.h > 6 * k && w > 6 * k && <Balloon p={{ x: x + w / 2, y: y + i.h / 2 }} n={nums.get(i.id) ?? 0} k={k} />}
          </g>
        );
      })}
      <line x1={-4 * k} y1={0} x2={L + 4 * k} y2={0} strokeWidth={0.6 * k} />
      {dims && <>
      {xs.length > 2 && <Chain points={xs.map((x) => ({ x, y: 0 }))} n={{ x: 0, y: 1 }} off={7 * k} k={k} />}
      <Dim a={{ x: 0, y: 0 }} b={{ x: L, y: 0 }} n={{ x: 0, y: 1 }} off={(xs.length > 2 ? 14 : 7) * k} k={k} />
      {hs.length > 2 && <Chain points={hs.map((h) => ({ x: 0, y: -h }))} n={{ x: -1, y: 0 }} off={7 * k} k={k} />}
      <Dim a={{ x: 0, y: 0 }} b={{ x: 0, y: -H }} n={{ x: -1, y: 0 }} off={(hs.length > 2 ? 14 : 7) * k} k={k} />
      </>}
    </>
  );
}

/** A vertical slice through the room: cut cabinets shaded, the ones behind in outline. */
export function SectionArt({ room, items, vp, nums, k }: { room: Room; items: Placed[]; vp: Viewport; nums: Map<string, number>; k: number }) {
  const s = sectionCut(room, items, vp.axis, vp.pos, vp.flip), H = room.height, cut = s.boxes.filter((b) => b.cut);
  const xs = chain(s.width, cut.map((b) => ({ u0: b.x, u1: b.x + b.w }))), hs = heightChain(H, cut);
  return (
    <>
      <rect x={0} y={-H} width={s.width} height={H} fill={PAPER} strokeWidth={0.5 * k} />
      {s.boxes.map((b) => (
        <g key={b.id}>
          <rect x={b.x} y={-(b.z + b.h)} width={b.w} height={b.h} fill={b.cut ? "#dedede" : PAPER} strokeWidth={(b.cut ? 0.5 : 0.2) * k} />
          {vp.numbers && b.h > 6 * k && b.w > 6 * k && <Balloon p={{ x: b.x + b.w / 2, y: -(b.z + b.h / 2) }} n={nums.get(b.id) ?? 0} k={k} />}
        </g>
      ))}
      <line x1={-4 * k} y1={0} x2={s.width + 4 * k} y2={0} strokeWidth={0.7 * k} />
      {vp.dims && <>
        {xs.length > 2 && <Chain points={xs.map((x) => ({ x, y: 0 }))} n={{ x: 0, y: 1 }} off={7 * k} k={k} />}
        <Dim a={{ x: 0, y: 0 }} b={{ x: s.width, y: 0 }} n={{ x: 0, y: 1 }} off={(xs.length > 2 ? 14 : 7) * k} k={k} />
        {hs.length > 2 && <Chain points={hs.map((h) => ({ x: 0, y: -h }))} n={{ x: -1, y: 0 }} off={7 * k} k={k} />}
        <Dim a={{ x: 0, y: 0 }} b={{ x: 0, y: -H }} n={{ x: -1, y: 0 }} off={(hs.length > 2 ? 14 : 7) * k} k={k} />
      </>}
    </>
  );
}
const wallOf = (room: Room, vp: Viewport) => room.walls.find((w) => w.id === vp.wallId) ?? room.walls[0];
/** The model as one viewport shows it, drawn in model millimetres. */
export function ViewportArt({ vp, room, items, nums }: { vp: Viewport; room: Room; items: Placed[]; nums: Map<string, number> }) {
  const k = vp.scale, wall = wallOf(room, vp);
  if (vp.source === "plan") return <PlanArt room={room} items={items} nums={nums} k={k} dims={vp.dims} numbers={vp.numbers} />;
  if (vp.source === "wall") return wall ? <WallArt room={room} items={items} wall={wall} nums={nums} k={k} dims={vp.dims} numbers={vp.numbers} /> : null;
  return <SectionArt room={room} items={items} vp={vp} nums={nums} k={k} />;
}
/** Corners a point can snap to inside a viewport, in model millimetres. */
export function viewportTargets(vp: Viewport, room: Room, items: Placed[]): Point[] {
  const box = (x0: number, x1: number, y0: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }];
  if (vp.source === "plan") return [...room.walls.flatMap((w) => [w.a, w.b]), ...items.filter((i) => i.roomId === room.id).flatMap(footprint)];
  if (vp.source === "wall") {
    const wall = wallOf(room, vp);
    if (!wall) return [];
    const { L, H, X, its, ops } = wallData(room, items, wall);
    return [...box(0, L, 0, -H), ...its.flatMap((p) => box(X(p.u0), X(p.u1), -p.item.z, -(p.item.z + p.item.h))), ...ops.flatMap((o) => box(X(o.u0), X(o.u1), -o.sill, -(o.sill + o.height)))];
  }
  if (vp.source === "section") { const s = sectionCut(room, items, vp.axis, vp.pos, vp.flip); return [...box(0, s.width, 0, -room.height), ...s.boxes.flatMap((b) => box(b.x, b.x + b.w, -b.z, -(b.z + b.h)))]; }
  return [];
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s);
/** The cabinet list, drawn in paper millimetres from the top left corner of its viewport. */
export function TableArt({ rows, nums, w }: { rows: Placed[]; nums: Map<string, number>; w: number }) {
  const cols: [string, number, (i: Placed) => string][] = [
    ["Pos", 0.06, (i) => String(nums.get(i.id) ?? "")], ["Description", 0.3, (i) => cabinetName(i)], ["Article", 0.12, (i) => i.snapshot.sku ?? ""],
    ["Width", 0.07, (i) => String(i.w)], ["Height", 0.07, (i) => String(i.h)], ["Depth", 0.07, (i) => String(i.d)], ["Qty", 0.05, (i) => String(i.quantity)],
    ["Run", 0.1, (i) => i.run], ["Notes", 0.16, (i) => i.notes],
  ];
  let x = 0;
  const placed = cols.map(([label, share, value]) => { const at = x; x += w * share; return { label, width: w * share, value, at }; });
  return (
    <g fontSize={2.6} stroke="none" fill={INK}>
      {placed.map((c) => <text key={c.label} x={c.at + 1} y={5.5} fontSize={2.2} fill={SOFT}>{clip(c.label, Math.floor(c.width / 1.3))}</text>)}
      <line x1={0} y1={8} x2={w} y2={8} stroke={INK} strokeWidth={0.35} />
      {rows.map((i, r) => (
        <g key={i.id}>
          {placed.map((c) => <text key={c.label} x={c.at + 1} y={8 + 6 * r + 4.1}>{clip(c.value(i), Math.floor(c.width / 1.45))}</text>)}
          <line x1={0} y1={8 + 6 * (r + 1)} x2={w} y2={8 + 6 * (r + 1)} stroke={SOFT} strokeWidth={0.12} />
        </g>
      ))}
      {rows.length === 0 && <text x={1} y={13} fill={SOFT}>{tr("No cabinets placed in this room yet.")}</text>}
    </g>
  );
}

/* ---------- things the user draws ---------- */

const DASH: Record<SheetEntity["dash"], number[]> = { solid: [], dashed: [3, 1.5], dotted: [0.4, 1.2], center: [6, 1.5, 1, 1.5] };
const unit = (a: Point, b: Point) => { const len = distance(a, b) || 1; return { x: (b.x - a.x) / len, y: (b.y - a.y) / len }; };
const label = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));
/** Where the dimension line of one measured stretch runs. */
export function dimLine(e: Pick<SheetEntity, "style" | "offset">, base: Point, a: Point, b: Point, k: number): [Point, Point] {
  const off = e.offset * k;
  if (e.style === "horizontal") return [{ x: a.x, y: base.y + off }, { x: b.x, y: base.y + off }];
  if (e.style === "vertical") return [{ x: base.x + off, y: a.y }, { x: base.x + off, y: b.y }];
  const d = unit(a, b), n = { x: -d.y, y: d.x };
  return [{ x: a.x + n.x * off, y: a.y + n.y * off }, { x: b.x + n.x * off, y: b.y + n.y * off }];
}
function DimSeg({ e, a, b, base, k, color, hit }: { e: SheetEntity; a: Point; b: Point; base: Point; k: number; color: string; hit: boolean }) {
  const [A, B] = dimLine(e, base, a, b, k), len = distance(A, B);
  if (len < 1e-6) return null;
  const t = 0.9 * k, size = e.size * 0.8 * k;
  let ang = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  const rad = (ang * Math.PI) / 180, up = { x: Math.sin(rad), y: -Math.cos(rad) }, mid = { x: (A.x + B.x) / 2 + up.x * size * 0.75, y: (A.y + B.y) / 2 + up.y * size * 0.75 };
  const ext = (p: Point, P: Point) => { if (distance(p, P) < 1e-6) return null; const d = unit(p, P); return <line x1={p.x + d.x * k} y1={p.y + d.y * k} x2={P.x + d.x * 1.5 * k} y2={P.y + d.y * 1.5 * k} />; };
  return (
    <g stroke={color} strokeWidth={e.weight * 0.75 * k} fill="none">
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} />
      {ext(a, A)}{ext(b, B)}
      {[A, B].map((p, i) => <line key={i} x1={p.x - t} y1={p.y + t} x2={p.x + t} y2={p.y - t} strokeWidth={e.weight * 1.4 * k} />)}
      <text x={mid.x} y={mid.y} transform={`rotate(${ang} ${mid.x} ${mid.y})`} fontSize={size} textAnchor="middle" dominantBaseline="central" stroke="none" fill={color}>{tx(e.text) || label(len)}</text>
      {hit && <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="transparent" strokeWidth={5 * k} />}
    </g>
  );
}
function Lines({ text, x, y, size, color, anchor = "start" }: { text: string; x: number; y: number; size: number; color: string; anchor?: "start" | "middle" | "end" }) {
  return <text x={x} y={y} fontSize={size} textAnchor={anchor} stroke="none" fill={color}>{text.split("\n").map((line, i) => <tspan key={i} x={x} dy={i ? size * 1.25 : 0}>{tx(line) || " "}</tspan>)}</text>;
}
function cloudPath(a: Point, b: Point, chord: number) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  let d = `M${x0} ${y0}`;
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4] ?? p, n = Math.max(1, Math.round(distance(p, q) / chord)), r = (distance(p, q) / n) * 0.62;
    for (let s = 1; s <= n; s++) d += `A${r} ${r} 0 0 1 ${p.x + ((q.x - p.x) * s) / n} ${p.y + ((q.y - p.y) * s) / n}`;
  });
  return `${d}Z`;
}
/** One drawn thing. `k` is 1 on the paper itself and the viewport scale inside a viewport, so sizes stay in paper mm. */
export function EntityArt({ e, k, img, picked = false, hit = false, tint }: { e: SheetEntity; k: number; img?: string | undefined; picked?: boolean; hit?: boolean; tint?: string | undefined }) {
  const color = tint ?? (picked ? PICK : e.color), a = e.pts[0], b = e.pts[1] ?? a, size = e.size * k;
  if (!a || !b) return null;
  const stroke = { stroke: color, strokeWidth: e.weight * k, fill: "none", ...(DASH[e.dash].length ? { strokeDasharray: DASH[e.dash].map((v) => v * k).join(" ") } : {}) };
  const fill = e.fill === "white" ? PAPER : e.fill === "tint" ? color : "none", fillOpacity = e.fill === "tint" ? 0.15 : 1;
  const wide = { stroke: "transparent", strokeWidth: 4 * k, fill: "none" };
  const head = (tip: Point, from: Point) => { const d = unit(tip, from), h = 2.4 * k, n = { x: -d.y, y: d.x }; return <polygon points={`${tip.x},${tip.y} ${tip.x + d.x * h + n.x * h * 0.32},${tip.y + d.y * h + n.y * h * 0.32} ${tip.x + d.x * h - n.x * h * 0.32},${tip.y + d.y * h - n.y * h * 0.32}`} fill={color} stroke="none" />; };
  const points = e.pts.map((p) => `${p.x},${p.y}`).join(" ");
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  switch (e.kind) {
    case "line": case "polyline": return <g><polyline points={points} {...stroke} strokeLinejoin="round" />{hit && <polyline points={points} {...wide} />}</g>;
    case "arrow": { const tip = e.pts[e.pts.length - 1] ?? b, from = e.pts[e.pts.length - 2] ?? a; return <g><polyline points={points} {...stroke} />{head(tip, from)}{hit && <polyline points={points} {...wide} />}</g>; }
    case "rect": return <g><rect x={x} y={y} width={w} height={h} {...stroke} fill={fill} fillOpacity={fillOpacity} />{hit && <rect x={x} y={y} width={w} height={h} {...wide} />}</g>;
    case "circle": { const r = distance(a, b); return <g><circle cx={a.x} cy={a.y} r={r} {...stroke} fill={fill} fillOpacity={fillOpacity} />{hit && <circle cx={a.x} cy={a.y} r={r} {...wide} />}</g>; }
    case "cloud": return <g><path d={cloudPath(a, b, 5 * k)} {...stroke} fill={fill} fillOpacity={fillOpacity} />{hit && <rect x={x} y={y} width={w} height={h} {...wide} />}</g>;
    case "text": { const lines = (e.text || "Text").split("\n"), width = Math.max(...lines.map((l) => l.length), 1) * size * 0.56; return <g transform={`rotate(${e.rot} ${a.x} ${a.y})`}>{e.fill !== "none" && <rect x={a.x - size * 0.3} y={a.y - size * 0.25} width={width + size * 0.6} height={lines.length * size * 1.25 + size * 0.35} fill={fill} fillOpacity={fillOpacity} stroke={color} strokeWidth={e.weight * k} />}<Lines text={e.text || "Text"} x={a.x} y={a.y + size * 0.85} size={size} color={color} />{hit && <rect x={a.x} y={a.y} width={width} height={lines.length * size * 1.25} fill="transparent" stroke="none" />}</g>; }
    case "leader": { const right = b.x >= a.x, lines = (e.text || "Note").split("\n"); return <g><polyline points={`${a.x},${a.y} ${b.x},${b.y} ${b.x + (right ? 3 : -3) * k},${b.y}`} {...stroke} />{head(a, b)}<Lines text={e.text || "Note"} x={b.x + (right ? 4 : -4) * k} y={b.y + size * 0.35} size={size} color={color} anchor={right ? "start" : "end"} />{hit && <><polyline points={`${a.x},${a.y} ${b.x},${b.y}`} {...wide} /><rect x={right ? b.x : b.x - Math.max(...lines.map((l) => l.length)) * size * 0.56 - 4 * k} y={b.y - size} width={Math.max(...lines.map((l) => l.length)) * size * 0.56 + 4 * k} height={lines.length * size * 1.25 + size * 0.5} fill="transparent" stroke="none" /></>}</g>; }
    case "dim": return <g>{e.pts.slice(1).map((q, i) => { const p = e.pts[i]; return p ? <DimSeg key={i} e={e} a={p} b={q} base={a} k={k} color={color} hit={hit} /> : null; })}</g>;
    case "balloon": {
      const r = (e.size * 0.95 + 0.9) * k, target = e.pts[1], d = target ? unit(a, target) : null;
      const shape = e.style === "square" ? <rect x={a.x - r} y={a.y - r} width={2 * r} height={2 * r} fill={PAPER} stroke={color} strokeWidth={e.weight * k} /> : e.style === "hexagon" ? <polygon points={Array.from({ length: 6 }, (_, i) => `${a.x + r * 1.1 * Math.cos((i * Math.PI) / 3)},${a.y + r * 1.1 * Math.sin((i * Math.PI) / 3)}`).join(" ")} fill={PAPER} stroke={color} strokeWidth={e.weight * k} /> : <circle cx={a.x} cy={a.y} r={r} fill={PAPER} stroke={color} strokeWidth={e.weight * k} />;
      return <g>{target && d && distance(a, target) > r && <><line x1={a.x + d.x * r} y1={a.y + d.y * r} x2={target.x} y2={target.y} stroke={color} strokeWidth={e.weight * k} /><circle cx={target.x} cy={target.y} r={0.5 * k} fill={color} stroke="none" /></>}{tx(shape)}<text x={a.x} y={a.y} fontSize={size} textAnchor="middle" dominantBaseline="central" stroke="none" fill={color}>{tx(e.text)}</text>{hit && target && <line x1={a.x} y1={a.y} x2={target.x} y2={target.y} {...wide} />}</g>;
    }
    case "image": return <g>{img ? <image href={img} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid meet" /> : <><rect x={x} y={y} width={w} height={h} fill="#f1f1f1" stroke={SOFT} strokeWidth={0.2 * k} /><text x={x + w / 2} y={y + h / 2} fontSize={3 * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={SOFT}>{tr("Loading picture…")}</text></>}{(picked || e.fill !== "none") && <rect x={x} y={y} width={w} height={h} fill="none" stroke={color} strokeWidth={e.weight * k} />}{hit && <rect x={x} y={y} width={w} height={h} fill="transparent" stroke="none" />}</g>;
  }
}
