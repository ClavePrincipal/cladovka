import { clamp, css, easeOutBack, mix, type RGB } from '../core/math';
import type { Game } from '../game/game';
import type { Grade, TrickId, ZoneKind } from '../game/tricks';
import type { Zone } from '../game/world';
import type { Palette } from './palette';

export const GOLD: RGB = [255, 204, 84];
const WHITE: RGB = [255, 255, 255];
const GREY: RGB = [150, 150, 158];

const FONT = '"Avenir Next", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif';

/** Size of the icon diamond (half diagonal, metres). */
const R = 0.46;
/** The closing ring meets this radius at the perfect moment. */
const TARGET = R * 1.32;

export interface CardLabels {
  trick: (id: TrickId) => string;
  grade: (g: Grade) => string;
}

/**
 * Signature-trick zones: a floating diamond with the category glyph, a ring that closes in step with the
 * runner and meets the target circle at the perfect moment, and a glowing strip on the roof under the window.
 * Drawn in world space (metres, y up).
 */
export function drawZones(ctx: CanvasRenderingContext2D, game: Game, pal: Palette, accent: RGB, time: number, l: number, r: number): void {
  const px = game.rx;
  for (const z of game.world.zones) {
    if (!z.trick || z.ix < l - 2 || z.ix > r + 2) continue;
    drawStrip(ctx, game, z, px, accent);
    drawIcon(ctx, z, px, pal, accent, time);
  }
}

function approach(z: Zone, px: number): number {
  // ring starts 6 m ahead of the perfect spot (≈0.7 s at run speed) and meets the target there
  const lead = Math.max(6, z.perfectX - z.x0 + 3.6);
  return (z.perfectX - px) / lead;
}

function drawStrip(ctx: CanvasRenderingContext2D, game: Game, z: Zone, px: number, accent: RGB): void {
  if (z.state !== 'idle') return;
  const k = approach(z, px);
  if (k > 1.6) return;
  const y = game.world.supportBelow(z.x0, z.x0 + 0.05, z.iy);
  if (!Number.isFinite(y)) return;
  const inside = px >= z.x0 && px <= z.x1;
  const a = clamp(1.6 - k, 0, 1) * (inside ? 0.95 : 0.55);
  const g = ctx.createLinearGradient(z.x0, 0, z.x1, 0);
  const pf = clamp((z.perfectX - z.x0) / (z.x1 - z.x0), 0.05, 0.95);
  g.addColorStop(0, css(accent, 0));
  g.addColorStop(Math.max(0, pf - 0.3), css(accent, a * 0.5));
  g.addColorStop(pf, css(GOLD, a));
  g.addColorStop(Math.min(1, pf + 0.3), css(accent, a * 0.5));
  g.addColorStop(1, css(accent, 0));
  ctx.fillStyle = g;
  ctx.fillRect(z.x0, y + 0.005, z.x1 - z.x0, 0.05);
  // soft light rising from the strip
  const glow = ctx.createLinearGradient(0, y, 0, y + 0.9);
  glow.addColorStop(0, css(accent, a * 0.16));
  glow.addColorStop(1, css(accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(z.x0 + (z.x1 - z.x0) * 0.1, y, (z.x1 - z.x0) * 0.8, 0.9);
  // perfect tick
  ctx.fillStyle = css(GOLD, a);
  ctx.fillRect(z.perfectX - 0.03, y, 0.06, 0.16);
}

function drawIcon(ctx: CanvasRenderingContext2D, z: Zone, px: number, pal: Palette, accent: RGB, time: number): void {
  const bob = Math.sin(time * 2.2 + z.ix) * 0.05;
  const x = z.ix;
  const y = z.iy + bob;

  if (z.state === 'hit') {
    drawBurst(ctx, x, y, z.t, z.grade === 'perfect' ? GOLD : accent, accent);
    return;
  }
  if (z.state === 'miss') {
    const k = z.t / 0.7;
    if (k >= 1) return;
    ctx.globalAlpha = 1 - k;
    diamond(ctx, x, y - k * 0.4, R * (1 - 0.25 * k), mix(pal.fg, GREY, 0.4), GREY, 0.035);
    glyph(ctx, z.kind, x, y - k * 0.4, R * 0.62 * (1 - 0.25 * k), GREY);
    ctx.globalAlpha = 1;
    return;
  }

  const k = approach(z, px);
  const inside = px >= z.x0 && px <= z.x1;
  const perfect = Math.abs(px - z.perfectX) <= 0.38;
  const col = perfect ? GOLD : accent;
  const live = clamp(2.4 - k, 0, 1); // fades in from far away

  // halo
  const haloA = (inside ? 0.55 : 0.22 + 0.08 * Math.sin(time * 4)) * live;
  const halo = ctx.createRadialGradient(x, y, R * 0.3, x, y, R * 3.2);
  halo.addColorStop(0, css(col, haloA));
  halo.addColorStop(1, css(col, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(x - R * 3.2, y - R * 3.2, R * 6.4, R * 6.4);

  ctx.globalAlpha = live;
  // target circle
  ctx.strokeStyle = css(WHITE, 0.35 + (perfect ? 0.5 : 0));
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.arc(x, y, TARGET, 0, Math.PI * 2);
  ctx.stroke();

  // closing ring
  if (k < 1.5 && k > -0.5) {
    const rr = k >= 0 ? TARGET + k * R * 3.6 : TARGET * (1 + k * 0.8);
    const ra = k >= 0 ? clamp((1.5 - k) / 0.5, 0, 1) : clamp(1 + k * 2, 0, 1);
    ctx.strokeStyle = css(col, ra);
    ctx.lineWidth = perfect ? 0.07 : 0.045;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.05, rr), 0, Math.PI * 2);
    ctx.stroke();
  }

  // diamond + glyph
  const pulse = inside ? 1 + 0.06 * Math.sin(time * 18) : 1;
  const fill = mix(pal.fg, [0, 0, 0], 0.25);
  diamond(ctx, x, y, R * pulse, fill, col, inside ? 0.055 : 0.04);
  glyph(ctx, z.kind, x, y, R * 0.62 * pulse, inside ? col : WHITE);
  ctx.globalAlpha = 1;
}

function drawBurst(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, col: RGB, accent: RGB): void {
  const k = t / 0.65;
  if (k >= 1) return;
  const e = 1 - (1 - k) * (1 - k);
  // shockwave
  ctx.strokeStyle = css(col, 1 - k);
  ctx.lineWidth = 0.09 * (1 - k) + 0.01;
  ctx.beginPath();
  ctx.arc(x, y, TARGET + e * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  // rays
  ctx.strokeStyle = css(mix(col, WHITE, 0.4), (1 - k) * 0.9);
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r0 = R * 0.9 + e * 0.8;
    const r1 = r0 + 0.35 * (1 - k);
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
  }
  ctx.stroke();
  // the icon pops and dissolves
  ctx.globalAlpha = Math.max(0, 1 - k * 1.6);
  const s = R * easeOutBack(Math.min(1, 0.6 + k * 2)) * (1 + k * 0.6);
  diamond(ctx, x, y, s, mix(col, WHITE, 0.55), accent, 0.04);
  ctx.globalAlpha = 1;
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: RGB, stroke: RGB, lw: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y - r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = css(fill, 0.88);
  ctx.fill();
  ctx.strokeStyle = css(stroke);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // glassy top facet
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y + r * 0.2);
  ctx.lineTo(x, y + r * 0.82);
  ctx.lineTo(x + r * 0.62, y + r * 0.2);
  ctx.closePath();
  ctx.fillStyle = css(WHITE, 0.07);
  ctx.fill();
}

/** Category pictograms, drawn in a y-up box of half-size s. */
function glyph(ctx: CanvasRenderingContext2D, kind: ZoneKind, x: number, y: number, s: number, col: RGB): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = css(col);
  ctx.fillStyle = css(col);
  ctx.lineWidth = 0.19;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (kind) {
    case 'air':
      // a flip: circular arrow
      ctx.arc(0, -0.05, 0.52, Math.PI * 0.95, Math.PI * 2.55, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.66, 0.2);
      ctx.lineTo(-0.5, -0.12);
      ctx.lineTo(-0.2, 0.08);
      ctx.stroke();
      break;
    case 'vault':
      // a body arcing over a block
      ctx.rect(-0.38, -0.7, 0.76, 0.42);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-0.72, -0.1);
      ctx.quadraticCurveTo(0, 0.95, 0.72, -0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.42, -0.06);
      ctx.lineTo(0.74, -0.12);
      ctx.lineTo(0.78, 0.22);
      ctx.stroke();
      break;
    case 'slide':
      // under a bar
      ctx.moveTo(-0.7, 0.42);
      ctx.lineTo(0.7, 0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.72, -0.42);
      ctx.lineTo(0.5, -0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.22, -0.18);
      ctx.lineTo(0.62, -0.42);
      ctx.lineTo(0.22, -0.66);
      ctx.stroke();
      break;
    case 'climb':
      // up the wall
      ctx.moveTo(0.62, -0.78);
      ctx.lineTo(0.62, 0.78);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.5, -0.1);
      ctx.lineTo(-0.1, 0.32);
      ctx.lineTo(0.3, -0.1);
      ctx.moveTo(-0.5, -0.55);
      ctx.lineTo(-0.1, -0.13);
      ctx.lineTo(0.3, -0.55);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

/** Screen-space name card: slides in with the trick, shows the grade, then the points. */
export function drawTrickCard(ctx: CanvasRenderingContext2D, w: number, h: number, game: Game, pal: Palette, accent: RGB, labels: CardLabels): void {
  const c = game.trickCard;
  if (!c) return;
  const perfect = c.grade === 'perfect';
  const col = perfect ? GOLD : accent;
  // in: 0..0.28 s from the start; out: last 0.35 s of the 1.6 s after it lands
  const tin = c.done ? 1 : clamp(c.t / 0.28, 0, 1);
  const out = c.done ? clamp((c.t - 1.25) / 0.35, 0, 1) : 0;
  const slide = (1 - easeOutBack(tin)) * -w * 0.25 + out * w * 0.18;
  const alpha = tin * (1 - out);
  if (alpha <= 0.01) return;

  const size = Math.round(clamp(Math.min(w, h * 1.4) * 0.058, 22, 44));
  const cx = w / 2 + slide;
  const cy = h * 0.27;
  const name = labels.trick(c.id).toUpperCase();
  const grade = labels.grade(c.grade).toUpperCase();
  const ls = ctx as CanvasRenderingContext2D & { letterSpacing?: string };

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // skewed band behind the name
  ctx.font = `800 italic ${size}px ${FONT}`;
  ls.letterSpacing = `${Math.round(size * 0.06)}px`;
  const tw = ctx.measureText(name).width;
  const bw = tw + size * 1.6;
  const bh = size * 1.45;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.transform(1, 0, -0.22, 1, 0, 0);
  const band = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  band.addColorStop(0, css(pal.fg, 0));
  band.addColorStop(0.18, css(mix(pal.fg, [0, 0, 0], 0.45), 0.8));
  band.addColorStop(0.82, css(mix(pal.fg, [0, 0, 0], 0.45), 0.8));
  band.addColorStop(1, css(pal.fg, 0));
  ctx.fillStyle = band;
  ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
  // accent underline that wipes across
  const wipe = clamp(c.done ? 1 : c.t / 0.45, 0, 1);
  ctx.fillStyle = css(col);
  ctx.fillRect(-tw / 2, bh / 2 - size * 0.12, tw * wipe, size * 0.08);
  ctx.restore();

  // name with a coloured offset shadow
  ctx.fillStyle = css(col, 0.85);
  ctx.fillText(name, cx + size * 0.05, cy + size * 0.06);
  ctx.fillStyle = css(WHITE);
  ctx.fillText(name, cx, cy);

  // grade and points sit on the sky: give them a soft dark halo
  ctx.shadowColor = css(mix(pal.fg, [0, 0, 0], 0.5), 0.75);
  ctx.shadowBlur = size * 0.35;
  // grade above
  ctx.font = `700 ${Math.round(size * 0.4)}px ${FONT}`;
  ls.letterSpacing = `${Math.round(size * 0.14)}px`;
  ctx.fillStyle = css(col);
  ctx.fillText(perfect ? `◆ ${grade} ◆` : grade, cx, cy - bh * 0.72);

  // points below, popping in when the trick lands
  if (c.done && c.points > 0) {
    const pop = easeOutBack(clamp(c.t / 0.22, 0, 1));
    const shown = Math.round(c.points * clamp(c.t / 0.35, 0, 1));
    ctx.font = `700 ${Math.round(size * 0.62 * pop)}px ${FONT}`;
    ls.letterSpacing = '1px';
    ctx.fillStyle = css(perfect ? GOLD : WHITE);
    ctx.fillText(`+${shown}`, cx, cy + bh * 0.85);
  }
  ls.letterSpacing = '0px';
  ctx.restore();
}
