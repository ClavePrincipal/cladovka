import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { BONUSES_PER_LEVEL, LEVELS } from '../src/game/levels';
import { TUNING } from '../src/game/tuning';
import { botAct } from './bot';

declare const process: { env: Record<string, string | undefined> };

function playLevel(id: string): Game {
  const level = LEVELS.find((l) => l.id === id)!;
  const g = new Game();
  g.setup({ level });
  g.start();
  let t = 0;
  while (t < 300 && g.mode !== 'over') {
    botAct(g);
    g.step(TUNING.step);
    g.fx.length = 0;
    t += TUNING.step;
  }
  return g;
}

describe('story levels', () => {
  const times: Record<string, number> = {};
  for (const level of LEVELS) {
    it(`${level.id} can be finished with every bonus, inside par`, () => {
      const g = playLevel(level.id);
      times[level.id] = g.stats.time;
      expect(g.stats.cause, `${level.id}: ended by ${g.stats.cause} at ${g.distance.toFixed(0)} / ${level.length} m`).toBe('finish');
      expect(g.stats.stumbles).toBe(0);
      expect(g.world.finishX).not.toBeNull();
      expect(g.stats.bonuses, `bonus mask ${g.stats.bonusMask.toString(2)}`).toBe(BONUSES_PER_LEVEL);
      expect(g.stats.time).toBeLessThanOrEqual(level.par);
    });
  }
  it('reports bot times (set PARS_OUT to write them)', async () => {
    const out = process.env.PARS_OUT;
    if (!out) return;
    const fs = (await import('node:fs' as string)) as { writeFileSync: (p: string, d: string) => void };
    fs.writeFileSync(out, JSON.stringify(times, null, 1));
  });
});
