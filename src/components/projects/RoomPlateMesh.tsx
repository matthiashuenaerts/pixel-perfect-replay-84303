import { useEffect, useMemo } from "react";
import { ExtrudeGeometry, Shape } from "three";
import { Edges } from "@react-three/drei";
import type { RoomPlate } from "@/lib/planner/model";
import { plateOutline } from "@/lib/planner/plates";
export function RoomPlateMesh({ plate, preview = false }: { plate: RoomPlate; preview?: boolean }) {
  const geometry = useMemo(() => {
    const points = plateOutline(plate.path, plate.depth), shape = new Shape();
    points.forEach((p, i) => i ? shape.lineTo(p.x / 1000, p.y / 1000) : shape.moveTo(p.x / 1000, p.y / 1000));
    shape.closePath();
    const g = new ExtrudeGeometry(shape, { depth: plate.height / 1000, bevelEnabled: false });
    g.rotateX(Math.PI / 2); g.translate(0, (plate.z + plate.height) / 1000, 0);
    return g;
  }, [plate.path, plate.depth, plate.height, plate.z]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} castShadow={!preview} receiveShadow raycast={() => null}>
    <meshStandardMaterial color={plate.color} transparent={preview} opacity={preview ? 0.6 : 1} roughness={0.55} depthWrite={!preview} />
    {preview && <Edges color="#06b6d4" />}
  </mesh>;
}
