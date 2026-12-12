import { hex, mix, smoothstep, type RGB } from '../core/math';

export interface Palette {
  skyTop: RGB;
  skyMid: RGB;
  skyBot: RGB;
  sun: RGB;
  sunGlow: RGB;
  haze: RGB;
  fg: RGB;
  window: RGB;
  windowOn: number;
  stars: number;
  text: RGB;
  /** vertical position of the sun/moon (0 = top of screen, 1 = horizon) */
  sunY: number;
  sunSize: number;
  moon: number;
}

interface PaletteDef {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sun: string;
  sunGlow: string;
  haze: string;
  fg: string;
  window: string;
  windowOn: number;
  stars: number;
  text: string;
  sunY: number;
  sunSize: number;
  moon: number;
}

const DEFS: PaletteDef[] = [
  // dawn
  { skyTop: '#3b4778', skyMid: '#c48fa3', skyBot: '#ffd2ab', sun: '#fff4e2', sunGlow: '#ffb48a', haze: '#f0b6a6', fg: '#191624', window: '#ffe2b8', windowOn: 0.12, stars: 0.18, text: '#1a1623', sunY: 0.52, sunSize: 1.1, moon: 0 },
  // day
  { skyTop: '#64a8db', skyMid: '#a6d1ea', skyBot: '#eef6f6', sun: '#ffffff', sunGlow: '#fff4cf', haze: '#d3e6ee', fg: '#131a25', window: '#ffffff', windowOn: 0, stars: 0, text: '#141a24', sunY: 0.15, sunSize: 0.85, moon: 0 },
  // dusk
  { skyTop: '#2a1d4d', skyMid: '#b24f6c', skyBot: '#ffae69', sun: '#ffe7a6', sunGlow: '#ff874a', haze: '#df7d61', fg: '#170f1b', window: '#ffc978', windowOn: 0.3, stars: 0.3, text: '#1b111c', sunY: 0.58, sunSize: 1.3, moon: 0 },
  // night
  { skyTop: '#050916', skyMid: '#111b36', skyBot: '#283960', sun: '#eef2ff', sunGlow: '#5f78bd', haze: '#23345a', fg: '#04060c', window: '#ffc66e', windowOn: 0.5, stars: 1, text: '#e9edff', sunY: 0.13, sunSize: 0.6, moon: 1 },
];

const PALETTES: Palette[] = DEFS.map((d) => ({
  skyTop: hex(d.skyTop),
  skyMid: hex(d.skyMid),
  skyBot: hex(d.skyBot),
  sun: hex(d.sun),
  sunGlow: hex(d.sunGlow),
  haze: hex(d.haze),
  fg: hex(d.fg),
  window: hex(d.window),
  windowOn: d.windowOn,
  stars: d.stars,
  text: hex(d.text),
  sunY: d.sunY,
  sunSize: d.sunSize,
  moon: d.moon,
}));

export const PHASE_LENGTH = 750; // metres per time-of-day phase
const BLEND = 160;

function blend(a: Palette, b: Palette, t: number): Palette {
  const m = (x: RGB, y: RGB): RGB => mix(x, y, t);
  const n = (x: number, y: number): number => x + (y - x) * t;
  return {
    skyTop: m(a.skyTop, b.skyTop),
    skyMid: m(a.skyMid, b.skyMid),
    skyBot: m(a.skyBot, b.skyBot),
    sun: m(a.sun, b.sun),
    sunGlow: m(a.sunGlow, b.sunGlow),
    haze: m(a.haze, b.haze),
    fg: m(a.fg, b.fg),
    window: m(a.window, b.window),
    windowOn: n(a.windowOn, b.windowOn),
    stars: n(a.stars, b.stars),
    text: m(a.text, b.text),
    sunY: n(a.sunY, b.sunY),
    sunSize: n(a.sunSize, b.sunSize),
    moon: n(a.moon, b.moon),
  };
}

/** Palette for a given distance; the day cycles dawn → day → dusk → night. */
export function paletteAt(distance: number, startPhase: number): Palette {
  const d = Math.max(0, distance) + startPhase * PHASE_LENGTH;
  const idx = Math.floor(d / PHASE_LENGTH);
  const local = d - idx * PHASE_LENGTH;
  const a = PALETTES[idx % PALETTES.length];
  const b = PALETTES[(idx + 1) % PALETTES.length];
  const t = smoothstep((local - (PHASE_LENGTH - BLEND)) / BLEND);
  return t <= 0 ? a : blend(a, b, t);
}

export function phaseIndex(distance: number, startPhase: number): number {
  const d = Math.max(0, distance) + startPhase * PHASE_LENGTH;
  return Math.floor((d + BLEND / 2) / PHASE_LENGTH) % PALETTES.length;
}
