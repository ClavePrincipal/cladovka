import type { PopupKey } from '../game/game';
import type { TrickId, ZoneKind } from '../game/tricks';
import type { HintKind } from '../game/world';

export type Lang = 'ru' | 'en';

const ru = {
  tagline: 'паркур над городом',
  play: 'Бежать',
  tutorial: 'Обучение',
  settings: 'Настройки',
  style: 'Стиль',
  best: 'Рекорд',
  shards: 'Осколки',
  pause: 'Пауза',
  resume: 'Продолжить',
  restart: 'Заново',
  menu: 'Меню',
  back: 'Назад',
  retry: 'Ещё раз',
  caught: 'Охранник поймал',
  shoutStop: 'Стоять!',
  shoutGot: 'Попался!',
  fell: 'Сорвался',
  distance: 'Дистанция',
  score: 'Очки',
  tricks: 'Трюки',
  bestChain: 'Лучшая серия',
  newRecord: 'Новый рекорд',
  sound: 'Звуки',
  music: 'Музыка',
  haptics: 'Вибрация',
  quality: 'Графика',
  qualityHigh: 'Высокая',
  qualityLow: 'Экономная',
  language: 'Язык',
  sensitivity: 'Чувствительность свайпа',
  sensLow: 'Низкая',
  sensNormal: 'Обычная',
  sensHigh: 'Высокая',
  reduceMotion: 'Меньше тряски',
  on: 'Вкл',
  off: 'Выкл',
  replayTutorial: 'Пройти заново',
  rotate: 'Поверните устройство горизонтально',
  controls: 'Свайпы: ↑ прыжок · ↓ подкат · в воздухе ↑ → ← — трюки',
  keys: 'Клавиши: ↑/W/Пробел · ↓/S · →/D · ←/A · Esc — пауза',
  flow: 'Поток',
  unlockAt: 'Собери {n} осколков',
  selected: 'Выбран',
  collected: 'Всего собрано: {n}',
  phase0: 'Рассвет',
  phase1: 'День',
  phase2: 'Закат',
  phase3: 'Ночь',
  go: 'Охранник на хвосте — беги!',
  recordToast: 'Новый рекорд!',
  m: 'м',
  gradePerfect: 'Идеально',
  gradeGood: 'Чисто',
  signature: 'Фирменные',
  levels: 'Уровни',
  endless: 'Бесконечный',
  finish: 'ФИНИШ',
  levelDone: 'Уровень пройден',
  levelFailed: 'Не вышло',
  next: 'Дальше',
  bestTime: 'Лучшее: {t}',
  parTime: 'Цель: {t}',
  starFinish: 'Финиш',
  starBonuses: 'Все бонусы',
  starTime: 'Быстрее {t}',
  bonuses: 'Бонусы',
  progress: 'Пройдено',
  locked: 'Закрыто',
  bonusToast: 'Бонус {n} / 5',
  levelN: 'Уровень {n}',
  starsTotal: '{n} из {m}',
  newBest: 'Новое лучшее время',
  unlockDistrict: 'Пройди последний уровень района «{d}»',
};

type Dict = typeof ru;

const en: Dict = {
  tagline: 'rooftop parkour',
  play: 'Run',
  tutorial: 'Tutorial',
  settings: 'Settings',
  style: 'Style',
  best: 'Best',
  shards: 'Shards',
  pause: 'Paused',
  resume: 'Resume',
  restart: 'Restart',
  menu: 'Menu',
  back: 'Back',
  retry: 'Run again',
  caught: 'Security got you',
  shoutStop: 'Stop right there!',
  shoutGot: 'Gotcha!',
  fell: 'You fell',
  distance: 'Distance',
  score: 'Score',
  tricks: 'Tricks',
  bestChain: 'Best chain',
  newRecord: 'New record',
  sound: 'Sound',
  music: 'Music',
  haptics: 'Haptics',
  quality: 'Graphics',
  qualityHigh: 'High',
  qualityLow: 'Battery saver',
  language: 'Language',
  sensitivity: 'Swipe sensitivity',
  sensLow: 'Low',
  sensNormal: 'Normal',
  sensHigh: 'High',
  reduceMotion: 'Reduce shake',
  on: 'On',
  off: 'Off',
  replayTutorial: 'Play again',
  rotate: 'Rotate your device to landscape',
  controls: 'Swipe: ↑ jump · ↓ slide · in the air ↑ → ← for tricks',
  keys: 'Keys: ↑/W/Space · ↓/S · →/D · ←/A · Esc to pause',
  flow: 'Flow',
  unlockAt: 'Collect {n} shards',
  selected: 'Selected',
  collected: 'Collected in total: {n}',
  phase0: 'Dawn',
  phase1: 'Day',
  phase2: 'Dusk',
  phase3: 'Night',
  go: 'Security on your tail — run!',
  recordToast: 'New record!',
  m: 'm',
  gradePerfect: 'Perfect',
  gradeGood: 'Clean',
  signature: 'Signature',
  levels: 'Levels',
  endless: 'Endless',
  finish: 'FINISH',
  levelDone: 'Level complete',
  levelFailed: 'Not this time',
  next: 'Next',
  bestTime: 'Best: {t}',
  parTime: 'Target: {t}',
  starFinish: 'Finish',
  starBonuses: 'All bonuses',
  starTime: 'Under {t}',
  bonuses: 'Bonuses',
  progress: 'Progress',
  locked: 'Locked',
  bonusToast: 'Bonus {n} / 5',
  levelN: 'Level {n}',
  starsTotal: '{n} of {m}',
  newBest: 'New best time',
  unlockDistrict: 'Finish the last level of {d}',
};

const HINTS: Record<Lang, Record<HintKind, [string, string]>> = {
  ru: {
    jump: ['↑', 'Свайп вверх — прыжок'],
    vault: ['↑', 'Свайп вверх у препятствия — перемахнуть'],
    slide: ['↓', 'Свайп вниз — подкат'],
    climb: ['↑', 'Свайп вверх у стены — взобраться'],
    trick: ['↑ →', 'Прыгни, а в воздухе свайп вверх или вправо — сальто'],
    roll: ['↓', 'Свайп вниз перед приземлением — перекат'],
    zone: ['◆', 'Свайп вверх, когда кольцо сожмётся — фирменный трюк'],
    go: ['', 'Охранник на хвосте — беги!'],
  },
  en: {
    jump: ['↑', 'Swipe up to jump'],
    vault: ['↑', 'Swipe up near an obstacle to vault it'],
    slide: ['↓', 'Swipe down to slide'],
    climb: ['↑', 'Swipe up at a wall to climb it'],
    trick: ['↑ →', 'Jump, then swipe up or right in the air to flip'],
    roll: ['↓', 'Swipe down before landing to roll'],
    zone: ['◆', 'Swipe up as the ring closes for a signature trick'],
    go: ['', 'Security on your tail — run!'],
  },
};

const POPUPS: Record<Lang, Record<PopupKey, string>> = {
  ru: {
    edge: 'С края',
    vault: 'Перемах',
    perfect: 'Идеально',
    slide: 'Подкат',
    climb: 'Подъём',
    ledge: 'Зацеп',
    mantle: 'Выход',
    roll: 'Перекат',
    backflip: 'Сальто назад',
    frontflip: 'Сальто вперёд',
    twist: 'Винт',
    sketchy: 'На грани',
    flow: 'Поток',
    stumble: 'Сбился',
    hardland: 'Жёстко',
    trickFail: 'Не докрутил',
  },
  en: {
    edge: 'Edge',
    vault: 'Vault',
    perfect: 'Perfect',
    slide: 'Slide',
    climb: 'Climb',
    ledge: 'Cat leap',
    mantle: 'Step up',
    roll: 'Roll',
    backflip: 'Backflip',
    frontflip: 'Front flip',
    twist: 'Twist',
    sketchy: 'Sketchy',
    flow: 'Flow',
    stumble: 'Stumble',
    hardland: 'Hard landing',
    trickFail: 'Under-rotated',
  },
};

const TRICK_NAMES: Record<Lang, Record<TrickId, string>> = {
  ru: {
    gainer: 'Гейнер',
    corkscrew: 'Штопор',
    doubleFront: 'Двойное вперёд',
    doubleFull: 'Двойной винт',
    kong: 'Конг',
    dash: 'Дэш',
    reverse: 'Реверс',
    kongFlip: 'Конг-сальто',
    diveRoll: 'Нырок',
    kipUp: 'Подкат с кипом',
    wallRun: 'Забег по стене',
    wallFlip: 'Сальто со стены',
  },
  en: {
    gainer: 'Gainer',
    corkscrew: 'Corkscrew',
    doubleFront: 'Double Front',
    doubleFull: 'Double Full',
    kong: 'Kong Vault',
    dash: 'Dash Vault',
    reverse: 'Reverse Vault',
    kongFlip: 'Kong Flip',
    diveRoll: 'Dive Roll',
    kipUp: 'Kip-up Slide',
    wallRun: 'Wall Run',
    wallFlip: 'Wall Flip',
  },
};

const ZONE_NAMES: Record<Lang, Record<ZoneKind, string>> = {
  ru: { air: 'Прыжки', vault: 'Перемахи', slide: 'Подкаты', climb: 'Стены' },
  en: { air: 'Air', vault: 'Vaults', slide: 'Slides', climb: 'Walls' },
};

export function detectLang(): Lang {
  const l = (navigator.language || 'en').toLowerCase();
  return /^(ru|uk|be|kk|ky|uz|tg|hy|az)/.test(l) ? 'ru' : 'en';
}

export class I18n {
  constructor(public lang: Lang) {}
  t(key: keyof Dict, vars?: Record<string, string | number>): string {
    let s = (this.lang === 'ru' ? ru : en)[key];
    if (vars) for (const k in vars) s = s.replace(`{${k}}`, String(vars[k]));
    return s;
  }
  hint(kind: HintKind): [string, string] {
    return HINTS[this.lang][kind];
  }
  popup(key: PopupKey): string {
    return POPUPS[this.lang][key].toUpperCase();
  }
  trick(id: TrickId): string {
    return TRICK_NAMES[this.lang][id];
  }
  zone(kind: ZoneKind): string {
    return ZONE_NAMES[this.lang][kind];
  }
  /** 00:42.17 */
  time(sec: number): string {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    const whole = Math.floor(r);
    const cs = Math.floor((r - whole) * 100);
    return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }
  num(n: number): string {
    return Math.floor(n).toLocaleString(this.lang === 'ru' ? 'ru-RU' : 'en-US');
  }
}
