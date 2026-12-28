import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from "three";

export type SurfaceKind = "wood" | "oak" | "walnut" | "herringbone" | "stone" | "planks" | "tile" | "marble" | "limestone" | "terrazzo" | "concrete" | "microcement" | "paint" | "plaster" | "limewash" | "wallpaper" | "brick" | "wood_panels" | "lawn";
/** Metres covered by one repeat of each pattern. */
export const SURFACE_SIZE: Record<SurfaceKind, number> = { wood: 1, oak: 1.2, walnut: 1.2, herringbone: 1.8, stone: 1, planks: 2.4, tile: 1.2, marble: 1.2, limestone: 1.4, terrazzo: 1.4, concrete: 2, microcement: 2.2, paint: 1.5, plaster: 1.5, limewash: 1.8, wallpaper: 1.6, brick: 1.35, wood_panels: 2.2, lawn: 3 };

const cache = new Map<string, CanvasTexture>();

function draw(kind: SurfaceKind, color: string): HTMLCanvasElement {
  const S = 1024;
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

  if (kind === "wood" || kind === "oak" || kind === "walnut") {
    // Long wavy grain: many thin dark/light streaks running the full height, a few knots.
    const darkBase = kind === "walnut" ? 0.62 : kind === "oak" ? 0.82 : 0.78;
    for (let n = 0; n < 1100; n++) {
      const dark = random() < 0.62;
      ctx.strokeStyle = tone(dark ? darkBase + random() * 0.16 : 1.02 + random() * 0.14);
      ctx.globalAlpha = 0.12 + random() * 0.32; ctx.lineWidth = 0.6 + random() * 2.6;
      let x = random() * S; const drift = (random() - 0.5) * 30;
      ctx.beginPath(); ctx.moveTo(x, -10);
      for (let y = 0; y <= S; y += S / 8) { x += drift / 8 + (random() - 0.5) * 5; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let k = 0; k < (kind === "walnut" ? 8 : 5); k++) {
      const kx = random() * S, ky = random() * S;
      for (let r = 16; r > 2; r -= 3) { ctx.globalAlpha = 0.16; ctx.strokeStyle = tone(kind === "walnut" ? 0.5 : 0.62); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(kx, ky, r * 0.7, r * 1.6, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.globalAlpha = 1; speckle(5000, 0.07);
  } else if (kind === "herringbone") {
    const bw = 170, bh = 44;
    for (let y = -bh*2; y < S + bh*2; y += bh) {
      for (let x = -bw*2; x < S + bw*2; x += bw) {
        const flip = ((Math.floor(x/bw) + Math.floor(y/bh)) % 2) === 0;
        ctx.save();
        ctx.translate(x + bw/2, y + bh/2);
        ctx.rotate(flip ? Math.PI/4 : -Math.PI/4);
        ctx.fillStyle = tone(0.84 + random()*0.18);
        ctx.fillRect(-bw/2, -bh/2, bw, bh);
        ctx.strokeStyle = tone(0.55); ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
        ctx.strokeRect(-bw/2, -bh/2, bw, bh);
        ctx.globalAlpha = 0.12;
        for(let i=0;i<18;i++){ ctx.strokeStyle=tone(0.72+random()*0.35); ctx.lineWidth=0.8; ctx.beginPath(); const yy=-bh/2+random()*bh; ctx.moveTo(-bw/2,yy); ctx.lineTo(bw/2,yy+(random()-0.5)*4); ctx.stroke(); }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1; speckle(3000,0.05);
  } else if (kind === "stone" || kind === "limestone") {
    blobs(180, 130, kind==='limestone'?0.05:0.06, kind==='limestone'?0.12:0.18); speckle(kind==='limestone'?18000:26000, kind==='limestone'?0.08:0.12); speckle(3000, 0.25, 2);
    for (let v = 0; v < (kind==='limestone'?4:7); v++) {
      let x = random() * S, y = random() * S, a = random() * Math.PI * 2;
      ctx.strokeStyle = tone(0.72 + random() * 0.2); ctx.globalAlpha = 0.08 + random() * 0.14; ctx.lineWidth = 0.8 + random() * 1.6;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 40; s++) { a += (random() - 0.5) * 0.6; x += Math.cos(a) * 16; y += Math.sin(a) * 16; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (kind === "planks") {
    const rows = 12, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const start = random() * S, joints = [start, start + S * (0.42 + random() * 0.16)];
      joints.forEach((x0, k) => {
        const x1 = k === 0 ? joints[1] ?? x0 : start + S;
        ctx.fillStyle = tone(0.84 + random() * 0.3); rect(x0, r * rh, x1 - x0, rh);
        for (let n = 0; n < 70; n++) { ctx.globalAlpha = 0.1 + random() * 0.2; ctx.fillStyle = tone(0.7 + random() * 0.5); rect(x0 + random() * (x1 - x0), r * rh + random() * rh, 30 + random() * 220, 0.6 + random() * 1.4); }
        ctx.globalAlpha = 1;
        for (let n = 0; n < 26; n++) { ctx.globalAlpha = 0.08 + random() * 0.16; ctx.fillStyle = tone(random() < 0.5 ? 0.68 : 1.12); rect(x0 + random() * (x1 - x0), r * rh + random() * rh, 60 + random() * 260, 0.7); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = tone(0.42); rect(x0 - 1.5, r * rh, 3, rh);
        ctx.fillStyle = tone(1.18); rect(x0 + 1.5, r * rh, 1.2, rh);
      });
      ctx.fillStyle = tone(0.42); rect(0, r * rh - 1.5, S, 3);
      ctx.fillStyle = tone(1.16); rect(0, r * rh + 1.5, S, 1.2);
    }
  } else if (kind === "tile") {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = tone(0.94 + random() * 0.12); ctx.fillRect(i * S / 2, j * S / 2, S / 2, S / 2); }
    blobs(80, 90, 0.05, 0.2); speckle(12000, 0.08);
    ctx.fillStyle = tone(0.55);
    for (const p of [0, S / 2]) { rect(p - 4, 0, 8, S); rect(0, p - 4, S, 8); }
    // Bevel: light edge inside the grout, dark shade on the tile side.
    ctx.globalAlpha = 0.5; ctx.fillStyle = tone(1.22);
    for (const p of [0, S / 2]) { rect(p + 4, 0, 2, S); rect(0, p + 4, S, 2); }
    ctx.fillStyle = tone(0.8);
    for (const p of [0, S / 2]) { rect(p - 7, 0, 3, S); rect(0, p - 7, S, 3); }
    ctx.globalAlpha = 1;
  } else if (kind === "marble") {
    blobs(160, 150, 0.07, 0.18); speckle(9000, 0.07);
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
  } else if (kind === "terrazzo") {
    blobs(60, 180, 0.04, 0.12); speckle(10000,0.06);
    const chips = ["#d8d1c8","#b8b0a6","#8f8a84","#e6ddd0","#c9b7a1","#7f8b8d"];
    for(let i=0;i<900;i++){ const x=random()*S,y=random()*S,w=8+random()*26,h=6+random()*18; ctx.save(); ctx.translate(x,y); ctx.rotate(random()*Math.PI); ctx.globalAlpha=0.75; ctx.fillStyle=chips[Math.floor(random()*chips.length)] ?? '#ccc'; ctx.beginPath(); ctx.moveTo(-w/2,-h/3); ctx.lineTo(w/2,-h/2); ctx.lineTo(w*0.35,h/2); ctx.lineTo(-w/2,h*0.35); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.globalAlpha=1;
  } else if (kind === "concrete" || kind === "microcement") {
    blobs(kind==='microcement'?220:140, 130, kind==='microcement'?0.06:0.08, kind==='microcement'?0.18:0.26); speckle(kind==='microcement'?18000:24000, kind==='microcement'?0.1:0.16); speckle(900, 0.35, 2);
    if(kind==='microcement'){ ctx.globalAlpha=0.06; for(let i=0;i<18;i++){ ctx.fillStyle=tone(0.85+random()*0.2); rect(random()*S, random()*S, 180+random()*260, 60+random()*140);} ctx.globalAlpha=1; }
  } else if (kind === "paint") {
    speckle(9000, 0.025);
  } else if (kind === "plaster" || kind === "limewash") {
    blobs(kind==='limewash'?900:560, kind==='limewash'?90:44, kind==='limewash'?0.1:0.07, kind==='limewash'?0.22:0.16); speckle(18000, kind==='limewash'?0.09:0.07);
    if(kind==='limewash'){ ctx.globalAlpha=0.08; for(let i=0;i<40;i++){ ctx.fillStyle=tone(0.9+random()*0.18); blobs(1,260,0.06,0.12);} ctx.globalAlpha=1; }
  } else if (kind === "wallpaper") {
    speckle(6000,0.03);
    ctx.globalAlpha=0.08; ctx.strokeStyle=tone(0.75);
    for(let y=0;y<S;y+=64){ for(let x=0;x<S;x+=64){ ctx.beginPath(); ctx.arc(x+32,y+32,14,0,Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.arc(x+32,y+32,3,0,Math.PI*2); ctx.stroke(); } }
    ctx.globalAlpha=1;
  } else if (kind === "brick") {
    const cols = 6, courses = 18, bw = S / cols, bh = S / courses;
    ctx.fillStyle = tone(0.68); ctx.fillRect(0, 0, S, S);
    for (let r = 0; r < courses; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = tone(0.86 + random() * 0.22);
      rect(c * bw + (r % 2 ? bw / 2 : 0) + 3, r * bh + 3, bw - 6, bh - 6);
      ctx.globalAlpha = 0.35; ctx.fillStyle = tone(1.2); rect(c * bw + (r % 2 ? bw / 2 : 0) + 3, r * bh + 3, bw - 6, 2);
      ctx.globalAlpha = 1;
    }
    speckle(14000, 0.1);
  } else if (kind === "wood_panels") {
    const panels = 6, pw = S/panels;
    for(let i=0;i<panels;i++){ ctx.fillStyle=tone(0.92+random()*0.1); rect(i*pw,0,pw,S); ctx.fillStyle=tone(0.55); rect(i*pw-2,0,4,S); ctx.fillStyle=tone(1.15); rect(i*pw+2,0,2,S); for(let n=0;n<80;n++){ ctx.globalAlpha=0.08; ctx.fillStyle=tone(0.75+random()*0.25); rect(i*pw+10+random()*(pw-20), random()*S, 2, 20+random()*120); } ctx.globalAlpha=1; }
  } else {
    for (let n = 0; n < 16000; n++) {
      ctx.strokeStyle = tone(0.7 + random() * 0.6); ctx.lineWidth = 1;
      const x = random() * S, y = random() * S;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (random() - 0.5) * 5, y - 3 - random() * 7); ctx.stroke();
    }
  }
  return canvas;
}

export function surfaceTexture(kind: SurfaceKind, color: string): CanvasTexture {
  const key = `${kind}:${color}`;
  let texture = cache.get(key);
  if (texture) return texture;
  texture = new CanvasTexture(draw(kind, color));
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}
