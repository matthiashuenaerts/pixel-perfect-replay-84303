import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { BackSide, Box3, CanvasTexture, Color, DoubleSide, Mesh, MeshStandardMaterial, Plane, RepeatWrapping, Shape, SRGBColorSpace, TextureLoader, Vector3, type Group, type Ray, type Texture } from "three";
import type { Material } from "@/lib/library";
import type { Scene, Room, Placed, Decor } from "@/lib/planner/model";
import { bounds, distance, projectOnWall, resizePlaced, snapGrid, snapPlacement, surfaceHeight, type Edge } from "@/lib/planner/geometry";
import { resolveSlots } from "@/lib/planner/finishes";
import { decorEntry, type DecorEntry } from "@/lib/planner/decor";

export type SurfacePalette = { carcass: string; front: string; handle: string; floor: string; wall: string; sky: string; light: string };
export type SceneProps = {
  scene: Scene; room: Room; materials: Material[]; urls: Record<string, string>; palette: SurfacePalette; selected: string[];
  /** Cabinets and decor can be dragged and resized directly in the view. */
  editable: boolean;
  onSelect: (id: string, add?: boolean) => void;
  /** A change in progress (while dragging); onCommit makes the last one permanent. */
  onDraft: (scene: Scene) => void;
  onCommit: () => void;
};

const UP = new Vector3(0, 1, 0);
const patterns = new Map<string, HTMLCanvasElement>();
function texturePattern(kind: "wood" | "tile" | "stone", color: string): CanvasTexture {
  const key = `${kind}:${color}`;
  let canvas = patterns.get(key);
  if (!canvas) {
    canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 512);
      let seed = 21;
      const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let n = 0; n < (kind === "stone" ? 6000 : 1600); n++) {
        ctx.strokeStyle = new Color(color).multiplyScalar(0.88 + random() * 0.24).getStyle();
        ctx.lineWidth = kind === "wood" ? random() * 1.6 : 1;
        const x = random() * 512, y = random() * 512;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kind === "wood" ? x + random() * 5 : x + 1, kind === "wood" ? y + 40 + random() * 200 : y + 1); ctx.stroke();
      }
      if (kind !== "stone") {
        ctx.strokeStyle = new Color(color).multiplyScalar(0.75).getStyle(); ctx.lineWidth = 2;
        for (let x = 0; x <= 512; x += kind === "wood" ? 128 : 256) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(512, 0); ctx.stroke();
      }
    }
    patterns.set(key, canvas);
  }
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

function useSurface(material: Material | undefined, fallback: string, urls: Record<string, string>, size: [number, number] = [1, 1], look: { roughness: number; metalness: number } = { roughness: 0.6, metalness: 0 }) {
  const result = useMemo(() => {
    const color = material?.color ?? fallback;
    const mat = new MeshStandardMaterial({ color, roughness: material?.roughness ?? look.roughness, metalness: material?.metalness ?? look.metalness });
    if (material?.has_grain || material?.kind === "worktop") {
      mat.map = texturePattern(material.has_grain ? "wood" : "stone", color); mat.color.set("white");
      const scale = (material.texture_scale_mm || 1000) / 1000;
      mat.map.repeat.set(size[0] / scale, size[1] / scale);
    }
    return mat;
  }, [material, fallback, size[0], size[1], look.roughness, look.metalness]);
  useEffect(() => {
    const loader = new TextureLoader(); let cancelled = false;
    const loaded: Texture[] = [];
    const paths: ["map" | "normalMap" | "roughnessMap", string | null | undefined][] = [["map", material?.albedo_path], ["normalMap", material?.normal_path], ["roughnessMap", material?.roughness_path]];
    for (const [key, path] of paths) {
      const url = path ? urls[path] : undefined; if (!url) continue;
      loader.load(url, (texture) => {
        if (cancelled) { texture.dispose(); return; }
        loaded.push(texture); texture.wrapS = texture.wrapT = RepeatWrapping;
        const scale = (material?.texture_scale_mm || 1000) / 1000; texture.repeat.set(size[0] / scale, size[1] / scale);
        if (key === "map") { texture.colorSpace = SRGBColorSpace; result.color.set("white"); result.map?.dispose(); }
        result[key] = texture; result.needsUpdate = true;
      });
    }
    return () => { cancelled = true; loaded.forEach((t) => t.dispose()); };
  }, [result, material, urls, size[0], size[1]]);
  useEffect(() => () => { result.map?.dispose(); result.dispose(); }, [result]);
  return result;
}

/* ---------- direct manipulation ---------- */

type Pointer = ThreeEvent<PointerEvent>;
const capture = (e: Pointer, on: boolean) => { const el = e.target as unknown as Element; if (on) el.setPointerCapture(e.pointerId); else el.releasePointerCapture(e.pointerId); };
const cursor = (value: string) => { document.body.style.cursor = value; };

/** Pointer drag on a 3D object: the orbit camera pauses while the drag lasts. */
function useDrag<S>(enabled: boolean, begin: (e: Pointer) => S, move: (state: S, e: Pointer) => void, end: () => void) {
  const active = useRef<{ state: S; x: number; y: number; moved: boolean } | null>(null);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  if (!enabled) return {};
  const finish = (e: Pointer) => {
    const a = active.current; if (!a) return;
    active.current = null; capture(e, false);
    if (controls) controls.enabled = true;
    if (a.moved) end();
  };
  return {
    onPointerDown: (e: Pointer) => {
      if (e.button !== 0) return;
      e.stopPropagation(); capture(e, true);
      active.current = { state: begin(e), x: e.clientX, y: e.clientY, moved: false };
      if (controls) controls.enabled = false;
    },
    onPointerMove: (e: Pointer) => {
      const a = active.current; if (!a) return;
      e.stopPropagation();
      if (!a.moved && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4) return;
      a.moved = true; move(a.state, e);
    },
    onPointerUp: finish, onPointerCancel: finish,
    onPointerOver: (e: Pointer) => { e.stopPropagation(); cursor("grab"); },
    onPointerOut: () => cursor(""),
  };
}
/** How far along an axis (m) the pointer ray has travelled from the grab point. */
function axisTravel(origin: Vector3, axis: Vector3, ray: Ray): number | null {
  const w = origin.clone().sub(ray.origin), b = axis.dot(ray.direction), d = axis.dot(w), e = ray.direction.dot(w), den = 1 - b * b;
  return den < 1e-4 ? null : (b * e - d) / den;
}
function Handle({ position, axis, arrow, color, onStart, onMove, onEnd }: { position: [number, number, number]; axis: [number, number, number]; arrow?: boolean; color: string; onStart: () => void; onMove: (mm: number) => void; onEnd: () => void }) {
  const drag = useDrag(true, (e) => { onStart(); return { origin: e.point.clone(), axis: new Vector3(...axis).transformDirection(e.eventObject.matrixWorld) }; }, (s, e) => { const t = axisTravel(s.origin, s.axis, e.ray); if (t !== null) onMove(t * 1000); }, onEnd);
  return <mesh position={position} renderOrder={20} userData={{ helper: true }} {...drag}>
    {arrow ? <coneGeometry args={[0.045, 0.11, 20]} /> : <sphereGeometry args={[0.034, 20, 14]} />}
    <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.95} />
  </mesh>;
}

/* ---------- cabinets ---------- */

function Panel({ position, size, material }: { position: [number, number, number]; size: [number, number, number]; material: MeshStandardMaterial }) {
  return <mesh position={position} castShadow receiveShadow material={material}><boxGeometry args={size} /></mesh>;
}
function Pull({ at, vertical, length, kind, material }: { at: [number, number, number]; vertical: boolean; length: number; kind: "bar" | "knob" | "none"; material: MeshStandardMaterial }) {
  if (kind === "none") return null;
  if (kind === "knob") return <group position={at}>
    <mesh position={[0, 0, 0.022]} castShadow material={material}><sphereGeometry args={[0.014, 20, 14]} /></mesh>
    <mesh position={[0, 0, 0.008]} rotation-x={Math.PI / 2} material={material}><cylinderGeometry args={[0.005, 0.007, 0.016, 12]} /></mesh>
  </group>;
  const off = Math.max(0.01, length / 2 - 0.02);
  return <group position={at}>
    <mesh position={[0, 0, 0.03]} rotation-z={vertical ? 0 : Math.PI / 2} castShadow material={material}><cylinderGeometry args={[0.0055, 0.0055, length, 14]} /></mesh>
    {[-off, off].map((o) => <mesh key={o} position={vertical ? [0, o, 0.015] : [o, 0, 0.015]} rotation-x={Math.PI / 2} material={material}><cylinderGeometry args={[0.004, 0.004, 0.03, 10]} /></mesh>)}
  </group>;
}

function Cabinet({ item, scene, room, materials, urls, palette, selected, editable, onSelect, onDraft, onCommit }: SceneProps & { item: Placed }) {
  const slots = resolveSlots(item, scene.models);
  const get = (slot: string) => materials.find((m) => m.id === slots[slot]);
  const [w, h, d] = [item.w / 1000, item.h / 1000, item.d / 1000];
  const body = useSurface(get("carcass"), palette.carcass, urls, [w, h]);
  const front = useSurface(get("front"), palette.front, urls, [w, h]);
  const handle = useSurface(get("handle"), palette.handle, urls, [1, 1], { roughness: 0.3, metalness: 0.85 });
  const top = useSurface(get("worktop"), palette.carcass, urls, [w, d], { roughness: 0.35, metalness: 0 });
  const t = Math.min(0.018, w / 4, h / 4, d / 4);
  const mount = item.snapshot.mount, worktop = mount === "worktop";
  const model = scene.models.find((m) => m.id === item.modelId);
  const style = model?.style ?? "flat", pull = model?.handle ?? "bar";
  const drawers = item.snapshot.drawer_count, doors = item.snapshot.door_count;
  const plinth = mount === "floor" || mount === "tall" ? Math.min(0.1, h / 5) : 0;
  const count = Math.max(1, drawers || doors);
  const frontHeight = (h - plinth) / (drawers || 1), frontWidth = w / (drawers ? 1 : count);
  const oven = /oven|microwave/i.test(item.snapshot.name);
  const isSelected = selected.includes(item.id), single = isSelected && selected.length === 1;

  const origin = useRef<{ item: Placed; base: Scene } | null>(null);
  const apply = (next: Placed) => { const o = origin.current; if (o) onDraft({ ...o.base, items: o.base.items.map((i) => (i.id === next.id ? next : i)) }); };
  const drag = useDrag(editable,
    (e) => { onSelect(item.id, e.shiftKey); origin.current = { item, base: scene }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone() }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const moved = { ...o.item, x: o.item.x + (p.x - s.grab.x) * 1000, y: o.item.y + (p.z - s.grab.z) * 1000 };
      apply(worktop ? { ...moved, x: snapGrid(moved.x, 10), y: snapGrid(moved.y, 10) } : snapPlacement(moved, room, o.base.items, 160));
    }, onCommit);
  const start = () => { origin.current = { item, base: scene }; };
  const edge = (which: Edge) => (mm: number) => { const o = origin.current; if (o) apply(resizePlaced(o.item, which, mm, room)); };
  const lift = (mm: number) => { const o = origin.current; if (o) apply({ ...o.item, z: Math.max(0, snapGrid(o.item.z + mm, 10)) }); };
  const raise = (mm: number) => { const o = origin.current; if (!o) return; const s = o.item.snapshot, step = Math.max(1, s.height_step); apply({ ...o.item, h: Math.max(Math.min(s.height_min, s.height_max), Math.min(Math.max(s.height_max, s.height_min), Math.round((o.item.h + mm) / step) * step)) }); };

  return <group position={[item.x / 1000, item.z / 1000, item.y / 1000]} rotation-y={-item.rotation * Math.PI / 180} {...drag} {...(editable ? {} : { onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect(item.id); } })}>
    {worktop || h < 0.12 ? <Panel size={[w, h, d]} position={[w / 2, h / 2, d / 2]} material={worktop ? top : front} /> : <>
      <Panel size={[t, h - plinth, d]} position={[t / 2, (h + plinth) / 2, d / 2]} material={body} />
      <Panel size={[t, h - plinth, d]} position={[w - t / 2, (h + plinth) / 2, d / 2]} material={body} />
      <Panel size={[w - 2 * t, h - plinth, t]} position={[w / 2, (h + plinth) / 2, t / 2]} material={body} />
      {[plinth + t / 2, h - t / 2].map((y) => <Panel key={y} size={[w, t, d]} position={[w / 2, y, d / 2]} material={body} />)}
      {Array.from({ length: Math.min(12, item.snapshot.shelf_count) }, (_, i) => <Panel key={`s${i}`} size={[w - 2 * t, t, d - t]} position={[w / 2, plinth + (h - plinth) * (i + 1) / (item.snapshot.shelf_count + 1), d / 2]} material={body} />)}
      {plinth > 0 && <Panel size={[w, plinth, t]} position={[w / 2, plinth / 2, d - 0.05]} material={front} />}
      {(doors > 0 || drawers > 0) && Array.from({ length: Math.min(12, count) }, (_, i) => {
        const x = drawers ? w / 2 : (i + 0.5) * frontWidth, y = drawers ? plinth + (i + 0.5) * frontHeight : (h + plinth) / 2;
        const fw = frontWidth - 0.004, fh = frontHeight - 0.004, face = d + t / 2 + (style === "shaker" ? 0.009 : 0);
        const vertical = !drawers && fh > 0.4, length = Math.min(0.192, (vertical ? fh : fw) * 0.5);
        const side = count === 1 || i % 2 === 0 ? 1 : -1;
        const low = y - fh / 2 + 0.05 + length / 2, high = y + fh / 2 - 0.05 - length / 2;
        const at: [number, number, number] = vertical
          ? [x + side * (fw / 2 - 0.04), mount === "wall" ? low : h > 1.5 ? Math.max(low, Math.min(high, 1.05 - item.z / 1000)) : high, face]
          : [x, fh < 0.14 ? y : y + fh / 2 - 0.05, face];
        return <group key={`front${i}`}>
          <Panel size={[fw, fh, t]} position={[x, y, d]} material={front} />
          {style === "shaker" && <>
            {[-1, 1].map((sign) => <Panel key={`v${sign}`} size={[0.06, fh, 0.009]} position={[x + sign * (fw / 2 - 0.03), y, d + t / 2 + 0.0045]} material={front} />)}
            {[-1, 1].map((sign) => <Panel key={`h${sign}`} size={[fw - 0.12, 0.06, 0.009]} position={[x, y + sign * (fh / 2 - 0.03), d + t / 2 + 0.0045]} material={front} />)}
          </>}
          <Pull at={at} vertical={vertical} length={length} kind={pull} material={handle} />
        </group>;
      })}
      {oven && <group position={[w / 2, h > 1.5 ? Math.max(0.4, 1.05 - item.z / 1000) : (h + plinth) / 2, d + t / 2 + 0.012]}>
        <mesh castShadow><boxGeometry args={[w - 0.03, Math.min(0.56, h - plinth - 0.06), 0.012]} /><meshStandardMaterial color="#17181a" roughness={0.12} metalness={0.4} /></mesh>
        <mesh position={[0, Math.min(0.56, h - plinth - 0.06) / 2 - 0.05, 0.03]} rotation-z={Math.PI / 2} material={handle}><cylinderGeometry args={[0.008, 0.008, w - 0.12, 14]} /></mesh>
      </group>}
      {scene.appearance.underCabinet && mount === "wall" && <>
        <mesh position={[w / 2, -0.004, d - 0.05]}><boxGeometry args={[w - 0.04, 0.006, 0.014]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={4} /></mesh>
        <pointLight position={[w / 2, -0.06, d / 2]} color={palette.light} intensity={1.2 * scene.appearance.intensity} distance={2} decay={2} />
      </>}
    </>}
    {isSelected && <mesh position={[w / 2, h / 2, d / 2]} userData={{ helper: true }} raycast={() => null}><boxGeometry args={[w + 0.014, h + 0.014, d + 0.014]} /><meshBasicMaterial wireframe color={palette.front} /></mesh>}
    {single && editable && <>
      <Handle position={[w + 0.04, h / 2, d / 2]} axis={[1, 0, 0]} color={palette.front} onStart={start} onMove={edge("right")} onEnd={onCommit} />
      <Handle position={[-0.04, h / 2, d / 2]} axis={[-1, 0, 0]} color={palette.front} onStart={start} onMove={edge("left")} onEnd={onCommit} />
      <Handle position={[w / 2, h / 2, d + 0.06]} axis={[0, 0, 1]} color={palette.front} onStart={start} onMove={edge("front")} onEnd={onCommit} />
      {worktop && <Handle position={[w / 2, h / 2, -0.04]} axis={[0, 0, -1]} color={palette.front} onStart={start} onMove={edge("back")} onEnd={onCommit} />}
      {!worktop && <Handle position={[w / 2, h + 0.04, d / 2]} axis={[0, 1, 0]} color={palette.front} onStart={start} onMove={raise} onEnd={onCommit} />}
      {mount !== "floor" && mount !== "tall" && <Handle arrow position={[w / 2, h + 0.22, d / 2]} axis={[0, 1, 0]} color={palette.handle} onStart={start} onMove={lift} onEnd={onCommit} />}
    </>}
  </group>;
}

/* ---------- room shell ---------- */

function Walls({ room, scene, palette }: Pick<SceneProps, "room" | "scene" | "palette">) {
  const groups = useRef<(Group | null)[]>([]);
  const { camera } = useThree();
  useFrame(() => {
    room.walls.forEach((wall, i) => {
      const group = groups.current[i]; if (!group) return;
      const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y;
      const dot = (camera.position.x * 1000 - (wall.a.x + wall.b.x) / 2) * -dy + (camera.position.z * 1000 - (wall.a.y + wall.b.y) / 2) * dx;
      group.visible = !scene.appearance.cutaway || dot >= 0;
    });
  });
  const trim = <meshStandardMaterial color={palette.carcass} roughness={0.55} />;
  return <>{room.walls.map((wall, i) => {
    const length = distance(wall.a, wall.b) / 1000, height = wall.height / 1000, thick = wall.thickness / 1000;
    const openings = room.features.filter((f) => ["door", "window", "opening"].includes(f.kind) && distance(f, projectOnWall(f, wall)) <= Math.max(250, wall.thickness)).map((f) => ({ ...f, offset: distance(wall.a, projectOnWall(f, wall)) / 1000 })).sort((a, b) => a.offset - b.offset);
    const segments: { x: number; w: number; y: number; h: number }[] = [], skirting: { x: number; w: number }[] = []; let cursor = 0, floor = 0;
    for (const f of openings) {
      const start = Math.max(cursor, Math.min(length, f.offset)), end = Math.min(length, start + f.width / 1000);
      if (start > cursor) segments.push({ x: (start + cursor) / 2, w: start - cursor, y: height / 2, h: height });
      const bottom = Math.min(height, f.sill / 1000), top = Math.min(height, bottom + f.height / 1000);
      if (bottom > 0) segments.push({ x: (start + end) / 2, w: end - start, y: bottom / 2, h: bottom });
      if (top < height) segments.push({ x: (start + end) / 2, w: end - start, y: (height + top) / 2, h: height - top });
      if (bottom < 0.07) { if (start > floor) skirting.push({ x: (start + floor) / 2, w: start - floor }); floor = end; }
      cursor = end;
    }
    if (cursor < length) segments.push({ x: (length + cursor) / 2, w: length - cursor, y: height / 2, h: height });
    if (floor < length) skirting.push({ x: (length + floor) / 2, w: length - floor });
    return <group key={wall.id} ref={(g) => { groups.current[i] = g; }} position={[wall.a.x / 1000, 0, wall.a.y / 1000]} rotation-y={-Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x)}>
      {segments.filter((s) => s.w > 0 && s.h > 0).map((s, j) => <mesh key={j} position={[s.x, s.y, 0]} castShadow receiveShadow><boxGeometry args={[s.w, s.h, thick]} /><meshStandardMaterial color={scene.appearance.wallColor} roughness={0.9} /></mesh>)}
      {skirting.filter((s) => s.w > 0.02).flatMap((s, j) => [-1, 1].map((side) => <mesh key={`k${j}${side}`} position={[s.x, 0.035, side * (thick / 2 + 0.006)]} receiveShadow><boxGeometry args={[s.w, 0.07, 0.012]} />{trim}</mesh>))}
      {openings.filter((f) => f.kind !== "opening").map((f) => {
        const fw = f.width / 1000, fh = Math.min(height - f.sill / 1000, f.height / 1000), deep = thick + 0.03;
        return <group key={f.id} position={[f.offset + fw / 2, f.sill / 1000 + fh / 2, 0]}>
          {[-1, 1].map((s) => <mesh key={s} position={[s * (fw / 2 - 0.025), 0, 0]} castShadow><boxGeometry args={[0.05, fh, deep]} />{trim}</mesh>)}
          <mesh position={[0, fh / 2 - 0.025, 0]} castShadow><boxGeometry args={[fw, 0.05, deep]} />{trim}</mesh>
          {f.kind === "window" ? <>
            <mesh position={[0, -fh / 2 + 0.02, 0]} castShadow><boxGeometry args={[fw + 0.06, 0.04, thick + 0.1]} />{trim}</mesh>
            {fw > 1.2 && <mesh><boxGeometry args={[0.04, fh, 0.05]} />{trim}</mesh>}
            <mesh><boxGeometry args={[fw - 0.1, fh - 0.09, 0.006]} /><meshStandardMaterial color={palette.sky} roughness={0.05} metalness={0.1} transparent opacity={0.22} /></mesh>
          </> : <>
            <mesh position={[0, -0.025, 0]} castShadow receiveShadow><boxGeometry args={[fw - 0.1, fh - 0.05, 0.04]} />{trim}</mesh>
            {[-1, 1].map((s) => <mesh key={`l${s}`} position={[fw / 2 - 0.13, 1.02 - fh / 2, s * 0.045]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.009, 0.009, 0.13, 12]} /><meshStandardMaterial color={palette.handle} metalness={0.85} roughness={0.3} /></mesh>)}
          </>}
        </group>;
      })}
    </group>;
  })}</>;
}

/* ---------- decor ---------- */

function LoadedDecor({ entry }: { entry: DecorEntry }) {
  const gltf = useGLTF(entry.url);
  const fitted = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const box = new Box3().setFromObject(clone), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    const scale = entry.height ? entry.height / Math.max(0.001, size.y) : 1;
    clone.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { clone, scale, offset: [-center.x * scale, -(entry.hang ? box.max.y : box.min.y) * scale, -center.z * scale] as [number, number, number], drop: size.y * scale };
  }, [gltf.scene, entry.height, entry.hang]);
  return <>
    <group position={fitted.offset} scale={fitted.scale}><primitive object={fitted.clone} /></group>
    {entry.hang && <pointLight position={[0, -fitted.drop - 0.05, 0]} intensity={2.5} distance={5} decay={2} color="#ffe2b8" />}
  </>;
}

function Decoration({ decor, scene, room, palette, selected, editable, onSelect, onDraft, onCommit }: Omit<SceneProps, "materials" | "urls"> & { decor: Decor }) {
  const entry = decorEntry(decor.kind);
  const origin = useRef<{ decor: Decor; base: Scene } | null>(null);
  const drag = useDrag(editable,
    (e) => { onSelect(decor.id, e.shiftKey); origin.current = { decor, base: scene }; return { plane: new Plane(UP, -e.point.y), grab: e.point.clone() }; },
    (s, e) => {
      const o = origin.current, p = e.ray.intersectPlane(s.plane, new Vector3()); if (!o || !p) return;
      const x = Math.round(o.decor.x + (p.x - s.grab.x) * 1000), y = Math.round(o.decor.y + (p.z - s.grab.z) * 1000);
      const z = entry?.hang || entry?.wall || decor.kind === "pendant" ? o.decor.z : surfaceHeight({ x, y }, o.base.items, room.id);
      onDraft({ ...o.base, decor: o.base.decor.map((d) => (d.id === decor.id ? { ...d, x, y, z } : d)) });
    }, onCommit);
  return <group position={[decor.x / 1000, decor.z / 1000, decor.y / 1000]} rotation-y={-decor.rotation * Math.PI / 180} scale={decor.scale} {...drag} {...(editable ? {} : { onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect(decor.id); } })}>
    {entry ? <Suspense fallback={null}><LoadedDecor entry={entry} /></Suspense> : decor.kind === "glass" ? <mesh position={[0, 0.06, 0]} castShadow><cylinderGeometry args={[0.035, 0.025, 0.12, 32, 1, true]} /><meshPhysicalMaterial color={palette.carcass} transmission={0.96} roughness={0.04} thickness={0.003} side={DoubleSide} /></mesh> : decor.kind === "pendant" ? <>
      <mesh position={[0, 0.15, 0]} castShadow><sphereGeometry args={[0.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={palette.handle} metalness={0.6} roughness={0.3} side={DoubleSide} /></mesh>
      <mesh position={[0, 0.02, 0]}><sphereGeometry args={[0.028, 16, 12]} /><meshStandardMaterial emissive={palette.light} emissiveIntensity={5} color={palette.light} /></mesh>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.003, 0.003, 0.7, 8]} /><meshStandardMaterial color={palette.handle} /></mesh>
      <pointLight position={[0, -0.02, 0]} intensity={3} color={palette.light} distance={4} decay={2} />
    </> : null}
    {selected.includes(decor.id) && <mesh rotation-x={-Math.PI / 2} position={[0, entry?.hang ? -0.01 : 0.006, 0]} renderOrder={20} userData={{ helper: true }} raycast={() => null}><ringGeometry args={[0.16, 0.185, 48]} /><meshBasicMaterial color={palette.front} depthTest={false} transparent side={DoubleSide} /></mesh>}
  </group>;
}

export function RoomScene(props: SceneProps) {
  const { scene, room, palette } = props;
  const b = bounds(room), appearance = scene.appearance;
  const shape = useMemo(() => {
    const shape = new Shape();
    const points = room.walls.length >= 3 ? room.walls.map((w) => w.a) : [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
    points.forEach((p, i) => { if (i === 0) shape.moveTo(p.x / 1000, -p.y / 1000); else shape.lineTo(p.x / 1000, -p.y / 1000); }); shape.closePath(); return shape;
  }, [room.walls, b.x, b.y, b.width, b.height]);
  const floor = useMemo(() => { const t = texturePattern(appearance.floor, appearance.floorColor); t.repeat.set(1.5, 1.5); return t; }, [appearance.floor, appearance.floorColor]);
  useEffect(() => () => floor.dispose(), [floor]);
  const angle = appearance.sunAngle * Math.PI / 180, evening = appearance.lighting === "evening";
  const center: [number, number, number] = [(b.x + b.width / 2) / 1000, 0, (b.y + b.height / 2) / 1000];
  const ceiling = room.height / 1000;
  const spots = useMemo(() => {
    const nx = Math.max(1, Math.min(4, Math.round(b.width / 1500))), nz = Math.max(1, Math.min(3, Math.round(b.height / 1500))), list: [number, number][] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) list.push([(b.x + (b.width * (i + 0.5)) / nx) / 1000, (b.y + (b.height * (j + 0.5)) / nz) / 1000]);
    return list;
  }, [b.x, b.y, b.width, b.height]);
  const lit = Math.max(1, Math.ceil(spots.length / 4));
  return <>
    <color attach="background" args={[palette.sky]} />
    <ambientLight intensity={evening ? 0.3 : 0.6} />
    <hemisphereLight args={[palette.sky, appearance.floorColor, evening ? 0.3 : 0.65]} />
    <directionalLight position={[center[0] + 5 * Math.cos(angle), 6, center[2] + 5 * Math.sin(angle)]} intensity={(evening ? 0.4 : 2.8) * appearance.intensity} color={palette.light} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0002} shadow-normalBias={0.02} />
    <Environment resolution={128}><Lightformer intensity={3 * appearance.intensity} position={[center[0], 5, center[2]]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} /><Lightformer intensity={1.5} position={[center[0] - 5, 2, center[2]]} rotation-y={Math.PI / 2} scale={[5, 4, 1]} color={palette.sky} /></Environment>
    <mesh rotation-x={-Math.PI / 2} position={[center[0], -0.02, center[2]]} receiveShadow raycast={() => null}><circleGeometry args={[40, 48]} /><meshStandardMaterial color={palette.wall} roughness={1} /></mesh>
    <mesh rotation-x={-Math.PI / 2} receiveShadow><shapeGeometry args={[shape]} /><meshStandardMaterial map={floor} roughness={appearance.floor === "wood" ? 0.5 : 0.3} /></mesh>
    {appearance.ceiling && <mesh rotation-x={-Math.PI / 2} position={[0, ceiling, 0]} raycast={() => null}><shapeGeometry args={[shape]} /><meshStandardMaterial color={appearance.wallColor} roughness={0.95} side={BackSide} /></mesh>}
    {appearance.ceiling && appearance.spots && spots.map(([x, z], i) => <group key={i} position={[x, ceiling - 0.004, z]}>
      <mesh rotation-x={Math.PI / 2} raycast={() => null}><circleGeometry args={[0.045, 24]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={evening ? 9 : 4} /></mesh>
      {i % lit === 0 && <pointLight position={[0, -0.1, 0]} color={palette.light} intensity={(evening ? 5 : 1.5) * appearance.intensity} distance={6} decay={2} />}
    </group>)}
    <Walls room={room} scene={scene} palette={palette} />
    {scene.items.filter((i) => i.roomId === room.id).map((item) => <Cabinet key={item.id} {...props} item={item} />)}
    {scene.decor.filter((d) => d.roomId === room.id).map((decor) => <Decoration key={decor.id} {...props} decor={decor} />)}
    {room.features.filter((f) => ["column", "obstacle"].includes(f.kind)).map((f) => <mesh key={f.id} position={[(f.x + f.width / 2) / 1000, (f.height || room.height) / 2000, (f.y + f.depth / 2) / 1000]} rotation-y={-f.rotation * Math.PI / 180} castShadow receiveShadow><boxGeometry args={[f.width / 1000, (f.height || room.height) / 1000, f.depth / 1000]} /><meshStandardMaterial color={appearance.wallColor} /></mesh>)}
  </>;
}
