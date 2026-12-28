import { tr, tx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseDxf, convertDxf, DXF_UNITS, type DxfDrawing } from "@/lib/planner/dxf";
import { bounds, fixGaps, gapEndpoints, mergeWallPairs, wallPairs } from "@/lib/planner/geometry";
import type { Room } from "@/lib/planner/model";
export function DxfReview({
  height = 2600,
  onConfirm,
  onInvalidate,
}: {
  height?: number;
  onConfirm: (room: Room, file: File) => void;
  onInvalidate?: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [drawing, setDrawing] = useState<DxfDrawing | null>(null);
  const [scale, setScale] = useState(1),
    [unit, setUnit] = useState("mm"),
    [confirmed, setConfirmed] = useState(false),
    [layers, setLayers] = useState<Record<string, "wall" | "reference" | "ignore">>({});
  const [thickness, setThickness] = useState(100),
    [tolerance, setTolerance] = useState(100),
    [gaps, setGaps] = useState(false),
    [pairs, setPairs] = useState(false);
  const invalidateRef = useRef(onInvalidate);
  invalidateRef.current = onInvalidate;
  useEffect(() => {
    setConfirmed(false);
    invalidateRef.current?.();
  }, [drawing, scale, layers, height, thickness, gaps, pairs, tolerance]);
  const room = useMemo(() => {
    if (!drawing || !Number.isFinite(scale) || scale <= 0) return null;
    const data = convertDxf(drawing, scale, layers, height, thickness);
    let walls = data.walls;
    if (pairs) walls = mergeWallPairs(walls);
    if (gaps) walls = fixGaps(walls, tolerance);
    return {
      id: crypto.randomUUID(),
      name: "Kitchen",
      height,
      notes: "",
      features: [],
      references: data.references,
      layouts: [],
      walls,
    } satisfies Room;
  }, [drawing, scale, layers, height, thickness, gaps, pairs, tolerance]);
  async function load(f: File) {
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error(tr("DXF files must be smaller than 20 MB"));
      const d = parseDxf(await f.text());
      setFile(f);
      setDrawing(d);
      setUnit(d.unit === "unknown" ? "mm" : d.unit);
      setScale(d.scale ?? 1);
      setLayers(
        Object.fromEntries([...new Set(d.shapes.map((s) => s.layer))].map((l) => [l, "reference"])),
      );
      setConfirmed(false);
      setGaps(false);
      setPairs(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Could not import DXF"));
    }
  }
  const b = room ? bounds(room) : null;
  return (
    <div className="space-y-5">
      <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 py-2 text-sm">
        <Upload className="size-4" />
        {tx(file?.name) ?? tr("Choose DXF file")}
        <input
          type="file"
          accept=".dxf"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void load(f);
          }}
        />
      </Label>
      {drawing && room && b && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>{tr("Drawing units")}</Label>
              <Select
                value={unit}
                onValueChange={(v) => {
                  setUnit(v);
                  setScale(DXF_UNITS[v] ?? 1);
                  setConfirmed(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(DXF_UNITS).map((u) => (
                    <SelectItem key={u} value={u}>
                      {tx(u)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{tr("Millimetres per drawing unit")}</Label>
              <Input
                type="number"
                min="0.001"
                step="any"
                value={scale}
                onChange={(e) => {
                  setScale(Number(e.target.value));
                  setConfirmed(false);
                }}
              />
            </div>
            <div>
              <Label>{tr("Wall thickness (mm)")}</Label>
              <Input
                type="number"
                min="1"
                value={thickness}
                onChange={(e) => setThickness(Math.max(1, Number(e.target.value)))}
              />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">{tr("Detected units:")} {tx(drawing.unit)} · {Math.round(b.width)} × {Math.round(b.height)} {tr("mm ·")}{" "}
            {tx(room.walls.length)} {tr("wall segments")}</p>
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
            <svg
              viewBox={`${b.x - 300} ${b.y - 300} ${b.width + 600} ${b.height + 600}`}
              className="h-72 w-full border border-border bg-card"
              role="img"
              aria-label={tr("DXF import preview")}
            >
              <g fill="none">
                {room.references.map((r, i) => (
                  <g key={i}>
                    {r.text ? (
                      <text
                        x={r.points[0]?.x}
                        y={r.points[0]?.y}
                        className="fill-muted-foreground"
                        fontSize="100"
                      >
                        {tx(r.text)}
                      </text>
                    ) : (
                      <polyline
                        points={r.points.map((p) => `${p.x},${p.y}`).join(" ")}
                        className="stroke-muted-foreground"
                        strokeWidth="10"
                      />
                    )}
                  </g>
                ))}
                {room.walls.map((w) => (
                  <line
                    key={w.id}
                    x1={w.a.x}
                    y1={w.a.y}
                    x2={w.b.x}
                    y2={w.b.y}
                    className="stroke-primary"
                    strokeWidth={w.thickness}
                  />
                ))}
              </g>
            </svg>
            <div className="max-h-72 space-y-2 overflow-auto">
              {Object.entries(layers).map(([layer, mode]) => (
                <div key={layer} className="space-y-1">
                  <Label className="break-all">{tx(layer)}</Label>
                  <Select
                    value={mode}
                    onValueChange={(v) =>
                      setLayers((s) => ({ ...s, [layer]: v as "wall" | "reference" | "ignore" }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="wall">{tr("Walls")}</SelectItem>
                      <SelectItem value="reference">{tr("Reference drawing")}</SelectItem>
                      <SelectItem value="ignore">{tr("Ignore")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>
          {drawing.unsupported.length > 0 && (
            <p className="text-sm text-destructive">{tr("Not imported:")} {drawing.unsupported.join(", ")}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant={pairs ? "secondary" : "outline"}
              onClick={() => setPairs(!pairs)}
            >
              <Wrench />{tr("Wall pairs (")}{tx(wallPairs(convertDxf(drawing, scale, layers, height, thickness).walls).length)})
              {pairs ? tr(" · merged") : ""}
            </Button>
            <Input
              aria-label={tr("Gap tolerance in millimetres")}
              className="w-24"
              type="number"
              value={tolerance}
              min="1"
              max="500"
              onChange={(e) => setTolerance(Math.min(500, Math.max(1, Number(e.target.value))))}
            />
            <Button
              type="button"
              variant={gaps ? "secondary" : "outline"}
              onClick={() => setGaps(!gaps)}
            >
              <Wrench />{tr("Fix gaps (")}{tx(gapEndpoints(room.walls, tolerance).length)}){gaps ? tr(" · applied") : ""}
            </Button>
          </div>
          <Label className="flex items-start gap-2">
            <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />{tr("I confirm the scale, layers and wall mapping.")}</Label>
          <Button
            type="button"
            disabled={!confirmed || !room.walls.length || !file || scale <= 0}
            onClick={() => {
              if (file) onConfirm(room, file);
            }}
          >{tr("Use this room")}</Button>
        </>
      )}
    </div>
  );
}
