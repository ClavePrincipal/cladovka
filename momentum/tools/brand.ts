/**
 * Renders the app icon / splash artwork with the game's own rig and palette.
 * Open /tools/brand.html?kind=icon|foreground|background|splash&size=1024 in the dev server.
 */
import { css, hex, mix, type RGB } from '../src/core/math';
import { CharacterArtist, type Light } from '../src/render/character';
import { OUTFITS } from '../src/render/looks';
import { POSES, solve, type Pose } from '../src/render/rig';

const q = new URLSearchParams(location.search);
const kind = q.get('kind') ?? 'icon';
const size = Number(q.get('size') ?? 1024);
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = canvas.height = size;
const ctx = canvas.getContext('2d')!;

// the golden-hour palette of the game
const skyTop = hex('#4f5d8c');
const skyMid = hex('#a6a8c8');
const skyBot = hex('#f4c79d');
const sunGlow = hex('#ffb877');
const haze = hex('#cdb7bf');
const fg = hex('#0a0c14');
const accent = hex('#ff4a2a'); // the default scarf
const SUN = { x: 0.66, y: 0.6, r: 0.13 };

function rnd(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function background(): void {
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, css(skyTop));
  g.addColorStop(0.5, css(skyMid));
  g.addColorStop(0.82, css(skyBot));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // sun and its glow
  const sx = size * SUN.x;
  const sy = size * SUN.y;
  const r = size * SUN.r;
  const glow = ctx.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 4.5);
  glow.addColorStop(0, css(sunGlow, 0.75));
  glow.addColorStop(1, css(sunGlow, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = css(hex('#fff1cf'));
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // city layers, receding into the haze
  const layer = (base: number, depth: number, seed: number, minH: number, maxH: number, slot: number, lit: boolean): void => {
    const col = mix(mix(haze, skyMid, 0.35), mix(fg, skyTop, 0.3), depth);
    const r2 = rnd(seed);
    let x = -slot * 0.3;
    while (x < size) {
      const w = slot * (0.5 + r2() * 0.5);
      const h = size * (minH + (maxH - minH) * r2() * r2());
      ctx.fillStyle = css(col);
      ctx.fillRect(x, base - h, w, size);
      if (r2() < 0.35) ctx.fillRect(x + w * 0.45, base - h - size * 0.06, Math.max(2, size * 0.005), size * 0.06);
      if (lit) {
        ctx.fillStyle = css(mix(col, skyBot, 0.25));
        ctx.fillRect(x + w - Math.max(1, size * 0.004), base - h, Math.max(1, size * 0.004), h);
      }
      x += w + slot * 0.1 * r2();
    }
    // haze band over the layer's feet
    const hz = ctx.createLinearGradient(0, base - size * 0.12, 0, base);
    hz.addColorStop(0, css(haze, 0));
    hz.addColorStop(1, css(haze, 0.35 * (1 - depth)));
    ctx.fillStyle = hz;
    ctx.fillRect(0, base - size * 0.12, size, size * 0.12);
  };
  layer(size * 0.8, 0.3, 7, 0.12, 0.42, size * 0.1, false);
  layer(size * 0.88, 0.66, 3, 0.06, 0.26, size * 0.14, true);
  // near-black rooftops with a gap the runner is leaping over
  ctx.fillStyle = css(fg);
  ctx.fillRect(0, size * 0.83, size * 0.34, size);
  ctx.fillRect(size * 0.72, size * 0.86, size * 0.28, size);
  ctx.fillRect(size * 0.05, size * 0.83 - size * 0.05, size * 0.006, size * 0.05);
  ctx.fillRect(size * 0.05, size * 0.83 - size * 0.05, size * 0.2, size * 0.005);
  ctx.fillStyle = css(mix(fg, sunGlow, 0.55));
  ctx.fillRect(0, size * 0.83, size * 0.34, Math.max(1, size * 0.004));
  ctx.fillRect(size * 0.72, size * 0.86, size * 0.28, Math.max(1, size * 0.004));
}

/** The hooded runner, drawn by the game's own character artist, mid-leap with the scarf flying. */
function runner(cx: number, cy: number, scale: number): void {
  const pose: Pose = { ...POSES.jumpUp, torso: 0.42, chest: 0.08, head: -0.2, t1: 1.45, k1: 1.95, f1: -0.1, t2: -0.6, k2: 0.7, f2: -0.6, a1: 1.8, e1: 0.4, a2: -1.0, e2: 0.6, rot: 0, spin: 1 };
  const j = solve(pose, 0, 0);
  ctx.save();
  ctx.setTransform(scale, 0, 0, -scale, cx, cy);
  // scarf ribbon trailing back from the neck
  const nx = j.neck[0] - 0.04;
  const ny = j.neck[1] - 0.06;
  ctx.fillStyle = css(mix(accent, fg, 0.12));
  ctx.beginPath();
  ctx.moveTo(nx, ny + 0.06);
  ctx.bezierCurveTo(nx - 0.32, ny + 0.2, nx - 0.6, ny - 0.1, nx - 0.98, ny + 0.06);
  ctx.bezierCurveTo(nx - 0.62, ny - 0.18, nx - 0.3, ny + 0.0, nx, ny - 0.06);
  ctx.closePath();
  ctx.fill();
  const dx = SUN.x * size - cx;
  const dy = cy - SUN.y * size;
  const len = Math.hypot(dx, dy) || 1;
  const light: Light = {
    dir: [dx / len, dy / len],
    rim: mix(sunGlow, hex('#ffffff'), 0.35),
    rimAmt: 0.8,
    rimW: 0.022,
    tint: mix(fg, skyTop, 0.06),
    tintAmt: 0.86,
    far: 0.08,
  };
  new CharacterArtist().draw(ctx, j, OUTFITS.street, light, { scarf: accent });
  ctx.restore();
}

if (kind === 'icon') {
  background();
  runner(size * 0.47, size * 0.63, size * 0.26);
} else if (kind === 'background') {
  background();
} else if (kind === 'foreground') {
  ctx.clearRect(0, 0, size, size);
  runner(size * 0.5, size * 0.66, size * 0.19);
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
