import { useEffect, useMemo, useState } from "react";
import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from "three";

/** Photographed surfaces (CC0 Poly Haven) hosted as project assets: colour detail, relief and gloss per set. */
type Pointer = { url: string };
const files = import.meta.glob<Pointer>("../../assets/textures/*.jpg.asset.json", { eager: true, import: "default" });
const meta = import.meta.glob<Record<string, { id: string; size: number }>>("../../assets/textures/sets.json", { eager: true, import: "default" });
const skies = import.meta.glob<Pointer>("../../assets/env/*.asset.json", { eager: true, import: "default" });
const sizes = Object.values(meta)[0] ?? {};

export type PbrKind = "floor_wood" | "floor_tile" | "floor_marble" | "floor_concrete" | "wall_plaster" | "wall_brick" | "wall_concrete" | "wood_veneer";
type PbrSet = { map: Texture; normalMap: Texture; roughnessMap: Texture; size: number };
export type PbrMaps = Omit<PbrSet, "size">;

const cache = new Map<string, Promise<PbrSet | null>>();
function load(kind: PbrKind): Promise<PbrSet | null> {
  let pending = cache.get(kind);
  if (!pending) {
    const urls = ["diff", "nor", "rough"].map((m) => files[`../../assets/textures/${kind}_${m}.jpg.asset.json`]?.url);
    const loader = new TextureLoader();
    pending = urls.every((u) => !!u)
      ? Promise.all(urls.map((u) => loader.loadAsync(u ?? ""))).then((loaded) => {
          const [map, normalMap, roughnessMap] = loaded;
          if (!map || !normalMap || !roughnessMap) return null;
          for (const t of loaded) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 16; }
          map.colorSpace = SRGBColorSpace;
          return { map, normalMap, roughnessMap, size: sizes[kind]?.size ?? 2 };
        }).catch(() => null)
      : Promise.resolve(null);
    cache.set(kind, pending);
  }
  return pending;
}

/**
 * The maps of one surface, sized for a face of `cover` metres (pass [1, 1] when the geometry's UVs are already in metres).
 * Returns null until the pictures are loaded, or when the set is not available.
 */
export function usePbr(kind: PbrKind | null, cover: [number, number], shift: [number, number] = [0, 0]): PbrMaps | null {
  const [base, setBase] = useState<PbrSet | null>(null);
  useEffect(() => {
    let off = false; setBase(null);
    if (kind) void load(kind).then((set) => { if (!off) setBase(set); });
    return () => { off = true; };
  }, [kind]);
  const maps = useMemo(() => {
    if (!base) return null;
    const make = (t: Texture) => { const c = t.clone(); c.repeat.set(cover[0] / base.size, cover[1] / base.size); c.offset.set(shift[0] / base.size, shift[1] / base.size); c.needsUpdate = true; return c; };
    return { map: make(base.map), normalMap: make(base.normalMap), roughnessMap: make(base.roughnessMap) };
  }, [base, cover[0], cover[1], shift[0], shift[1]]);
  useEffect(() => () => { maps?.map.dispose(); maps?.normalMap.dispose(); maps?.roughnessMap.dispose(); }, [maps]);
  return maps;
}

/** Outdoor surroundings per lighting mood: `hdr` lights the room, `jpg` is the sharp view through the windows. */
export function skyUrls(mood: "day" | "evening" | "studio"): { hdr: string | undefined; jpg: string | undefined } {
  return { hdr: skies[`../../assets/env/${mood}.hdr.asset.json`]?.url, jpg: skies[`../../assets/env/${mood}.jpg.asset.json`]?.url };
}
export function useImageTexture(url: string | undefined): Texture | null {
  const [texture, setTexture] = useState<Texture | null>(null);
  useEffect(() => {
    setTexture(null); if (!url) return;
    let off = false, loaded: Texture | null = null;
    new TextureLoader().load(url, (t) => { if (off) { t.dispose(); return; } t.colorSpace = SRGBColorSpace; loaded = t; setTexture(t); });
    return () => { off = true; (loaded as Texture | null)?.dispose(); };
  }, [url]);
  return texture;
}

export function viewUrl(view: string): string | undefined {
  const file = view === "garden" ? "day" : view === "sunset" ? "evening" : `view_${view}`;
  return skies[`../../assets/env/${file}.jpg.asset.json`]?.url;
}
