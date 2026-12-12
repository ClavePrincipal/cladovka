import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { LEVELS } from '../src/game/levels';
import {
  PRODUCTS,
  buyWithShards,
  catalogueTotal,
  earnings,
  endlessBonus,
  grantProduct,
  isSupporter,
  levelBonus,
  newWallet,
  owns,
  shardPrice,
  trickPrice,
} from '../src/game/shop';
import { STARTER_TRICKS, TRICKS } from '../src/game/tricks';
import { TUNING } from '../src/game/tuning';
import { botAct } from './bot';

describe('shop economy', () => {
  it('starts with the starter tricks, the street outfit and the first scarf', () => {
    const w = newWallet();
    for (const t of STARTER_TRICKS) expect(owns(w, { kind: 'trick', id: t })).toBe(true);
    expect(owns(w, { kind: 'outfit', id: 'street' })).toBe(true);
    expect(owns(w, { kind: 'scarf', index: 0 })).toBe(true);
    expect(isSupporter(w)).toBe(false);
  });

  it('prices tricks by tier, starters free', () => {
    for (const t of TRICKS) {
      const p = trickPrice(t.id);
      if (STARTER_TRICKS.includes(t.id)) expect(p).toBe(0);
      else expect(p).toBeGreaterThanOrEqual(600);
    }
  });

  it('buys with shards only when affordable, once', () => {
    const w = newWallet();
    const item = { kind: 'trick', id: 'corkscrew' } as const;
    expect(buyWithShards(w, item)).toBe(false);
    w.shards = 2000;
    expect(buyWithShards(w, item)).toBe(true);
    expect(w.shards).toBe(2000 - shardPrice(item)!);
    expect(owns(w, item)).toBe(true);
    expect(buyWithShards(w, item)).toBe(false);
  });

  it('never sells store-only outfits for shards', () => {
    const w = newWallet();
    w.shards = 1e6;
    for (const id of ['neon', 'ronin', 'gold'] as const) {
      expect(shardPrice({ kind: 'outfit', id })).toBeNull();
      expect(buyWithShards(w, { kind: 'outfit', id })).toBe(false);
    }
  });

  it('grants products, non-consumables once (also on restore)', () => {
    const w = newWallet();
    grantProduct(w, 'starter');
    expect(w.shards).toBe(2000);
    expect(owns(w, { kind: 'outfit', id: 'courier' })).toBe(true);
    expect(owns(w, { kind: 'trick', id: 'reverse' })).toBe(true);
    grantProduct(w, 'starter');
    grantProduct(w, 'starter', true);
    expect(w.shards).toBe(2000);
    grantProduct(w, 'shards_s');
    grantProduct(w, 'shards_s');
    expect(w.shards).toBe(2000 + 2 * 2500);
    grantProduct(w, 'shards_s', true);
    expect(w.shards).toBe(7000);
    grantProduct(w, 'supporter');
    expect(isSupporter(w)).toBe(true);
    expect(owns(w, { kind: 'outfit', id: 'gold' })).toBe(true);
    expect(PRODUCTS.every((p) => p.price.ru && p.price.en)).toBe(true);
  });

  it('pays for new stars, a little for replays, nothing for a failed run', () => {
    expect(levelBonus(true, 3)).toBe(300);
    expect(levelBonus(true, 0)).toBe(20);
    expect(levelBonus(false, 0)).toBe(0);
    expect(endlessBonus(1000)).toBe(50);
    expect(earnings(10, 40, 2).total).toBe(100);
  });

  it('lets a full three-star campaign pay for a good share of the catalogue', () => {
    const stars = LEVELS.length * 3 * 100;
    const total = catalogueTotal();
    expect(stars / total).toBeGreaterThan(0.25);
    expect(stars / total).toBeLessThan(0.6);
  });
});

describe('second chance', () => {
  function runUntilOver(g: Game, limit = 400): void {
    let t = 0;
    while (t < limit && g.mode !== 'over') {
      botAct(g);
      g.step(TUNING.step);
      g.fx.length = 0;
      t += TUNING.step;
    }
  }

  it('puts the runner back on a clear roof once per run, keeping the run', () => {
    const level = LEVELS[3];
    const g = new Game();
    g.setup({ level });
    g.start();
    // let the run go a bit, then force a fall by stopping the bot
    for (let i = 0; i < 120 * 6; i++) {
      botAct(g);
      g.step(TUNING.step);
    }
    let t = 0;
    while (g.mode !== 'over' && t < 60) {
      g.step(TUNING.step);
      t += TUNING.step;
    }
    expect(g.mode).toBe('over');
    expect(g.canRevive).toBe(true);
    const time = g.stats.time;
    const dist = g.distance;
    expect(g.revive()).toBe(true);
    expect(g.mode).toBe('intro');
    expect(g.stats.cause).toBeNull();
    expect(g.stats.time).toBe(time);
    expect(g.player.x).toBeGreaterThanOrEqual(g.startX + dist - 1.01);
    const b = g.world.buildingAt(g.player.x)!;
    expect(b).not.toBeNull();
    expect(g.player.y).toBe(b.top);
    expect(g.world.obstacles.some((o) => o.x1 > g.player.x - 0.8 && o.x0 < g.player.x + 6.5)).toBe(false);
    // the bot can carry on to the finish from there
    runUntilOver(g);
    expect(g.stats.cause).toBe('finish');
    expect(g.canRevive).toBe(false);
  });

  it('is not offered in the tutorial or after finishing', () => {
    const g = new Game();
    g.setup({ tutorial: true });
    g.start();
    let t = 0;
    while (g.mode !== 'over' && t < 90) {
      g.step(TUNING.step);
      t += TUNING.step;
    }
    expect(g.canRevive).toBe(false);
  });
});
