import { clamp, smoothstep } from '../core/math';
import { TUNING } from './tuning';
import type { Grade, SpecialState, TrickId, ZoneKind } from './tricks';
import type { Building, Obstacle, World, Zone } from './world';

const T = TUNING;
const HW = T.body.halfWidth;
const STRIDE = 3.6; // metres per full run cycle (two steps)

export type Action = 'up' | 'down' | 'left' | 'right';
export type PlayerState =
  | 'idle'
  | 'run'
  | 'air'
  | 'slide'
  | 'roll'
  | 'move'
  | 'stumble'
  | 'hardland'
  | 'dead'
  | 'caught';
export type MoveKind = 'vault' | 'climb' | 'ledge' | 'mantle';
export type TrickKind = 'backflip' | 'frontflip' | 'twist';
export type StumbleCause = 'bar' | 'wall' | 'box' | 'trick';

export type PlayerEvent =
  | { type: 'jump'; edge: boolean }
  | { type: 'land'; fall: number }
  | { type: 'roll'; needed: boolean }
  | { type: 'hardland' }
  | { type: 'slide'; perfect: boolean }
  | { type: 'vault'; perfect: boolean; clumsy: boolean }
  | { type: 'climb'; clumsy: boolean }
  | { type: 'ledge' }
  | { type: 'mantle'; clumsy: boolean }
  | { type: 'trickStart'; kind: TrickKind }
  | { type: 'trick'; kind: TrickKind; chain: number; sketchy: boolean }
  | { type: 'trickFail' }
  | { type: 'stumble'; cause: StumbleCause }
  | { type: 'slam' }
  | { type: 'special'; id: TrickId; grade: Grade; zone: ZoneKind }
  | { type: 'specialDone'; id: TrickId; grade: Grade }
  | { type: 'step'; foot: 0 | 1 }
  | { type: 'fall' };

interface PathPoint {
  u: number;
  x: number;
  y: number;
}

export interface Move {
  kind: MoveKind;
  clumsy: boolean;
  t: number;
  dur: number;
  path: PathPoint[];
  exitVx: number;
  height: number;
  /** progress markers used by the animation (u at which the body is over the obstacle / at the wall) */
  uA: number;
  uB: number;
}

export interface Trick {
  kind: TrickKind;
  t: number;
  dur: number;
}

const TRICK_DUR: Record<TrickKind, number> = {
  backflip: T.trickTime,
  frontflip: T.trickTime,
  twist: T.trickTime * 0.85,
};

export class Player {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  prevX = 0;
  prevY = 0;
  state: PlayerState = 'idle';
  stateT = 0;
  time = 0;
  targetSpeed: number = T.runSpeed;

  lastGroundT = 0;
  jumpedSinceGround = false;
  groundY = 0;
  peakY = 0;
  rollPrepT = -10;
  fastFall = false;
  trick: Trick | null = null;
  /** signature trick in progress (from a trick zone) */
  special: SpecialState | null = null;
  private nextTrick: TrickKind | null = null;
  trickChain = 0;
  /** rotation of the last completed trick, kept so the pose doesn't snap */
  move: Move | null = null;
  crouchUntilX = -Infinity;
  private pendingClimb: Building | null = null;
  private hardApplied = false;
  private buffer: Array<{ a: Action; t: number }> = [];
  runPhase = 0;
  landImpact = 0;
  airTime = 0;
  events: PlayerEvent[] = [];

  reset(x: number, y: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.vx = this.vy = 0;
    this.state = 'idle';
    this.stateT = 0;
    this.groundY = y;
    this.peakY = y;
    this.trick = null;
    this.special = null;
    this.nextTrick = null;
    this.move = null;
    this.crouchUntilX = -Infinity;
    this.pendingClimb = null;
    this.buffer.length = 0;
    this.events.length = 0;
    this.runPhase = 0;
    this.landImpact = 0;
    this.rollPrepT = -10;
    this.fastFall = false;
    this.lastGroundT = this.time;
  }

  startRunning(speed: number): void {
    this.setState('run');
    this.vx = speed;
  }

  press(a: Action): void {
    if (this.buffer.length < 6) this.buffer.push({ a, t: this.time });
  }

  get grounded(): boolean {
    return this.state === 'run' || this.state === 'slide' || this.state === 'roll' || this.state === 'stumble' || this.state === 'hardland' || this.state === 'idle';
  }

  get alive(): boolean {
    return this.state !== 'dead' && this.state !== 'caught';
  }

  isLow(): boolean {
    return this.state === 'slide' || this.state === 'roll' || this.x < this.crouchUntilX;
  }

  bodyTop(): number {
    return this.y + (this.isLow() ? T.body.lowHeight : T.body.height);
  }

  /** Is the runner underneath (or within `ahead` metres of) an overhead obstacle? */
  private underBar(world: World, ahead = 0): boolean {
    for (const o of world.obstacles) {
      if (o.kind !== 'bar') continue;
      if (this.x + HW + ahead > o.x0 && this.x - HW < o.x1 && this.y + T.body.height > o.y0 && this.y < o.y1) return true;
    }
    return false;
  }

  private setState(s: PlayerState): void {
    this.state = s;
    this.stateT = 0;
  }

  // ───────────────────────────── update ─────────────────────────────

  update(dt: number, world: World): void {
    this.time += dt;
    this.stateT += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.landImpact = Math.max(0, this.landImpact - dt * 3.5);

    if (this.state === 'idle') return;
    if (this.state === 'dead') {
      this.vy -= T.gravity * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      return;
    }
    if (this.state === 'caught') {
      this.vx = Math.max(0, this.vx - 14 * dt);
      this.x += this.vx * dt;
      return;
    }

    this.processInput(world);

    switch (this.state) {
      case 'move':
        this.updateMove(dt);
        break;
      case 'air':
        this.updateAir(dt, world);
        break;
      default:
        this.updateGround(dt, world);
        break;
    }

    if (this.state === 'run') {
      const before = this.runPhase;
      this.runPhase = (this.runPhase + (this.vx * dt) / STRIDE) % 1;
      const crossed = (p: number): boolean =>
        before < this.runPhase ? before < p && this.runPhase >= p : before < p || this.runPhase >= p;
      if (crossed(0.37)) this.events.push({ type: 'step', foot: 0 });
      if (crossed(0.87)) this.events.push({ type: 'step', foot: 1 });
    }
  }

  // ───────────────────────────── input ─────────────────────────────

  private processInput(world: World): void {
    if (this.buffer.length === 0) return;
    const keep: Array<{ a: Action; t: number }> = [];
    for (const entry of this.buffer) {
      const consumed = this.handle(entry.a, world);
      if (!consumed && this.time - entry.t < T.jumpBuffer) keep.push(entry);
    }
    this.buffer = keep;
  }

  private handle(a: Action, world: World): boolean {
    switch (this.state) {
      case 'run':
      case 'slide':
      case 'roll':
        if (this.special) return false;
        if (a === 'up') {
          if (this.underBar(world)) return false;
          this.contextUp(world);
          return true;
        }
        if (a === 'down') {
          if (this.state === 'run') {
            const z = world.zoneAt(this.x, 'slide');
            this.startSlide(world);
            if (z) this.beginSpecial(z, world);
          }
          else if (this.state === 'slide') this.stateT = Math.min(this.stateT, 0.12);
          return true;
        }
        return true;
      case 'hardland':
        if (a === 'down' && this.stateT <= T.rollWindowAfter) {
          this.startRoll(true);
          return true;
        }
        return false;
      case 'stumble':
        return false;
      case 'air':
        if (this.special) return true;
        if (a === 'up') {
          if (!this.jumpedSinceGround && this.time - this.lastGroundT <= T.coyoteTime) {
            const z = world.zoneAt(this.x, 'air');
            this.jump(world, true);
            if (z) this.beginSpecial(z, world);
            return true;
          }
          // A swipe right before touchdown is a jump request, not a flip that could never finish.
          if (this.timeToLand(world) < 0.15) return false;
          this.startTrick('backflip');
          return true;
        }
        if (a === 'right') {
          this.startTrick('frontflip');
          return true;
        }
        if (a === 'left') {
          this.startTrick('twist');
          return true;
        }
        if (a === 'down') {
          this.rollPrepT = this.time;
          this.fastFall = true;
          return true;
        }
        return true;
      case 'move':
        return false;
      default:
        return true;
    }
  }

  /** Swipe up on the ground: vault / climb / mantle if something is right ahead, otherwise jump. */
  private contextUp(world: World): void {
    const right = this.x + HW;
    const here = world.buildingAt(this.x);
    for (const o of world.obstacles) {
      if (o.kind !== 'box' || o.cleared || o.x1 < this.x) continue;
      const dist = o.x0 - right;
      const sameRoof = here !== null && o.x1 <= here.x1 + 0.01;
      if (sameRoof && dist >= -0.2 && dist <= T.vaultRange && Math.abs(o.y0 - this.y) < 0.15) {
        const z = world.zoneAt(this.x, 'vault');
        this.startVault(o, false, dist, z?.trick === 'kongFlip');
        if (z) this.beginSpecial(z, world);
        return;
      }
    }
    const next = world.nextBuildingAfter(this.x);
    if (here && next && next.x0 - here.x1 < 0.35 && next.top > this.y + 0.3) {
      const dist = next.x0 - right;
      const dh = next.top - this.y;
      if (dist <= T.climbRange) {
        if (dh <= T.stepHeight) this.startMantle(next, false);
        else {
          const z = world.zoneAt(this.x, 'climb');
          this.startClimb(next, false, z?.trick === 'wallFlip');
          if (z) this.beginSpecial(z, world);
        }
        return;
      }
    }
    const z = world.zoneAt(this.x, 'air');
    this.jump(world, false);
    if (z) this.beginSpecial(z, world);
  }

  // ───────────────────────────── signature tricks ─────────────────────────────

  /** Turn the move that just started into the zone's signature trick. */
  private beginSpecial(z: Zone, world: World): void {
    const id = z.trick;
    if (!id) return;
    const grade: Grade = Math.abs(this.x - z.perfectX) <= 0.38 ? 'perfect' : 'good';
    z.state = 'hit';
    z.grade = grade;
    z.t = 0;
    let dur = 0.7;
    let a = 0;
    let b = 1;
    switch (z.kind) {
      case 'air':
        dur = Math.max(0.42, this.timeToLand(world, 3));
        break;
      case 'vault':
      case 'climb': {
        const m = this.move;
        if (!m) return;
        dur = m.dur;
        a = m.uA;
        b = m.uB;
        break;
      }
      case 'slide': {
        let end = this.x + 2;
        for (const o of world.obstacles) if (o.kind === 'bar' && o.x1 > this.x && o.x0 < this.x + 4) end = Math.max(end, o.x1);
        const tEnd = (end + HW - this.x) / Math.max(this.vx, 4);
        dur = clamp(tEnd + 0.42, 0.7, 1.2);
        a = b = clamp(tEnd / dur, 0.2, 0.85);
        break;
      }
    }
    this.special = { id, zone: z.kind, t: 0, dur, grade, a, b };
    this.events.push({ type: 'special', id, grade, zone: z.kind });
  }

  private finishSpecial(): void {
    const s = this.special;
    if (!s) return;
    this.special = null;
    this.events.push({ type: 'specialDone', id: s.id, grade: s.grade });
  }

  private jump(world: World, coyote: boolean): void {
    let edge = coyote;
    const here = world.buildingAt(this.x);
    if (!coyote && here) {
      const next = world.nextBuildingAfter(here.x1 - 0.01);
      const gapAhead = !next || next.x0 > here.x1 + 0.3 || next.top < here.top - 0.5;
      edge = gapAhead && here.x1 - this.x <= T.edgeBonusDist + HW && here.top === this.y;
    }
    this.vy = T.jumpVy;
    this.vx = Math.max(this.vx, T.minJumpVx);
    this.setState('air');
    this.jumpedSinceGround = true;
    this.peakY = this.y;
    this.trickChain = 0;
    this.airTime = 0;
    this.fastFall = false;
    this.crouchUntilX = -Infinity;
    this.events.push({ type: 'jump', edge });
  }

  private startSlide(world: World): void {
    let perfect = false;
    for (const o of world.obstacles) {
      if (o.kind !== 'bar') continue;
      const dist = o.x0 - (this.x + HW);
      if (dist > 0.3 && dist < 2.9) perfect = true;
    }
    this.setState('slide');
    this.events.push({ type: 'slide', perfect });
  }

  private startRoll(needed: boolean): void {
    this.setState('roll');
    this.vx = Math.max(this.vx, this.targetSpeed * 0.95);
    this.events.push({ type: 'roll', needed });
  }

  private startStumble(cause: StumbleCause): void {
    this.special = null;
    this.setState('stumble');
    this.vx = cause === 'wall' ? 0 : T.stumbleSpeed;
    this.trick = null;
    this.nextTrick = null;
    this.events.push({ type: 'stumble', cause });
  }

  private startTrick(kind: TrickKind): void {
    if (this.trick) {
      if (this.trick.t / this.trick.dur > 0.55 && !this.nextTrick) this.nextTrick = kind;
      return;
    }
    this.trick = { kind, t: 0, dur: TRICK_DUR[kind] };
    this.events.push({ type: 'trickStart', kind });
  }

  /** Ballistic look-ahead: seconds until the feet would touch something (1 if nothing within `horizon`). */
  timeToLand(world: World, horizon = 0.3): number {
    let x = this.x;
    let y = this.y;
    let vy = this.vy;
    const h = 1 / 120;
    for (let t = 0; t < horizon; t += h) {
      vy -= T.gravity * h;
      const ny = y + vy * h;
      x += this.vx * h;
      if (vy <= 0) {
        const sup = world.supportBelow(x - HW * 0.6, x + HW * 0.6, y);
        if (sup > -Infinity && ny <= sup) return t;
      }
      y = ny;
    }
    return horizon > 0.3 ? horizon : 1;
  }

  // ───────────────────────────── moves ─────────────────────────────

  private beginMove(m: Omit<Move, 't'>): void {
    if (this.special && this.special.zone === 'air') this.finishSpecial();
    this.move = { ...m, t: 0 };
    this.setState('move');
    this.trick = null;
    this.nextTrick = null;
    this.crouchUntilX = -Infinity;
  }

  private startVault(o: Obstacle, clumsy: boolean, dist = 0, flip = false): void {
    o.cleared = true;
    const xs = this.x;
    const y0 = o.y0;
    const h = o.y1 - o.y0;
    const xe = o.x1 + HW + 0.5;
    const span = xe - xs;
    const speed = clumsy ? 3.6 : Math.max(this.vx, 6.8);
    let dur = span / speed + (clumsy ? 0.12 : 0);
    const uIn = clamp((o.x0 - HW * 0.5 - xs) / span, 0.05, 0.8);
    const uOut = clamp((o.x1 + HW * 0.3 - xs) / span, uIn + 0.05, 0.95);
    const path = [
      { u: 0, x: xs, y: y0 },
      { u: uIn * 0.6, x: xs + span * uIn * 0.6, y: y0 + h * 0.55 },
      { u: uIn, x: xs + span * uIn, y: y0 + h + 0.06 },
      { u: uOut, x: xs + span * uOut, y: y0 + h + 0.04 },
      { u: 1, x: xe, y: y0 },
    ];
    if (flip) {
      // pop off the box into a somersault: higher exit, longer flight
      path[4] = { u: uOut + (1 - uOut) * 0.45, x: xs + span * uOut + (xe + 1.0 - xs - span * uOut) * 0.45, y: y0 + h + 0.75 };
      path.push({ u: 1, x: xe + 1.0, y: y0 });
      dur *= 1.45;
    }
    this.beginMove({
      kind: 'vault',
      clumsy,
      dur,
      path,
      exitVx: clumsy ? 4 : Math.max(this.vx, this.targetSpeed * 0.98),
      height: h,
      uA: uIn,
      uB: uOut,
    });
    const perfect = !clumsy && dist >= T.vaultPerfect[0] && dist <= T.vaultPerfect[1];
    this.events.push({ type: 'vault', perfect, clumsy });
  }

  private startClimb(wall: Building, clumsy: boolean, flip = false): void {
    const xs = this.x;
    const y0 = this.y;
    const dh = wall.top - y0;
    const wx = wall.x0 - HW - 0.02;
    const runDist = Math.max(0, wx - xs);
    const a = runDist / Math.max(this.vx, clumsy ? 3 : 6);
    const b = (0.17 + 0.07 * dh) * (clumsy ? 2.1 : 1);
    const c = (clumsy ? 0.26 : 0.13) + (flip ? 0.26 : 0);
    const dur = a + b + c;
    const uA = a / dur;
    const uB = (a + b) / dur;
    const path = [
      { u: 0, x: xs, y: y0 },
      { u: uA, x: wx, y: y0 + 0.15 },
      { u: uB, x: wx + 0.1, y: wall.top + 0.15 },
      { u: 1, x: wall.x0 + 0.55, y: wall.top },
    ];
    if (flip) {
      // spring off the lip into a front somersault
      path[3] = { u: uB + (1 - uB) * 0.5, x: wall.x0 + 0.75, y: wall.top + 0.95 };
      path.push({ u: 1, x: wall.x0 + 1.7, y: wall.top });
    }
    this.beginMove({
      kind: 'climb',
      clumsy,
      dur,
      path,
      exitVx: clumsy ? 3.5 : Math.max(6.5, this.vx * 0.88),
      height: dh,
      uA,
      uB,
    });
    this.events.push({ type: 'climb', clumsy });
  }

  private startLedge(wall: Building): void {
    const wx = wall.x0 - HW - 0.02;
    const dh = Math.max(0, wall.top - this.y);
    const b = 0.1 + 0.075 * dh;
    const c = 0.13;
    const dur = b + c;
    const exit = Math.max(6.4, this.vx * 0.82);
    this.beginMove({
      kind: 'ledge',
      clumsy: false,
      dur,
      path: [
        { u: 0, x: wx, y: this.y },
        { u: b / dur, x: wx + 0.08, y: wall.top + 0.12 },
        { u: 1, x: wall.x0 + 0.5, y: wall.top },
      ],
      exitVx: exit,
      height: dh,
      uA: 0,
      uB: b / dur,
    });
    this.x = wx;
    this.events.push({ type: 'ledge' });
  }

  private startMantle(wall: Building, clumsy: boolean): void {
    const xs = this.x;
    const dh = wall.top - this.y;
    const dur = clumsy ? 0.4 : 0.24;
    const xe = wall.x0 + 0.5;
    this.beginMove({
      kind: 'mantle',
      clumsy,
      dur,
      path: [
        { u: 0, x: xs, y: this.y },
        { u: 0.62, x: wall.x0 - 0.05, y: wall.top + 0.12 },
        { u: 1, x: xe, y: wall.top },
      ],
      exitVx: clumsy ? 4.6 : Math.max(this.vx, 7),
      height: dh,
      uA: 0.3,
      uB: 0.62,
    });
    this.events.push({ type: 'mantle', clumsy });
  }

  private updateMove(dt: number): void {
    const m = this.move!;
    m.t += dt;
    if (this.special) this.special.t = m.t;
    const u = clamp(m.t / m.dur, 0, 1);
    const p = m.path;
    let i = 1;
    while (i < p.length - 1 && p[i].u < u) i++;
    const a = p[i - 1];
    const b = p[i];
    const k = b.u > a.u ? (u - a.u) / (b.u - a.u) : 1;
    this.x = a.x + (b.x - a.x) * k;
    this.y = a.y + (b.y - a.y) * smoothstep(k);
    if (u >= 1) {
      const end = p[p.length - 1];
      this.x = end.x;
      this.y = end.y;
      this.vx = m.exitVx;
      this.vy = 0;
      this.groundY = this.y;
      this.lastGroundT = this.time;
      this.jumpedSinceGround = false;
      this.move = null;
      this.setState('run');
      this.finishSpecial();
    }
  }

  // ───────────────────────────── ground ─────────────────────────────

  private updateGround(dt: number, world: World): void {
    const target = this.targetSpeed;
    switch (this.state) {
      case 'stumble':
        if (this.stateT > T.stumbleTime * 0.45 && !this.pendingClimb) this.vx = Math.min(target, this.vx + T.accel * 0.6 * dt);
        break;
      case 'hardland':
        if (!this.hardApplied && this.stateT > T.rollWindowAfter) {
          this.hardApplied = true;
          this.vx = Math.min(this.vx, 4.2);
          this.events.push({ type: 'hardland' });
        }
        if (this.hardApplied) this.vx = Math.min(target, this.vx + T.accel * 0.4 * dt);
        break;
      case 'slide':
        this.vx = Math.max(this.vx - 0.8 * dt, Math.min(this.vx, target * 0.92));
        break;
      default:
        if (this.vx < target) this.vx = Math.min(target, this.vx + T.accel * dt);
        else this.vx = Math.max(target, this.vx - T.decel * dt);
    }

    this.x += this.vx * dt;

    // timers
    switch (this.state) {
      case 'slide':
        if (this.special) {
          this.special.t += dt;
          if (this.special.t >= this.special.dur && !this.underBar(world, 0.6)) {
            this.setState('run');
            this.finishSpecial();
          }
          break;
        }
        // never stand up right in front of a bar
        if (this.stateT >= T.slideTime && !this.underBar(world, 0.6)) this.setState('run');
        break;
      case 'roll':
        if (this.stateT >= T.rollTime) this.setState(this.underBar(world, 1.0) ? 'slide' : 'run');
        break;
      case 'stumble':
        if (this.stateT >= T.stumbleTime * (this.pendingClimb ? 0.6 : 1)) {
          if (this.pendingClimb) {
            const w = this.pendingClimb;
            this.pendingClimb = null;
            this.startClimb(w, true);
            return;
          }
          this.setState('run');
        }
        break;
      case 'hardland':
        if (this.stateT >= T.hardLandTime + T.rollWindowAfter) this.setState('run');
        break;
    }

    if (this.groundCollisions(world)) return;

    const sup = world.supportBelow(this.x - HW * 0.6, this.x + HW * 0.6, this.y);
    if (sup < this.y - 0.01) {
      if (sup > this.y - 0.35) {
        this.y = sup;
      } else {
        // ran off an edge
        this.setState('air');
        this.vy = 0;
        this.peakY = this.y;
        this.jumpedSinceGround = false;
        this.trickChain = 0;
        this.airTime = 0;
        this.fastFall = false;
        return;
      }
    } else if (sup > this.y) {
      this.y = sup;
    }
    this.groundY = this.y;
    this.lastGroundT = this.time;
  }

  /** Returns true if a collision changed the state. */
  private groundCollisions(world: World): boolean {
    const right = this.x + HW;
    const next = world.nextBuildingAfter(this.x);
    if (next && right > next.x0 && next.top > this.y + 0.05) {
      const dh = next.top - this.y;
      this.x = next.x0 - HW - 0.01;
      if (dh <= T.stepHeight) {
        this.startMantle(next, true);
      } else {
        this.startStumble('wall');
        this.pendingClimb = next;
        this.x -= 0.08;
        this.events.push({ type: 'slam' });
      }
      return true;
    }
    for (const o of world.obstacles) {
      if (o.x0 > right + 0.1) continue;
      if (o.x1 < this.x - HW) continue;
      if (o.kind === 'box') {
        if (!o.cleared && right > o.x0 && this.y < o.y1 - 0.05 && Math.abs(o.y0 - this.y) < 0.3) {
          this.events.push({ type: 'stumble', cause: 'box' });
          this.startVault(o, true);
          return true;
        }
      } else if (right > o.x0 && this.bodyTop() > o.y0 && this.y < o.y1) {
        this.crouchUntilX = o.x1 + HW + 0.15;
        this.startStumble('bar');
        return true;
      }
    }
    return false;
  }

  // ───────────────────────────── air ─────────────────────────────

  private updateAir(dt: number, world: World): void {
    this.airTime += dt;
    if (this.special) this.special.t += dt;
    this.vy -= T.gravity * dt;
    if (this.fastFall && this.vy < 4) this.vy -= T.fastFall * dt;

    if (this.trick) {
      this.trick.t += dt;
      if (this.trick.t >= this.trick.dur) {
        this.trickChain++;
        this.events.push({ type: 'trick', kind: this.trick.kind, chain: this.trickChain, sketchy: false });
        this.trick = null;
        if (this.nextTrick) {
          const k = this.nextTrick;
          this.nextTrick = null;
          this.startTrick(k);
        }
      }
    }

    const prevRight = this.x + HW;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.y > this.peakY) this.peakY = this.y;
    const right = this.x + HW;

    // wall faces
    const next = world.nextBuildingAfter(this.prevX);
    if (next && prevRight <= next.x0 + 0.02 && right > next.x0 && this.y < next.top - 0.02 && this.prevY < next.top - 0.05) {
      const dh = next.top - this.y;
      if (dh <= T.ledgeGrab) {
        this.startLedge(next);
        return;
      }
      this.x = next.x0 - HW - 0.01;
      if (this.vx > 0) this.events.push({ type: 'slam' });
      this.vx = 0;
    }

    // obstacles
    for (const o of world.obstacles) {
      if (o.x0 > right + 0.1 || o.x1 < this.x - HW) continue;
      const overlapX = right > o.x0 && this.x - HW < o.x1;
      if (!overlapX) continue;
      if (o.kind === 'box') {
        const enteringSide = prevRight <= o.x0 + 0.05 && this.prevY < o.y1 - 0.05;
        if (enteringSide && this.y < o.y1 - 0.05 && this.bodyTop() > o.y0) {
          if (o.y1 - this.y <= 0.6) {
            this.y = o.y1;
            this.land(o.y1);
          } else {
            this.events.push({ type: 'stumble', cause: 'box' });
            this.y = o.y0;
            this.startVault(o, true);
          }
          return;
        }
      } else if (this.bodyTop() > o.y0 && this.y < o.y1) {
        if (this.vy > 0 && this.prevY + T.body.height <= o.y0 + 0.05) {
          // bonk the underside while rising
          this.y = o.y0 - T.body.height - 0.01;
          this.vy = 0;
        } else {
          this.crouchUntilX = o.x1 + HW + 0.15;
          this.y = Math.min(this.y, o.y0 - T.body.lowHeight - 0.01);
          this.vy = Math.min(this.vy, 0);
          this.vx = T.stumbleSpeed;
          this.trick = null;
          this.events.push({ type: 'stumble', cause: 'bar' });
        }
      }
    }

    // landing
    if (this.vy <= 0) {
      const sup = world.supportBelow(this.x - HW * 0.6, this.x + HW * 0.6, this.prevY);
      if (sup > -Infinity && this.y <= sup) {
        this.land(sup);
        return;
      }
      if (sup === -Infinity && this.y < this.groundY - 8) {
        this.special = null;
        this.setState('dead');
        this.events.push({ type: 'fall' });
      }
    }
  }

  private land(top: number): void {
    const fall = this.peakY - top;
    this.y = top;
    this.vy = 0;
    this.groundY = top;
    this.lastGroundT = this.time;
    this.jumpedSinceGround = false;
    this.fastFall = false;
    this.landImpact = clamp(fall / 5, 0.25, 1);

    if (this.special) {
      this.finishSpecial();
      this.rollPrepT = -10;
      if (fall > T.hardLandHeight * 0.8) {
        this.startRoll(false);
        return;
      }
      this.setState(this.x < this.crouchUntilX ? 'stumble' : 'run');
      this.events.push({ type: 'land', fall });
      return;
    }

    if (this.trick) {
      const p = this.trick.t / this.trick.dur;
      const kind = this.trick.kind;
      this.trick = null;
      this.nextTrick = null;
      if (p >= T.trickSketchy) {
        this.trickChain++;
        this.events.push({ type: 'trick', kind, chain: this.trickChain, sketchy: true });
      } else {
        this.events.push({ type: 'trickFail' });
        this.startStumble('trick');
        return;
      }
    }
    this.nextTrick = null;

    if (this.time - this.rollPrepT <= T.rollWindowBefore) {
      this.rollPrepT = -10;
      this.startRoll(fall > T.hardLandHeight * 0.75);
      return;
    }
    if (fall > T.hardLandHeight) {
      this.hardApplied = false;
      this.setState('hardland');
      this.events.push({ type: 'land', fall });
      return;
    }
    this.setState(this.x < this.crouchUntilX ? 'stumble' : 'run');
    this.events.push({ type: 'land', fall });
  }
}
