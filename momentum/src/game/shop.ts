/**
 * Economy and catalogue. Everything sold is cosmetic or a style option: outfits, scarves and
 * signature tricks (animations that score more points in endless). Nothing for sale changes
 * physics, timing windows, level stars, unlocks or the guard, so a level is never easier for money.
 * Shards are earned by playing; they can also be bought, but every item has a shard price
 * except three outfits that are sold only as themselves (so buying shards never gates them).
 */
import { STARTER_TRICKS, TRICKS, TRICK_BY_ID, type TrickId } from './tricks';
import type { OutfitId } from '../render/looks';

export type ProductId = 'starter' | 'supporter' | 'outfit_neon' | 'outfit_ronin' | 'shards_s' | 'shards_m' | 'shards_l' | 'tip';

/** What the player owns (lives inside the save). */
export interface Wallet {
  /** spendable shards */
  shards: number;
  tricks: TrickId[];
  outfits: OutfitId[];
  scarves: number[];
  /** non-consumable store products bought (for restore and the supporter perks) */
  purchases: ProductId[];
}

export type ShopItem =
  | { kind: 'trick'; id: TrickId }
  | { kind: 'outfit'; id: OutfitId }
  | { kind: 'scarf'; index: number }
  | { kind: 'product'; id: ProductId };

// ───────────────────────────── prices ─────────────────────────────

export const TRICK_PRICE: Record<1 | 2 | 3, number> = { 1: 600, 2: 1500, 3: 3500 };

export function trickPrice(id: TrickId): number {
  return STARTER_TRICKS.includes(id) ? 0 : TRICK_PRICE[TRICK_BY_ID[id].tier];
}

export interface OutfitDef {
  id: OutfitId;
  /** shard price; null = sold only as a store product */
  price: number | null;
  product?: ProductId;
}

export const OUTFIT_SHOP: readonly OutfitDef[] = [
  { id: 'street', price: 0 },
  { id: 'track', price: 900 },
  { id: 'mint', price: 1600 },
  { id: 'courier', price: 2400 },
  { id: 'shadow', price: 3500 },
  { id: 'neon', price: null, product: 'outfit_neon' },
  { id: 'ronin', price: null, product: 'outfit_ronin' },
  { id: 'gold', price: null, product: 'supporter' },
];

export const SCARF_PRICES: readonly number[] = [0, 200, 400, 700, 1000, 1400, 2000];

export interface ProductDef {
  id: ProductId;
  consumable: boolean;
  /** shown until the store reports its own localised price */
  price: { ru: string; en: string };
  shards?: number;
  tricks?: TrickId[];
  outfits?: OutfitId[];
  /** the supporter pack: ×2 shards from every run, free second chance, the gold outfit */
  supporter?: boolean;
}

export const PRODUCTS: readonly ProductDef[] = [
  { id: 'starter', consumable: false, price: { ru: '149 ₽', en: '$1.99' }, shards: 2000, tricks: ['corkscrew', 'reverse'], outfits: ['courier'] },
  { id: 'supporter', consumable: false, price: { ru: '449 ₽', en: '$4.99' }, outfits: ['gold'], supporter: true },
  { id: 'outfit_neon', consumable: false, price: { ru: '149 ₽', en: '$1.99' }, outfits: ['neon'] },
  { id: 'outfit_ronin', consumable: false, price: { ru: '149 ₽', en: '$1.99' }, outfits: ['ronin'] },
  { id: 'shards_s', consumable: true, price: { ru: '99 ₽', en: '$0.99' }, shards: 2500 },
  { id: 'shards_m', consumable: true, price: { ru: '299 ₽', en: '$2.99' }, shards: 8000 },
  { id: 'shards_l', consumable: true, price: { ru: '599 ₽', en: '$5.99' }, shards: 20000 },
  { id: 'tip', consumable: true, price: { ru: '99 ₽', en: '$0.99' } },
];

export const PRODUCT_BY_ID: Record<ProductId, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p])) as Record<ProductId, ProductDef>;

// ───────────────────────────── ownership ─────────────────────────────

export function newWallet(): Wallet {
  return { shards: 0, tricks: [...STARTER_TRICKS], outfits: ['street'], scarves: [0], purchases: [] };
}

export const isSupporter = (w: Wallet): boolean => w.purchases.includes('supporter');

export function owns(w: Wallet, item: ShopItem): boolean {
  switch (item.kind) {
    case 'trick':
      return w.tricks.includes(item.id);
    case 'outfit':
      return w.outfits.includes(item.id);
    case 'scarf':
      return w.scarves.includes(item.index);
    case 'product':
      return !PRODUCT_BY_ID[item.id].consumable && w.purchases.includes(item.id);
  }
}

/** Shard price, or null if it can only be had through a store product. */
export function shardPrice(item: ShopItem): number | null {
  switch (item.kind) {
    case 'trick':
      return trickPrice(item.id);
    case 'outfit':
      return OUTFIT_SHOP.find((o) => o.id === item.id)?.price ?? null;
    case 'scarf':
      return SCARF_PRICES[item.index] ?? null;
    case 'product':
      return null;
  }
}

/** Spend shards on an item. Returns false (and changes nothing) if it can't be bought. */
export function buyWithShards(w: Wallet, item: ShopItem): boolean {
  const price = shardPrice(item);
  if (price === null || owns(w, item) || w.shards < price) return false;
  w.shards -= price;
  if (item.kind === 'trick') w.tricks.push(item.id);
  else if (item.kind === 'outfit') w.outfits.push(item.id);
  else if (item.kind === 'scarf') w.scarves.push(item.index);
  return true;
}

/** Deliver a store product (after the platform store confirms payment, or on restore). */
export function grantProduct(w: Wallet, id: ProductId, restoring = false): void {
  const p = PRODUCT_BY_ID[id];
  if (!p.consumable) {
    if (w.purchases.includes(id)) return;
    w.purchases.push(id);
  } else if (restoring) return;
  if (p.shards) w.shards += p.shards;
  for (const t of p.tricks ?? []) if (!w.tricks.includes(t)) w.tricks.push(t);
  for (const o of p.outfits ?? []) if (!w.outfits.includes(o)) w.outfits.push(o);
}

/** Shards still needed to buy everything that has a shard price (for the design notes / tests). */
export function catalogueTotal(): number {
  const tricks = TRICKS.reduce((n, t) => n + trickPrice(t.id), 0);
  const outfits = OUTFIT_SHOP.reduce((n, o) => n + (o.price ?? 0), 0);
  const scarves = SCARF_PRICES.reduce((n, p) => n + p, 0);
  return tricks + outfits + scarves;
}

// ───────────────────────────── income ─────────────────────────────

export const REWARD = {
  /** each star earned for the first time */
  star: 100,
  /** finishing a level again */
  replay: 20,
  /** endless: one shard per this many metres */
  metres: 20,
};

export interface Earnings {
  pickups: number;
  bonus: number;
  /** multiplier applied on top (supporter, rewarded ad) */
  mult: number;
  total: number;
}

export function earnings(pickups: number, bonus: number, mult: number): Earnings {
  return { pickups, bonus, mult, total: (pickups + bonus) * mult };
}

export function levelBonus(finished: boolean, newStars: number): number {
  if (!finished) return 0;
  return newStars > 0 ? newStars * REWARD.star : REWARD.replay;
}

export function endlessBonus(distance: number): number {
  return Math.floor(Math.max(0, distance) / REWARD.metres);
}
