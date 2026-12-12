import { TAU, clamp, easeInOutSine, lerp, smoothstep } from '../core/math';
import type { Player } from '../game/player';

/**
 * Procedural rig for the runner. Limb angles: 0 = pointing straight down, + = swung forward.
 * Knee bend (+) folds the shin back, elbow bend (+) folds the forearm forward.
 */
export interface Pose {
  hx: number;
  hy: number;
  torso: number;
  head: number;
  t1: number;
  k1: number;
  t2: number;
  k2: number;
  a1: number;
  e1: number;
  a2: number;
  e2: number;
  rot: number;
  spin: number;
}

const KEYS: Array<keyof Pose> = ['hx', 'hy', 'torso', 'head', 't1', 'k1', 't2', 'k2', 'a1', 'e1', 'a2', 'e2'];

export const BONES = {
  thigh: 0.46,
  shin: 0.46,
  torso: 0.52,
  neck: 0.08,
  head: 0.125,
  upper: 0.3,
  fore: 0.28,
  foot: 0.17,
};

const P = (o: Partial<Pose>): Pose => ({
  hx: 0,
  hy: 0.9,
  torso: 0.05,
  head: 0,
  t1: 0.1,
  k1: 0.1,
  t2: -0.08,
  k2: 0.12,
  a1: 0.1,
  e1: 0.25,
  a2: -0.1,
  e2: 0.25,
  rot: 0,
  spin: 1,
  ...o,
});

export const POSES = {
  idle: P({}),
  ready: P({ hy: 0.74, torso: 0.55, head: -0.35, t1: 0.75, k1: 1.25, t2: -0.35, k2: 0.95, a1: -0.55, e1: 0.6, a2: 0.95, e2: 1.3 }),
  jumpUp: P({ hy: 0.86, torso: 0.32, head: -0.2, t1: 1.3, k1: 1.75, t2: -0.4, k2: 0.95, a1: -0.65, e1: 0.7, a2: 1.95, e2: 0.45 }),
  apex: P({ hy: 0.86, torso: 0.18, head: -0.1, t1: 0.95, k1: 1.0, t2: 0.35, k2: 1.35, a1: 1.3, e1: 0.35, a2: 2.25, e2: 0.25 }),
  fallReach: P({ hy: 0.88, torso: 0.1, head: -0.05, t1: 0.72, k1: 0.45, t2: 0.3, k2: 0.65, a1: 0.95, e1: 0.25, a2: 1.65, e2: 0.2 }),
  rollPrep: P({ hy: 0.8, torso: 0.6, head: -0.3, t1: 1.45, k1: 1.9, t2: 1.1, k2: 1.7, a1: 1.2, e1: 0.6, a2: 1.5, e2: 0.5 }),
  tuck: P({ hy: 0.62, torso: 0.85, head: 0.35, t1: 2.15, k1: 2.55, t2: 1.95, k2: 2.45, a1: 1.05, e1: 1.25, a2: 1.25, e2: 1.05 }),
  layout: P({ hy: 0.9, torso: 0.0, head: 0, t1: 0.15, k1: 0.15, t2: -0.1, k2: 0.25, a1: 0.25, e1: 1.9, a2: -0.2, e2: 2.0 }),
  slide: P({ hy: 0.3, torso: -1.0, head: 0.65, t1: 1.45, k1: 0.08, t2: 0.62, k2: 1.95, a1: -0.95, e1: 0.15, a2: 1.6, e2: 0.6 }),
  vaultPlant: P({ hy: 0.86, torso: 0.5, head: -0.2, t1: 1.05, k1: 1.45, t2: -0.25, k2: 0.7, a1: 1.15, e1: 0.1, a2: 0.9, e2: 0.6 }),
  vaultOver: P({ hy: 0.82, hx: -0.15, torso: -0.3, head: 0.25, t1: 1.6, k1: 0.25, t2: 1.38, k2: 0.75, a1: -0.25, e1: 0.05, a2: 2.5, e2: 0.3 }),
  wallRun: P({ hy: 0.9, torso: 0.12, head: -0.35, t1: 1.55, k1: 1.95, t2: 0.85, k2: 1.25, a1: 2.85, e1: 0.15, a2: 3.0, e2: 0.3 }),
  hang: P({ hy: 0.95, hx: -0.12, torso: 0.15, head: -0.3, t1: 1.15, k1: 1.6, t2: 0.75, k2: 1.4, a1: 2.95, e1: 0.15, a2: 3.05, e2: 0.2 }),
  popOver: P({ hy: 0.72, torso: 0.95, head: -0.35, t1: 1.75, k1: 2.25, t2: 0.2, k2: 0.85, a1: 0.35, e1: 0.4, a2: 0.55, e2: 0.35 }),
  mantle: P({ hy: 0.78, torso: 0.75, head: -0.3, t1: 1.6, k1: 2.0, t2: 0.1, k2: 0.55, a1: 0.5, e1: 0.3, a2: 0.75, e2: 0.25 }),
  hardland: P({ hy: 0.48, torso: 0.78, head: -0.35, t1: 1.35, k1: 2.35, t2: 1.0, k2: 2.2, a1: 0.65, e1: 0.4, a2: 1.25, e2: 0.3 }),
  duck: P({ hy: 0.56, torso: 1.05, head: -0.45, t1: 1.2, k1: 1.9, t2: 0.25, k2: 1.4, a1: 0.9, e1: 0.9, a2: 1.4, e2: 1.0 }),
  caught: P({ hy: 0.86, torso: -0.3, head: 0.35, t1: 0.35, k1: 0.3, t2: -0.25, k2: 0.5, a1: 2.3, e1: 1.6, a2: 2.0, e2: 1.8 }),
};

function blendInto(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (const k of KEYS) out[k] = lerp(a[k], b[k], t);
  out.rot = lerp(a.rot, b.rot, t);
  out.spin = lerp(a.spin, b.spin, t);
  return out;
}

/** Parametric sprint cycle; `amp` scales the stride (small when accelerating from a standstill). */
export function runPose(phase: number, amp: number, out: Pose = P({})): Pose {
  const s = phase * TAU;
  const leg = (o: number): [number, number] => {
    const ss = s + o;
    const thigh = 0.2 + 0.72 * amp * Math.sin(ss);
    const swing = Math.max(0, Math.cos(ss + 0.3));
    const knee = 0.28 + 1.75 * amp * Math.pow(swing, 1.5);
    return [thigh, knee];
  };
  const [t1, k1] = leg(0);
  const [t2, k2] = leg(Math.PI);
  out.t1 = t1;
  out.k1 = k1;
  out.t2 = t2;
  out.k2 = k2;
  const arm = (o: number): [number, number] => {
    const a = 0.2 - 0.85 * amp * Math.sin(s + o);
    return [a, 1.15 + 0.55 * clamp(a / 0.9, 0, 1) + 0.15 * (1 - amp)];
  };
  [out.a1, out.e1] = arm(0);
  [out.a2, out.e2] = arm(Math.PI);
  out.torso = 0.08 + 0.2 * amp;
  out.head = -0.12 * amp;
  out.hx = 0;
  out.hy = 0.86 - 0.045 * amp * Math.cos(2 * (s - Math.PI / 2 - 0.4));
  out.rot = 0;
  out.spin = 1;
  return out;
}

const tmpA = P({});
const tmpB = P({});

/** Target pose for the runner's current state. */
export function targetPose(p: Player, time: number, out: Pose): Pose {
  const st = p.state;
  switch (st) {
    case 'idle': {
      blendInto(out, POSES.idle, POSES.idle, 0);
      out.torso += Math.sin(time * 1.9) * 0.02;
      out.a1 += Math.sin(time * 1.9) * 0.03;
      return out;
    }
    case 'run': {
      const amp = clamp(p.vx / 7.5, 0.5, 1.08);
      runPose(p.runPhase, amp, out);
      if (p.landImpact > 0) blendInto(out, out, POSES.hardland, p.landImpact * 0.45);
      return out;
    }
    case 'air': {
      if (p.trick) {
        const k = clamp(p.trick.t / p.trick.dur, 0, 1);
        const e = easeInOutSine(k);
        if (p.trick.kind === 'twist') {
          blendInto(out, POSES.layout, POSES.layout, 0);
          out.spin = Math.cos(e * TAU);
          return out;
        }
        blendInto(out, POSES.tuck, POSES.tuck, 0);
        const into = smoothstep(k / 0.18) * smoothstep((1 - k) / 0.12);
        blendInto(out, POSES.apex, POSES.tuck, into);
        out.rot = (p.trick.kind === 'frontflip' ? 1 : -1) * e * TAU;
        return out;
      }
      if (p.fastFall || p.time - p.rollPrepT < 0.42) return blendInto(out, POSES.apex, POSES.rollPrep, 1);
      const u = clamp((p.vy + 9) / 20, 0, 1);
      if (u > 0.5) return blendInto(out, POSES.apex, POSES.jumpUp, (u - 0.5) * 2);
      return blendInto(out, POSES.fallReach, POSES.apex, u * 2);
    }
    case 'slide':
      blendInto(out, POSES.slide, POSES.slide, 0);
      out.a2 += Math.sin(time * 14) * 0.05;
      return out;
    case 'roll': {
      const k = clamp(p.stateT / 0.44, 0, 1);
      blendInto(out, POSES.tuck, POSES.tuck, 0);
      out.hy = 0.5;
      out.rot = easeInOutSine(k) * TAU;
      return out;
    }
    case 'move': {
      const m = p.move!;
      const u = clamp(m.t / m.dur, 0, 1);
      switch (m.kind) {
        case 'vault': {
          if (u < m.uA) return blendInto(out, runPose(p.runPhase, 1, tmpA), POSES.vaultPlant, smoothstep(u / m.uA));
          if (u < m.uB) return blendInto(out, POSES.vaultPlant, POSES.vaultOver, smoothstep((u - m.uA) / (m.uB - m.uA) * 1.6));
          return blendInto(out, POSES.vaultOver, POSES.fallReach, smoothstep((u - m.uB) / (1 - m.uB)));
        }
        case 'climb': {
          if (u < m.uA) return blendInto(out, runPose(p.runPhase, 1, tmpA), POSES.wallRun, smoothstep(u / Math.max(0.01, m.uA)) * 0.6);
          if (u < m.uB) {
            const k = (u - m.uA) / (m.uB - m.uA);
            blendInto(tmpB, POSES.wallRun, POSES.hang, smoothstep(k));
            // alternate feet on the wall
            tmpB.t1 += Math.sin(k * Math.PI * 2) * 0.35;
            tmpB.t2 -= Math.sin(k * Math.PI * 2) * 0.35;
            return blendInto(out, tmpB, tmpB, 0);
          }
          return blendInto(out, POSES.hang, POSES.popOver, smoothstep((u - m.uB) / (1 - m.uB) * 1.4));
        }
        case 'ledge': {
          if (u < m.uB) return blendInto(out, POSES.hang, POSES.popOver, smoothstep(u / m.uB) * 0.5);
          return blendInto(out, POSES.hang, POSES.popOver, 0.5 + 0.5 * smoothstep((u - m.uB) / (1 - m.uB)));
        }
        case 'mantle':
          return blendInto(out, POSES.vaultPlant, POSES.mantle, smoothstep(u * 2));
      }
      return out;
    }
    case 'stumble': {
      if (p.x < p.crouchUntilX) {
        blendInto(out, POSES.duck, POSES.duck, 0);
        out.a1 += Math.sin(time * 18) * 0.3;
        return out;
      }
      const k = p.stateT;
      blendInto(out, runPose(p.runPhase + k * 1.3, 0.7, tmpA), POSES.caught, 0.45 * (1 - smoothstep(k / 0.55)));
      out.torso -= 0.25 * (1 - smoothstep(k / 0.4));
      out.a1 += Math.sin(time * 20) * 0.5;
      out.a2 += Math.cos(time * 17) * 0.5;
      return out;
    }
    case 'hardland':
      return blendInto(out, POSES.hardland, POSES.hardland, 0);
    case 'caught':
      return blendInto(out, POSES.caught, POSES.caught, 0);
    case 'dead': {
      blendInto(out, POSES.caught, POSES.apex, 0.4);
      out.a1 += Math.sin(time * 9) * 0.6;
      out.a2 += Math.cos(time * 8) * 0.6;
      out.t1 += Math.sin(time * 7) * 0.4;
      out.rot = -p.stateT * 1.6;
      return out;
    }
  }
  return out;
}

/** Smoothly follows target poses so every state change blends instead of snapping. */
export class Animator {
  pose: Pose = P({});
  private target: Pose = P({});
  private lastState = '';
  ready = false;

  update(p: Player, time: number, dt: number, intro: boolean): Pose {
    const target = intro && p.state === 'idle' ? blendInto(this.target, POSES.ready, POSES.ready, 0) : targetPose(p, time, this.target);
    const cur = this.pose;
    if (!this.ready) {
      blendInto(cur, target, target, 0);
      this.ready = true;
      return cur;
    }
    // fast follow while running keeps the cycle crisp; softer for big transitions
    let rate = 14;
    if (p.state === 'run' && this.lastState === 'run') rate = 40;
    if (p.state === 'move' || p.state === 'slide') rate = 22;
    if (p.state === 'air' && p.trick) rate = 28;
    const k = 1 - Math.exp(-rate * dt);
    for (const key of KEYS) cur[key] = lerp(cur[key], target[key], k);
    cur.spin = lerp(cur.spin, target.spin, Math.min(1, k * 2));
    const rotating = (p.state === 'air' && p.trick && p.trick.kind !== 'twist') || p.state === 'roll' || p.state === 'dead';
    if (rotating) {
      cur.rot = target.rot;
    } else {
      // unwind any leftover rotation the short way
      let r = cur.rot % TAU;
      if (r > Math.PI) r -= TAU;
      if (r < -Math.PI) r += TAU;
      cur.rot = lerp(r, 0, Math.min(1, 18 * dt));
    }
    this.lastState = p.state;
    return cur;
  }
}

export interface Joints {
  hip: [number, number];
  chest: [number, number];
  neck: [number, number];
  head: [number, number];
  knee1: [number, number];
  foot1: [number, number];
  toe1: [number, number];
  knee2: [number, number];
  foot2: [number, number];
  toe2: [number, number];
  shoulder: [number, number];
  elbow1: [number, number];
  hand1: [number, number];
  elbow2: [number, number];
  hand2: [number, number];
}

const dirDown = (a: number, len: number): [number, number] => [Math.sin(a) * len, -Math.cos(a) * len];

/** Solve joint positions (world metres, y up) for a pose with feet anchored at (x, y). */
export function solve(pose: Pose, x: number, y: number, out?: Joints): Joints {
  const B = BONES;
  const hip: [number, number] = [pose.hx, pose.hy];
  const td: [number, number] = [Math.sin(pose.torso), Math.cos(pose.torso)];
  const chest: [number, number] = [hip[0] + td[0] * B.torso, hip[1] + td[1] * B.torso];
  const ha = pose.torso + pose.head;
  const hd: [number, number] = [Math.sin(ha), Math.cos(ha)];
  const neck: [number, number] = [chest[0] + td[0] * B.neck, chest[1] + td[1] * B.neck];
  const head: [number, number] = [neck[0] + hd[0] * (B.head + 0.02), neck[1] + hd[1] * (B.head + 0.02)];
  const shoulder: [number, number] = [chest[0] - td[0] * 0.05, chest[1] - td[1] * 0.05];

  const leg = (t: number, k: number): [[number, number], [number, number], [number, number]] => {
    const kv = dirDown(t, B.thigh);
    const knee: [number, number] = [hip[0] + kv[0], hip[1] + kv[1]];
    const sa = t - k;
    const fv = dirDown(sa, B.shin);
    const foot: [number, number] = [knee[0] + fv[0], knee[1] + fv[1]];
    const tv = dirDown(sa + 1.45, B.foot);
    const toe: [number, number] = [foot[0] + tv[0], foot[1] + tv[1]];
    return [knee, foot, toe];
  };
  const arm = (a: number, e: number): [[number, number], [number, number]] => {
    const ev = dirDown(a, B.upper);
    const elbow: [number, number] = [shoulder[0] + ev[0], shoulder[1] + ev[1]];
    const hv = dirDown(a + e, B.fore);
    return [elbow, [elbow[0] + hv[0], elbow[1] + hv[1]]];
  };
  const [knee1, foot1, toe1] = leg(pose.t1, pose.k1);
  const [knee2, foot2, toe2] = leg(pose.t2, pose.k2);
  const [elbow1, hand1] = arm(pose.a1, pose.e1);
  const [elbow2, hand2] = arm(pose.a2, pose.e2);

  const j: Joints = out ?? ({} as Joints);
  const pts: Array<[keyof Joints, [number, number]]> = [
    ['hip', hip],
    ['chest', chest],
    ['neck', neck],
    ['head', head],
    ['knee1', knee1],
    ['foot1', foot1],
    ['toe1', toe1],
    ['knee2', knee2],
    ['foot2', foot2],
    ['toe2', toe2],
    ['shoulder', shoulder],
    ['elbow1', elbow1],
    ['hand1', hand1],
    ['elbow2', elbow2],
    ['hand2', hand2],
  ];
  // rotate / spin about the body's centre of mass
  const cx = hip[0];
  const cy = hip[1] + 0.12;
  const c = Math.cos(pose.rot);
  const s = Math.sin(pose.rot);
  for (const [k, v] of pts) {
    let dx = (v[0] - cx) * pose.spin;
    const dy = v[1] - cy;
    const rx = dx * c + dy * s;
    const ry = -dx * s + dy * c;
    dx = rx;
    j[k] = [x + cx + dx, y + cy + ry];
  }
  return j;
}
