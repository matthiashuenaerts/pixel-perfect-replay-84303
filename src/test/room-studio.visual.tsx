import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RoomStudio } from "@/components/projects/RoomStudio";
import type { Material } from "@/lib/library";
import type { Scene } from "@/lib/planner/model";

/** Isolated visual fixture, never imported by an application route and never writes to Supabase. */
export function mountStudioCheck(container: HTMLElement, initial: Scene, materials: Material[]) {
  if (!import.meta.env.DEV) throw new Error("Visual checks are development-only");
  function Check() {
    const [scene, setScene] = useState(initial), [selected, setSelected] = useState<string[]>([]);
    const room = scene.rooms[0];
    if (!room) return null;
    return <RoomStudio scene={scene} room={room} materials={materials} projectId="visual-check" orgId="visual-check" selected={selected} readonly={false} onChange={setScene} onSelect={(id) => setSelected(id ? [id] : [])} open={scene.open} onOpen={(open) => setScene({ ...scene, open })} onDropItem={() => undefined} onCountertop={() => undefined} onRotate={() => undefined} onDuplicate={() => undefined} onRemove={() => undefined} />;
  }
  createRoot(container).render(<Check />);
}