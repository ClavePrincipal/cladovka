import { RNG, clamp } from '../core/math';
import { TUNING } from './tuning';
import type { LevelDef } from './levels';
import type { ZoneKind } from './tricks';
import type { BonusKind } from './levels';
import type { Building, DecorKind, HintKind, World, Zone } from './world';

const T = TUNING;
const HW = T.body.halfWidth;
const MIN_TOP = 2.5;
const MAX_TOP = 15;
const MAX_SPEED = T.runSpeed + T.flowSpeedBonus * 3;

/** Horizontal distance a base-speed jump covers before the feet drop `dh` below the take-off height. */
export function jumpReach(dh: number, vx: number = T.runSpeed): number {
  // dh > 0 means the landing is lower than the take-off.
  const vy = T.jumpVy;
  const g = T.gravity;
  const disc = vy * vy + 2 * g * dh;
  if (disc < 0) return 0;
  const t = (vy + Math.sqrt(disc)) / g;
  return vx * t;
}

type Pattern =
  | 'gap'
  | 'box'
  | 'bar'
  | 'wall'
  | 'step'
  | 'drop'
  | 'catleap'
  | 'trickgap'
  | 'rhythm'
  | 'boxgap'
  | 'bargap'
  | 'flat';

/**
 * Builds the rooftop course in small "patterns" just ahead of the camera.
 * Every pattern keeps generous runways around its feature so the course is always fair,
 * and gap widths are clamped by the actual jump arc (see jumpReach).
 */
export class Generator {
  private rng: RNG;
  cursor = 0;
  top = 6;
  private bStart = 0;
  private current: Building | null = null;
  private decoratedTo = 0;
  private railOn = false;
  /** no feature may start before this x (keeps landing zones clear after drops) */
  private clearUntil = -Infinity;
  private lastPattern: Pattern = 'flat';
  private tutorial: HintKind[] | null;
  private nextSeed = 1;
  /** no trick zone before this x */
  private nextZoneAt = 60;
  tutorialEndX = 0;

  /** level mode: where the five bonuses go, and the finish line */
  private level: LevelDef | null;
  private bonusAt: number[] = [];
  private bonusIdx = 0;
  private finished = false;

  constructor(
    private world: World,
    seed: number,
    tutorial: boolean,
    level: LevelDef | null = null,
  ) {
    this.rng = new RNG(seed);
    this.tutorial = tutorial ? ['jump', 'vault', 'slide', 'climb', 'trick', 'roll', 'zone', 'go'] : null;
    this.level = level;
    if (level) {
      const n = level.bonuses.length;
      for (let i = 0; i < n; i++) this.bonusAt.push(level.length * (0.1 + (0.78 * i) / (n - 1)));
    }
  }

  get inTutorial(): boolean {
    return this.tutorial !== null;
  }

  /** Lay down the first rooftop (starts behind the camera so the menu scene has a roof under the runner). */
  begin(): void {
    this.cursor = -40;
    this.openBuilding(-40, 6);
    this.flatRun(this.tutorial ? 52 : 46);
    this.sync();
  }

  ensure(untilX: number, distance: number): void {
    let guard = 0;
    while (this.cursor < untilX && guard++ < 64) {
      this.nextPattern(distance);
      this.sync();
    }
  }

  /** Keep the open building's span and decoration in step with the cursor. */
  private sync(): void {
    if (!this.current) return;
    this.current.x1 = Math.max(this.current.x1, this.cursor);
    if (this.cursor - this.decoratedTo > 0.5) {
      this.decorate(this.decoratedTo, this.cursor, this.top);
      this.decoratedTo = this.cursor;
    }
  }

  private openBuilding(x0: number, top: number): void {
    this.bStart = x0;
    this.cursor = x0;
    this.top = top;
    this.current = { x0, x1: x0, top, seed: this.nextSeed++ };
    this.world.buildings.push(this.current);
    this.decoratedTo = x0 + 0.3;
    this.railOn = this.rng.chance(0.55);
  }

  /** Close the building being laid at the cursor; open a new one at `x0` with roof `top`. */
  private newBuilding(x0: number, top: number): void {
    this.sync();
    this.openBuilding(x0, top);
  }

  private flatRun(len: number): void {
    this.cursor += len;
  }

  private difficulty(distance: number): number {
    const L = this.level;
    if (L) return clamp(L.diff0 + L.diffSpan * clamp(this.cursor / L.length, 0, 1), 0, 1);
    return clamp(distance / 2600, 0, 1);
  }

  private clampTop(top: number): number {
    return clamp(top, MIN_TOP, MAX_TOP);
  }

  /** Pick a height change, steering away from the band limits. */
  private heightDelta(lo: number, hi: number): number {
    let dh = this.rng.range(lo, hi);
    if (this.top + dh > MAX_TOP - 0.5) dh = -Math.abs(dh);
    if (this.top + dh < MIN_TOP + 0.5) dh = Math.abs(dh);
    return dh;
  }

  private addHint(kind: HintKind, at: number, leadIn = 9): void {
    this.world.hints.push({
      kind,
      start: at - leadIn,
      at,
      respawnX: Math.max(this.bStart + 1.0, at - leadIn - 1),
      respawnY: this.top,
      done: false,
    });
  }

  /** May the next feature carry a trick zone? */
  private zoneDue(): boolean {
    return this.cursor >= this.nextZoneAt;
  }

  /**
   * Place a trick zone for a feature whose key x is `at` (gap edge, box front, bar front, wall face).
   * Windows are in runner x (feet centre) and match the ranges where the ordinary move is possible.
   */
  private zone(kind: ZoneKind, at: number, iconY: number, iconX = at): void {
    let perfect = 0;
    let x0 = 0;
    let x1 = 0;
    switch (kind) {
      case 'air':
        perfect = at - 0.45;
        x0 = at - 2.6;
        x1 = at + 0.25;
        break;
      case 'vault':
        perfect = at - HW - 1.05;
        x0 = at - HW - 2.45;
        x1 = at - HW - 0.25;
        break;
      case 'slide':
        perfect = at - HW - 1.6;
        x0 = at - HW - 2.9;
        x1 = at - HW - 0.35;
        break;
      case 'climb':
        perfect = at - HW - 1.0;
        x0 = at - HW - 1.85;
        x1 = at - HW - 0.12;
        break;
    }
    this.world.zones.push({ kind, perfectX: perfect, x0, x1, ix: iconX, iy: iconY, trick: null, state: 'idle', grade: null, t: 0 });
    this.nextZoneAt = this.cursor + this.rng.range(45, 95);
  }

  private nextPattern(distance: number): void {
    if (this.tutorial) {
      const step = this.tutorial.shift()!;
      this.tutorialPattern(step);
      if (this.tutorial.length === 0) this.tutorial = null;
      return;
    }
    const d = this.difficulty(distance);
    const r = this.rng;
    const top = this.top;
    if (this.level) {
      if (this.finished) {
        this.flatRun(40);
        return;
      }
      if (this.cursor >= this.level.length - 6) {
        this.finishLine();
        return;
      }
      if (this.bonusIdx < this.bonusAt.length && this.cursor >= this.bonusAt[this.bonusIdx]) {
        this.bonusPattern(this.level.bonuses[this.bonusIdx], this.bonusIdx, d);
        this.bonusIdx++;
        return;
      }
    }
    const options: Array<[Pattern, number]> = [
      ['gap', 3.2],
      ['box', 2.4],
      ['bar', 2.2],
      ['wall', top < MAX_TOP - 3.5 ? 1.6 : 0],
      ['step', top < MAX_TOP - 1.5 ? 0.9 : 0],
      ['drop', top > MIN_TOP + 4.8 ? 1.7 : 0],
      ['catleap', top < MAX_TOP - 3 ? 1.1 + d : 0],
      ['trickgap', top > MIN_TOP + 4.8 ? 1.2 : 0],
      ['rhythm', d > 0.25 ? 1.4 * d : 0],
      ['boxgap', d > 0.35 ? 1.6 * d : 0],
      ['bargap', d > 0.5 ? 1.3 * d : 0],
      ['flat', 0.5],
    ];
    // avoid immediate repetition of the same feature
    for (const o of options) if (o[0] === this.lastPattern) o[1] *= 0.3;
    const p = r.weighted(options);
    this.lastPattern = p;
    this.runPattern(p, d);
  }

  private approach(d: number, lo = 3.6, hi = 6): void {
    this.keepClear();
    this.flatRun(this.rng.range(lo, hi) * (1 - 0.28 * d));
  }

  /** Extend the roof until any protected landing zone is behind us. */
  private keepClear(): void {
    if (this.cursor < this.clearUntil) this.flatRun(this.clearUntil - this.cursor);
  }

  private runPattern(p: Pattern, d: number): void {
    const r = this.rng;
    switch (p) {
      case 'flat':
        this.flatRun(r.range(6, 11));
        break;
      case 'gap': {
        this.approach(d);
        const dh = r.weighted<number>([
          [0, 3],
          [-r.range(0.8, 2.0), 3],
          [r.range(0.4, 1.0), 1.4],
        ]);
        if (dh <= 0.05 && this.zoneDue()) {
          this.keepClear();
          this.zone('air', this.cursor, this.top + 2.7, this.cursor + 0.6);
        }
        this.gap(r.range(2.2, 3.0 + 1.3 * d), dh, r.chance(0.55));
        this.flatRun(r.range(4.2, 6));
        break;
      }
      case 'box':
        this.approach(d);
        if (this.zoneDue()) {
          this.keepClear();
          this.zone('vault', this.cursor, this.top + 2.55, this.cursor + 0.6);
        }
        this.box();
        if (d > 0.3 && r.chance(0.4)) {
          this.flatRun(r.range(3.6, 4.6));
          this.box();
        }
        this.flatRun(r.range(3.4, 5));
        break;
      case 'bar':
        this.approach(d);
        if (this.zoneDue()) {
          this.keepClear();
          this.zone('slide', this.cursor, this.top + 0.75, this.cursor - 1.3);
        }
        this.bar(r.range(1.3, 1.6 + 2.2 * d));
        this.flatRun(r.range(3.4, 5));
        break;
      case 'wall': {
        this.approach(d, 4, 6);
        const up = this.clampTop(this.top + r.range(1.6, 3.2));
        if (this.zoneDue() && up - this.top >= 1.5) this.zone('climb', this.cursor, up + 1.0, this.cursor - 0.2);
        this.newBuilding(this.cursor, up);
        this.flatRun(r.range(4, 6));
        break;
      }
      case 'step':
        this.approach(d, 3.5, 5.5);
        this.newBuilding(this.cursor, this.clampTop(this.top + r.range(0.6, 1.15)));
        this.flatRun(r.range(3.5, 5));
        break;
      case 'drop': {
        this.approach(d, 3.5, 5);
        const w = r.chance(0.5) ? r.range(1.2, 2.6) : 0;
        const dh = r.range(4.6, Math.min(6.8, this.top - MIN_TOP));
        const edge = this.cursor;
        const oldTop = this.top;
        this.newBuilding(this.cursor + w, this.clampTop(this.top - dh));
        this.protectLanding(edge, oldTop - this.top);
        this.flatRun(r.range(5.5, 7));
        break;
      }
      case 'catleap': {
        this.approach(d, 4.2, 6);
        const dh = r.range(1.5, 2.35);
        this.newBuilding(this.cursor + r.range(1.6, 2.6), this.clampTop(this.top + dh));
        this.flatRun(r.range(4.2, 5.5));
        break;
      }
      case 'trickgap': {
        this.approach(d, 4.5, 6.5);
        const dh = r.range(4.5, Math.min(7.5, this.top - MIN_TOP));
        if (this.zoneDue()) {
          this.keepClear();
          this.zone('air', this.cursor, this.top + 2.7, this.cursor + 0.6);
        }
        this.gap(r.range(4, 5.6), -dh, true);
        this.flatRun(r.range(6, 7.5));
        break;
      }
      case 'rhythm': {
        this.approach(d, 3.5, 5);
        const n = r.int(2, 3);
        for (let i = 0; i < n; i++) {
          this.gap(r.range(2.2, 2.9 + 0.8 * d), this.heightDelta(-0.8, 0.6), r.chance(0.3));
          this.flatRun(r.range(3.6, 5));
        }
        this.flatRun(r.range(1, 2.5));
        break;
      }
      case 'boxgap':
        this.approach(d);
        this.box();
        this.flatRun(r.range(2.8, 3.6));
        this.gap(r.range(2.4, 3.4), this.heightDelta(-1.6, 0.3), false);
        this.flatRun(r.range(4.2, 5.5));
        break;
      case 'bargap':
        this.approach(d);
        this.bar(r.range(1.3, 2.2));
        this.flatRun(r.range(3.2, 4));
        this.gap(r.range(2.4, 3.4), this.heightDelta(-1.6, 0.3), false);
        this.flatRun(r.range(4.2, 5.5));
        break;
    }
  }

  // ───────────────────────── level mode ─────────────────────────

  private finishLine(): void {
    this.keepClear();
    this.flatRun(5);
    this.world.finishX = this.cursor;
    this.flatRun(70);
    this.finished = true;
  }

  private addBonus(kind: BonusKind, idx: number, x: number, y: number, zone: Zone | null = null): void {
    this.world.bonuses.push({ x, y, kind, idx, taken: false, t: 0, zone });
  }

  /** A feature built around one of the level's five bonuses. */
  private bonusPattern(kind: BonusKind, idx: number, d: number): void {
    const r = this.rng;
    switch (kind) {
      case 'jump':
        // floating high over a clean stretch of roof: only a deliberate jump reaches it
        // (a fixed, generous run-up: never right after a landing)
        this.keepClear();
        this.flatRun(r.range(5.5, 6.5));
        this.addBonus(kind, idx, this.cursor + 3.2, this.top + 3.0);
        this.flatRun(r.range(8, 9.5));
        break;
      case 'gap': {
        this.approach(d);
        const edge = this.cursor;
        const top = this.top;
        const before = this.world.buildings.length;
        this.gap(r.range(2.3, 2.9), 0, false);
        const w = this.world.buildings.length > before ? this.cursor - edge : 2.4;
        this.addBonus(kind, idx, edge + w / 2, top + 2.65);
        this.flatRun(r.range(4.5, 6));
        break;
      }
      case 'slide': {
        this.approach(d);
        const len = r.range(1.6, 2.2);
        this.addBonus(kind, idx, this.cursor + len / 2, this.top + 0.5);
        this.bar(len);
        this.flatRun(r.range(3.6, 5));
        break;
      }
      case 'trick': {
        // a vault zone with the bonus above its icon: land the signature trick perfectly to win it
        this.approach(d);
        this.keepClear();
        this.zone('vault', this.cursor, this.top + 2.55, this.cursor + 0.6);
        const z = this.world.zones[this.world.zones.length - 1];
        this.addBonus(kind, idx, z.ix, z.iy + 1.05, z);
        this.box();
        this.flatRun(r.range(4, 5.5));
        break;
      }
    }
  }

  /** A gap of width `w` with roof change `dh` (positive = up). Width is clamped to a reachable arc. */
  private gap(w: number, dh: number, shards: boolean): void {
    this.keepClear();
    const newTop = this.clampTop(this.top + dh);
    const realDh = newTop - this.top;
    // Leave room for an early take-off (≈1.1 m) and the body width.
    const maxW = jumpReach(-realDh) - 1.1 - T.body.halfWidth * 2;
    const width = clamp(w, 1.6, maxW);
    const edge = this.cursor;
    const oldTop = this.top;
    this.newBuilding(edge + width, newTop);
    this.protectLanding(edge, oldTop - newTop);
    if (shards) this.arcShards(edge, oldTop, width, realDh);
  }

  /** A full-speed jump from `edge` dropping `drop` metres must land on clear roof. */
  private protectLanding(edge: number, drop: number): void {
    this.clearUntil = Math.max(this.clearUntil, edge + jumpReach(Math.max(0, drop), MAX_SPEED) + 1.2);
  }

  /** Shards along the arc of an ideal jump taken ~0.4 m before the edge. */
  private arcShards(edge: number, top: number, width: number, dh: number): void {
    const x0 = edge - 0.4;
    const vx = T.runSpeed;
    const n = width > 4 ? 5 : 3;
    const span = width + 0.8;
    for (let i = 0; i < n; i++) {
      const fx = 0.15 + (0.7 * i) / Math.max(1, n - 1);
      const dx = span * fx;
      const t = dx / vx;
      let y = top + T.jumpVy * t - 0.5 * T.gravity * t * t + 1.0;
      y = Math.max(y, top + dh + 1.2);
      this.world.shards.push({ x: x0 + dx, y, taken: false, phase: this.rng.next() * 6 });
    }
  }

  private box(): void {
    this.keepClear();
    const r = this.rng;
    const w = r.range(0.85, 1.6);
    const h = r.range(0.85, 1.12);
    this.world.obstacles.push({
      kind: 'box',
      x0: this.cursor,
      x1: this.cursor + w,
      y0: this.top,
      y1: this.top + h,
      seed: this.nextSeed++,
      cleared: false,
    });
    if (r.chance(0.35)) {
      this.world.shards.push({ x: this.cursor + w / 2, y: this.top + h + 0.9, taken: false, phase: r.next() * 6 });
    }
    this.cursor += w;
  }

  private bar(len: number): void {
    this.keepClear();
    const r = this.rng;
    const y0 = this.top + r.range(1.02, 1.12);
    this.world.obstacles.push({
      kind: 'bar',
      x0: this.cursor,
      x1: this.cursor + len,
      y0,
      y1: y0 + r.range(2.2, 3.4),
      seed: this.nextSeed++,
      cleared: false,
    });
    if (r.chance(0.5)) {
      const n = Math.max(1, Math.floor(len / 0.9));
      for (let i = 0; i < n; i++) {
        this.world.shards.push({
          x: this.cursor + (len * (i + 0.5)) / n,
          y: this.top + 0.45,
          taken: false,
          phase: r.next() * 6,
        });
      }
    }
    this.cursor += len;
  }

  private tutorialPattern(step: HintKind): void {
    const r = this.rng;
    switch (step) {
      case 'jump':
        this.flatRun(6);
        this.addHint('jump', this.cursor, 12);
        this.gap(2.8, 0, false);
        this.flatRun(9);
        break;
      case 'vault':
        this.flatRun(6);
        this.addHint('vault', this.cursor);
        this.box();
        this.flatRun(9);
        break;
      case 'slide':
        this.flatRun(5);
        this.addHint('slide', this.cursor);
        this.bar(2.4);
        this.flatRun(9);
        break;
      case 'climb':
        this.flatRun(5);
        this.addHint('climb', this.cursor);
        this.newBuilding(this.cursor, this.top + 3.0);
        this.flatRun(9);
        break;
      case 'trick':
        this.flatRun(6);
        this.addHint('trick', this.cursor, 11);
        this.gap(3.4, -1.8, true);
        this.flatRun(10);
        break;
      case 'roll':
        this.flatRun(5);
        this.addHint('roll', this.cursor);
        this.newBuilding(this.cursor + 1.2, this.clampTop(this.top - 4.6));
        this.flatRun(10);
        break;
      case 'zone':
        this.flatRun(7);
        this.addHint('zone', this.cursor, 12);
        this.zone('vault', this.cursor, this.top + 2.55, this.cursor + 0.6);
        this.box();
        this.flatRun(10);
        break;
      case 'go':
        this.flatRun(2);
        this.addHint('go', this.cursor, 4);
        this.tutorialEndX = this.cursor;
        this.flatRun(r.range(12, 14));
        break;
    }
  }

  // ───────────────────────── decoration ─────────────────────────

  /** Decorate the roof span [x0, x1) of the open building. */
  private decorate(x0: number, x1: number, top: number): void {
    const r = this.rng;
    const w = this.world;
    const len = x1 - x0;
    // railing along the back edge (continuous across spans of the same roof)
    if (this.railOn) {
      w.decor.push({ kind: 'rail', x: x0, y: top, w: len, h: 0.9, seed: r.int(0, 1e6) });
    }
    let x = x0 + r.range(0.5, 4);
    while (x < x1 - 1.5) {
      const kind = r.weighted<DecorKind>([
        ['antenna', 1.2],
        ['tank', 0.8],
        ['dish', 0.9],
        ['billboard', len > 9 ? 0.6 : 0],
        ['vents', 1.4],
        ['stairhouse', len > 7 ? 0.8 : 0],
        ['mast', 0.4],
        ['frame', len > 8 ? 0.45 : 0],
        ['ac', 0.7],
      ]);
      let dw = 1;
      let dh = 1;
      switch (kind) {
        case 'antenna':
          dw = 0.6;
          dh = r.range(2.5, 6);
          break;
        case 'tank':
          dw = r.range(1.8, 2.6);
          dh = r.range(3.2, 4.4);
          break;
        case 'dish':
          dw = r.range(0.9, 1.4);
          dh = r.range(1.1, 1.8);
          break;
        case 'billboard':
          dw = r.range(3.5, 6);
          dh = r.range(3.2, 4.4);
          break;
        case 'vents':
          dw = r.range(0.8, 2);
          dh = r.range(0.45, 0.9);
          break;
        case 'stairhouse':
          dw = r.range(2, 3.2);
          dh = r.range(2.4, 3);
          break;
        case 'mast':
          dw = 0.3;
          dh = r.range(7, 11);
          break;
        case 'frame':
          dw = r.range(2.2, 3.4);
          dh = r.range(5, 8.5);
          break;
        case 'ac':
          dw = r.range(1.2, 3.3);
          dh = r.range(0.8, 1.1);
          break;
      }
      if (x + dw > x1 - 0.3) break;
      w.decor.push({ kind, x, y: top, w: dw, h: dh, seed: r.int(0, 1e6) });
      x += dw + r.range(2.5, 8);
    }
    // pigeons resting on the front edge; they scatter as the runner approaches
    if (r.chance(0.3) && len > 6) {
      const n = r.int(2, 5);
      const bx = r.range(x0 + 2, x1 - 2);
      for (let i = 0; i < n; i++) {
        w.birds.push({ x: bx + i * r.range(0.3, 0.7), y: top, vx: 0, vy: 0, flying: false, t: r.next() * 10, seed: r.int(0, 1e6) });
      }
    }
  }
}
