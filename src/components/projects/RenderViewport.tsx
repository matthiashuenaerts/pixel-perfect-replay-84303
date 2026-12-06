import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { CustomBlending, DataTexture, Mesh, type Material, EquirectangularReflectionMapping, FloatType, LinearFilter, PerspectiveCamera, Plane, Raycaster, RGBAFormat, Vector2, Vector3, type MeshBasicMaterial, type Texture } from "three";
import type { OrbitControls as Controls } from "three-stdlib";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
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
        (rendering ? despeckle(gl.domElement) : gl.domElement).toBlob((blob) => blob ? resolve(blob) : reject(new Error("The image could not be captured")), "image/png");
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
    let environment: DataTexture | null = null, denoise: FullScreenQuad | null = null;
    const view: { map: Texture | null } = { map: null };
    void import("three-gpu-pathtracer").then(async ({ WebGLPathTracer }) => {
      if (cancelled) return;
      // The photographed sky that lights the live view also lights the render; a plain sky stands in when it is missing.
      const live = scene.environment as Texture | null, photo = !!live && live.mapping === EquirectangularReflectionMapping;
      const data = new Float32Array(64 * 32 * 4);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
        const light = 0.35 + 1.1 * Math.max(0, Math.cos(y / 31 * Math.PI));
        const offset = (y * 64 + x) * 4;
        data[offset] = light; data[offset + 1] = light * 0.97; data[offset + 2] = light * 0.92; data[offset + 3] = 1;
      }
      environment = new DataTexture(data, 64, 32, RGBAFormat, FloatType); environment.mapping = EquirectangularReflectionMapping; environment.minFilter = environment.magFilter = LinearFilter; environment.needsUpdate = true;
      const snapshot = scene.clone(true);
      if (photo) { snapshot.environment = live; snapshot.environmentIntensity = scene.environmentIntensity * 1.8; environment.dispose(); environment = null; } else snapshot.environment = environment;
      // The sharp panorama behind the windows becomes the render's background.
      scene.traverse((object) => { const map = object.userData["backdrop"] && object instanceof Mesh ? (object.material as MeshBasicMaterial).map : null; if (map) { view.map = map.clone(); view.map.mapping = EquirectangularReflectionMapping; view.map.needsUpdate = true; } });
      if (view.map) { snapshot.background = view.map; snapshot.backgroundIntensity = 1.3; }
      // Selection helpers are not included in the customer render.
      // Tiny glowing parts (spot lenses, light strips) are only found by chance and leave white dots, so in the
      // render they just look lit; the lamps placed beside them do the lighting.
      snapshot.traverse((object) => {
        if (object.userData["helper"]) object.visible = false;
        if (!(object instanceof Mesh)) return;
        const calm = (m: Material) => { const e = m as Material & { emissiveIntensity?: number }; if ((e.emissiveIntensity ?? 0) <= 1) return m; const c = m.clone() as typeof e; c.emissiveIntensity = 1; return c; };
        object.material = Array.isArray(object.material) ? object.material.map(calm) : calm(object.material as Material);
      });
      const pt = new WebGLPathTracer(gl); pt.bounces = 8; pt.transmissiveBounces = 6; pt.filterGlossyFactor = 0.6; pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 1; pt.tiles.set(2, 2); pt.textureSize.set(1024, 1024);
      const { DenoiseMaterial } = await import("three-gpu-pathtracer");
      const quad = new FullScreenQuad(new DenoiseMaterial({ blending: CustomBlending, premultipliedAlpha: gl.getContextAttributes()?.premultipliedAlpha ?? true }));
      denoise = quad;
      pt.renderToCanvasCallback = (target, renderer, source) => {
        const m = quad.material as InstanceType<typeof DenoiseMaterial> & { sigma: number; threshold: number; kSigma: number; map: unknown; opacity: number };
        m.sigma = 2.5; m.threshold = 0.06; m.kSigma = 1; m.opacity = (source.material as Material).opacity; m.map = target.texture;
        const auto = renderer.autoClear; renderer.autoClear = false; quad.render(renderer); renderer.autoClear = auto;
      };
      tracer.current = pt;
      // Built on the main thread: the asynchronous build needs a separate worker that is not set up here.
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      if (cancelled) return;
      pt.setScene(snapshot, camera);
      if (cancelled) return;
      starting.current = false;
    }).catch((error: unknown) => { if (!cancelled) onError(error instanceof Error ? error.message : "Path tracing is unavailable on this device"); });
    return () => { cancelled = true; tracer.current?.dispose(); tracer.current = null; environment?.dispose(); view.map?.dispose(); denoise?.material.dispose(); denoise?.dispose(); starting.current = false; gl.setPixelRatio(pixelRatio); gl.setSize(size.width, size.height, false); };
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
/** Replaces single stray bright pixels (left over light noise) with the tone of their surroundings. */
function despeckle(source: HTMLCanvasElement): HTMLCanvasElement {
  const w = source.width, h = source.height, out = document.createElement("canvas"); out.width = w; out.height = h;
  const ctx = out.getContext("2d"); if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, w, h), d = image.data, src = new Uint8ClampedArray(d);
  const lum = (i: number) => (src[i] ?? 0) * 0.299 + (src[i + 1] ?? 0) * 0.587 + (src[i + 2] ?? 0) * 0.114;
  const around = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x, own = lum(p * 4);
    if (own < 60) continue;
    let first = 0, second = 0, brightest = -1;
    for (const o of around) { const l = lum((p + o) * 4); if (l > first) { second = first; first = l; brightest = o; } else if (l > second) second = l; }
    if (own <= second + 34) continue;
    let r = 0, g = 0, b = 0;
    for (const o of around) { if (o === brightest) continue; const i = (p + o) * 4; r += src[i] ?? 0; g += src[i + 1] ?? 0; b += src[i + 2] ?? 0; }
    d[p * 4] = r / 7; d[p * 4 + 1] = g / 7; d[p * 4 + 2] = b / 7;
  }
  ctx.putImageData(image, 0, 0);
  return out;
}
