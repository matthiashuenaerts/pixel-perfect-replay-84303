import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import type { OrbitControls } from "three-stdlib";
import { bindCameraZoom } from "@/lib/planner/camera-zoom";
export function CameraWheelZoom() {
  const { gl, camera, controls } = useThree();
  useEffect(() => bindCameraZoom(gl.domElement, camera, () => controls as OrbitControls | null), [gl,camera,controls]);
  return null;
}
