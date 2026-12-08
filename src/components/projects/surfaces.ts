import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from "three";

export type SurfaceKind = "wood" | "stone" | "planks" | "tile" | "marble" | "concrete" | "paint" | "plaster" | "brick" | "lawn";
/** Metres covered by one repeat of each pattern. */
export const SURFACE_SIZE: Record<SurfaceKind, number> = { wood: 1, stone: 1, planks: 2.4, tile: 1.2, marble: 1.2, concrete: 2, paint: 1.5, plaster: 1.5, brick: 1.35, lawn: 3 };

const cache = new Map<string, CanvasTexture>();

function draw(kind: SurfaceKind, color: string): HTMLCanvasElement {
  const S = kind === "wood" || kind === "stone" ? 512 : 1024;
  const canvas = document.createElement("canvas"); canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext("2d"); if (!ctx) return canvas;
  let seed = 21;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tone = (k: number) => new Color(color).multiplyScalar(k).getStyle();
  /** Rectangle that wraps around the left/right and top/bottom edges so the pattern tiles. */
  const rect = (x: number, y: number, w: number, h: number) => { for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) ctx.fillRect(x + ox, y + oy, w, h); };
  const speckle = (count: number, spread: number, size = 1) => { for (let n = 0; n < count; n++) { ctx.fillStyle = tone(1 - spread / 2 + random() * spread); ctx.fillRect(random() * S, random() * S, size, size); } };
  const blobs = (count: number, radius: number, alpha: number, spread: number) => {
    for (let n = 0; n < count; n++) {
      const x = random() * S, y = random() * S, r = radius * (0.4 + random());
      ctx.globalAlpha = alpha; ctx.fillStyle = tone(1 - spread / 2 + random() * spread);
      for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) { ctx.beginPath(); ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  };
  ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);

  if (kind === "wood" || kind === "stone") {
    for (let n = 0; n < (kind === "stone" ? 6000 : 1600); n++) {
      ctx.strokeStyle = tone(0.88 + random() * 0.24); ctx.lineWidth = kind === "wood" ? random() * 1.6 : 1;
      const x = random() * S, y = random() * S;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kind === "wood" ? x + random() * 5 : x + 1, kind === "wood" ? y + 40 + random() * 200 : y + 1); ctx.stroke();
    }
  } else if (kind === "planks") {
    const rows = 12, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const start = random() * S, joints = [start, start + S * (0.42 + random() * 0.16)];
      joints.forEach((x0, k) => {
        const x1 = k === 0 ? joints[1] ?? x0 : start + S;
        ctx.fillStyle = tone(0.84 + random() * 0.3); rect(x0, r * rh, x1 - x0, rh);
        for (let n = 0; n < 70; n++) { ctx.globalAlpha = 0.1 + random() * 0.2; ctx.fillStyle = tone(0.7 + random() * 0.5); rect(x0 + random() * (x1 - x0), r * rh + random() * rh, 30 + random() * 220, 0.6 + random() * 1.4); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = tone(0.5); rect(x0 - 1, r * rh, 2, rh);
      });
      ctx.fillStyle = tone(0.5); rect(0, r * rh - 1, S, 2);
    }
  } else if (kind === "tile") {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = tone(0.96 + random() * 0.08); ctx.fillRect(i * S / 2, j * S / 2, S / 2, S / 2); }
    blobs(60, 90, 0.05, 0.2); speckle(9000, 0.1);
    ctx.fillStyle = tone(0.62);
    for (const p of [0, S / 2]) { rect(p - 3, 0, 6, S); rect(0, p - 3, S, 6); }
  } else if (kind === "marble") {
    blobs(120, 130, 0.06, 0.16);
    for (let v = 0; v < 16; v++) {
      let x = random() * S, y = random() * S, a = random() * Math.PI * 2;
      ctx.strokeStyle = tone(0.55 + random() * 0.2); ctx.globalAlpha = 0.12 + random() * 0.3; ctx.lineWidth = 0.6 + random() * 2.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 60; s++) { a += (random() - 0.5) * 0.7; x += Math.cos(a) * 18; y += Math.sin(a) * 18; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35; ctx.fillStyle = tone(0.6);
    for (const p of [0, S / 2]) { rect(p - 1, 0, 2, S); rect(0, p - 1, S, 2); }
    ctx.globalAlpha = 1;
  } else if (kind === "concrete") {
    blobs(90, 110, 0.07, 0.24); speckle(16000, 0.16); speckle(500, 0.4, 2);
  } else if (kind === "paint") {
    speckle(7000, 0.03);
  } else if (kind === "plaster") {
    blobs(420, 34, 0.06, 0.14); speckle(12000, 0.07);
  } else if (kind === "brick") {
    const cols = 6, courses = 18, bw = S / cols, bh = S / courses;
    ctx.fillStyle = tone(0.74); ctx.fillRect(0, 0, S, S);
    for (let r = 0; r < courses; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = tone(0.9 + random() * 0.14);
      rect(c * bw + (r % 2 ? bw / 2 : 0) + 3, r * bh + 3, bw - 6, bh - 6);
    }
    speckle(9000, 0.08);
  } else {
    for (let n = 0; n < 16000; n++) {
      ctx.strokeStyle = tone(0.7 + random() * 0.6); ctx.lineWidth = 1;
      const x = random() * S, y = random() * S;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (random() - 0.5) * 5, y - 3 - random() * 7); ctx.stroke();
    }
  }
  return canvas;
}

/** A repeatable drawn surface. Each caller gets its own repeat/offset; the picture itself is shared. */
export function surfaceTexture(kind: SurfaceKind, color: string): CanvasTexture {
  const key = `${kind}:${color}`;
  let base = cache.get(key);
  if (!base) {
    if (cache.size > 60) { const first = cache.keys().next().value; if (first) cache.delete(first); }
    base = new CanvasTexture(draw(kind, color)); base.colorSpace = SRGBColorSpace; base.wrapS = base.wrapT = RepeatWrapping; base.anisotropy = 16;
    cache.set(key, base);
  }
  const texture = base.clone(); texture.needsUpdate = true;
  return texture;
}
