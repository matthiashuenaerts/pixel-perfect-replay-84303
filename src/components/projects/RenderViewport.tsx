import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, PerspectiveCamera, Plane, Raycaster, RGBAFormat, Vector2, Vector3 } from "three";
import type { OrbitControls as Controls } from "three-stdlib";
import type { WebGLPathTracer } from "three-gpu-pathtracer";
import type { Scene } from "@/lib/planner/model";

export type ViewportApi = { capture: () => Promise<Blob>; camera: () => { position: [number, number, number]; target: [number, number, number]; fov: number }; restore: (view: Scene["cameras"][number]) => void; view: (preset: "3d" | "top" | "front") => void; floorPoint: (clientX: number, clientY: number) => { x: number; y: number } | null };
type Props = { target: [number, number, number]; rendering: boolean; samples: number; width: number; fov: number; onApi: (api: ViewportApi | null) => void; onProgress: (count: number) => void; onError: (message: string) => void; onReady: () => void };

export function RenderViewport({ target, rendering, samples, width, fov, onApi, onProgress, onError, onReady }: Props) {
  const { gl, scene, camera, size } = useThree();
  const controls = useRef<Controls>(null), tracer = useRef<WebGLPathTracer | null>(null);
  const starting = useRef(false), progressAt = useRef(0);
  const ready = useRef(false);
  useEffect(() => {
    if (camera instanceof PerspectiveCamera) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }, [camera, fov]);
  useEffect(() => {
    onApi({
      capture: () => new Promise((resolve, reject) => {
        if (!rendering) gl.render(scene, camera);
        gl.domElement.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The image could not be captured")), "image/png");
      }),
      camera: () => ({ position: camera.position.toArray() as [number, number, number], target: (controls.current?.target ?? new Vector3(...target)).toArray() as [number, number, number], fov: camera instanceof PerspectiveCamera ? camera.fov : 50 }),
      restore: (view) => { camera.position.fromArray(view.position); controls.current?.target.fromArray(view.target); if (camera instanceof PerspectiveCamera) { camera.fov = view.fov; camera.updateProjectionMatrix(); } controls.current?.update(); },
      view: (preset) => {
        const t = controls.current?.target ?? new Vector3(...target), dist = Math.max(4, camera.position.distanceTo(t));
        if (preset === "top") camera.position.set(t.x, t.y + dist * 1.2, t.z + 0.01);
        else if (preset === "front") camera.position.set(t.x, 1.4, t.z + dist);
        else camera.position.set(t.x + dist * 0.55, t.y + dist * 0.6, t.z + dist * 0.6);
        controls.current?.update();
      },
      floorPoint: (clientX, clientY) => {
        const r = gl.domElement.getBoundingClientRect(), ray = new Raycaster();
        ray.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
        const p = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
        return p ? { x: Math.round(p.x * 1000), y: Math.round(p.z * 1000) } : null;
      },
    });
    return () => onApi(null);
  }, [gl, scene, camera, rendering, target, onApi]);
  useEffect(() => {
    if (!rendering) return;
    let cancelled = false;
    starting.current = true;
    const pixelRatio = gl.getPixelRatio();
    gl.setPixelRatio(1); gl.setSize(width, Math.round(width * size.height / size.width), false);
    let environment: DataTexture | null = null;
    void import("three-gpu-pathtracer").then(async ({ WebGLPathTracer }) => {
      if (cancelled) return;
      // A local equirectangular sky is used for progressive light transport; no external HDR dependency.
      const data = new Float32Array(64 * 32 * 4);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
        const light = 0.35 + 1.1 * Math.max(0, Math.cos(y / 31 * Math.PI));
        const offset = (y * 64 + x) * 4;
        data[offset] = light; data[offset + 1] = light * 0.97; data[offset + 2] = light * 0.92; data[offset + 3] = 1;
      }
      environment = new DataTexture(data, 64, 32, RGBAFormat, FloatType); environment.mapping = EquirectangularReflectionMapping; environment.minFilter = environment.magFilter = LinearFilter; environment.needsUpdate = true;
      const snapshot = scene.clone(true); snapshot.environment = environment;
      // Selection helpers are not included in the customer render.
      snapshot.traverse((object) => { if (object.userData["helper"]) object.visible = false; });
      const pt = new WebGLPathTracer(gl); pt.bounces = 6; pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 1; pt.tiles.set(2, 2); pt.textureSize.set(1024, 1024);
      tracer.current = pt;
      // Built on the main thread: the asynchronous build needs a separate worker that is not set up here.
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      if (cancelled) return;
      pt.setScene(snapshot, camera);
      if (cancelled) return;
      starting.current = false;
    }).catch((error: unknown) => { if (!cancelled) onError(error instanceof Error ? error.message : "Path tracing is unavailable on this device"); });
    return () => { cancelled = true; tracer.current?.dispose(); tracer.current = null; environment?.dispose(); starting.current = false; gl.setPixelRatio(pixelRatio); gl.setSize(size.width, size.height, false); };
  }, [rendering, samples, width, gl, scene, camera, size.width, size.height, onError]);
  useFrame((state) => {
    const pt = tracer.current;
    if (rendering && pt && !starting.current) {
      if (pt.samples < samples) pt.renderSample();
      if (performance.now() - progressAt.current > 500) { onProgress(Math.floor(pt.samples)); progressAt.current = performance.now(); }
    } else gl.render(scene, camera);
    if (!ready.current && state.clock.elapsedTime > 0.1) { ready.current = true; onReady(); }
  }, 1);
  return <OrbitControls ref={controls} makeDefault target={target} enabled={!rendering} minDistance={0.3} maxDistance={30} maxPolarAngle={Math.PI / 2 - 0.01} enableDamping dampingFactor={0.12} />;
}