import { TAU, clamp, easeInOutSine, lerp, smoothstep } from '../core/math';
import type { Move, PlayerState, Trick } from '../game/player';
import type { SpecialState } from '../game/tricks';
import { sampleSpecial } from './clips';
import { BONES, KEYS, P, POSES, blendInto, copyPose, curve, type Pose } from './pose';

export { BONES, KEYS, P, POSES, blendInto, copyPose, Clip, curve, type Pose, type PoseKey, type ClipKey } from './pose';

// ───────────────────────────── run cycle ─────────────────────────────

// One leg over a full stride, phase 0 = touchdown. [phase, thigh, knee, ankle]
const LEG: Array<[number, number, number, number]> = [
  [0.0, 0.42, 0.22, 0.14],
  [0.08, 0.14, 0.5, 0.0],
  [0.17, -0.3, 0.38, -0.45],
  [0.3, -0.52, 1.2, -0.62],
  [0.45, -0.12, 2.15, -0.42],
  [0.62, 0.72, 2.02, -0.15],
  [0.78, 1.08, 1.12, 0.06],
  [0.9, 0.8, 0.45, 0.2],
  [1.0, 0.42, 0.22, 0.14],
];
const LEG_T = LEG.map((k) => [k[0], k[1]] as const);
const LEG_K = LEG.map((k) => [k[0], k[2]] as const);
const LEG_F = LEG.map((k) => [k[0], k[3]] as const);
// pelvis height over one step (half a stride)
const BOB: Array<readonly [number, number]> = [
  [0, 0.885],
  [0.08, 0.865],
  [0.17, 0.895],
  [0.32, 0.935],
  [0.5, 0.885],
];

/** Phase at which the near foot touches down (matches the footstep events in Player). */
const CONTACT = 0.37;

const wrap = (v: number, m: number): number => ((v % m) + m) % m;

/** Sprint cycle from keyframes; `amp` scales the stride (small when accelerating from a standstill). */
export function runPose(phase: number, amp: number, out: Pose = P()): Pose {
  const a = Math.min(1, amp);
  const leg = (ph: number): [number, number, number] => {
    const u = wrap(ph - CONTACT, 1);
    return [lerp(0.05, curve(LEG_T, u, true), amp), lerp(0.25, curve(LEG_K, u, true), a), curve(LEG_F, u, true) * a];
  };
  [out.t1, out.k1, out.f1] = leg(phase);
  [out.t2, out.k2, out.f2] = leg(phase + 0.5);
  out.hy = lerp(0.9, curve(BOB, wrap(phase - CONTACT, 0.5)), a);
  const arm = (ph: number): [number, number] => {
    const c = Math.cos(TAU * (ph - CONTACT - 0.28));
    const v = 0.12 + 0.95 * amp * c;
    return [v, 1.2 + 0.5 * clamp(v / 1.05, 0, 1) + 0.2 * (1 - a)];
  };
  [out.a1, out.e1] = arm(phase);
  [out.a2, out.e2] = arm(phase + 0.5);
  out.torso = 0.1 + 0.16 * amp + 0.02 * Math.sin(TAU * 2 * phase);
  out.chest = -0.03 * amp;
  out.head = -0.16 * amp;
  out.hx = 0;
  out.rot = 0;
  out.spin = 1;
  return out;
}

// ───────────────────────────── state → pose ─────────────────────────────

/** Everything the animation needs to know about a character (the runner, or a replayed copy of it). */
export interface PoseSubject {
  state: PlayerState;
  stateT: number;
  time: number;
  vx: number;
  vy: number;
  x: number;
  runPhase: number;
  landImpact: number;
  fastFall: boolean;
  rollPrepT: number;
  crouchUntilX: number;
  trick: Trick | null;
  move: Move | null;
  special: SpecialState | null;
}

const tmpA = P();
const tmpB = P();

/** Target pose for a character's current state. */
export function targetPose(p: PoseSubject, time: number, out: Pose): Pose {
  const st = p.state;
  if (p.special && sampleSpecial(p.special, out)) return out;
  switch (st) {
    case 'idle': {
      copyPose(out, POSES.idle);
      const b = Math.sin(time * 1.9);
      out.chest += b * 0.015;
      out.hy += b * 0.004;
      out.a1 += b * 0.03;
      out.a2 -= b * 0.02;
      out.head += Math.sin(time * 0.7) * 0.05;
      return out;
    }
    case 'run': {
      const amp = clamp(p.vx / 7.5, 0.5, 1.08);
      runPose(p.runPhase, amp, out);
      if (p.landImpact > 0) blendInto(out, out, POSES.hardland, p.landImpact * 0.4);
      return out;
    }
    case 'air': {
      if (p.trick) {
        const k = clamp(p.trick.t / p.trick.dur, 0, 1);
        const e = easeInOutSine(k);
        if (p.trick.kind === 'twist') {
          copyPose(out, POSES.layout);
          out.spin = Math.cos(e * TAU);
          return out;
        }
        const into = smoothstep(k / 0.18) * smoothstep((1 - k) / 0.14);
        blendInto(out, POSES.apex, POSES.tuck, into);
        out.rot = (p.trick.kind === 'frontflip' ? 1 : -1) * e * TAU;
        return out;
      }
      if (p.fastFall || p.time - p.rollPrepT < 0.42) return copyPose(out, POSES.rollPrep);
      const u = clamp((p.vy + 9) / 20, 0, 1);
      if (u > 0.5) return blendInto(out, POSES.apex, POSES.jumpUp, smoothstep((u - 0.5) * 2));
      return blendInto(out, POSES.fallReach, POSES.apex, smoothstep(u * 2));
    }
    case 'slide':
      copyPose(out, POSES.slide);
      out.a2 += Math.sin(time * 14) * 0.05;
      out.hy += Math.sin(time * 31) * 0.006;
      return out;
    case 'roll': {
      const k = clamp(p.stateT / 0.44, 0, 1);
      copyPose(out, POSES.tuck);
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
          if (u < m.uB) return blendInto(out, POSES.vaultPlant, POSES.vaultOver, smoothstep(((u - m.uA) / (m.uB - m.uA)) * 1.6));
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
            return copyPose(out, tmpB);
          }
          return blendInto(out, POSES.hang, POSES.popOver, smoothstep(((u - m.uB) / (1 - m.uB)) * 1.4));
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
        copyPose(out, POSES.duck);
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
      return copyPose(out, POSES.hardland);
    case 'caught': {
      copyPose(out, POSES.caught);
      out.a1 += Math.sin(time * 3) * 0.05;
      return out;
    }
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

// ───────────────────────────── animator ─────────────────────────────

/** Exact critically damped spring step: smooth, velocity-continuous, stable at any frame time. */
function spring(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const e = Math.exp(-omega * dt);
  const d = x - target;
  const tmp = (v + omega * d) * dt;
  return [target + (d + tmp) * e, (v - omega * tmp) * e];
}

/** Follows target poses through critically damped springs, so every state change blends with momentum. */
export class Animator {
  pose: Pose = P();
  private vel: Record<string, number> = {};
  private target: Pose = P();
  private lastState = '';
  private rotVel = 0;
  ready = false;

  constructor() {
    for (const k of KEYS) this.vel[k] = 0;
  }

  update(p: PoseSubject, time: number, dt: number, intro: boolean, override?: Pose | null): Pose {
    const target = override ?? (intro && p.state === 'idle' ? copyPose(this.target, POSES.ready) : targetPose(p, time, this.target));
    const cur = this.pose;
    if (!this.ready) {
      copyPose(cur, target);
      for (const k of KEYS) this.vel[k] = 0;
      this.ready = true;
      this.lastState = p.state;
      return cur;
    }
    // stiff while running so the cycle stays crisp; softer through big transitions
    let omega = 18;
    if (p.state === 'run' && this.lastState === 'run') omega = 46;
    else if (p.state === 'run') omega = 24;
    if (p.state === 'move' || p.state === 'slide') omega = 30;
    if (p.state === 'air' && p.trick) omega = 34;
    if (p.special) omega = 42;
    if (p.state === 'caught' || p.state === 'dead') omega = 12;
    if (override) omega = 20;
    for (const key of KEYS) {
      const [x, v] = spring(cur[key], this.vel[key], target[key], omega, dt);
      cur[key] = x;
      this.vel[key] = v;
    }
    cur.spin = lerp(cur.spin, target.spin, 1 - Math.exp(-omega * 1.5 * dt));
    const rotating =
      (p.state === 'air' && p.trick && p.trick.kind !== 'twist') ||
      p.state === 'roll' ||
      p.state === 'dead' ||
      (p.special !== null && Math.abs(target.rot) > 1e-3);
    if (rotating) {
      cur.rot = target.rot;
      this.rotVel = 0;
    } else {
      // unwind any leftover rotation the short way
      let r = cur.rot % TAU;
      if (r > Math.PI) r -= TAU;
      if (r < -Math.PI) r += TAU;
      const [x, v] = spring(r, this.rotVel, target.rot, 22, dt);
      cur.rot = x;
      this.rotVel = v;
    }
    this.lastState = p.state;
    return cur;
  }
}

// ───────────────────────────── solver ─────────────────────────────

export type V2 = [number, number];

/** A local drawing frame: origin plus the images of the local x/y unit axes (rotated, mirrored, scaled). */
export interface Frame {
  o: V2;
  x: V2;
  y: V2;
}

export interface Joints {
  hip: V2;
  belly: V2;
  chest: V2;
  neck: V2;
  head: V2;
  shoulder: V2;
  knee1: V2;
  ankle1: V2;
  toe1: V2;
  knee2: V2;
  ankle2: V2;
  toe2: V2;
  elbow1: V2;
  wrist1: V2;
  elbow2: V2;
  wrist2: V2;
  /** head: x = face direction, y = up through the skull */
  fHead: Frame;
  /** lower spine at the hip: x = belly side, y = up the spine */
  fTorso: Frame;
  /** upper spine at the belly */
  fChest: Frame;
  /** ankle: x = toward the toes, y = up the shin side */
  fFoot1: Frame;
  fFoot2: Frame;
  /** wrist: x = along the fingers, y = thumb side */
  fHand1: Frame;
  fHand2: Frame;
  /** +1 facing right, −1 facing left (mid-twist values in between) */
  facing: number;
  scale: number;
}

const dirDown = (a: number, len: number): V2 => [Math.sin(a) * len, -Math.cos(a) * len];
const dirUp = (a: number, len: number): V2 => [Math.sin(a) * len, Math.cos(a) * len];
const add = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]];

const newFrame = (): Frame => ({ o: [0, 0], x: [1, 0], y: [0, 1] });

export function emptyJoints(): Joints {
  const v = (): V2 => [0, 0];
  return {
    hip: v(),
    belly: v(),
    chest: v(),
    neck: v(),
    head: v(),
    shoulder: v(),
    knee1: v(),
    ankle1: v(),
    toe1: v(),
    knee2: v(),
    ankle2: v(),
    toe2: v(),
    elbow1: v(),
    wrist1: v(),
    elbow2: v(),
    wrist2: v(),
    fHead: newFrame(),
    fTorso: newFrame(),
    fChest: newFrame(),
    fFoot1: newFrame(),
    fFoot2: newFrame(),
    fHand1: newFrame(),
    fHand2: newFrame(),
    facing: 1,
    scale: 1,
  };
}

type PointKey = 'hip' | 'belly' | 'chest' | 'neck' | 'head' | 'shoulder' | 'knee1' | 'ankle1' | 'toe1' | 'knee2' | 'ankle2' | 'toe2' | 'elbow1' | 'wrist1' | 'elbow2' | 'wrist2';
const POINTS: PointKey[] = ['hip', 'belly', 'chest', 'neck', 'head', 'shoulder', 'knee1', 'ankle1', 'toe1', 'knee2', 'ankle2', 'toe2', 'elbow1', 'wrist1', 'elbow2', 'wrist2'];

/** Frame with x = (cos φ, sin φ), y = (−sin φ, cos φ). */
function setFrame(f: Frame, o: V2, phi: number): void {
  f.o = [o[0], o[1]];
  f.x = [Math.cos(phi), Math.sin(phi)];
  f.y = [-Math.sin(phi), Math.cos(phi)];
}

/**
 * Solve joint positions (world metres, y up) for a pose with the feet anchored at (x, y).
 * `scale` makes bigger or smaller characters from the same rig.
 */
export function solve(pose: Pose, x: number, y: number, out?: Joints, scale = 1): Joints {
  const B = BONES;
  const j = out ?? emptyJoints();
  const hip: V2 = [pose.hx, pose.hy];
  const belly = add(hip, dirUp(pose.torso, B.spineLow));
  const ca = pose.torso + pose.chest;
  const chest = add(belly, dirUp(ca, B.spineHigh));
  const neck = add(chest, dirUp(ca, B.neck));
  const ha = ca + pose.head;
  j.hip = hip;
  j.belly = belly;
  j.chest = chest;
  j.neck = neck;
  j.head = add(neck, dirUp(ha, B.headUp));
  j.shoulder = add(chest, dirUp(ca, -0.045));

  const leg = (t: number, k: number, f: number, o: 1 | 2): void => {
    const knee = add(hip, dirDown(t, B.thigh));
    const sa = t - k;
    const ankle = add(knee, dirDown(sa, B.shin));
    const toe = add(ankle, dirDown(sa + Math.PI / 2 + f, B.foot * 0.8));
    if (o === 1) {
      j.knee1 = knee;
      j.ankle1 = ankle;
      j.toe1 = toe;
      setFrame(j.fFoot1, ankle, sa + f);
    } else {
      j.knee2 = knee;
      j.ankle2 = ankle;
      j.toe2 = toe;
      setFrame(j.fFoot2, ankle, sa + f);
    }
  };
  const arm = (a: number, e: number, o: 1 | 2): void => {
    const elbow = add(j.shoulder, dirDown(a, B.upper));
    const wrist = add(elbow, dirDown(a + e, B.fore));
    if (o === 1) {
      j.elbow1 = elbow;
      j.wrist1 = wrist;
      setFrame(j.fHand1, wrist, a + e - Math.PI / 2);
    } else {
      j.elbow2 = elbow;
      j.wrist2 = wrist;
      setFrame(j.fHand2, wrist, a + e - Math.PI / 2);
    }
  };
  leg(pose.t1, pose.k1, pose.f1, 1);
  leg(pose.t2, pose.k2, pose.f2, 2);
  arm(pose.a1, pose.e1, 1);
  arm(pose.a2, pose.e2, 2);
  setFrame(j.fHead, j.head, -ha);
  setFrame(j.fTorso, hip, -pose.torso);
  setFrame(j.fChest, belly, -ca);

  // rotate / mirror about the body's centre of mass, then scale and place
  const cx = hip[0];
  const cy = hip[1] + 0.12;
  const c = Math.cos(pose.rot);
  const s = Math.sin(pose.rot);
  // a twist never collapses the body to a line: it snaps through a narrow frontal width instead
  const sp = (pose.spin < 0 ? -1 : 1) * Math.max(Math.abs(pose.spin), 0.3);
  const mx = (vx: number, vy: number): number => (vx * sp * c + vy * s) * scale;
  const my = (vx: number, vy: number): number => (-vx * sp * s + vy * c) * scale;
  const ox = x + cx * scale;
  const oy = y + cy * scale;
  for (const k of POINTS) {
    const v = j[k];
    const dx = v[0] - cx;
    const dy = v[1] - cy;
    j[k] = [ox + mx(dx, dy), oy + my(dx, dy)];
  }
  for (const f of [j.fHead, j.fTorso, j.fChest, j.fFoot1, j.fFoot2, j.fHand1, j.fHand2]) {
    const dx = f.o[0] - cx;
    const dy = f.o[1] - cy;
    f.o = [ox + mx(dx, dy), oy + my(dx, dy)];
    f.x = [mx(f.x[0], f.x[1]), my(f.x[0], f.x[1])];
    f.y = [mx(f.y[0], f.y[1]), my(f.y[0], f.y[1])];
  }
  j.facing = sp;
  j.scale = scale;
  return j;
}

/** Deep copy (for afterimages). */
export function cloneJoints(j: Joints): Joints {
  return JSON.parse(JSON.stringify(j)) as Joints;
}
