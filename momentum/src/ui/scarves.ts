import { hex, type RGB } from '../core/math';

export interface Scarf {
  id: string;
  ru: string;
  en: string;
  color: string;
  rgb: RGB;
  /** total shards collected (lifetime) needed to unlock */
  unlock: number;
}

const make = (id: string, ru: string, en: string, color: string, unlock: number): Scarf => ({ id, ru, en, color, rgb: hex(color), unlock });

export const SCARVES: Scarf[] = [
  make('ember', 'Уголь', 'Ember', '#ff4a2a', 0),
  make('saffron', 'Шафран', 'Saffron', '#ffad12', 60),
  make('mint', 'Мята', 'Mint', '#22d9a0', 180),
  make('sky', 'Небо', 'Sky', '#2f95ff', 400),
  make('violet', 'Фиалка', 'Violet', '#9a5bff', 750),
  make('rose', 'Роза', 'Rose', '#ff4f98', 1200),
  make('ivory', 'Слоновая кость', 'Ivory', '#f3ede2', 2000),
];
