import type { FxEvent, Game } from '../game/game';

/** Pentatonic scale (A minor), used for pickups and trick chimes so everything stays in key. */
const SCALE = [0, 3, 5, 7, 10];
const noteHz = (step: number, base = 440): number => {
  const oct = Math.floor(step / SCALE.length);
  const deg = SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length];
  return base * Math.pow(2, oct + deg / 12);
};

// Am9 · Fmaj7 · C(add9) · G6 — slow ambient pads, MIDI note numbers
const CHORDS = [
  [57, 60, 64, 67, 71],
  [53, 57, 60, 64, 69],
  [48, 55, 60, 62, 64],
  [55, 59, 62, 64, 67],
];
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

/**
 * Fully procedural sound: every effect and the music are synthesised with WebAudio,
 * so the game ships without audio assets.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private delay!: DelayNode;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private drone: { gain: GainNode; filter: BiquadFilterNode; buzz: OscillatorNode } | null = null;
  private nextChord = 0;
  private chordIdx = 0;
  private nextBeat = 0;
  private beat = 0;
  private alarmT = 0;
  private guardPhase = 0;
  private lastShout = 99;
  soundOn = true;
  musicOn = true;

  /** Must be called from a user gesture (iOS / Android autoplay rules). */
  unlock(): void {
    if (!this.ctx) {
      try {
        const nav = navigator as Navigator & { audioSession?: { type: string } };
        // "ambient": respects the silent switch and lets the player's own music keep playing
        if (nav.audioSession) nav.audioSession.type = 'ambient';
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.build();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEnabled(sound: boolean, music: boolean): void {
    this.soundOn = sound;
    this.musicOn = music;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(sound ? 1 : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(music ? 0.32 : 0, t, 0.3);
  }

  private build(): void {
    const ctx = this.ctx!;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.soundOn ? 1 : 0;
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
    this.musicBus.connect(this.master);

    // shimmer delay for chimes
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.23;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 3500;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    dl.connect(wet).connect(this.sfx);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // wind loop
    const ws = ctx.createBufferSource();
    ws.buffer = this.noise;
    ws.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 400;
    const wg = ctx.createGain();
    wg.gain.value = 0;
    ws.connect(wf).connect(wg).connect(this.sfx);
    ws.start();
    this.wind = { gain: wg, filter: wf };

    // tension rumble: rises as the guard closes in
    const dg = ctx.createGain();
    dg.gain.value = 0;
    const df = ctx.createBiquadFilter();
    df.type = 'lowpass';
    df.frequency.value = 220;
    df.connect(dg).connect(this.sfx);
    let buzz: OscillatorNode | null = null;
    for (const f of [55, 55.35, 82.6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = f > 80 ? 0.12 : 0.25;
      o.connect(g).connect(df);
      o.start();
      buzz = buzz ?? o;
    }
    this.drone = { gain: dg, filter: df, buzz: buzz! };
    this.nextChord = ctx.currentTime + 0.3;
    this.nextBeat = ctx.currentTime + 0.3;
  }

  // ───────────────────────────── primitives ─────────────────────────────

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', when = 0, slideTo?: number, send = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    if (send) g.connect(this.delay);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1, when = 0, sweepTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }

  /** Security whistle: a trilled high tone, two short blasts. */
  private whistle(): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    for (const [at, dur] of [
      [0, 0.18],
      [0.26, 0.42],
    ] as const) {
      const t = ctx.currentTime + at;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 2850;
      const trill = ctx.createOscillator();
      trill.frequency.value = 38;
      const tg = ctx.createGain();
      tg.gain.value = 90;
      trill.connect(tg).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
      g.gain.setValueAtTime(0.05, t + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.sfx);
      o.start(t);
      trill.start(t);
      o.stop(t + dur + 0.05);
      trill.stop(t + dur + 0.05);
    }
  }

  private chime(step: number, gain = 0.12): void {
    const f = noteHz(step, 523.25);
    this.tone(f, 0.5, gain, 'triangle', 0, undefined, true);
    this.tone(f * 2, 0.3, gain * 0.35, 'sine', 0.01, undefined, true);
  }

  // ───────────────────────────── events ─────────────────────────────

  event(e: FxEvent | { type: 'purchase' }): void {
    if (!this.ctx) return;
    switch (e.type) {
      case 'step':
        this.burst(0.035, 0.07, 'bandpass', e.foot ? 2100 : 1700, 1.4);
        this.tone(e.foot ? 120 : 105, 0.05, 0.05, 'sine');
        break;
      case 'jump':
        this.burst(0.18, 0.1, 'bandpass', 500, 0.9, 0, 2600);
        this.tone(95, 0.08, 0.12, 'sine', 0, 60);
        if (e.edge) this.tone(1318, 0.12, 0.05, 'triangle', 0.02, undefined, true);
        break;
      case 'land': {
        const k = Math.min(1, e.fall / 6);
        this.tone(120, 0.16 + k * 0.1, 0.18 + k * 0.25, 'sine', 0, 42);
        this.burst(0.09 + k * 0.08, 0.08 + k * 0.12, 'lowpass', 900);
        break;
      }
      case 'roll':
        this.burst(0.34, 0.14, 'lowpass', 700, 0.7, 0, 300);
        this.tone(140, 0.12, 0.1, 'sine', 0, 60);
        break;
      case 'hardland':
        this.tone(70, 0.3, 0.35, 'sine', 0, 35);
        break;
      case 'slide':
        this.burst(0.45, 0.12, 'bandpass', 1100, 0.7, 0, 500);
        if (e.perfect) this.tone(988, 0.1, 0.04, 'triangle', 0.05, undefined, true);
        break;
      case 'vault':
        this.burst(0.02, 0.1, 'highpass', 3000);
        this.burst(0.2, 0.08, 'bandpass', 700, 0.9, 0.03, 2200);
        if (e.perfect) {
          this.chime(5, 0.1);
          this.chime(7, 0.08);
        }
        break;
      case 'climb':
      case 'mantle':
        this.burst(0.025, 0.1, 'highpass', 2500);
        this.burst(0.025, 0.09, 'highpass', 2200, 1, 0.09);
        break;
      case 'ledge':
        this.burst(0.03, 0.14, 'highpass', 2000);
        this.tone(160, 0.08, 0.12, 'sine', 0, 90);
        break;
      case 'trickStart':
        this.burst(0.3, 0.08, 'bandpass', 400, 1.2, 0, 3200);
        break;
      case 'trick':
        this.chime(4 + Math.min(e.chain, 5) * 2, e.sketchy ? 0.07 : 0.13);
        if (!e.sketchy) this.chime(6 + Math.min(e.chain, 5) * 2, 0.07);
        break;
      case 'bonus':
        [0, 4, 7, 11].forEach((st, i) => this.tone(noteHz(12 + st + e.count, 523.25), 0.4, 0.07, 'sine', i * 0.05, undefined, true));
        this.burst(0.25, 0.05, 'bandpass', 5000, 2);
        break;
      case 'finish':
        [0, 7, 12, 16, 19].forEach((st, i) => this.tone(noteHz(st, 261.63), 1.4, 0.08, 'triangle', i * 0.07, undefined, true));
        this.tone(65.4, 1.2, 0.2, 'sine', 0);
        this.burst(0.9, 0.06, 'bandpass', 600, 1, 0, 7000);
        break;
      case 'special':
        // whoosh rising into the slow-motion, with a struck bell on a perfect hit
        this.burst(0.55, 0.12, 'bandpass', 300, 1.4, 0, 4200);
        this.tone(110, 0.5, 0.12, 'sine', 0, 220);
        if (e.grade === 'perfect') {
          this.tone(1567.98, 1.1, 0.07, 'sine', 0.02, undefined, true);
          this.tone(2349.3, 0.8, 0.035, 'sine', 0.03, undefined, true);
          this.chime(12, 0.1);
        } else this.chime(7, 0.09);
        break;
      case 'specialDone':
        // resolve: a major chord, brighter for perfect
        [0, 4, 7, 12].forEach((st, i) =>
          this.tone(noteHz(st + (e.grade === 'perfect' ? 7 : 0), 261.63), 0.7, 0.06, 'triangle', i * 0.045, undefined, true),
        );
        this.tone(70, 0.25, 0.3, 'sine', 0, 40);
        this.burst(0.2, 0.08, 'lowpass', 900);
        break;
      case 'trickFail':
      case 'stumble':
        this.tone(90, 0.18, 0.25, 'sine', 0, 45);
        this.burst(0.12, 0.12, 'lowpass', 600);
        this.tone(220, 0.22, 0.04, 'square', 0.02, 110);
        break;
      case 'slam':
        this.tone(60, 0.3, 0.4, 'sine', 0, 30);
        this.burst(0.15, 0.2, 'lowpass', 500);
        break;
      case 'shard':
        this.tone(noteHz(8 + (e.combo % 6), 523.25), 0.14, 0.06, 'sine', 0, undefined, true);
        break;
      case 'flowUp':
        [0, 2, 4].forEach((s, i) => this.tone(noteHz(5 + e.level * 2 + s, 440), 0.35, 0.07, 'triangle', i * 0.06, undefined, true));
        this.burst(0.5, 0.05, 'bandpass', 800, 1, 0, 6000);
        break;
      case 'flowBreak':
        this.burst(0.4, 0.06, 'bandpass', 3000, 1, 0, 300);
        break;
      case 'birds':
        for (let i = 0; i < 10; i++) this.burst(0.03, 0.04, 'bandpass', 2600 + Math.random() * 900, 2, i * 0.035);
        break;
      case 'caught':
        this.tone(65, 0.4, 0.45, 'sine', 0, 32);
        this.burst(0.35, 0.22, 'lowpass', 1400, 1, 0, 200);
        this.burst(0.25, 0.08, 'bandpass', 2500, 1.5, 0.05, 900);
        this.tone(55, 0.9, 0.25, 'sine', 0.2, 30);
        break;
      case 'gameOver':
        this.tone(900, 0.9, 0.05, 'sine', 0, 180);
        this.tone(50, 0.5, 0.3, 'sine', 0.85, 28);
        break;
      case 'start':
        this.tone(120, 0.7, 0.06, 'sawtooth', 0, 380);
        break;
      case 'revive':
        // reverse swell into a bright fifth: time rewinds
        this.burst(0.7, 0.1, 'bandpass', 5200, 1.2, 0, 400);
        [0, 7, 12].forEach((st, i) => this.tone(noteHz(st, 392), 0.6, 0.06, 'triangle', 0.35 + i * 0.06, undefined, true));
        break;
      case 'purchase':
        [0, 4, 7, 12, 16].forEach((st, i) => this.tone(noteHz(st, 523.25), 0.5, 0.06, 'sine', i * 0.045, undefined, true));
        this.burst(0.3, 0.04, 'bandpass', 6000, 2);
        break;
      case 'hintDone':
        this.tone(1318, 0.08, 0.04, 'sine', 0, undefined, true);
        break;
      case 'tutorialDone':
        this.chime(5, 0.1);
        this.chime(9, 0.08);
        break;
      default:
        break;
    }
  }

  /** Continuous layers: wind, the guard (rumble, boots, whistle, heartbeat) and the adaptive music. */
  update(game: Game, dt: number, playing: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.wind || !this.drone) return;
    const t = ctx.currentTime;
    const p = game.player;
    const speed = playing ? game.speed : 0;
    const air = p.state === 'air' ? 1 : 0;
    this.wind.gain.gain.setTargetAtTime(playing ? 0.015 + speed * 0.004 + air * 0.03 : 0.006, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(250 + speed * 70 + air * 500, t, 0.15);

    const c = game.guard;
    const near = c.active ? Math.max(0, 1 - c.delay / 2.1) : 0;
    this.drone.gain.gain.setTargetAtTime(playing || game.mode === 'over' ? near * near * 0.16 : 0, t, 0.25);
    this.drone.filter.frequency.setTargetAtTime(140 + near * 420, t, 0.25);

    // his boots: heavy steps, louder as he closes in
    if (c.active && (playing || game.mode === 'over') && c.state === 'run') {
      const ph = c.runPhase;
      const crossed = (q: number): boolean => (this.guardPhase < ph ? this.guardPhase < q && ph >= q : this.guardPhase < q || ph >= q);
      if (crossed(0.37) || crossed(0.87)) {
        const v = near * near;
        if (v > 0.02) {
          this.tone(70, 0.09, 0.22 * v, 'sine', 0, 45);
          this.burst(0.05, 0.12 * v, 'lowpass', 900);
        }
      }
    }
    this.guardPhase = c.runPhase;
    // whistle when he shouts
    if (c.shoutAge < this.lastShout && c.shoutKind === 0 && c.active) this.whistle();
    this.lastShout = c.shoutAge;

    const danger = c.danger;
    if (playing && danger > 0.6 && p.alive) {
      this.alarmT -= dt;
      if (this.alarmT <= 0) {
        // heartbeat
        this.tone(58, 0.12, 0.16 + danger * 0.12, 'sine', 0, 40);
        this.tone(52, 0.12, 0.1 + danger * 0.08, 'sine', 0.16, 38);
        this.alarmT = 0.75 - danger * 0.35;
      }
    }

    if (!this.musicOn) return;
    // after a pause the clock jumped ahead: don't schedule a backlog of notes
    if (this.nextChord < t - 0.5) this.nextChord = t + 0.1;
    if (this.nextBeat < t - 0.5) this.nextBeat = t + 0.05;
    // pads: one chord every 4 s
    while (this.nextChord < t + 0.25) {
      const chord = CHORDS[this.chordIdx % CHORDS.length];
      this.chordIdx++;
      const at = this.nextChord;
      for (let i = 0; i < chord.length; i++) this.pad(midi(chord[i]), at, 4.6, i === 0 ? 0.05 : 0.03);
      this.nextChord += 4;
    }
    // pulse: kicks join from flow 1, hats from flow 2
    const level = playing ? game.flowLevel : 0;
    while (this.nextBeat < t + 0.2) {
      const at = this.nextBeat;
      const b = this.beat++;
      if (level >= 1 && b % 2 === 0) this.kick(at, 0.18 + level * 0.04);
      if (level >= 2 && b % 2 === 1) this.hat(at, 0.03 + (level - 2) * 0.02);
      if (level >= 3 && b % 4 === 3) this.hat(at + 0.125, 0.025);
      this.nextBeat += 0.25; // 120 bpm, eighth notes
    }
  }

  private pad(freq: number, at: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    o.detune.value = (Math.random() - 0.5) * 12;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 1.4);
    g.gain.linearRampToValueAtTime(gain * 0.7, at + dur - 1.2);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    o.connect(f).connect(g).connect(this.musicBus);
    o.start(at);
    o.stop(at + dur + 0.1);
  }

  private kick(at: number, gain: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    o.connect(g).connect(this.musicBus);
    o.start(at);
    o.stop(at + 0.25);
  }

  private hat(at: number, gain: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    s.connect(f).connect(g).connect(this.musicBus);
    s.start(at, Math.random());
    s.stop(at + 0.06);
  }
}
