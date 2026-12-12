import type { LevelProgress } from '../game/levels';
import { OUTFIT_SHOP, PRODUCTS, SCARF_PRICES, newWallet, type ProductId, type Wallet } from '../game/shop';
import { STARTER_TRICKS, TRICK_BY_ID, type TrickId } from '../game/tricks';
import type { OutfitId } from '../render/looks';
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

export interface SaveData extends Wallet {
  version: 2;
  bestDistance: number;
  bestScore: number;
  /** lifetime shards earned (stat) */
  totalShards: number;
  runs: number;
  tutorialDone: boolean;
  scarf: number;
  outfit: OutfitId;
  /** story mode progress by level id */
  levels: Record<string, LevelProgress>;
  settings: Settings;
}

const KEY = 'momentum.save.v1';

export function defaultSave(): SaveData {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    version: 2,
    ...newWallet(),
    bestDistance: 0,
    bestScore: 0,
    totalShards: 0,
    runs: 0,
    tutorialDone: false,
    scarf: 0,
    outfit: 'street',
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
    const data = JSON.parse(raw) as Partial<SaveData> & { version?: number };
    const out: SaveData = { ...base, ...data, version: 2, settings: { ...base.settings, ...(data.settings ?? {}) } };
    if (!out.levels || typeof out.levels !== 'object') out.levels = {};
    if ((data.version ?? 1) < 2) {
      // v1 had no wallet: shards collected so far become spendable, and the scarf in use is kept
      out.shards = Math.max(0, Math.floor(data.totalShards ?? 0));
      out.scarves = [0];
      if (typeof data.scarf === 'number' && data.scarf > 0) out.scarves.push(data.scarf);
    }
    sanitize(out);
    return out;
  } catch {
    return base;
  }
}

/** Drop anything unknown or malformed so a hand-edited or old save can't break the game. */
function sanitize(s: SaveData): void {
  const list = <T>(v: unknown, ok: (x: T) => boolean): T[] => (Array.isArray(v) ? Array.from(new Set((v as T[]).filter(ok))) : []);
  s.shards = Number.isFinite(s.shards) ? Math.max(0, Math.floor(s.shards)) : 0;
  s.tricks = list(s.tricks, (t: TrickId) => t in TRICK_BY_ID);
  for (const t of STARTER_TRICKS) if (!s.tricks.includes(t)) s.tricks.push(t);
  s.outfits = list(s.outfits, (o: OutfitId) => OUTFIT_SHOP.some((d) => d.id === o));
  if (!s.outfits.includes('street')) s.outfits.unshift('street');
  s.scarves = list(s.scarves, (i: number) => Number.isInteger(i) && i >= 0 && i < SCARF_PRICES.length);
  if (!s.scarves.includes(0)) s.scarves.unshift(0);
  s.purchases = list(s.purchases, (p: ProductId) => PRODUCTS.some((d) => d.id === p && !d.consumable));
  if (!s.scarves.includes(s.scarf)) s.scarf = 0;
  if (!s.outfits.includes(s.outfit)) s.outfit = 'street';
}

export function writeSave(s: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full or unavailable (private mode): the game still works, progress just isn't kept
  }
}
