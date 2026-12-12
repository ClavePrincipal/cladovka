/**
 * Renders the app icon / splash artwork with the game's own rig and palette.
 * Open /tools/brand.html?kind=icon|foreground|background|splash&size=1024 in the dev server.
 */
import { css, hex, mix, type RGB } from '../src/core/math';
import { POSES, solve, BONES, type Pose } from '../src/render/rig';

const q = new URLSearchParams(location.search);
const kind = q.get('kind') ?? 'icon';
const size = Number(q.get('size') ?? 1024);
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = canvas.height = size;
const ctx = canvas.getContext('2d')!;

const skyTop = hex('#2a1d4d');
const skyMid = hex('#b24f6c');
const skyBot = hex('#ffae69');
const haze = hex('#df7d61');
const fg = hex('#170f1b');
const accent = hex('#ff4a2a');

function background(): void {
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, css(skyTop));
  g.addColorStop(0.55, css(skyMid));
  g.addColorStop(0.86, css(skyBot));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // sun
  const sx = size * 0.7, sy = size * 0.6, r = size * 0.12;
  const glow = ctx.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 4);
  glow.addColorStop(0, css(hex('#ff874a'), 0.6));
  glow.addColorStop(1, css(hex('#ff874a'), 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = css(hex('#ffe7a6'));
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // two city layers
  const layer = (base: number, depth: number, seed: number, minH: number, maxH: number, slot: number): void => {
    ctx.fillStyle = css(mix(haze, fg, depth));
    let x = -slot * 0.3;
    let s = seed;
    const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    while (x < size) {
      const w = slot * (0.55 + rnd() * 0.45);
      const h = size * (minH + (maxH - minH) * rnd() * rnd());
      ctx.fillRect(x, base - h, w, size);
      if (rnd() < 0.3) ctx.fillRect(x + w * 0.45, base - h - size * 0.05, Math.max(2, size * 0.006), size * 0.05);
      x += w + slot * 0.08 * rnd();
    }
  };
  layer(size * 0.86, 0.22, 7, 0.08, 0.3, size * 0.13);
  layer(size * 0.92, 0.42, 3, 0.05, 0.2, size * 0.17);
  // rooftop with a gap the runner is leaping over
  ctx.fillStyle = css(fg);
  ctx.fillRect(0, size * 0.8, size * 0.36, size);
  ctx.fillRect(size * 0.7, size * 0.84, size * 0.3, size);
  ctx.fillStyle = css(mix(fg, skyBot, 0.4));
  ctx.fillRect(0, size * 0.8, size * 0.36, size * 0.006);
  ctx.fillRect(size * 0.7, size * 0.84, size * 0.3, size * 0.006);
}

function runner(cx: number, cy: number, scale: number): void {
  const pose: Pose = { ...POSES.jumpUp, torso: 0.38, t1: 1.35, k1: 1.9, t2: -0.55, k2: 0.75, a1: 1.75, e1: 0.45, a2: -1.05, e2: 0.55 };
  const j = solve(pose, 0, 0);
  const X = (p: [number, number]): number => cx + p[0] * scale;
  const Y = (p: [number, number]): number => cy - p[1] * scale;
  // scarf: a flowing ribbon behind the neck
  const n = j.neck;
  const nx = X(n) - 0.04 * scale, ny = Y(n) + 0.06 * scale;
  ctx.fillStyle = css(accent);
  ctx.beginPath();
  ctx.moveTo(nx, ny - 0.07 * scale);
  ctx.bezierCurveTo(nx - 0.35 * scale, ny - 0.2 * scale, nx - 0.6 * scale, ny + 0.12 * scale, nx - 1.0 * scale, ny - 0.02 * scale);
  ctx.bezierCurveTo(nx - 0.62 * scale, ny + 0.2 * scale, nx - 0.32 * scale, ny + 0.02 * scale, nx, ny + 0.07 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const limb = (pts: Array<[number, number]>, w: number, col: RGB): void => {
    ctx.strokeStyle = css(col);
    ctx.lineWidth = w * scale;
    ctx.beginPath();
    ctx.moveTo(X(pts[0]), Y(pts[0]));
    for (const p of pts.slice(1)) ctx.lineTo(X(p), Y(p));
    ctx.stroke();
  };
  const far = mix(fg, haze, 0.3);
  limb([j.shoulder, j.elbow2, j.hand2], 0.1, far);
  limb([j.hip, j.knee2, j.foot2], 0.14, far);
  limb([j.foot2, j.toe2], 0.09, far);
  limb([j.hip, j.chest], 0.24, fg);
  limb([j.chest, j.neck], 0.12, fg);
  ctx.fillStyle = css(fg);
  ctx.beginPath();
  ctx.arc(X(j.head), Y(j.head), BONES.head * scale, 0, Math.PI * 2);
  ctx.fill();
  limb([j.hip, j.knee1, j.foot1], 0.15, fg);
  limb([j.foot1, j.toe1], 0.1, fg);
  limb([j.shoulder, j.elbow1, j.hand1], 0.105, fg);
}

if (kind === 'icon') {
  background();
  runner(size * 0.47, size * 0.6, size * 0.27);
} else if (kind === 'background') {
  background();
} else if (kind === 'foreground') {
  ctx.clearRect(0, 0, size, size);
  runner(size * 0.48, size * 0.62, size * 0.2);
} else {
  ctx.fillStyle = '#0b0d14';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#e9edff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `200 ${Math.round(size * 0.045)}px "Avenir Next", "Helvetica Neue", Arial, sans-serif`;
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Math.round(size * 0.02)}px`;
  ctx.fillText('MOMENTUM', size / 2 + size * 0.01, size / 2);
  ctx.fillStyle = css(accent);
  ctx.fillRect(size / 2 - size * 0.03, size / 2 + size * 0.045, size * 0.06, Math.max(2, size * 0.004));
}
document.title = 'ready';
