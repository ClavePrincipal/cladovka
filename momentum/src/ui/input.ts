import type { Sensitivity } from '../core/storage';
import type { Action } from '../game/player';

export type InputAction = Action | 'tap';

const THRESHOLD: Record<Sensitivity, number> = { low: 38, normal: 24, high: 15 };

interface Track {
  ox: number;
  oy: number;
  t0: number;
  fired: boolean;
  lastDir: Action | null;
  lastFire: number;
  moved: number;
}

/**
 * Swipes fire the moment the finger has travelled far enough (on pointermove, not on release),
 * which removes ~80–120 ms of latency compared with release-based detection.
 * One continuous drag can chain directions (e.g. up then right = jump + front flip).
 */
export class Input {
  private tracks = new Map<number, Track>();
  sensitivity: Sensitivity = 'normal';
  enabled = true;

  constructor(
    el: HTMLElement,
    private onAction: (a: InputAction) => void,
    private onKey: (key: 'pause' | 'confirm') => void,
  ) {
    el.addEventListener('pointerdown', this.down, { passive: false });
    window.addEventListener('pointermove', this.move, { passive: false });
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancel);
    window.addEventListener('keydown', this.key);
    // iOS: block pinch-zoom and double-tap zoom
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  private down = (e: PointerEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.tracks.set(e.pointerId, { ox: e.clientX, oy: e.clientY, t0: performance.now(), fired: false, lastDir: null, lastFire: 0, moved: 0 });
  };

  private move = (e: PointerEvent): void => {
    const tr = this.tracks.get(e.pointerId);
    if (!tr) return;
    e.preventDefault();
    const dx = e.clientX - tr.ox;
    const dy = e.clientY - tr.oy;
    const dist = Math.hypot(dx, dy);
    tr.moved = Math.max(tr.moved, dist);
    if (dist < THRESHOLD[this.sensitivity]) return;
    const dir: Action = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy < 0 ? 'up' : 'down';
    const now = performance.now();
    // re-arm on direction change, or after a short pause in the same direction
    if (dir !== tr.lastDir || now - tr.lastFire > 260) {
      this.onAction(dir);
      tr.lastDir = dir;
      tr.lastFire = now;
      tr.fired = true;
    }
    tr.ox = e.clientX;
    tr.oy = e.clientY;
  };

  private up = (e: PointerEvent): void => {
    const tr = this.tracks.get(e.pointerId);
    if (!tr) return;
    this.tracks.delete(e.pointerId);
    if (!tr.fired && tr.moved < THRESHOLD[this.sensitivity] && performance.now() - tr.t0 < 320) this.onAction('tap');
  };

  private cancel = (e: PointerEvent): void => {
    this.tracks.delete(e.pointerId);
  };

  private key = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const k = e.key;
    let a: Action | null = null;
    if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ' || k === 'ц' || k === 'Ц') a = 'up';
    else if (k === 'ArrowDown' || k === 's' || k === 'S' || k === 'ы' || k === 'Ы') a = 'down';
    else if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'в' || k === 'В') a = 'right';
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ф' || k === 'Ф') a = 'left';
    if (a) {
      e.preventDefault();
      if (this.enabled) this.onAction(a);
      return;
    }
    if (k === 'Escape' || k === 'p' || k === 'P' || k === 'з' || k === 'З') this.onKey('pause');
    if (k === 'Enter') this.onKey('confirm');
  };
}
