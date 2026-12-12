/**
 * Story mode: four districts of eight levels. Each level is a fixed, hand-tuned seed with a finish line,
 * five bonuses and a par time; the guard chases you from the first step.
 */

export interface District {
  id: string;
  ru: string;
  en: string;
  /** palette phase: 0 dawn, 1 day, 2 golden hour, 3 night */
  phase: number;
}

export const DISTRICTS: District[] = [
  { id: 'docks', ru: 'Доки', en: 'The Docks', phase: 0 },
  { id: 'downtown', ru: 'Деловой центр', en: 'Downtown', phase: 1 },
  { id: 'heights', ru: 'Высотки', en: 'The Heights', phase: 2 },
  { id: 'night', ru: 'Ночной город', en: 'Night City', phase: 3 },
];

export const LEVELS_PER_DISTRICT = 8;
export const BONUSES_PER_LEVEL = 5;

export type BonusKind = 'jump' | 'gap' | 'slide' | 'trick';

export interface LevelDef {
  id: string;
  district: number;
  index: number;
  /** 1-based number shown to the player */
  number: number;
  seed: number;
  /** metres from the start to the finish line */
  length: number;
  /** course difficulty at the start and how much it rises toward the finish (0..1) */
  diff0: number;
  diffSpan: number;
  /** seconds for the time star */
  par: number;
  /** guard speed multiplier */
  guard: number;
  /** the five bonuses, in course order */
  bonuses: BonusKind[];
}

/**
 * Par times, measured from a clean run by the reference bot (tests/levels.test.ts checks they are beatable)
 * and rounded up with 8% headroom. Regenerate after changing level layouts: PARS_OUT=pars.json npx vitest run tests/levels.test.ts, then ceil(time × 1.08).
 */
const PARS: number[] = [
  38, 39, 42, 42, 45, 47, 50, 60,
  53, 55, 55, 58, 62, 62, 64, 73,
  67, 70, 71, 73, 75, 78, 78, 89,
  82, 84, 86, 89, 90, 92, 94, 105,
];

const KIND_SETS: BonusKind[][] = [
  ['gap', 'jump', 'slide', 'trick', 'jump'],
  ['jump', 'slide', 'gap', 'jump', 'trick'],
  ['slide', 'trick', 'jump', 'gap', 'jump'],
  ['gap', 'jump', 'trick', 'slide', 'jump'],
];

function make(district: number, index: number): LevelDef {
  const n = district * LEVELS_PER_DISTRICT + index;
  const t = n / (DISTRICTS.length * LEVELS_PER_DISTRICT - 1);
  const length = Math.round((320 + t * 560 + (index === LEVELS_PER_DISTRICT - 1 ? 80 : 0)) / 10) * 10;
  return {
    id: `${DISTRICTS[district].id}-${index + 1}`,
    district,
    index,
    number: index + 1,
    seed: 104729 + n * 7919,
    length,
    diff0: Math.min(0.75, 0.06 + t * 0.62),
    diffSpan: 0.18 + t * 0.12,
    par: PARS[n] ?? Math.ceil(length / 9.2),
    guard: 0.97 + t * 0.06,
    bonuses: KIND_SETS[n % KIND_SETS.length],
  };
}

export const LEVELS: LevelDef[] = [];
for (let d = 0; d < DISTRICTS.length; d++) for (let i = 0; i < LEVELS_PER_DISTRICT; i++) LEVELS.push(make(d, i));

export const LEVEL_BY_ID: Record<string, LevelDef> = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

export function nextLevel(l: LevelDef): LevelDef | null {
  const i = LEVELS.indexOf(l);
  return LEVELS[i + 1] ?? null;
}

/** Saved progress for one level. */
export interface LevelProgress {
  /** best finishing time in seconds (0 = never finished) */
  best: number;
  /** bonuses ever collected (bit i = bonus i) */
  bonusMask: number;
}

export const STAR_FINISH = 1;
export const STAR_BONUSES = 2;
export const STAR_TIME = 4;

export function starsOf(l: LevelDef, p: LevelProgress | undefined): number {
  if (!p || p.best <= 0) return 0;
  let s = STAR_FINISH;
  if (p.bonusMask === (1 << BONUSES_PER_LEVEL) - 1) s |= STAR_BONUSES;
  if (p.best <= l.par) s |= STAR_TIME;
  return s;
}

export function starCount(mask: number): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}

export function isUnlocked(l: LevelDef, progress: Record<string, LevelProgress>): boolean {
  const i = LEVELS.indexOf(l);
  if (i <= 0) return true;
  const prev = LEVELS[i - 1];
  return (progress[prev.id]?.best ?? 0) > 0;
}
