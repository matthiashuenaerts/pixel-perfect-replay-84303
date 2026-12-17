import { tr, tx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { cabinetName } from "@/lib/planner/cabinet";
import { Stage, Layer, Line, Rect, Text, Group, Circle, Arc } from "react-konva";
import type Konva from "konva";
import { ArrowLeftRight, Maximize, Minus, Plus, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bounds, distance, hangItem, isSkew, snapPoint, snapPlacement } from "@/lib/planner/geometry";
import { alongSegment, referenceSegments, resolveSnap, segmentAngle, snapSegments, type Segment, type Snap } from "@/lib/planner/layout";
import type { Room, Placed, Point, Feature, Tool, PlanLayers } from "@/lib/planner/model";
type Props = {
  room: Room;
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
  /** The layout moved by the two-point move tool. */
  onLayoutMove: (dx: number, dy: number) => void;
};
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
  const [att, setAtt] = useState<Attach>({ step: "item" }), [layFrom, setLayFrom] = useState<Point | null>(null);
  const [ask, setAsk] = useState<{ segment: Segment; corner: Point; value: string; screen: Point } | null>(null);
  const [free, setFree] = useState(false);
  const attId = att.step === "item" ? undefined : att.id;
  /** Everything a point can catch on; the cabinet being attached is left out. */
  const segs = useMemo(() => snapSegments(room, items, attId), [room, items, attId]);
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
    setStart(null); setSnapAt(null); setAsk(null); setLayFrom(null); setHover(null);
    const one = selected.length === 1 ? items.find((i) => i.id === selected[0] && i.roomId === room.id && !i.locked) : undefined;
    setAtt(tool === "attach" && one ? { step: "grab", id: one.id } : { step: "item" });
  }, [tool]);
  useEffect(() => {
    if (tool !== "attach") return;
    const key = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat) setAtt((a) => (a.step === "target" ? { ...a, turn: (a.turn + (e.shiftKey ? 270 : 90)) % 360 } : a)); }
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
  function place(s: Snap) {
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
        const s = resolveSnap(p, segs, tolerance, tolerance);
        if (!layFrom) setLayFrom(s.point);
        else { onLayoutMove(Math.round(s.point.x - layFrom.x), Math.round(s.point.y - layFrom.y)); setLayFrom(null); }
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
  const attSnap: Snap | null = tool !== "attach" || att.step !== "target" ? null
    : ask ? { kind: "line", point: alongSegment(ask.segment, ask.corner, askValue), segment: ask.segment, angle: segmentAngle(ask.segment), corner: ask.corner, measure: askValue, length: distance(ask.segment.a, ask.segment.b) }
    : hover ? resolveSnap(hover, segs, tolerance, free ? 0 : Infinity) : null;
  const ghost = attItem && att.step === "target" && attSnap ? hang(attItem, att, attSnap) : null;
  const shown = tool === "attach" ? attSnap : snapAt;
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
        onDblClick={() => setStart(null)}
        onDblTap={() => setStart(null)}
        onMouseMove={() => {
          const p = position();
          if (!p) return;
          if (tool === "wall") { const r = wallSnap(p); setCursor(r.point); setSnapAt(r.snap); }
          else if (tool === "layout") { const s = resolveSnap(p, segs, tolerance, tolerance); setCursor(s.point); setSnapAt(s.kind === "free" ? null : s); }
          else if (tool === "attach") { if (!ask) setHover(p); }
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
                    opacity={0.75}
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
          {attItem && att.step === "grab" && grabPoints(attItem).map((l, k) => { const w = grabWorld(attItem, l), on = l === nearGrab; return <Circle key={`grab${k}`} x={w.x} y={w.y} radius={px(on ? 8 : 5)} fill={on ? SNAP_COLOR.line : colors.background} stroke={SNAP_COLOR.line} strokeWidth={px(2)} listening={false} />; })}
          {shown && shown.kind !== "free" && <Group listening={false}>
            <Line points={[shown.segment.a.x, shown.segment.a.y, shown.segment.b.x, shown.segment.b.y]} stroke={SNAP_COLOR[shown.kind]} strokeWidth={px(3)} opacity={0.85} />
            {shown.kind === "line" && <>
              <Circle x={shown.corner.x} y={shown.corner.y} radius={px(9)} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              <Circle x={shown.corner.x} y={shown.corner.y} radius={px(3)} fill={SNAP_COLOR.line} />
              <Line points={[shown.corner.x, shown.corner.y, shown.point.x, shown.point.y]} stroke={colors.background} strokeWidth={px(3)} dash={[px(7), px(5)]} />
              <Line points={[shown.point.x - px(7), shown.point.y - px(7), shown.point.x + px(7), shown.point.y + px(7)]} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              <Line points={[shown.point.x - px(7), shown.point.y + px(7), shown.point.x + px(7), shown.point.y - px(7)]} stroke={SNAP_COLOR.line} strokeWidth={px(2.5)} />
              {tool === "attach" && hover && !ask && <Line points={[hover.x, hover.y, shown.point.x, shown.point.y]} stroke={SNAP_COLOR.line} strokeWidth={px(1)} dash={[px(3), px(3)]} />}
              <Text x={(shown.corner.x + shown.point.x) / 2 - px(40)} y={(shown.corner.y + shown.point.y) / 2 + px(8)} width={px(80)} align="center" text={`${Math.round(shown.measure)} mm`} fontStyle="bold" fontSize={px(13)} fill={SNAP_COLOR.line} />
            </>}
            {shown.kind === "end" && <Rect x={shown.point.x - px(8)} y={shown.point.y - px(8)} width={px(16)} height={px(16)} stroke={SNAP_COLOR.end} strokeWidth={px(2.5)} fill={colors.background} />}
            {shown.kind === "mid" && <Line points={[shown.point.x, shown.point.y - px(10), shown.point.x + px(9), shown.point.y + px(7), shown.point.x - px(9), shown.point.y + px(7)]} closed stroke={SNAP_COLOR.mid} strokeWidth={px(2.5)} fill={colors.background} />}
          </Group>}
          {tool === "layout" && layFrom && cursor && <Line points={[layFrom.x, layFrom.y, cursor.x, cursor.y]} stroke={colors.accent} strokeWidth={px(2)} dash={[px(8), px(4)]} listening={false} />}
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
      {tool === "layout" && <div className="absolute left-3 top-3 w-[min(320px,calc(100%-24px))] space-y-1 rounded-md border border-border bg-background/95 p-3 text-xs shadow-lg" aria-live="polite">
        <p className="font-semibold">{tr("Move layout")}</p>
        <p className="text-muted-foreground">{layFrom ? tr("2 · Click where that point must land (a wall corner, for example).") : tr("1 · Click a point of the layout to hold it by.")}</p>
        {snapAt && <p className="font-medium" style={{ color: SNAP_COLOR[snapAt.kind] }}>{snapText(snapAt)}</p>}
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
      <span className="absolute bottom-4 left-4 text-xs text-muted-foreground">
        {Math.round(b.width)} × {Math.round(b.height)} {tr("mm")}</span>
    </div>
  );
}
