/**
 * Signature tricks. A trick zone (a glowing marker over a gap, box, bar or wall) turns the
 * ordinary move into a showpiece if the swipe lands inside the zone's timing window.
 * Which showpiece you get depends on the tricks you own for that kind of zone.
 */
export type ZoneKind = 'air' | 'vault' | 'slide' | 'climb';

export type TrickId =
  | 'gainer'
  | 'corkscrew'
  | 'doubleFront'
  | 'doubleFull'
  | 'kong'
  | 'dash'
  | 'reverse'
  | 'kongFlip'
  | 'diveRoll'
  | 'kipUp'
  | 'wallRun'
  | 'wallFlip';

export type Grade = 'perfect' | 'good';

export interface TrickDef {
  id: TrickId;
  zone: ZoneKind;
  /** 1 = starter, 2 = pro, 3 = elite */
  tier: 1 | 2 | 3;
  points: number;
}

export const TRICKS: readonly TrickDef[] = [
  { id: 'gainer', zone: 'air', tier: 1, points: 450 },
  { id: 'corkscrew', zone: 'air', tier: 2, points: 750 },
  { id: 'doubleFront', zone: 'air', tier: 2, points: 800 },
  { id: 'doubleFull', zone: 'air', tier: 3, points: 1200 },
  { id: 'kong', zone: 'vault', tier: 1, points: 400 },
  { id: 'dash', zone: 'vault', tier: 1, points: 420 },
  { id: 'reverse', zone: 'vault', tier: 2, points: 700 },
  { id: 'kongFlip', zone: 'vault', tier: 3, points: 1150 },
  { id: 'diveRoll', zone: 'slide', tier: 1, points: 380 },
  { id: 'kipUp', zone: 'slide', tier: 2, points: 650 },
  { id: 'wallRun', zone: 'climb', tier: 1, points: 380 },
  { id: 'wallFlip', zone: 'climb', tier: 3, points: 1100 },
];

export const TRICK_BY_ID: Record<TrickId, TrickDef> = Object.fromEntries(TRICKS.map((t) => [t.id, t])) as Record<TrickId, TrickDef>;

/** Owned from the start: one per kind of zone. */
export const STARTER_TRICKS: readonly TrickId[] = ['gainer', 'kong', 'diveRoll', 'wallRun'];

/** A showpiece in progress (lives on the runner while it plays). */
export interface SpecialState {
  id: TrickId;
  zone: ZoneKind;
  t: number;
  dur: number;
  grade: Grade;
  /** progress (0..1) at which the body reaches the obstacle / the top of it; used to time the clip */
  a: number;
  b: number;
}

/** Perfect timing multiplies the trick's points. */
export const PERFECT_BONUS = 1.5;
