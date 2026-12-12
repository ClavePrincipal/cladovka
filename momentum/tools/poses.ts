/**
 * Dev sheet: outfits and every animation, drawn with the real character renderer.
 * /tools/poses.html?sheet=outfits|run|clips|states&phase=0..3&scale=…
 */
import { css } from '../src/core/math';
import { CharacterArtist } from '../src/render/character';
import { CLIPS } from '../src/render/clips';
import { GUARD, OUTFITS, type OutfitId } from '../src/render/looks';
import { paletteAt, PHASE_LENGTH } from '../src/render/palette';
import { sceneLight } from '../src/render/renderer';
import { P, POSES, runPose, solve, type Pose } from '../src/render/rig';
import { TRICKS } from '../src/game/tricks';

const q = new URLSearchParams(location.search);
const sheet = q.get('sheet') ?? 'outfits';
const phase = Number(q.get('phase') ?? 2);
const pal = paletteAt(10, phase);
void PHASE_LENGTH;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const W = Number(q.get('w') ?? 1600);
const H = Number(q.get('h') ?? 900);
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d')!;
const g = ctx.createLinearGradient(0, 0, 0, H);
g.addColorStop(0, css(pal.skyTop));
g.addColorStop(0.6, css(pal.skyMid));
g.addColorStop(1, css(pal.skyBot));
ctx.fillStyle = g;
ctx.fillRect(0, 0, W, H);
const light = sceneLight(pal, 16, 9);
const artist = new CharacterArtist();

function drawAt(pose: Pose, px: number, py: number, ppm: number, look = OUTFITS.street, scarf = true, label = ''): void {
  ctx.setTransform(ppm, 0, 0, -ppm, px, py);
  ctx.fillStyle = css(pal.fg);
  ctx.fillRect(-0.7, -0.2, 1.4, 0.2);
  const j = solve(pose, 0, 0);
  artist.draw(ctx, j, look, light, { scarf: scarf ? [255, 74, 42] : null, flashlight: look === GUARD });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (label) {
    ctx.fillStyle = css(pal.text);
    ctx.font = '13px sans-serif';
    ctx.fillText(label, px - 40, py + 22);
  }
}

if (sheet === 'outfits') {
  const ids = Object.keys(OUTFITS) as OutfitId[];
  const ppm = 170;
  ids.forEach((id, i) => {
    const x = 110 + (i % 5) * 300;
    const y = 400 + Math.floor(i / 5) * 420;
    drawAt(i % 2 ? runPose(0.2 + i * 0.13, 1) : POSES.idle, x, y, ppm, OUTFITS[id], true, id);
  });
  drawAt(runPose(0.6, 1), 110 + 3 * 300, 820, ppm, GUARD, false, 'guard');
  drawAt(POSES.idle, 110 + 4 * 300, 820, ppm, GUARD, false, 'guard idle');
} else if (sheet === 'run') {
  const ppm = 120;
  for (let i = 0; i < 10; i++) drawAt(runPose(i / 10, 1), 90 + i * 150, 330, ppm, OUTFITS.street, true, `run ${i / 10}`);
  for (let i = 0; i < 10; i++) drawAt(runPose(i / 10, 1), 90 + i * 150, 760, ppm, GUARD, false, `guard ${i / 10}`);
} else if (sheet === 'states') {
  const names = Object.keys(POSES) as Array<keyof typeof POSES>;
  const ppm = 95;
  names.forEach((n, i) => drawAt(POSES[n], 80 + (i % 11) * 140, 300 + Math.floor(i / 11) * 330, ppm, OUTFITS.street, true, n));
} else {
  // clips: one row per trick, 9 frames; 4 tricks per page
  const page = Number(q.get('page') ?? 0);
  const ppm = 78;
  const frames = 9;
  const out = P();
  TRICKS.slice(page * 4, page * 4 + 4).forEach((t, r) => {
    for (let f = 0; f < frames; f++) {
      const c = f / (frames - 1);
      CLIPS[t.id].sample(c, out);
      drawAt({ ...out }, 100 + f * 172, 185 + r * 225, ppm, OUTFITS.street, true, f === 0 ? t.id : c.toFixed(2));
    }
  });
}
