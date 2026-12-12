import { clamp, damp } from '../core/math';
import type { Player } from './player';
import type { World } from './world';

export class Camera {
  x = 0;
  y = 8;
  viewH = 11.5;
  aspect = 16 / 9;
  private shakeAmp = 0;
  private shakeT = 0;
  shakeX = 0;
  shakeY = 0;
  punch = 0;
  /** horizontal position of the runner on screen (0..1) */
  readonly anchor = 0.3;
  frozenY: number | null = null;
  reduceMotion = false;
  /** 0 = gameplay framing, 1 = close-up on the runner (menu); in between for showpiece tricks */
  focus = 0;
  private focusCur = 0;
  static readonly BASE_H = 10.6;

  get viewW(): number {
    return this.viewH * this.aspect;
  }

  get left(): number {
    return this.x - this.viewW / 2;
  }

  get right(): number {
    return this.x + this.viewW / 2;
  }

  snap(player: Player, world: World): void {
    this.focusCur = this.focus;
    this.viewH = Camera.BASE_H * (1 - 0.4 * this.focusCur);
    this.x = player.x + (0.5 - this.anchor) * this.viewW;
    this.y = this.targetY(player, world);
    this.frozenY = null;
  }

  shake(amount: number): void {
    if (this.reduceMotion) amount *= 0.25;
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  private targetY(p: Player, world: World): number {
    // Frame the roof the runner is on, leaning toward the roofs coming up.
    const ahead = world.buildingAt(p.x + 9);
    const base = p.grounded || p.state === 'move' ? p.y : p.groundY;
    const look = ahead ? (ahead.top + base) / 2 : base;
    return Math.max(base, look * 0.4 + base * 0.6) + 2.4;
  }

  update(dt: number, p: Player, world: World, flowLevel: number, px: number, py: number): void {
    this.focusCur = damp(this.focusCur, this.focus, this.focus > this.focusCur ? 5 : 1.6, dt);
    const wantH = (Camera.BASE_H + flowLevel * 0.45 + this.punch) * (1 - 0.4 * this.focusCur);
    this.viewH = damp(this.viewH, wantH, this.focusCur > 0.02 ? 6 : 1.5, dt);
    this.punch = damp(this.punch, 0, 4, dt);

    this.x = px + (0.5 - this.anchor) * this.viewW;

    if (this.frozenY !== null) {
      this.y = damp(this.y, this.frozenY, 3, dt);
    } else {
      let ty = this.targetY(p, world);
      // keep the runner comfortably inside the frame when high in the air
      const top = this.y + this.viewH * 0.3;
      if (py + 1.8 > top) ty = Math.max(ty, py + 1.8 - this.viewH * 0.3);
      const bottom = this.y - this.viewH * 0.38;
      if (py < bottom) ty = Math.min(ty, py + this.viewH * 0.38);
      const k = p.state === 'air' ? 2.2 : 3.6;
      this.y = damp(this.y, ty, k, dt);
    }

    this.shakeT += dt;
    this.shakeAmp = damp(this.shakeAmp, 0, 7, dt);
    const a = this.shakeAmp;
    this.shakeX = a * (Math.sin(this.shakeT * 71.3) * 0.6 + Math.sin(this.shakeT * 37.1) * 0.4);
    this.shakeY = a * (Math.cos(this.shakeT * 63.7) * 0.6 + Math.sin(this.shakeT * 29.3) * 0.4);
  }

  freezeAt(y: number): void {
    this.frozenY = clamp(y, -100, 100);
  }
}
