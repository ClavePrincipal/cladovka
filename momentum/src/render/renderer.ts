import { clamp, css, easeOutBack, hash2, mix, type RGB } from '../core/math';
import type { Game, Popup, PopupKey } from '../game/game';
import type { Decor, Obstacle } from '../game/world';
import { Background } from './background';
import { paletteAt, type Palette } from './palette';
import { CharacterArtist, type Light, type Look } from './character';
import { GUARD, OUTFITS } from './looks';
import { Animator, POSES, cloneJoints, solve, type Joints } from './rig';
import { drawTrickCard, drawZones, type CardLabels } from './zones';

const WHITE: RGB = [255, 255, 255];

interface ScarfNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

interface SpeedLine {
  x: number;
  y: number;
  len: number;
  life: number;
}

export interface RenderOptions {
  label: (key: PopupKey) => string;
  accent: RGB;
  outfit?: Look;
  /** what the guard shouts (localised) */
  shout?: (kind: number) => string;
  /** trick names and grades for the name card (localised) */
  card?: CardLabels;
  startPhase: number;
  high: boolean;
  reduceMotion: boolean;
}

/** Draws the game. Owns no gameplay state beyond cosmetic simulation (scarf, trails). */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  w = 1;
  h = 1;
  dpr = 1;
  private bg = new Background();
  private anim = new Animator();
  private joints: Joints | null = null;
  private artist = new CharacterArtist();
  private guardAnim = new Animator();
  private guardJ: Joints | null = null;
  private beamDir: [number, number] = [1, 0];
  light: Light = { dir: [0.8, 0.6], rim: WHITE, rimAmt: 0.5, rimW: 0.02, tint: [0, 0, 0], tintAmt: 0.4, far: 0.2 };
  private scarf: ScarfNode[] = [];
  private trail: Array<{ j: Joints; t: number }> = [];
  private trailT = 0;
  private speedLines: SpeedLine[] = [];
  private vignette: HTMLCanvasElement | null = null;
  private flash = 0;
  private flashColor: RGB = WHITE;
  private time = 0;
  palette: Palette = paletteAt(0, 0);

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.vignette = null;
  }

  resetCosmetics(): void {
    this.scarf.length = 0;
    this.trail.length = 0;
    this.anim.ready = false;
    this.guardAnim.ready = false;
    this.flash = 0;
  }

  doFlash(color: RGB, amount: number): void {
    this.flashColor = color;
    this.flash = Math.max(this.flash, amount);
  }

  render(game: Game, dt: number, o: RenderOptions): void {
    this.time += dt;
    const ctx = this.ctx;
    const { w, h, dpr } = this;
    const cam = game.camera;
    cam.aspect = w / h;
    const pal = (this.palette = paletteAt(game.player.x - game.startX, o.startPhase));
    const ppm = h / cam.viewH;

    // ── background (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.bg.draw(ctx, w, h, cam, pal, this.time, o.high);

    // ── world (metres, y up)
    const sx = cam.shakeX * ppm;
    const sy = cam.shakeY * ppm;
    ctx.setTransform(dpr * ppm, 0, 0, -dpr * ppm, dpr * (-cam.left * ppm + sx), dpr * (h / 2 + cam.y * ppm + sy));
    const viewL = cam.left - 2;
    const viewR = cam.right + 2;
    const viewB = cam.y - cam.viewH / 2 - 1;
    const viewT = cam.y + cam.viewH / 2 + 1;

    const fg = pal.fg;
    const back = mix(pal.fg, pal.haze, 0.36);
    this.drawDecor(game, pal, back, viewL, viewR);
    this.drawBuildings(game, pal, viewL, viewR, viewB);
    this.drawObstacles(game, pal, back, viewL, viewR);
    this.drawShards(game, o.accent, pal, viewL, viewR);
    this.drawBirds(game, fg, viewL, viewR, viewT);
    drawZones(ctx, game, pal, o.accent, this.time, viewL, viewR);

    // the guard and his flashlight go behind the runner
    this.light = sceneLight(pal, w, h);
    this.drawGuard(game, pal, dt);

    // runner
    const intro = game.mode === 'intro';
    const pose = this.anim.update(game.player, this.time, dt * Math.max(0.2, game.timeScale), intro);
    this.joints = solve(pose, game.rx, game.ry, this.joints ?? undefined);
    this.updateScarf(dt * Math.max(0.25, game.timeScale), game.flowLevel);
    this.drawTrail(game, o.accent, dt);
    this.drawRunner(this.joints, o.outfit ?? OUTFITS.street, o.accent);

    this.drawParticles(game, pal, o.accent);

    // ── overlays (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawSpeedLines(game, pal, dt, o.reduceMotion);
    this.drawPopups(game, pal, o);
    this.drawShout(game, pal, o);
    if (o.card) drawTrickCard(ctx, w, h, game, pal, o.accent, o.card);
    this.drawVignette(game, pal);
  }

  // ───────────────────────────── world ─────────────────────────────

  private drawBuildings(game: Game, pal: Palette, l: number, r: number, bottom: number): void {
    const ctx = this.ctx;
    const fg = pal.fg;
    ctx.fillStyle = css(fg);
    ctx.beginPath();
    for (const b of game.world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, bottom, b.x1 - b.x0, b.top - bottom);
    }
    ctx.fill();

    // facade: subtle window grid, some lit at night
    const facade = mix(fg, pal.haze, 0.055);
    const litC = pal.window;
    ctx.fillStyle = css(facade);
    ctx.beginPath();
    const lit: Array<[number, number, number, number]> = [];
    for (const b of game.world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      const style = Math.floor(hash2(b.seed, 3) * 3);
      const colW = style === 0 ? 1.5 : style === 1 ? 2.4 : 1.2;
      const winW = style === 1 ? 1.4 : 0.6;
      const rowH = 3.2;
      const winH = style === 2 ? 1.9 : 1.2;
      const inset = 0.8;
      const usable = b.x1 - b.x0 - inset * 2;
      if (usable < winW) continue;
      const cols = Math.max(1, Math.floor(usable / colW));
      const startX = b.x0 + inset + (usable - cols * colW + (colW - winW)) / 2;
      for (let row = 0; ; row++) {
        const y1 = b.top - 1.4 - row * rowH;
        if (y1 < bottom) break;
        for (let c = 0; c < cols; c++) {
          const x = startX + c * colW;
          if (x + winW < l || x > r) continue;
          if (pal.windowOn > 0.02 && hash2(b.seed * 131 + row, c) < pal.windowOn * 0.35) lit.push([x, y1 - winH, winW, winH]);
          else ctx.rect(x, y1 - winH, winW, winH);
        }
      }
    }
    ctx.fill();
    if (lit.length) {
      ctx.fillStyle = css(mix(litC, fg, 0.35), 0.15 + 0.3 * pal.windowOn);
      ctx.beginPath();
      for (const [x, y, ww, hh] of lit) ctx.rect(x, y, ww, hh);
      ctx.fill();
    }

    // rim light along roof edges + small parapet caps
    const rim = mix(fg, pal.skyBot, 0.4);
    ctx.fillStyle = css(rim);
    ctx.beginPath();
    for (const b of game.world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, b.top - 0.05, b.x1 - b.x0, 0.05);
    }
    ctx.fill();
    ctx.fillStyle = css(fg);
    ctx.beginPath();
    for (const b of game.world.buildings) {
      if (b.x1 < l || b.x0 > r) continue;
      ctx.rect(b.x0, b.top, 0.18, 0.14);
      ctx.rect(b.x1 - 0.18, b.top, 0.18, 0.14);
    }
    ctx.fill();
  }

  private drawDecor(game: Game, pal: Palette, back: RGB, l: number, r: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = css(back);
    ctx.strokeStyle = css(back);
    const blink: Array<[number, number]> = [];
    for (const d of game.world.decor) {
      if (d.x + d.w < l || d.x > r) continue;
      this.decorShape(d, blink);
    }
    // aircraft warning lights
    if (blink.length && pal.windowOn > 0.05) {
      const on = Math.sin(this.time * 3.2) > 0.2;
      if (on) {
        ctx.fillStyle = css([255, 70, 60], 0.9);
        for (const [x, y] of blink) {
          ctx.beginPath();
          ctx.arc(x, y, 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = css([255, 70, 60], 0.18);
        for (const [x, y] of blink) {
          ctx.beginPath();
          ctx.arc(x, y, 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private decorShape(d: Decor, blink: Array<[number, number]>): void {
    const ctx = this.ctx;
    const { x, y, w, h } = d;
    switch (d.kind) {
      case 'rail': {
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w, y + h);
        ctx.moveTo(x, y + h * 0.5);
        ctx.lineTo(x + w, y + h * 0.5);
        const n = Math.max(1, Math.round(w / 1.2));
        for (let i = 0; i <= n; i++) {
          const px = x + (w * i) / n;
          ctx.moveTo(px, y);
          ctx.lineTo(px, y + h);
        }
        ctx.stroke();
        break;
      }
      case 'antenna': {
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        const cx = x + w / 2;
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + h);
        for (let i = 1; i <= 3; i++) {
          const yy = y + h * (0.45 + i * 0.13);
          const s = w * (0.6 - i * 0.12);
          ctx.moveTo(cx - s, yy);
          ctx.lineTo(cx + s, yy);
        }
        ctx.stroke();
        blink.push([cx, y + h]);
        break;
      }
      case 'mast': {
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.moveTo(x - 0.5, y);
        ctx.lineTo(x + w / 2, y + h);
        ctx.lineTo(x + w + 0.5, y);
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w / 2, y + h);
        for (let i = 1; i < 6; i++) {
          const t = i / 6;
          const half = (1 - t) * (w / 2 + 0.5);
          ctx.moveTo(x + w / 2 - half, y + h * t);
          ctx.lineTo(x + w / 2 + half, y + h * t);
        }
        ctx.stroke();
        blink.push([x + w / 2, y + h]);
        break;
      }
      case 'tank': {
        const legH = h * 0.38;
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.moveTo(x + 0.2, y);
        ctx.lineTo(x + 0.35, y + legH);
        ctx.moveTo(x + w - 0.2, y);
        ctx.lineTo(x + w - 0.35, y + legH);
        ctx.moveTo(x + 0.25, y + legH * 0.3);
        ctx.lineTo(x + w - 0.3, y + legH * 0.75);
        ctx.moveTo(x + w - 0.25, y + legH * 0.3);
        ctx.lineTo(x + 0.3, y + legH * 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.rect(x + 0.1, y + legH, w - 0.2, h - legH - 0.5);
        ctx.moveTo(x, y + h - 0.5);
        ctx.lineTo(x + w / 2, y + h);
        ctx.lineTo(x + w, y + h - 0.5);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'dish': {
        ctx.lineWidth = 0.07;
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w / 2, y + h * 0.55);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h * 0.65, w * 0.5, h * 0.32, -0.6, 0, Math.PI);
        ctx.fill();
        break;
      }
      case 'billboard': {
        const legH = h * 0.4;
        ctx.lineWidth = 0.09;
        ctx.beginPath();
        for (const lx of [x + w * 0.2, x + w * 0.8]) {
          ctx.moveTo(lx, y);
          ctx.lineTo(lx, y + legH);
        }
        ctx.moveTo(x + w * 0.2, y + legH * 0.2);
        ctx.lineTo(x + w * 0.8, y + legH * 0.9);
        ctx.stroke();
        ctx.fillRect(x, y + legH, w, h - legH);
        break;
      }
      case 'vents': {
        const n = Math.max(1, Math.round(w / 0.5));
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const vh = h * (0.5 + hash2(d.seed, i) * 0.5);
          const vx = x + (w * i) / n;
          ctx.rect(vx, y, 0.28, vh);
          ctx.rect(vx - 0.06, y + vh - 0.08, 0.4, 0.1);
        }
        ctx.fill();
        break;
      }
      case 'stairhouse': {
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.rect(x - 0.1, y + h, w + 0.2, 0.12);
        ctx.fill();
        break;
      }
    }
  }

  private drawObstacles(game: Game, pal: Palette, back: RGB, l: number, r: number): void {
    const fg = pal.fg;
    const rim = mix(fg, pal.skyBot, 0.35);
    const detail = mix(fg, pal.haze, 0.12);
    for (const o of game.world.obstacles) {
      if (o.x1 < l || o.x0 > r) continue;
      if (o.kind === 'box') this.drawBox(o, fg, rim, detail);
      else this.drawBar(o, fg, rim, detail, back);
    }
  }

  private drawBox(o: Obstacle, fg: RGB, rim: RGB, detail: RGB): void {
    const ctx = this.ctx;
    const w = o.x1 - o.x0;
    const h = o.y1 - o.y0;
    ctx.fillStyle = css(fg);
    ctx.fillRect(o.x0, o.y0, w, h);
    // little feet, lid and a fan grille: reads as a rooftop AC unit
    ctx.fillStyle = css(rim);
    ctx.fillRect(o.x0, o.y1 - 0.04, w, 0.04);
    ctx.strokeStyle = css(detail);
    ctx.lineWidth = 0.035;
    const r = Math.min(h, w) * 0.3;
    const cx = o.x0 + w * (w > 1.2 ? 0.32 : 0.5);
    const cy = o.y0 + h * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    if (w > 1.2) {
      for (let i = 0; i < 4; i++) {
        const yy = o.y0 + h * (0.25 + i * 0.16);
        ctx.moveTo(o.x0 + w * 0.6, yy);
        ctx.lineTo(o.x1 - 0.12, yy);
      }
    }
    ctx.stroke();
  }

  private drawBar(o: Obstacle, fg: RGB, rim: RGB, detail: RGB, back: RGB): void {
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
    ctx.fillRect(o.x0, o.y0, w, 0.045);
    ctx.strokeStyle = css(detail);
    ctx.lineWidth = 0.04;
    ctx.strokeRect(o.x0 + 0.15, o.y0 + 0.2, w - 0.3, o.y1 - o.y0 - 0.35);
    // lamp heads on top
    ctx.fillStyle = css(fg);
    for (let x = o.x0 + 0.4; x < o.x1 - 0.2; x += 0.9) ctx.fillRect(x, o.y1, 0.06, 0.25);
  }

  private drawShards(game: Game, accent: RGB, pal: Palette, l: number, r: number): void {
    const ctx = this.ctx;
    const glow = mix(accent, WHITE, 0.3);
    for (const s of game.world.shards) {
      if (s.taken || s.x < l || s.x > r) continue;
      const bob = Math.sin(this.time * 2.4 + s.phase) * 0.08;
      const spin = Math.cos(this.time * 2.2 + s.phase);
      const y = s.y + bob;
      ctx.fillStyle = css(glow, 0.16 + 0.1 * pal.windowOn);
      ctx.beginPath();
      ctx.arc(s.x, y, 0.32, 0, Math.PI * 2);
      ctx.fill();
      const hw = 0.13 * Math.max(0.15, Math.abs(spin));
      ctx.fillStyle = css(accent);
      ctx.beginPath();
      ctx.moveTo(s.x, y + 0.2);
      ctx.lineTo(s.x + hw, y);
      ctx.lineTo(s.x, y - 0.2);
      ctx.lineTo(s.x - hw, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = css(WHITE, 0.7);
      ctx.beginPath();
      ctx.moveTo(s.x, y + 0.2);
      ctx.lineTo(s.x + hw * (spin > 0 ? 1 : -1), y);
      ctx.lineTo(s.x, y + 0.02);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawBirds(game: Game, fg: RGB, l: number, r: number, top: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = css(fg);
    ctx.strokeStyle = css(fg);
    ctx.lineWidth = 0.045;
    ctx.lineCap = 'round';
    for (const b of game.world.birds) {
      if (b.x < l || b.x > r || b.y > top) continue;
      if (!b.flying) {
        const peck = Math.sin(b.t * 1.7 + b.seed) > 0.85 ? -0.05 : 0;
        ctx.beginPath();
        ctx.ellipse(b.x, b.y + 0.1, 0.13, 0.08, 0.15, 0, Math.PI * 2);
        ctx.arc(b.x + 0.13, b.y + 0.2 + peck, 0.05, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const flap = Math.sin(b.t * 22 + b.seed);
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, 0.11, 0.05, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(b.x - 0.3, b.y + flap * 0.22);
        ctx.quadraticCurveTo(b.x - 0.1, b.y + 0.06, b.x, b.y);
        ctx.quadraticCurveTo(b.x + 0.1, b.y + 0.06, b.x + 0.28, b.y + flap * 0.22);
        ctx.stroke();
      }
    }
  }

  // ───────────────────────────── runner ─────────────────────────────

  private updateScarf(dt: number, flowLevel: number): void {
    const j = this.joints!;
    const n = 9 + flowLevel * 2;
    const seg = 0.085;
    const f = j.fChest;
    const ax = j.neck[0] - (j.neck[0] - j.chest[0]) * 0.55 - f.x[0] * 0.07;
    const ay = j.neck[1] - (j.neck[1] - j.chest[1]) * 0.55 - f.x[1] * 0.07;
    if (this.scarf.length === 0 || Math.hypot(this.scarf[0].x - ax, this.scarf[0].y - ay) > 3) {
      this.scarf = [];
      for (let i = 0; i < n; i++) this.scarf.push({ x: ax - i * seg, y: ay, px: ax - i * seg, py: ay });
    }
    while (this.scarf.length < n) {
      const t = this.scarf[this.scarf.length - 1];
      this.scarf.push({ x: t.x - seg, y: t.y, px: t.x - seg, py: t.y });
    }
    if (this.scarf.length > n) this.scarf.length = n;
    const steps = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 120))));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      const sc = this.scarf;
      sc[0].x = ax;
      sc[0].y = ay;
      const drag = Math.exp(-4.5 * h);
      for (let i = 1; i < sc.length; i++) {
        const p = sc[i];
        const vx = (p.x - p.px) * drag;
        const vy = (p.y - p.py) * drag;
        p.px = p.x;
        p.py = p.y;
        const flutter = Math.sin(this.time * 17 - i * 0.9) * 4 * (i / sc.length);
        p.x += vx;
        p.y += vy + (-9 + flutter) * h * h;
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 1; i < sc.length; i++) {
          const a = sc[i - 1];
          const b = sc[i];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1e-4;
          const diff = (d - seg) / d;
          if (i === 1) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else {
            a.x += dx * diff * 0.5;
            a.y += dy * diff * 0.5;
            b.x -= dx * diff * 0.5;
            b.y -= dy * diff * 0.5;
          }
        }
      }
    }
  }

  private drawScarf(accent: RGB): void {
    const sc = this.scarf;
    if (sc.length < 2) return;
    const ctx = this.ctx;
    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    for (let i = 0; i < sc.length; i++) {
      const a = sc[Math.max(0, i - 1)];
      const b = sc[Math.min(sc.length - 1, i + 1)];
      let nx = -(b.y - a.y);
      let ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const wdt = 0.075 * (1 - (i / sc.length) * 0.55);
      left.push([sc[i].x + nx * wdt, sc[i].y + ny * wdt]);
      right.push([sc[i].x - nx * wdt, sc[i].y - ny * wdt]);
    }
    ctx.fillStyle = css(accent);
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
    // knot
    ctx.beginPath();
    ctx.arc(sc[0].x, sc[0].y, 0.07, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTrail(game: Game, accent: RGB, dt: number): void {
    const active = game.flowLevel >= 3 && game.player.alive && game.mode === 'play';
    this.trailT += dt;
    if (active && this.trailT > 0.05 && this.joints) {
      this.trailT = 0;
      this.trail.push({ j: cloneJoints(this.joints), t: 0 });
      if (this.trail.length > 5) this.trail.shift();
    }
    for (const tr of this.trail) tr.t += dt;
    while (this.trail.length && (this.trail[0].t > 0.28 || !active)) this.trail.shift();
    for (const tr of this.trail) {
      const a = (1 - tr.t / 0.28) * 0.26;
      this.artist.draw(this.ctx, tr.j, OUTFITS.street, this.light, { alpha: a, flat: accent });
    }
  }

  private drawRunner(j: Joints, look: Look, accent: RGB): void {
    this.drawScarf(mix(accent, this.light.tint, this.light.tintAmt * 0.35));
    this.artist.draw(this.ctx, j, look, this.light, { scarf: accent, time: this.time });
  }

  // ───────────────────────────── drone ─────────────────────────────

  private drawGuard(game: Game, pal: Palette, dt: number): void {
    const gd = game.guard;
    if (!gd.active) return;
    const ctx = this.ctx;
    const cam = game.camera;
    const ts = dt * Math.max(0.25, game.timeScale);
    const override = gd.lunge > 0 ? (gd.lunge < 0.45 ? POSES.tackle : POSES.winded) : null;
    const pose = this.guardAnim.update(gd, this.time, ts, false, override);
    const j = (this.guardJ = solve(pose, gd.rx, gd.ry, this.guardJ ?? undefined, 1.04));
    const onScreen = gd.rx > cam.left - 2 && gd.rx < cam.right + 2;

    // flashlight beam: from the torch toward the runner, reaching into the frame even from off-screen
    const hf = j.fHand2;
    const ex = hf.o[0] + hf.x[0] * 0.24 + hf.y[0] * 0.05;
    const ey = hf.o[1] + hf.x[1] * 0.24 + hf.y[1] * 0.05;
    const tx = game.rx + 0.2;
    const ty = game.ry + 1.0;
    let dx = tx - ex;
    let dy = ty - ey;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const k = len > 1.6 && gd.lunge === 0 ? 1 - Math.exp(-10 * ts) : 0;
    this.beamDir = [this.beamDir[0] + (dx - this.beamDir[0]) * k, this.beamDir[1] + (dy - this.beamDir[1]) * k];
    const bl = Math.hypot(this.beamDir[0], this.beamDir[1]) || 1;
    const ux = this.beamDir[0] / bl;
    const uy = this.beamDir[1] / bl;
    const danger = gd.danger;
    const night = clamp(pal.windowOn * 1.6 + pal.stars * 0.4, 0, 1);
    const far = len + 5;
    const spread = 0.16;
    const nx = -uy;
    const ny = ux;
    const col = mix([255, 244, 214], pal.window, 0.25);
    const a = (0.05 + 0.2 * night) * (0.6 + 0.6 * danger);
    if (a > 0.01 && len < 30) {
      const g = ctx.createLinearGradient(ex, ey, ex + ux * far, ey + uy * far);
      g.addColorStop(0, css(col, a * 1.8));
      g.addColorStop(0.5, css(col, a));
      g.addColorStop(1, css(col, 0));
      ctx.save();
      if (night > 0.3) ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ex + nx * 0.04, ey + ny * 0.04);
      ctx.lineTo(ex + ux * far + nx * far * spread, ey + uy * far + ny * far * spread);
      ctx.lineTo(ex + ux * far - nx * far * spread, ey + uy * far - ny * far * spread);
      ctx.lineTo(ex - nx * 0.04, ey - ny * 0.04);
      ctx.closePath();
      ctx.fill();
      if (night > 0.2) {
        const pool = ctx.createRadialGradient(tx, ty, 0.1, tx, ty, 1.5);
        pool.addColorStop(0, css(col, a * 1.1));
        pool.addColorStop(1, css(col, 0));
        ctx.fillStyle = pool;
        ctx.fillRect(tx - 1.5, ty - 1.5, 3, 3);
      }
      ctx.restore();
    }
    if (!onScreen) return;
    this.artist.draw(ctx, j, GUARD, this.light, { flashlight: true, time: this.time });
    // torch lens glint
    ctx.fillStyle = css(col, 0.5 + 0.4 * night);
    ctx.beginPath();
    ctx.arc(ex, ey, 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Speech bubble over the guard ("Stop!", "Gotcha!"). */
  private drawShout(game: Game, pal: Palette, o: RenderOptions): void {
    const gd = game.guard;
    if (!gd.active || !o.shout || !this.guardJ) return;
    const age = gd.shoutAge;
    if (age > 1.8) return;
    const cam = game.camera;
    const ppm = this.h / cam.viewH;
    const head = this.guardJ.head;
    let x = (head[0] - cam.left) * ppm;
    const y = this.h / 2 - (head[1] + 0.45 - cam.y) * ppm;
    x = clamp(x, 70, this.w - 70);
    const text = o.shout(gd.shoutKind);
    const ctx = this.ctx;
    const pop = easeOutBack(Math.min(1, age / 0.25));
    const fade = 1 - clamp((age - 1.4) / 0.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.font = '800 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 22;
    const bh = 28;
    ctx.fillStyle = css(mix(pal.text, [255, 255, 255], 0.92));
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh, bw, bh, 9);
    ctx.moveTo(-6, -1);
    ctx.lineTo(0, 9);
    ctx.lineTo(7, -1);
    ctx.fill();
    ctx.fillStyle = css([200, 40, 36]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, -bh / 2 + 1);
    ctx.restore();
  }

  // ───────────────────────────── effects ─────────────────────────────

  private drawParticles(game: Game, pal: Palette, accent: RGB): void {
    const ctx = this.ctx;
    const dust = mix(pal.haze, WHITE, 0.25);
    for (const p of game.particles.list) {
      const k = p.life / p.max;
      switch (p.kind) {
        case 'dust':
          ctx.fillStyle = css(dust, 0.5 * k);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'spark':
          ctx.strokeStyle = css(mix(accent, WHITE, 0.4), k);
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          ctx.stroke();
          break;
        case 'shard':
          ctx.fillStyle = css(accent, k);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * k, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'feather':
          ctx.fillStyle = css(mix(pal.fg, pal.haze, 0.5), k);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size, -p.size * 0.3, p.size * 2, p.size * 0.6);
          ctx.restore();
          break;
        case 'ring':
          ctx.strokeStyle = css(dust, 0.6 * k);
          ctx.lineWidth = 0.04;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * (1.5 - k), p.size * (1.5 - k) * 0.25, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
      }
    }
  }

  private drawSpeedLines(game: Game, pal: Palette, dt: number, reduce: boolean): void {
    const ctx = this.ctx;
    const level = game.flowLevel;
    const want = game.mode === 'play' && game.player.alive && !reduce ? Math.max(0, level - 1) * 7 : 0;
    if (this.speedLines.length < want && Math.random() < dt * 40) {
      this.speedLines.push({ x: this.w + 20, y: Math.random() * this.h, len: 40 + Math.random() * 120, life: 1 });
    }
    const col = mix(pal.text, pal.skyBot, 0.2);
    ctx.lineWidth = 1;
    for (let i = this.speedLines.length - 1; i >= 0; i--) {
      const s = this.speedLines[i];
      s.x -= dt * this.w * 2.2;
      s.life -= dt * 1.2;
      if (s.x + s.len < 0 || s.life <= 0) {
        this.speedLines.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = css(col, 0.12 * s.life);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + s.len, s.y);
      ctx.stroke();
    }
  }

  private drawPopups(game: Game, pal: Palette, o: RenderOptions): void {
    const ctx = this.ctx;
    const cam = game.camera;
    const ppm = this.h / cam.viewH;
    const base = Math.round(clamp(this.h * 0.034, 12, 22));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const stackY = new Map<number, number>();
    for (let i = game.popups.length - 1; i >= 0; i--) {
      const p: Popup = game.popups[i];
      const k = p.t / 1.4;
      if (k >= 1) continue;
      const pop = easeOutBack(Math.min(1, p.t / 0.18));
      const alpha = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
      const sx = (p.x - cam.left) * ppm + cam.shakeX * ppm;
      let sy = this.h / 2 - (p.y - cam.y) * ppm - p.t * 26;
      const slot = Math.round(sx / 40);
      const used = stackY.get(slot) ?? 0;
      sy -= used;
      stackY.set(slot, used + base * 1.5);
      const neg = p.key === 'stumble' || p.key === 'hardland' || p.key === 'trickFail';
      const col = p.accent ? o.accent : neg ? mix(pal.text, [200, 60, 60], 0.5) : pal.text;
      let text = o.label(p.key);
      if (p.chain > 1) text += ` ×${p.chain}`;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = css(col);
      ctx.font = `700 ${Math.round(base * pop)}px "Avenir Next", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '2px';
      ctx.fillText(text, sx, sy);
      if (p.points > 0) {
        ctx.font = `500 ${Math.round(base * 0.7 * pop)}px "Avenir Next", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;
        ctx.fillText(`+${p.points}`, sx, sy + base * 0.95);
      }
    }
    ctx.globalAlpha = 1;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  }

  private drawVignette(game: Game, pal: Palette): void {
    const ctx = this.ctx;
    const { w, h } = this;
    if (!this.vignette) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(128, 128, 60, 128, 128, 182);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      this.vignette = c;
    }
    ctx.globalAlpha = 0.16 + 0.14 * pal.stars;
    ctx.drawImage(this.vignette, 0, 0, w, h);
    ctx.globalAlpha = 1;

    const danger = game.guard.danger;
    if (danger > 0.01 && game.player.alive) {
      const pulse = 0.65 + 0.35 * Math.sin(this.time * (5 + danger * 7));
      const g = ctx.createLinearGradient(0, 0, w * 0.35, 0);
      g.addColorStop(0, css([230, 40, 40], 0.42 * danger * pulse));
      g.addColorStop(1, css([230, 40, 40], 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w * 0.35, h);
    }
    // off-screen guard marker
    const c = game.guard;
    if (c.active && game.player.alive && c.rx < game.camera.left + 0.3) {
      const ppm = h / game.camera.viewH;
      const y = clamp(h / 2 - (c.ry + 1.2 - game.camera.y) * ppm, 30, h - 30);
      const a = 0.5 + 0.5 * danger;
      ctx.fillStyle = css([255, 80, 70], a * (0.7 + 0.3 * Math.sin(this.time * 8)));
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(22, y - 9);
      ctx.lineTo(22, y + 9);
      ctx.closePath();
      ctx.fill();
    }

    if (this.flash > 0.005) {
      ctx.fillStyle = css(this.flashColor, this.flash);
      ctx.fillRect(0, 0, w, h);
      this.flash *= 0.9;
    }
  }
}

/** Light for characters: tint toward the scene silhouette, rim from the sun / moon position on screen. */
export function sceneLight(pal: Palette, w: number, h: number): Light {
  const dx = 0.43 * (w / Math.max(1, h));
  const dy = 0.62 - pal.sunY;
  const len = Math.hypot(dx, dy) || 1;
  const night = pal.stars;
  return {
    dir: [dx / len, dy / len],
    rim: mix(mix(pal.sunGlow, pal.sun, 0.45), WHITE, 0.15),
    rimAmt: 0.42 + 0.22 * (1 - night),
    rimW: 0.017,
    tint: pal.fg,
    tintAmt: 0.3 + 0.24 * night,
    far: 0.2,
  };
}
