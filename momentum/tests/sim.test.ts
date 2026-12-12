import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { jumpReach } from '../src/game/generator';
import { TUNING } from '../src/game/tuning';
import { botAct, type BotStyle } from './bot';

function simulate(seed: number, tutorial: boolean, maxDistance: number, style?: BotStyle, noFlow = false, noChase = false) {
  const g = new Game();
  g.setup({ seed, tutorial });
  g.start();
  const dt = TUNING.step;
  let t = 0;
  while (t < 600 && g.distance < maxDistance && g.mode !== 'over') {
    botAct(g, style);
    if (noFlow) g.flow = 0;
    if (noChase) g.guard.active = false;
    g.step(dt);
    t += dt;
  }
  return g;
}

describe('course generation', () => {
  it('jump reach matches the physics', () => {
    // flat jump at base speed covers ~6 m
    expect(jumpReach(0)).toBeGreaterThan(5.8);
    expect(jumpReach(0)).toBeLessThan(6.4);
    expect(jumpReach(-1)).toBeLessThan(jumpReach(0));
    expect(jumpReach(5)).toBeGreaterThan(jumpReach(0));
  });

  it('buildings are ordered and never overlap', () => {
    const g = new Game();
    g.setup({ seed: 7 });
    g.gen.ensure(3000, 2000);
    const b = g.world.buildings;
    for (let i = 1; i < b.length; i++) {
      expect(b[i].x0).toBeGreaterThanOrEqual(b[i - 1].x1 - 1e-6);
      expect(b[i].top).toBeGreaterThanOrEqual(2.5);
      expect(b[i].top).toBeLessThanOrEqual(15);
    }
  });
});

describe('a perfect player survives every course', () => {
  for (let seed = 1; seed <= 24; seed++) {
    it(`seed ${seed}`, () => {
      const g = simulate(seed * 7919, false, 2600);
      expect(g.mode, `died (${g.stats.cause}) at ${g.distance.toFixed(1)} m, x=${g.player.x.toFixed(1)}`).not.toBe('over');
      expect(g.stats.stumbles).toBe(0);
      expect(g.distance).toBeGreaterThanOrEqual(2600);
    });
  }
});

describe('fairness margins', () => {
  const variants: Array<[string, BotStyle, boolean]> = [
    ['early take-off (1.05 m before the edge)', { jumpAt: 1.05, coyote: false }, false],
    ['late take-off (coyote time, after leaving the edge)', { jumpAt: 0, coyote: true }, false],
    ['base speed only (no flow bonus)', { jumpAt: 0.45, coyote: false }, true],
    ['early take-off at base speed', { jumpAt: 1.05, coyote: false }, true],
  ];
  for (const [name, style, noFlow] of variants) {
    it(name, () => {
      for (let seed = 1; seed <= 10; seed++) {
        const g = simulate(seed * 104729, false, 2600, style, noFlow, true);
        expect(g.mode, `seed ${seed}: died (${g.stats.cause}) at ${g.distance.toFixed(1)} m`).not.toBe('over');
      }
    });
  }
});

describe('chase balance', () => {
  it('a clean runner who never builds flow still lasts a good while', () => {
    let total = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = simulate(seed * 15485863, false, 5000, undefined, true);
      expect(g.distance).toBeGreaterThan(700);
      total += g.distance;
    }
    // ...but the guard does eventually catch someone who never builds flow
    expect(total / 6).toBeLessThan(5000);
  });
});

describe('tutorial', () => {
  it('can be completed and hands over to the guard', () => {
    const g = simulate(42, true, 260);
    expect(g.mode).not.toBe('over');
    expect(g.world.hints.every((h) => h.done)).toBe(true);
    expect(g.guard.active).toBe(true);
  });
});
