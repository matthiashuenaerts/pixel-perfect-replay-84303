import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Box3, CanvasTexture, Color, DoubleSide, Mesh, MeshStandardMaterial, RepeatWrapping, Shape, SRGBColorSpace, TextureLoader, Vector3, type Group, type Texture } from "three";
import type { Material } from "@/lib/library";
import type { Scene, Room, Placed, Decor } from "@/lib/planner/model";
import { bounds, distance, projectOnWall } from "@/lib/planner/geometry";
import { resolveSlots } from "@/lib/planner/finishes";

export type ModelAsset = { url: string; height: number };
export type SurfacePalette = { carcass: string; front: string; handle: string; floor: string; wall: string; sky: string; light: string };
export type SceneProps = { scene: Scene; room: Room; materials: Material[]; urls: Record<string, string>; assets: Partial<Record<Decor["kind"], ModelAsset>>; palette: SurfacePalette; onSelect: (id: string) => void; selected: string[] };

function texturePattern(kind: "wood" | "tile" | "stone", color: string): CanvasTexture {
  const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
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
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

function useSurface(material: Material | undefined, fallback: string, urls: Record<string, string>, size: [number, number] = [1, 1]) {
  const result = useMemo(() => {
    const color = material?.color ?? fallback;
    const mat = new MeshStandardMaterial({ color, roughness: material?.roughness ?? 0.6, metalness: material?.metalness ?? 0 });
    if (material?.has_grain || material?.kind === "worktop") {
      mat.map = texturePattern(material.has_grain ? "wood" : "stone", color); mat.color.set("white");
      const scale = (material.texture_scale_mm || 1000) / 1000;
      mat.map.repeat.set(size[0] / scale, size[1] / scale);
    }
    return mat;
  }, [material, fallback, size[0], size[1]]);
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

function Panel({ position, size, material }: { position: [number, number, number]; size: [number, number, number]; material: MeshStandardMaterial }) {
  return <mesh position={position} castShadow receiveShadow material={material}><boxGeometry args={size} /></mesh>;
}

function Cabinet({ item, scene, materials, urls, palette, selected, onSelect }: Omit<SceneProps, "room" | "assets"> & { item: Placed }) {
  const slots = resolveSlots(item, scene.models);
  const get = (slot: string) => materials.find((m) => m.id === slots[slot]);
  const [w, h, d] = [item.w / 1000, item.h / 1000, item.d / 1000];
  const body = useSurface(get("carcass"), palette.carcass, urls, [w, h]);
  const front = useSurface(get("front"), palette.front, urls, [w, h]);
  const handle = useSurface(get("handle"), palette.handle, urls);
  const top = useSurface(get("worktop"), palette.carcass, urls, [w, d]);
  const t = Math.min(0.018, w / 4, h / 4, d / 4);
  const mount = item.snapshot.mount;
  const style = scene.models.find((m) => m.id === item.modelId)?.style ?? "flat";
  const drawers = item.snapshot.drawer_count, doors = item.snapshot.door_count;
  const plinth = mount === "floor" || mount === "tall" ? Math.min(0.1, h / 5) : 0;
  const count = Math.max(1, drawers || doors);
  const frontHeight = (h - plinth) / (drawers || 1), frontWidth = w / (drawers ? 1 : count);
  return <group position={[item.x / 1000, item.z / 1000, item.y / 1000]} rotation-y={-item.rotation * Math.PI / 180} onClick={(e) => { e.stopPropagation(); onSelect(item.id); }}>
    {mount === "worktop" || h < 0.12 ? <Panel size={[w, h, d]} position={[w / 2, h / 2, d / 2]} material={mount === "worktop" ? top : front} /> : <>
      <Panel size={[t, h - plinth, d]} position={[t / 2, (h + plinth) / 2, d / 2]} material={body} />
      <Panel size={[t, h - plinth, d]} position={[w - t / 2, (h + plinth) / 2, d / 2]} material={body} />
      <Panel size={[w - 2 * t, h - plinth, t]} position={[w / 2, (h + plinth) / 2, t / 2]} material={body} />
      {[plinth + t / 2, h - t / 2].map((y) => <Panel key={y} size={[w, t, d]} position={[w / 2, y, d / 2]} material={body} />)}
      {Array.from({ length: Math.min(12, item.snapshot.shelf_count) }, (_, i) => <Panel key={`s${i}`} size={[w - 2 * t, t, d - t]} position={[w / 2, plinth + (h - plinth) * (i + 1) / (item.snapshot.shelf_count + 1), d / 2]} material={body} />)}
      {plinth > 0 && <Panel size={[w - 0.02, plinth, t]} position={[w / 2, plinth / 2, d - 0.06]} material={front} />}
      {(doors > 0 || drawers > 0) && Array.from({ length: Math.min(12, count) }, (_, i) => {
        const x = drawers ? w / 2 : (i + 0.5) * frontWidth, y = drawers ? plinth + (i + 0.5) * frontHeight : (h + plinth) / 2;
        const fw = frontWidth - 0.003, fh = frontHeight - 0.003;
        return <group key={`front${i}`}>
          <Panel size={[fw, fh, t]} position={[x, y, d]} material={front} />
          {style === "shaker" && <>
            {[-1, 1].map((sign) => <Panel key={`v${sign}`} size={[0.055, fh, 0.009]} position={[x + sign * (fw / 2 - 0.028), y, d + t]} material={front} />)}
            {[-1, 1].map((sign) => <Panel key={`h${sign}`} size={[fw, 0.055, 0.009]} position={[x, y + sign * (fh / 2 - 0.028), d + t]} material={front} />)}
          </>}
          <Panel size={[Math.min(0.16, fw * 0.6), 0.014, 0.022]} position={[x, y + fh / 2 - 0.045, d + 0.025]} material={handle} />
        </group>;
      })}
      {scene.appearance.underCabinet && mount === "wall" && <>
        <mesh position={[w / 2, -0.008, d - 0.04]}><boxGeometry args={[w - 0.04, 0.008, 0.012]} /><meshStandardMaterial color={palette.light} emissive={palette.light} emissiveIntensity={4} /></mesh>
        <pointLight position={[w / 2, -0.06, d / 2]} color={palette.light} intensity={1.2 * scene.appearance.intensity} distance={2} decay={2} />
      </>}
    </>}
    {selected.includes(item.id) && <mesh position={[w / 2, h / 2, d / 2]}><boxGeometry args={[w + 0.012, h + 0.012, d + 0.012]} /><meshBasicMaterial wireframe color={palette.light} /></mesh>}
  </group>;
}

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
  return <>{room.walls.map((wall, i) => {
    const length = distance(wall.a, wall.b) / 1000, height = wall.height / 1000;
    const openings = room.features.filter((f) => ["door", "window", "opening"].includes(f.kind) && distance(f, projectOnWall(f, wall)) <= Math.max(250, wall.thickness)).map((f) => ({ ...f, offset: distance(wall.a, projectOnWall(f, wall)) / 1000 })).sort((a, b) => a.offset - b.offset);
    const segments: { x: number; w: number; y: number; h: number }[] = []; let cursor = 0;
    for (const f of openings) {
      const start = Math.max(cursor, Math.min(length, f.offset)), end = Math.min(length, start + f.width / 1000);
      if (start > cursor) segments.push({ x: (start + cursor) / 2, w: start - cursor, y: height / 2, h: height });
      const bottom = Math.min(height, f.sill / 1000), top = Math.min(height, bottom + f.height / 1000);
      if (bottom > 0) segments.push({ x: (start + end) / 2, w: end - start, y: bottom / 2, h: bottom });
      if (top < height) segments.push({ x: (start + end) / 2, w: end - start, y: (height + top) / 2, h: height - top });
      cursor = end;
    }
    if (cursor < length) segments.push({ x: (length + cursor) / 2, w: length - cursor, y: height / 2, h: height });
    return <group key={wall.id} ref={(g) => { groups.current[i] = g; }} position={[wall.a.x / 1000, 0, wall.a.y / 1000]} rotation-y={-Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x)}>
      {segments.filter((s) => s.w > 0 && s.h > 0).map((s, j) => <mesh key={j} position={[s.x, s.y, 0]} castShadow receiveShadow><boxGeometry args={[s.w, s.h, wall.thickness / 1000]} /><meshStandardMaterial color={scene.appearance.wallColor} roughness={0.85} /></mesh>)}
      {openings.filter((f) => f.kind === "window").map((f) => <group key={f.id} position={[f.offset + f.width / 2000, (f.sill + f.height / 2) / 1000, 0]}>
        <mesh><boxGeometry args={[f.width / 1000, f.height / 1000, 0.008]} /><meshPhysicalMaterial color={palette.sky} roughness={0.05} transmission={0.9} thickness={0.008} /></mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * f.width / 2000, 0, 0]}><boxGeometry args={[0.035, f.height / 1000, 0.06]} /><meshStandardMaterial color={palette.carcass} /></mesh>)}
      </group>)}
    </group>;
  })}</>;
}

function LoadedDecor({ asset }: { asset: ModelAsset }) {
  const gltf = useGLTF(asset.url);
  const object = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const box = new Box3().setFromObject(clone), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    const s = asset.height / Math.max(0.001, size.y);
    clone.position.set(-center.x * s, -box.min.y * s, -center.z * s); clone.scale.setScalar(s);
    clone.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    return clone;
  }, [gltf.scene, asset.height]);
  return <primitive object={object} />;
}

function Decoration({ decor, asset, palette, onSelect }: { decor: Decor; asset: ModelAsset | undefined; palette: SurfacePalette; onSelect: (id: string) => void }) {
  return <group position={[decor.x / 1000, decor.z / 1000, decor.y / 1000]} rotation-y={-decor.rotation * Math.PI / 180} scale={decor.scale} onClick={(e) => { e.stopPropagation(); onSelect(decor.id); }}>
    {asset ? <Suspense fallback={null}><LoadedDecor asset={asset} /></Suspense> : decor.kind === "glass" ? <mesh position={[0, 0.06, 0]} castShadow><cylinderGeometry args={[0.035, 0.025, 0.12, 32, 1, true]} /><meshPhysicalMaterial color={palette.carcass} transmission={0.96} roughness={0.04} thickness={0.003} side={DoubleSide} /></mesh> : decor.kind === "pendant" ? <>
      <mesh position={[0, 0.15, 0]} castShadow><sphereGeometry args={[0.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={palette.handle} metalness={0.6} roughness={0.3} side={DoubleSide} /></mesh>
      <mesh position={[0, 0.02, 0]}><sphereGeometry args={[0.028, 16, 12]} /><meshStandardMaterial emissive={palette.light} emissiveIntensity={5} color={palette.light} /></mesh>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.003, 0.003, 0.7, 8]} /><meshStandardMaterial color={palette.handle} /></mesh>
      <pointLight position={[0, -0.02, 0]} intensity={3} color={palette.light} distance={4} decay={2} />
    </> : null}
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
  const angle = appearance.sunAngle * Math.PI / 180;
  const center: [number, number, number] = [(b.x + b.width / 2) / 1000, 0, (b.y + b.height / 2) / 1000];
  return <>
    <color attach="background" args={[palette.sky]} />
    <ambientLight intensity={appearance.lighting === "evening" ? 0.35 : 0.65} />
    <hemisphereLight args={[palette.sky, appearance.floorColor, 0.65]} />
    <directionalLight position={[center[0] + 5 * Math.cos(angle), 6, center[2] + 5 * Math.sin(angle)]} intensity={(appearance.lighting === "evening" ? 0.4 : 2.8) * appearance.intensity} color={palette.light} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0002} />
    <Environment resolution={128}><Lightformer intensity={3 * appearance.intensity} position={[center[0], 5, center[2]]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} /><Lightformer intensity={1.5} position={[center[0] - 5, 2, center[2]]} rotation-y={Math.PI / 2} scale={[5, 4, 1]} color={palette.sky} /></Environment>
    <mesh rotation-x={-Math.PI / 2} receiveShadow><shapeGeometry args={[shape]} /><meshStandardMaterial map={floor} roughness={appearance.floor === "wood" ? 0.5 : 0.3} /></mesh>
    <Walls room={room} scene={scene} palette={palette} />
    {scene.items.filter((i) => i.roomId === room.id).map((item) => <Cabinet key={item.id} {...props} item={item} />)}
    {scene.decor.filter((d) => d.roomId === room.id).map((decor) => <Decoration key={decor.id} decor={decor} asset={props.assets[decor.kind]} palette={palette} onSelect={props.onSelect} />)}
    {room.features.filter((f) => ["column", "obstacle"].includes(f.kind)).map((f) => <mesh key={f.id} position={[(f.x + f.width / 2) / 1000, (f.height || room.height) / 2000, (f.y + f.depth / 2) / 1000]} rotation-y={-f.rotation * Math.PI / 180} castShadow receiveShadow><boxGeometry args={[f.width / 1000, (f.height || room.height) / 1000, f.depth / 1000]} /><meshStandardMaterial color={appearance.wallColor} /></mesh>)}
  </>;
}