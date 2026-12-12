import type { LevelProgress } from '../game/levels';
import type { Lang } from '../ui/i18n';

export type Sensitivity = 'low' | 'normal' | 'high';

export interface Settings {
  sound: boolean;
  music: boolean;
  haptics: boolean;
  quality: 'high' | 'low';
  lang: Lang | null; // null = follow the device
  sensitivity: Sensitivity;
  reduceMotion: boolean;
}

export interface SaveData {
  version: 1;
  bestDistance: number;
  bestScore: number;
  totalShards: number;
  runs: number;
  tutorialDone: boolean;
  scarf: number;
  /** story mode progress by level id */
  levels: Record<string, LevelProgress>;
  settings: Settings;
}

const KEY = 'momentum.save.v1';

export function defaultSave(): SaveData {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    version: 1,
    bestDistance: 0,
    bestScore: 0,
    totalShards: 0,
    runs: 0,
    tutorialDone: false,
    scarf: 0,
    levels: {},
    settings: {
      sound: true,
      music: true,
      haptics: true,
      quality: 'high',
      lang: null,
      sensitivity: 'normal',
      reduceMotion: reduce,
    },
  };
}

export function loadSave(): SaveData {
  const base = defaultSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const data = JSON.parse(raw) as Partial<SaveData>;
    const out: SaveData = { ...base, ...data, settings: { ...base.settings, ...(data.settings ?? {}) } };
    if (typeof out.scarf !== 'number' || out.scarf < 0) out.scarf = 0;
    if (!out.levels || typeof out.levels !== 'object') out.levels = {};
    return out;
  } catch {
    return base;
  }
}

export function writeSave(s: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full or unavailable (private mode): the game still works, progress just isn't kept
  }
}
