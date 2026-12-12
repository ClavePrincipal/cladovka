import { css, hash2, mix, type RGB } from '../core/math';
import type { Camera } from '../game/camera';
import type { Palette } from './palette';

interface Layer {
  f: number; // parallax factor
  slot: number; // building slot width, fraction of screen height
  base: number; // base line, fraction of screen height
  top0: number; // highest roof line (fraction of screen height from the top)
  top1: number; // lowest roof line
  depth: number; // 0 = sky colour, 1 = foreground colour
  windows: boolean;
}

const LAYERS: Layer[] = [
  { f: 0.05, slot: 0.17, base: 0.8, top0: 0.3, top1: 0.62, depth: 0.12, windows: false },
  { f: 0.12, slot: 0.21, base: 0.88, top0: 0.38, top1: 0.66, depth: 0.24, windows: false },
  { f: 0.24, slot: 0.26, base: 0.96, top0: 0.46, top1: 0.72, depth: 0.38, windows: true },
  { f: 0.42, slot: 0.32, base: 1.05, top0: 0.53, top1: 0.8, depth: 0.53, windows: true },
];

interface Star {
  x: number;
  y: number;
  s: number;
  p: number;
}

export class Background {
  private stars: Star[] = [];

  constructor() {
    for (let i = 0; i < 140; i++) {
      this.stars.push({ x: hash2(i, 1), y: Math.pow(hash2(i, 2), 1.6) * 0.62, s: 0.6 + hash2(i, 3) * 1.4, p: hash2(i, 4) * 6.28 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, pal: Palette, time: number, high: boolean): void {
    const ppm = h / cam.viewH;

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, css(pal.skyTop));
    sky.addColorStop(0.52, css(pal.skyMid));
    sky.addColorStop(0.82, css(pal.skyBot));
    sky.addColorStop(1, css(pal.haze));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // stars
    if (pal.stars > 0.02) {
      const off = (cam.x * 0.4) % w;
      ctx.fillStyle = css([255, 255, 255]);
      for (const s of this.stars) {
        const a = pal.stars * (0.45 + 0.55 * Math.sin(time * (0.8 + s.s) + s.p) ** 2);
        ctx.globalAlpha = a * 0.85;
        let x = s.x * w - off;
        if (x < 0) x += w;
        const size = s.s * (h / 800);
        ctx.fillRect(x, s.y * h, size, size);
      }
      ctx.globalAlpha = 1;
    }

    // sun / moon
    const sx = w * 0.73;
    const sy = h * pal.sunY;
    const r = h * 0.05 * pal.sunSize;
    const glow = ctx.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 8);
    glow.addColorStop(0, css(pal.sunGlow, 0.55));
    glow.addColorStop(0.35, css(pal.sunGlow, 0.18));
    glow.addColorStop(1, css(pal.sunGlow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sx - r * 8, sy - r * 8, r * 16, r * 16);
    ctx.fillStyle = css(pal.sun);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    if (pal.moon > 0.05) {
      ctx.fillStyle = css(pal.skyMid, 0.12 * pal.moon);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(sx + (hash2(i, 9) - 0.5) * r, sy + (hash2(i, 10) - 0.5) * r, r * (0.12 + hash2(i, 11) * 0.18), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // clouds
    this.clouds(ctx, w, h, cam, pal, time);

    // city layers, far to near, with haze between them
    for (let i = 0; i < LAYERS.length; i++) {
      this.layer(ctx, w, h, ppm, cam, pal, LAYERS[i], i, high);
      if (i === 1 || i === 3) {
        const top = h * (i === 1 ? 0.55 : 0.7);
        const g = ctx.createLinearGradient(0, top, 0, h);
        g.addColorStop(0, css(pal.haze, 0));
        g.addColorStop(1, css(pal.haze, i === 1 ? 0.55 : 0.4));
        ctx.fillStyle = g;
        ctx.fillRect(0, top, w, h - top);
      }
    }
  }

  private clouds(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, pal: Palette, time: number): void {
    const spacing = w * 0.55;
    const off = cam.x * 0.03 * (h / cam.viewH) + time * 4;
    const first = Math.floor(off / spacing) - 1;
    const col: RGB = mix(pal.skyBot, [255, 255, 255], 0.35 * (1 - pal.stars));
    for (let k = first; k < first + Math.ceil(w / spacing) + 3; k++) {
      if (hash2(k, 21) < 0.35) continue;
      const cx = k * spacing - off + hash2(k, 22) * spacing * 0.5;
      const cy = h * (0.1 + hash2(k, 23) * 0.32);
      const s = h * (0.05 + hash2(k, 24) * 0.05);
      const a = (0.16 + hash2(k, 25) * 0.16) * (1 - pal.stars * 0.6);
      ctx.fillStyle = css(col, a);
      ctx.beginPath();
      const n = 4 + Math.floor(hash2(k, 26) * 3);
      for (let i = 0; i < n; i++) {
        const ex = cx + (i - n / 2) * s * 0.9;
        const ey = cy - Math.sin((i / (n - 1)) * Math.PI) * s * 0.35;
        ctx.moveTo(ex + s, ey);
        ctx.ellipse(ex, ey, s, s * 0.42, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private layer(ctx: CanvasRenderingContext2D, w: number, h: number, ppm: number, cam: Camera, pal: Palette, L: Layer, li: number, high: boolean): void {
    const slot = L.slot * h;
    const off = cam.x * L.f * ppm;
    const shiftY = (cam.y - 8) * ppm * L.f * 0.6;
    const base = h * L.base + shiftY;
    const col = mix(pal.haze, pal.fg, L.depth);
    const first = Math.floor((off - w / 2) / slot) - 1;
    const last = Math.ceil((off + w / 2) / slot) + 1;
    const toX = (u: number): number => u - off + w / 2;
    const pl = h * 0.012 * (1 + li * 0.35); // detail unit

    ctx.fillStyle = css(col);
    ctx.beginPath();
    const lit: Array<[number, number, number, number]> = [];
    for (let k = first; k <= last; k++) {
      const hA = hash2(k, li * 31 + 1);
      const hB = hash2(k, li * 31 + 2);
      const hC = hash2(k, li * 31 + 3);
      const bw = slot * (0.5 + hB * 0.5);
      const bx = k * slot + (slot - bw) * hC;
      const x0 = toX(bx);
      const x1 = toX(bx + bw);
      // mostly mid-rise, the odd tower
      const tall = hash2(k, li * 31 + 5) < 0.12 ? 0.6 : 1;
      const top = h * (L.top1 - (L.top1 - L.top0) * hA * hA) * tall + shiftY * (tall < 1 ? 1 : 1) - (tall < 1 ? h * 0.02 : 0);
      ctx.rect(x0, top, x1 - x0, Math.max(0, base - top) + h);
      const crown = Math.floor(hash2(k, li * 31 + 4) * 7);
      const cw = x1 - x0;
      switch (crown) {
        case 0: // stepped top
          ctx.rect(x0 + cw * 0.18, top - cw * 0.16, cw * 0.64, cw * 0.16 + 1);
          ctx.rect(x0 + cw * 0.36, top - cw * 0.28, cw * 0.28, cw * 0.12 + 1);
          break;
        case 1: // antenna
          ctx.rect(x0 + cw * 0.5 - 0.6, top - cw * 0.6, 1.2, cw * 0.6);
          break;
        case 2: // spire
          ctx.moveTo(x0 + cw * 0.3, top);
          ctx.lineTo(x0 + cw * 0.5, top - cw * 0.55);
          ctx.lineTo(x0 + cw * 0.7, top);
          ctx.closePath();
          break;
        case 3: // slanted
          ctx.moveTo(x0, top);
          ctx.lineTo(x1, top - cw * 0.22);
          ctx.lineTo(x1, top);
          ctx.closePath();
          break;
        case 4: // water tower
          ctx.rect(x0 + cw * 0.15, top - cw * 0.24, cw * 0.18, cw * 0.15);
          ctx.rect(x0 + cw * 0.17, top - cw * 0.1, 1, cw * 0.1);
          ctx.rect(x0 + cw * 0.3, top - cw * 0.1, 1, cw * 0.1);
          break;
        default:
          break;
      }
      if (L.windows && pal.windowOn > 0.02 && high) lit.push([x0, x1, top, k]);
    }
    ctx.fill();

    // a crane every so often on the farther layers
    if (li === 1 || li === 2) {
      const craneSlot = 9;
      const firstC = Math.floor((off - w / 2) / (slot * craneSlot)) - 1;
      ctx.strokeStyle = css(col);
      ctx.lineWidth = Math.max(1, pl * 0.12);
      for (let c = firstC; c <= firstC + 3; c++) {
        if (hash2(c, li * 7 + 50) < 0.5) continue;
        const cu = c * slot * craneSlot + hash2(c, li * 7 + 51) * slot * 4;
        const cx = toX(cu);
        const ch = base - h * L.top0 * 0.85;
        const jib = ch * 0.75;
        ctx.beginPath();
        ctx.moveTo(cx, base + 2);
        ctx.lineTo(cx, base - ch);
        ctx.moveTo(cx - jib * 0.25, base - ch + pl * 0.8);
        ctx.lineTo(cx + jib, base - ch + pl * 0.8);
        ctx.moveTo(cx, base - ch - pl * 2);
        ctx.lineTo(cx + jib * 0.6, base - ch + pl * 0.8);
        ctx.moveTo(cx, base - ch - pl * 2);
        ctx.lineTo(cx - jib * 0.25, base - ch + pl * 0.8);
        ctx.moveTo(cx + jib * 0.7, base - ch + pl * 0.8);
        ctx.lineTo(cx + jib * 0.7, base - ch * 0.55);
        ctx.stroke();
      }
    }

    // lit windows at dusk / night
    if (lit.length) {
      const ws = Math.max(1.2, pl * 0.45);
      const gapX = pl * 1.4;
      const gapY = pl * 1.9;
      ctx.fillStyle = css(pal.window, 0.55 + 0.35 * pal.windowOn);
      ctx.beginPath();
      for (const [x0, x1, top, k] of lit) {
        let row = 0;
        for (let y = top + gapY; y < h; y += gapY, row++) {
          let col2 = 0;
          for (let x = x0 + gapX * 0.6; x < x1 - ws; x += gapX, col2++) {
            if (hash2(k * 977 + row, col2 + li * 13) < pal.windowOn * 0.45) ctx.rect(x, y, ws, ws * 1.3);
          }
        }
      }
      ctx.fill();
    }
  }
}
