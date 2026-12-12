import { css, type RGB } from '../core/math';
import type { Joints } from './rig';

interface Node {
  x: number;
  y: number;
  px: number;
  py: number;
}

/** The runner's scarf tail: a short verlet rope tied at the neck, with drag and a flutter. */
export class ScarfSim {
  private nodes: Node[] = [];
  private readonly seg = 0.085;

  reset(): void {
    this.nodes.length = 0;
  }

  /** `length` in segments; `time` drives the flutter. */
  update(j: Joints, dt: number, time: number, length: number): void {
    const seg = this.seg * j.scale;
    const f = j.fChest;
    const ax = j.neck[0] - (j.neck[0] - j.chest[0]) * 0.55 - f.x[0] * 0.07;
    const ay = j.neck[1] - (j.neck[1] - j.chest[1]) * 0.55 - f.x[1] * 0.07;
    let sc = this.nodes;
    if (sc.length === 0 || Math.hypot(sc[0].x - ax, sc[0].y - ay) > 3 * j.scale) {
      sc = this.nodes = [];
      for (let i = 0; i < length; i++) sc.push({ x: ax - i * seg, y: ay, px: ax - i * seg, py: ay });
    }
    while (sc.length < length) {
      const t = sc[sc.length - 1];
      sc.push({ x: t.x - seg, y: t.y, px: t.x - seg, py: t.y });
    }
    if (sc.length > length) sc.length = length;
    const steps = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 120))));
    const h = dt / steps;
    const g = 9 * j.scale;
    for (let s = 0; s < steps; s++) {
      sc[0].x = ax;
      sc[0].y = ay;
      const drag = Math.exp(-4.5 * h);
      for (let i = 1; i < sc.length; i++) {
        const p = sc[i];
        const vx = (p.x - p.px) * drag;
        const vy = (p.y - p.py) * drag;
        p.px = p.x;
        p.py = p.y;
        const flutter = Math.sin(time * 17 - i * 0.9) * 4 * j.scale * (i / sc.length);
        p.x += vx;
        p.y += vy + (-g + flutter) * h * h;
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 1; i < sc.length; i++) {
          const a = sc[i - 1];
          const b = sc[i];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1e-4;
          const diff = (d - seg) / d;
          if (i === 1) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else {
            a.x += dx * diff * 0.5;
            a.y += dy * diff * 0.5;
            b.x -= dx * diff * 0.5;
            b.y -= dy * diff * 0.5;
          }
        }
      }
    }
  }

  /** Move the whole rope (the preview scrolls the world under a still camera). */
  shift(dx: number, dy: number): void {
    for (const n of this.nodes) {
      n.x += dx;
      n.px += dx;
      n.y += dy;
      n.py += dy;
    }
  }

  draw(ctx: CanvasRenderingContext2D, color: RGB, scale = 1): void {
    const sc = this.nodes;
    if (sc.length < 2) return;
    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    for (let i = 0; i < sc.length; i++) {
      const a = sc[Math.max(0, i - 1)];
      const b = sc[Math.min(sc.length - 1, i + 1)];
      let nx = -(b.y - a.y);
      let ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const wdt = 0.075 * scale * (1 - (i / sc.length) * 0.55);
      left.push([sc[i].x + nx * wdt, sc[i].y + ny * wdt]);
      right.push([sc[i].x - nx * wdt, sc[i].y - ny * wdt]);
    }
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
    // knot
    ctx.beginPath();
    ctx.arc(sc[0].x, sc[0].y, 0.07 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}
