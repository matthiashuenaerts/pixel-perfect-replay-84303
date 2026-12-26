import { Camera, OrthographicCamera, Raycaster, Vector2, Vector3 } from "three";
/** Wheel pixels, lines and pages use the same physical travel. */
export function wheelPixels(delta: number, mode = 0): number {
  return delta * (mode === 1 ? 16 : mode === 2 ? 100 : 1);
}
/** Existing +/- callers use reciprocal factors. Equal clicks now travel equal distances. */
export function zoomButtonPixels(factor: number): number {
  return Number.isFinite(factor) && factor > 0 ? Math.log(factor) / Math.log(1 / 0.75) * 100 : 0;
}
/** Perspective zoom is a dolly, not shrinking the distance to an orbit target.
 * Move camera AND target, allowing travel through the old focus with no asymptotic slowdown.
 * Parallel projection keeps cursor-anchored, proportional screen magnification.
 */
export function travelCamera(camera: Camera, target: Vector3, pixels: number, pointer = new Vector2()): void {
  if (!Number.isFinite(pixels) || !pixels) return;
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  ray.setFromCamera(pointer, camera);
  if (camera instanceof OrthographicCamera) {
    const before = new Vector3(pointer.x, pointer.y, 0).unproject(camera);
    camera.zoom = Math.max(1e-8, Math.min(1e8, camera.zoom * Math.exp(-pixels * 0.0015)));
    camera.updateProjectionMatrix();
    const after = new Vector3(pointer.x, pointer.y, 0).unproject(camera);
    const offset = before.sub(after);
    camera.position.add(offset); target.add(offset);
  } else {
    const offset = ray.ray.direction.multiplyScalar(-pixels * 0.002);
    camera.position.add(offset); target.add(offset);
  }
  camera.updateMatrixWorld();
}
type ZoomOrbit = { target: Vector3; enabled: boolean; update: () => unknown };
/** Native listener prevents both page scrolling and double zooming by the orbit control. */
export function bindCameraZoom(element: HTMLElement, camera: Camera, orbit: () => ZoomOrbit | null, before: () => void = () => {}): () => void {
  const pointer = (x: number, y: number) => {
    const rect = element.getBoundingClientRect();
    return new Vector2((x-rect.left)/rect.width*2-1, -(y-rect.top)/rect.height*2+1);
  };
  const apply = (pixels: number, x: number, y: number) => {
    const control = orbit(); if (!control?.enabled) return;
    before(); travelCamera(camera, control.target, pixels, pointer(x,y)); control.update();
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault(); event.stopImmediatePropagation();
    apply(wheelPixels(event.deltaY,event.deltaMode),event.clientX,event.clientY);
  };
  const touches = new Map<number, { x: number; y: number }>();
  let distance: number | null = null;
  const down = (e: PointerEvent) => { if (e.pointerType === "touch") { touches.set(e.pointerId,{ x:e.clientX,y:e.clientY }); distance=null; } };
  const move = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId,{ x:e.clientX,y:e.clientY });
    const [a,b] = [...touches.values()]; if (!a || !b) return;
    const next = Math.hypot(a.x-b.x,a.y-b.y);
    if (distance !== null) apply(distance-next,(a.x+b.x)/2,(a.y+b.y)/2);
    distance=next;
  };
  const up = (e: PointerEvent) => { touches.delete(e.pointerId); distance=null; };
  element.addEventListener("wheel",wheel,{ passive:false,capture:true });
  element.addEventListener("pointerdown",down); element.addEventListener("pointermove",move);
  window.addEventListener("pointerup",up); window.addEventListener("pointercancel",up);
  return () => { element.removeEventListener("wheel",wheel,true); element.removeEventListener("pointerdown",down); element.removeEventListener("pointermove",move); window.removeEventListener("pointerup",up); window.removeEventListener("pointercancel",up); };
}
