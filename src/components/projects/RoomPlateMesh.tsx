import { useEffect, useMemo } from "react";
import { ExtrudeGeometry, Shape } from "three";
import { Edges } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import type { RoomPlate } from "@/lib/planner/model";
import { plateOutline } from "@/lib/planner/plates";
export function RoomPlateMesh({ plate, preview = false, selected = false, onSelect, onAnchorGrabPoint }: { plate: RoomPlate; preview?: boolean; selected?: boolean; onSelect?: ((id: string) => void) | undefined; onAnchorGrabPoint?: ((point: [number, number, number]) => void) | undefined }) {
  const geometry = useMemo(() => {
    const points = plateOutline(plate.path, plate.depth), shape = new Shape();
    points.forEach((p, i) => i ? shape.lineTo(p.x / 1000, p.y / 1000) : shape.moveTo(p.x / 1000, p.y / 1000));
    shape.closePath();
    const g = new ExtrudeGeometry(shape, { depth: plate.height / 1000, bevelEnabled: false });
    g.rotateX(Math.PI / 2); g.translate(0, (plate.z + plate.height) / 1000, 0);
    return g;
  }, [plate.path, plate.depth, plate.height, plate.z]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const interactive = !preview && (!!onSelect || !!onAnchorGrabPoint);
  return <mesh geometry={geometry} castShadow={!preview} receiveShadow {...(interactive ? {
    onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (onAnchorGrabPoint) onAnchorGrabPoint(e.point.toArray() as [number, number, number]); else onSelect?.(plate.id); },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); document.body.style.cursor = "pointer"; },
    onPointerOut: () => { document.body.style.cursor = ""; },
  } : { raycast: () => null })}>
    <meshStandardMaterial color={plate.color} transparent={preview} opacity={preview ? 0.6 : 1} roughness={0.55} depthWrite={!preview} emissive={selected ? "#f97316" : "#000000"} emissiveIntensity={selected ? 0.35 : 0} />
    {(preview || selected) && <Edges color={preview ? "#06b6d4" : "#f97316"} />}
  </mesh>;
}
