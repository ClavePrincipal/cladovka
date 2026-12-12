import type { Game } from '../src/game/game';

/** A simple "perfect" player used to prove every generated course can be completed. */
export interface BotStyle {
  /** take off this far before the edge */
  jumpAt: number;
  /** jump only after running off the edge (tests coyote time) */
  coyote: boolean;
}

const DEFAULT: BotStyle = { jumpAt: 0.45, coyote: false };

export function botAct(game: Game, style: BotStyle = DEFAULT): void {
  const p = game.player;
  const w = game.world;
  const right = p.x + 0.24;
  if (p.state === 'run' || p.state === 'roll' || p.state === 'slide') {
    const here = w.buildingAt(p.x);
    for (const o of w.obstacles) {
      if (p.state === 'slide') break;
      const d = o.x0 - right;
      if (o.kind === 'box' && !o.cleared && d > 0.6 && d < 1.2 && here && o.x1 <= here.x1) {
        p.press('up');
        return;
      }
      if (o.kind === 'bar' && p.state === 'run' && d > 0.4 && d < 1.6) {
        p.press('down');
        return;
      }
    }
    // level bonuses floating over flat roof: jump so the apex meets them
    if (p.state === 'run') {
      const apex = Math.max(p.vx, 6) * (12 / 34);
      for (const b of w.bonuses) {
        if (b.taken || b.kind !== 'jump') continue;
        const d = b.x - p.x;
        if (d > apex - 0.25 && d < apex + 0.25) {
          p.press('up');
          return;
        }
      }
    }
    const next = w.nextBuildingAfter(p.x);
    if (here && next && next.x0 - here.x1 < 0.35 && next.top > p.y + 0.3 && next.x0 - right < 1.2) {
      p.press('up');
      return;
    }
    if (!style.coyote && here && (!next || next.x0 > here.x1 + 0.3 || next.top < here.top - 0.5) && here.x1 - p.x < style.jumpAt) {
      p.press('up');
      return;
    }
  }
  if (style.coyote && p.state === 'air' && !p.jumpedSinceGround && p.time - p.lastGroundT > 0.04) {
    p.press('up');
    return;
  }
  if (p.state === 'air' && p.vy < 0 && p.time - p.rollPrepT > 0.5) {
    const fall = p.peakY - p.y;
    if (fall > 1.5 && p.timeToLand(w) < 0.25) {
      // predicted total fall
      p.press('down');
    }
  }
}
