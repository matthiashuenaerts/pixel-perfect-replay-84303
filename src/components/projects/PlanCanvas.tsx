import { tr, tx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { cabinetName } from "@/lib/planner/cabinet";
import { Stage, Layer, Line, Rect, Text, Group, Circle, Arc } from "react-konva";
import type Konva from "konva";
import { ArrowLeftRight, Crosshair, Maximize, Minus, Plus, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { bounds, distance, hangItem, isSkew, snapPoint, snapPlacement } from "@/lib/planner/geometry";
import { alongSegment, hangLayout, referenceSegments, resolveSnap, segmentAngle, snapSegments, type Segment, type Snap } from "@/lib/planner/layout";
import { addLines, applyErase, applyFillet, applyOffset, arc3, circlePoints, offsetPolyline, ortho, parseEntry, pickLine, rectPoints, type LinePick } from "@/lib/planner/draft";
import { plateOutline } from "@/lib/planner/plates";
import type { RoomPlate } from "@/lib/planner/model";
import type { Room, Placed, Point, Feature, Tool, PlanLayers } from "@/lib/planner/model";
type Props = {
  room: Room;
  plates?: RoomPlate[];
  items: Placed[];
  selected: string[];
  tool: Tool;
  grid: boolean;
  dimensions: boolean;
  layers: PlanLayers;
  onSelect: (id: string, add: boolean) => void;
  onWall: (a: Point, b: Point) => void;
  onFeature: (kind: Feature["kind"], p: Point) => void;
  onMove: (id: string, p: Point) => void;
  onDrop: (id: string, p: Point) => void;
  collisions: Set<string>;
  readonly: boolean;
  snap: boolean;
  onJunction: (origin: Point, target: Point) => void;
  /** A cabinet dropped by the attach tool. */
  onPlace: (item: Placed) => void;
  /** A layout aligned by the align tool: turned around `pivot`, then shifted. */
  onLayoutMove: (source: string, pivot: Point, degrees: number, dx: number, dy: number) => void;
  /** Walls and layout lines changed by the drawing tools. */
  onRoom: (patch: Pick<Room, "walls" | "references">) => void;
};
type Lay = { step: "grab" } | { step: "target"; source: string; grab: Point; angle: number | null; turn: number };
type DrawTool = "line" | "rect" | "circle" | "arc" | "fillet" | "offset" | "erase";
const DRAW_TOOLS: [DrawTool, string, string][] = [["line", "Line", "L"], ["rect", "Rectangle", "R"], ["circle", "Circle", "C"], ["arc", "Arc", "A"], ["fillet", "Fillet", "F"], ["offset", "Offset", "O"], ["erase", "Erase", "E"]];
const WCS = { x: "#dc2626", y: "#16a34a" } as const;
/** The WCS axes can be caught like any other line, so a layout or cabinet can be put on the origin. */
const WCS_SEGS: Segment[] = [{ a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, source: "wall" }, { a: { x: 0, y: 0 }, b: { x: 0, y: -1000 }, source: "wall" }];
type Attach = { step: "item" } | { step: "grab"; id: string } | { step: "target"; id: string; local: [number, number]; turn: number };
const SNAP_COLOR = { end: "#16a34a", mid: "#2563eb", line: "#ea580c", free: "#64748b" } as const;
/** Corners, side middles and centre of a cabinet, in its own millimetres. */
const grabPoints = (i: Placed): [number, number][] => [[0, 0], [i.w, 0], [i.w, i.d], [0, i.d], [i.w / 2, 0], [i.w, i.d / 2], [i.w / 2, i.d], [0, i.d / 2], [i.w / 2, i.d / 2]];
const grabWorld = (i: Placed, l: [number, number]): Point => { const a = (i.rotation * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a); return { x: i.x + l[0] * c - l[1] * n, y: i.y + l[0] * n + l[1] * c }; };
export default function PlanCanvas(props: Props) {
  const {
    room,
    items,
    selected,
    tool,
    grid,
    dimensions,
    layers,
    onSelect,
    onWall,
    onFeature,
    onMove,
    onDrop,
    collisions,
    readonly,
    snap,
    onJunction,
    onPlace,
    onLayoutMove,
    onRoom,
  } = props;
  const container = useRef<HTMLDivElement>(null),
    stage = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ width: 700, height: 620 }),
    [view, setView] = useState({ x: 70, y: 70, scale: 0.12 });
  const [start, setStart] = useState<Point | null>(null),
    [cursor, setCursor] = useState<Point | null>(null);
  const pinch = useRef<{ distance: number; center: Point } | null>(null);
  const [guide, setGuide] = useState<Point | null>(null);
  const [snapAt, setSnapAt] = useState<Snap | null>(null), [hover, setHover] = useState<Point | null>(null);
  const [att, setAtt] = useState<Attach>({ step: "item" }), [lay, setLay] = useState<Lay>({ step: "grab" });
  const [dt, setDt] = useState<DrawTool>("line"), [drawAs, setDrawAs] = useState<"wall" | "layout">("wall"), [pts, setPts] = useState<Point[]>([]), [chain, setChain] = useState<Point | null>(null);
  const [typed, setTyped] = useState(""), [orthoOn, setOrthoOn] = useState(false), [radius, setRadius] = useState("50"), [offsetBy, setOffsetBy] = useState("100"), [thick, setThick] = useState("100");
  const [picked, setPicked] = useState<{ pick: LinePick; near: Point } | null>(null), [at, setAt] = useState<Point | null>(null), [wcs, setWcs] = useState(true);
  const [ask, setAsk] = useState<{ segment: Segment; corner: Point; value: string; screen: Point } | null>(null);
  const [free, setFree] = useState(false);
  const attId = att.step === "item" ? undefined : att.id;
  /** Everything a point can catch on; the cabinet being attached is left out. */
  const segs = useMemo(() => [...snapSegments(room, items, attId), ...WCS_SEGS], [room, items, attId]);
  const laySegs = useMemo(() => referenceSegments(room.references), [room.references]);
  const laySource = lay.step === "target" ? lay.source : null;
  /** While a layout hangs on the pointer its own lines are no target. */
  const targets = useMemo(() => (laySource === null ? segs : segs.filter((g) => !(g.source === "layout" && g.layout === laySource))), [segs, laySource]);
  const drawSegs = useMemo<Segment[]>(() => [...referenceSegments(room.references), ...room.walls.map((w) => ({ a: w.a, b: w.b, source: "wall" as const }))], [room.references, room.walls]);
  const [wallLength, setWallLength] = useState("3000");
  const [wallAngle, setWallAngle] = useState("0");
  const tolerance = Math.min(200, 12 / view.scale);
  const [colors, setColors] = useState({
    background: "",
    foreground: "",
    muted: "",
    accent: "",
    border: "",
    danger: "",
    secondary: "",
    hint: "",
  });
  const viewRef = useRef(view);
  viewRef.current = view;
  const zoom = (factor: number, p: Point) =>
    setView((v) => {
      const scale = Math.max(0.015, Math.min(2, v.scale * factor)),
        k = scale / v.scale;
      return { scale, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k };
    });
  function fit() {
    const b = bounds(room, items);
    const scale = Math.min(
      (size.width - 120) / (b.width + 200),
      (size.height - 100) / (b.height + 200),
    );
    setView({
      scale: Math.max(0.015, scale),
      x: (size.width - b.width * scale) / 2 - b.x * scale,
      y: (size.height - b.height * scale) / 2 - b.y * scale,
    });
  }
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize({
          width: entry.contentRect.width,
          height: Math.max(480, entry.contentRect.height),
        });
    });
    observer.observe(el);
    const readColors = () => {
      const s = getComputedStyle(document.documentElement);
      setColors({
        background: s.getPropertyValue("--card"),
        foreground: s.getPropertyValue("--foreground"),
        muted: s.getPropertyValue("--muted"),
        accent: s.getPropertyValue("--accent"),
        border: s.getPropertyValue("--border"),
        danger: s.getPropertyValue("--destructive"),
        secondary: s.getPropertyValue("--secondary"),
        hint: s.getPropertyValue("--muted-foreground"),
      });
    };
    readColors();
    const theme = new MutationObserver(readColors);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect(),
        dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      zoom(Math.exp(-dy * 0.0015), { x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      theme.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, []);
  useEffect(() => {
    fit();
    setStart(null);
  }, [room.id, size.width, size.height]);
  useEffect(() => {
    setStart(null); setSnapAt(null); setAsk(null); setLay({ step: "grab" }); setHover(null); setPts([]); setChain(null); setTyped(""); setPicked(null);
    const one = selected.length === 1 ? items.find((i) => i.id === selected[0] && i.roomId === room.id && !i.locked) : undefined;
    setAtt(tool === "attach" && one ? { step: "grab", id: one.id } : { step: "item" });
  }, [tool]);
  useEffect(() => {
    if (tool !== "attach" && tool !== "layout" && tool !== "draw") return;
    const key = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (tool === "draw") { drawKey.current(e); return; }
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        const by = e.shiftKey ? 270 : 90;
        if (tool === "attach") setAtt((a) => (a.step === "target" ? { ...a, turn: (a.turn + by) % 360 } : a));
        else setLay((l) => (l.step === "target" ? { ...l, turn: (l.turn + by) % 360 } : l));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tool]);
  /** While drawing a wall: layout and wall points first, then the grid and straight angles. */
  function wallSnap(p: Point): { point: Point; snap: Snap | null } {
    if (!snap) return { point: p, snap: null };
    const s = resolveSnap(p, drawSegs, tolerance, tolerance * 0.7);
    if (s.kind !== "free") return { point: { x: Math.round(s.point.x), y: Math.round(s.point.y) }, snap: s };
    return { point: snapPoint(p, room.walls, start ?? undefined, tolerance), snap: null };
  }
  const hang = (item: Placed, a: { local: [number, number]; turn: number }, s: Snap) =>
    hangItem(item, [a.local[0], 0, a.local[1]], { x: s.point.x, y: s.point.y, z: item.z }, (s.kind !== "free" && isSkew(s.angle) ? s.angle : item.rotation) + a.turn);
  /** The point a drawing click lands on: line ends and middles first, then straight (ortho), then lines and the grid. */
  function drawPoint(raw: Point, shift: boolean): { point: Point; snap: Snap | null } {
    const last = pts[pts.length - 1];
    const s: Snap = snap ? resolveSnap(raw, segs, tolerance, tolerance * 0.7) : { kind: "free", point: raw };
    if (s.kind === "end" || s.kind === "mid") return { point: s.point, snap: s };
    if (last && orthoOn !== shift) { const o = ortho(last, raw); return { point: { x: Math.round(o.x), y: Math.round(o.y) }, snap: null }; }
    if (s.kind === "line") return { point: s.point, snap: s };
    return { point: snap ? snapPoint(raw, room.walls, last, tolerance) : { x: Math.round(raw.x), y: Math.round(raw.y) }, snap: null };
  }
  const drawCommit = (lines: Point[][]) => onRoom(addLines(room, lines, drawAs, Math.max(10, Number(thick) || 100)));
  const drawStop = () => { setPts([]); setChain(null); setTyped(""); setPicked(null); };
  function drawAdd(point: Point) {
    setTyped("");
    const a = pts[0];
    if (dt === "line") {
      if (!a) { setPts([point]); setChain(point); }
      else if (distance(a, point) > 1) { drawCommit([[a, point]]); if (chain && distance(chain, point) < 1) drawStop(); else setPts([point]); }
    } else if (dt === "rect") {
      if (!a) setPts([point]);
      else { if (Math.abs(a.x - point.x) > 1 && Math.abs(a.y - point.y) > 1) drawCommit([rectPoints(a, point)]); setPts([]); }
    } else if (dt === "circle") {
      if (!a) setPts([point]);
      else { if (distance(a, point) > 1) drawCommit([circlePoints(a, distance(a, point))]); setPts([]); }
    } else if (dt === "arc") {
      const via = pts[1];
      if (!a || !via) setPts([...pts, point]);
      else { drawCommit([arc3(a, via, point)]); setPts([]); }
    }
  }
  function drawPick(p: Point) {
    const hit = pickLine(room, p, tolerance);
    if (dt === "erase") { if (hit) onRoom(applyErase(room, hit)); return; }
    if (!picked) { if (hit) setPicked({ pick: hit, near: p }); return; }
    if (dt === "fillet") {
      if (!hit) return;
      const next = applyFillet(room, picked.pick, picked.near, hit, p, Math.max(0, Number(radius) || 0));
      if (next) onRoom(next); else toast.error(tr("These two lines cannot be joined with this radius"));
    } else {
      const next = applyOffset(room, picked.pick, Number(offsetBy) || 0, p);
      if (next) onRoom(next); else toast.error(tr("Fill in an offset distance above 0"));
    }
    setPicked(null);
  }
  const shapeTool = dt === "line" || dt === "rect" || dt === "circle" || dt === "arc";
  const drawKey = useRef<(e: KeyboardEvent) => void>(() => {});
  drawKey.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || readonly) return;
    const k = e.key;
    if (/^[0-9.,@<-]$/.test(k)) { e.preventDefault(); setTyped((v) => (v + k).slice(0, 24)); return; }
    if (k === "Backspace") { e.preventDefault(); setTyped((v) => v.slice(0, -1)); return; }
    if (k === "Enter") {
      e.preventDefault();
      if (!typed) { drawStop(); return; }
      const p = shapeTool ? parseEntry(typed, pts[pts.length - 1] ?? null, cursor) : null;
      if (p) drawAdd(p); else if (shapeTool) toast.error(tr("This entry is not understood. Use a length, length<angle, @dx,dy or x,y."));
      setTyped("");
      return;
    }
    if (k === "F8") { e.preventDefault(); setOrthoOn((v) => !v); return; }
    const low = k.toLowerCase();
    if (low === "c" && dt === "line" && chain && pts[0] && distance(chain, pts[0]) > 1) { drawAdd(chain); return; }
    const next = DRAW_TOOLS.find((d) => d[2].toLowerCase() === low);
    if (next) { setDt(next[0]); drawStop(); }
  };
  function place(s: Snap) {
    if (tool === "layout") {
      if (lay.step === "target") { const h = hangLayout(lay.grab, lay.angle, s, lay.turn); onLayoutMove(lay.source, h.pivot, h.degrees, h.dx, h.dy); }
      setAsk(null); setLay({ step: "grab" });
      return;
    }
    const item = items.find((i) => i.id === attId);
    if (item && att.step === "target") onPlace(hang(item, att, s));
    setAsk(null); setAtt({ step: "item" });
  }
  function position(): Point | null {
    const p = stage.current?.getPointerPosition();
    if (!p) return null;
    const v = viewRef.current;
    return { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale };
  }
  function click(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const p = position();
    if (!p) return;
    const empty = e.target === e.target.getStage();
    if (tool === "attach" || tool === "layout") {
      if (readonly || ask) return;
      if (tool === "layout") {
        if (lay.step === "grab") {
          const g = resolveSnap(p, laySegs, tolerance, Infinity);
          if (g.kind !== "free") { setLay({ step: "target", source: g.segment.layout ?? "", grab: g.point, angle: g.angle, turn: 0 }); setHover(p); }
          return;
        }
        const s = resolveSnap(p, targets, tolerance, free ? 0 : Infinity);
        if (s.kind === "line") setAsk({ segment: s.segment, corner: s.corner, value: String(Math.round(s.measure)), screen: stage.current?.getPointerPosition() ?? { x: 80, y: 80 } });
        else place(s);
        return;
      }
      const item = items.find((i) => i.id === attId);
      if (att.step === "item" || !item) return;
      if (att.step === "grab") {
        const local = grabPoints(item).sort((a, b) => distance(p, grabWorld(item, a)) - distance(p, grabWorld(item, b)))[0];
        if (local) setAtt({ step: "target", id: item.id, local, turn: 0 });
        return;
      }
      const s = resolveSnap(p, segs, tolerance, free ? 0 : Infinity);
      // Not on a corner or middle: the nearest line takes the cabinet at a typed distance from its closest corner.
      if (s.kind === "line") setAsk({ segment: s.segment, corner: s.corner, value: String(Math.round(s.measure)), screen: stage.current?.getPointerPosition() ?? { x: 80, y: 80 } });
      else place(s);
      return;
    }
    if (tool === "draw") {
      if (readonly) return;
      if (shapeTool) drawAdd(drawPoint(p, "shiftKey" in e.evt && e.evt.shiftKey).point); else drawPick(p);
      return;
    }
    if (tool === "wall" && !readonly) {
      const snapped = wallSnap(p).point;
      if (!start) setStart(snapped);
      else if (distance(start, snapped) > 10) {
        onWall(start, snapped);
        setStart(room.walls.some((w) => distance(w.a, snapped) < 1 || distance(w.b, snapped) < 1) ? null : snapped);
      }
      return;
    }
    if (tool !== "select" && tool !== "pan" && tool !== "wall" && !readonly) {
      onFeature(tool, p);
      return;
    }
    if (empty) onSelect("", false);
  }
  const b = bounds(room, items);
  const px = (n: number) => n / view.scale;
  const attItem = attId ? items.find((i) => i.id === attId) : undefined;
  const askValue = ask ? Math.max(0, Number(ask.value) || 0) : 0;
  const holding = (tool === "attach" && att.step === "target") || (tool === "layout" && lay.step === "target");
  const attSnap: Snap | null = !holding ? null
    : ask ? { kind: "line", point: alongSegment(ask.segment, ask.corner, askValue), segment: ask.segment, angle: segmentAngle(ask.segment), corner: ask.corner, measure: askValue, length: distance(ask.segment.a, ask.segment.b) }
    : hover ? resolveSnap(hover, targets, tolerance, free ? 0 : Infinity) : null;
  const layHang = tool === "layout" && lay.step === "target" && attSnap ? hangLayout(lay.grab, lay.angle, attSnap, lay.turn) : null;
  const layGrab = tool === "layout" && lay.step === "grab" && hover ? resolveSnap(hover, laySegs, tolerance, Infinity) : null;
  const hoverPick = tool === "draw" && !shapeTool && at && !(dt === "offset" && picked) ? pickLine(room, at, tolerance) : null;
  const firstPt = pts[0], viaPt = pts[1];
  const drawing: Point[] = tool !== "draw" || !cursor || !firstPt ? [] : dt === "line" ? [firstPt, cursor] : dt === "rect" ? rectPoints(firstPt, cursor) : dt === "circle" ? circlePoints(firstPt, distance(firstPt, cursor)) : dt === "arc" ? (viaPt ? arc3(firstPt, viaPt, cursor) : [firstPt, cursor]) : [];
  const offsetGhost = tool === "draw" && dt === "offset" && picked && at ? (picked.pick.kind === "ref" ? offsetPolyline(room.references[picked.pick.index]?.points ?? [], Number(offsetBy) || 0, at, picked.pick.seg) : offsetPolyline([picked.pick.a, picked.pick.b], Number(offsetBy) || 0, at)) : [];
  const drawHint = dt === "line" ? (firstPt ? tr("Click the next point, or type a length and press Enter. C closes the shape, Enter or right-click stops.") : tr("Click the first point."))
    : dt === "rect" ? (firstPt ? tr("Click the opposite corner, or type @width,height.") : tr("Click the first corner."))
    : dt === "circle" ? (firstPt ? tr("Click a point on the circle, or type the radius.") : tr("Click the centre."))
    : dt === "arc" ? (!firstPt ? tr("Click the start of the arc.") : !viaPt ? tr("Click a point the arc passes through.") : tr("Click the end of the arc."))
    : dt === "fillet" ? (picked ? tr("Click the second line, on the part you want to keep.") : tr("Click the first line, on the part you want to keep. Radius 0 makes a sharp corner."))
    : dt === "offset" ? (picked ? tr("Click on the side where the copy must come.") : tr("Click the line or wall to copy at a distance."))
    : tr("Click a line or wall to remove it.");
  const ghost = attItem && att.step === "target" && attSnap ? hang(attItem, att, attSnap) : null;
  const shown = holding ? attSnap : layGrab ?? (tool === "attach" ? null : snapAt);
  const nearGrab = attItem && att.step === "grab" && hover ? grabPoints(attItem).sort((a, c) => distance(hover, grabWorld(attItem, a)) - distance(hover, grabWorld(attItem, c)))[0] : undefined;
  const snapText = (s: Snap) => s.kind === "end" ? tr("Corner / line end") : s.kind === "mid" ? tr("Middle of the line") : s.kind === "line" ? tr`On the line · ${Math.round(s.measure)} mm from the marked corner` : tr("Free");
  const gx = Math.floor(-view.x / view.scale / 500) * 500,
    gy = Math.floor(-view.y / view.scale / 500) * 500;
  const gridLines: React.ReactNode[] = [];
  if (grid) {
    for (let x = gx; x < gx + size.width / view.scale + 500; x += 500)
      gridLines.push(
        <Line
          key={`x${x}`}
          points={[x, gy, x, gy + size.height / view.scale + 500]}
          stroke={colors.border}
          strokeWidth={0.5 / view.scale}
          listening={false}
        />,
      );
    for (let y = gy; y < gy + size.height / view.scale + 500; y += 500)
      gridLines.push(
        <Line
          key={`y${y}`}
          points={[gx, y, gx + size.width / view.scale + 500, y]}
          stroke={colors.border}
          strokeWidth={0.5 / view.scale}
          listening={false}
        />,
      );
  }
  return (
    <div
      ref={container}
      className="relative h-full min-h-0 min-w-0 flex-1 touch-none overflow-hidden bg-card"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (readonly) return;
        const id = e.dataTransfer.getData("application/kitchenflow-item");
        const rect = e.currentTarget.getBoundingClientRect();
        if (id)
          onDrop(id, {
            x: (e.clientX - rect.left - view.x) / view.scale,
            y: (e.clientY - rect.top - view.y) / view.scale,
          });
      }}
    >
      <Stage
        ref={stage}
        width={size.width}
        height={size.height}
        x={view.x}
        y={view.y}
        scaleX={view.scale}
        scaleY={view.scale}
        draggable={tool === "pan"}
        onDragEnd={(e) => {
          if (e.target === stage.current)
            setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() }));
        }}
        onClick={click}
        onTap={click}
        onDblClick={() => { setStart(null); if (tool === "draw") drawStop(); }}
        onDblTap={() => { setStart(null); if (tool === "draw") drawStop(); }}
        onContextMenu={(e) => { if (tool === "draw") { e.evt.preventDefault(); drawStop(); } }}
        onMouseMove={(e) => {
          const p = position();
          if (!p) return;
          setAt(p);
          if (tool === "wall") { const r = wallSnap(p); setCursor(r.point); setSnapAt(r.snap); }
          else if (tool === "draw") { if (shapeTool) { const r = drawPoint(p, e.evt.shiftKey); setCursor(r.point); setSnapAt(r.snap); } else { setCursor(null); setSnapAt(null); } }
          else if (tool === "attach" || tool === "layout") { if (!ask) setHover(p); }
          else setCursor(snap ? snapPoint(p, room.walls, start ?? undefined, tolerance) : p);
        }}
        onTouchMove={(e) => {
          const touch = e.evt.touches;
          if (touch.length !== 2) {
            pinch.current = null;
            return;
          }
          e.evt.preventDefault();
          stage.current?.stopDrag();
          const a = touch[0],
            b = touch[1],
            rect = container.current?.getBoundingClientRect();
          if (!a || !b || !rect) return;
          const center = {
              x: (a.clientX + b.clientX) / 2 - rect.left,
              y: (a.clientY + b.clientY) / 2 - rect.top,
            },
            d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          const old = pinch.current;
          if (old) {
            zoom(d / old.distance, center);
            setView((v) => ({
              ...v,
              x: v.x + center.x - old.center.x,
              y: v.y + center.y - old.center.y,
            }));
          }
          pinch.current = { distance: d, center };
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
      >
        <Layer>
          {room.walls.length > 2 && <Line points={room.walls.flatMap((w) => [w.a.x, w.a.y])} closed fill={colors.secondary} opacity={0.3} listening={false} />}
          {tx(gridLines)}
          {room.references
            .filter(() => layers.references)
            .map((r, i) => (
              <Group key={`ref${i}`} listening={false}>
                {r.text ? (
                  <Text
                    x={r.points[0]?.x ?? 0}
                    y={r.points[0]?.y ?? 0}
                    text={r.text}
                    fill={colors.hint}
                    fontSize={11 / view.scale}
                  />
                ) : (
                  <Line
                    points={r.points.flatMap((p) => [p.x, p.y])}
                    stroke={colors.accent}
                    opacity={layHang && (r.source ?? "") === laySource ? 0.2 : 0.75}
                    strokeWidth={1.2 / view.scale}
                  />
                )}
              </Group>
            ))}
          {room.walls
            .filter(() => layers.walls)
            .map((w) => {
              const length = distance(w.a, w.b);
              const angle = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
              return (
                <Group key={w.id}>
                  <Line
                    points={[w.a.x, w.a.y, w.b.x, w.b.y]}
                    stroke={selected.includes(w.id) ? colors.accent : colors.foreground}
                    strokeWidth={w.thickness}
                    hitStrokeWidth={Math.max(w.thickness, 14 / view.scale)}
                    onClick={(e) => {
                      if (tool !== "select") return;
                      e.cancelBubble = true;
                      onSelect(w.id, e.evt.shiftKey);
                    }}
                    onTap={(e) => {
                      if (tool !== "select") return;
                      e.cancelBubble = true;
                      onSelect(w.id, false);
                    }}
                  />
                  {dimensions && (
                    <Group x={w.a.x} y={w.a.y} rotation={angle} listening={false}>
                      <Line
                        points={[0, -200, length, -200]}
                        stroke={colors.hint}
                        strokeWidth={1 / view.scale}
                      />
                      <Line
                        points={[0, -250, 0, -150]}
                        stroke={colors.hint}
                        strokeWidth={1 / view.scale}
                      />
                      <Line
                        points={[length, -250, length, -150]}
                        stroke={colors.hint}
                        strokeWidth={1 / view.scale}
                      />
                      <Text
                        x={length / 2 - 45 / view.scale}
                        y={-200 - 17 / view.scale}
                        width={90 / view.scale}
                        text={`${Math.round(length)} mm`}
                        align="center"
                        fill={colors.hint}
                        fontSize={11 / view.scale}
                      />
                    </Group>
                  )}
                </Group>
              );
            })}
          {layers.walls && tool === "select" && !readonly && room.walls.flatMap((w) => [w.a, w.b]).filter((p, idx, all) => all.findIndex((q) => distance(p, q) < 1) === idx).map((p, idx) => (
            <Circle key={`junction-${idx}`} x={p.x} y={p.y} radius={5 / view.scale} fill={colors.background} stroke={colors.accent} strokeWidth={1.5 / view.scale} draggable
              onDragMove={(e) => { const target = snap ? snapPoint({ x: e.target.x(), y: e.target.y() }, [], undefined, tolerance) : { x: e.target.x(), y: e.target.y() }; e.target.position(target); setGuide(target); }}
              onDragEnd={(e) => { e.cancelBubble = true; setGuide(null); onJunction(p, { x: e.target.x(), y: e.target.y() }); }}
              onClick={(e) => { e.cancelBubble = true; }} />
          ))}
          {props.plates?.filter((p) => p.roomId === room.id).map((p) => <Line key={p.id} points={plateOutline(p.path, p.depth).flatMap((v) => [v.x,v.y])} closed fill={p.color} opacity={0.75} stroke={colors.accent} strokeWidth={1/view.scale} listening={false} />)}
          {items
            .filter((i) => layers.cabinets && i.roomId === room.id)
            .map((i) => (
              <Group
                key={i.id}
                x={i.x}
                y={i.y}
                rotation={i.rotation}
                opacity={ghost && i.id === attId ? 0.3 : 1}
                draggable={!readonly && tool === "select"}
                onClick={(e) => {
                  if (tool === "attach" && att.step === "item" && !readonly && !i.locked) { e.cancelBubble = true; onSelect(i.id, false); setAtt({ step: "grab", id: i.id }); return; }
                  if (tool !== "select") return;
                  e.cancelBubble = true;
                  onSelect(i.id, e.evt.shiftKey);
                }}
                onTap={(e) => {
                  if (tool === "attach" && att.step === "item" && !readonly && !i.locked) { e.cancelBubble = true; onSelect(i.id, false); setAtt({ step: "grab", id: i.id }); return; }
                  if (tool !== "select") return;
                  e.cancelBubble = true;
                  onSelect(i.id, false);
                }}
                onDragStart={() => {
                  if (!selected.includes(i.id)) onSelect(i.id, false);
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true;
                  setGuide(null);
                  onMove(i.id, { x: e.target.x(), y: e.target.y() });
                }}
                onDragMove={(e) => {
                  e.cancelBubble = true;
                  if (!snap) return;
                  const next = snapPlacement({ ...i, x: e.target.x(), y: e.target.y() }, room, items, tolerance);
                  e.target.position({ x: next.x, y: next.y });
                  e.target.rotation(next.rotation);
                  setGuide({ x: next.x, y: next.y });
                }}
              >
                <Rect
                  width={i.w}
                  height={i.d}
                  fill={i.z > 0 ? colors.secondary : colors.muted}
                  opacity={i.z > 0 ? 0.75 : 1}
                  stroke={
                    collisions.has(i.id)
                      ? colors.danger
                      : selected.includes(i.id)
                        ? colors.accent
                        : colors.foreground
                  }
                  strokeWidth={(selected.includes(i.id) ? 2.5 : 1) / view.scale}
                  {...(i.z > 0 ? { dash: [6 / view.scale, 4 / view.scale] } : {})}
                />
                <Line
                  points={[0, i.d - 25, i.w, i.d - 25]}
                  stroke={colors.accent}
                  strokeWidth={2 / view.scale}
                  listening={false}
                />
                <Text
                  x={5 / view.scale}
                  y={5 / view.scale}
                  width={Math.max(20, i.w - 10 / view.scale)}
                  height={Math.max(20, i.d - 10 / view.scale)}
                  text={`${i.snapshot.sku ?? cabinetName(i)}\n${i.w} × ${i.d}`}
                  fontSize={10 / view.scale}
                  fill={colors.foreground}
                  ellipsis
                  wrap="word"
                  listening={false}
                />
              </Group>
            ))}
          {room.features
            .filter(() => layers.features)
            .map((f) => {
              const selectedFeature = selected.includes(f.id);
              return (
                <Group
                  key={f.id}
                  x={f.x}
                  y={f.y}
                  rotation={f.rotation}
                  draggable={!readonly && tool === "select"}
                  onClick={(e) => {
                    if (tool !== "select") return;
                    e.cancelBubble = true;
                    onSelect(f.id, e.evt.shiftKey);
                  }}
                  onTap={(e) => {
                    if (tool !== "select") return;
                    e.cancelBubble = true;
                    onSelect(f.id, false);
                  }}
                  onDragEnd={(e) => {
                    e.cancelBubble = true;
                   onMove(f.id, { x: e.target.x(), y: e.target.y() });
                  }}
                >
                  {["door", "window", "opening", "column", "obstacle"].includes(f.kind) ? (
                    <>
                      <Rect
                        width={f.width}
                        height={f.depth}
                        fill={colors.background}
                        stroke={selectedFeature ? colors.accent : colors.hint}
                        strokeWidth={2 / view.scale}
                      />
                      {f.kind === "door" && (
                        <Arc
                          innerRadius={f.width}
                          outerRadius={f.width}
                          angle={90}
                          stroke={colors.hint}
                          strokeWidth={1 / view.scale}
                          listening={false}
                        />
                      )}
                    </>
                  ) : (
                    <Circle
                      radius={8 / view.scale}
                      fill={selectedFeature ? colors.accent : colors.secondary}
                      stroke={colors.accent}
                      strokeWidth={2 / view.scale}
                    />
                  )}
                  <Text
                    x={3 / view.scale}
                    y={-18 / view.scale}
                    text={f.kind}
                    fontSize={11 / view.scale}
                    fill={colors.hint}
                    listening={false}
                  />
                </Group>
              );
            })}
          {ghost && attItem && <Group x={ghost.x} y={ghost.y} rotation={ghost.rotation} listening={false}>
            <Rect width={ghost.w} height={ghost.d} fill={colors.accent} opacity={0.18} />
            <Rect width={ghost.w} height={ghost.d} stroke={colors.accent} strokeWidth={px(2)} dash={[px(6), px(4)]} />
            <Line points={[0, ghost.d - 25, ghost.w, ghost.d - 25]} stroke={colors.accent} strokeWidth={px(2)} />
          </Group>}
          {attItem && att.step === "grab" && nearGrab && (() => { const p = grabWorld(attItem,nearGrab); return <Group x={p.x} y={p.y} listening={false}><Line points={[-px(18),0,px(18),0]} stroke={SNAP_COLOR.line} strokeWidth={px(2)} /><Line points={[0,-px(18),0,px(18)]} stroke={SNAP_COLOR.line} strokeWidth={px(2)} /><Rect x={px(24)} y={-px(16)} width={px(190)} height={px(32)} fill={colors.background} stroke={SNAP_COLOR.line} strokeWidth={px(2)} cornerRadius={px(6)} /><Text x={px(30)} y={-px(8)} text={tr("Click to select this point")} fontSize={px(12)} fill={colors.foreground} /></Group>; })()}
          {attItem && att.step === "grab" && grabPoints(attItem).map((l, k) => { const w = grabWorld(attItem, l), on = !!nearGrab && l[0] === nearGrab[0] && l[1] === nearGrab[1]; return <Circle key={`grab${k}`} x={w.x} y={w.y} radius={px(on ? 11 : 4)} fill={on ? SNAP_COLOR.line : colors.background} stroke={SNAP_COLOR.line} strokeWidth={px(2)} listening={false} />; })}
          {shown && shown.kind !== "free" && <Group listening={false}>
            <Line points={[shown.segment.a.x, shown.segment.a.y, shown.segment.b.x, shown.segment.b.y]} stroke={SNAP_COLOR[shown.kind]} strokeWidth={px(3)} opacity={0.85} />
            {shown.kind === "line" && <>
              <Circle x={shown.corner.x} y={shown.corner.y} radius={px(9)} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              <Circle x={shown.corner.x} y={shown.corner.y} radius={px(3)} fill={SNAP_COLOR.line} />
              <Line points={[shown.corner.x, shown.corner.y, shown.point.x, shown.point.y]} stroke={colors.background} strokeWidth={px(3)} dash={[px(7), px(5)]} />
              <Line points={[shown.point.x - px(7), shown.point.y - px(7), shown.point.x + px(7), shown.point.y + px(7)]} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              <Line points={[shown.point.x - px(7), shown.point.y + px(7), shown.point.x + px(7), shown.point.y - px(7)]} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              {holding && hover && !ask && <Line points={[hover.x, hover.y, shown.point.x, shown.point.y]} stroke={SNAP_COLOR.line} strokeWidth={px(1)} dash={[px(3), px(3)]} />}
              <Text x={(shown.corner.x + shown.point.x) / 2 - px(40)} y={(shown.corner.y + shown.point.y) / 2 + px(8)} width={px(80)} align="center" text={`${Math.round(shown.measure)} mm`} fontStyle="bold" fontSize={px(13)} fill={SNAP_COLOR.line} />
            </>}
            {shown.kind === "end" && <Rect x={shown.point.x - px(8)} y={shown.point.y - px(8)} width={px(16)} height={px(16)} stroke={SNAP_COLOR.end} strokeWidth={px(2.5)} fill={colors.background} />}
            {shown.kind === "mid" && <Line points={[shown.point.x, shown.point.y - px(10), shown.point.x + px(9), shown.point.y + px(7), shown.point.x - px(9), shown.point.y + px(7)]} closed stroke={SNAP_COLOR.mid} strokeWidth={px(2.5)} fill={colors.background} />}
          </Group>}
          {layHang && lay.step === "target" && <Group x={lay.grab.x + layHang.dx} y={lay.grab.y + layHang.dy} offsetX={lay.grab.x} offsetY={lay.grab.y} rotation={layHang.degrees} listening={false}>
            {room.references.map((r, i) => ((r.source ?? "") === lay.source && r.text === undefined ? <Line key={i} points={r.points.flatMap((q) => [q.x, q.y])} stroke={SNAP_COLOR.line} strokeWidth={px(1.4)} /> : null))}
            <Circle x={lay.grab.x} y={lay.grab.y} radius={px(5)} fill={SNAP_COLOR.line} />
          </Group>}
          {wcs && <Group listening={false}>
            {layers.references && room.layouts.map((l) => <Group key={l.source} x={l.x} y={l.y} rotation={l.rotation}>
              <Line points={[-px(9), 0, px(22), 0]} stroke={WCS.x} strokeWidth={px(1.5)} /><Line points={[0, px(9), 0, -px(22)]} stroke={WCS.y} strokeWidth={px(1.5)} />
              <Text x={px(6)} y={px(5)} text={l.source} fontSize={px(10)} fill={colors.hint} />
            </Group>)}
            <Line points={[0, 0, px(64), 0]} stroke={WCS.x} strokeWidth={px(2.5)} /><Line points={[px(64), 0, px(54), -px(5), px(54), px(5)]} closed fill={WCS.x} />
            <Line points={[0, 0, 0, -px(64)]} stroke={WCS.y} strokeWidth={px(2.5)} /><Line points={[0, -px(64), -px(5), -px(54), px(5), -px(54)]} closed fill={WCS.y} />
            <Rect x={-px(5)} y={-px(5)} width={px(10)} height={px(10)} fill={colors.background} stroke={colors.foreground} strokeWidth={px(1.5)} />
            <Text x={px(68)} y={-px(6)} text="X" fontStyle="bold" fontSize={px(12)} fill={WCS.x} /><Text x={-px(4)} y={-px(82)} text="Y" fontStyle="bold" fontSize={px(12)} fill={WCS.y} />
          </Group>}
          {tool === "draw" && <Group listening={false}>
            {drawing.length > 1 && <Line points={drawing.flatMap((q) => [q.x, q.y])} stroke={colors.accent} strokeWidth={px(2)} dash={[px(8), px(4)]} />}
            {pts.map((q, i) => <Circle key={i} x={q.x} y={q.y} radius={px(4)} fill={colors.accent} />)}
            {cursor && shapeTool && <Circle x={cursor.x} y={cursor.y} radius={px(6)} fill={colors.background} stroke={colors.accent} strokeWidth={px(2)} />}
            {cursor && firstPt && shapeTool && <Text x={cursor.x + px(14)} y={cursor.y + px(6)} text={typed ? `${typed}_` : `${Math.round(distance(pts[pts.length - 1] ?? firstPt, cursor))} mm`} fontStyle="bold" fontSize={px(12)} fill={colors.accent} />}
            {hoverPick && <Line points={[hoverPick.a.x, hoverPick.a.y, hoverPick.b.x, hoverPick.b.y]} stroke={dt === "erase" ? colors.danger : SNAP_COLOR.line} strokeWidth={px(4)} opacity={0.8} />}
            {picked && <Line points={[picked.pick.a.x, picked.pick.a.y, picked.pick.b.x, picked.pick.b.y]} stroke={SNAP_COLOR.end} strokeWidth={px(4)} />}
            {offsetGhost.length > 1 && <Line points={offsetGhost.flatMap((q) => [q.x, q.y])} stroke={colors.accent} strokeWidth={px(2)} dash={[px(8), px(4)]} />}
          </Group>}
          {guide && <>
            <Line points={[guide.x, gy, guide.x, gy + size.height / view.scale]} stroke={colors.accent} strokeWidth={1 / view.scale} dash={[5 / view.scale, 5 / view.scale]} listening={false} />
            <Line points={[gx, guide.y, gx + size.width / view.scale, guide.y]} stroke={colors.accent} strokeWidth={1 / view.scale} dash={[5 / view.scale, 5 / view.scale]} listening={false} />
          </>}
          {tool === "wall" && cursor && <Circle x={cursor.x} y={cursor.y} radius={6 / view.scale} fill={colors.background} stroke={colors.accent} strokeWidth={2 / view.scale} listening={false} />}
          {start && cursor && (
            <>
              <Line
                points={[start.x, start.y, cursor.x, cursor.y]}
                stroke={colors.accent}
                strokeWidth={2 / view.scale}
                dash={[8 / view.scale, 4 / view.scale]}
                listening={false}
              />
              <Text
                x={cursor.x + 15 / view.scale}
                y={cursor.y}
                text={`${Math.round(distance(start, cursor))} mm`}
                fill={colors.accent}
                fontSize={12 / view.scale}
                listening={false}
              />
            </>
          )}
        </Layer>
      </Stage>
      {tool === "wall" && <div className="absolute left-3 top-3 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2 rounded-md border border-border bg-background p-2">
        <label className="flex items-center gap-1 text-xs">{tr("mm")}<input aria-label={tr("New wall length")} type="number" min="10" value={wallLength} onChange={(e) => setWallLength(e.target.value)} className="w-20 rounded border border-input bg-background p-1" /></label>
        <label className="flex items-center gap-1 text-xs">°<input aria-label={tr("New wall angle")} type="number" value={wallAngle} onChange={(e) => setWallAngle(e.target.value)} className="w-16 rounded border border-input bg-background p-1" /></label>
        <Button size="sm" disabled={!start || readonly} onClick={() => { if (!start) return; const length = Number(wallLength), angle = Number(wallAngle) * Math.PI / 180; if (!Number.isFinite(length) || !Number.isFinite(angle) || length < 10) return; const b = { x: Math.round(start.x + length * Math.cos(angle)), y: Math.round(start.y + length * Math.sin(angle)) }; onWall(start, b); setStart(b); }}>{tr("Add wall")}</Button>
        <Button size="sm" variant="outline" disabled={!start} onClick={() => setStart(null)}>{tr("Finish")}</Button>
      </div>}
      {tool === "attach" && <div className="absolute left-3 top-3 w-[min(340px,calc(100%-24px))] space-y-2 rounded-md border border-border bg-background/95 p-3 text-xs shadow-lg" aria-live="polite">
        <p className="font-semibold">{tr("Attach cabinet")}</p>
        {att.step === "item" && <p className="text-muted-foreground">{tr("1 · Click the cabinet you want to place.")}</p>}
        {att.step === "grab" && <p className="text-muted-foreground">{tr("2 · Click the point to hold the cabinet by: a corner, the middle of a side or the centre.")}</p>}
        {att.step === "target" && <>
          <p className="text-muted-foreground">{tr("3 · Move to a corner or the middle of a line of the layout, a wall or a cabinet and click. Anywhere else the cabinet goes on the nearest line and you type the distance from the marked corner.")}</p>
          {attSnap && <p className="flex items-center gap-2 font-medium" style={{ color: SNAP_COLOR[attSnap.kind] }}><span className="inline-block size-2.5 rounded-full" style={{ background: SNAP_COLOR[attSnap.kind] }} />{snapText(attSnap)}</p>}
          <div className="flex items-center gap-2"><Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => setAtt((a) => (a.step === "target" ? { ...a, turn: (a.turn + 90) % 360 } : a))}><RotateCw className="size-3" />90°</Button><Button size="sm" variant={free ? "secondary" : "outline"} className="h-7 px-2 text-xs" aria-pressed={free} onClick={() => setFree((v) => !v)}>{tr("Place freely (no line)")}</Button></div>
          <p className="text-muted-foreground">{tr("Space turns the cabinet · Esc stops")}</p>
        </>}
        {att.step !== "item" && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setAsk(null); setAtt(att.step === "target" ? { step: "grab", id: att.id } : { step: "item" }); }}>{tr("Back")}</Button>}
      </div>}
      {tool === "layout" && <div className="absolute left-3 top-3 w-[min(340px,calc(100%-24px))] space-y-2 rounded-md border border-border bg-background/95 p-3 text-xs shadow-lg" aria-live="polite">
        <p className="font-semibold">{tr("Align layout")}</p>
        {lay.step === "grab" && <p className="text-muted-foreground">{tr("1 · Click the point of the layout to hold it by: a line end, a middle or a point on a line.")}</p>}
        {lay.step === "target" && <>
          <p className="text-muted-foreground">{tr("2 · The layout hangs on your pointer. Click a corner, a middle or a line of a wall, a cabinet, another layout or the WCS origin. On a slanted line the layout lines up with it.")}</p>
          <div className="flex items-center gap-2"><Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => setLay((l) => (l.step === "target" ? { ...l, turn: (l.turn + 90) % 360 } : l))}><RotateCw className="size-3" />90°</Button><Button size="sm" variant={free ? "secondary" : "outline"} className="h-7 px-2 text-xs" aria-pressed={free} onClick={() => setFree((v) => !v)}>{tr("Place freely (no line)")}</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setAsk(null); setLay({ step: "grab" }); }}>{tr("Back")}</Button></div>
          <p className="text-muted-foreground">{tr("Space turns the layout · Esc stops")}</p>
        </>}
        {shown && <p className="flex items-center gap-2 font-medium" style={{ color: SNAP_COLOR[shown.kind] }}><span className="inline-block size-2.5 rounded-full" style={{ background: SNAP_COLOR[shown.kind] }} />{snapText(shown)}</p>}
      </div>}
      {tool === "draw" && <div className="absolute left-3 top-3 w-[min(400px,calc(100%-24px))] space-y-2 rounded-md border border-border bg-background/95 p-3 text-xs shadow-lg">
        <div className="flex flex-wrap gap-1" role="toolbar" aria-label={tr("Drawing tools")}>{DRAW_TOOLS.map(([k, label, key]) => <Button key={k} size="sm" variant={dt === k ? "secondary" : "outline"} className="h-7 px-2 text-xs" aria-pressed={dt === k} title={`${tx(label)} (${key})`} onClick={() => { setDt(k); drawStop(); }}>{tx(label)}</Button>)}</div>
        <div className="flex flex-wrap items-center gap-2">
          {shapeTool && <div className="flex overflow-hidden rounded-md border border-input" role="group" aria-label={tr("Draw as")}><button type="button" className={`px-2 py-1 ${drawAs === "wall" ? "bg-secondary font-medium" : "bg-background"}`} aria-pressed={drawAs === "wall"} onClick={() => setDrawAs("wall")}>{tr("Walls")}</button><button type="button" className={`px-2 py-1 ${drawAs === "layout" ? "bg-secondary font-medium" : "bg-background"}`} aria-pressed={drawAs === "layout"} onClick={() => setDrawAs("layout")}>{tr("Layout lines")}</button></div>}
          {shapeTool && drawAs === "wall" && <label className="flex items-center gap-1">{tr("Thickness")}<input type="number" min="10" value={thick} onChange={(e) => setThick(e.target.value)} className="w-16 rounded border border-input bg-background p-1" /></label>}
          {dt === "fillet" && <label className="flex items-center gap-1">{tr("Radius (mm)")}<input type="number" min="0" value={radius} onChange={(e) => setRadius(e.target.value)} className="w-20 rounded border border-input bg-background p-1" /></label>}
          {dt === "offset" && <label className="flex items-center gap-1">{tr("Distance (mm)")}<input type="number" min="1" value={offsetBy} onChange={(e) => setOffsetBy(e.target.value)} className="w-20 rounded border border-input bg-background p-1" /></label>}
          {shapeTool && <Button size="sm" variant={orthoOn ? "secondary" : "outline"} className="h-7 px-2 text-xs" aria-pressed={orthoOn} title={tr("Straight lines only (F8, or hold Shift)")} onClick={() => setOrthoOn((v) => !v)}>{tr("Ortho")}</Button>}
          {(pts.length > 0 || picked) && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={drawStop}>{tr("Stop")}</Button>}
        </div>
        <p className="text-muted-foreground" aria-live="polite">{drawHint}</p>
        {shapeTool && <p className="font-mono text-[11px] text-muted-foreground">{typed ? <span className="text-foreground">{typed}_</span> : tr("Type: 1200 · 1200<45 · @300,-200 · 500,800")}</p>}
      </div>}
      {ask && <form className="absolute z-10 w-60 space-y-2 rounded-md border border-border bg-background p-3 text-xs shadow-xl" style={{ left: Math.max(8, Math.min(size.width - 250, ask.screen.x + 14)), top: Math.max(8, Math.min(size.height - 150, ask.screen.y + 14)) }}
        onSubmit={(e) => { e.preventDefault(); if (attSnap) place(attSnap); }}>
        <label className="block font-medium" htmlFor="attach-distance">{tr("Distance from the marked corner (mm)")}</label>
        <div className="flex items-center gap-1">
          <input id="attach-distance" autoFocus type="number" min="0" step="1" value={ask.value} onFocus={(e) => e.target.select()} onChange={(e) => setAsk({ ...ask, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setAsk(null); } }} className="w-full rounded border border-input bg-background p-1.5 text-right font-mono text-sm" />
          <Button type="button" size="icon" variant="outline" className="size-8 shrink-0" title={tr("Measure from the other corner")} aria-label={tr("Measure from the other corner")} onClick={() => { const other = distance(ask.corner, ask.segment.a) < 1 ? ask.segment.b : ask.segment.a; setAsk({ ...ask, corner: other, value: String(Math.max(0, Math.round(distance(ask.segment.a, ask.segment.b) - askValue))) }); }}><ArrowLeftRight className="size-3.5" /></Button>
        </div>
        <p className="text-muted-foreground">{tr`Line length ${Math.round(distance(ask.segment.a, ask.segment.b))} mm`}</p>
        <div className="flex gap-1"><Button type="submit" size="sm" className="h-7 flex-1 text-xs">{tr("Place")}</Button><Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAsk(null)}>{tr("Cancel")}</Button></div>
      </form>}
      <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-md border border-border bg-background p-1">
        <Button
          variant="ghost"
          size="icon"
          title={tr("Zoom out")}
          aria-label={tr("Zoom out")}
          onClick={() => zoom(1 / 1.2, { x: size.width / 2, y: size.height / 2 })}
        >
          <Minus />
        </Button>
        <span className="w-12 text-center text-xs">{Math.round(view.scale * 100)}%</span>
        <Button
          variant="ghost"
          size="icon"
          title={tr("Zoom in")}
          aria-label={tr("Zoom in")}
          onClick={() => zoom(1.2, { x: size.width / 2, y: size.height / 2 })}
        >
          <Plus />
        </Button>
        <Button variant="ghost" size="icon" title={tr("Fit room")} aria-label={tr("Fit room")} onClick={fit}>
          <Maximize />
        </Button>
      </div>
      <div className="absolute bottom-10 left-3 flex items-end gap-2 text-xs">
        <button type="button" className="rounded-md border border-border bg-background/90 p-1 hover:bg-secondary" title={tr("WCS: click to centre the view on the origin (0,0)")} aria-label={tr("Centre the view on the WCS origin")} onClick={() => { setWcs(true); setView((v) => ({ ...v, x: size.width / 2, y: size.height / 2 })); }}>
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><path d="M8 36H38M38 36l-6-4v8z" stroke={WCS.x} fill={WCS.x} strokeWidth="2" /><path d="M8 36V6M8 6l-4 6h8z" stroke={WCS.y} fill={WCS.y} strokeWidth="2" /><rect x="4" y="32" width="8" height="8" className="fill-background stroke-foreground" strokeWidth="1.5" /><text x="34" y="28" fontSize="9" fontWeight="700" fill={WCS.x}>X</text><text x="14" y="12" fontSize="9" fontWeight="700" fill={WCS.y}>Y</text></svg>
        </button>
        <div className="space-y-1">
          <Button size="sm" variant={wcs ? "secondary" : "outline"} className="h-6 gap-1 px-2 text-[11px]" aria-pressed={wcs} onClick={() => setWcs((v) => !v)}><Crosshair className="size-3" />{tr("WCS")}</Button>
          <p className="rounded border border-border bg-background/90 px-2 py-1 font-mono text-[11px]">X {at ? Math.round(at.x) : "–"} · Y {at ? Math.round(-at.y) || 0 : "–"}</p>
        </div>
      </div>
      <span className="absolute bottom-4 left-4 text-xs text-muted-foreground">
        {Math.round(b.width)} × {Math.round(b.height)} {tr("mm")}</span>
    </div>
  );
}
