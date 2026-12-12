import { hex, type RGB } from '../core/math';

export interface Scarf {
  id: string;
  ru: string;
  en: string;
  color: string;
  rgb: RGB;
}

/** Prices live in the shop catalogue (SCARF_PRICES), by index. */
const make = (id: string, ru: string, en: string, color: string): Scarf => ({ id, ru, en, color, rgb: hex(color) });

export const SCARVES: Scarf[] = [
  make('ember', 'Уголь', 'Ember', '#ff4a2a'),
  make('saffron', 'Шафран', 'Saffron', '#ffad12'),
  make('mint', 'Мята', 'Mint', '#22d9a0'),
  make('sky', 'Небо', 'Sky', '#2f95ff'),
  make('violet', 'Фиалка', 'Violet', '#9a5bff'),
  make('rose', 'Роза', 'Rose', '#ff4f98'),
  make('ivory', 'Слоновая кость', 'Ivory', '#f3ede2'),
];
