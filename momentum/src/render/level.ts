import { clamp, css, mix, type RGB } from '../core/math';
import type { Game } from '../game/game';
import type { Palette } from './palette';
import { GOLD } from './zones';

const WHITE: RGB = [255, 255, 255];
const FONT = '"Avenir Next", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif';

/** A cut gem: four facets, light from the top right. Drawn in world space (y up). */
function gem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number, col: RGB): void {
  const sx = Math.max(0.18, Math.abs(Math.cos(spin)));
  const w = r * 0.72 * sx;
  const top: [number, number] = [x, y + r];
  const bot: [number, number] = [x, y - r];
  const L: [number, number] = [x - w, y + r * 0.12];
  const R: [number, number] = [x + w, y + r * 0.12];
  const front = Math.cos(spin) > 0;
  const facet = (a: [number, number], b: [number, number], c: [number, number], k: number): void => {
    ctx.fillStyle = css(mix(col, k > 0 ? WHITE : [90, 50, 0], Math.abs(k)));
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.fill();
  };
  facet(top, L, [x, y + r * 0.12], front ? 0.15 : -0.1);
  facet(top, R, [x, y + r * 0.12], front ? 0.45 : 0.2);
  facet(bot, L, [x, y + r * 0.12], -0.3);
  facet(bot, R, [x, y + r * 0.12], front ? -0.05 : -0.2);
}

/** The level's five bonuses: spinning gold gems with a halo; trick bonuses also wear a ring. */
export function drawBonuses(ctx: CanvasRenderingContext2D, game: Game, time: number, l: number, r: number): void {
  for (const b of game.world.bonuses) {
    if (b.x < l - 2 || b.x > r + 2) continue;
    const bob = Math.sin(time * 2.6 + b.idx) * 0.08;
    const x = b.x;
    const y = b.y + bob;
    if (b.taken) {
      const k = b.t / 0.6;
      if (k >= 1) continue;
      ctx.strokeStyle = css(GOLD, 1 - k);
      ctx.lineWidth = 0.08 * (1 - k) + 0.01;
      ctx.beginPath();
      ctx.arc(x, y, 0.3 + k * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1 - k;
      gem(ctx, x, y + k * 0.8, 0.34 * (1 + k * 0.5), time * 14, mix(GOLD, WHITE, 0.4));
      ctx.globalAlpha = 1;
      continue;
    }
    const halo = ctx.createRadialGradient(x, y, 0.05, x, y, 1.3);
    halo.addColorStop(0, css(GOLD, 0.5));
    halo.addColorStop(0.4, css(GOLD, 0.14));
    halo.addColorStop(1, css(GOLD, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - 1.3, y - 1.3, 2.6, 2.6);
    if (b.kind === 'trick') {
      ctx.strokeStyle = css(GOLD, 0.55 + 0.35 * Math.sin(time * 5));
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(x, y, 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    gem(ctx, x, y, 0.36, time * 2.2 + b.idx, GOLD);
    // glint
    const g = (time * 0.7 + b.idx * 0.37) % 1;
    if (g < 0.12) {
      const a = Math.sin((g / 0.12) * Math.PI);
      ctx.strokeStyle = css(WHITE, a);
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(x + 0.12 - 0.22, y + 0.2);
      ctx.lineTo(x + 0.12 + 0.22, y + 0.2);
      ctx.moveTo(x + 0.12, y + 0.2 - 0.22);
      ctx.lineTo(x + 0.12, y + 0.2 + 0.22);
      ctx.stroke();
    }
  }
}

/** Finish line: a column of light, two posts with a chequered banner, a chequered strip on the roof. */
export function drawFinish(ctx: CanvasRenderingContext2D, game: Game, pal: Palette, accent: RGB, time: number, l: number, r: number): void {
  const fx = game.world.finishX;
  if (fx === null || fx < l - 4 || fx > r + 4) return;
  const y = game.world.supportBelow(fx - 0.05, fx + 0.05, 99);
  if (!Number.isFinite(y)) return;
  const done = game.stats.cause === 'finish';
  const pulse = 0.85 + 0.15 * Math.sin(time * 3);

  // light column
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const H = 40;
  const col = mix(accent, WHITE, 0.45);
  const g = ctx.createLinearGradient(fx - 1.1, 0, fx + 1.1, 0);
  g.addColorStop(0, css(col, 0));
  g.addColorStop(0.5, css(col, (done ? 0.5 : 0.32) * pulse));
  g.addColorStop(1, css(col, 0));
  ctx.fillStyle = g;
  ctx.fillRect(fx - 1.1, y, 2.2, H);
  const core = ctx.createLinearGradient(0, y, 0, y + H);
  core.addColorStop(0, css(WHITE, 0.55 * pulse));
  core.addColorStop(1, css(WHITE, 0));
  ctx.fillStyle = core;
  ctx.fillRect(fx - 0.06, y, 0.12, H);
  ctx.restore();

  // chequered strip on the roof
  const sq = 0.2;
  for (let i = 0; i < 2; i++) {
    for (let j = -4; j < 4; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? css(WHITE, 0.9) : css(pal.fg);
      ctx.fillRect(fx + j * sq * 0.5 - 0.02, y - 0.001 + i * 0.05, sq * 0.5, 0.05);
    }
  }

  // posts and banner
  const postH = 3.1;
  ctx.fillStyle = css(mix(pal.fg, pal.skyMid, 0.12));
  ctx.fillRect(fx - 1.05, y, 0.12, postH);
  ctx.fillRect(fx + 0.93, y, 0.12, postH);
  const by = y + postH - 0.55;
  const cols = 10;
  const cw = 2.1 / cols;
  for (let row = 0; row < 2; row++) {
    for (let c = 0; c < cols; c++) {
      // the banner ripples a little
      const wave = Math.sin(time * 4 + c * 0.7) * 0.04;
      ctx.fillStyle = (row + c) % 2 === 0 ? css(WHITE, 0.92) : css(pal.fg);
      ctx.fillRect(fx - 1.05 + c * cw, by + row * 0.22 + wave, cw + 0.01, 0.22);
    }
  }
  // lamps on the posts
  for (const px of [fx - 0.99, fx + 0.99]) {
    const lg = ctx.createRadialGradient(px, y + postH + 0.05, 0, px, y + postH + 0.05, 0.7);
    lg.addColorStop(0, css(accent, 0.75 * pulse));
    lg.addColorStop(1, css(accent, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(px - 0.7, y + postH - 0.65, 1.4, 1.4);
  }
}

/** "FINISH" label hovering over the line (screen space), fading in as it comes into view. */
export function drawFinishLabel(ctx: CanvasRenderingContext2D, game: Game, h: number, text: string): void {
  const fx = game.world.finishX;
  if (fx === null) return;
  const cam = game.camera;
  const ppm = h / cam.viewH;
  const sx = (fx - cam.left) * ppm + cam.shakeX * ppm;
  if (sx < -100 || sx > ppm * cam.viewW + 100) return;
  const y = game.world.supportBelow(fx - 0.05, fx + 0.05, 99);
  if (!Number.isFinite(y)) return;
  const sy = h / 2 - (y + 4.1 - cam.y) * ppm;
  const size = Math.round(clamp(h * 0.036, 13, 24));
  ctx.save();
  ctx.font = `800 ${size}px ${FONT}`;
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(size * 0.3)}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = size * 0.5;
  ctx.fillStyle = '#fff';
  ctx.fillText(text, sx, sy);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  ctx.restore();
}
