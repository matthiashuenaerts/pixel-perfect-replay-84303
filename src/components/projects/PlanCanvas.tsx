import { tr, tx } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { cabinetName } from "@/lib/planner/cabinet";
import { Stage, Layer, Line, Rect, Text, Group, Circle, Arc } from "react-konva";
import type Konva from "konva";
import { Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bounds, distance, snapPoint, snapPlacement } from "@/lib/planner/geometry";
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
};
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
  } = props;
  const container = useRef<HTMLDivElement>(null),
    stage = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ width: 700, height: 620 }),
    [view, setView] = useState({ x: 70, y: 70, scale: 0.12 });
  const [start, setStart] = useState<Point | null>(null),
    [cursor, setCursor] = useState<Point | null>(null);
  const pinch = useRef<{ distance: number; center: Point } | null>(null);
  const [guide, setGuide] = useState<Point | null>(null);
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
  useEffect(() => setStart(null), [tool]);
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
    if (tool === "wall" && !readonly) {
      const snapped = snap ? snapPoint(p, room.walls, start ?? undefined, tolerance) : p;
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
          if (p) setCursor(snap ? snapPoint(p, room.walls, start ?? undefined, tolerance) : p);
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
                    stroke={colors.hint}
                    opacity={0.4}
                    strokeWidth={1 / view.scale}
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
                draggable={!readonly && tool === "select"}
                onClick={(e) => {
                  if (tool !== "select") return;
                  e.cancelBubble = true;
                  onSelect(i.id, e.evt.shiftKey);
                }}
                onTap={(e) => {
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
