import { useState } from "react";
import { DoorOpen, DoorClosed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";
import { CabinetPerspective } from "./CabinetPerspective";

type Props = { w: number; h: number; d?: number | undefined; doors: number; drawers: number; color?: string | undefined; mount?: string | undefined; className?: string | undefined };

export function CabinetLibraryPreview({ w, h, d, doors, drawers, color, mount, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const canOpen = doors > 0 || drawers > 0;
  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      <CabinetPerspective w={w} h={h} d={d} doors={doors} drawers={drawers} color={color} mount={mount} open={open} className="h-full w-full" />
      {canOpen && (
        <button
          type="button"
          className="absolute bottom-1 right-1 inline-flex size-7 items-center justify-center rounded-md border border-border/70 bg-background/90 text-foreground shadow-sm backdrop-blur hover:bg-muted"
          title={open ? tr("Close doors/drawers") : tr("Open doors/drawers")}
          aria-label={open ? tr("Close doors/drawers") : tr("Open doors/drawers")}
          aria-pressed={open}
          onPointerDown={(e) => { e.stopPropagation(); }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((v) => !v); }}
        >
          {open ? <DoorOpen className="size-3.5" /> : <DoorClosed className="size-3.5" />}
        </button>
      )}
    </div>
  );
}
