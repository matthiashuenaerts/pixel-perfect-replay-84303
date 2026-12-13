import { tr, tx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ArrowUpRight, Circle, Cloud, Copy, CornerDownRight, Download, Eye, EyeOff, Files, Frame, GitCommitHorizontal, Grid3x3, Hand, Hash, ImagePlus, Images, LayoutTemplate, Lock, Magnet, Maximize, Minus, MousePointer2, MoveHorizontal, MoveUpRight, PenLine, Plus, Printer, Ruler, Square, Trash2, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { download } from "@/lib/library";
import { uploadProjectFile } from "@/lib/projects";
import type { Layout, Point, Room, Scene, SheetEntity, Viewport } from "@/lib/planner/model";
import { bounds, distance } from "@/lib/planner/geometry";
import { SCALES, SHEETS, SHEET_MARGIN as M, TITLE_BLOCK as TB, blankEntity, blankLayout, copyLayout, fitViewport, inViewport, numbered, sheetSize, standardLayouts, tableRows, toModel, toPaper } from "@/lib/planner/drawing";
import { EntityArt, INK, PAPER, PICK, SOFT, TableArt, ViewportArt, dimLine, viewportTargets } from "./SheetArt";

type Meta = { company: string; project: string; address: string; revision: number };
type DrawTool = "select" | "pan" | "viewport" | "line" | "polyline" | "arrow" | "rect" | "circle" | "cloud" | "text" | "leader" | "dim" | "dimlinear" | "dimchain" | "balloon";
type Sel = { type: "entity" | "viewport"; id: string } | null;
type View = { x: number; y: number; w: number };
type Hooks = { onEntity: (e: RPointerEvent, id: string) => void; onViewport: (e: RPointerEvent, id: string) => void; picked: string | null; active: string | null };
const DEFAULT_LAYERS = [{ name: "0", visible: true, locked: false }, { name: "Dimensions", visible: true, locked: false }, { name: "Notes", visible: true, locked: false }];
const fmt = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s);

/** Everything that is printed on one sheet: border, title block, viewports and the user's own drawing. */
function SheetContent({ layout, scene, meta, page, pages, imgs, hidden, hooks }: { layout: Layout; scene: Scene; meta: Meta; page: number; pages: number; imgs: Record<string, string>; hidden: Set<string>; hooks?: Hooks | undefined }) {
  const P = sheetSize(layout), w = P.w - 2 * M, y0 = P.h - M - TB;
  const ent = (e: SheetEntity, k: number) => (
    <g key={e.id} {...(hooks ? { onPointerDown: (ev: RPointerEvent) => hooks.onEntity(ev, e.id) } : {})}>
      <EntityArt e={e} k={k} img={imgs[e.src]} picked={hooks?.picked === e.id} hit={!!hooks} />
    </g>
  );
  const scales = [...new Set(layout.viewports.filter((v) => v.source !== "table").map((v) => v.scale))];
  const cells: [string, string, number][] = [
    ["Company", meta.company, 0.16], ["Project", meta.address ? `${meta.project} · ${meta.address}` : meta.project, 0.24], ["Drawing", layout.fields.title || layout.name, 0.18],
    ["No.", layout.fields.number, 0.07], ["Scale", scales.length === 1 ? `1:${fmt(scales[0] ?? 1)}` : scales.length ? "As shown" : "—", 0.07], ["Date", layout.fields.date || new Date().toLocaleDateString(), 0.08],
    ["Drawn", layout.fields.drawnBy, 0.07], ["Checked", layout.fields.checkedBy, 0.07], ["Rev.", String(meta.revision), 0.03], ["Sheet", `${page}/${pages}`, 0.03],
  ];
  let x = M;
  return (
    <g fontFamily="Helvetica, Arial, sans-serif">
      <rect x={0} y={0} width={P.w} height={P.h} fill={PAPER} />
      <rect x={M} y={M} width={w} height={P.h - 2 * M} fill="none" stroke={INK} strokeWidth={0.5} />
      {layout.viewports.map((vp) => {
        const room = scene.rooms.find((r) => r.id === vp.roomId);
        if (!room) return null;
        const k = vp.scale, nums = numbered(scene.items, room.id), mine = scene.items.filter((i) => i.roomId === room.id).sort((p, q) => (nums.get(p.id) ?? 0) - (nums.get(q.id) ?? 0));
        return (
          <g key={vp.id} {...(hooks ? { onPointerDown: (ev: RPointerEvent) => hooks.onViewport(ev, vp.id) } : {})}>
            <clipPath id={`vp-${vp.id}`}><rect x={vp.x} y={vp.y} width={vp.w} height={vp.h} /></clipPath>
            {hooks && <rect x={vp.x} y={vp.y} width={vp.w} height={vp.h} fill="transparent" />}
            <g clipPath={`url(#vp-${vp.id})`}>
              {vp.source === "table" ? (
                <g transform={`translate(${vp.x} ${vp.y})`}><TableArt rows={mine.slice(vp.start, vp.start + tableRows(vp.h))} nums={nums} w={vp.w} /></g>
              ) : (
                <g transform={`translate(${vp.x + vp.w / 2} ${vp.y + vp.h / 2}) scale(${1 / k}) translate(${-vp.cx} ${-vp.cy})`} stroke={INK} fill="none" strokeWidth={0.18 * k}>
                  <ViewportArt vp={vp} room={room} items={scene.items} nums={nums} />
                  {layout.entities.filter((e) => e.vp === vp.id && !hidden.has(e.layer)).map((e) => ent(e, k))}
                </g>
              )}
            </g>
            {vp.border && <rect x={vp.x} y={vp.y} width={vp.w} height={vp.h} fill="none" stroke={INK} strokeWidth={0.25} />}
            {vp.title && <text x={vp.x + 1} y={vp.y + vp.h + 4.6} fontSize={3.2} fill={INK}>{tx(vp.title)}{vp.source !== "table" ? `   1:${fmt(vp.scale)}` : ""}</text>}
          </g>
        );
      })}
      {layout.entities.filter((e) => !e.vp && !hidden.has(e.layer)).map((e) => ent(e, 1))}
      {layout.titleBlock && <>
        <rect x={M} y={y0} width={w} height={TB} fill={PAPER} stroke={INK} strokeWidth={0.5} />
        {cells.map(([label, value, share]) => {
          const at = x, width = w * share;
          x += width;
          return (
            <g key={label}>
              {at > M && <line x1={at} y1={y0} x2={at} y2={y0 + TB} stroke={INK} strokeWidth={0.25} />}
              <text x={at + 2} y={y0 + 5} fontSize={2} fill={SOFT}>{tx(label)}</text>
              <text x={at + 2} y={y0 + 12} fontSize={3.2} fill={INK}>{cut(value, Math.floor(width / 1.9))}</text>
            </g>
          );
        })}
      </>}
    </g>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-[11px] text-muted-foreground">{tx(label)}<div className="mt-0.5">{children}</div></label>;
}
function Pick({ value, options, onChange, disabled = false, label }: { value: string; options: [string, string][]; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="h-8 text-xs" aria-label={tx(label)}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, text]) => <SelectItem key={v} value={v}>{tx(text)}</SelectItem>)}</SelectContent>
    </Select>
  );
}
function Num({ value, onChange, disabled, step = 1, label }: { value: number; onChange: (v: number) => void; disabled: boolean; step?: number; label: string }) {
  return <Input type="number" aria-label={tx(label)} className="h-8 text-xs" step={step} value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0} disabled={disabled} onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v)) onChange(v); }} />;
}
function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{tx(label)}</label>;
}

const TOOLS: [DrawTool, string, typeof Ruler, string][] = [
  ["select", "Select", MousePointer2, "Click to select, drag to move, drag a square to reshape. Double-click a view to work inside it."],
  ["pan", "Pan", Hand, "Drag to move the sheet. The wheel zooms at the pointer."],
  ["viewport", "View", Frame, "Click two corners: the chosen view of the model is placed in that frame."],
  ["line", "Line", Minus, "Click the start and the end of the line."],
  ["polyline", "Polyline", PenLine, "Click each corner. Enter, right-click or double-click finishes."],
  ["arrow", "Arrow", ArrowUpRight, "Click the tail, then where the arrow points."],
  ["rect", "Rectangle", Square, "Click two opposite corners."],
  ["circle", "Circle", Circle, "Click the centre, then a point on the circle."],
  ["cloud", "Revision cloud", Cloud, "Click two opposite corners around the change."],
  ["text", "Text", Type, "Click where the text starts, then type it in the panel on the right."],
  ["leader", "Leader note", MoveUpRight, "Click what the note points at, then where the text goes."],
  ["dim", "Aligned dimension", Ruler, "Click two points, then where the dimension line goes."],
  ["dimlinear", "Linear dimension", MoveHorizontal, "Click two points, then move up/down or sideways and click to place a horizontal or vertical dimension."],
  ["dimchain", "Chain dimension", GitCommitHorizontal, "Click every point of the chain. Enter, right-click or double-click finishes."],
  ["balloon", "Number", Hash, "Click the part, then where the number goes. Click twice on one spot for a number without a line."],
];
const KEYS: Record<string, DrawTool> = { l: "line", p: "polyline", r: "rect", c: "circle", t: "text", d: "dim", m: "leader", b: "balloon", v: "viewport", a: "arrow", h: "pan" };

export function PaperSpace({ scene, room, meta, readonly, orgId, projectId, onChange }: { scene: Scene; room: Room; meta: Meta; readonly: boolean; orgId: string; projectId: string; onChange: (next: Scene) => void }) {
  const stored = scene.layouts.filter((l) => l.roomId === room.id);
  // Until the first change, the sheets are the standard set made from the room.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const starter = useMemo(() => standardLayouts(room, scene.items, scene.annotations), [room.id]);
  const layouts = stored.length ? stored : starter;
  const layers = scene.sheetLayers.length ? scene.sheetLayers : DEFAULT_LAYERS;
  const [layoutId, setLayoutId] = useState(""), [tool, setTool] = useState<DrawTool>("select"), [sel, setSel] = useState<Sel>(null), [active, setActive] = useState<string | null>(null);
  const [pts, setPts] = useState<Point[]>([]), [cursor, setCursor] = useState<Point | null>(null), [draft, setDraftState] = useState<Layout | null>(null);
  const [ortho, setOrtho] = useState(false), [osnap, setOsnap] = useState(true), [grid, setGrid] = useState(true), [layer, setLayer] = useState("0"), [source, setSource] = useState("plan");
  const [view, setView] = useState<View>({ x: -10, y: -10, w: 440 }), [size, setSize] = useState({ w: 800, h: 600 }), [imgs, setImgs] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState<Layout[] | null>(null), [busy, setBusy] = useState(false), [newLayer, setNewLayer] = useState("");
  const svg = useRef<SVGSVGElement>(null), box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), draftRef = useRef<Layout | null>(null), wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ kind: "pan" | "entity" | "grip" | "vp" | "vpgrip" | "vppan"; id: string; index: number; start: Point; base: Layout; view: View; sx: number; sy: number; moved: boolean } | null>(null);
  const lastDown = useRef({ id: "", at: 0 });
  const current = layouts.find((l) => l.id === layoutId) ?? layouts[0];
  const layout = draft && current && draft.id === current.id ? draft : current;
  const hidden = useMemo(() => new Set(layers.filter((l) => !l.visible).map((l) => l.name)), [layers]);
  const locked = new Set(layers.filter((l) => l.locked).map((l) => l.name));
  const setDraft = (next: Layout | null) => { draftRef.current = next; setDraftState(next); };
  const P = layout ? sheetSize(layout) : SHEETS.A3;

  const saveAll = (next: Layout[], extra: Partial<Scene> = {}) => onChange({ ...scene, ...extra, layouts: [...scene.layouts.filter((l) => l.roomId !== room.id), ...next] });
  const put = (next: Layout) => saveAll(layouts.map((l) => (l.id === next.id ? next : l)));
  const fit = () => { const ratio = size.h / size.w, w = Math.max(P.w + 24, (P.h + 24) / ratio); setView({ x: P.w / 2 - w / 2, y: P.h / 2 - (w * ratio) / 2, w }); };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSize({ w: Math.max(100, el.clientWidth), h: Math.max(100, el.clientHeight) }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fit, [current?.id, current?.paper, current?.portrait, size.w, size.h]);
  useEffect(() => { setPts([]); setSel(null); setActive(null); setDraft(null); }, [current?.id, room.id]);
  useEffect(() => { setPts([]); }, [tool]);
  // Pictures are private files: they are fetched once and embedded, so prints and exports carry them.
  const paths = [...new Set(layouts.flatMap((l) => l.entities.filter((e) => e.kind === "image" && e.src).map((e) => e.src)))].join("|");
  useEffect(() => {
    let cancelled = false;
    for (const path of paths.split("|").filter((p) => p && !(p in imgs))) {
      void supabase.storage.from("projects").download(path).then(({ data }) => {
        if (!data || cancelled) return;
        const reader = new FileReader();
        reader.onload = () => { if (!cancelled) setImgs((m) => ({ ...m, [path]: String(reader.result) })); };
        reader.readAsDataURL(data);
      });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths]);
  useEffect(() => {
    if (!printing) return;
    const timer = setTimeout(() => { window.print(); setPrinting(null); }, 250);
    return () => clearTimeout(timer);
  }, [printing]);

  const vpOf = (id: string | null) => (id && layout ? layout.viewports.find((v) => v.id === id) : undefined);
  const roomOf = (vp: Viewport) => scene.rooms.find((r) => r.id === vp.roomId);
  const paperPts = (e: SheetEntity) => { const vp = vpOf(e.vp); return vp ? e.pts.map((p) => toPaper(vp, p)) : e.pts; };
  const paperPoint = (e: { clientX: number; clientY: number }): Point => {
    const m = svg.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const snap = (raw: Point, from?: Point | undefined, straight = false): Point => {
    if (osnap && layout) {
      const best: Point[] = [];
      let reach = view.w / 130;
      const test = (q: Point) => { const d = distance(q, raw); if (d < reach) { reach = d; best[0] = q; } };
      for (const vp of layout.viewports) {
        [{ x: vp.x, y: vp.y }, { x: vp.x + vp.w, y: vp.y }, { x: vp.x, y: vp.y + vp.h }, { x: vp.x + vp.w, y: vp.y + vp.h }].forEach(test);
        const r = roomOf(vp);
        if (r && vp.source !== "table" && inViewport(vp, raw)) viewportTargets(vp, r, scene.items).forEach((t) => test(toPaper(vp, t)));
      }
      for (const e of layout.entities) if (!(drag.current && drag.current.id === e.id)) paperPts(e).forEach(test);
      if (best[0]) return best[0];
    }
    let p = grid ? { x: Math.round(raw.x), y: Math.round(raw.y) } : raw;
    if ((ortho || straight) && from) p = Math.abs(p.x - from.x) >= Math.abs(p.y - from.y) ? { x: p.x, y: from.y } : { x: from.x, y: p.y };
    return p;
  };
  /** Style and offset of a dimension from where its line was placed. */
  const dimPlace = (kind: "dim" | "dimlinear", a: Point, b: Point, at: Point): Pick<SheetEntity, "style" | "offset"> => {
    if (kind === "dimlinear") { const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return Math.abs(at.y - mid.y) >= Math.abs(at.x - mid.x) ? { style: "horizontal", offset: at.y - a.y } : { style: "vertical", offset: at.x - a.x }; }
    const len = distance(a, b) || 1, n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    return { style: "aligned", offset: (at.x - a.x) * n.x + (at.y - a.y) * n.y };
  };
  /** Adds a drawn thing. Inside an active view, or for a dimension between points of one view, it is tied to that view. */
  const place = (kind: SheetEntity["kind"], points: Point[], extra: Partial<SheetEntity> = {}) => {
    if (!current) return;
    const target = vpOf(active) ?? (kind === "dim" ? layout?.viewports.find((v) => v.source !== "table" && points.every((p) => inViewport(v, p))) : undefined);
    const home = target && target.source !== "table" ? target : undefined;
    const e: SheetEntity = { ...blankEntity(kind, home ? points.map((p) => toModel(home, p)) : points), layer: kind === "dim" && layers.some((l) => l.name === "Dimensions") && layer === "0" ? "Dimensions" : layer, ...extra, vp: home?.id ?? null };
    put({ ...current, entities: [...current.entities, e] });
    setSel({ type: "entity", id: e.id });
  };
  const addViewport = (a: Point, b: Point) => {
    if (!current) return;
    const big = Math.abs(b.x - a.x) > 10 && Math.abs(b.y - a.y) > 10, rect = big ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) } : { x: a.x, y: a.y, w: 140, h: 100 };
    const bb = bounds(room), [kind, wallId] = source.split(":"), src = (kind === "wall" || kind === "section" || kind === "table" ? kind : "plan") as Viewport["source"];
    const wallIndex = room.walls.findIndex((w) => w.id === wallId);
    const vp: Viewport = fitViewport(room, scene.items, { id: crypto.randomUUID(), ...rect, source: src, roomId: room.id, wallId: wallId ?? null, axis: "x", pos: Math.round(bb.x + bb.width / 2), flip: false, scale: 20, cx: 0, cy: 0, locked: false, border: true, dims: true, numbers: true, title: src === "plan" ? "Floor plan" : src === "wall" ? `Elevation wall ${wallIndex + 1}` : src === "section" ? "Section A-A" : "Cabinet list", start: 0 });
    put({ ...current, viewports: [...current.viewports, vp] });
    setSel({ type: "viewport", id: vp.id });
  };
  const nextNumber = () => Math.max(0, ...(layout?.entities ?? []).filter((e) => e.kind === "balloon").map((e) => Number(e.text) || 0)) + 1;
  const finish = () => {
    if (tool === "polyline" && pts.length > 1) place("polyline", pts);
    if (tool === "dimchain" && pts.length > 1) {
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
      place("dim", pts, { style: wide ? "horizontal" : "vertical", offset: 10 });
    }
    setPts([]);
  };
  const click = (raw: Point, straight: boolean) => {
    const p = snap(raw, pts[pts.length - 1], straight), all = [...pts, p], a = all[0] ?? p, b = all[1] ?? p;
    if (tool === "text") { place("text", [p], { text: "Text" }); setTool("select"); }
    else if (tool === "polyline" || tool === "dimchain") setPts(all);
    else if (tool === "dim" || tool === "dimlinear") { if (all.length < 3) setPts(all); else { if (distance(a, b) > 0.2) place("dim", [a, b], dimPlace(tool, a, b, p)); setPts([]); } }
    else if (all.length < 2) setPts(all);
    else {
      if (tool === "viewport") { addViewport(a, b); setTool("select"); }
      else if (tool === "leader") place("leader", [a, b], { text: "Note", layer: layers.some((l) => l.name === "Notes") && layer === "0" ? "Notes" : layer });
      else if (tool === "balloon") place("balloon", distance(a, b) < 2 ? [b] : [b, a], { text: String(nextNumber()), style: "circle" });
      else if (tool !== "select" && tool !== "pan" && distance(a, b) > 0.2) place(tool, [a, b]);
      setPts([]);
    }
  };
  const double = (id: string) => { const now = performance.now(), hit = lastDown.current.id === id && now - lastDown.current.at < 350; lastDown.current = { id: hit ? "" : id, at: now }; return hit; };
  const begin = (kind: NonNullable<typeof drag.current>["kind"], id: string, index: number, e: RPointerEvent) => {
    if (!current) return;
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = { kind, id, index, start: paperPoint(e), base: current, view, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const hooks: Hooks = {
    picked: sel?.type === "entity" ? sel.id : null, active,
    onEntity: (e, id) => {
      const ent = layout?.entities.find((x) => x.id === id);
      if (tool !== "select" || readonly || e.button !== 0 || !ent || locked.has(ent.layer) || (ent.vp && active && ent.vp !== active)) return;
      e.stopPropagation(); setSel({ type: "entity", id }); begin("entity", id, 0, e);
    },
    onViewport: (e, id) => {
      const vp = vpOf(id);
      if (tool !== "select" || readonly || e.button !== 0 || !vp) return;
      e.stopPropagation();
      if (double(id)) { setSel({ type: "viewport", id }); if (vp.source !== "table") setActive(id); return; }
      if (active === id) { if (!vp.locked) begin("vppan", id, 0, e); return; }
      setActive(null); setSel({ type: "viewport", id }); begin("vp", id, 0, e);
    },
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || tool === "pan") { e.preventDefault(); begin("pan", "", 0, e); return; }
    if (e.button === 2) { finish(); return; }
    if (e.button !== 0) return;
    if (tool === "select" || readonly) { if (double("sheet")) setActive(null); setSel(null); begin("pan", "", 0, e); return; }
    if ((tool === "polyline" || tool === "dimchain") && double("draw")) { finish(); return; }
    click(paperPoint(e), e.shiftKey);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const raw = paperPoint(e), d = drag.current;
    if (!d) { if (tool !== "select" && tool !== "pan") setCursor(snap(raw, pts[pts.length - 1], e.shiftKey)); return; }
    if (d.kind === "pan") { const f = d.view.w / size.w; setView({ ...d.view, x: d.view.x - (e.clientX - d.sx) * f, y: d.view.y - (e.clientY - d.sy) * f }); return; }
    const dx = raw.x - d.start.x, dy = raw.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < view.w / 400) return;
    d.moved = true;
    const base = d.base, stepX = grid ? Math.round(dx) : dx, stepY = grid ? Math.round(dy) : dy;
    if (d.kind === "vp") setDraft({ ...base, viewports: base.viewports.map((v) => (v.id === d.id ? { ...v, x: v.x + stepX, y: v.y + stepY } : v)) });
    else if (d.kind === "vppan") setDraft({ ...base, viewports: base.viewports.map((v) => (v.id === d.id ? { ...v, cx: v.cx - dx * v.scale, cy: v.cy - dy * v.scale } : v)) });
    else if (d.kind === "vpgrip") {
      const t = snap(raw);
      setDraft({ ...base, viewports: base.viewports.map((v) => {
        if (v.id !== d.id) return v;
        const fx = d.index === 0 || d.index === 3 ? v.x + v.w : v.x, fy = d.index < 2 ? v.y + v.h : v.y;
        return { ...v, x: Math.min(fx, t.x), y: Math.min(fy, t.y), w: Math.max(10, Math.abs(t.x - fx)), h: Math.max(10, Math.abs(t.y - fy)) };
      }) });
    } else setDraft({ ...base, entities: base.entities.map((ent) => {
      if (ent.id !== d.id) return ent;
      const vp = base.viewports.find((v) => v.id === ent.vp), k = vp ? vp.scale : 1;
      if (d.kind === "entity") return { ...ent, pts: ent.pts.map((p) => ({ x: p.x + stepX * k, y: p.y + stepY * k })) };
      const t = snap(raw);
      if (d.index >= 0) return { ...ent, pts: ent.pts.map((p, i) => (i === d.index ? (vp ? toModel(vp, t) : t) : p)) };
      // The middle square of a dimension moves its line.
      const pp = vp ? ent.pts.map((p) => toPaper(vp, p)) : ent.pts, a = pp[0], b = pp[1];
      if (!a || !b) return ent;
      if (ent.style === "horizontal") return { ...ent, offset: t.y - a.y };
      if (ent.style === "vertical") return { ...ent, offset: t.x - a.x };
      return { ...ent, ...dimPlace("dim", a, b, t) };
    }) });
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (svg.current?.hasPointerCapture(e.pointerId)) svg.current.releasePointerCapture(e.pointerId);
    if (d && d.moved && draftRef.current) put(draftRef.current);
    setDraft(null);
  };

  // Wheel: zooms the sheet at the pointer, or the model inside the view being worked in.
  const live = useRef({ view, size, layout, active, readonly, put });
  live.current = { view, size, layout, active, readonly, put };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = live.current, p = paperPoint(e), f = Math.exp(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * 0.0015);
      const vp = s.layout?.viewports.find((v) => v.id === s.active);
      if (vp && s.layout && !s.readonly && !vp.locked && inViewport(vp, p)) {
        const from = draftRef.current ?? s.layout, now = from.viewports.find((v) => v.id === vp.id) ?? vp, m = toModel(now, p), scale = Math.min(2000, Math.max(0.5, now.scale * f));
        setDraft({ ...from, viewports: from.viewports.map((v) => (v.id === vp.id ? { ...v, scale, cx: m.x - (p.x - v.x - v.w / 2) * scale, cy: m.y - (p.y - v.y - v.h / 2) * scale } : v)) });
        if (wheelTimer.current) clearTimeout(wheelTimer.current);
        wheelTimer.current = setTimeout(() => { if (draftRef.current && !drag.current) { live.current.put(draftRef.current); setDraft(null); } }, 350);
        return;
      }
      const w = Math.min(6000, Math.max(8, s.view.w * f)), k = w / s.view.w;
      setView({ x: p.x - (p.x - s.view.x) * k, y: p.y - (p.y - s.view.y) * k, w });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const zoom = (f: number) => setView((v) => { const w = Math.min(6000, Math.max(8, v.w * f)), ratio = size.h / size.w; return { x: v.x + (v.w - w) / 2, y: v.y + ((v.w - w) * ratio) / 2, w }; });

  const selEntity = sel?.type === "entity" ? layout?.entities.find((e) => e.id === sel.id) : undefined;
  const selVp = sel?.type === "viewport" ? vpOf(sel.id) : undefined;
  const patchEntity = (patch: Partial<SheetEntity>) => { if (current && selEntity) put({ ...current, entities: current.entities.map((e) => (e.id === selEntity.id ? { ...e, ...patch } : e)) }); };
  const patchVp = (patch: Partial<Viewport>, refit = false) => {
    if (!current || !selVp) return;
    const r = scene.rooms.find((x) => x.id === (patch.roomId ?? selVp.roomId)) ?? room;
    put({ ...current, viewports: current.viewports.map((v) => (v.id === selVp.id ? (refit ? fitViewport(r, scene.items, { ...v, ...patch }) : { ...v, ...patch }) : v)) });
  };
  const patchLayout = (patch: Partial<Layout>) => { if (current) put({ ...current, ...patch }); };
  const erase = () => {
    if (!current || !sel) return;
    put(sel.type === "entity" ? { ...current, entities: current.entities.filter((e) => e.id !== sel.id) } : { ...current, viewports: current.viewports.filter((v) => v.id !== sel.id), entities: current.entities.filter((e) => e.vp !== sel.id) });
    if (sel.id === active) setActive(null);
    setSel(null);
  };
  const duplicate = () => {
    if (!current || !sel) return;
    const id = crypto.randomUUID();
    if (selEntity) { const k = vpOf(selEntity.vp)?.scale ?? 1; put({ ...current, entities: [...current.entities, { ...selEntity, id, pts: selEntity.pts.map((p) => ({ x: p.x + 5 * k, y: p.y + 5 * k })), ...(selEntity.kind === "balloon" ? { text: String(nextNumber()) } : {}) }] }); setSel({ type: "entity", id }); }
    else if (selVp) { put({ ...current, viewports: [...current.viewports, { ...selVp, id, x: selVp.x + 10, y: selVp.y + 10 }] }); setSel({ type: "viewport", id }); }
  };
  const order = (front: boolean) => { if (current && selEntity) { const rest = current.entities.filter((e) => e.id !== selEntity.id); put({ ...current, entities: front ? [...rest, selEntity] : [selEntity, ...rest] }); } };
  const nudge = (dx: number, dy: number) => {
    if (!current || !sel) return;
    if (selEntity) { const k = vpOf(selEntity.vp)?.scale ?? 1; patchEntity({ pts: selEntity.pts.map((p) => ({ x: p.x + dx * k, y: p.y + dy * k })) }); }
    else if (selVp) patchVp({ x: selVp.x + dx, y: selVp.y + dy });
  };
  const addImage = (path: string) => {
    if (!current) return;
    const e: SheetEntity = { ...blankEntity("image", [{ x: P.w / 2 - 60, y: P.h / 2 - 40 }, { x: P.w / 2 + 60, y: P.h / 2 + 40 }]), src: path, layer };
    put({ ...current, entities: [...current.entities, e] });
    setSel({ type: "entity", id: e.id }); setTool("select");
  };
  const uploadImage = async (picked: File) => {
    setBusy(true);
    try { addImage(await uploadProjectFile(orgId, projectId, picked)); }
    catch (error) { toast.error(error instanceof Error ? error.message : tr("The picture could not be uploaded")); }
    finally { setBusy(false); }
  };
  const exportSvg = () => {
    if (!svg.current || !layout) return;
    const copy = svg.current.cloneNode(true) as SVGSVGElement;
    copy.querySelectorAll("[data-ui]").forEach((n) => n.remove());
    copy.setAttribute("viewBox", `0 0 ${P.w} ${P.h}`); copy.setAttribute("width", `${P.w}mm`); copy.setAttribute("height", `${P.h}mm`);
    copy.removeAttribute("class"); copy.removeAttribute("style");
    download(`${meta.project}-${layout.name}.svg`, new XMLSerializer().serializeToString(copy), "image/svg+xml");
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("input,textarea,select,[contenteditable=true],[role=combobox],[role=listbox]")) return;
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    let used = true;
    if (e.key === "Escape") { if (pts.length) setPts([]); else if (tool !== "select") setTool("select"); else if (sel) setSel(null); else setActive(null); }
    else if (e.key === "Enter") finish();
    else if (e.key === "F8") setOrtho((v) => !v);
    else if (e.key === "F3") setOsnap((v) => !v);
    else if (e.key === "F7") setGrid((v) => !v);
    else if (readonly) used = false;
    // Without a selection these keys do nothing here, so they never reach the cabinets of the model.
    else if (e.key === "Delete" || e.key === "Backspace") { if (sel) erase(); }
    else if (mod && key === "d" && sel) duplicate();
    else if (e.key.startsWith("Arrow")) { const s = e.shiftKey ? 10 : 1; nudge(e.key === "ArrowLeft" ? -s : e.key === "ArrowRight" ? s : 0, e.key === "ArrowUp" ? -s : e.key === "ArrowDown" ? s : 0); }
    else if (!mod && !e.altKey && key === "z") fit();
    else if (!mod && !e.altKey && KEYS[key]) setTool(KEYS[key] ?? "select");
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);

  if (!layout || !current) return null;
  const g = view.w / 170, last = pts[pts.length - 1];
  const preview = ((): SheetEntity | null => {
    const a = pts[0], b = pts[1];
    if (!a || !cursor || tool === "select" || tool === "pan" || tool === "text") return null;
    const make = (kind: SheetEntity["kind"], p: Point[], extra: Partial<SheetEntity> = {}) => ({ ...blankEntity(kind, p), ...extra });
    if (tool === "viewport") return make("rect", [a, cursor], { dash: "dashed" });
    if (tool === "polyline" || tool === "dimchain") return make("polyline", [...pts, cursor]);
    if (tool === "dim" || tool === "dimlinear") return b ? make("dim", [a, b], dimPlace(tool, a, b, cursor)) : make("line", [a, cursor]);
    if (tool === "leader") return make("leader", [a, cursor], { text: "Note" });
    if (tool === "balloon") return make("balloon", [cursor, a], { text: String(nextNumber()) });
    return make(tool, [a, cursor]);
  })();
  const grips: { p: Point; index: number }[] = selEntity ? [...paperPts(selEntity).map((p, index) => ({ p, index })), ...(selEntity.kind === "dim" ? (() => { const pp = paperPts(selEntity), a = pp[0], b = pp[1]; if (!a || !b) return []; const [A, B] = dimLine(selEntity, a, a, b, 1); return [{ p: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, index: -1 }]; })() : [])] : [];
  const hint = readonly ? "You can view, zoom and print these sheets." : pts.length && (tool === "dim" || tool === "dimlinear") ? (pts.length === 1 ? "Click the second point." : "Click where the dimension line goes.") : pts.length && tool !== "polyline" && tool !== "dimchain" ? "Click the second point. Hold Shift to keep it straight." : active && tool === "select" ? "Working inside the view: drag to move the model, wheel to change its scale, draw to add notes that follow it. Esc or double-click outside to leave." : TOOLS.find((t) => t[0] === tool)?.[3] ?? "";
  const sourceOptions: [string, string][] = [["plan", "Floor plan"], ...room.walls.filter((w) => distance(w.a, w.b) > 1).map((w, i): [string, string] => [`wall:${w.id}`, tr`Elevation wall ${i + 1}`]), ["section", "Section (slice)"], ["table", "Cabinet list"]];
  const bb = bounds(room);
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, Glyph: typeof Ruler, key: string) => <Button size="sm" variant={on ? "secondary" : "ghost"} className="h-7 gap-1 px-2 text-[11px]" aria-pressed={on} title={`${label} (${key})`} onClick={() => set(!on)}><Glyph />{tx(label)}</Button>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border bg-background px-2 py-1">
        {TOOLS.filter((t) => !readonly || t[0] === "select" || t[0] === "pan").map(([id, label, Glyph]) => (
          <Button key={id} size="icon" variant={tool === id ? "secondary" : "ghost"} className="size-8" aria-pressed={tool === id} aria-label={tx(label)} title={tx(label)} onClick={() => setTool(id)}><Glyph /></Button>
        ))}
        {!readonly && <>
          <div className="w-40"><Pick label={tr("View to place")} value={sourceOptions.some((o) => o[0] === source) ? source : "plan"} options={sourceOptions} onChange={(v) => { setSource(v); setTool("viewport"); }} /></div>
          <Button size="sm" variant="ghost" className="h-8 gap-1 px-2 text-xs" disabled={busy} onClick={() => file.current?.click()}><ImagePlus />{tr("Picture")}</Button>
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadImage(f); }} />
          {scene.renders.length > 0 && <div className="w-36"><Select value="" onValueChange={addImage}><SelectTrigger className="h-8 text-xs" aria-label={tr("Place a saved render")}><Images className="size-3.5" /><SelectValue placeholder={tr("Render")} /></SelectTrigger><SelectContent>{scene.renders.map((r) => <SelectItem key={r.id} value={r.path}>{tx(r.name) || tr("Render")}</SelectItem>)}</SelectContent></Select></div>}
        </>}
        <span className="mx-1 h-5 w-px bg-border" />
        {toggle("Snap", osnap, setOsnap, Magnet, "F3")}{toggle("Ortho", ortho, setOrtho, CornerDownRight, "F8")}{toggle("Grid", grid, setGrid, Grid3x3, "F7")}
        <Button size="icon" variant="ghost" className="size-8" title={tr("Show the whole sheet (Z)")} aria-label={tr("Show the whole sheet")} onClick={fit}><Maximize /></Button>
        <span className="min-w-0 flex-1" />
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={exportSvg}><Download />{tr("SVG")}</Button>
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setPrinting([layout])}><Printer />{tr("Print / PDF")}</Button>
        <Button size="sm" className="h-8 text-xs" onClick={() => setPrinting(layouts)}><Files />{tr("Print all")}</Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div ref={box} className={`relative min-h-0 flex-1 touch-none overflow-hidden bg-muted ${tool === "pan" ? "cursor-grab" : tool === "select" ? "" : "cursor-crosshair"}`}>
            <svg ref={svg} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={tr`${layout.name} sheet`} className="absolute inset-0 h-full w-full select-none" viewBox={`${view.x} ${view.y} ${view.w} ${(view.w * size.h) / size.w}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
              <rect data-ui x={3} y={3} width={P.w} height={P.h} fill="#000" opacity={0.12} />
              <SheetContent layout={layout} scene={scene} meta={meta} page={layouts.findIndex((l) => l.id === layout.id) + 1} pages={layouts.length} imgs={imgs} hidden={hidden} hooks={hooks} />
              <g data-ui>
                {grid && view.w < 260 && <g stroke={SOFT} strokeWidth={view.w / 2500} opacity={0.25} pointerEvents="none">{Array.from({ length: Math.floor(P.w / 10) + 1 }, (_, i) => <line key={`x${i}`} x1={i * 10} y1={0} x2={i * 10} y2={P.h} />)}{Array.from({ length: Math.floor(P.h / 10) + 1 }, (_, i) => <line key={`y${i}`} x1={0} y1={i * 10} x2={P.w} y2={i * 10} />)}</g>}
                {layout.viewports.map((vp) => (vp.id === active || vp.id === selVp?.id || !vp.border) && <rect key={vp.id} x={vp.x} y={vp.y} width={vp.w} height={vp.h} fill="none" stroke={vp.id === active || vp.id === selVp?.id ? PICK : SOFT} strokeWidth={vp.id === active ? g * 0.7 : g * 0.25} {...(vp.id === active || vp.id === selVp?.id ? {} : { strokeDasharray: `${g} ${g}` })} pointerEvents="none" />)}
                {preview && <g pointerEvents="none"><EntityArt e={preview} k={1} tint={PICK} /></g>}
                {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={g * 0.5} fill={PICK} pointerEvents="none" />)}
                {cursor && tool !== "select" && tool !== "pan" && <g stroke={PICK} strokeWidth={g * 0.15} pointerEvents="none"><line x1={cursor.x - g * 1.5} y1={cursor.y} x2={cursor.x + g * 1.5} y2={cursor.y} /><line x1={cursor.x} y1={cursor.y - g * 1.5} x2={cursor.x} y2={cursor.y + g * 1.5} /></g>}
                {!readonly && tool === "select" && grips.map(({ p, index }) => <rect key={index} x={p.x - g * 0.6} y={p.y - g * 0.6} width={g * 1.2} height={g * 1.2} fill={index < 0 ? PAPER : PICK} stroke={PICK} strokeWidth={g * 0.15} style={{ cursor: "move" }} onPointerDown={(e) => { if (e.button !== 0 || !selEntity) return; e.stopPropagation(); begin("grip", selEntity.id, index, e); }} />)}
                {!readonly && tool === "select" && selVp && [[selVp.x, selVp.y], [selVp.x + selVp.w, selVp.y], [selVp.x + selVp.w, selVp.y + selVp.h], [selVp.x, selVp.y + selVp.h]].map(([x, y], index) => <rect key={index} x={(x ?? 0) - g * 0.6} y={(y ?? 0) - g * 0.6} width={g * 1.2} height={g * 1.2} fill={PICK} style={{ cursor: index % 2 ? "nesw-resize" : "nwse-resize" }} onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); begin("vpgrip", selVp.id, index, e); }} />)}
              </g>
            </svg>
            <div className="absolute bottom-2 right-2 flex overflow-hidden rounded-md border border-border bg-background shadow-sm">
              <Button size="icon" variant="ghost" className="size-8 rounded-none" aria-label={tr("Zoom in")} onClick={() => zoom(0.75)}><Plus /></Button>
              <Button size="icon" variant="ghost" className="size-8 rounded-none" aria-label={tr("Zoom out")} onClick={() => zoom(1 / 0.75)}><Minus /></Button>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-2 py-1 font-mono text-[11px] text-muted-foreground">
            <span className="min-w-0 flex-1 truncate font-sans">{tx(hint)}</span>
            {cursor && tool !== "select" && <span>{fmt(cursor.x)}, {fmt(cursor.y)} {tr("mm")}{last ? ` · ${fmt(distance(last, cursor))}` : ""}</span>}
            <span>{Math.round((size.w / view.w) * 26.5)}%</span>
          </div>
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-border bg-background px-2 py-1" role="tablist" aria-label={tr("Sheets")}>
            {layouts.map((l) => <button key={l.id} type="button" role="tab" aria-selected={l.id === layout.id} onClick={() => setLayoutId(l.id)} className={`shrink-0 whitespace-nowrap rounded-t-md border-b-2 px-3 py-1 text-xs ${l.id === layout.id ? "border-primary bg-muted font-medium" : "border-transparent text-muted-foreground hover:bg-muted"}`}>{tx(l.name)}</button>)}
            {!readonly && <>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs" onClick={() => { const l = blankLayout(room.id, `Sheet ${layouts.length + 1}`); saveAll([...layouts, l]); setLayoutId(l.id); }}><Plus />{tr("New sheet")}</Button>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs" onClick={() => { const l = copyLayout(current, `${current.name} copy`); saveAll([...layouts, l]); setLayoutId(l.id); }}><Copy />{tr("Copy sheet")}</Button>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs" title={tr("Adds a floor plan, an elevation per wall and the cabinet list")} onClick={() => saveAll([...layouts, ...standardLayouts(room, scene.items)])}><LayoutTemplate />{tr("Standard set")}</Button>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs" disabled={layouts.length < 2} onClick={() => { if (window.confirm(tr`Delete the sheet "${current.name}"?`)) { saveAll(layouts.filter((l) => l.id !== current.id)); setLayoutId(""); } }}><Trash2 />{tr("Delete sheet")}</Button>
            </>}
          </div>
        </div>
        <aside className="hidden w-64 shrink-0 space-y-3 overflow-y-auto border-l border-border bg-background p-3 md:block" aria-label={tr("Sheet properties")}>
          {selEntity ? <>
            <h3 className="text-xs font-semibold capitalize">{selEntity.kind === "dim" ? tr("Dimension") : selEntity.kind === "balloon" ? tr("Number") : selEntity.kind === "cloud" ? tr("Revision cloud") : selEntity.kind === "image" ? tr("Picture") : tx(selEntity.kind)}</h3>
            {selEntity.vp && <p className="text-[11px] text-muted-foreground">{tr("Tied to a view: it moves and scales with the model.")}</p>}
            {["text", "leader", "dim", "balloon"].includes(selEntity.kind) && <Field label={selEntity.kind === "dim" ? tr("Text (empty = measured size)") : tr("Text")}><Textarea autoFocus={selEntity.kind !== "dim"} rows={selEntity.kind === "text" || selEntity.kind === "leader" ? 4 : 1} className="min-h-0 text-xs" value={selEntity.text} disabled={readonly} onFocus={(e) => { if (["Text", "Note"].includes(e.target.value)) e.target.select(); }} onChange={(e) => patchEntity({ text: e.target.value.slice(0, 2000) })} /></Field>}
            <div className="grid grid-cols-2 gap-2">
              {["text", "leader", "dim", "balloon"].includes(selEntity.kind) && <Field label={tr("Text height (mm)")}><Num label={tr("Text height")} value={selEntity.size} step={0.5} disabled={readonly} onChange={(v) => patchEntity({ size: Math.min(100, Math.max(0.5, v)) })} /></Field>}
              <Field label={tr("Line width (mm)")}><Num label={tr("Line width")} value={selEntity.weight} step={0.05} disabled={readonly} onChange={(v) => patchEntity({ weight: Math.min(5, Math.max(0.05, v)) })} /></Field>
              <Field label={tr("Colour")}><Input type="color" aria-label={tr("Colour")} className="h-8 p-1" value={selEntity.color} disabled={readonly} onChange={(e) => patchEntity({ color: e.target.value })} /></Field>
              <Field label={tr("Line type")}><Pick label={tr("Line type")} value={selEntity.dash} disabled={readonly} options={[["solid", "Continuous"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["center", "Centre line"]]} onChange={(v) => patchEntity({ dash: v as SheetEntity["dash"] })} /></Field>
              {["rect", "circle", "cloud", "text", "image"].includes(selEntity.kind) && <Field label={selEntity.kind === "image" ? tr("Frame") : tr("Fill")}><Pick label={tr("Fill")} value={selEntity.fill} disabled={readonly} options={selEntity.kind === "image" ? [["none", "None"], ["white", "Border"]] : [["none", "None"], ["white", "White"], ["tint", "Tint"]]} onChange={(v) => patchEntity({ fill: v as SheetEntity["fill"] })} /></Field>}
              {selEntity.kind === "text" && <Field label={tr("Rotation (°)")}><Num label={tr("Rotation")} value={selEntity.rot} step={15} disabled={readonly} onChange={(v) => patchEntity({ rot: v })} /></Field>}
              {selEntity.kind === "dim" && <Field label={tr("Direction")}><Pick label={tr("Direction")} value={selEntity.style || "aligned"} disabled={readonly} options={[["aligned", "Aligned"], ["horizontal", "Horizontal"], ["vertical", "Vertical"]]} onChange={(v) => patchEntity({ style: v })} /></Field>}
              {selEntity.kind === "dim" && <Field label={tr("Line distance (mm)")}><Num label={tr("Line distance")} value={selEntity.offset} disabled={readonly} onChange={(v) => patchEntity({ offset: v })} /></Field>}
              {selEntity.kind === "balloon" && <Field label={tr("Shape")}><Pick label={tr("Shape")} value={selEntity.style || "circle"} disabled={readonly} options={[["circle", "Circle"], ["square", "Square"], ["hexagon", "Hexagon"]]} onChange={(v) => patchEntity({ style: v })} /></Field>}
              <Field label={tr("Layer")}><Pick label={tr("Layer")} value={layers.some((l) => l.name === selEntity.layer) ? selEntity.layer : "0"} disabled={readonly} options={layers.map((l): [string, string] => [l.name, l.name])} onChange={(v) => patchEntity({ layer: v })} /></Field>
            </div>
            {!readonly && <div className="grid grid-cols-2 gap-1">
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => order(true)}><ArrowUp />{tr("To front")}</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => order(false)}><ArrowDown />{tr("To back")}</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={duplicate}><Copy />{tr("Copy")}</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={erase}><Trash2 />{tr("Delete")}</Button>
            </div>}
          </> : selVp ? <>
            <h3 className="text-xs font-semibold">{tr("View")}</h3>
            <Field label={tr("Title")}><Input className="h-8 text-xs" value={selVp.title} disabled={readonly} onChange={(e) => patchVp({ title: e.target.value.slice(0, 120) })} /></Field>
            {scene.rooms.length > 1 && <Field label={tr("Room")}><Pick label={tr("Room")} value={selVp.roomId} disabled={readonly} options={scene.rooms.map((r): [string, string] => [r.id, r.name])} onChange={(v) => patchVp({ roomId: v, wallId: null }, true)} /></Field>}
            <Field label={tr("Shows")}><Pick label={tr("Shows")} value={selVp.source} disabled={readonly} options={[["plan", "Floor plan"], ["wall", "Wall elevation"], ["section", "Section (slice)"], ["table", "Cabinet list"]]} onChange={(v) => patchVp({ source: v as Viewport["source"] }, true)} /></Field>
            {selVp.source === "wall" && <Field label={tr("Wall")}><Pick label={tr("Wall")} value={selVp.wallId ?? roomOf(selVp)?.walls[0]?.id ?? ""} disabled={readonly} options={(roomOf(selVp)?.walls ?? []).map((w, i): [string, string] => [w.id, `Wall ${i + 1}`])} onChange={(v) => patchVp({ wallId: v }, true)} /></Field>}
            {selVp.source === "section" && <div className="grid grid-cols-2 gap-2">
              <Field label={tr("Slice across")}><Pick label={tr("Slice across")} value={selVp.axis} disabled={readonly} options={[["x", "Width (X)"], ["y", "Depth (Y)"]]} onChange={(v) => patchVp({ axis: v as "x" | "y", pos: Math.round(v === "x" ? bb.x + bb.width / 2 : bb.y + bb.height / 2) }, true)} /></Field>
              <Field label={tr("Position (mm)")}><Num label={tr("Slice position")} value={selVp.pos} step={50} disabled={readonly} onChange={(v) => patchVp({ pos: v })} /></Field>
              <div className="col-span-2"><Check label={tr("Look the other way")} checked={selVp.flip} disabled={readonly} onChange={(v) => patchVp({ flip: v })} /></div>
            </div>}
            {selVp.source === "table" ? <Field label={tr("First row")}><Num label={tr("First row")} value={selVp.start + 1} disabled={readonly} onChange={(v) => patchVp({ start: Math.max(0, Math.round(v) - 1) })} /></Field> : <div className="grid grid-cols-2 gap-2">
              <Field label={tr("Scale")}><Pick label={tr("Scale")} value={SCALES.includes(selVp.scale) ? String(selVp.scale) : "custom"} disabled={readonly || selVp.locked} options={[...SCALES.map((n): [string, string] => [String(n), `1:${n}`]), ["custom", `1:${fmt(selVp.scale)} (own)`]]} onChange={(v) => { if (v !== "custom") patchVp({ scale: Number(v) }); }} /></Field>
              <Field label={tr("Own scale 1:")}><Num label={tr("Own scale")} value={selVp.scale} disabled={readonly || selVp.locked} onChange={(v) => patchVp({ scale: Math.min(2000, Math.max(0.5, v)) })} /></Field>
            </div>}
            <div className="grid grid-cols-2 gap-2">
              <Field label={tr("Width (mm)")}><Num label={tr("View width")} value={selVp.w} disabled={readonly} onChange={(v) => patchVp({ w: Math.max(10, v) })} /></Field>
              <Field label={tr("Height (mm)")}><Num label={tr("View height")} value={selVp.h} disabled={readonly} onChange={(v) => patchVp({ h: Math.max(10, v) })} /></Field>
            </div>
            <div className="space-y-1.5">
              <Check label={tr("Lock scale and position")} checked={selVp.locked} disabled={readonly} onChange={(v) => patchVp({ locked: v })} />
              <Check label={tr("Frame around the view")} checked={selVp.border} disabled={readonly} onChange={(v) => patchVp({ border: v })} />
              {selVp.source !== "table" && <Check label={tr("Automatic dimensions")} checked={selVp.dims} disabled={readonly} onChange={(v) => patchVp({ dims: v })} />}
              {selVp.source !== "table" && <Check label={tr("Cabinet numbers")} checked={selVp.numbers} disabled={readonly} onChange={(v) => patchVp({ numbers: v })} />}
            </div>
            {!readonly && <div className="grid grid-cols-2 gap-1">
              {selVp.source !== "table" && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={selVp.locked} onClick={() => patchVp({}, true)}><Maximize />{tr("Fit model")}</Button>}
              {selVp.source !== "table" && <Button size="sm" variant={active === selVp.id ? "secondary" : "outline"} className="h-8 text-xs" onClick={() => setActive(active === selVp.id ? null : selVp.id)}><Frame />{active === selVp.id ? tr("Leave view") : tr("Work inside")}</Button>}
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={duplicate}><Copy />{tr("Copy")}</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={erase}><Trash2 />{tr("Delete")}</Button>
            </div>}
          </> : <>
            <h3 className="text-xs font-semibold">{tr("Page setup")}</h3>
            <Field label={tr("Sheet name")}><Input className="h-8 text-xs" value={current.name} disabled={readonly} onChange={(e) => { if (e.target.value) patchLayout({ name: e.target.value.slice(0, 80) }); }} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={tr("Paper")}><Pick label={tr("Paper")} value={current.paper} disabled={readonly} options={Object.keys(SHEETS).map((p): [string, string] => [p, p])} onChange={(v) => patchLayout({ paper: v as Layout["paper"] })} /></Field>
              <Field label={tr("Direction")}><Pick label={tr("Paper direction")} value={current.portrait ? "portrait" : "landscape"} disabled={readonly} options={[["landscape", "Landscape"], ["portrait", "Portrait"]]} onChange={(v) => patchLayout({ portrait: v === "portrait" })} /></Field>
            </div>
            <Check label={tr("Title block")} checked={current.titleBlock} disabled={readonly} onChange={(v) => patchLayout({ titleBlock: v })} />
            {current.titleBlock && <div className="grid grid-cols-2 gap-2">
              {([["title", "Drawing title"], ["number", "Drawing no."], ["drawnBy", "Drawn by"], ["checkedBy", "Checked by"], ["date", "Date"]] as const).map(([key, text]) => <Field key={key} label={tx(text)}><Input className="h-8 text-xs" value={current.fields[key]} placeholder={key === "title" ? tx(current.name) : key === "date" ? tr("Today") : ""} disabled={readonly} onChange={(e) => patchLayout({ fields: { ...current.fields, [key]: e.target.value.slice(0, 40) } })} /></Field>)}
            </div>}
            <div className="border-t border-border pt-3">
              <h3 className="mb-1 text-xs font-semibold">{tr("Layers")}</h3>
              {layers.map((l) => (
                <div key={l.name} className={`flex items-center gap-1 rounded px-1 py-0.5 text-xs ${layer === l.name ? "bg-muted font-medium" : ""}`}>
                  <button type="button" className="min-w-0 flex-1 truncate text-left" title={tr("Draw on this layer")} onClick={() => setLayer(l.name)}>{tx(l.name)}</button>
                  <Button size="icon" variant="ghost" className="size-6" aria-label={l.visible ? tr`Hide layer ${l.name}` : tr`Show layer ${l.name}`} disabled={readonly} onClick={() => onChange({ ...scene, sheetLayers: layers.map((x) => (x.name === l.name ? { ...x, visible: !x.visible } : x)) })}>{l.visible ? <Eye /> : <EyeOff />}</Button>
                  <Button size="icon" variant={l.locked ? "secondary" : "ghost"} className="size-6" aria-label={l.locked ? tr`Unlock layer ${l.name}` : tr`Lock layer ${l.name}`} disabled={readonly} onClick={() => onChange({ ...scene, sheetLayers: layers.map((x) => (x.name === l.name ? { ...x, locked: !x.locked } : x)) })}><Lock /></Button>
                  <Button size="icon" variant="ghost" className="size-6" aria-label={tr`Delete layer ${l.name}`} disabled={readonly || l.name === "0"} onClick={() => { if (layer === l.name) setLayer("0"); onChange({ ...scene, sheetLayers: layers.filter((x) => x.name !== l.name), layouts: scene.layouts.map((s) => ({ ...s, entities: s.entities.map((e) => (e.layer === l.name ? { ...e, layer: "0" } : e)) })) }); }}><Trash2 /></Button>
                </div>
              ))}
              {!readonly && <form className="mt-1 flex gap-1" onSubmit={(e) => { e.preventDefault(); const name = newLayer.trim().slice(0, 40); if (!name || layers.some((l) => l.name === name)) return; onChange({ ...scene, sheetLayers: [...layers, { name, visible: true, locked: false }] }); setLayer(name); setNewLayer(""); }}>
                <Input aria-label={tr("New layer name")} className="h-7 text-xs" placeholder={tr("New layer")} value={newLayer} onChange={(e) => setNewLayer(e.target.value)} /><Button type="submit" size="icon" variant="outline" className="size-7 shrink-0" aria-label={tr("Add layer")}><Plus /></Button>
              </form>}
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{tr("New drawing goes on the highlighted layer. Hidden layers are not printed.")}</p>
            </div>
          </>}
        </aside>
      </div>
      {printing && createPortal(
        <div className="print-sheets">
          <style>{tr`@page { size: ${P.w}mm ${P.h}mm; margin: 0; }`}</style>
          {printing.map((l) => { const s = sheetSize(l); return <svg key={l.id} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${s.w} ${s.h}`} width={`${s.w}mm`} height={`${s.h}mm`}><SheetContent layout={l} scene={scene} meta={meta} page={layouts.findIndex((x) => x.id === l.id) + 1} pages={layouts.length} imgs={imgs} hidden={hidden} /></svg>; })}
        </div>,
        document.body,
      )}
    </div>
  );
}
