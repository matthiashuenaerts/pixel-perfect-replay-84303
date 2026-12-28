import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { CustomBlending, DataTexture, HalfFloatType, Mesh, type Material, EquirectangularReflectionMapping, FloatType, LinearFilter, MOUSE, Object3D, OrthographicCamera, PerspectiveCamera, Plane, PointLight, Raycaster, RGBAFormat, ShaderMaterial, SpotLight, Vector2, Vector3, WebGLRenderTarget, type MeshBasicMaterial, type Texture } from "three";
import type { OrbitControls as Controls } from "three-stdlib";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { WebGLPathTracer } from "three-gpu-pathtracer";
import { bindCameraZoom, travelCamera, zoomButtonPixels } from "@/lib/planner/camera-zoom";
import type { Scene } from "@/lib/planner/model";

export type CameraView = { position: [number, number, number]; target: [number, number, number]; fov: number };
export type ViewPreset = "3d" | "front" | "back" | "left" | "right" | "top" | "bottom" | "inside";
export type ViewportApi = { capture: () => Promise<Blob>; camera: () => CameraView; restore: (view: Scene["cameras"][number] | CameraView) => void; frame: (target: [number, number, number], dimensions: [number, number, number]) => void; /** Zoom by a factor; below 1 comes closer. */ zoom: (factor: number) => void; view: (preset: ViewPreset) => void; floorPoint: (clientX: number, clientY: number) => { x: number; y: number } | null };
type SectionPlane = { axis: "x" | "y" | "z"; position: number; flip: boolean } | null;
type Props = { target: [number, number, number]; rendering: boolean; samples: number; width: number; fov: number; projection: "perspective" | "parallel"; section: SectionPlane; measureMode: boolean; onApi: (api: ViewportApi | null) => void; onProgress: (count: number) => void; onError: (message: string) => void; onReady: () => void };

export function RenderViewport({ target, rendering, samples, width, fov, projection, section, measureMode, onApi, onProgress, onError, onReady }: Props) {
  const { gl, scene, camera, size, set } = useThree();
  const controls = useRef<Controls>(null), tracer = useRef<WebGLPathTracer | null>(null);
  const perspectiveCamera = useRef(camera instanceof PerspectiveCamera ? camera : null), parallelCamera = useMemo(() => new OrthographicCamera(-1, 1, 1, -1, 0.05, 100), []), parallelHeight = useRef(2);
  const sectionPlane = useMemo(() => new Plane(new Vector3(1, 0, 0), 0), []);
  const starting = useRef(false), progressAt = useRef(0);
  /** Camera move in progress: views glide to their place instead of jumping. */
  const fly = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const ready = useRef(false);
  useEffect(() => {
    if (camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera) { camera.near = 0.001; camera.far = 10000; camera.updateProjectionMatrix(); }
    if (camera instanceof PerspectiveCamera) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }, [camera, fov]);
  useEffect(() => {
    if (projection === "parallel" && !(camera instanceof OrthographicCamera)) {
      if (camera instanceof PerspectiveCamera) perspectiveCamera.current = camera;
      const orbitTarget = controls.current?.target ?? new Vector3(...target), distance = camera.position.distanceTo(orbitTarget);
      const viewFov = camera instanceof PerspectiveCamera ? camera.fov : fov;
      parallelHeight.current = 2 * distance * Math.tan(viewFov * Math.PI / 360);
      parallelCamera.left = -parallelHeight.current * size.width / size.height / 2;
      parallelCamera.right = -parallelCamera.left;
      parallelCamera.top = parallelHeight.current / 2;
      parallelCamera.bottom = -parallelCamera.top;
      parallelCamera.position.copy(camera.position); parallelCamera.quaternion.copy(camera.quaternion); parallelCamera.up.copy(camera.up);
      parallelCamera.zoom = 1; parallelCamera.updateProjectionMatrix(); set({ camera: parallelCamera });
    } else if (projection === "perspective" && camera instanceof OrthographicCamera && perspectiveCamera.current) {
      const next = perspectiveCamera.current;
      next.position.copy(camera.position); next.quaternion.copy(camera.quaternion); next.up.copy(camera.up); next.fov = fov; next.updateProjectionMatrix(); set({ camera: next });
    }
  }, [camera, fov, projection, parallelCamera, set, size.height, size.width, target]);
  useEffect(() => {
    if (!(camera instanceof OrthographicCamera)) return;
    camera.left = -parallelHeight.current * size.width / size.height / 2; camera.right = -camera.left;
    camera.top = parallelHeight.current / 2; camera.bottom = -camera.top; camera.updateProjectionMatrix();
  }, [camera, size.height, size.width]);
  useEffect(() => {
    const previousClippingPlanes = gl.clippingPlanes, previousLocalClipping = gl.localClippingEnabled;
    gl.localClippingEnabled = true;
    if (section) {
      const normal = new Vector3(section.axis === "x" ? 1 : 0, section.axis === "y" ? 1 : 0, section.axis === "z" ? 1 : 0);
      if (section.flip) normal.negate();
      const point = new Vector3(section.axis === "x" ? section.position : 0, section.axis === "y" ? section.position : 0, section.axis === "z" ? section.position : 0);
      sectionPlane.setFromNormalAndCoplanarPoint(normal, point);
      gl.clippingPlanes = [sectionPlane];
    } else gl.clippingPlanes = previousClippingPlanes;
    return () => { gl.clippingPlanes = previousClippingPlanes; gl.localClippingEnabled = previousLocalClipping; };
  }, [gl, section, sectionPlane]);
  useEffect(() => {
    // Turning happens around the point under the pointer. The camera and its focus turn together around that
    // point, so the picture stays where it is when the button goes down and only then starts to turn.
    const el = gl.domElement, up = new Vector3(0, 1, 0);
    let turn: { id: number; x: number; y: number; sx: number; sy: number; pivot: Vector3 } | null = null;
    const startTurn = (event: PointerEvent) => {
      fly.current = null;
      const orbit = controls.current;
      if (event.button !== 0 || event.pointerType === "touch" || rendering || !orbit) return;
      const pivot = orbit.target.clone();
      if (!measureMode) {
        const bounds = el.getBoundingClientRect(), raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1), camera);
        const hit = raycaster.intersectObjects(scene.children, true).find((intersection) => {
          let object: Object3D | null = intersection.object;
          while (object && object !== scene) {
            if (!object.visible || object.userData["helper"] || object.userData["noOrbitPivot"]) return false;
            object = object.parent;
          }
          return true;
        });
        if (hit) pivot.copy(hit.point);
      }
      turn = { id: event.pointerId, x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY, pivot };
    };
    const doTurn = (event: PointerEvent) => {
      const orbit = controls.current;
      if (!turn || event.pointerId !== turn.id) return;
      if (!(event.buttons & 1)) { turn = null; return; }
      // Click deadzone: a plain select/deselect click must not orbit the camera by a pixel or two.
      if (Math.hypot(event.clientX - turn.sx, event.clientY - turn.sy) < 4) return;
      const dx = event.clientX - turn.x, dy = event.clientY - turn.y;
      turn.x = event.clientX; turn.y = event.clientY;
      if (!orbit || !orbit.enabled || (!dx && !dy)) return;
      const speed = 2 * Math.PI / Math.max(1, el.clientHeight);
      const view = camera.position.clone().sub(orbit.target), polar = view.angleTo(up);
      const nextPolar = Math.min(Math.PI - 0.01, Math.max(0.01, polar - dy * speed));
      const side = view.clone().cross(up);
      const around = (point: Vector3) => {
        point.sub(turn!.pivot);
        if (side.lengthSq() > 1e-10) point.applyAxisAngle(side.clone().normalize(), polar - nextPolar);
        point.applyAxisAngle(up, -dx * speed);
        return point.add(turn!.pivot);
      };
      around(camera.position); around(orbit.target);
      orbit.update();
    };
    const endTurn = () => { turn = null; };
    const stopZoom = bindCameraZoom(el, camera, () => controls.current, () => { fly.current = null; });
    el.addEventListener("pointerdown", startTurn);
    window.addEventListener("pointermove", doTurn);
    window.addEventListener("pointerup", endTurn);
    window.addEventListener("pointercancel", endTurn);

    onApi({
      capture: () => new Promise((resolve, reject) => {
        if (!rendering) gl.render(scene, camera);
        (rendering ? despeckle(gl.domElement) : gl.domElement).toBlob((blob) => blob ? resolve(blob) : reject(new Error(tr("The image could not be captured"))), "image/png");
      }),
      camera: () => ({ position: camera.position.toArray() as [number, number, number], target: (controls.current?.target ?? new Vector3(...target)).toArray() as [number, number, number], fov: camera instanceof PerspectiveCamera ? camera.fov : 50 }),
      restore: (view) => { if (camera instanceof PerspectiveCamera) { camera.fov = view.fov; camera.updateProjectionMatrix(); } fly.current = { position: new Vector3(...view.position), target: new Vector3(...view.target) }; },
      zoom: (factor) => {
        fly.current = null;
        travelCamera(camera, controls.current?.target ?? new Vector3(...target), zoomButtonPixels(factor));
        controls.current?.update();
      },
      frame: (center, dimensions) => {
        const t = new Vector3(...center), fovRad = (camera instanceof PerspectiveCamera ? camera.fov : 50) * Math.PI / 180;
        const dist = Math.max(0.8, (Math.max(...dimensions) * 0.72) / Math.tan(fovRad / 2));
        const dir = camera.position.clone().sub(controls.current?.target ?? t);
        if (dir.lengthSq() < 1e-6) dir.set(0.62, 0.42, 0.72);
        fly.current = { position: t.clone().add(dir.setLength(dist)), target: t };
        if (camera instanceof OrthographicCamera) { camera.zoom = Math.min((camera.right - camera.left) / (Math.max(dimensions[0], dimensions[2]) * 1.3), (camera.top - camera.bottom) / (dimensions[1] * 1.3)); camera.updateProjectionMatrix(); }
      },
      view: (preset) => {
        const t = controls.current?.target ?? new Vector3(...target), dist = Math.max(0.8, camera.position.distanceTo(t));
        const to = new Vector3();
        if (preset === "top") to.set(t.x, t.y + dist, t.z + 0.001);
        else if (preset === "bottom") to.set(t.x, t.y - dist, t.z + 0.001);
        else if (preset === "front") to.set(t.x, t.y, t.z + dist);
        else if (preset === "back") to.set(t.x, t.y, t.z - dist);
        else if (preset === "left") to.set(t.x - dist, t.y, t.z);
        else if (preset === "right") to.set(t.x + dist, t.y, t.z);
        else if (preset === "inside") to.set(t.x, t.y + dist * 0.12, t.z + dist * 0.58);
        else to.set(t.x + dist * 0.62, t.y + dist * 0.42, t.z + dist * 0.72);
        fly.current = { position: to, target: t.clone() };
      },
      floorPoint: (clientX, clientY) => {
        const r = gl.domElement.getBoundingClientRect(), ray = new Raycaster();
        ray.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
        const p = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
        return p ? { x: Math.round(p.x * 1000), y: Math.round(p.z * 1000) } : null;
      },
    });
    return () => { el.removeEventListener("pointerdown", startTurn); window.removeEventListener("pointermove", doTurn); window.removeEventListener("pointerup", endTurn); window.removeEventListener("pointercancel", endTurn); stopZoom(); onApi(null); };
  }, [gl, scene, camera, rendering, measureMode, target, onApi]);
  useEffect(() => {
    if (!rendering) return;
    let cancelled = false;
    starting.current = true;
    const pixelRatio = gl.getPixelRatio();
    gl.setPixelRatio(1); gl.setSize(width, Math.round(width * size.height / size.width), false);
    let environment: DataTexture | null = null, denoise: FullScreenQuad | null = null, clampCleanup: (() => void) | null = null;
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
      if (photo) { snapshot.environment = live; snapshot.environmentIntensity = scene.environmentIntensity * 1.15; environment.dispose(); environment = null; } else snapshot.environment = environment;
      // The sharp panorama behind the windows becomes the render's background.
      scene.traverse((object) => { const map = object.userData["backdrop"] && object instanceof Mesh ? (object.material as MeshBasicMaterial).map : null; if (map) { view.map = map.clone(); view.map.mapping = EquirectangularReflectionMapping; view.map.needsUpdate = true; } });
      if (view.map) { snapshot.background = view.map; snapshot.backgroundIntensity = 1.05; }
      // Selection helpers are not included in the customer render.
      // Tiny glowing parts (spot lenses, light strips) are only found by chance and leave white dots, so in the
      // render they just look lit; the lamps placed beside them do the lighting. Point lights sitting centimetres
      // from a surface are capped for the same reason: one lucky sample otherwise becomes a white firefly pixel.
      snapshot.traverse((object) => {
        if (object.userData["helper"]) object.visible = false;
        if (object instanceof PointLight) object.intensity = Math.min(object.intensity, 3);
        if (object instanceof SpotLight) object.intensity = Math.min(object.intensity, 25);
        if (!(object instanceof Mesh)) return;
        const calm = (m: Material) => { const e = m as Material & { emissiveIntensity?: number; envMapIntensity?: number }; if ((e.emissiveIntensity ?? 0) <= 1 && (e.envMapIntensity ?? 1) <= 1.5) return m; const c = m.clone() as typeof e; if ((c.emissiveIntensity ?? 0) > 1) c.emissiveIntensity = 1; if ((c.envMapIntensity ?? 1) > 1.5) c.envMapIntensity = 1.5; return c; };
        object.material = Array.isArray(object.material) ? object.material.map(calm) : calm(object.material as Material);
      });
      const pt = new WebGLPathTracer(gl); pt.bounces = 12; pt.transmissiveBounces = 12; pt.filterGlossyFactor = 0.65; pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 1; pt.tiles.set(width > 2000 ? 4 : 3, width > 2000 ? 4 : 3); pt.textureSize.set(2048, 2048);
      const { DenoiseMaterial } = await import("three-gpu-pathtracer");
      const quad = new FullScreenQuad(new DenoiseMaterial({ blending: CustomBlending, premultipliedAlpha: gl.getContextAttributes()?.premultipliedAlpha ?? true }));
      denoise = quad;
      // Firefly clamp pass: an isolated bright pixel (one lucky sample of a tiny light) is pulled down to the
      // level of its second-brightest neighbour before denoising. Real edges/sparkles have bright neighbours too,
      // so they survive; single white dots do not. Runs on the linear HDR accumulation, before tone mapping.
      const clampQuad = new FullScreenQuad(new ShaderMaterial({
        uniforms: { map: { value: null }, texelSize: { value: new Vector2(1, 1) } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform sampler2D map; uniform vec2 texelSize; varying vec2 vUv;
          void main() {
            vec4 center = texture2D(map, vUv);
            vec3 nb[8];
            nb[0] = texture2D(map, vUv + texelSize * vec2(-1.0, -1.0)).rgb;
            nb[1] = texture2D(map, vUv + texelSize * vec2(0.0, -1.0)).rgb;
            nb[2] = texture2D(map, vUv + texelSize * vec2(1.0, -1.0)).rgb;
            nb[3] = texture2D(map, vUv + texelSize * vec2(-1.0, 0.0)).rgb;
            nb[4] = texture2D(map, vUv + texelSize * vec2(1.0, 0.0)).rgb;
            nb[5] = texture2D(map, vUv + texelSize * vec2(-1.0, 1.0)).rgb;
            nb[6] = texture2D(map, vUv + texelSize * vec2(0.0, 1.0)).rgb;
            nb[7] = texture2D(map, vUv + texelSize * vec2(1.0, 1.0)).rgb;
            vec3 hi = vec3(0.0), second = vec3(0.0);
            for (int i = 0; i < 8; i++) {
              second = max(second, min(nb[i], hi));
              hi = max(hi, nb[i]);
            }
            vec3 limit = second * 1.6 + 0.02;
            gl_FragColor = vec4(min(center.rgb, limit), center.a);
          }`,
        depthTest: false, depthWrite: false,
      }));
      let clampTarget: WebGLRenderTarget | null = null;
      pt.renderToCanvasCallback = (target, renderer, source) => {
        const texImg = target.texture.image as { width?: number; height?: number } | undefined;
        const texW = texImg?.width ?? width, texH = texImg?.height ?? width;
        if (!clampTarget || clampTarget.width !== texW || clampTarget.height !== texH) { clampTarget?.dispose(); clampTarget = new WebGLRenderTarget(texW, texH, { type: HalfFloatType }); }
        const clampMat = clampQuad.material as ShaderMaterial;
        clampMat.uniforms["map"]!.value = target.texture;
        clampMat.uniforms["texelSize"]!.value = new Vector2(1 / texW, 1 / texH);
        const prevTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(clampTarget); clampQuad.render(renderer); renderer.setRenderTarget(prevTarget);
        const m = quad.material as InstanceType<typeof DenoiseMaterial> & { sigma: number; threshold: number; kSigma: number; map: unknown; opacity: number };
        // Smoothing fades as the image settles, so the finished render keeps its fine detail; the threshold stays
        // high enough that remaining stray bright pixels blend into their surroundings instead of being kept.
        const done = Math.min(1, pt.samples / samples);
        m.sigma = 3 - 2.2 * done; m.threshold = 0.14 - 0.05 * done; m.kSigma = 1; m.opacity = (source.material as Material).opacity; m.map = clampTarget.texture;
        const auto = renderer.autoClear; renderer.autoClear = false; quad.render(renderer); renderer.autoClear = auto;
      };
      clampCleanup = () => { clampQuad.dispose(); clampTarget?.dispose(); clampTarget = null; };
      tracer.current = pt;
      // Built on the main thread: the asynchronous build needs a separate worker that is not set up here.
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      if (cancelled) return;
      pt.setScene(snapshot, camera);
      if (cancelled) return;
      starting.current = false;
    }).catch((error: unknown) => { if (!cancelled) onError(error instanceof Error ? error.message : tr("Path tracing is unavailable on this device")); });
    return () => { cancelled = true; tracer.current?.dispose(); tracer.current = null; environment?.dispose(); view.map?.dispose(); denoise?.material.dispose(); denoise?.dispose(); clampCleanup?.(); starting.current = false; gl.setPixelRatio(pixelRatio); gl.setSize(size.width, size.height, false); };
  }, [rendering, samples, width, gl, scene, camera, size.width, size.height, onError]);
  useFrame((state) => {
    const pt = tracer.current, goal = fly.current;
    if (goal && !rendering && controls.current) {
      camera.position.lerp(goal.position, 0.2); controls.current.target.lerp(goal.target, 0.2);
      if (camera.position.distanceTo(goal.position) < 0.004 && controls.current.target.distanceTo(goal.target) < 0.004) { camera.position.copy(goal.position); controls.current.target.copy(goal.target); fly.current = null; }
      controls.current.update();
    }
    if (rendering && pt && !starting.current) {
      if (pt.samples < samples) pt.renderSample();
      if (performance.now() - progressAt.current > 500) { onProgress(Math.floor(pt.samples)); progressAt.current = performance.now(); }
    } else gl.render(scene, camera);
    if (!ready.current && state.clock.elapsedTime > 0.1) { ready.current = true; onReady(); }
  }, 1);
  return <OrbitControls ref={controls} makeDefault target={target} enabled={!rendering} mouseButtons={{ LEFT: -1 as unknown as MOUSE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }} enableZoom={false} minDistance={0} maxDistance={Infinity} minPolarAngle={0.01} maxPolarAngle={Math.PI - 0.01} enableDamping dampingFactor={0.12} />;
}
/** Median despeckle for saved images: a pixel far brighter than its neighbourhood median (a lone firefly) is
 *  replaced by the average of its neighbours, brightest excluded. Two passes catch pairs of stray pixels.
 *  Real highlights sit on bright surroundings too, so they are left alone. */
function despeckle(source: HTMLCanvasElement): HTMLCanvasElement {
  const w = source.width, h = source.height, out = document.createElement("canvas"); out.width = w; out.height = h;
  const ctx = out.getContext("2d"); if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, w, h), d = image.data;
  const around = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  for (let pass = 0; pass < 2; pass++) {
    const src = new Uint8ClampedArray(d);
    const lum = (i: number) => (src[i] ?? 0) * 0.299 + (src[i + 1] ?? 0) * 0.587 + (src[i + 2] ?? 0) * 0.114;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, own = lum(p * 4);
      if (own < 70) continue;
      const lums = around.map((o) => lum((p + o) * 4)).sort((a, b) => a - b);
      const median = ((lums[3] ?? 0) + (lums[4] ?? 0)) / 2;
      if (own <= median + 38) continue;
      const brightest = around[lums.indexOf(lums[7] ?? 0)] ?? -1;
      let r = 0, g = 0, b = 0;
      for (const o of around) { if (o === brightest) continue; const i = (p + o) * 4; r += src[i] ?? 0; g += src[i + 1] ?? 0; b += src[i + 2] ?? 0; }
      d[p * 4] = r / 7; d[p * 4 + 1] = g / 7; d[p * 4 + 2] = b / 7;
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}
