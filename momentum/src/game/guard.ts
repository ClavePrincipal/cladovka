import { clamp } from '../core/math';
import type { PoseSubject } from '../render/rig';
import type { Move, MoveKind, Player, PlayerState } from './player';
import { TUNING } from './tuning';

const C = TUNING.guard;
const STRIDE = 3.4;
const CAP = 1024; // ring buffer of recorded runner frames (~8.5 s at 120 Hz)

interface Rec {
  t: number;
  x: number;
  y: number;
  state: PlayerState;
  vx: number;
  vy: number;
  moveKind: MoveKind | null;
  moveU: number;
  uA: number;
  uB: number;
}

/**
 * The security guard. He follows the runner's exact route a little behind in time, so he jumps the same
 * gaps and vaults the same boxes. On the ground he runs at his own pace: run clean and the gap grows,
 * stumble or land hard and he closes in (he never copies your mistakes).
 */
export class Guard implements PoseSubject {
  active = false;
  /** seconds of the runner's route between him and the runner */
  delay: number = C.startDelay;
  speed: number = C.baseSpeed;
  /** level-mode multiplier on his speed */
  speedScale = 1;
  x = -30;
  y = 0;
  prevX = -30;
  prevY = 0;
  /** render-interpolated position */
  rx = -30;
  ry = 0;
  /** the replayed runner time */
  private playT = 0;
  private buf: Rec[] = [];
  private head = 0;
  private count = 0;
  /** set when he grabs the runner */
  lunge = 0;
  /** seconds since the last shout, and what it was (0 = "stop!", 1 = "gotcha!") */
  shoutAge = 99;
  shoutKind = 0;
  private warned = false;

  // ── PoseSubject (what the animation reads)
  state: PlayerState = 'idle';
  stateT = 0;
  time = 0;
  vx = 0;
  vy = 0;
  runPhase = 0;
  landImpact = 0;
  fastFall = false;
  rollPrepT = -10;
  crouchUntilX = -Infinity;
  trick = null;
  special = null;
  move: Move | null = null;
  private moveObj: Move = { kind: 'vault', clumsy: false, t: 0, dur: 1, path: [], exitVx: 0, height: 0, uA: 0.3, uB: 0.7 };

  constructor() {
    for (let i = 0; i < CAP; i++) this.buf.push({ t: 0, x: 0, y: 0, state: 'idle', vx: 0, vy: 0, moveKind: null, moveU: 0, uA: 0, uB: 0 });
  }

  reset(px: number, py: number): void {
    this.active = false;
    this.delay = C.startDelay;
    this.x = this.prevX = this.rx = px - 30;
    this.y = this.prevY = this.ry = py;
    this.head = 0;
    this.count = 0;
    this.lunge = 0;
    this.state = 'idle';
    this.move = null;
    this.shoutAge = 99;
    this.shoutKind = 0;
    this.warned = false;
  }

  /** Record the runner after every simulation step. */
  record(p: Player): void {
    const r = this.buf[this.head];
    r.t = p.time;
    r.x = p.x;
    r.y = p.y;
    r.state = p.state;
    r.vx = p.vx;
    r.vy = p.vy;
    const m = p.move;
    r.moveKind = m ? m.kind : null;
    r.moveU = m ? clamp(m.t / m.dur, 0, 1) : 0;
    r.uA = m ? m.uA : 0;
    r.uB = m ? m.uB : 0;
    this.head = (this.head + 1) % CAP;
    this.count = Math.min(CAP, this.count + 1);
  }

  /**
   * Start the chase `delay` seconds behind. If there is no recorded route that far back yet,
   * a straight run-up along the starting roof is synthesised.
   */
  activate(p: Player, delay: number = C.startDelay): void {
    this.active = true;
    this.delay = Math.min(delay, C.maxDelay + 0.6);
    this.playT = p.time - this.delay;
    const oldest = this.count > 0 ? this.at(0) : null;
    if (!oldest || oldest.t > this.playT) {
      // prepend a run-up: the guard bursts in from behind at his own speed
      const n = Math.ceil((this.delay + 0.5) * 120);
      const recs: Rec[] = [];
      const t0 = oldest ? oldest.t : p.time;
      const x0 = oldest ? oldest.x : p.x;
      const y0 = oldest ? oldest.y : p.y;
      for (let i = n; i >= 1; i--) {
        const dt = i / 120;
        recs.push({ t: t0 - dt, x: x0 - dt * C.baseSpeed, y: y0, state: 'run', vx: C.baseSpeed, vy: 0, moveKind: null, moveU: 0, uA: 0, uB: 0 });
      }
      const keep: Rec[] = [];
      for (let i = 0; i < this.count; i++) keep.push({ ...this.at(i) });
      this.head = 0;
      this.count = 0;
      for (const r of [...recs, ...keep].slice(-CAP)) {
        Object.assign(this.buf[this.head], r);
        this.head = (this.head + 1) % CAP;
        this.count++;
      }
    }
    const s = this.sample(this.playT);
    this.x = this.prevX = this.rx = s.x;
    this.y = this.prevY = this.ry = s.y;
    this.shout(0);
  }

  shout(kind: number): void {
    this.shoutAge = 0;
    this.shoutKind = kind;
  }

  /** i-th oldest record */
  private at(i: number): Rec {
    return this.buf[(this.head - this.count + i + CAP * 2) % CAP];
  }

  private sampleOut: Rec = { t: 0, x: 0, y: 0, state: 'run', vx: 0, vy: 0, moveKind: null, moveU: 0, uA: 0, uB: 0 };

  /** Interpolated record at runner time t (binary search). */
  private sample(t: number): Rec {
    const n = this.count;
    const out = this.sampleOut;
    if (n === 0) return out;
    let lo = 0;
    let hi = n - 1;
    if (t <= this.at(0).t) return Object.assign(out, this.at(0));
    if (t >= this.at(hi).t) return Object.assign(out, this.at(hi));
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at(mid).t <= t) lo = mid;
      else hi = mid;
    }
    const a = this.at(lo);
    const b = this.at(hi);
    const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    Object.assign(out, k < 0.5 ? a : b);
    out.t = t;
    out.x = a.x + (b.x - a.x) * k;
    out.y = a.y + (b.y - a.y) * k;
    out.vx = a.vx + (b.vx - a.vx) * k;
    out.vy = a.vy + (b.vy - a.vy) * k;
    if (a.moveKind && a.moveKind === b.moveKind) out.moveU = a.moveU + (b.moveU - a.moveU) * k;
    return out;
  }

  /** 0 when far, 1 when about to grab the runner. */
  get danger(): number {
    if (!this.active) return 0;
    return clamp(1 - (this.delay - C.catchDelay) / 0.85, 0, 1);
  }

  get caught(): boolean {
    return this.active && this.delay <= C.catchDelay;
  }

  update(dt: number, p: Player, distance: number, frozen: boolean): void {
    this.time += dt;
    this.stateT += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.shoutAge += dt;
    if (!this.active) return;
    if (this.lunge > 0) {
      // the grab: carry momentum into the runner, then stop
      this.lunge += dt;
      this.vx = Math.max(0, this.vx - 16 * dt);
      this.x = Math.min(this.x + this.vx * dt, p.x - 0.45);
      this.y = p.y;
      this.setState('run');
      return;
    }
    if (frozen) {
      this.vx = Math.max(0, this.vx - 10 * dt);
      return;
    }
    this.speed = Math.min(C.maxSpeed, C.baseSpeed + (C.rampPerKm * distance) / 1000) * this.speedScale;
    const cur = this.sample(this.playT);
    // airborne and scripted moves replay in real time; on the ground he runs at his own pace
    let rate = 1;
    if (cur.state !== 'air' && cur.state !== 'move' && cur.state !== 'dead') rate = clamp(this.speed / Math.max(cur.vx, 2), 0.75, 2.4);
    this.playT += dt * rate;
    this.playT = Math.max(this.playT, p.time - C.maxDelay);
    this.delay = p.time - this.playT;
    if (this.danger > 0.7 && !this.warned && this.shoutAge > 3) {
      this.warned = true;
      this.shout(0);
    } else if (this.danger < 0.3) this.warned = false;
    const s = this.sample(this.playT);
    this.x = s.x;
    this.y = s.y;
    this.vx = (this.x - this.prevX) / Math.max(dt, 1e-4);
    this.vy = s.vy;
    // the guard never stumbles or lands hard: those frames are just running for him
    let st: PlayerState = s.state;
    if (st === 'stumble' || st === 'hardland' || st === 'idle' || st === 'caught' || st === 'dead' || st === 'roll') st = 'run';
    if (st === 'slide' && s.vx < 4) st = 'run';
    if (st !== this.state) this.setState(st);
    if (st === 'move' && s.moveKind) {
      const m = this.moveObj;
      m.kind = s.moveKind;
      m.t = s.moveU;
      m.dur = 1;
      m.uA = s.uA;
      m.uB = s.uB;
      this.move = m;
    } else {
      this.move = null;
    }
    if (st === 'run') this.runPhase = (this.runPhase + (Math.max(0, this.vx) * dt) / STRIDE) % 1;
  }

  /** Render interpolation, like the runner's. */
  interpolate(alpha: number): void {
    this.rx = this.prevX + (this.x - this.prevX) * alpha;
    this.ry = this.prevY + (this.y - this.prevY) * alpha;
  }

  grab(): void {
    this.shout(1);
    this.lunge = 1e-4;
    this.vx = Math.max(this.vx, 6);
  }

  private setState(s: PlayerState): void {
    this.state = s;
    this.stateT = 0;
  }
}
