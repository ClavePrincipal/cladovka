import type { PopupKey } from '../game/game';
import type { ProductId } from '../game/shop';
import type { OutfitId } from '../render/looks';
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
  shop: 'Магазин',
  tabTricks: 'Трюки',
  tabOutfits: 'Образы',
  tabScarves: 'Шарфы',
  tabPacks: 'Наборы',
  buy: 'Купить',
  equip: 'Надеть',
  equipped: 'Надето',
  owned: 'Есть',
  inRotation: 'В ротации',
  notEnough: 'Не хватает ◆ {n}',
  free: 'Бесплатно',
  tier1: 'Базовый',
  tier2: 'Про',
  tier3: 'Элита',
  trickInfo: '{zone} · {tier} · {pts} очков',
  trickNote: 'Купленные трюки чередуются в фирменных зонах своего типа. На звёзды и время не влияют.',
  outfitNote: 'Только внешний вид.',
  scarfNote: 'Цвет шарфа — это и цвет интерфейса.',
  iapOnly: 'Продаётся отдельно',
  inSupporter: 'В наборе «Поддержка»',
  demoBadge: 'Демо',
  demoNote: 'Демо-магазин: деньги не списываются. В сборке для App Store и Google Play здесь откроется системное окно оплаты.',
  confirm: 'Подтвердить',
  cancel: 'Отмена',
  restore: 'Восстановить покупки',
  restored: 'Покупки восстановлены',
  purchased: 'Готово: {name}',
  thanks: 'Спасибо, что поддерживаете игру!',
  secondChance: 'Второй шанс',
  reviveAd: 'Продолжить · ролик',
  reviveFree: 'Продолжить',
  reviveNote: 'Вернёшься на крышу чуть впереди, охранник отстанет. Один раз за забег.',
  supporterPerk: 'Без рекламы — спасибо за поддержку',
  noThanks: 'Нет, спасибо',
  adTitle: 'Рекламный ролик',
  adDemo: 'Демо: здесь будет видеоролик рекламодателя. Награда — после просмотра.',
  adClose: 'Закрыть без награды',
  doubleAd: '×2 за ролик',
  doubled: 'Удвоено',
  supporterX2: 'Поддержка ×2',
  pickups: 'Подобрано',
  reward: 'Награда',
  wallet: 'Баланс',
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
  shop: 'Shop',
  tabTricks: 'Tricks',
  tabOutfits: 'Outfits',
  tabScarves: 'Scarves',
  tabPacks: 'Packs',
  buy: 'Buy',
  equip: 'Wear',
  equipped: 'Wearing',
  owned: 'Owned',
  inRotation: 'In rotation',
  notEnough: 'Need ◆ {n} more',
  free: 'Free',
  tier1: 'Basic',
  tier2: 'Pro',
  tier3: 'Elite',
  trickInfo: '{zone} · {tier} · {pts} pts',
  trickNote: 'Owned tricks take turns in signature zones of their kind. They never affect stars or times.',
  outfitNote: 'Looks only.',
  scarfNote: 'The scarf colour is the interface colour too.',
  iapOnly: 'Sold separately',
  inSupporter: 'Part of the Supporter pack',
  demoBadge: 'Demo',
  demoNote: 'Demo store: nothing is charged. In the App Store / Google Play build this opens the system payment sheet.',
  confirm: 'Confirm',
  cancel: 'Cancel',
  restore: 'Restore purchases',
  restored: 'Purchases restored',
  purchased: 'Done: {name}',
  thanks: 'Thank you for supporting the game!',
  secondChance: 'Second chance',
  reviveAd: 'Continue · watch ad',
  reviveFree: 'Continue',
  reviveNote: 'Back on a roof just ahead, with the guard far behind. Once per run.',
  supporterPerk: 'No ad — thanks for your support',
  noThanks: 'No thanks',
  adTitle: 'Rewarded video',
  adDemo: "Demo: an advertiser's video plays here. The reward comes after it ends.",
  adClose: 'Close without reward',
  doubleAd: '×2 · watch ad',
  doubled: 'Doubled',
  supporterX2: 'Supporter ×2',
  pickups: 'Picked up',
  reward: 'Reward',
  wallet: 'Balance',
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

const OUTFIT_NAMES: Record<Lang, Record<OutfitId, string>> = {
  ru: { street: 'Улица', track: 'Спорт', mint: 'Мята', courier: 'Курьер', shadow: 'Тень', neon: 'Неон', ronin: 'Ронин', gold: 'Золото' },
  en: { street: 'Street', track: 'Track', mint: 'Mint', courier: 'Courier', shadow: 'Shadow', neon: 'Neon', ronin: 'Ronin', gold: 'Gold' },
};

const PRODUCT_TEXT: Record<Lang, Record<ProductId, [string, string]>> = {
  ru: {
    starter: ['Стартовый набор', 'Образ «Курьер», трюки «Штопор» и «Реверс» и ◆ 2 000. Можно купить один раз.'],
    supporter: ['Поддержка', 'Золотой образ, ×2 осколков за каждый забег и второй шанс без рекламы. Навсегда.'],
    outfit_neon: ['Образ «Неон»', 'Светящиеся бирюзовые вставки. Только внешний вид.'],
    outfit_ronin: ['Образ «Ронин»', 'Белое с красным. Только внешний вид.'],
    shards_s: ['Горсть осколков', '◆ 2 500 на трюки, образы и шарфы.'],
    shards_m: ['Мешок осколков', '◆ 8 000 на трюки, образы и шарфы.'],
    shards_l: ['Сундук осколков', '◆ 20 000 — почти весь каталог.'],
    tip: ['Чашка кофе', 'Просто спасибо разработчику. Ничего не даёт, кроме нашей благодарности.'],
  },
  en: {
    starter: ['Starter pack', 'Courier outfit, Corkscrew and Reverse Vault, and ◆ 2,000. One per player.'],
    supporter: ['Supporter', 'Gold outfit, ×2 shards from every run and a second chance without ads. Forever.'],
    outfit_neon: ['Neon outfit', 'Glowing teal trims. Looks only.'],
    outfit_ronin: ['Ronin outfit', 'White and red. Looks only.'],
    shards_s: ['Handful of shards', '◆ 2,500 for tricks, outfits and scarves.'],
    shards_m: ['Bag of shards', '◆ 8,000 for tricks, outfits and scarves.'],
    shards_l: ['Chest of shards', '◆ 20,000 — nearly the whole catalogue.'],
    tip: ['Cup of coffee', 'A plain thank-you to the developer. It gives nothing but our gratitude.'],
  },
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
  outfit(id: OutfitId): string {
    return OUTFIT_NAMES[this.lang][id];
  }
  /** [name, description] */
  product(id: ProductId): [string, string] {
    return PRODUCT_TEXT[this.lang][id];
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
