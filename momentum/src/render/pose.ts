import { lerp } from '../core/math';

/**
 * Poses for the skeletal rig shared by every character (runner, guard, menu previews).
 *
 * Angles are radians and absolute. Limb angles: 0 = pointing straight down, + = swung forward.
 * Knee bend (+) folds the shin back, elbow bend (+) folds the forearm forward,
 * ankle (+) lifts the toes, (−) points them. `torso` leans the lower spine forward,
 * `chest` bends the upper spine on top of that, `head` tilts the head on the neck.
 */
export interface Pose {
  hx: number;
  hy: number;
  torso: number;
  chest: number;
  head: number;
  t1: number;
  k1: number;
  f1: number;
  t2: number;
  k2: number;
  f2: number;
  a1: number;
  e1: number;
  a2: number;
  e2: number;
  rot: number;
  spin: number;
}

export type PoseKey = keyof Pose;
export const KEYS: PoseKey[] = ['hx', 'hy', 'torso', 'chest', 'head', 't1', 'k1', 'f1', 't2', 'k2', 'f2', 'a1', 'e1', 'a2', 'e2'];

export const BONES = {
  thigh: 0.43,
  shin: 0.42,
  ankle: 0.08, // ankle joint height above the sole
  foot: 0.2,
  spineLow: 0.24,
  spineHigh: 0.26,
  neck: 0.07,
  head: 0.112, // skull radius
  headUp: 0.13, // neck base → skull centre
  upper: 0.29,
  fore: 0.27,
};

export const P = (o: Partial<Pose> = {}): Pose => ({
  hx: 0,
  hy: 0.92,
  torso: 0.04,
  chest: 0.02,
  head: 0,
  t1: 0.1,
  k1: 0.12,
  f1: 0,
  t2: -0.08,
  k2: 0.1,
  f2: 0,
  a1: 0.12,
  e1: 0.22,
  a2: -0.1,
  e2: 0.28,
  rot: 0,
  spin: 1,
  ...o,
});

export const POSES = {
  idle: P({}),
  ready: P({ hy: 0.76, torso: 0.5, chest: 0.15, head: -0.45, t1: 0.75, k1: 1.25, f1: 0.15, t2: -0.35, k2: 0.95, f2: -0.35, a1: -0.55, e1: 0.6, a2: 0.95, e2: 1.3 }),
  jumpUp: P({ hy: 0.88, torso: 0.3, chest: 0.05, head: -0.25, t1: 1.3, k1: 1.75, f1: -0.2, t2: -0.45, k2: 0.85, f2: -0.75, a1: -0.65, e1: 0.75, a2: 1.95, e2: 0.45 }),
  apex: P({ hy: 0.88, torso: 0.18, chest: 0.05, head: -0.12, t1: 0.95, k1: 1.05, f1: -0.1, t2: 0.3, k2: 1.35, f2: -0.45, a1: 1.3, e1: 0.4, a2: 2.2, e2: 0.3 }),
  fallReach: P({ hy: 0.9, torso: 0.1, chest: 0.05, head: -0.05, t1: 0.72, k1: 0.42, f1: 0.15, t2: 0.28, k2: 0.65, f2: 0, a1: 0.95, e1: 0.25, a2: 1.6, e2: 0.25 }),
  rollPrep: P({ hy: 0.82, torso: 0.6, chest: 0.2, head: -0.35, t1: 1.45, k1: 1.9, f1: 0.1, t2: 1.1, k2: 1.7, f2: 0, a1: 1.2, e1: 0.6, a2: 1.5, e2: 0.5 }),
  tuck: P({ hy: 0.64, torso: 0.85, chest: 0.3, head: 0.35, t1: 2.15, k1: 2.55, f1: -0.3, t2: 1.95, k2: 2.45, f2: -0.3, a1: 1.05, e1: 1.25, a2: 1.25, e2: 1.05 }),
  layout: P({ hy: 0.92, torso: -0.05, chest: -0.1, head: 0.05, t1: 0.15, k1: 0.12, f1: -0.6, t2: -0.1, k2: 0.2, f2: -0.6, a1: 0.25, e1: 1.9, a2: -0.2, e2: 2.0 }),
  slide: P({ hy: 0.32, torso: -1.0, chest: -0.15, head: 0.75, t1: 1.45, k1: 0.08, f1: 0.1, t2: 0.62, k2: 1.95, f2: -0.2, a1: -0.95, e1: 0.15, a2: 1.6, e2: 0.6 }),
  vaultPlant: P({ hy: 0.88, torso: 0.5, chest: 0.15, head: -0.25, t1: 1.05, k1: 1.45, f1: 0, t2: -0.25, k2: 0.7, f2: -0.5, a1: 1.15, e1: 0.1, a2: 0.9, e2: 0.6 }),
  vaultOver: P({ hy: 0.84, hx: -0.15, torso: -0.3, chest: -0.1, head: 0.3, t1: 1.6, k1: 0.25, f1: -0.4, t2: 1.38, k2: 0.75, f2: -0.3, a1: -0.25, e1: 0.05, a2: 2.5, e2: 0.3 }),
  wallRun: P({ hy: 0.92, torso: 0.12, chest: 0.05, head: -0.4, t1: 1.55, k1: 1.95, f1: 0.3, t2: 0.85, k2: 1.25, f2: 0.1, a1: 2.85, e1: 0.15, a2: 3.0, e2: 0.3 }),
  hang: P({ hy: 0.97, hx: -0.12, torso: 0.15, chest: 0.05, head: -0.35, t1: 1.15, k1: 1.6, f1: 0.2, t2: 0.75, k2: 1.4, f2: -0.2, a1: 2.95, e1: 0.15, a2: 3.05, e2: 0.2 }),
  popOver: P({ hy: 0.74, torso: 0.95, chest: 0.25, head: -0.45, t1: 1.75, k1: 2.25, f1: 0.1, t2: 0.2, k2: 0.85, f2: -0.4, a1: 0.35, e1: 0.4, a2: 0.55, e2: 0.35 }),
  mantle: P({ hy: 0.8, torso: 0.75, chest: 0.2, head: -0.35, t1: 1.6, k1: 2.0, f1: 0.1, t2: 0.1, k2: 0.55, f2: -0.4, a1: 0.5, e1: 0.3, a2: 0.75, e2: 0.25 }),
  hardland: P({ hy: 0.5, torso: 0.78, chest: 0.3, head: -0.45, t1: 1.35, k1: 2.35, f1: 0.15, t2: 1.0, k2: 2.2, f2: 0.1, a1: 0.65, e1: 0.4, a2: 1.25, e2: 0.3 }),
  duck: P({ hy: 0.58, torso: 1.05, chest: 0.25, head: -0.55, t1: 1.2, k1: 1.9, f1: 0.1, t2: 0.25, k2: 1.4, f2: -0.3, a1: 0.9, e1: 0.9, a2: 1.4, e2: 1.0 }),
  caught: P({ hy: 0.88, torso: -0.3, chest: -0.15, head: 0.4, t1: 0.35, k1: 0.3, f1: 0.2, t2: -0.25, k2: 0.5, f2: -0.2, a1: 2.3, e1: 1.6, a2: 2.0, e2: 1.8 }),
  // guard
  tackle: P({ hy: 0.86, torso: 1.25, chest: 0.2, head: -0.9, t1: 0.2, k1: 0.2, f1: -0.2, t2: -0.9, k2: 0.3, f2: -0.6, a1: 2.0, e1: 0.15, a2: 1.8, e2: 0.25 }),
  winded: P({ hy: 0.86, torso: 0.75, chest: 0.2, head: -0.7, t1: 0.45, k1: 0.55, f1: 0.1, t2: -0.1, k2: 0.4, f2: 0, a1: 0.8, e1: 0.4, a2: 0.7, e2: 0.3 }),
};

export function blendInto(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (const k of KEYS) out[k] = lerp(a[k], b[k], t);
  out.rot = lerp(a.rot, b.rot, t);
  out.spin = lerp(a.spin, b.spin, t);
  return out;
}

export function copyPose(out: Pose, a: Pose): Pose {
  for (const k of KEYS) out[k] = a[k];
  out.rot = a.rot;
  out.spin = a.spin;
  return out;
}

// ───────────────────────────── keyframe curves ─────────────────────────────

/** Cubic Hermite through keys with finite-difference tangents; flat at the ends unless periodic over [0, 1]. */
export function curve(keys: ReadonlyArray<readonly [number, number]>, t: number, periodic = false): number {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && keys[i + 1][0] < t) i++;
  const [t0, v0] = keys[i];
  const [t1, v1] = keys[i + 1];
  const span = t1 - t0 || 1;
  const tan = (j: number): number => {
    if (j <= 0 || j >= n - 1) {
      if (!periodic) return 0;
      // first and last keys are the same point of the cycle
      const [ta, va] = keys[n - 2];
      const [tb, vb] = keys[1];
      return (vb - va) / (tb + (1 - ta));
    }
    return (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0]);
  };
  const m0 = tan(i) * span;
  const m1 = tan(i + 1) * span;
  const u = (t - t0) / span;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
}

export interface ClipKey {
  t: number;
  p: Partial<Pose>;
}

/** A keyframed animation: poses at normalised times (missing values carry over), sampled with smooth curves. */
export class Clip {
  private chan: Record<string, Array<[number, number]>> = {};
  constructor(keys: ClipKey[], base: Pose = POSES.idle) {
    const all: PoseKey[] = [...KEYS, 'rot', 'spin'];
    let prev: Pose = { ...base };
    for (const k of all) this.chan[k] = [];
    for (const key of keys) {
      const full: Pose = { ...prev, ...key.p };
      for (const k of all) this.chan[k].push([key.t, full[k]]);
      prev = full;
    }
  }
  sample(u: number, out: Pose): Pose {
    for (const k of KEYS) out[k] = curve(this.chan[k], u);
    out.rot = curve(this.chan.rot, u);
    out.spin = curve(this.chan.spin, u);
    return out;
  }
}

