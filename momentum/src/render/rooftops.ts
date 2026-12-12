import { css, hash2, mix, type RGB } from '../core/math';
import type { Decor, Obstacle, World } from '../game/world';
import type { Palette } from './palette';

const WHITE: RGB = [255, 255, 255];
const RED: RGB = [255, 64, 52];

/**
 * The near rooftops, drawn in world space (metres, y up): near-black facades with a sky-lit crown,
 * a rim of sunlight on the roof line and the sun-facing edge, and rooftop props on a slightly lighter
 * back plane (so they never read as obstacles) — stair housings with lit doors, water tanks, steel
 * frames, masts with aviation lights.
 */
export class RooftopArtist {
  private ctx!: CanvasRenderingContext2D;
  private time = 0;
  private lights: Array<[number, number, number]> = [];
  private lamps: Array<[number, number, number]> = [];

  begin(ctx: CanvasRenderingContext2D, time: number): void {
    this.ctx = ctx;
    this.time = time;
    this.lights.length = 0;
    this.lamps.length = 0;
  }

  // ───────────────────────────── buildings ─────────────────────────────

  buildings(world: World, pal: Palette, l: number, r: number, bottom: number): void {
    const ctx = this.ctx;
    const fg = pal.fg;
    const sky = mix(pal.skyMid, pal.skyBot, 0.3);
    const rim = mix(mix(pal.sunGlow, pal.skyBot, 0.4), WHITE, 0.15);
    const day = 1 - pal.stars;

    ctx.fillStyle = css(fg);
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, bottom, b.x1 - b.x0, b.top - bottom);
    }
    ctx.fill();

    // windows, slabs and lit rooms
    const glass = mix(fg, sky, 0.035 + 0.015 * day);
    const slab = mix(fg, sky, 0.055);
    const lit: number[] = [];
    ctx.fillStyle = css(glass);
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      const style = Math.floor(hash2(b.seed, 3) * 3);
      const rowH = 3.2;
      const inset = 0.7;
      const usable = b.x1 - b.x0 - inset * 2;
      if (usable < 1) continue;
      for (let row = 0; ; row++) {
        const yTop = b.top - 1.1 - row * rowH;
        if (yTop < bottom) break;
        if (style === 1) {
          // ribbon windows
          const hh = 1.05;
          if (pal.windowOn > 0.02 && hash2(b.seed * 131 + row, 7) < pal.windowOn * 0.3) lit.push(b.x0 + inset, yTop - hh, usable, hh);
          else ctx.rect(b.x0 + inset, yTop - hh, usable, hh);
          continue;
        }
        const colW = style === 0 ? 1.7 : 1.15;
        const ww = style === 0 ? 0.95 : 0.46;
        const hh = style === 0 ? 1.55 : 2.15;
        const cols = Math.max(1, Math.floor(usable / colW));
        const sx = b.x0 + inset + (usable - cols * colW + (colW - ww)) / 2;
        for (let c = 0; c < cols; c++) {
          const x = sx + c * colW;
          if (x + ww < l || x > r) continue;
          if (pal.windowOn > 0.02 && hash2(b.seed * 131 + row, c) < pal.windowOn * 0.32) lit.push(x, yTop - hh, ww, hh);
          else ctx.rect(x, yTop - hh, ww, hh);
        }
      }
    }
    ctx.fill();
    ctx.fillStyle = css(slab);
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      for (let y = b.top - 0.75; y > bottom; y -= 3.2) ctx.rect(b.x0, y, b.x1 - b.x0, 0.07);
    }
    ctx.fill();
    if (lit.length) {
      ctx.fillStyle = css(mix(pal.window, fg, 0.3), 0.2 + 0.4 * pal.windowOn);
      ctx.beginPath();
      for (let i = 0; i < lit.length; i += 4) ctx.rect(lit[i], lit[i + 1], lit[i + 2], lit[i + 3]);
      ctx.fill();
    }

    // sky-lit crown and sun-facing edge
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      const g = ctx.createLinearGradient(0, b.top, 0, b.top - 6);
      g.addColorStop(0, css(sky, 0.08));
      g.addColorStop(1, css(sky, 0));
      ctx.fillStyle = g;
      ctx.fillRect(b.x0, b.top - 6, b.x1 - b.x0, 6);
      const e = ctx.createLinearGradient(0, b.top, 0, b.top - 9);
      e.addColorStop(0, css(rim, 0.55));
      e.addColorStop(1, css(rim, 0));
      ctx.fillStyle = e;
      ctx.fillRect(b.x1 - 0.06, b.top - 9, 0.06, 9);
    }
    // cornice band and the bright roof line
    ctx.fillStyle = css(mix(fg, sky, 0.09));
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, b.top - 0.36, b.x1 - b.x0, 0.06);
    }
    ctx.fill();
    ctx.fillStyle = css(mix(fg, rim, 0.6));
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, b.top - 0.04, b.x1 - b.x0, 0.04);
    }
    ctx.fill();
    // parapet caps at the edges
    ctx.fillStyle = css(fg);
    ctx.beginPath();
    for (const b of world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, b.top, 0.16, 0.12);
      ctx.rect(b.x1 - 0.16, b.top, 0.16, 0.12);
    }
    ctx.fill();
  }

  // ───────────────────────────── props ─────────────────────────────

  decor(world: World, pal: Palette, l: number, r: number): void {
    const ctx = this.ctx;
    const prop = mix(pal.fg, mix(pal.skyMid, pal.haze, 0.5), 0.17);
    const rim = mix(prop, mix(pal.sunGlow, WHITE, 0.3), 0.32);
    for (const d of world.decor) {
      if (d.x + d.w + 1 < l || d.x - 1 > r) continue;
      ctx.fillStyle = css(prop);
      ctx.strokeStyle = css(prop);
      this.prop(d, prop, rim, pal);
    }
    this.flushLights(pal);
  }

  private prop(d: Decor, prop: RGB, rim: RGB, pal: Palette): void {
    const ctx = this.ctx;
    const { x, y, w, h } = d;
    const line = (x0: number, y0: number, x1: number, y1: number): void => {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    };
    switch (d.kind) {
      case 'rail': {
        ctx.lineWidth = 0.045;
        ctx.beginPath();
        line(x, y + h, x + w, y + h);
        line(x, y + h * 0.5, x + w, y + h * 0.5);
        const n = Math.max(1, Math.round(w / 1.3));
        for (let i = 0; i <= n; i++) {
          const px = x + (w * i) / n;
          line(px, y, px, y + h);
        }
        ctx.stroke();
        ctx.strokeStyle = css(rim);
        ctx.lineWidth = 0.02;
        ctx.beginPath();
        line(x, y + h + 0.02, x + w, y + h + 0.02);
        ctx.stroke();
        break;
      }
      case 'antenna': {
        const cx = x + w / 2;
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        line(cx, y, cx, y + h);
        for (let i = 1; i <= 3; i++) {
          const yy = y + h * (0.45 + i * 0.13);
          const s = w * (0.6 - i * 0.12);
          line(cx - s, yy, cx + s, yy);
        }
        ctx.stroke();
        this.lights.push([cx, y + h, d.seed]);
        break;
      }
      case 'mast': {
        // triangular lattice tower
        const cx = x + w / 2;
        const half = w / 2 + 0.5;
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        line(cx - half, y, cx, y + h);
        line(cx + half, y, cx, y + h);
        line(cx, y, cx, y + h);
        let left = true;
        for (let i = 0; i < 7; i++) {
          const t0 = i / 7;
          const t1 = (i + 1) / 7;
          const h0 = (1 - t0) * half;
          const h1 = (1 - t1) * half;
          line(cx - h0, y + h * t0, cx + h0, y + h * t0);
          line(left ? cx - h0 : cx + h0, y + h * t0, left ? cx + h1 : cx - h1, y + h * t1);
          left = !left;
        }
        ctx.stroke();
        this.lights.push([cx, y + h, d.seed]);
        this.lights.push([cx, y + h * 0.55, d.seed + 3]);
        break;
      }
      case 'frame': {
        // steel scaffold: columns, beams, X braces, a catwalk
        const levels = Math.max(2, Math.round(h / 2.2));
        const lh = h / levels;
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        line(x, y, x, y + h);
        line(x + w, y, x + w, y + h);
        for (let i = 1; i <= levels; i++) line(x - 0.1, y + lh * i, x + w + 0.1, y + lh * i);
        ctx.stroke();
        ctx.lineWidth = 0.045;
        ctx.beginPath();
        for (let i = 0; i < levels; i++) {
          line(x, y + lh * i, x + w, y + lh * (i + 1));
          line(x + w, y + lh * i, x, y + lh * (i + 1));
        }
        ctx.stroke();
        ctx.fillRect(x - 0.15, y + h - 0.12, w + 0.3, 0.12);
        this.lights.push([x + w, y + h + 0.1, d.seed]);
        break;
      }
      case 'tank': {
        const legH = h * 0.36;
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        line(x + 0.2, y, x + 0.35, y + legH);
        line(x + w - 0.2, y, x + w - 0.35, y + legH);
        line(x + 0.25, y + legH * 0.3, x + w - 0.3, y + legH * 0.75);
        line(x + w - 0.25, y + legH * 0.3, x + 0.3, y + legH * 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.rect(x + 0.1, y + legH, w - 0.2, h - legH - 0.55);
        ctx.moveTo(x - 0.05, y + h - 0.55);
        ctx.lineTo(x + w / 2, y + h);
        ctx.lineTo(x + w + 0.05, y + h - 0.55);
        ctx.closePath();
        ctx.fill();
        // staves and hoops
        ctx.strokeStyle = css(mix(prop, pal.fg, 0.35));
        ctx.lineWidth = 0.035;
        ctx.beginPath();
        for (let i = 1; i < 4; i++) line(x + 0.1, y + legH + ((h - legH - 0.55) * i) / 4, x + w - 0.1, y + legH + ((h - legH - 0.55) * i) / 4);
        ctx.stroke();
        ctx.strokeStyle = css(rim);
        ctx.lineWidth = 0.035;
        ctx.beginPath();
        line(x + w - 0.12, y + legH, x + w - 0.12, y + h - 0.6);
        line(x + w / 2, y + h, x + w + 0.05, y + h - 0.55);
        ctx.stroke();
        break;
      }
      case 'dish': {
        // a bowl tilted at the sky, its feed arm and mount
        const cx = x + w / 2;
        const cy = y + h * 0.62;
        const rx = w * 0.55;
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        line(cx, y, cx, cy);
        line(cx - 0.25, y, cx + 0.25, y);
        ctx.stroke();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(0.55);
        ctx.beginPath();
        // world y is up here: the outer curve dips through the bottom, the inner one comes back shallower
        ctx.ellipse(0, 0, rx, rx * 0.42, 0, Math.PI, Math.PI * 2, false);
        ctx.ellipse(0, 0, rx, rx * 0.16, 0, 0, Math.PI, true);
        ctx.fill();
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        line(-rx * 0.9, 0, 0, rx * 0.75);
        line(rx * 0.9, 0, 0, rx * 0.75);
        ctx.stroke();
        ctx.fillRect(-0.06, rx * 0.72, 0.12, 0.1);
        ctx.fillStyle = css(rim);
        ctx.fillRect(-rx, -0.015, rx * 2, 0.03);
        ctx.restore();
        break;
      }
      case 'billboard': {
        // seen from behind: legs, a lattice back, a catwalk and lamp arms
        const legH = h * 0.4;
        ctx.lineWidth = 0.09;
        ctx.beginPath();
        for (const lx of [x + w * 0.2, x + w * 0.8]) line(lx, y, lx, y + legH);
        line(x + w * 0.2, y + legH * 0.2, x + w * 0.8, y + legH * 0.9);
        ctx.stroke();
        ctx.fillRect(x, y + legH, w, h - legH);
        ctx.strokeStyle = css(mix(prop, pal.fg, 0.4));
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        const n = Math.max(2, Math.round(w / 1.1));
        for (let i = 1; i < n; i++) line(x + (w * i) / n, y + legH, x + (w * i) / n, y + h);
        line(x, y + legH + (h - legH) / 2, x + w, y + legH + (h - legH) / 2);
        ctx.stroke();
        ctx.fillStyle = css(prop);
        ctx.fillRect(x - 0.2, y + legH - 0.08, w + 0.4, 0.08);
        ctx.strokeStyle = css(rim);
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        line(x, y + h, x + w, y + h);
        ctx.stroke();
        ctx.strokeStyle = css(prop);
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        for (let lx = x + 0.6; lx < x + w; lx += 1.6) {
          line(lx, y + h, lx + 0.15, y + h + 0.35);
          this.lamps.push([lx + 0.15, y + h + 0.35, 0]);
        }
        ctx.stroke();
        break;
      }
      case 'vents': {
        const n = Math.max(1, Math.round(w / 0.5));
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const vh = h * (0.5 + hash2(d.seed, i) * 0.5);
          const vx = x + (w * i) / n;
          ctx.rect(vx, y, 0.26, vh);
          ctx.rect(vx - 0.08, y + vh - 0.04, 0.42, 0.1);
          ctx.rect(vx - 0.03, y + vh + 0.06, 0.32, 0.05);
        }
        ctx.fill();
        break;
      }
      case 'ac': {
        const n = Math.max(1, Math.round(w / 1.1));
        const uw = w / n - 0.1;
        ctx.beginPath();
        for (let i = 0; i < n; i++) ctx.rect(x + i * (uw + 0.1), y + 0.08, uw, h - 0.08);
        ctx.rect(x - 0.05, y, w + 0.1, 0.08);
        ctx.fill();
        ctx.strokeStyle = css(mix(prop, pal.fg, 0.4));
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const cx = x + i * (uw + 0.1) + uw / 2;
          const cy = y + 0.08 + (h - 0.08) / 2;
          const rr = Math.min(uw, h) * 0.32;
          ctx.moveTo(cx + rr, cy);
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          line(cx - rr, cy, cx + rr, cy);
          line(cx, cy - rr, cx, cy + rr);
        }
        ctx.stroke();
        ctx.fillStyle = css(rim);
        ctx.fillRect(x, y + h - 0.03, w, 0.03);
        break;
      }
      case 'stairhouse': {
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.rect(x - 0.15, y + h, w + 0.3, 0.14);
        ctx.fill();
        // door with a lamp over it
        const dw = Math.min(0.9, w * 0.38);
        const dx = x + w * 0.62 - dw / 2;
        ctx.fillStyle = css(mix(prop, pal.fg, 0.55));
        ctx.fillRect(dx, y, dw, Math.min(2.05, h - 0.35));
        ctx.fillStyle = css(rim);
        ctx.fillRect(x - 0.15, y + h + 0.12, w + 0.3, 0.03);
        this.lamps.push([dx + dw / 2, y + Math.min(2.05, h - 0.35) + 0.16, 1]);
        ctx.fillStyle = css(mix(WHITE, pal.window, 0.25));
        ctx.fillRect(dx + dw * 0.1, y + Math.min(2.05, h - 0.35) + 0.1, dw * 0.8, 0.07);
        break;
      }
    }
  }

  /** Aviation lights (blinking red) and door / billboard lamps (steady, cone of light). */
  private flushLights(pal: Palette): void {
    const ctx = this.ctx;
    const night = Math.max(pal.stars, pal.windowOn);
    for (const [x, y, seed] of this.lights) {
      const on = Math.max(0, Math.sin(this.time * 2.6 + hash2(seed, 1) * 6.28)) ** 2;
      if (on < 0.04) continue;
      const rr = 0.9 + 0.8 * night;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, css(RED, (0.45 + 0.35 * night) * on));
      g.addColorStop(1, css(RED, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      ctx.fillStyle = css(mix(RED, WHITE, 0.35), on);
      ctx.beginPath();
      ctx.arc(x, y, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    const lamp = mix(WHITE, pal.window, 0.35);
    for (const [x, y, kind] of this.lamps) {
      const a = 0.25 + 0.55 * night;
      // halo
      const g = ctx.createRadialGradient(x, y, 0, x, y, 1.1);
      g.addColorStop(0, css(lamp, a * 0.6));
      g.addColorStop(1, css(lamp, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - 1.1, y - 1.1, 2.2, 2.2);
      // cone downward
      const c = ctx.createLinearGradient(0, y, 0, y - (kind ? 2.2 : 1.6));
      c.addColorStop(0, css(lamp, a * 0.28));
      c.addColorStop(1, css(lamp, 0));
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(x - 0.25, y);
      ctx.lineTo(x + 0.25, y);
      ctx.lineTo(x + 0.95, y - (kind ? 2.2 : 1.6));
      ctx.lineTo(x - 0.95, y - (kind ? 2.2 : 1.6));
      ctx.closePath();
      ctx.fill();
    }
  }

  // ───────────────────────────── obstacles ─────────────────────────────

  obstacles(world: World, pal: Palette, l: number, r: number): void {
    const fg = pal.fg;
    const sky = mix(pal.skyMid, pal.skyBot, 0.3);
    const rim = mix(fg, mix(pal.sunGlow, WHITE, 0.2), 0.5);
    const detail = mix(fg, sky, 0.16);
    const back = mix(pal.fg, mix(pal.skyMid, pal.haze, 0.5), 0.17);
    for (const o of world.obstacles) {
      if (o.x1 < l || o.x0 > r) continue;
      if (o.kind === 'box') this.box(o, fg, rim, detail);
      else this.bar(o, fg, rim, detail, back);
    }
  }

  private box(o: Obstacle, fg: RGB, rim: RGB, detail: RGB): void {
    const ctx = this.ctx;
    const w = o.x1 - o.x0;
    const h = o.y1 - o.y0;
    ctx.fillStyle = css(fg);
    ctx.fillRect(o.x0, o.y0, w, h);
    ctx.fillStyle = css(rim);
    ctx.fillRect(o.x0, o.y1 - 0.035, w, 0.035);
    ctx.fillRect(o.x1 - 0.035, o.y0, 0.035, h);
    // fan grille and louvres: a rooftop AC unit
    ctx.strokeStyle = css(detail);
    ctx.lineWidth = 0.035;
    const r = Math.min(h, w) * 0.3;
    const cx = o.x0 + w * (w > 1.2 ? 0.3 : 0.5);
    const cy = o.y0 + h * 0.52;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.moveTo(cx + r * 0.45, cy);
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI + this.time * 6;
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r);
    }
    if (w > 1.2) {
      for (let i = 0; i < 5; i++) {
        const yy = o.y0 + h * (0.22 + i * 0.13);
        ctx.moveTo(o.x0 + w * 0.58, yy);
        ctx.lineTo(o.x1 - 0.14, yy);
      }
    }
    ctx.stroke();
    ctx.fillStyle = css(fg);
    ctx.fillRect(o.x0 + 0.1, o.y0 - 0.06, 0.16, 0.08);
    ctx.fillRect(o.x1 - 0.26, o.y0 - 0.06, 0.16, 0.08);
  }

  private bar(o: Obstacle, fg: RGB, rim: RGB, detail: RGB, back: RGB): void {
    const ctx = this.ctx;
    const w = o.x1 - o.x0;
    const roof = o.y0 - 1.07;
    // supports stand on the back plane, so the path underneath reads as open
    ctx.strokeStyle = css(back);
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    for (const lx of [o.x0 + 0.25, o.x1 - 0.25]) {
      ctx.moveTo(lx, roof);
      ctx.lineTo(lx, o.y0);
    }
    ctx.stroke();
    ctx.fillStyle = css(fg);
    ctx.fillRect(o.x0, o.y0, w, o.y1 - o.y0);
    ctx.fillStyle = css(rim);
    ctx.fillRect(o.x0, o.y1 - 0.035, w, 0.035);
    ctx.strokeStyle = css(detail);
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    // a ventilation duct: segment joints and a hazard strip underneath
    for (let x = o.x0 + 0.6; x < o.x1 - 0.2; x += 1.1) {
      ctx.moveTo(x, o.y0 + 0.06);
      ctx.lineTo(x, o.y1 - 0.06);
    }
    ctx.stroke();
    ctx.fillStyle = css(mix(fg, [230, 170, 40], 0.35));
    for (let x = o.x0 + 0.1; x < o.x1 - 0.2; x += 0.5) {
      ctx.beginPath();
      ctx.moveTo(x, o.y0);
      ctx.lineTo(x + 0.2, o.y0);
      ctx.lineTo(x + 0.32, o.y0 + 0.09);
      ctx.lineTo(x + 0.12, o.y0 + 0.09);
      ctx.closePath();
      ctx.fill();
    }
  }
}
