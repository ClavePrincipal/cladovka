import { css, mix, type RGB } from '../core/math';
import type { Frame, Joints, V2 } from './rig';

/**
 * Draws a full character (not a stick figure) over the rig: volumetric limbs with muscle profiles,
 * clothing with cuffs and hems, shoes with soles, a face in profile, hair and headwear.
 * Lighting is a tint toward the scene's silhouette colour plus a rim light on the side facing the sun.
 */

export type Headwear = 'none' | 'cap' | 'beanie' | 'guard' | 'band' | 'hood';

export interface Look {
  top: RGB;
  topTrim: RGB;
  pants: RGB;
  pantsTrim: RGB;
  shoes: RGB;
  sole: RGB;
  skin: RGB;
  hair: RGB;
  /** hood hanging at the back of the neck */
  hood: boolean;
  headwear: Headwear;
  headwearColor: RGB;
  /** sleeve / trouser side stripe */
  stripe: RGB | null;
  /** reflective strips across the torso (guard vest) */
  vest: RGB | null;
  belt: RGB | null;
  gloves: RGB | null;
  boots: boolean;
  /** body / clothing thickness */
  bulk: number;
  hairStyle: 'short' | 'messy' | 'tied';
}

export interface Light {
  /** unit vector toward the light */
  dir: V2;
  rim: RGB;
  /** rim strength 0..1 */
  rimAmt: number;
  /** rim width in metres */
  rimW: number;
  /** silhouette colour of the scene and how far toward it everything is pulled */
  tint: RGB;
  tintAmt: number;
  /** additional pull for the far-side limbs */
  far: number;
}

export interface DrawOpts {
  alpha?: number;
  /** draw as a flat single-colour silhouette (afterimages, icons) */
  flat?: RGB | null;
  scarf?: RGB | null;
  /** extra item held in the far hand */
  flashlight?: boolean;
  time?: number;
}

type Ctx = CanvasRenderingContext2D;

const lerpV = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * Closed outline around a polyline "bone chain" with per-point radii on each side (left/right of the
 * chain direction). Smooth quadratic sides, rounded caps.
 */
function tube(pts: V2[], rl: number[], rr: number[], round = true): Path2D {
  const n = pts.length;
  const L: V2[] = [];
  const R: V2[] = [];
  const dirs: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    dirs.push([dx, dy]);
    const nx = -dy;
    const ny = dx;
    L.push([pts[i][0] + nx * rl[i], pts[i][1] + ny * rl[i]]);
    R.push([pts[i][0] - nx * rr[i], pts[i][1] - ny * rr[i]]);
  }
  const path = new Path2D();
  path.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n - 1; i++) {
    const m = lerpV(L[i], L[i + 1], 0.5);
    path.quadraticCurveTo(L[i][0], L[i][1], m[0], m[1]);
  }
  path.lineTo(L[n - 1][0], L[n - 1][1]);
  // distal cap
  const de = dirs[n - 1];
  const re = round ? (rl[n - 1] + rr[n - 1]) * 0.5 * 1.25 : 0;
  path.bezierCurveTo(
    L[n - 1][0] + de[0] * re * 0.75,
    L[n - 1][1] + de[1] * re * 0.75,
    R[n - 1][0] + de[0] * re * 0.75,
    R[n - 1][1] + de[1] * re * 0.75,
    R[n - 1][0],
    R[n - 1][1],
  );
  for (let i = n - 2; i > 0; i--) {
    const m = lerpV(R[i], R[i - 1], 0.5);
    path.quadraticCurveTo(R[i][0], R[i][1], m[0], m[1]);
  }
  path.lineTo(R[0][0], R[0][1]);
  // proximal cap
  const d0 = dirs[0];
  const r0 = round ? (rl[0] + rr[0]) * 0.5 * 1.25 : 0;
  path.bezierCurveTo(R[0][0] - d0[0] * r0 * 0.75, R[0][1] - d0[1] * r0 * 0.75, L[0][0] - d0[0] * r0 * 0.75, L[0][1] - d0[1] * r0 * 0.75, L[0][0], L[0][1]);
  path.closePath();
  return path;
}

// Local-space shapes (built once).

function poly(points: number[], smooth = true): Path2D {
  const p = new Path2D();
  const n = points.length / 2;
  if (!smooth) {
    p.moveTo(points[0], points[1]);
    for (let i = 1; i < n; i++) p.lineTo(points[i * 2], points[i * 2 + 1]);
    p.closePath();
    return p;
  }
  // closed smooth curve through midpoints
  const mx = (i: number): number => (points[(i % n) * 2] + points[((i + 1) % n) * 2]) / 2;
  const my = (i: number): number => (points[(i % n) * 2 + 1] + points[((i + 1) % n) * 2 + 1]) / 2;
  p.moveTo(mx(0), my(0));
  for (let i = 1; i <= n; i++) p.quadraticCurveTo(points[(i % n) * 2], points[(i % n) * 2 + 1], mx(i), my(i));
  p.closePath();
  return p;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  return p;
}

const SHAPES = {
  skull: ellipse(-0.006, 0.004, 0.103, 0.113),
  face: poly(
    [0.0, 0.1, 0.07, 0.088, 0.1, 0.05, 0.103, 0.03, 0.098, 0.018, 0.128, -0.012, 0.118, -0.024, 0.104, -0.03, 0.108, -0.048, 0.1, -0.058, 0.1, -0.08, 0.085, -0.104, 0.045, -0.115, 0.0, -0.1, -0.03, -0.05],
    true,
  ),
  ear: ellipse(-0.018, -0.006, 0.019, 0.027, -0.15),
  eye: ellipse(0.082, 0.014, 0.0085, 0.0075),
  brow: poly([0.065, 0.034, 0.104, 0.04, 0.104, 0.032, 0.066, 0.027], false),
  hairShort: poly([-0.106, -0.07, -0.124, 0.01, -0.103, 0.093, -0.035, 0.132, 0.045, 0.128, 0.1, 0.098, 0.118, 0.064, 0.085, 0.07, 0.04, 0.074, 0.0, 0.058, -0.012, 0.02, -0.04, -0.03, -0.075, -0.065], true),
  hairMessy: poly(
    [-0.11, -0.068, -0.135, 0.0, -0.12, 0.07, -0.13, 0.11, -0.07, 0.125, -0.04, 0.16, 0.02, 0.138, 0.07, 0.15, 0.09, 0.115, 0.13, 0.1, 0.112, 0.07, 0.125, 0.05, 0.08, 0.062, 0.04, 0.07, 0.0, 0.055, -0.012, 0.018, -0.045, -0.03, -0.08, -0.064],
    true,
  ),
  hairTied: poly([-0.106, -0.04, -0.122, 0.02, -0.105, 0.095, -0.035, 0.132, 0.045, 0.128, 0.1, 0.098, 0.115, 0.06, 0.07, 0.072, 0.0, 0.06, -0.012, 0.02, -0.06, -0.02], true),
  bun: ellipse(-0.125, 0.07, 0.04, 0.035),
  cap: poly([-0.112, 0.02, -0.112, 0.08, -0.07, 0.135, 0.02, 0.15, 0.085, 0.125, 0.115, 0.075, 0.2, 0.06, 0.205, 0.045, 0.11, 0.042, 0.0, 0.045, -0.06, 0.03], false),
  capBand: poly([-0.112, 0.02, 0.11, 0.042, 0.112, 0.058, -0.112, 0.045], false),
  guardCap: poly([-0.115, 0.03, -0.118, 0.09, -0.09, 0.15, 0.0, 0.17, 0.08, 0.15, 0.115, 0.1, 0.21, 0.07, 0.212, 0.052, 0.112, 0.045, 0.0, 0.05, -0.08, 0.035], false),
  beanie: poly([-0.118, -0.005, -0.12, 0.07, -0.08, 0.135, 0.0, 0.158, 0.07, 0.14, 0.11, 0.09, 0.118, 0.05, 0.0, 0.04], true),
  band: poly([-0.118, 0.035, 0.112, 0.06, 0.112, 0.085, -0.115, 0.065], false),
  // hood worn up: a peaked crown, drapes onto the shoulders, the face shows through the opening
  hoodUp: poly(
    [0.088, 0.11, 0.035, 0.162, -0.05, 0.172, -0.13, 0.13, -0.165, 0.04, -0.16, -0.06, -0.125, -0.145, -0.06, -0.2, 0.03, -0.18, 0.062, -0.1, 0.07, -0.02, 0.074, 0.06],
    true,
  ),
  hoodEdge: poly([0.088, 0.11, 0.074, 0.06, 0.07, -0.02, 0.062, -0.1, 0.05, -0.1, 0.056, -0.02, 0.058, 0.06, 0.07, 0.105], true),
  // foot frame: origin ankle, x toward toes, sole at y = −0.08
  sneaker: poly([-0.07, -0.062, -0.074, -0.005, -0.045, 0.03, 0.005, 0.03, 0.06, 0.005, 0.14, -0.02, 0.19, -0.035, 0.208, -0.055, 0.2, -0.064], true),
  sneakerSole: poly([-0.082, -0.058, 0.212, -0.058, 0.222, -0.07, 0.205, -0.086, -0.062, -0.086, -0.082, -0.074], false),
  sneakerPanel: poly([0.0, -0.035, 0.07, -0.005, 0.12, -0.03, 0.04, -0.05], false),
  boot: poly([-0.072, -0.062, -0.078, 0.06, -0.04, 0.075, 0.03, 0.07, 0.06, 0.02, 0.15, -0.015, 0.2, -0.035, 0.212, -0.06, 0.2, -0.066], true),
  bootSole: poly([-0.085, -0.055, 0.216, -0.055, 0.226, -0.072, 0.205, -0.09, -0.068, -0.09, -0.086, -0.075], false),
  // hand frame: origin wrist, x along fingers, y thumb side
  fist: poly([0.0, 0.03, 0.04, 0.042, 0.085, 0.03, 0.098, 0.0, 0.085, -0.03, 0.035, -0.04, 0.0, -0.028], true),
  thumb: ellipse(0.045, 0.038, 0.03, 0.014, 0.35),
  flashlight: poly([0.02, 0.05, 0.03, 0.065, 0.2, 0.065, 0.22, 0.075, 0.24, 0.075, 0.24, 0.02, 0.22, 0.02, 0.2, 0.032, 0.03, 0.032], false),
};

/** Paths in the chest frame (origin = belly, y up the upper spine, x = front). */
const CHEST = {
  hood: poly([-0.05, 0.23, -0.125, 0.22, -0.165, 0.29, -0.14, 0.355, -0.075, 0.36, -0.03, 0.31], true),
  hoodInner: poly([-0.065, 0.255, -0.12, 0.25, -0.14, 0.3, -0.115, 0.335, -0.07, 0.33, -0.045, 0.3], true),
  collar: poly([-0.07, 0.22, 0.0, 0.3, 0.07, 0.22, 0.08, 0.245, 0.0, 0.33, -0.08, 0.245], true),
  scarfWrap: poly([-0.08, 0.24, 0.0, 0.29, 0.085, 0.24, 0.088, 0.29, 0.0, 0.34, -0.085, 0.3], true),
  scarfKnot: ellipse(0.075, 0.24, 0.035, 0.028, 0.3),
};

/** Paths in the torso frame (origin = hip, y up the lower spine, x = front). */
const TORSO = {
  pocket: poly([0.015, 0.03, 0.1, 0.03, 0.11, 0.12, 0.05, 0.15, 0.015, 0.14], false),
  pouch: poly([-0.135, -0.02, -0.08, -0.02, -0.08, 0.07, -0.135, 0.07], false),
};

export class CharacterArtist {
  private ctx!: Ctx;
  private light!: Light;
  private flat: RGB | null = null;
  private rimDX = 0;
  private rimDY = 0;

  draw(ctx: Ctx, j: Joints, look: Look, light: Light, o: DrawOpts = {}): void {
    this.ctx = ctx;
    this.light = light;
    this.flat = o.flat ?? null;
    const s = j.scale;
    this.rimDX = light.dir[0] * light.rimW * s;
    this.rimDY = light.dir[1] * light.rimW * s;
    const alpha = o.alpha ?? 1;
    ctx.globalAlpha = alpha;
    const side = j.facing >= 0 ? 1 : -1;
    const b = look.bulk * s;

    // ── far arm, far leg
    this.arm(j, 2, look, side, b, true, o.flashlight === true);
    this.leg(j, 2, look, side, b, true);
    this.leg(j, 1, look, side, b, false);

    // ── torso
    this.torso(j, look, side, b);

    // ── neck, scarf, head
    const neckBase = j.neck;
    const headLow = lerpV(j.neck, j.head, 0.55);
    this.fill(tube([lerpV(j.chest, j.neck, 0.3), neckBase, headLow], [0.05 * b, 0.046 * b, 0.044 * b], [0.05 * b, 0.046 * b, 0.044 * b]), this.tone(look.skin, false, 0.08));
    if (look.hood && !this.flat) this.local(CHEST.hood, j.fChest, this.tone(look.top, false, 0.06), true);
    if (look.hood && !this.flat) this.local(CHEST.hoodInner, j.fChest, this.tone(look.topTrim, false, 0.18), false);
    if (!look.hood && !this.flat) this.local(CHEST.collar, j.fChest, this.tone(look.topTrim, false), true);
    if (o.scarf) {
      this.local(CHEST.scarfWrap, j.fChest, this.flat ?? this.accent(o.scarf, 0.38), true);
      this.local(CHEST.scarfKnot, j.fChest, this.flat ?? this.accent(o.scarf, 0.3), true);
    }
    this.head(j, look);

    // ── near arm
    this.arm(j, 1, look, side, b, false, false);
    ctx.globalAlpha = 1;
  }

  // ───────────────────────────── parts ─────────────────────────────

  private leg(j: Joints, i: 1 | 2, look: Look, side: number, b: number, far: boolean): void {
    const hip = j.hip;
    const knee = i === 1 ? j.knee1 : j.knee2;
    const ankle = i === 1 ? j.ankle1 : j.ankle2;
    const foot = i === 1 ? j.fFoot1 : j.fFoot2;
    const pts: V2[] = [hip, lerpV(hip, knee, 0.42), knee, lerpV(knee, ankle, 0.32), lerpV(knee, ankle, 0.78), ankle];
    // [front, back]
    const prof: Array<[number, number]> = [
      [0.098, 0.118],
      [0.09, 0.092],
      [0.064, 0.066],
      [0.06, 0.074],
      [0.052, 0.058],
      [0.05, 0.052],
    ];
    const pants = this.tone(look.pants, far);
    this.fill(this.limb(pts, prof, side, b), pants, true);
    if (look.stripe && !this.flat) this.stroke([hip, knee, ankle], this.trim(look.stripe, far), 0.018 * b);
    // cuff
    if (!look.boots) {
      const c0 = lerpV(knee, ankle, 0.86);
      this.fill(this.limb([c0, ankle], [[0.054, 0.058], [0.053, 0.055]], side, b, false), this.trim(look.pantsTrim, far), true);
    }
    // shoe
    if (look.boots) {
      this.local(SHAPES.bootSole, foot, this.tone(look.sole, far), false);
      this.local(SHAPES.boot, foot, this.tone(look.shoes, far), true);
    } else {
      this.local(SHAPES.sneakerSole, foot, this.tone(look.sole, far, -0.05), false);
      this.local(SHAPES.sneaker, foot, this.tone(look.shoes, far), true);
      if (!this.flat) this.local(SHAPES.sneakerPanel, foot, this.trim(look.pantsTrim, far), false);
    }
  }

  private arm(j: Joints, i: 1 | 2, look: Look, side: number, b: number, far: boolean, flashlight: boolean): void {
    const sh = j.shoulder;
    const el = i === 1 ? j.elbow1 : j.elbow2;
    const wr = i === 1 ? j.wrist1 : j.wrist2;
    const hand = i === 1 ? j.fHand1 : j.fHand2;
    const pts: V2[] = [sh, lerpV(sh, el, 0.5), el, lerpV(el, wr, 0.45), wr];
    const prof: Array<[number, number]> = [
      [0.07, 0.074],
      [0.062, 0.064],
      [0.054, 0.054],
      [0.052, 0.05],
      [0.044, 0.044],
    ];
    if (flashlight && !this.flat) this.local(SHAPES.flashlight, hand, this.tone([40, 42, 48], far), false);
    this.fill(this.limb(pts, prof, side, b), this.tone(look.top, far), true);
    if (look.stripe && !this.flat) this.stroke([sh, el, wr], this.trim(look.stripe, far), 0.016 * b);
    const c0 = lerpV(el, wr, 0.84);
    this.fill(this.limb([c0, wr], [[0.047, 0.047], [0.046, 0.046]], side, b, false), this.trim(look.topTrim, far), true);
    const skin = look.gloves ?? look.skin;
    this.local(SHAPES.thumb, hand, this.tone(skin, far, 0.06), false);
    this.local(SHAPES.fist, hand, this.tone(skin, far), true);
  }

  private torso(j: Joints, look: Look, side: number, b: number): void {
    const hip = j.hip;
    const belly = j.belly;
    const chest = j.chest;
    const neck = j.neck;
    const hem = lerpV(hip, belly, -0.32);
    const hemTop = lerpV(hip, belly, -0.12);
    const pec = lerpV(belly, chest, 0.55);
    const g = look.bulk;
    // chain goes up the body: left of the chain is the back when facing right
    const pts: V2[] = [hem, hip, belly, pec, chest, neck];
    const front = [0.122, 0.124, 0.118 * g, 0.132, 0.118, 0.056];
    const back = [0.124, 0.122, 0.112, 0.12, 0.128, 0.066];
    const f = front.map((v) => v * b);
    const k = back.map((v) => v * b);
    const path = side > 0 ? tube(pts, k, f) : tube(pts, f, k);
    // hip / seat under the hem, so the legs join the body cleanly
    this.fill(tube([lerpV(hip, belly, -0.2), lerpV(hip, belly, 0.25)], [0.112 * b, 0.112 * b], [0.112 * b, 0.112 * b]), this.tone(look.pants, false), false);
    this.fill(path, this.tone(look.top, false), true);
    if (this.flat) return;
    // hem band
    const hb = side > 0 ? tube([hem, hemTop], [0.126 * b, 0.125 * b], [0.124 * b, 0.125 * b], false) : tube([hem, hemTop], [0.124 * b, 0.125 * b], [0.126 * b, 0.125 * b], false);
    this.fill(hb, this.trim(look.topTrim, false), true);
    if (look.hood) this.local(TORSO.pocket, j.fTorso, this.tone(look.topTrim, false, 0.12), false);
    if (look.vest) {
      for (const y of [0.26, 0.4]) this.localLine(j.fTorso, -0.12, y, 0.125, y, this.accent(look.vest, 0.35), 0.03);
    }
    if (look.belt) {
      this.localLine(j.fTorso, -0.125, 0.0, 0.122, 0.0, this.tone(look.belt, false), 0.035);
      this.local(TORSO.pouch, j.fTorso, this.tone(look.belt, false, 0.05), false);
    }
    // drawstrings
    if (look.hood) {
      this.localLine(j.fChest, 0.065, 0.24, 0.085, 0.13, this.tone(look.topTrim, false, -0.25), 0.008);
      this.localLine(j.fChest, 0.045, 0.245, 0.06, 0.14, this.tone(look.topTrim, false, -0.25), 0.008);
    }
  }

  private head(j: Joints, look: Look): void {
    const f = j.fHead;
    const skin = this.tone(look.skin, false);
    this.local(SHAPES.skull, f, skin, true);
    this.local(SHAPES.face, f, skin, true);
    if (this.flat) {
      this.headwear(f, look);
      return;
    }
    this.local(SHAPES.ear, f, this.tone(look.skin, false, 0.12), false);
    const hair = this.tone(look.hair, false);
    if (look.headwear === 'hood') {
      // hair is under the hood
    } else if (look.headwear !== 'beanie' && look.headwear !== 'guard') {
      if (look.hairStyle === 'messy') this.local(SHAPES.hairMessy, f, hair, true);
      else if (look.hairStyle === 'tied') {
        this.local(SHAPES.bun, f, hair, true);
        this.local(SHAPES.hairTied, f, hair, true);
      } else this.local(SHAPES.hairShort, f, hair, true);
    } else {
      this.local(SHAPES.hairShort, f, hair, false);
    }
    this.local(SHAPES.brow, f, this.tone(look.hair, false, 0.05), false);
    this.local(SHAPES.eye, f, this.tone([20, 18, 22], false), false);
    this.headwear(f, look);
  }

  private headwear(f: Frame, look: Look): void {
    const c = this.tone(look.headwearColor, false);
    switch (look.headwear) {
      case 'cap':
        this.local(SHAPES.cap, f, c, true);
        if (!this.flat) this.local(SHAPES.capBand, f, this.tone(look.headwearColor, false, 0.15), false);
        break;
      case 'guard':
        this.local(SHAPES.guardCap, f, c, true);
        if (!this.flat) this.local(ellipse(0.06, 0.1, 0.018, 0.016), f, this.tone([214, 186, 96], false), false);
        break;
      case 'beanie':
        this.local(SHAPES.beanie, f, c, true);
        break;
      case 'band':
        this.local(SHAPES.band, f, c, false);
        break;
      case 'hood':
        this.local(SHAPES.hoodUp, f, this.tone(look.top, false), true);
        if (!this.flat) this.local(SHAPES.hoodEdge, f, this.tone(look.topTrim, false, 0.3), false);
        break;
      default:
        break;
    }
  }

  // ───────────────────────────── helpers ─────────────────────────────

  /** Profile given as [front, back]; the tube's left side is the front for a downward chain facing right. */
  private limb(pts: V2[], prof: Array<[number, number]>, side: number, b: number, round = true): Path2D {
    const fr = prof.map((p) => p[0] * b);
    const bk = prof.map((p) => p[1] * b);
    return side > 0 ? tube(pts, fr, bk, round) : tube(pts, bk, fr, round);
  }

  private tone(c: RGB, far: boolean, darken = 0): RGB {
    if (this.flat) return this.flat;
    const L = this.light;
    let col = mix(c, L.tint, Math.min(0.95, L.tintAmt + (far ? L.far : 0)));
    if (darken > 0) col = mix(col, L.tint, darken);
    else if (darken < 0) col = mix(col, c, -darken);
    return col;
  }

  /** Outfit trims (cuffs, hem, stripes) keep some of their colour so outfits read even as silhouettes. */
  private trim(c: RGB, far: boolean): RGB {
    if (this.flat) return this.flat;
    const L = this.light;
    return mix(c, L.tint, Math.min(0.95, L.tintAmt * 0.62 + (far ? L.far : 0)));
  }

  /** Colours that stay readable on a silhouette (scarf, reflective strips). */
  private accent(c: RGB, pull: number): RGB {
    if (this.flat) return this.flat;
    return mix(c, this.light.tint, pull);
  }

  private rimOf(c: RGB): RGB {
    return mix(c, this.light.rim, this.light.rimAmt);
  }

  /** Fill a world-space path, optionally with the rim light on the side facing the sun. */
  private fill(path: Path2D, c: RGB, rim = false): void {
    const ctx = this.ctx;
    if (rim && !this.flat && this.light.rimAmt > 0.01) {
      ctx.fillStyle = css(this.rimOf(c));
      ctx.fill(path);
      ctx.translate(-this.rimDX, -this.rimDY);
      ctx.fillStyle = css(c);
      ctx.fill(path);
      ctx.translate(this.rimDX, this.rimDY);
      return;
    }
    ctx.fillStyle = css(c);
    ctx.fill(path);
  }

  /** Fill a path defined in a local frame. */
  private local(path: Path2D, f: Frame, c: RGB, rim: boolean): void {
    const ctx = this.ctx;
    if (rim && !this.flat && this.light.rimAmt > 0.01) {
      ctx.save();
      ctx.transform(f.x[0], f.x[1], f.y[0], f.y[1], f.o[0], f.o[1]);
      ctx.fillStyle = css(this.rimOf(c));
      ctx.fill(path);
      ctx.restore();
      ctx.save();
      ctx.translate(-this.rimDX, -this.rimDY);
      ctx.transform(f.x[0], f.x[1], f.y[0], f.y[1], f.o[0], f.o[1]);
      ctx.fillStyle = css(c);
      ctx.fill(path);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.transform(f.x[0], f.x[1], f.y[0], f.y[1], f.o[0], f.o[1]);
    ctx.fillStyle = css(c);
    ctx.fill(path);
    ctx.restore();
  }

  private localLine(f: Frame, x0: number, y0: number, x1: number, y1: number, c: RGB, w: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.transform(f.x[0], f.x[1], f.y[0], f.y[1], f.o[0], f.o[1]);
    ctx.strokeStyle = css(c);
    ctx.lineWidth = w;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  private stroke(pts: V2[], c: RGB, w: number): void {
    const ctx = this.ctx;
    ctx.strokeStyle = css(c);
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
}
