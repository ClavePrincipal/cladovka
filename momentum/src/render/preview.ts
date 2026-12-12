import { RNG, mix, smoothstep, type RGB } from '../core/math';
import { Camera } from '../game/camera';
import { TRICK_BY_ID, type TrickId, type ZoneKind } from '../game/tricks';
import { World, type DecorKind } from '../game/world';
import { Background } from './background';
import { CharacterArtist, type Look } from './character';
import { sampleClip } from './clips';
import { paletteAt } from './palette';
import { sceneLight } from './renderer';
import { P, blendInto, runPose, solve, type Joints, type Pose } from './rig';
import { RooftopArtist } from './rooftops';
import { ScarfSim } from './scarf';

/** What the shop's showcase plays: a signature trick on its obstacle, or just the runner running. */
export type PreviewSubject = { kind: 'trick'; id: TrickId } | { kind: 'run' };

const VX = 5.6; // m/s
const RUN_IN = 0.65; // s of running before the trick
const RUN_OUT = 0.75;
const SLOWMO = 0.62; // the showcase plays slightly slowed down
const STRIDE = 3.6;
const BASE = 6; // roof height, as in the game, so the backdrop frames the same way
const CLIMB_H = 2.3;
const LOOPS = 40;

const DUR: Record<ZoneKind | 'run', number> = { air: 1.05, vault: 0.85, slide: 1.0, climb: 1.05, run: 1.2 };

/** Path of the body's root through one trick, u in 0..1 (local metres from the take-off point). */
function path(kind: ZoneKind | 'run', u: number): [number, number] {
  const D = DUR[kind];
  switch (kind) {
    case 'air':
      return [VX * D * u, 4 * 1.45 * u * (1 - u)];
    case 'vault':
      return [VX * D * u, 1.02 * smoothstep((u - 0.1) / 0.24) * (1 - smoothstep((u - 0.7) / 0.22))];
    case 'slide':
      return [VX * 0.85 * D * u, 0];
    case 'climb': {
      const reach = VX * D * 0.25;
      const x = u < 0.25 ? VX * D * u : u < 0.75 ? reach + ((u - 0.25) / 0.5) * 0.7 : reach + 0.7 + VX * D * (u - 0.75);
      return [x, CLIMB_H * smoothstep((u - 0.25) / 0.5)];
    }
    default:
      return [VX * D * u, 0];
  }
}

/**
 * The shop's showcase: a tiny endless rooftop course built from the game's own pieces (backdrop,
 * roofs, props, rig, scarf), looping one obstacle per pass so a trick can be watched before buying.
 */
export class Preview {
  private ctx: CanvasRenderingContext2D;
  private bg = new Background();
  private roofs = new RooftopArtist();
  private artist = new CharacterArtist();
  private scarf = new ScarfSim();
  private world = new World();
  private cam = new Camera();
  private pal = paletteAt(0, 2);
  private pose: Pose = P();
  private tmpA: Pose = P();
  private tmpB: Pose = P();
  private joints: Joints | null = null;
  private subject: PreviewSubject = { kind: 'run' };
  private zone: ZoneKind | 'run' = 'run';
  private t = 0;
  private time = 0;
  private loopLen = 1;
  private loopDX = 1;
  private loopDY = 0;
  private camY = BASE + 1.4;
  private w = 0;
  private h = 0;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.set(this.subject);
  }

  set(s: PreviewSubject): void {
    const same = s.kind === this.subject.kind && (s.kind === 'run' || (this.subject.kind === 'trick' && this.subject.id === s.id));
    this.subject = s;
    if (same && this.world.buildings.length) return;
    this.zone = s.kind === 'trick' ? TRICK_BY_ID[s.id].zone : 'run';
    this.t = 0;
    this.scarf.reset();
    this.build();
  }

  /** Lay out LOOPS passes: roof, the obstacle for the zone, a few roof props. */
  private build(): void {
    const k = this.zone;
    const w = this.world;
    w.reset();
    const T = VX * RUN_IN;
    const [endX] = path(k, 1);
    this.loopDX = T + endX + VX * RUN_OUT;
    this.loopDY = k === 'climb' ? CLIMB_H : 0;
    this.loopLen = RUN_IN + DUR[k] + RUN_OUT;
    const rng = new RNG(7 + k.length);
    const gapA = T + 0.75;
    const gapB = T + endX - 0.75;
    const wall = T + path('climb', 0.25)[0] + 0.32;
    let from = -40;
    for (let i = 0; i < LOOPS; i++) {
      const X = i * this.loopDX;
      const top = BASE + i * this.loopDY;
      if (k === 'air') {
        w.buildings.push({ x0: from, x1: X + gapA, top, seed: rng.int(0, 1e6) });
        from = X + gapB;
      } else if (k === 'climb') {
        w.buildings.push({ x0: from, x1: X + wall, top, seed: rng.int(0, 1e6) });
        from = X + wall;
      } else if (i === 0) {
        w.buildings.push({ x0: from, x1: LOOPS * this.loopDX + 40, top, seed: rng.int(0, 1e6) });
      }
      if (k === 'vault') {
        w.obstacles.push({ kind: 'box', x0: X + T + path(k, 0.35)[0], x1: X + T + path(k, 0.7)[0], y0: top, y1: top + 1.0, seed: rng.int(0, 1e6), cleared: false });
      } else if (k === 'slide') {
        const y0 = top + 1.06;
        w.obstacles.push({ kind: 'bar', x0: X + T + path(k, 0.36)[0], x1: X + T + path(k, 0.64)[0], y0, y1: y0 + 2.6, seed: rng.int(0, 1e6), cleared: false });
      }
      // a prop or two on the run-up, clear of the obstacle
      const props: Array<[DecorKind, number, number]> = [
        ['antenna', 0.6, rng.range(2.6, 4.5)],
        ['vents', rng.range(0.9, 1.6), rng.range(0.5, 0.8)],
        ['dish', rng.range(0.9, 1.2), rng.range(1.1, 1.5)],
        ['ac', rng.range(1.2, 2), rng.range(0.8, 1)],
        ['tank', rng.range(1.8, 2.3), rng.range(3.2, 4)],
        ['stairhouse', rng.range(2, 2.6), rng.range(2.4, 2.8)],
      ];
      const [kind, dw, dh] = props[rng.int(0, props.length - 1)];
      const px = X + rng.range(0.2, Math.max(0.3, T - dw - 0.6));
      w.decor.push({ kind, x: px, y: top, w: dw, h: dh, seed: rng.int(0, 1e6) });
      if (rng.chance(0.6)) w.decor.push({ kind: 'rail', x: X, y: top, w: T - 0.4, h: 0.9, seed: rng.int(0, 1e6) });
    }
    if (k === 'air' || k === 'climb') w.buildings.push({ x0: from, x1: from + 200, top: BASE + LOOPS * this.loopDY, seed: 1 });
  }

  /** Root position and pose at showcase time t. */
  private sample(t: number, out: Pose): [number, number] {
    const k = this.zone;
    const i = Math.floor(t / this.loopLen);
    const tau = t - i * this.loopLen;
    const X = i * this.loopDX;
    const Y = BASE + i * this.loopDY;
    const T = VX * RUN_IN;
    const D = DUR[k];
    const run = (x: number, amp = 1): Pose => runPose(x / STRIDE, amp, this.tmpA);
    if (tau < RUN_IN || k === 'run') {
      const x = VX * tau;
      runPose((X + x) / STRIDE, 1, out);
      // ease into the trick's first key over the last few frames
      if (k !== 'run' && this.subject.kind === 'trick' && tau > RUN_IN - 0.08) {
        sampleClip(this.subject.id, 0, this.tmpB);
        blendInto(out, out, this.tmpB, smoothstep((tau - (RUN_IN - 0.08)) / 0.08));
      }
      return [X + x, Y];
    }
    const [ex, ey] = path(k, 1);
    if (tau < RUN_IN + D) {
      const u = (tau - RUN_IN) / D;
      const [px, py] = path(k, u);
      if (this.subject.kind === 'trick') sampleClip(this.subject.id, u, out);
      return [X + T + px, Y + py];
    }
    // run out of the landing into the stride
    const s = tau - RUN_IN - D;
    const x = T + ex + VX * s;
    if (this.subject.kind === 'trick') sampleClip(this.subject.id, 1, this.tmpB);
    // a flip ends a whole turn round: unwind it so the blend into the stride doesn't spin back
    this.tmpB.rot = Math.atan2(Math.sin(this.tmpB.rot), Math.cos(this.tmpB.rot));
    blendInto(out, this.tmpB, run(X + x, 1), smoothstep(s / 0.22));
    return [X + x, Y + ey];
  }

  frame(dt: number, look: Look, scarf: RGB): void {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w < 2 || h < 2) return;
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const gdt = Math.min(dt, 0.05) * SLOWMO;
    this.t += gdt;
    this.time += dt;
    if (this.t >= this.loopLen * (LOOPS - 2)) {
      this.t = 0;
      this.scarf.reset();
    }
    const [x, y] = this.sample(this.t, this.pose);

    const ctx = this.ctx;
    const cam = this.cam;
    cam.aspect = w / h;
    cam.viewH = 4.7;
    cam.x = x + cam.viewW * 0.1;
    // frame the roof under the runner (not the runner): jumps rise in the frame, climbs lift it
    const loopBase = BASE + Math.floor(this.t / this.loopLen) * this.loopDY;
    const under = this.world.buildingAt(x);
    const wantY = (under && under.top <= y + 0.05 ? under.top : loopBase) + 1.3;
    this.camY += (wantY - this.camY) * (1 - Math.exp(-4 * dt));
    if (Math.abs(wantY - this.camY) > 6) this.camY = wantY;
    cam.y = this.camY;
    const ppm = h / cam.viewH;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.bg.draw(ctx, w, h, cam, this.pal, this.time, true, dpr);
    ctx.setTransform(dpr * ppm, 0, 0, -dpr * ppm, dpr * (-cam.left * ppm), dpr * (h / 2 + cam.y * ppm));
    const l = cam.left - 2;
    const r = cam.right + 2;
    const pal = this.pal;
    this.roofs.begin(ctx, this.time);
    this.roofs.decor(this.world, pal, l, r);
    this.roofs.buildings(this.world, pal, l, r, cam.y - cam.viewH / 2 - 1);
    this.roofs.obstacles(this.world, pal, l, r);

    // studio light: the same sun as the game, but the outfit's colours stay readable
    const light = sceneLight(pal, w, h);
    light.tintAmt = 0.5;
    light.rimAmt = 0.75;
    this.joints = solve(this.pose, x, y, this.joints ?? undefined);
    this.scarf.update(this.joints, gdt, this.time, 11);
    this.scarf.draw(ctx, mix(scarf, light.tint, 0.18));
    this.artist.draw(ctx, this.joints, look, light, { scarf, time: this.time });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
