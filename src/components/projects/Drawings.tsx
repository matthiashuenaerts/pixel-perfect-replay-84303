import { useEffect, useRef, useState } from "react";
import { cabinetName } from "@/lib/planner/cabinet";
import { createPortal } from "react-dom";
import { Download, Files, MousePointer2, MoveUpRight, Printer, Ruler, Trash2, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { download } from "@/lib/library";
import type { Annotation, Placed, Point, Room, Scene, Wall } from "@/lib/planner/model";
import { bounds, distance, footprint, itemCenter } from "@/lib/planner/geometry";
import { PAPERS, SCALES, chain, heightChain, numbered, outward, pickScale, viewFlip, wallItems, wallOpenings, type Paper } from "@/lib/planner/drawing";

// Sheets are paper: fixed ink on white, independent of the app theme.
const INK = "#1a1a1a", SOFT = "#707070", PICK = "#1d4ed8", PAPER = "#ffffff";
const M = 8, TB = 18, ROW = 6;
type Def = { key: string; title: string } & ({ kind: "plan" } | { kind: "wall"; wall: Wall } | { kind: "list"; page: number });
type Frame = { k: number; cx: number; cy: number; mx: number; my: number };
type DrawTool = "select" | "dim" | "text" | "leader";
type Meta = { company: string; project: string; address: string; revision: number };

const rowsPer = (paper: Paper) => Math.floor((PAPERS[paper].h - 2 * M - TB - 22) / ROW);
function frameOf(def: Def, room: Room, items: Placed[], paper: Paper, scale: number | null): Frame {
  const P = PAPERS[paper], cx = P.w / 2, cy = M + (P.h - 2 * M - TB) / 2;
  if (def.kind === "list") return { k: 1, cx, cy, mx: cx, my: cy };
  const aw = P.w - 2 * M - 60, ah = P.h - 2 * M - TB - 56;
  if (def.kind === "plan") {
    const b = bounds(room, items);
    return { k: scale ?? pickScale(b.width, b.height, aw, ah), cx, cy, mx: b.x + b.width / 2, my: b.y + b.height / 2 };
  }
  const L = distance(def.wall.a, def.wall.b);
  return { k: scale ?? pickScale(L, room.height, aw, ah), cx, cy, mx: L / 2, my: -room.height / 2 };
}
function wallData(room: Room, items: Placed[], wall: Wall) {
  const L = distance(wall.a, wall.b), flip = viewFlip(room, wall);
  const X = (u: number) => (flip ? L - u : u);
  return { L, H: room.height, X, its: wallItems(room, items, wall), ops: wallOpenings(room, wall) };
}
function snapTargets(def: Def, room: Room, items: Placed[]): Point[] {
  if (def.kind === "list") return [];
  if (def.kind === "plan") return [...room.walls.flatMap((w) => [w.a, w.b]), ...items.filter((i) => i.roomId === room.id).flatMap(footprint)];
  const { L, H, X, its, ops } = wallData(room, items, def.wall);
  const box = (x0: number, x1: number, y0: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }];
  return [...box(0, L, 0, -H), ...its.flatMap((p) => box(X(p.u0), X(p.u1), -p.item.z, -(p.item.z + p.item.h))), ...ops.flatMap((o) => box(X(o.u0), X(o.u1), -o.sill, -(o.sill + o.height)))];
}

function Dim({ a, b, n, off, k, text, color = INK }: { a: Point; b: Point; n: Point; off: number; k: number; text?: string | undefined; color?: string }) {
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
        {text || Math.round(len)}
      </text>
    </g>
  );
}
function Chain({ points, n, off, k }: { points: Point[]; n: Point; off: number; k: number }) {
  return <>{points.slice(1).map((p, i) => { const q = points[i]; return q ? <Dim key={i} a={q} b={p} n={n} off={off} k={k} /> : null; })}</>;
}
function Balloon({ p, n, k }: { p: Point; n: number; k: number }) {
  return (
    <g>
      <circle cx={p.x} cy={p.y} r={2.6 * k} fill={PAPER} strokeWidth={0.25 * k} />
      <text x={p.x} y={p.y} fontSize={2.6 * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={INK}>{n}</text>
    </g>
  );
}
const TECH: Record<string, string> = { water: "W", drain: "D", gas: "G", electrical: "E", ventilation: "V" };

function PlanArt({ room, items, nums, k }: { room: Room; items: Placed[]; nums: Map<string, number>; k: number }) {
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
            <text x={f.x} y={f.y} fontSize={2.2 * k} textAnchor="middle" dominantBaseline="central" stroke="none" fill={INK}>{mark}</text>
          </g>
        ) : (
          <rect key={f.id} x={f.x} y={f.y} width={f.width} height={f.depth} transform={`rotate(${f.rotation} ${f.x} ${f.y})`} fill="#d4d4d4" />
        );
      })}
      {mine.map((i) => <polygon key={i.id} points={footprint(i).map((p) => `${p.x},${p.y}`).join(" ")} fill={PAPER} fillOpacity={0.85} strokeWidth={0.3 * k} {...(i.z > 0 ? { strokeDasharray: `${1.5 * k} ${k}` } : {})} />)}
      {mine.map((i) => <Balloon key={i.id} p={itemCenter(i)} n={nums.get(i.id) ?? 0} k={k} />)}
      {room.walls.map((w) => {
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
function WallArt({ room, items, wall, nums, k }: { room: Room; items: Placed[]; wall: Wall; nums: Map<string, number>; k: number }) {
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
            {i.h > 6 * k && w > 6 * k && <Balloon p={{ x: x + w / 2, y: y + i.h / 2 }} n={nums.get(i.id) ?? 0} k={k} />}
          </g>
        );
      })}
      <line x1={-4 * k} y1={0} x2={L + 4 * k} y2={0} strokeWidth={0.6 * k} />
      {xs.length > 2 && <Chain points={xs.map((x) => ({ x, y: 0 }))} n={{ x: 0, y: 1 }} off={7 * k} k={k} />}
      <Dim a={{ x: 0, y: 0 }} b={{ x: L, y: 0 }} n={{ x: 0, y: 1 }} off={(xs.length > 2 ? 14 : 7) * k} k={k} />
      {hs.length > 2 && <Chain points={hs.map((h) => ({ x: 0, y: -h }))} n={{ x: -1, y: 0 }} off={7 * k} k={k} />}
      <Dim a={{ x: 0, y: 0 }} b={{ x: 0, y: -H }} n={{ x: -1, y: 0 }} off={(hs.length > 2 ? 14 : 7) * k} k={k} />
    </>
  );
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
function ListArt({ rows, nums, paper }: { rows: Placed[]; nums: Map<string, number>; paper: Paper }) {
  const P = PAPERS[paper], x0 = M + 6, w = P.w - 2 * M - 12, y0 = M + 16, wide = w - 142;
  const cols: [string, number, (i: Placed) => string][] = [
    ["Pos", 12, (i) => String(nums.get(i.id) ?? "")], ["Description", wide * 0.55, (i) => cabinetName(i)], ["Article", 30, (i) => i.snapshot.sku ?? ""],
    ["Width", 16, (i) => String(i.w)], ["Height", 16, (i) => String(i.h)], ["Depth", 16, (i) => String(i.d)], ["Qty", 12, (i) => String(i.quantity)],
    ["Run", 24, (i) => i.run], ["Height off floor", 16, (i) => String(i.z)], ["Notes", wide * 0.45, (i) => i.notes],
  ];
  let x = x0;
  const placed = cols.map(([label, width, value]) => { const at = x; x += width; return { label, width, value, at }; });
  return (
    <g fontSize={2.6} stroke="none" fill={INK}>
      {placed.map((c) => <text key={c.label} x={c.at + 1} y={y0 - 2} fontSize={2.2} fill={SOFT}>{clip(c.label, Math.floor(c.width / 1.3))}</text>)}
      <line x1={x0} y1={y0} x2={x0 + w} y2={y0} stroke={INK} strokeWidth={0.35} />
      {rows.map((i, r) => (
        <g key={i.id}>
          {placed.map((c) => <text key={c.label} x={c.at + 1} y={y0 + ROW * r + 4.1}>{clip(c.value(i), Math.floor(c.width / 1.45))}</text>)}
          <line x1={x0} y1={y0 + ROW * (r + 1)} x2={x0 + w} y2={y0 + ROW * (r + 1)} stroke={SOFT} strokeWidth={0.12} />
        </g>
      ))}
      {rows.length === 0 && <text x={x0 + 1} y={y0 + 5} fill={SOFT}>No cabinets placed in this room yet.</text>}
    </g>
  );
}
function Note({ note, k, picked, onPick }: { note: Annotation; k: number; picked: boolean; onPick?: ((id: string) => void) | undefined }) {
  const color = picked ? PICK : INK, { a, b } = note, len = distance(a, b) || 1, d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, n = { x: d.y, y: -d.x };
  const pick = onPick ? { onClick: (e: React.MouseEvent) => { e.stopPropagation(); onPick(note.id); }, style: { cursor: "pointer" } } : {};
  if (note.kind === "dim") return <g {...pick}><line x1={a.x + n.x * 6 * k} y1={a.y + n.y * 6 * k} x2={b.x + n.x * 6 * k} y2={b.y + n.y * 6 * k} stroke="transparent" strokeWidth={4 * k} /><Dim a={a} b={b} n={n} off={6 * k} k={k} text={note.text || undefined} color={color} /></g>;
  if (note.kind === "text") return <text {...pick} x={a.x} y={a.y} fontSize={3 * k} stroke="none" fill={color}>{note.text || "Note"}</text>;
  const head = 2.2 * k;
  return (
    <g {...pick} stroke={color} strokeWidth={0.25 * k}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      <polygon points={`${a.x},${a.y} ${a.x + d.x * head + n.x * head * 0.35},${a.y + d.y * head + n.y * head * 0.35} ${a.x + d.x * head - n.x * head * 0.35},${a.y + d.y * head - n.y * head * 0.35}`} fill={color} />
      <text x={b.x + (b.x >= a.x ? k : -k)} y={b.y} fontSize={3 * k} textAnchor={b.x >= a.x ? "start" : "end"} dominantBaseline="central" stroke="none" fill={color}>{note.text || "Note"}</text>
    </g>
  );
}
function SheetView({ def, room, items, nums, paper, scale, meta, page, pages, notes, picked, pending, print = false, svgRef, onPoint, onPick }: {
  def: Def; room: Room; items: Placed[]; nums: Map<string, number>; paper: Paper; scale: number | null; meta: Meta; page: number; pages: number; notes: Annotation[];
  picked?: string | null | undefined; pending?: Point | null | undefined; print?: boolean; svgRef?: React.Ref<SVGSVGElement> | undefined;
  onPoint?: ((p: Point) => void) | undefined; onPick?: ((id: string) => void) | undefined;
}) {
  const P = PAPERS[paper], f = frameOf(def, room, items, paper, scale), k = f.k, y0 = P.h - M - TB, w = P.w - 2 * M;
  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    if (!onPoint || !m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    onPoint({ x: (p.x - f.cx) * k + f.mx, y: (p.y - f.cy) * k + f.my });
  };
  const rows = def.kind === "list" ? items.filter((i) => i.roomId === room.id).sort((p, q) => (nums.get(p.id) ?? 0) - (nums.get(q.id) ?? 0)).slice((def.page - 1) * rowsPer(paper), def.page * rowsPer(paper)) : [];
  const cells: [string, string, number][] = [
    ["Company", meta.company, 0.2], ["Project", meta.address ? `${meta.project} · ${meta.address}` : meta.project, 0.32], ["Drawing", `${room.name} · ${def.title}`, 0.22],
    ["Scale", def.kind === "list" ? "—" : `1:${k}`, 0.07], ["Date", new Date().toLocaleDateString(), 0.09], ["Rev.", String(meta.revision), 0.04], ["Sheet", `${page}/${pages}`, 0.06],
  ];
  let x = M;
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${P.w} ${P.h}`} {...(print ? { width: `${P.w}mm`, height: `${P.h}mm` } : { className: "h-full w-full shadow-md", role: "img", "aria-label": `${def.title} sheet` })} onClick={click} style={{ background: PAPER }} fontFamily="Helvetica, Arial, sans-serif">
      <rect x={0} y={0} width={P.w} height={P.h} fill={PAPER} />
      <rect x={M} y={M} width={w} height={P.h - 2 * M} fill="none" stroke={INK} strokeWidth={0.5} />
      <text x={M + 6} y={M + 8} fontSize={4} fill={INK}>{def.title}</text>
      <g transform={`translate(${f.cx} ${f.cy}) scale(${1 / k}) translate(${-f.mx} ${-f.my})`} stroke={INK} fill="none" strokeWidth={0.18 * k}>
        {def.kind === "plan" ? <PlanArt room={room} items={items} nums={nums} k={k} /> : def.kind === "wall" ? <WallArt room={room} items={items} wall={def.wall} nums={nums} k={k} /> : <ListArt rows={rows} nums={nums} paper={paper} />}
        {notes.map((n) => <Note key={n.id} note={n} k={k} picked={picked === n.id} onPick={onPick} />)}
        {pending && <circle cx={pending.x} cy={pending.y} r={k} fill={PICK} stroke="none" />}
      </g>
      <line x1={M} y1={y0} x2={M + w} y2={y0} stroke={INK} strokeWidth={0.5} />
      {cells.map(([label, value, share]) => {
        const at = x, width = w * share;
        x += width;
        return (
          <g key={label}>
            {at > M && <line x1={at} y1={y0} x2={at} y2={y0 + TB} stroke={INK} strokeWidth={0.25} />}
            <text x={at + 2} y={y0 + 5} fontSize={2} fill={SOFT}>{label}</text>
            <text x={at + 2} y={y0 + 12} fontSize={3.4} fill={INK}>{clip(value, Math.floor(width / 1.9))}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function Drawings({ scene, room, meta, readonly, onChange }: { scene: Scene; room: Room; meta: Meta; readonly: boolean; onChange: (next: Scene) => void }) {
  const [paper, setPaper] = useState<Paper>("A3"), [scale, setScale] = useState<number | null>(null), [key, setKey] = useState("plan");
  const [tool, setTool] = useState<DrawTool>("select"), [pending, setPending] = useState<Point | null>(null), [picked, setPicked] = useState<string | null>(null);
  const [printing, setPrinting] = useState<Def[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const nums = numbered(scene.items, room.id), count = scene.items.filter((i) => i.roomId === room.id).length, listPages = Math.max(1, Math.ceil(count / rowsPer(paper)));
  const defs: Def[] = [
    { key: "plan", title: "Floor plan", kind: "plan" },
    ...room.walls.filter((w) => distance(w.a, w.b) > 1).map((wall, i): Def => ({ key: `wall:${wall.id}`, title: `Elevation wall ${i + 1}`, kind: "wall", wall })),
    ...Array.from({ length: listPages }, (_, i): Def => ({ key: `list:${i + 1}`, title: listPages > 1 ? `Cabinet list ${i + 1}` : "Cabinet list", kind: "list", page: i + 1 })),
  ];
  const def = defs.find((d) => d.key === key) ?? defs[0];
  const notesOf = (d: Def) => scene.annotations.filter((n) => n.roomId === room.id && n.sheet === d.key);
  useEffect(() => { setPending(null); setPicked(null); }, [key, room.id, tool]);
  useEffect(() => {
    if (!printing) return;
    const timer = setTimeout(() => { window.print(); setPrinting(null); }, 200);
    return () => clearTimeout(timer);
  }, [printing]);
  if (!def) return null;
  const frame = frameOf(def, room, scene.items, paper, scale), notes = notesOf(def), current = notes.find((n) => n.id === picked);
  const add = (kind: Annotation["kind"], a: Point, b: Point) => {
    const note: Annotation = { id: crypto.randomUUID(), roomId: room.id, sheet: def.key, kind, a, b, text: kind === "dim" ? "" : "Note" };
    onChange({ ...scene, annotations: [...scene.annotations, note] });
    setPicked(note.id);
    setPending(null);
  };
  const point = (raw: Point) => {
    if (readonly) return;
    if (tool === "select") { setPicked(null); return; }
    const reach = 2.5 * frame.k;
    const near = snapTargets(def, room, scene.items).map((p) => ({ p, d: distance(p, raw) })).filter((c) => c.d <= reach).sort((p, q) => p.d - q.d)[0];
    const p = near ? near.p : { x: Math.round(raw.x), y: Math.round(raw.y) };
    if (tool === "text") add("text", p, p);
    else if (!pending) setPending(p);
    else if (distance(pending, p) > 1) add(tool, pending, p);
  };
  const patch = (id: string, text: string) => onChange({ ...scene, annotations: scene.annotations.map((n) => (n.id === id ? { ...n, text } : n)) });
  const drop = (id: string) => { onChange({ ...scene, annotations: scene.annotations.filter((n) => n.id !== id) }); setPicked(null); };
  const P = PAPERS[paper];
  const tools: [DrawTool, string, typeof Ruler][] = [["select", "Select", MousePointer2], ["dim", "Dimension", Ruler], ["text", "Text", Type], ["leader", "Pointer note", MoveUpRight]];
  const hint = readonly ? "You can view and print these sheets." : tool === "select" ? "Click a note or dimension to edit it." : tool === "text" ? "Click where the text should go." : pending ? "Click the second point." : tool === "dim" ? "Click the first point to measure from. Points snap to corners." : "Click what the note points at, then where the text goes.";
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="w-64 shrink-0 space-y-4 overflow-y-auto border-r border-border bg-background p-3" aria-label="Sheets">
        <div>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Sheets</h3>
          {defs.map((d) => (
            <button key={d.key} type="button" aria-pressed={d.key === def.key} onClick={() => setKey(d.key)} className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:bg-muted ${d.key === def.key ? "bg-muted font-medium" : ""}`}>
              <span className="truncate">{d.title}</span>
              {notesOf(d).length > 0 && <span className="text-xs text-muted-foreground">{notesOf(d).length}</span>}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
          <label className="text-xs text-muted-foreground">Paper
            <Select value={paper} onValueChange={(v) => setPaper(v as Paper)}>
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.keys(PAPERS).map((p) => <SelectItem key={p} value={p}>{p} landscape</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="text-xs text-muted-foreground">Scale
            <Select value={scale ? String(scale) : "auto"} onValueChange={(v) => setScale(v === "auto" ? null : Number(v))}>
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Best fit</SelectItem>
                {SCALES.map((n) => <SelectItem key={n} value={String(n)}>1:{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
        </div>
        <div className="border-t border-border pt-3">
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes on this sheet</h3>
          {notes.length === 0 && <p className="text-xs text-muted-foreground">Wall and cabinet sizes are added automatically. Use the tools above the sheet to add your own dimensions and notes.</p>}
          {notes.map((n) => (
            <div key={n.id} className={`mb-1 flex items-center gap-1 p-1 ${n.id === picked ? "bg-muted" : ""}`}>
              <Input aria-label={n.kind === "dim" ? "Dimension text" : "Note text"} className="h-7 text-xs" value={n.text} placeholder={n.kind === "dim" ? `${Math.round(distance(n.a, n.b))} (measured)` : "Note"} disabled={readonly} onFocus={() => setPicked(n.id)} onChange={(e) => patch(n.id, e.target.value.slice(0, 300))} />
              {!readonly && <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Delete note" onClick={() => drop(n.id)}><Trash2 /></Button>}
            </div>
          ))}
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-muted">
        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-background px-2 py-1">
          {!readonly && tools.map(([id, label, Glyph]) => (
            <Button key={id} size="sm" variant={tool === id ? "secondary" : "ghost"} className="h-7 text-xs" aria-pressed={tool === id} onClick={() => setTool(id)}><Glyph />{label}</Button>
          ))}
          {current && !readonly && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => drop(current.id)}><Trash2 />Delete</Button>}
          <span className="min-w-0 flex-1 truncate px-2 text-xs text-muted-foreground">{hint}</span>
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { if (svg.current) download(`${meta.project}-${room.name}-${def.title}.svg`, new XMLSerializer().serializeToString(svg.current), "image/svg+xml"); }}><Download />SVG</Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setPrinting([def])}><Printer />Print sheet</Button>
          <Button size="sm" className="h-7 text-xs" onClick={() => setPrinting(defs)}><Files />Print all</Button>
        </div>
        <div className={`min-h-0 flex-1 p-4 ${tool === "select" || readonly ? "" : "cursor-crosshair"}`}>
          <SheetView def={def} room={room} items={scene.items} nums={nums} paper={paper} scale={scale} meta={meta} page={defs.indexOf(def) + 1} pages={defs.length} notes={notes} picked={picked} pending={pending} svgRef={svg} onPoint={point} onPick={readonly ? undefined : setPicked} />
        </div>
      </div>
      {printing && createPortal(
        <div className="print-sheets">
          <style>{`@page { size: ${P.w}mm ${P.h}mm; margin: 0; }`}</style>
          {printing.map((d) => <SheetView key={d.key} def={d} room={room} items={scene.items} nums={nums} paper={paper} scale={scale} meta={meta} page={defs.indexOf(d) + 1} pages={defs.length} notes={notesOf(d)} print />)}
        </div>,
        document.body,
      )}
    </div>
  );
}
