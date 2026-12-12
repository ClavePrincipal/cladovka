import { clamp, damp } from '../core/math';
import { Camera } from './camera';
import { Guard } from './guard';
import { Generator } from './generator';
import { Particles } from './particles';
import { Player, type Action, type PlayerEvent, type TrickKind } from './player';
import { PERFECT_BONUS, STARTER_TRICKS, TRICKS, TRICK_BY_ID, type Grade, type TrickId, type ZoneKind } from './tricks';
import { TARGET_RUN_SPEED, TUNING } from './tuning';
import { BONUSES_PER_LEVEL, type LevelDef } from './levels';
import { World, type Bonus, type Hint } from './world';

const T = TUNING;

const popcount = (m: number): number => {
  let n = 0;
  for (let i = 0; i < BONUSES_PER_LEVEL; i++) if (m & (1 << i)) n++;
  return n;
};

export type GameMode = 'menu' | 'intro' | 'play' | 'over';

export type PopupKey =
  | 'edge'
  | 'vault'
  | 'perfect'
  | 'slide'
  | 'climb'
  | 'ledge'
  | 'mantle'
  | 'roll'
  | TrickKind
  | 'sketchy'
  | 'flow'
  | 'stumble'
  | 'hardland'
  | 'trickFail';

export interface Popup {
  key: PopupKey;
  points: number;
  chain: number;
  x: number;
  y: number;
  t: number;
  accent: boolean;
}

export type FxEvent =
  | PlayerEvent
  | { type: 'shard'; combo: number }
  | { type: 'flowUp'; level: number }
  | { type: 'flowBreak' }
  | { type: 'caught' }
  | { type: 'bonus'; idx: number; count: number }
  | { type: 'finish' }
  | { type: 'revive' }
  | { type: 'start' }
  | { type: 'birds' }
  | { type: 'hintDone' }
  | { type: 'tutorialDone' }
  | { type: 'gameOver' };

/** The name card shown while a signature trick plays. */
export interface TrickCard {
  id: TrickId;
  grade: Grade;
  points: number;
  t: number;
  done: boolean;
}

export interface RunStats {
  distance: number;
  score: number;
  shards: number;
  tricks: number;
  specials: number;
  perfects: number;
  bestChain: number;
  moves: number;
  stumbles: number;
  maxFlow: number;
  cause: 'fall' | 'caught' | 'finish' | null;
  time: number;
  /** level mode: bonuses collected this run (bit i = bonus i) */
  bonusMask: number;
  bonuses: number;
}

export interface GameOptions {
  seed?: number;
  tutorial?: boolean;
  /** story mode level (fixed seed, finish line, five bonuses) */
  level?: LevelDef | null;
}

/** Headless game simulation (no DOM): rendering, audio and UI only observe it. */
export class Game {
  world = new World();
  player = new Player();
  guard = new Guard();
  camera = new Camera();
  particles = new Particles();
  gen!: Generator;
  popups: Popup[] = [];
  fx: FxEvent[] = [];

  mode: GameMode = 'menu';
  modeT = 0;
  time = 0;
  timeScale = 1;
  private slowPulse = 0;
  private acc = 0;

  startX = 0;
  distance = 0;
  score = 0;
  flow = 0;
  combo = 0;
  private lastGainT = 0;
  stats: RunStats = Game.emptyStats();
  tutorial = false;
  /** the second chance has been used this run */
  revived = false;
  level: LevelDef | null = null;
  activeHint: Hint | null = null;
  hintSlow = false;
  goBanner = 0;
  /** tricks the player owns (set by the app from the save) */
  ownedTricks: TrickId[] = [...STARTER_TRICKS];
  private trickRot: Record<ZoneKind, number> = { air: 0, vault: 0, slide: 0, climb: 0 };
  private specialSlow = 0;
  trickCard: TrickCard | null = null;
  private overDelay = 0;
  private runnerSpeed = 0;
  /** interpolated render position */
  rx = 0;
  ry = 0;

  static emptyStats(): RunStats {
    return { distance: 0, score: 0, shards: 0, tricks: 0, specials: 0, perfects: 0, bestChain: 0, moves: 0, stumbles: 0, maxFlow: 0, cause: null, time: 0, bonusMask: 0, bonuses: 0 };
  }

  get flowLevel(): number {
    return Math.min(3, Math.floor(this.flow));
  }

  get multiplier(): number {
    return 1 + this.flowLevel;
  }

  /** Build a fresh course with the runner standing at its start (menu / attract state). */
  setup(opts: GameOptions = {}): void {
    this.level = opts.tutorial ? null : (opts.level ?? null);
    const seed = this.level ? this.level.seed : (opts.seed ?? (Math.random() * 1e9) | 0);
    this.tutorial = !!opts.tutorial;
    this.world.reset();
    this.particles.clear();
    this.popups.length = 0;
    this.fx.length = 0;
    this.gen = new Generator(this.world, seed, this.tutorial, this.level);
    this.gen.begin();
    this.player.reset(0, this.world.buildingAt(0)!.top);
    this.startX = 0;
    this.distance = 0;
    this.score = 0;
    this.flow = 0;
    this.combo = 0;
    this.stats = Game.emptyStats();
    this.timeScale = 1;
    this.slowPulse = 0;
    this.activeHint = null;
    this.hintSlow = false;
    this.goBanner = 0;
    this.overDelay = 0;
    this.revived = false;
    this.trickCard = null;
    this.specialSlow = 0;
    this.gen.ensure(80, 0);
    this.guard.reset(this.player.x, this.player.y);
    this.guard.speedScale = this.level ? this.level.guard : 1;
    this.camera.focus = 1;
    this.camera.snap(this.player, this.world);
    this.rx = this.player.x;
    this.ry = this.player.y;
    this.mode = 'menu';
    this.modeT = 0;
  }

  /** Begin the run: short intro (runner sets off, the guard bursts in from behind). */
  start(): void {
    this.mode = 'intro';
    this.modeT = 0;
    this.fx.push({ type: 'start' });
  }

  /** A tap is a jump on the ground (or right before touchdown); it never triggers air tricks. */
  input(a: Action | 'tap'): void {
    if (this.mode !== 'play' && this.mode !== 'intro') return;
    const p = this.player;
    if (a === 'tap') {
      const coyote = p.state === 'air' && !p.jumpedSinceGround && p.time - p.lastGroundT <= T.coyoteTime;
      const nearLanding = p.state === 'air' && p.timeToLand(this.world) < 0.15;
      if (p.grounded || p.state === 'move' || coyote || nearLanding) p.press('up');
      return;
    }
    p.press(a);
  }

  /** Advance by real elapsed time; runs the fixed-step simulation. */
  update(realDt: number): void {
    const dt = Math.min(realDt, 0.1);
    // time scale eases so slow motion never snaps
    let wantScale = 1;
    if (this.hintSlow) wantScale = 0.2;
    if (this.slowPulse > 0) {
      this.slowPulse -= dt;
      wantScale = Math.min(wantScale, 0.45);
    }
    if (this.specialSlow > 0) {
      this.specialSlow -= dt;
      wantScale = Math.min(wantScale, 0.32);
    }
    if (this.mode === 'over' || (this.mode === 'play' && !this.player.alive)) wantScale = 0.35;
    this.timeScale = damp(this.timeScale, wantScale, wantScale < this.timeScale ? 18 : 6, dt);

    this.acc += dt * this.timeScale;
    const h = T.step;
    let steps = 0;
    while (this.acc >= h && steps < 24) {
      this.step(h);
      this.acc -= h;
      steps++;
    }
    if (steps === 24) this.acc = 0;
    const alpha = this.acc / h;
    this.rx = this.player.prevX + (this.player.x - this.player.prevX) * alpha;
    this.ry = this.player.prevY + (this.player.y - this.player.prevY) * alpha;
    this.guard.interpolate(alpha);
    this.camera.focus = this.mode === 'menu' ? 1 : this.player.special ? 0.22 : 0;
    this.camera.update(dt * Math.max(0.35, this.timeScale), this.player, this.world, this.flowLevel, this.rx, this.ry);
  }

  step(dt: number): void {
    this.time += dt;
    this.modeT += dt;
    const p = this.player;

    if (this.mode === 'intro') {
      const runDelay = this.tutorial ? 0.35 : 0.95;
      // explosive first step out of the crouch
      if (this.modeT >= runDelay && p.state === 'idle') p.startRunning(3.2);
      if (p.state !== 'idle') {
        this.mode = 'play';
        this.modeT = 0;
        if (!this.tutorial) this.guard.activate(p, T.guard.maxDelay + 0.6);
      }
    }

    if (this.mode === 'play' || this.mode === 'over' || this.mode === 'intro') {
      p.targetSpeed = TARGET_RUN_SPEED(this.flowLevel);
      const before = p.x;
      p.update(dt, this.world);
      if (p.state !== 'idle') this.guard.record(p);
      this.runnerSpeed = (p.x - before) / dt;
      for (const e of p.events) this.onPlayerEvent(e);
      p.events.length = 0;

      if (this.mode === 'play') {
        this.distance = Math.max(this.distance, p.x - this.startX);
        this.stats.time += dt;
        this.collectShards();
        this.collectBonuses();
        this.updateFlow(dt);
        this.updateHints();
        const fin = this.world.finishX;
        if (fin !== null && p.x >= fin && p.alive) {
          this.finishRun();
        } else if (this.guard.caught && p.alive) {
          p.state = 'caught';
          p.stateT = 0;
          p.special = null;
          this.guard.grab();
          this.endRun('caught');
        }
      } else if (this.mode === 'over') {
        this.overDelay -= dt;
      }
    }

    const frozen = this.mode !== 'play' || !p.alive;
    this.guard.update(dt, p, this.distance, frozen);
    if (this.goBanner > 0) this.goBanner -= dt;

    this.gen.ensure(Math.max(this.camera.right, p.x + 32) + 45, this.distance);
    this.world.prune(Math.min(this.camera.left, p.x - 12) - 25);
    this.updateBirds(dt);
    this.updateZones(dt);
    if (this.trickCard) {
      this.trickCard.t += dt;
      if (this.trickCard.done && this.trickCard.t > 1.6) this.trickCard = null;
    }
    this.particles.update(dt);
    for (const pp of this.popups) pp.t += dt;
    if (this.popups.length && this.popups[0].t > 1.4) this.popups.shift();

    if (this.mode === 'play' && p.state === 'run' && this.flowLevel >= 2 && Math.random() < dt * 30) {
      this.particles.spawn('spark', p.x - 0.3, p.y + 0.9 + (Math.random() - 0.5) * 0.8, -3 - Math.random() * 3, 0, 0.25, 0.04, 0, 1);
    }
  }

  /** Level complete: the runner crosses the line and keeps running out in slow motion. */
  private finishRun(): void {
    if (this.mode !== 'play') return;
    this.mode = 'over';
    this.modeT = 0;
    this.overDelay = 1.6;
    this.stats.cause = 'finish';
    this.stats.distance = Math.floor(this.distance);
    this.stats.score = this.totalScore;
    this.player.special = null;
    this.camera.punch = 0.6;
    this.fx.push({ type: 'finish' });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 3 + Math.random() * 5;
      this.particles.spawn('shard', this.player.x, this.player.y + 1.2, Math.cos(a) * v, Math.sin(a) * v + 3, 0.9, 0.09, -6, 4);
    }
  }

  /** Progress to the finish line, 0..1 (level mode). */
  get progress(): number {
    return this.level ? clamp(this.distance / this.level.length, 0, 1) : 0;
  }

  private takeBonus(b: Bonus): void {
    b.taken = true;
    b.t = 0;
    this.stats.bonusMask |= 1 << b.idx;
    this.stats.bonuses = popcount(this.stats.bonusMask);
    this.score += 250 * this.multiplier;
    this.flow = Math.min(T.flow.max, this.flow + 0.25);
    this.fx.push({ type: 'bonus', idx: b.idx, count: this.stats.bonuses });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.particles.spawn('shard', b.x, b.y, Math.cos(a) * 4, Math.sin(a) * 4, 0.55, 0.1, 0, 4);
    }
  }

  private collectBonuses(): void {
    const p = this.player;
    const cx = p.x;
    const cy = p.y + (p.isLow() ? 0.45 : 0.95);
    for (const b of this.world.bonuses) {
      if (b.taken) {
        b.t += T.step;
        continue;
      }
      if (b.kind === 'trick') continue;
      const dx = b.x - cx;
      const dy = b.y - cy;
      if (dx * dx + dy * dy < 0.9 * 0.9) this.takeBonus(b);
    }
  }

  private endRun(cause: 'fall' | 'caught'): void {
    if (this.mode !== 'play') return;
    this.mode = 'over';
    this.modeT = 0;
    this.overDelay = 1.1;
    this.stats.cause = cause;
    this.stats.distance = Math.floor(this.distance);
    this.stats.score = this.totalScore;
    this.fx.push({ type: cause === 'caught' ? 'caught' : 'gameOver' });
    if (cause === 'fall') this.camera.freezeAt(this.player.groundY + 1.5);
    if (cause === 'caught') this.camera.shake(0.35);
  }

  /** A second chance may still be taken this run (endless or a level, never the tutorial). */
  get canRevive(): boolean {
    return this.mode === 'over' && !this.tutorial && !this.revived && (this.stats.cause === 'fall' || this.stats.cause === 'caught');
  }

  /**
   * Second chance: the runner is put back on a clear stretch of roof just ahead of where the run
   * ended and sets off again; the guard restarts from far behind. Score, time and bonuses are kept.
   */
  revive(): boolean {
    if (!this.canRevive) return false;
    const p = this.player;
    const from = Math.max(p.x, this.startX + this.distance) - 1;
    this.gen.ensure(from + 120, this.distance);
    const spot = this.safeSpot(from);
    if (!spot) return false;
    this.revived = true;
    p.reset(spot.x, spot.y);
    this.guard.reset(spot.x, spot.y);
    this.camera.snap(p, this.world);
    this.rx = p.x;
    this.ry = p.y;
    this.stats.cause = null;
    this.overDelay = 0;
    this.combo = 0;
    this.flow = Math.min(this.flow, 1);
    this.trickCard = null;
    this.popups.length = 0;
    this.mode = 'intro';
    this.modeT = 0;
    this.fx.push({ type: 'revive' });
    return true;
  }

  /** First roof stretch after x that is long enough to restart on, with no obstacle right ahead. */
  private safeSpot(x: number): { x: number; y: number } | null {
    for (const b of this.world.buildings) {
      if (b.x1 < x + 8) continue;
      let sx = Math.max(b.x0 + 1.2, x + 1);
      while (sx + 7 <= b.x1) {
        const block = this.world.obstacles.find((o) => o.x1 > sx - 0.8 && o.x0 < sx + 6.5);
        if (!block) return { x: sx, y: b.top };
        sx = block.x1 + 1.2;
      }
    }
    return null;
  }

  /** True once the end-of-run screen should be shown. */
  get overReady(): boolean {
    return this.mode === 'over' && this.overDelay <= 0;
  }

  get totalScore(): number {
    return Math.floor(this.score + this.distance * 5);
  }

  // ───────────────────────────── scoring / flow ─────────────────────────────

  private gain(key: PopupKey, points: number, flowGain: number, chain = 0, accent = false): void {
    const pts = Math.round(points * this.multiplier);
    this.score += pts;
    this.combo++;
    this.stats.moves++;
    this.stats.bestChain = Math.max(this.stats.bestChain, this.combo);
    const levelBefore = this.flowLevel;
    this.flow = Math.min(T.flow.max, this.flow + flowGain);
    this.stats.maxFlow = Math.max(this.stats.maxFlow, this.flowLevel);
    this.lastGainT = this.time;
    if (this.flowLevel > levelBefore) {
      this.fx.push({ type: 'flowUp', level: this.flowLevel });
      this.camera.punch = 0.6;
    }
    this.popup(key, pts, chain, accent);
  }

  private popup(key: PopupKey, points: number, chain = 0, accent = false): void {
    const p = this.player;
    this.popups.push({ key, points, chain, x: p.x, y: p.y + 2.3, t: 0, accent });
    if (this.popups.length > 5) this.popups.shift();
  }

  private breakFlow(key: PopupKey): void {
    this.stats.stumbles++;
    const had = this.flow > 0.05 || this.combo > 0;
    this.flow = Math.max(0, Math.floor(this.flow) - T.flow.breakPenalty);
    this.combo = 0;
    if (had) this.fx.push({ type: 'flowBreak' });
    this.popup(key, 0);
  }

  private updateFlow(dt: number): void {
    if (this.time - this.lastGainT > T.flow.decayDelay) this.flow = Math.max(0, this.flow - T.flow.decay * dt);
  }

  private onPlayerEvent(e: PlayerEvent): void {
    this.fx.push(e);
    const p = this.player;
    const P = this.particles;
    const scoring = this.mode === 'play';
    switch (e.type) {
      case 'jump':
        P.dust(p.x, p.y, 5, 2.5);
        if (e.edge && scoring) {
          this.gain('edge', 40, 0.15);
          P.sparks(p.x + 0.2, p.y + 0.05, 6, 3);
        }
        this.completeHint('jump');
        break;
      case 'land':
        P.dust(p.x, p.y, Math.min(14, 4 + Math.floor(e.fall * 2)), 2 + e.fall * 0.6, 0);
        if (e.fall > 3) this.camera.shake(0.05 + e.fall * 0.012);
        break;
      case 'roll':
        P.dust(p.x, p.y, 8, 3, 0);
        if (e.needed && scoring) this.gain('roll', 120, 0.25);
        this.completeHint('roll');
        break;
      case 'hardland':
        this.camera.shake(0.18);
        if (scoring) this.breakFlow('hardland');
        break;
      case 'slide':
        P.dust(p.x, p.y, 4, 2);
        if (e.perfect && scoring) this.gain('slide', 60, 0.12);
        this.completeHint('slide');
        break;
      case 'vault':
        if (e.clumsy) break;
        if (scoring) {
          if (e.perfect) {
            this.gain('perfect', 200, 0.35, 0, true);
            this.slowPulse = 0.09;
            P.sparks(p.x + 1, p.y + 1.1, 10, 4);
          } else this.gain('vault', 100, 0.2);
        }
        this.completeHint('vault');
        break;
      case 'climb':
        if (!e.clumsy && scoring) this.gain('climb', 80, 0.2);
        this.completeHint('climb');
        break;
      case 'ledge':
        if (scoring) this.gain('ledge', 120, 0.25);
        this.completeHint('climb');
        break;
      case 'mantle':
        if (!e.clumsy && scoring) this.gain('mantle', 40, 0.1);
        break;
      case 'trickStart':
        this.completeHint('trick');
        break;
      case 'special': {
        // the showpiece: slow-motion, flash, name card
        this.specialSlow = 0.3;
        this.camera.punch = -0.4;
        this.trickCard = { id: e.id, grade: e.grade, points: 0, t: 0, done: false };
        if (e.grade === 'perfect') {
          for (const b of this.world.bonuses) if (!b.taken && b.zone && b.zone.state === 'hit') this.takeBonus(b);
        }
        // the name card speaks for this moment: drop the ordinary label of the move it replaced
        for (let i = this.popups.length - 1; i >= 0; i--) if (this.popups[i].t < 0.05) this.popups.splice(i, 1);
        P.sparks(p.x + 0.4, p.y + 1.2, e.grade === 'perfect' ? 16 : 9, 5);
        this.completeHint('zone');
        break;
      }
      case 'specialDone': {
        const def = TRICK_BY_ID[e.id];
        const bonus = e.grade === 'perfect' ? PERFECT_BONUS : 1;
        this.stats.specials++;
        if (e.grade === 'perfect') this.stats.perfects++;
        if (scoring) {
          const pts = Math.round(def.points * bonus);
          this.gain(e.grade === 'perfect' ? 'perfect' : 'vault', pts, e.grade === 'perfect' ? 0.75 : 0.55, 0, true);
          this.popups.pop();
          if (this.trickCard && this.trickCard.id === e.id) {
            this.trickCard.points = Math.round(pts * this.multiplier);
            this.trickCard.done = true;
            this.trickCard.t = 0;
          }
        }
        this.camera.punch = 0.5;
        P.sparks(p.x, p.y + 0.9, 14, 5);
        break;
      }
      case 'trick':
        this.stats.tricks++;
        if (scoring) this.gain(e.sketchy ? 'sketchy' : e.kind, (e.sketchy ? 120 : 250) * e.chain, e.sketchy ? 0.15 : 0.35, e.chain, !e.sketchy);
        P.sparks(p.x, p.y + 0.9, e.sketchy ? 5 : 12, 4.5);
        break;
      case 'trickFail':
        this.camera.shake(0.2);
        if (scoring) this.breakFlow('trickFail');
        break;
      case 'stumble':
        this.camera.shake(e.cause === 'wall' ? 0.22 : 0.12);
        P.dust(p.x + 0.2, p.y, 6, 2.5);
        if (scoring) this.breakFlow('stumble');
        break;
      case 'slam':
        this.camera.shake(0.25);
        break;
      case 'step':
        if (this.flowLevel >= 1 || Math.random() < 0.35) P.dust(p.x - 0.1, p.y, 1, 1.2);
        break;
      case 'fall':
        if (this.tutorial && (this.gen.inTutorial || this.world.hints.some((h) => !h.done))) {
          this.respawn();
        } else {
          this.endRun('fall');
        }
        break;
    }
  }

  private collectShards(): void {
    const p = this.player;
    const cx = p.x;
    const cy = p.y + (p.isLow() ? 0.45 : 0.95);
    for (const s of this.world.shards) {
      if (s.taken) continue;
      const dx = s.x - cx;
      if (dx > 1 || dx < -1) continue;
      const dy = s.y - cy;
      if (dx * dx + dy * dy < 0.85 * 0.85) {
        s.taken = true;
        this.stats.shards++;
        this.score += 20 * this.multiplier;
        this.flow = Math.min(T.flow.max, this.flow + 0.03);
        this.fx.push({ type: 'shard', combo: this.combo });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this.particles.spawn('shard', s.x, s.y, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0.35, 0.08, 0, 4);
        }
      }
    }
  }

  // ───────────────────────────── trick zones ─────────────────────────────

  /** Give upcoming zones a trick (rotating through the owned ones), and mark the ones the runner passed. */
  private updateZones(dt: number): void {
    const px = this.player.x;
    for (const z of this.world.zones) {
      z.t += dt;
      if (!z.trick && z.x0 < px + 70) z.trick = this.pickTrick(z.kind);
      if (z.state === 'idle' && px > z.x1 + 0.05 && this.mode === 'play') {
        z.state = 'miss';
        z.t = 0;
      }
    }
  }

  private pickTrick(kind: ZoneKind): TrickId | null {
    const owned = TRICKS.filter((t) => t.zone === kind && this.ownedTricks.includes(t.id));
    if (owned.length === 0) return null;
    const i = this.trickRot[kind]++ % owned.length;
    return owned[i].id;
  }

  // ───────────────────────────── tutorial ─────────────────────────────

  private completeHint(kind: Hint['kind']): void {
    const h = this.activeHint;
    if (h && !h.done && h.kind === kind) {
      h.done = true;
      this.hintSlow = false;
      this.fx.push({ type: 'hintDone' });
    }
  }

  private updateHints(): void {
    const p = this.player;
    this.hintSlow = false;
    this.activeHint = null;
    for (const h of this.world.hints) {
      if (h.done) continue;
      if (p.x < h.start) break;
      this.activeHint = h;
      const air = p.state === 'air';
      switch (h.kind) {
        case 'jump':
          this.hintSlow = p.grounded && p.x > h.at - 2.4 && p.x < h.at + 0.5;
          if (p.x > h.at + 3) h.done = true;
          break;
        case 'vault':
          this.hintSlow = p.grounded && p.x > h.at - 2.3 && p.x < h.at;
          if (p.x > h.at + 2.5) h.done = true;
          break;
        case 'slide':
          this.hintSlow = p.state === 'run' && p.x > h.at - 2.6 && p.x < h.at;
          if (p.x > h.at + 3) h.done = true;
          break;
        case 'climb':
          this.hintSlow = p.state === 'run' && p.x > h.at - 1.8 && p.x < h.at;
          if (p.x > h.at + 1.5 && p.grounded) h.done = true;
          break;
        case 'trick':
          this.hintSlow = air && p.jumpedSinceGround && p.x > h.at - 0.3 && !p.trick && p.vy > -2;
          if (p.grounded && p.x > h.at + 2) h.done = true;
          break;
        case 'roll':
          this.hintSlow = air && p.x > h.at && p.time - p.rollPrepT > 0.6;
          if (p.grounded && p.x > h.at + 2) h.done = true;
          break;
        case 'zone': {
          const z = this.world.zones.find((zz) => zz.x1 > h.at - 4 && zz.x0 < h.at + 1);
          this.hintSlow = !!z && z.state === 'idle' && p.state === 'run' && p.x > z.perfectX - 0.9 && p.x < z.x1;
          if (p.x > h.at + 2.5) h.done = true;
          break;
        }
        case 'go':
          if (p.x > h.at) {
            h.done = true;
            this.goBanner = 2.2;
            this.guard.activate(p, T.guard.startDelay + 0.3);
            this.fx.push({ type: 'tutorialDone' });
          }
          break;
      }
      break;
    }
  }

  /** Tutorial is forgiving: falling puts you back at the start of the current lesson. */
  private respawn(): void {
    const p = this.player;
    let hint: Hint | null = null;
    for (const h of this.world.hints) if (h.start <= p.x) hint = h;
    if (!hint) hint = this.world.hints[0] ?? null;
    if (!hint) return;
    hint.done = false;
    p.reset(hint.respawnX, hint.respawnY);
    p.startRunning(T.runSpeed * 0.8);
    this.camera.frozenY = null;
    this.camera.snap(p, this.world);
    this.rx = p.x;
    this.ry = p.y;
  }

  // ───────────────────────────── ambience ─────────────────────────────

  private updateBirds(dt: number): void {
    const px = this.player.x;
    let scattered = false;
    for (const b of this.world.birds) {
      b.t += dt;
      if (!b.flying) {
        if (this.mode !== 'menu' && px > b.x - 7 && px < b.x + 3) {
          b.flying = true;
          const s = 0.6 + (b.seed % 100) / 100;
          b.vx = 2.5 + s * 3;
          b.vy = 3 + s * 2.5;
          scattered = true;
          if (Math.random() < 0.5) this.particles.spawn('feather', b.x, b.y + 0.2, b.vx * 0.3, 1, 1.2, 0.06, -0.8, 1.2);
        }
      } else {
        b.vy += (Math.sin(b.t * 9 + b.seed) * 3 + 0.8) * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
    }
    if (scattered) this.fx.push({ type: 'birds' });
  }

  /** Feed a moving-average of runner speed to consumers (audio etc.). */
  get speed(): number {
    return clamp(this.runnerSpeed, 0, 20);
  }
}
