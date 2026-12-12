import { clamp } from '../core/math';
import type { SpecialState, TrickId } from '../game/tricks';
import { Clip, POSES, type ClipKey, type Pose } from './pose';

/**
 * Keyframed showpiece animations for the signature tricks.
 * Times are normalised. Vault clips are authored with the hands reaching the box at 0.35 and the body
 * clearing it at 0.7; climb clips reach the wall at 0.25 and the top at 0.75; slide clips are past the
 * bar at 0.5 (see `sampleSpecial`).
 * Rotation: + is forward (front flip), − is backward. `spin` is the cosine of a twist (1 → −1 → 1 = full twist).
 */

const TAU = Math.PI * 2;

const RUN: Partial<Pose> = { hx: 0, hy: 0.88, torso: 0.32, chest: 0.02, head: -0.18, t1: 0.9, k1: 1.1, f1: 0, t2: -0.4, k2: 0.7, f2: -0.5, a1: 0.65, e1: 0.95, a2: -0.4, e2: 0.95, rot: 0, spin: 1 };
const TAKEOFF: Partial<Pose> = { hx: 0, hy: 0.88, torso: 0.3, chest: 0.05, head: -0.25, t1: 1.3, k1: 1.75, f1: -0.2, t2: -0.45, k2: 0.85, f2: -0.75, a1: -0.65, e1: 0.75, a2: 1.95, e2: 0.45, rot: 0, spin: 1 };
const LAND: Partial<Pose> = { hy: 0.84, torso: 0.42, chest: 0.15, head: -0.3, t1: 1.0, k1: 1.3, f1: 0.15, t2: 0.65, k2: 1.2, f2: 0.05, a1: 1.1, e1: 0.4, a2: 1.35, e2: 0.4 };
const RUN_OUT: Partial<Pose> = { hx: 0, hy: 0.88, torso: 0.28, chest: 0.02, head: -0.15, t1: 0.7, k1: 0.5, f1: 0.1, t2: 0.0, k2: 0.65, f2: -0.2, a1: 0.45, e1: 0.95, a2: -0.3, e2: 0.95 };
const TUCK: Partial<Pose> = { hx: 0, hy: 0.66, torso: 0.85, chest: 0.3, head: 0.3, t1: 2.15, k1: 2.55, f1: -0.3, t2: 1.95, k2: 2.45, f2: -0.3, a1: 1.05, e1: 1.25, a2: 1.25, e2: 1.05 };
const LAYOUT: Partial<Pose> = { torso: -0.1, chest: -0.2, head: 0.25, t1: 0.12, k1: 0.06, f1: -0.7, t2: 0.0, k2: 0.08, f2: -0.7 };
const SLIDE: Partial<Pose> = { hx: 0, hy: 0.32, torso: -1.0, chest: -0.15, head: 0.75, t1: 1.45, k1: 0.08, f1: 0.1, t2: 0.62, k2: 1.95, f2: -0.2, a1: -0.95, e1: 0.15, a2: 1.6, e2: 0.6 };
const CROUCH_RUN: Partial<Pose> = { hx: 0, hy: 0.82, torso: 0.5, chest: 0.12, head: -0.35, t1: 1.0, k1: 1.25, f1: 0.1, t2: -0.2, k2: 0.75, f2: -0.4, a1: -0.3, e1: 0.9, a2: 0.85, e2: 0.9 };

const k = (t: number, ...parts: Array<Partial<Pose>>): ClipKey => ({ t, p: Object.assign({}, ...parts) as Partial<Pose> });

// ── air (gap / drop) ──────────────────────────────────────────────

const gainer: ClipKey[] = [
  k(0, TAKEOFF),
  k(0.14, { torso: -0.15, chest: -0.25, head: 0.35, t1: 0.35, k1: 0.35, f1: -0.5, t2: 0.05, k2: 0.25, f2: -0.6, a1: 2.9, e1: 0.1, a2: 3.0, e2: 0.15, rot: -0.4 }),
  k(0.5, LAYOUT, { a1: 0.3, e1: 0.2, a2: 0.15, e2: 0.25, rot: -Math.PI }),
  k(0.78, { torso: 0.25, chest: 0.1, head: -0.1, t1: 0.7, k1: 0.6, f1: 0, t2: 0.5, k2: 0.7, f2: 0, a1: 1.4, e1: 0.3, a2: 1.6, e2: 0.3, rot: -TAU * 0.88 }),
  k(1, LAND, { rot: -TAU }),
];

const corkscrew: ClipKey[] = [
  k(0, TAKEOFF),
  k(0.14, { torso: -0.15, chest: -0.25, head: 0.35, t1: 0.3, k1: 0.3, f1: -0.5, t2: 0.05, k2: 0.2, f2: -0.6, a1: 2.9, e1: 0.1, a2: 3.0, e2: 0.15, rot: -0.4, spin: 1 }),
  k(0.3, LAYOUT, { a1: 0.15, e1: 2.1, a2: 0.1, e2: 2.2, spin: 0.15, rot: -1.7 }),
  k(0.46, { spin: -1, rot: -Math.PI }),
  k(0.62, { spin: -0.1, rot: -4.5 }),
  k(0.78, { torso: 0.2, chest: 0.05, head: -0.1, t1: 0.6, k1: 0.55, f1: 0, t2: 0.4, k2: 0.6, f2: 0, a1: 1.4, e1: 0.3, a2: 1.6, e2: 0.3, spin: 1, rot: -TAU * 0.88 }),
  k(1, LAND, { rot: -TAU }),
];

const doubleFront: ClipKey[] = [
  k(0, TAKEOFF),
  k(0.12, TUCK, { hy: 0.72, torso: 0.7, head: 0.1, t1: 1.9, k1: 2.3, t2: 1.7, k2: 2.2, a1: 1.6, e1: 0.8, a2: 1.8, e2: 0.7, rot: 0.8 }),
  k(0.3, TUCK, { rot: 3.2 }),
  k(0.6, TUCK, { rot: 7.6 }),
  k(0.84, TUCK, { hy: 0.72, t1: 1.7, k1: 2.0, t2: 1.4, k2: 1.8, rot: 11.2 }),
  k(1, LAND, { rot: 2 * TAU }),
];

const doubleFull: ClipKey[] = [
  k(0, TAKEOFF),
  k(0.14, { torso: -0.15, chest: -0.25, head: 0.35, t1: 0.3, k1: 0.3, f1: -0.5, t2: 0.05, k2: 0.2, f2: -0.6, a1: 2.9, e1: 0.1, a2: 3.0, e2: 0.15, rot: -0.4, spin: 1 }),
  k(0.24, LAYOUT, { a1: 0.1, e1: 2.3, a2: 0.05, e2: 2.4, spin: 0, rot: -1.3 }),
  k(0.34, { spin: -1 }),
  k(0.44, { spin: 0 }),
  k(0.54, { spin: 1, rot: -Math.PI - 0.3 }),
  k(0.63, { spin: 0 }),
  k(0.72, { spin: -1 }),
  k(0.8, { spin: 0, torso: 0.1, t1: 0.4, k1: 0.4, t2: 0.3, k2: 0.5, a1: 1.0, e1: 0.6, a2: 1.2, e2: 0.6, rot: -TAU * 0.86 }),
  k(0.88, { spin: 1 }),
  k(1, LAND, { rot: -TAU }),
];

// ── vault (box) ──────────────────────────────────────────────

const VAULT_LAND: Partial<Pose> = { hx: 0, hy: 0.88, torso: 0.25, chest: 0.02, head: -0.15, t1: 0.65, k1: 0.45, f1: 0.1, t2: 0.05, k2: 0.6, f2: -0.2, a1: 0.5, e1: 0.9, a2: -0.3, e2: 0.9, rot: 0, spin: 1 };

const kong: ClipKey[] = [
  k(0, RUN),
  k(0.18, { hy: 0.86, torso: 1.2, chest: 0.1, head: -0.85, t1: 0.1, k1: 0.25, f1: -0.5, t2: -0.55, k2: 0.35, f2: -0.6, a1: 1.75, e1: 0.05, a2: 1.65, e2: 0.05 }),
  k(0.35, { hy: 0.5, torso: 1.45, chest: 0.05, head: -1.1, t1: 1.6, k1: 2.3, f1: -0.2, t2: 1.4, k2: 2.2, f2: -0.3, a1: 0.25, e1: 0, a2: 0.15, e2: 0 }),
  k(0.52, { hy: 0.5, torso: 0.8, chest: 0.1, head: -0.5, t1: 2.1, k1: 2.45, f1: -0.2, t2: 1.95, k2: 2.35, f2: -0.2, a1: -0.35, e1: 0, a2: -0.45, e2: 0 }),
  k(0.7, { hy: 0.8, torso: 0.25, chest: 0, head: -0.2, t1: 1.2, k1: 0.8, f1: 0.1, t2: 0.7, k2: 0.9, f2: 0, a1: 1.3, e1: 0.3, a2: 1.7, e2: 0.3 }),
  k(1, VAULT_LAND),
];

const dash: ClipKey[] = [
  k(0, RUN),
  k(0.2, { hy: 0.82, torso: -0.1, chest: -0.1, head: 0.1, t1: 1.5, k1: 0.6, f1: 0.1, t2: 1.0, k2: 1.0, f2: 0, a1: 0.3, e1: 0.5, a2: 0.2, e2: 0.5 }),
  k(0.35, { hy: 0.55, torso: -0.6, chest: -0.15, head: 0.4, t1: 1.7, k1: 0.15, f1: -0.3, t2: 1.55, k2: 0.25, f2: -0.3, a1: 0.0, e1: 0.1, a2: -0.15, e2: 0.1 }),
  k(0.55, { hy: 0.38, torso: -0.85, chest: -0.15, head: 0.45, t1: 1.65, k1: 0.1, f1: -0.3, t2: 1.55, k2: 0.15, f2: -0.3, a1: -0.2, e1: 0, a2: -0.3, e2: 0 }),
  k(0.72, { hy: 0.8, torso: -0.1, chest: 0, head: 0.1, t1: 0.9, k1: 0.3, f1: 0.1, t2: 0.6, k2: 0.5, f2: 0, a1: -1.0, e1: 0.2, a2: -1.15, e2: 0.3 }),
  k(1, VAULT_LAND),
];

const reverse: ClipKey[] = [
  k(0, RUN),
  k(0.2, { hy: 0.82, torso: 0.6, chest: 0.15, head: -0.3, t1: 1.1, k1: 1.5, t2: -0.2, k2: 0.8, a1: 1.3, e1: 0.1, a2: 1.1, e2: 0.25, spin: 1 }),
  k(0.35, { hy: 0.5, torso: 1.0, chest: 0.1, head: -0.45, t1: 1.5, k1: 1.9, t2: 1.0, k2: 1.7, a1: 0.35, e1: 0, a2: 0.25, e2: 0, spin: 0.6 }),
  k(0.47, { hy: 0.5, torso: 0.4, t1: 1.6, k1: 1.3, t2: 1.35, k2: 1.6, spin: -1 }),
  k(0.6, { hy: 0.62, torso: 0.2, t1: 1.3, k1: 1.0, t2: 1.1, k2: 1.3, a1: 1.6, e1: 0.4, a2: 2.0, e2: 0.4, spin: -0.2 }),
  k(0.72, { hy: 0.8, torso: 0.2, spin: 1, t1: 1.0, k1: 0.7, t2: 0.6, k2: 0.9 }),
  k(1, VAULT_LAND),
];

const kongFlip: ClipKey[] = [
  k(0, RUN),
  k(0.18, { hy: 0.86, torso: 1.2, chest: 0.1, head: -0.85, t1: 0.1, k1: 0.25, f1: -0.5, t2: -0.55, k2: 0.35, f2: -0.6, a1: 1.75, e1: 0.05, a2: 1.65, e2: 0.05 }),
  k(0.35, { hy: 0.5, torso: 1.45, chest: 0.05, head: -1.1, t1: 1.6, k1: 2.3, f1: -0.2, t2: 1.4, k2: 2.2, f2: -0.3, a1: 0.25, e1: 0, a2: 0.15, e2: 0 }),
  k(0.5, { hy: 0.55, torso: 0.9, chest: 0.1, head: -0.4, t1: 2.0, k1: 2.4, t2: 1.9, k2: 2.3, a1: -0.3, e1: 0, a2: -0.4, e2: 0, rot: 0 }),
  k(0.62, TUCK, { rot: 1.6 }),
  k(0.85, TUCK, { rot: 5.2 }),
  k(1, LAND, { rot: TAU }),
];

// ── slide (bar) ──────────────────────────────────────────────

const diveRoll: ClipKey[] = [
  k(0, RUN),
  k(0.12, { hy: 0.62, torso: 1.35, chest: 0.1, head: -0.9, t1: -0.2, k1: 0.3, f1: -0.6, t2: -0.6, k2: 0.4, f2: -0.6, a1: 1.7, e1: 0.05, a2: 1.6, e2: 0.05 }),
  k(0.3, { hy: 0.42, torso: 1.55, chest: 0.2, head: -0.6, t1: -0.1, k1: 0.6, t2: -0.35, k2: 0.5, a1: 1.2, e1: 0.3, a2: 1.1, e2: 0.4, rot: 0.4 }),
  k(0.5, TUCK, { hy: 0.5, rot: 3.2 }),
  k(0.8, TUCK, { hy: 0.5, rot: 5.9 }),
  k(1, CROUCH_RUN, { rot: TAU }),
];

const kipUp: ClipKey[] = [
  k(0, RUN),
  k(0.14, SLIDE, { a1: 1.9, e1: 0.25, a2: -1.2, e2: 0.25 }),
  k(0.5, SLIDE, { a1: 2.2, e1: 0.5, a2: -0.9, e2: 0.3 }),
  k(0.62, { hy: 0.38, torso: -1.35, chest: -0.2, head: 0.55, t1: 2.9, k1: 0.5, f1: -0.4, t2: 2.7, k2: 0.6, f2: -0.4, a1: 2.9, e1: 2.3, a2: 3.0, e2: 2.2, rot: -0.25 }),
  k(0.74, { hy: 0.55, torso: -0.2, chest: -0.35, head: 0.4, t1: 1.1, k1: 1.7, f1: 0.1, t2: 0.9, k2: 1.6, f2: 0.1, a1: 2.4, e1: 0.4, a2: 2.5, e2: 0.4, rot: 0 }),
  k(0.86, { hy: 0.72, torso: 0.45, chest: 0.1, head: -0.3, t1: 1.2, k1: 1.6, t2: 0.5, k2: 1.3, a1: 1.2, e1: 0.6, a2: 0.6, e2: 0.7 }),
  k(1, CROUCH_RUN),
];

// ── climb (wall) ──────────────────────────────────────────────

const wallRun: ClipKey[] = [
  k(0, RUN),
  k(0.25, { hy: 0.92, torso: 0.2, chest: 0.05, head: -0.4, t1: 1.6, k1: 1.9, f1: 0.4, t2: 0.3, k2: 0.9, f2: -0.3, a1: 1.8, e1: 0.6, a2: -0.5, e2: 0.8 }),
  k(0.4, { torso: 0.25, t1: 0.9, k1: 1.0, f1: 0.1, t2: 1.7, k2: 2.0, f2: 0.4, a1: -0.3, e1: 0.8, a2: 2.0, e2: 0.5 }),
  k(0.58, { hy: 0.95, torso: 0.1, head: -0.5, t1: 1.4, k1: 1.8, t2: 0.6, k2: 1.2, a1: 2.9, e1: 0.2, a2: 3.0, e2: 0.3 }),
  k(0.75, { hy: 0.72, torso: 0.9, chest: 0.25, head: -0.45, t1: 1.85, k1: 2.3, t2: 0.3, k2: 1.0, a1: 0.4, e1: 0.4, a2: 0.6, e2: 0.35 }),
  k(1, RUN_OUT),
];

const wallFlip: ClipKey[] = [
  k(0, RUN),
  k(0.25, { hy: 0.92, torso: 0.2, chest: 0.05, head: -0.4, t1: 1.6, k1: 1.9, f1: 0.4, t2: 0.3, k2: 0.9, f2: -0.3, a1: 1.8, e1: 0.6, a2: -0.5, e2: 0.8 }),
  k(0.42, { torso: 0.25, t1: 0.9, k1: 1.0, f1: 0.1, t2: 1.7, k2: 2.0, f2: 0.4, a1: -0.3, e1: 0.8, a2: 2.0, e2: 0.5 }),
  k(0.6, { hy: 0.95, torso: 0.1, head: -0.5, t1: 1.4, k1: 1.8, t2: 0.6, k2: 1.2, a1: 2.9, e1: 0.2, a2: 3.0, e2: 0.3, rot: 0 }),
  k(0.72, TUCK, { rot: 1.4 }),
  k(0.9, TUCK, { rot: 5.4 }),
  k(1, LAND, { rot: TAU }),
];

const DEFS: Record<TrickId, ClipKey[]> = {
  gainer,
  corkscrew,
  doubleFront,
  doubleFull,
  kong,
  dash,
  reverse,
  kongFlip,
  diveRoll,
  kipUp,
  wallRun,
  wallFlip,
};

export const CLIPS: Record<TrickId, Clip> = Object.fromEntries(
  Object.entries(DEFS).map(([id, keys]) => [id, new Clip(keys, POSES.idle)]),
) as Record<TrickId, Clip>;

/** Map motion progress onto the clip's authored timeline using the obstacle anchors. */
function remap(u: number, a: number, b: number, A: number, B: number): number {
  if (u < a) return (u / Math.max(1e-3, a)) * A;
  if (u < b) return A + ((u - a) / Math.max(1e-3, b - a)) * (B - A);
  return B + ((u - b) / Math.max(1e-3, 1 - b)) * (1 - B);
}

export function sampleSpecial(s: SpecialState, out: Pose): boolean {
  const clip = CLIPS[s.id];
  if (!clip) return false;
  const u = clamp(s.t / s.dur, 0, 1);
  let c = u;
  if (s.zone === 'vault') c = remap(u, s.a, s.b, 0.35, 0.7);
  else if (s.zone === 'climb') c = remap(u, s.a, s.b, 0.25, 0.75);
  else if (s.zone === 'slide') c = remap(u, s.a, s.b, 0.5, 0.5);
  clip.sample(c, out);
  return true;
}

/** Sample a trick at normalised clip time (for previews / the shop). */
export function sampleClip(id: TrickId, c: number, out: Pose): Pose {
  return CLIPS[id].sample(clamp(c, 0, 1), out);
}
