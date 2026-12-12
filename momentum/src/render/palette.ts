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
  // dawn: cold blue above, rose and peach at the horizon
  { skyTop: '#47548a', skyMid: '#a79fc0', skyBot: '#f2c3a6', sun: '#fff7ea', sunGlow: '#ffbf93', haze: '#d6bcc4', fg: '#0c0e17', window: '#ffe2b8', windowOn: 0.07, stars: 0.12, text: '#141220', sunY: 0.46, sunSize: 1.05, moon: 0 },
  // day: high, clean light
  { skyTop: '#4f86c0', skyMid: '#97bfdf', skyBot: '#e3ecf1', sun: '#fffdf6', sunGlow: '#fff0cc', haze: '#c3d4e2', fg: '#0d121b', window: '#ffffff', windowOn: 0, stars: 0, text: '#121823', sunY: 0.17, sunSize: 0.85, moon: 0 },
  // golden hour: lavender-blue sky, a big low sun, peach haze
  { skyTop: '#5d6d9c', skyMid: '#a6a8c8', skyBot: '#f4c79d', sun: '#fff6e2', sunGlow: '#ffb877', haze: '#cdb7bf', fg: '#0a0c14', window: '#ffc978', windowOn: 0.07, stars: 0.06, text: '#13111b', sunY: 0.42, sunSize: 1.2, moon: 0 },
  // night: deep blue, warm windows, moon
  { skyTop: '#050914', skyMid: '#0f1a33', skyBot: '#24365c', sun: '#eef2ff', sunGlow: '#5f78bd', haze: '#1f2f52', fg: '#03050a', window: '#ffc66e', windowOn: 0.55, stars: 1, text: '#e9edff', sunY: 0.16, sunSize: 0.6, moon: 1 },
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
