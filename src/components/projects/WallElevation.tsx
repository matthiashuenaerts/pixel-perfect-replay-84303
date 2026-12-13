import { tr, tx } from "@/lib/i18n";
import type { Room, Placed } from "@/lib/planner/model";
import { cabinetName } from "@/lib/planner/cabinet";
import { distance, projectOnWall } from "@/lib/planner/geometry";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
export function WallElevation({
  room,
  items,
  onSelect,
  selected,
}: {
  room: Room;
  items: Placed[];
  onSelect: (id: string) => void;
  selected: string[];
}) {
  const [wallId, setWallId] = useState(room.walls[0]?.id ?? "");
  const wall = room.walls.find((w) => w.id === wallId) ?? room.walls[0];
  if (!wall) return <div className="p-8 text-muted-foreground">{tr("No walls in this room.")}</div>;
  const length = distance(wall.a, wall.b);
  const dx = (wall.b.x - wall.a.x) / length,
    dy = (wall.b.y - wall.a.y) / length;
  const placed = items.filter(
    (i) => i.roomId === room.id && distance(i, projectOnWall(i, wall)) < Math.max(900, i.d + 200),
  );
  return (
    <div className="p-4">
      <Select value={wall.id} onValueChange={setWallId}>
        <SelectTrigger className="w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {room.walls.map((w, i) => (
            <SelectItem key={w.id} value={w.id}>{tr("Wall")} {i + 1} · {Math.round(distance(w.a, w.b))} {tr("mm")}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <svg
        viewBox={`-200 -200 ${length + 400} ${room.height + 500}`}
        className="mt-4 h-[560px] w-full"
        role="img"
        aria-label={tr("Wall elevation")}
      >
        <rect
          width={length}
          height={room.height}
          className="fill-card stroke-border"
          strokeWidth="10"
        />
        <line
          x1="0"
          y1={room.height}
          x2={length}
          y2={room.height}
          className="stroke-primary"
          strokeWidth="15"
        />
        {placed.map((i) => {
          const x = (i.x - wall.a.x) * dx + (i.y - wall.a.y) * dy;
          const top = room.height - i.z - i.h;
          return (
            <g
              key={i.id}
              onClick={() => onSelect(i.id)}
              className="cursor-pointer"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSelect(i.id);
              }}
              role="button"
              aria-label={tr`Select ${cabinetName(i)}`}
            >
              <rect
                x={x}
                y={top}
                width={i.w}
                height={i.h}
                className={
                  selected.includes(i.id)
                    ? "fill-accent/30 stroke-accent"
                    : "fill-secondary stroke-foreground"
                }
                strokeWidth="12"
              />
              {Array.from({ length: i.snapshot.door_count }, (_, j) => (
                <rect
                  key={`door${j}`}
                  x={x + (j * i.w) / Math.max(1, i.snapshot.door_count) + 10}
                  y={top + 10}
                  width={i.w / Math.max(1, i.snapshot.door_count) - 20}
                  height={i.h - 20}
                  className="fill-none stroke-muted-foreground"
                  strokeWidth="5"
                />
              ))}
              {Array.from({ length: i.snapshot.drawer_count }, (_, j) => (
                <line
                  key={`drawer${j}`}
                  x1={x}
                  x2={x + i.w}
                  y1={top + ((j + 1) * i.h) / (i.snapshot.drawer_count + 1)}
                  y2={top + ((j + 1) * i.h) / (i.snapshot.drawer_count + 1)}
                  className="stroke-muted-foreground"
                  strokeWidth="6"
                />
              ))}
              <text
                x={x + i.w / 2}
                y={top + i.h / 2}
                textAnchor="middle"
                className="fill-foreground"
                fontSize="60"
              >
                {tx(i.w)}
              </text>
            </g>
          );
        })}
        <text
          x={length / 2}
          y={room.height + 180}
          textAnchor="middle"
          className="fill-muted-foreground"
          fontSize="70"
        >
          {Math.round(length)} {tr("mm · ceiling")} {tx(room.height)} {tr("mm")}</text>
      </svg>
    </div>
  );
}
