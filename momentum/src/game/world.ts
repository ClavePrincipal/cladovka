import type { BonusKind } from './levels';
import type { Grade, TrickId, ZoneKind } from './tricks';

/** Rooftop solid: walkable top surface, extends infinitely downward. */
export interface Building {
  x0: number;
  x1: number;
  top: number;
  seed: number;
}

/**
 * box — low rooftop unit: vault over it (swipe up) or jump it.
 * bar — hanging sign / duct: slide under it (swipe down).
 */
export type ObstacleKind = 'box' | 'bar';

export interface Obstacle {
  kind: ObstacleKind;
  x0: number;
  x1: number;
  y0: number; // bottom
  y1: number; // top
  seed: number;
  /** set once the runner has dealt with it (for scoring / tutorial) */
  cleared: boolean;
}

export interface Shard {
  x: number;
  y: number;
  taken: boolean;
  phase: number;
}

export type DecorKind =
  | 'antenna'
  | 'tank'
  | 'dish'
  | 'rail'
  | 'billboard'
  | 'vents'
  | 'stairhouse'
  | 'mast'
  | 'frame'
  | 'ac';

/** Non-interactive props, drawn on a slightly lighter "back plane" so they never read as obstacles. */
export interface Decor {
  kind: DecorKind;
  x: number;
  y: number;
  w: number;
  h: number;
  seed: number;
}

export interface Bird {
  x: number;
  y: number;
  vx: number;
  vy: number;
  flying: boolean;
  t: number;
  seed: number;
}

export type HintKind = 'jump' | 'vault' | 'slide' | 'climb' | 'roll' | 'trick' | 'zone' | 'go';

/**
 * Trick zone: a marker over a gap / box / bar / wall. Swipe while the runner is inside [x0, x1]
 * and the ordinary move becomes a signature trick; the closer to `perfectX`, the better the grade.
 */
export interface Zone {
  kind: ZoneKind;
  perfectX: number;
  x0: number;
  x1: number;
  /** icon position */
  ix: number;
  iy: number;
  /** assigned by the game from the tricks the player owns */
  trick: TrickId | null;
  state: 'idle' | 'hit' | 'miss';
  grade: Grade | null;
  /** seconds since the state changed */
  t: number;
}

/** One of the five collectibles of a level. 'trick' ones are won by landing the zone's trick perfectly. */
export interface Bonus {
  x: number;
  y: number;
  kind: BonusKind;
  /** index 0..4 within the level */
  idx: number;
  taken: boolean;
  /** seconds since taken */
  t: number;
  zone: Zone | null;
}

export interface Hint {
  kind: HintKind;
  /** x where the hint text appears */
  start: number;
  /** x of the obstacle / edge the hint is about */
  at: number;
  respawnX: number;
  respawnY: number;
  done: boolean;
}

export class World {
  buildings: Building[] = [];
  obstacles: Obstacle[] = [];
  shards: Shard[] = [];
  decor: Decor[] = [];
  birds: Bird[] = [];
  hints: Hint[] = [];
  zones: Zone[] = [];
  bonuses: Bonus[] = [];
  /** x of the finish line (level mode), null in endless mode or before it is generated */
  finishX: number | null = null;

  reset(): void {
    this.zones.length = 0;
    this.bonuses.length = 0;
    this.finishX = null;
    this.buildings.length = 0;
    this.obstacles.length = 0;
    this.shards.length = 0;
    this.decor.length = 0;
    this.birds.length = 0;
    this.hints.length = 0;
  }

  /** Index of the building whose span contains x, or -1 if x is over a gap. */
  buildingIndexAt(x: number): number {
    const b = this.buildings;
    let lo = 0;
    let hi = b.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (x < b[mid].x0) hi = mid - 1;
      else if (x >= b[mid].x1) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  buildingAt(x: number): Building | null {
    const i = this.buildingIndexAt(x);
    return i >= 0 ? this.buildings[i] : null;
  }

  /** First building that starts strictly after x. */
  nextBuildingAfter(x: number): Building | null {
    for (const b of this.buildings) if (b.x0 > x) return b;
    return null;
  }

  /**
   * Highest walkable surface under the span [x0, x1] that is at or below `y + tolerance`.
   * Returns -Infinity over a gap.
   */
  supportBelow(x0: number, x1: number, y: number, tolerance = 0.06): number {
    let best = -Infinity;
    for (const b of this.buildings) {
      if (b.x1 <= x0) continue;
      if (b.x0 >= x1) break;
      if (b.top <= y + tolerance && b.top > best) best = b.top;
    }
    for (const o of this.obstacles) {
      if (o.kind !== 'box') continue;
      if (o.x1 <= x0 || o.x0 >= x1) continue;
      if (o.y1 <= y + tolerance && o.y1 > best) best = o.y1;
    }
    return best;
  }

  /** Drop everything that is safely behind the camera. */
  prune(beforeX: number): void {
    const keep = <T>(arr: T[], pred: (t: T) => boolean): void => {
      let w = 0;
      for (let i = 0; i < arr.length; i++) if (pred(arr[i])) arr[w++] = arr[i];
      arr.length = w;
    };
    keep(this.buildings, (b) => b.x1 > beforeX);
    keep(this.obstacles, (o) => o.x1 > beforeX);
    keep(this.shards, (s) => s.x > beforeX);
    keep(this.decor, (d) => d.x + d.w > beforeX);
    keep(this.birds, (b) => b.x > beforeX - 10 && b.y < 80);
    keep(this.hints, (h) => h.at > beforeX - 30);
    keep(this.zones, (z) => z.x1 > beforeX - 10);
    keep(this.bonuses, (b) => b.x > beforeX - 10);
  }

  /** The untouched zone whose window contains x (optionally of one kind). */
  zoneAt(x: number, kind?: ZoneKind): Zone | null {
    for (const z of this.zones) {
      if (z.state !== 'idle' || !z.trick) continue;
      if (kind && z.kind !== kind) continue;
      if (x >= z.x0 && x <= z.x1) return z;
    }
    return null;
  }
}
