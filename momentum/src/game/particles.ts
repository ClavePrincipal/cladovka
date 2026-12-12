export type ParticleKind = 'dust' | 'spark' | 'shard' | 'feather' | 'ring';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  vr: number;
  g: number;
  drag: number;
}

const MAX = 420;

/** Pooled, allocation-free particle store. */
export class Particles {
  list: Particle[] = [];
  private pool: Particle[] = [];
  enabled = true;

  clear(): void {
    while (this.list.length) this.pool.push(this.list.pop()!);
  }

  spawn(kind: ParticleKind, x: number, y: number, vx: number, vy: number, life: number, size: number, g = 0, drag = 1.5): void {
    if (!this.enabled || this.list.length >= MAX) return;
    const p = this.pool.pop() ?? ({} as Particle);
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.max = life;
    p.size = size;
    p.rot = Math.random() * Math.PI * 2;
    p.vr = (Math.random() - 0.5) * 10;
    p.g = g;
    p.drag = drag;
    this.list.push(p);
  }

  /** Puff of roof dust at the feet. */
  dust(x: number, y: number, n: number, speed: number, dir = -1): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.spawn('dust', x + (Math.random() - 0.5) * 0.4, y + 0.05, Math.cos(a) * s * 0.7 + dir * s * 0.5, Math.sin(a) * s * 0.35 + 0.2, 0.35 + Math.random() * 0.35, 0.07 + Math.random() * 0.12, -0.5, 3);
    }
  }

  sparks(x: number, y: number, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.5 + Math.random() * 0.7);
      this.spawn('spark', x, y, Math.cos(a) * s, Math.sin(a) * s, 0.4 + Math.random() * 0.4, 0.05 + Math.random() * 0.05, -6, 2.5);
    }
  }

  ring(x: number, y: number, size: number): void {
    this.spawn('ring', x, y, 0, 0, 0.45, size, 0, 0);
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) {
        l[i] = l[l.length - 1];
        l.pop();
        this.pool.push(p);
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }
}
