import { clamp, damp } from '../core/math';
import { TUNING } from './tuning';

const C = TUNING.chaser;

/**
 * The pursuit drone. It is simulated as a "lag" distance behind the runner:
 * keep your speed up and it falls back, stumble and it closes in.
 */
export class Chaser {
  lag: number = C.startLag;
  active = false;
  speed: number = C.baseSpeed;
  x = -30;
  y = 12;
  t = 0;
  /** 0 → just arrived, 1 → settled; drives the fly-in */
  arrive = 0;
  /** smoothed tilt for rendering */
  tilt = 0;

  reset(px: number, py: number): void {
    this.lag = C.startLag;
    this.active = false;
    this.arrive = 0;
    this.x = px - 26;
    this.y = py + 9;
    this.tilt = 0;
  }

  activate(lag: number = C.startLag): void {
    this.active = true;
    this.lag = lag;
  }

  /** 0 when far, 1 when about to catch the runner. */
  get danger(): number {
    if (!this.active) return 0;
    return clamp(1 - (this.lag - C.catchLag) / 7.5, 0, 1);
  }

  get caught(): boolean {
    return this.active && this.lag <= C.catchLag;
  }

  update(dt: number, px: number, groundY: number, runnerSpeed: number, distance: number, frozen: boolean): void {
    this.t += dt;
    if (this.active && !frozen) {
      this.speed = Math.min(C.maxSpeed, C.baseSpeed + (C.rampPerKm * distance) / 1000);
      this.lag = clamp(this.lag + (runnerSpeed - this.speed) * dt, 0, C.maxLag);
      this.arrive = Math.min(1, this.arrive + dt / 1.6);
    }
    const targetX = this.active ? px - this.lag : px - 26;
    const targetY = groundY + 3.4 + Math.sin(this.t * 2.1) * 0.22 + (this.active ? 0 : 8);
    const prevX = this.x;
    this.x = this.active && this.arrive >= 1 ? targetX : damp(this.x, targetX, 3.2, dt);
    this.y = damp(this.y, targetY, 2.6, dt);
    const vx = (this.x - prevX) / Math.max(dt, 1e-4);
    this.tilt = damp(this.tilt, clamp((vx - 8) * 0.03, -0.25, 0.35) + 0.12, 4, dt);
  }
}
