import { clamp, css, hash2, mix, type RGB } from '../core/math';
import type { Camera } from '../game/camera';
import type { Palette } from './palette';

/**
 * The city behind the rooftops: a painted sky, a low sun with bloom and god rays, wispy clouds, flocks of
 * birds and six parallax skyline layers fading into haze (aerial perspective) — megatowers with logos,
 * glass towers, tower cranes, an elevated highway, aviation lights.
 *
 * Skyline layers are procedural but expensive to draw, so each one is rendered into horizontally tiling
 * canvases (lazily, per tile) and re-rendered only when the palette has drifted noticeably — at most one
 * layer per frame, so a day/night transition never spikes.
 */

interface LayerDef {
  /** parallax factor (share of the camera's motion) */
  f: number;
  /** building slot width, fraction of screen height */
  slot: number;
  /** fog line: buildings dissolve into haze toward it (fraction of h) */
  base: number;
  /** highest / lowest ordinary roof line (fraction of h from the top) */
  top0: number;
  top1: number;
  /** aerial perspective: 0 = sky, 1 = foreground silhouette */
  depth: number;
  /** 0 = flat, 1 = floor lines + lit windows, 2 = window grid, LED strips, edge light */
  detail: number;
  towers: number;
  mega: boolean;
  cranes: boolean;
  bridge: boolean;
  /** tile resolution relative to the device pixel ratio (far layers are soft anyway) */
  res: number;
}

const LAYERS: LayerDef[] = [
  { f: 0.018, slot: 0.085, base: 0.74, top0: 0.36, top1: 0.62, depth: 0.1, detail: 0, towers: 0.3, mega: false, cranes: false, bridge: false, res: 0.5 },
  { f: 0.045, slot: 0.12, base: 0.8, top0: 0.3, top1: 0.64, depth: 0.2, detail: 0, towers: 0.22, mega: true, cranes: false, bridge: false, res: 0.6 },
  { f: 0.085, slot: 0.15, base: 0.88, top0: 0.4, top1: 0.68, depth: 0.32, detail: 1, towers: 0.16, mega: false, cranes: true, bridge: false, res: 0.7 },
  { f: 0.14, slot: 0.19, base: 0.95, top0: 0.46, top1: 0.72, depth: 0.45, detail: 1, towers: 0.12, mega: false, cranes: false, bridge: true, res: 0.8 },
  { f: 0.22, slot: 0.24, base: 1.04, top0: 0.5, top1: 0.78, depth: 0.58, detail: 2, towers: 0.1, mega: false, cranes: true, bridge: false, res: 0.9 },
  { f: 0.34, slot: 0.3, base: 1.12, top0: 0.56, top1: 0.84, depth: 0.71, detail: 2, towers: 0.08, mega: false, cranes: false, bridge: false, res: 1 },
];

const TILE = 1.1; // tile width in screen heights
const RED: RGB = [255, 64, 52];
const WHITE: RGB = [255, 255, 255];

interface Bld {
  x: number;
  w: number;
  top: number;
  /** 0 block, 1 tower, 2 glass, 3 megatower */
  type: number;
  crown: number;
  seed: number;
}

/** A light baked into a tile's coordinates: x, y (css px), kind (0 red aviation, 1 white), phase. */
type TileLight = [number, number, number, number];

interface Tile {
  canvas: HTMLCanvasElement;
  lights: TileLight[];
}

interface Star {
  x: number;
  y: number;
  s: number;
  p: number;
}

class Layer {
  tiles = new Map<number, Tile>();
  snap: Palette | null = null;
  constructor(
    readonly d: LayerDef,
    readonly i: number,
  ) {}
  clear(): void {
    this.tiles.clear();
  }
}

function palDiff(a: Palette, b: Palette): number {
  let m = Math.abs(a.windowOn - b.windowOn) * 255;
  for (const k of ['haze', 'fg', 'skyBot', 'skyMid', 'skyTop', 'sunGlow', 'window'] as const) {
    const x = a[k];
    const y = b[k];
    m = Math.max(m, Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]), Math.abs(x[2] - y[2]));
  }
  return m;
}

export class Background {
  private stars: Star[] = [];
  private layers = LAYERS.map((d, i) => new Layer(d, i));
  private key = '';
  /** sun position on screen (css px), for the renderer's light */
  sunX = 0;
  sunY = 0;

  constructor() {
    for (let i = 0; i < 160; i++) {
      this.stars.push({ x: hash2(i, 1), y: Math.pow(hash2(i, 2), 1.5) * 0.6, s: 0.5 + hash2(i, 3) * 1.5, p: hash2(i, 4) * 6.28 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, pal: Palette, time: number, high: boolean, dpr = 1): void {
    const ppm = h / cam.viewH;
    const key = `${Math.round(h)}|${dpr}|${high}`;
    if (key !== this.key) {
      this.key = key;
      for (const L of this.layers) {
        L.clear();
        L.snap = null;
      }
    }

    this.sky(ctx, w, h, pal, time, cam, high);

    let refreshed = false;
    for (const L of this.layers) {
      // re-render a layer whose palette drifted; one per frame
      if (!L.snap) L.snap = pal;
      else if (!refreshed && palDiff(L.snap, pal) > 5) {
        L.snap = pal;
        L.clear();
        refreshed = true;
      }
      this.drawLayer(ctx, w, h, ppm, cam, L, time, Math.min(2, dpr), high);
      if (L.i === 1 || L.i === 3) this.hazeBand(ctx, w, h, pal, L.i === 1 ? 0.5 : 0.62, L.i === 1 ? 0.55 : 0.45);
      if (high && (L.i === 2 || L.i === 4)) this.bloom(ctx, w, h, pal, L.i === 2 ? 0.34 : 0.16);
    }
    this.hazeBand(ctx, w, h, pal, 0.8, 0.28);
  }

  // ───────────────────────────── sky ─────────────────────────────

  private sky(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, time: number, cam: Camera, high: boolean): void {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(pal.skyTop));
    g.addColorStop(0.45, css(pal.skyMid));
    g.addColorStop(0.75, css(pal.skyBot));
    g.addColorStop(1, css(pal.haze));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const sx = (this.sunX = w * 0.68);
    const sy = (this.sunY = h * pal.sunY);
    const r = h * 0.075 * pal.sunSize;
    const day = 1 - pal.stars;

    // a warm wash across the whole sky toward the sun
    const wash = ctx.createRadialGradient(sx, sy, r, sx, sy, Math.max(w, h) * 0.95);
    wash.addColorStop(0, css(pal.sunGlow, 0.45 * day + 0.1));
    wash.addColorStop(0.45, css(pal.sunGlow, 0.12 * day + 0.03));
    wash.addColorStop(1, css(pal.sunGlow, 0));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // stars
    if (pal.stars > 0.02) {
      const off = (cam.x * 0.3) % w;
      ctx.fillStyle = css(WHITE);
      for (const s of this.stars) {
        const a = pal.stars * (0.4 + 0.6 * Math.sin(time * (0.7 + s.s) + s.p) ** 2);
        ctx.globalAlpha = a * 0.85;
        let x = s.x * w - off;
        if (x < 0) x += w;
        const size = s.s * (h / 820);
        ctx.fillRect(x, s.y * h, size, size);
      }
      ctx.globalAlpha = 1;
    }

    this.clouds(ctx, w, h, cam, pal, time, sx, sy, high);

    // sun / moon: hot core, soft limb, halo
    const halo = ctx.createRadialGradient(sx, sy, r * 0.8, sx, sy, r * 5);
    halo.addColorStop(0, css(mix(pal.sunGlow, WHITE, 0.4), 0.7));
    halo.addColorStop(0.25, css(pal.sunGlow, 0.32));
    halo.addColorStop(1, css(pal.sunGlow, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(sx - r * 5, sy - r * 5, r * 10, r * 10);
    const disc = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 1.05);
    disc.addColorStop(0, css(pal.sun));
    disc.addColorStop(0.85, css(pal.sun, 0.96));
    disc.addColorStop(1, css(pal.sun, 0));
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    if (pal.moon > 0.05) {
      ctx.fillStyle = css(pal.skyMid, 0.14 * pal.moon);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(sx + (hash2(i, 9) - 0.5) * r * 0.9, sy + (hash2(i, 10) - 0.5) * r * 0.9, r * (0.1 + hash2(i, 11) * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (high && day > 0.2) this.rays(ctx, w, h, pal, sx, sy, time, day);
    this.flocks(ctx, w, h, pal, time);
  }

  /** Long thin streaks lit from the sun side; a slow drift plus a touch of parallax. */
  private clouds(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, pal: Palette, time: number, sx: number, sy: number, high: boolean): void {
    const spacing = w * 0.3;
    const off = cam.x * 0.012 * (h / cam.viewH) + time * 3;
    const first = Math.floor(off / spacing) - 3;
    const cool = mix(pal.skyMid, WHITE, 0.25 * (1 - pal.stars));
    const night = pal.stars;
    for (let k = first; k < first + Math.ceil(w / spacing) + 6; k++) {
      if (hash2(k, 21) < 0.3) continue;
      const len = w * (0.18 + hash2(k, 24) * 0.32);
      const cx = k * spacing - off + hash2(k, 22) * spacing;
      const cy = h * (0.12 + hash2(k, 23) * 0.38);
      if (cx + len < 0 || cx - len > w) continue;
      const near = clamp(1 - Math.hypot((cx - sx) / w, (cy - sy) / h) * 1.6, 0, 1);
      const col = mix(cool, mix(pal.sunGlow, WHITE, 0.35), near * (1 - night * 0.7));
      const a = (0.2 + hash2(k, 25) * 0.25) * (1 - night * 0.55);
      const strands = high ? 3 : 1;
      for (let s = 0; s < strands; s++) {
        const th = h * (0.006 + hash2(k * 7 + s, 26) * 0.014);
        const dx = (hash2(k * 7 + s, 27) - 0.5) * len * 0.5;
        const dy = (s - 1) * th * 1.6;
        const sl = len * (0.5 + hash2(k * 7 + s, 28) * 0.5);
        ctx.save();
        ctx.translate(cx + dx, cy + dy);
        ctx.scale(sl, th);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, css(col, a));
        g.addColorStop(0.6, css(col, a * 0.45));
        g.addColorStop(1, css(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private rays(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, sx: number, sy: number, time: number, day: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const len = Math.hypot(w, h);
    for (let i = 0; i < 6; i++) {
      // fan downward, away from the open sky
      const a0 = Math.PI * (0.6 + i * 0.07) + Math.sin(time * 0.05 + i) * 0.015;
      const spread = 0.012 + hash2(i, 31) * 0.022;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, len * 0.7);
      g.addColorStop(0, css(pal.sunGlow, 0.05 * day));
      g.addColorStop(1, css(pal.sunGlow, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a0 - spread) * len, sy + Math.sin(a0 - spread) * len);
      ctx.lineTo(sx + Math.cos(a0 + spread) * len, sy + Math.sin(a0 + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Distant flocks crossing the sky. */
  private flocks(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, time: number): void {
    const col = mix(pal.fg, pal.skyMid, 0.35);
    ctx.strokeStyle = css(col, 0.8);
    ctx.lineWidth = Math.max(1, h * 0.0022);
    ctx.lineCap = 'round';
    for (let f = 0; f < 2; f++) {
      const period = 70 + f * 25;
      const u = ((time + f * 41) % period) / period;
      const fx = -0.15 * w + u * w * 1.3;
      const fy = h * (0.2 + f * 0.1) + Math.sin(time * 0.3 + f) * h * 0.015;
      const n = 5 + f * 2;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const bx = fx - (i % 2 ? 1 : -0.4) * i * h * 0.014 - i * h * 0.006;
        const by = fy + i * h * 0.008 * (i % 2 ? 1 : -0.6);
        const s = h * (0.007 + hash2(i, f + 5) * 0.004);
        const flap = Math.sin(time * 9 + i * 1.7) * s * 0.7;
        ctx.moveTo(bx - s, by - flap);
        ctx.quadraticCurveTo(bx - s * 0.4, by - s * 0.2, bx, by);
        ctx.quadraticCurveTo(bx + s * 0.4, by - s * 0.2, bx + s, by - flap);
      }
      ctx.stroke();
    }
  }

  private hazeBand(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, from: number, a: number): void {
    const top = h * from;
    const g = ctx.createLinearGradient(0, top, 0, h);
    g.addColorStop(0, css(pal.haze, 0));
    g.addColorStop(1, css(pal.haze, a));
    ctx.fillStyle = g;
    ctx.fillRect(0, top, w, h - top);
  }

  /** Light wrapping over the skyline near the sun: the backlit, slightly over-exposed look. */
  private bloom(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, a: number): void {
    const day = 1 - pal.stars * 0.8;
    const r = h * 0.075 * pal.sunSize;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(this.sunX, this.sunY, r * 0.5, this.sunX, this.sunY, h * 0.75);
    g.addColorStop(0, css(pal.sunGlow, a * day));
    g.addColorStop(0.3, css(pal.sunGlow, a * 0.35 * day));
    g.addColorStop(1, css(pal.sunGlow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // ───────────────────────────── skyline layers ─────────────────────────────

  private layerColor(L: Layer): RGB {
    const p = L.snap!;
    const horizon = mix(mix(p.haze, p.skyMid, 0.55), p.skyBot, 0.12);
    const deep = mix(p.fg, p.skyTop, 0.42);
    return mix(horizon, deep, Math.pow(L.d.depth, 0.7));
  }

  private drawLayer(ctx: CanvasRenderingContext2D, w: number, h: number, ppm: number, cam: Camera, L: Layer, time: number, dpr: number, high: boolean): void {
    const d = L.d;
    const TW = Math.ceil(h * TILE);
    const off = cam.x * d.f * ppm;
    const shiftY = clamp((cam.y - 8) * ppm * d.f * 0.55, -h * 0.12, h * 0.12);
    const yTop = this.tileTop(d, h);
    const yBot = Math.ceil(h * 1.2);
    const first = Math.floor((off - w / 2) / TW);
    const last = Math.floor((off + w / 2) / TW);
    const night = L.snap!.windowOn;
    for (let t = first; t <= last; t++) {
      let tile = L.tiles.get(t);
      if (!tile) {
        tile = this.renderTile(L, t, TW, h, yTop, yBot, dpr, high);
        L.tiles.set(t, tile);
      }
      const x = t * TW - off + w / 2;
      ctx.drawImage(tile.canvas, x, yTop + shiftY, TW, yBot - yTop);
      // aviation lights blink in their own rhythm
      for (const [lx, ly, kind, ph] of tile.lights) {
        const X = x + lx;
        const Y = ly + shiftY;
        if (X < -20 || X > w + 20) continue;
        const on = kind === 1 ? 1 : Math.max(0, Math.sin(time * 2.4 + ph * 6.28)) ** 3;
        if (on < 0.05) continue;
        const col = kind === 1 ? mix(WHITE, L.snap!.window, 0.4) : RED;
        const rr = h * (0.0035 + 0.003 * d.depth);
        const glow = rr * (4 + 4 * night);
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, glow);
        g.addColorStop(0, css(col, 0.55 * on));
        g.addColorStop(1, css(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(X - glow, Y - glow, glow * 2, glow * 2);
        ctx.fillStyle = css(mix(col, WHITE, 0.3), on);
        ctx.fillRect(X - rr * 0.5, Y - rr * 0.5, rr, rr);
      }
    }
    // evict tiles that scrolled away
    if (L.tiles.size > last - first + 4) {
      for (const k of L.tiles.keys()) if (k < first - 1 || k > last + 1) L.tiles.delete(k);
    }
    // if the layer slid up, keep its foot covered
    const footY = yBot + shiftY;
    if (footY < h) {
      ctx.fillStyle = css(mix(this.layerColor(L), L.snap!.haze, 0.85));
      ctx.fillRect(0, footY - 1, w, h - footY + 1);
    }
  }

  private tileTop(d: LayerDef, h: number): number {
    return Math.floor(h * ((d.mega ? 0.04 : d.top0 - (d.towers > 0 ? 0.16 : 0)) - 0.08));
  }

  /** Deterministic building for slot k of a layer (null = gap). */
  private bld(d: LayerDef, li: number, k: number, h: number): Bld | null {
    const r = (n: number): number => hash2(k, li * 97 + n);
    const slot = d.slot * h;
    // megatower: one per group of 13 slots
    if (d.mega) {
      const g = Math.floor(k / 13);
      const mk = g * 13 + Math.floor(hash2(g, li * 7 + 3) * 13);
      if (k === mk) {
        const bw = slot * 1.25;
        return { x: k * slot - bw * 0.15, w: bw, top: h * (0.07 + hash2(g, 4) * 0.06), type: 3, crown: Math.floor(hash2(g, 5) * 3), seed: g };
      }
    }
    if (r(0) < 0.07) return null;
    let bw = slot * (0.5 + r(1) * 0.48);
    let top = h * (d.top1 - (d.top1 - d.top0) * Math.pow(r(3), 1.4));
    let type = r(6) < 0.35 && d.depth > 0.25 ? 2 : 0;
    if (r(4) < d.towers) {
      type = r(7) < 0.5 ? 1 : 2;
      bw *= 0.72;
      top = h * (d.top0 - 0.16 * r(5));
    }
    const bx = k * slot + (slot - bw) * r(2);
    return { x: bx, w: bw, top, type, crown: Math.floor(r(8) * 6), seed: k * 31 + li };
  }

  private renderTile(L: Layer, t: number, TW: number, h: number, yTop: number, yBot: number, dpr: number, high: boolean): Tile {
    const d = L.d;
    const li = L.i;
    const pal = L.snap!;
    const res = Math.max(0.5, dpr * d.res * (high ? 1 : 0.75));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(TW * res);
    canvas.height = Math.ceil((yBot - yTop) * res);
    const g = canvas.getContext('2d')!;
    g.setTransform(res, 0, 0, res, 0, -yTop * res);
    const lights: TileLight[] = [];
    const u0 = t * TW;
    const slot = d.slot * h;
    const base = this.layerColor(L);
    const unit = h * 0.01 * (0.6 + d.depth); // detail unit grows toward the viewer
    const night = pal.windowOn;
    const day = 1 - pal.stars;
    const rim = mix(base, mix(pal.sunGlow, WHITE, 0.3), 0.35 + 0.2 * day);

    // cranes behind the buildings of their layer
    if (d.cranes) this.cranes(g, d, li, u0, TW, h, yBot, base, unit, lights);

    const k0 = Math.floor((u0 - slot * 2) / slot);
    const k1 = Math.ceil((u0 + TW + slot) / slot);
    for (let k = k0; k <= k1; k++) {
      const b = this.bld(d, li, k, h);
      if (!b) continue;
      const x0 = b.x - u0;
      const x1 = x0 + b.w;
      if (x1 < -slot || x0 > TW + slot) continue;
      const v = (hash2(b.seed, 9) - 0.5) * 0.07;
      const col = v > 0 ? mix(base, pal.haze, v) : mix(base, pal.fg, -v);
      this.building(g, b, x0, x1, yBot, col, rim, pal, d, unit, night, day, lights, h);
    }

    if (d.bridge) this.bridge(g, d, li, u0, TW, h, yBot, base, unit, night, pal);

    // ground fog: everything dissolves into haze toward the base line
    g.globalCompositeOperation = 'source-atop';
    const fogTop = h * (d.top1 - 0.05);
    const fog = g.createLinearGradient(0, fogTop, 0, h * d.base);
    fog.addColorStop(0, css(pal.haze, 0));
    fog.addColorStop(1, css(pal.haze, 0.82 - d.depth * 0.3));
    g.fillStyle = fog;
    g.fillRect(0, fogTop, TW, yBot - fogTop);
    g.fillStyle = css(pal.haze, 0.82 - d.depth * 0.3);
    g.fillRect(0, h * d.base, TW, yBot - h * d.base);
    g.globalCompositeOperation = 'source-over';
    return { canvas, lights };
  }

  private building(
    g: CanvasRenderingContext2D,
    b: Bld,
    x0: number,
    x1: number,
    yBot: number,
    col: RGB,
    rim: RGB,
    pal: Palette,
    d: LayerDef,
    unit: number,
    night: number,
    day: number,
    lights: TileLight[],
    h: number,
  ): void {
    const bw = x1 - x0;
    const top = b.top;
    const r = (n: number): number => hash2(b.seed, n);
    g.fillStyle = css(col);
    g.beginPath();
    let peakX = x0 + bw / 2;
    let peakY = top;
    switch (b.type) {
      case 3: {
        // megatower: slanted crown, setback shoulders
        const cut = bw * (0.25 + 0.2 * b.crown);
        g.moveTo(x0, yBot);
        g.lineTo(x0, top + cut * 0.9);
        g.lineTo(x0 + bw * 0.12, top + cut * 0.9);
        g.lineTo(x0 + bw * 0.12, top + cut * 0.6);
        g.lineTo(x1 - bw * 0.1, top);
        g.lineTo(x1 - bw * 0.1, top + cut * 0.3);
        g.lineTo(x1, top + cut * 0.3);
        g.lineTo(x1, yBot);
        g.closePath();
        peakX = x1 - bw * 0.1;
        // needle
        g.rect(peakX - unit * 0.12, top - h * 0.06, unit * 0.24, h * 0.06);
        peakY = top - h * 0.06;
        break;
      }
      case 1: {
        g.rect(x0, top, bw, yBot - top);
        switch (b.crown % 3) {
          case 0: // spire
            g.moveTo(x0 + bw * 0.25, top);
            g.lineTo(x0 + bw * 0.5, top - bw * 0.9);
            g.lineTo(x0 + bw * 0.75, top);
            peakY = top - bw * 0.9;
            break;
          case 1: // stepped crown
            g.rect(x0 + bw * 0.14, top - bw * 0.22, bw * 0.72, bw * 0.22 + 1);
            g.rect(x0 + bw * 0.3, top - bw * 0.4, bw * 0.4, bw * 0.18 + 1);
            g.rect(peakX - unit * 0.1, top - bw * 0.85, unit * 0.2, bw * 0.45);
            peakY = top - bw * 0.85;
            break;
          default: // twin masts
            g.rect(x0 + bw * 0.3, top - bw * 0.6, unit * 0.18, bw * 0.6);
            g.rect(x0 + bw * 0.66, top - bw * 0.45, unit * 0.18, bw * 0.45);
            peakX = x0 + bw * 0.3;
            peakY = top - bw * 0.6;
            break;
        }
        break;
      }
      case 2: {
        // glass tower: chamfered top
        const ch = bw * (0.15 + r(11) * 0.35);
        const left = r(12) < 0.5;
        g.moveTo(x0, yBot);
        g.lineTo(x0, top + (left ? 0 : ch));
        g.lineTo(x1, top + (left ? ch : 0));
        g.lineTo(x1, yBot);
        g.closePath();
        peakX = left ? x0 : x1;
        break;
      }
      default: {
        g.rect(x0, top, bw, yBot - top);
        if (b.crown === 0) g.rect(x0 + bw * 0.2, top - bw * 0.12, bw * 0.6, bw * 0.12 + 1);
        if (b.crown === 1) {
          // rooftop boxes and a water tank
          g.rect(x0 + bw * 0.1, top - unit * 0.9, bw * 0.22, unit * 0.9 + 1);
          g.rect(x0 + bw * 0.6, top - unit * 1.6, unit * 1.2, unit * 1.0);
          g.rect(x0 + bw * 0.6 + unit * 0.1, top - unit * 0.6, unit * 0.12, unit * 0.6);
          g.rect(x0 + bw * 0.6 + unit * 0.98, top - unit * 0.6, unit * 0.12, unit * 0.6);
        }
        break;
      }
    }
    g.fill();

    // antenna with an aviation light on the tall ones
    const aviation = (b.type === 1 || b.type === 3 || (b.type === 0 && b.crown === 2)) && d.depth > 0.12;
    if (b.type === 0 && b.crown === 2) {
      g.fillRect(x0 + bw * 0.7, top - unit * 3.5, Math.max(1, unit * 0.12), unit * 3.5);
      peakX = x0 + bw * 0.7;
      peakY = top - unit * 3.5;
    }
    if (aviation) lights.push([peakX, peakY, 0, r(13)]);

    if (d.detail === 0) return;

    // glass: vertical sheen on the sun side, sky reflected toward the top
    if (b.type === 2 || b.type === 3) {
      const sheen = g.createLinearGradient(x0, 0, x1, 0);
      sheen.addColorStop(0, css(pal.skyTop, 0));
      sheen.addColorStop(0.65, css(pal.skyMid, 0.08 * day));
      sheen.addColorStop(1, css(mix(pal.sunGlow, WHITE, 0.4), 0.2 * day));
      g.fillStyle = sheen;
      g.fillRect(x0, top, bw, yBot - top);
    }

    // floor lines / window grid
    const rowH = unit * (b.type === 2 ? 1.0 : 1.35);
    const lineCol = mix(col, pal.fg, 0.25);
    g.fillStyle = css(lineCol, 0.45);
    if (d.detail === 1) {
      for (let y = top + rowH; y < yBot; y += rowH) g.fillRect(x0, y, bw, Math.max(0.6, unit * 0.12));
    } else {
      const colW = unit * (b.type === 2 ? 0.75 : 1.1);
      const ww = colW * 0.55;
      const wh = rowH * 0.55;
      for (let y = top + rowH * 0.8; y < yBot; y += rowH) {
        for (let x = x0 + colW * 0.4; x < x1 - ww; x += colW) g.fillRect(x, y, ww, wh);
      }
    }

    // lit windows (dusk / night) and occasional LED strips
    if (night > 0.02) {
      g.fillStyle = css(mix(pal.window, WHITE, 0.15), 0.22 + 0.75 * night);
      const colW = unit * 1.1;
      let row = 0;
      for (let y = top + rowH * 0.8; y < yBot && y < top + h * 0.6; y += rowH, row++) {
        let c = 0;
        for (let x = x0 + colW * 0.4; x < x1 - colW * 0.5; x += colW, c++) {
          if (hash2(b.seed * 977 + row, c) < night * 0.42) g.fillRect(x, y, colW * 0.55, rowH * 0.5);
        }
      }
    }
    if (d.detail === 2 && r(14) < 0.3) {
      const sx = x0 + bw * (0.2 + r(15) * 0.6);
      g.fillStyle = css(mix(WHITE, pal.window, 0.3), 0.35 + 0.4 * night);
      g.fillRect(sx, top + unit, Math.max(1, unit * 0.12), yBot - top);
    }
    if (b.type === 3) this.logo(g, x0 + bw * 0.52, top + bw * 0.62, bw * 0.16, pal, night);

    // edge light: roof line and the side facing the sun
    g.fillStyle = css(rim, 0.55 + 0.3 * day);
    g.fillRect(x1 - Math.max(1, unit * 0.14), top + (b.type === 2 ? 0 : 0), Math.max(1, unit * 0.14), (yBot - top) * 0.6);
    if (b.type === 0 || b.type === 1) g.fillRect(x0, top, bw, Math.max(1, unit * 0.1));
  }

  /** The city's corporate mark (original): a split chevron in a ring. */
  private logo(g: CanvasRenderingContext2D, x: number, y: number, s: number, pal: Palette, night: number): void {
    const col = mix(WHITE, pal.window, 0.2 * night);
    g.save();
    g.translate(x, y);
    g.strokeStyle = css(col, 0.45 + 0.45 * night);
    g.fillStyle = css(col, 0.55 + 0.4 * night);
    g.lineWidth = s * 0.12;
    g.beginPath();
    g.moveTo(-s * 0.75, s * 0.55);
    g.lineTo(0, -s * 0.75);
    g.lineTo(s * 0.75, s * 0.55);
    g.lineTo(s * 0.42, s * 0.55);
    g.lineTo(0, -s * 0.15);
    g.lineTo(-s * 0.42, s * 0.55);
    g.closePath();
    g.fill();
    g.fillRect(-s * 0.5, s * 0.72, s, s * 0.1);
    g.restore();
  }

  private cranes(g: CanvasRenderingContext2D, d: LayerDef, li: number, u0: number, TW: number, h: number, yBot: number, base: RGB, unit: number, lights: TileLight[]): void {
    const group = d.slot * h * 11;
    const jibMax = h * 0.36;
    const c0 = Math.floor((u0 - jibMax) / group) - 1;
    const c1 = Math.ceil((u0 + TW + jibMax) / group) + 1;
    g.strokeStyle = css(base);
    g.fillStyle = css(base);
    for (let c = c0; c <= c1; c++) {
      if (hash2(c, li * 13 + 50) < 0.35) continue;
      const cx = c * group + hash2(c, li * 13 + 51) * group * 0.7 - u0;
      const mastTop = h * (d.top0 - 0.14 - hash2(c, li * 13 + 52) * 0.08);
      const jib = h * (0.2 + hash2(c, li * 13 + 53) * 0.16);
      const mw = unit * 0.9;
      const lw = Math.max(0.8, unit * 0.12);
      g.lineWidth = lw;
      g.beginPath();
      // mast: two chords and a zigzag
      g.moveTo(cx - mw / 2, yBot);
      g.lineTo(cx - mw / 2, mastTop);
      g.moveTo(cx + mw / 2, yBot);
      g.lineTo(cx + mw / 2, mastTop);
      let left = true;
      for (let y = yBot; y > mastTop; y -= mw) {
        g.moveTo(cx + (left ? -mw / 2 : mw / 2), y);
        g.lineTo(cx + (left ? mw / 2 : -mw / 2), y - mw);
        left = !left;
      }
      // jib and counter-jib: truss
      const jy = mastTop;
      const jh = mw * 0.8;
      g.moveTo(cx - jib * 0.28, jy);
      g.lineTo(cx + jib, jy);
      g.moveTo(cx - jib * 0.28, jy - jh);
      g.lineTo(cx + jib * 0.96, jy - jh * 0.4);
      for (let x = cx - jib * 0.28, up = true; x < cx + jib; x += jh, up = !up) {
        g.moveTo(x, up ? jy : jy - jh);
        g.lineTo(x + jh, up ? jy - jh : jy);
      }
      // apex and pendant lines
      const apex = jy - h * 0.045;
      g.moveTo(cx, jy);
      g.lineTo(cx, apex);
      g.moveTo(cx, apex);
      g.lineTo(cx + jib * 0.7, jy - jh);
      g.moveTo(cx, apex);
      g.lineTo(cx - jib * 0.26, jy - jh);
      // hook
      const hx = cx + jib * (0.4 + hash2(c, 54) * 0.4);
      const hy = jy + h * (0.06 + hash2(c, 55) * 0.12);
      g.moveTo(hx, jy);
      g.lineTo(hx, hy);
      g.stroke();
      g.fillRect(hx - unit * 0.25, hy, unit * 0.5, unit * 0.4);
      // counterweight and cab
      g.fillRect(cx - jib * 0.27, jy, jib * 0.12, unit * 1.2);
      g.fillRect(cx + mw / 2, jy, unit * 1.3, unit * 1.1);
      lights.push([cx + jib, jy - jh * 0.2, 0, hash2(c, 56)]);
      lights.push([cx, apex, 0, hash2(c, 57)]);
    }
  }

  /** An elevated highway / walkway with pylons, crossing the layer in long spans. */
  private bridge(
    g: CanvasRenderingContext2D,
    d: LayerDef,
    li: number,
    u0: number,
    TW: number,
    h: number,
    yBot: number,
    base: RGB,
    unit: number,
    night: number,
    pal: Palette,
  ): void {
    const slot = d.slot * h;
    const group = slot * 15;
    const c0 = Math.floor((u0 - group) / group);
    const c1 = Math.ceil((u0 + TW) / group);
    const col = mix(base, pal.fg, 0.12);
    for (let c = c0; c <= c1; c++) {
      if (hash2(c, li * 17 + 60) < 0.4) continue;
      const s0 = c * group + hash2(c, li * 17 + 61) * slot * 3 - u0;
      const len = slot * (6 + hash2(c, li * 17 + 62) * 5);
      const y = h * (0.66 + hash2(c, li * 17 + 63) * 0.06);
      const th = unit * 0.9;
      if (s0 > TW || s0 + len < 0) continue;
      g.fillStyle = css(col);
      g.fillRect(s0, y, len, th);
      // railing and lattice under the deck
      g.fillRect(s0, y - unit * 0.5, len, Math.max(0.7, unit * 0.1));
      g.strokeStyle = css(col);
      g.lineWidth = Math.max(0.7, unit * 0.1);
      g.beginPath();
      for (let x = s0, up = true; x < s0 + len - unit; x += unit * 1.4, up = !up) {
        g.moveTo(x, y + th);
        g.lineTo(x + unit * 1.4, y + th + unit * (up ? 0.9 : 0));
        g.moveTo(x, y - unit * 0.5);
        g.lineTo(x, y);
      }
      g.stroke();
      // pylons
      for (let x = s0 + slot * 0.4; x < s0 + len; x += slot * 1.3) g.fillRect(x, y + th, unit * 0.55, yBot - y);
      // deck lamps (baked: they don't blink)
      if (night > 0.05) {
        const lamp = mix(pal.window, WHITE, 0.4);
        g.fillStyle = css(lamp, 0.18 * night);
        for (let x = s0 + unit; x < s0 + len; x += unit * 3) g.fillRect(x - unit * 0.6, y - unit * 1.2, unit * 1.2, unit * 1.0);
        g.fillStyle = css(lamp, 0.9);
        for (let x = s0 + unit; x < s0 + len; x += unit * 3) g.fillRect(x - unit * 0.15, y - unit * 0.8, unit * 0.3, unit * 0.25);
      }
    }
  }
}
