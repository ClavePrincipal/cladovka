import { Audio } from '../audio/audio';
import { css, type RGB } from '../core/math';
import { loadSave, writeSave, type SaveData } from '../core/storage';
import { Game, type FxEvent } from '../game/game';
import { HapticsOut, exitApp, initNative, type HapticKind } from '../platform/native';
import { createStore, type AdPlacement, type Ads, type Store } from '../platform/store';
import {
  OUTFIT_SHOP,
  PRODUCTS,
  PRODUCT_BY_ID,
  buyWithShards,
  earnings,
  endlessBonus,
  grantProduct,
  isSupporter,
  levelBonus,
  owns,
  shardPrice,
  type Earnings,
  type ProductId,
  type ShopItem,
} from '../game/shop';
import { TRICKS, TRICK_BY_ID } from '../game/tricks';
import { OUTFITS, type OutfitId } from '../render/looks';
import { Preview } from '../render/preview';
import { phaseIndex } from '../render/palette';
import {
  BONUSES_PER_LEVEL,
  DISTRICTS,
  LEVELS,
  LEVELS_PER_DISTRICT,
  STAR_BONUSES,
  STAR_FINISH,
  STAR_TIME,
  isUnlocked,
  nextLevel,
  starCount,
  starsOf,
  type LevelDef,
} from '../game/levels';
import type { Grade, TrickId } from '../game/tricks';
import { Renderer } from '../render/renderer';
import { GOLD } from '../render/zones';
import { I18n, detectLang } from './i18n';
import { Input, type InputAction } from './input';
import { SCARVES } from './scarves';

type Screen = 'menu' | 'play' | 'pause' | 'over' | 'revive' | 'settings' | 'shop' | 'levels';
type ShopTab = 'tricks' | 'outfits' | 'scarves' | 'packs';
const SHOP_TABS: ShopTab[] = ['tricks', 'outfits', 'scarves', 'packs'];

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector(sel) as T;

/** Starting time of day follows the player's clock: a morning run starts at dawn, a late one at night. */
function phaseFromClock(): number {
  const forced = new URLSearchParams(location.search).get('phase');
  if (forced !== null) return Number(forced) % 4;
  const h = new Date().getHours();
  if (h >= 5 && h < 10) return 0;
  if (h >= 10 && h < 17) return 1;
  if (h >= 17 && h < 21) return 2;
  return 3;
}

export class App {
  game = new Game();
  renderer: Renderer;
  audio = new Audio();
  haptics = new HapticsOut();
  input: Input;
  save: SaveData;
  i18n: I18n;
  screen: Screen = 'menu';
  private returnTo: Screen = 'menu';
  private startPhase = phaseFromClock();
  private canvas = $<HTMLCanvasElement>('#game');
  private els = {
    hud: $('#hud'),
    main: $('#hud-main'),
    sub: $('#hud-sub'),
    prog: $('#hud-prog'),
    progBar: $('#hud-prog i'),
    pill: $('#hud-pill'),
    dia: $('#hud-dia'),
    flowSegs: Array.from(document.querySelectorAll<HTMLElement>('#flow i')),
    flowLabel: $('#flow-label'),
    hint: $('#hint'),
    banner: $('#banner'),
    toast: $('#toast'),
    screen: $('#screen'),
    rotate: $('#rotate'),
  };
  private hud = { main: '', sub: '', pill: '', prog: -1, flow: '', level: -1, mode: '' };
  /** the story level being played (null = endless / tutorial) */
  private currentLevel: LevelDef | null = null;
  private levelTab = 0;
  private hintKey = '';
  private lastPhase = -1;
  private recordToastShown = false;
  private ink = '';
  private dprScale = 1;
  private slowFrames = 0;
  private portrait = false;
  private lastTime = 0;
  private overShown = false;
  private store: Store;
  private ads: Ads;
  private preview: Preview | null = null;
  private shopTab: ShopTab = 'tricks';
  private shopSel: Record<ShopTab, string> = { tricks: 'corkscrew', outfits: 'street', scarves: '0', packs: 'starter' };
  /** shards credited for the run on screen, and whether the ad doubling was used */
  private earned: Earnings | null = null;
  private doubled = false;
  /** guards async flows (ads, purchases) against the screen having moved on */
  private busy = false;
  private modal: ((ok: boolean) => void) | null = null;
  private reviveTimer = 0;
  private get accent(): RGB {
    return (SCARVES[this.save.scarf] ?? SCARVES[0]).rgb;
  }
  private cardLabels = {
    trick: (id: TrickId): string => this.i18n.trick(id),
    grade: (g: Grade): string => this.i18n.t(g === 'perfect' ? 'gradePerfect' : 'gradeGood'),
  };

  constructor() {
    this.save = loadSave();
    this.i18n = new I18n(this.save.settings.lang ?? detectLang());
    document.documentElement.lang = this.i18n.lang;
    this.renderer = new Renderer(this.canvas);
    ({ store: this.store, ads: this.ads } = createStore({
      confirmPurchase: (id) => this.confirmSheet(id),
      showAd: (p) => this.demoAd(p),
    }));
    this.syncOwned();
    this.input = new Input(this.canvas, (a) => this.onInput(a), (k) => this.onKey(k));
    this.applySettings();

    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (el) this.action(el.dataset.action!, el.dataset.value);
    });
    // audio may only start from a gesture
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });

    initNative({
      onBack: () => this.back(),
      onPause: () => {
        if (this.screen === 'play') this.pause();
        this.audio.suspend();
      },
      onResume: () => this.audio.resume(),
    });

    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    this.resize();

    this.game.setup({});
    this.showMenu();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ───────────────────────────── loop ─────────────────────────────

  private frame(now: number): void {
    const dt = this.lastTime ? Math.min(0.1, (now - this.lastTime) / 1000) : 1 / 60;
    this.lastTime = now;
    const g = this.game;
    const frozen =
      this.screen === 'pause' || (this.screen === 'settings' && this.returnTo === 'pause') || (this.portrait && this.screen === 'play');

    if (!frozen) {
      g.update(dt);
      for (const e of g.fx) this.onFx(e);
      g.fx.length = 0;
    }

    const accent = this.accent;
    this.renderer.render(g, frozen ? 0 : dt, {
      label: (k) => this.i18n.popup(k),
      shout: (k) => this.i18n.t(k ? 'shoutGot' : 'shoutStop'),
      card: this.cardLabels,
      finish: this.i18n.t('finish'),
      accent,
      outfit: OUTFITS[this.save.outfit],
      startPhase: this.startPhase,
      high: this.save.settings.quality === 'high',
      reduceMotion: this.save.settings.reduceMotion,
    });
    this.syncColors(accent);
    if (this.screen === 'shop' && this.preview) this.drawPreview(dt);
    this.audio.update(g, dt, this.screen === 'play' && !frozen);

    if (this.screen === 'play') {
      this.updateHud();
      if (g.overReady && !this.overShown) this.showOver();
    }
    this.adaptQuality(dt);
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Drop internal resolution if the device can't hold the frame rate. */
  private adaptQuality(dt: number): void {
    if (this.screen !== 'play') return;
    if (dt > 0.026) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames > 90 && this.dprScale > 0.6) {
      this.dprScale -= 0.15;
      this.slowFrames = 0;
      this.resize();
    }
  }

  private resize(): void {
    const vv = window.visualViewport;
    const w = Math.round(vv?.width ?? window.innerWidth);
    const h = Math.round(vv?.height ?? window.innerHeight);
    const cap = this.save.settings.quality === 'high' ? 2.5 : 1.25;
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, cap) * this.dprScale);
    this.renderer.resize(w, h, dpr);
    this.game.camera.aspect = w / h;
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.portrait = coarse && h > w;
    this.els.rotate.classList.toggle('hidden', !this.portrait);
    this.els.rotate.querySelector('p')!.textContent = this.i18n.t('rotate');
  }

  private syncColors(accent: RGB): void {
    // the UI is dark glass over the scene; only the accent follows the scarf
    const key = accent.join();
    if (key === this.ink) return;
    this.ink = key;
    document.documentElement.style.setProperty('--accent', css(accent));
  }

  // ───────────────────────────── input ─────────────────────────────

  private onInput(a: InputAction): void {
    if (this.screen === 'play') this.game.input(a);
  }

  private onKey(k: 'pause' | 'confirm'): void {
    if (k === 'pause') {
      if (this.screen === 'play') this.pause();
      else this.back();
    } else if (k === 'confirm') {
      if (this.modal) this.action('modalYes');
      else if (this.screen === 'revive') this.action('revive');
      else if (this.screen === 'menu') this.action('play');
      else if (this.screen === 'over') this.action(this.game.stats.cause === 'finish' && this.currentLevel && nextLevel(this.currentLevel) ? 'next' : 'retry');
      else if (this.screen === 'pause') this.resume();
    }
  }

  private back(): void {
    if (this.modal) return this.action('modalNo');
    switch (this.screen) {
      case 'play':
        this.pause();
        break;
      case 'pause':
        this.resume();
        break;
      case 'settings':
      case 'shop':
        this.go(this.returnTo);
        break;
      case 'revive':
        this.action('decline');
        break;
      case 'levels':
        this.toMenu();
        break;
      case 'over':
        this.toMenu();
        break;
      case 'menu':
        exitApp();
        break;
    }
  }

  private action(name: string, value?: string): void {
    this.haptics.play('select');
    const s = this.save.settings;
    switch (name) {
      case 'play':
        if (!this.save.tutorialDone) return this.play(true);
        this.levelTab = this.defaultTab();
        return this.go('levels');
      case 'levels':
        if (this.screen === 'over' || this.screen === 'pause') {
          this.game.setup({});
          this.startPhase = phaseFromClock();
          this.renderer.resetCosmetics();
        }
        this.levelTab = this.currentLevel ? this.currentLevel.district : this.defaultTab();
        return this.go('levels');
      case 'district': {
        const d = Number(value);
        if (d >= 0 && d < DISTRICTS.length) this.levelTab = d;
        return this.go('levels');
      }
      case 'level': {
        const l = LEVELS.find((x) => x.id === value);
        if (l && isUnlocked(l, this.save.levels)) this.startLevel(l);
        return;
      }
      case 'next': {
        const n = this.currentLevel ? nextLevel(this.currentLevel) : null;
        if (n) return this.startLevel(n);
        return this.go('levels');
      }
      case 'endless':
        return this.startEndless();
      case 'tutorial':
        return this.play(true);
      case 'pause':
        return this.pause();
      case 'resume':
        return this.resume();
      case 'restart':
      case 'retry':
        return this.retry();
      case 'menu':
        return this.toMenu();
      case 'settings':
        this.returnTo = this.screen === 'pause' ? 'pause' : 'menu';
        return this.go('settings');
      case 'shop':
        this.returnTo = 'menu';
        if (value && SHOP_TABS.includes(value as ShopTab)) this.shopTab = value as ShopTab;
        return this.go('shop');
      case 'shopTab':
        if (SHOP_TABS.includes(value as ShopTab)) this.shopTab = value as ShopTab;
        return this.updateShop();
      case 'shopSel':
        this.shopSel[this.shopTab] = value ?? '';
        return this.updateShop();
      case 'shopAct':
        return this.shopAct();
      case 'restore':
        return void this.restore();
      case 'modalYes':
      case 'modalNo': {
        const m = this.modal;
        this.modal = null;
        document.querySelector('.modal')?.remove();
        m?.(name === 'modalYes');
        return;
      }
      case 'revive':
        return void this.acceptRevive();
      case 'decline':
        return this.declineRevive();
      case 'double':
        return void this.doubleShards();
      case 'back':
        return this.go(this.returnTo);
      case 'set': {
        const [key, v] = (value ?? '').split(':');
        if (key === 'sound') s.sound = v === '1';
        if (key === 'music') s.music = v === '1';
        if (key === 'haptics') s.haptics = v === '1';
        if (key === 'quality') s.quality = v === 'low' ? 'low' : 'high';
        if (key === 'sens') s.sensitivity = v as typeof s.sensitivity;
        if (key === 'motion') s.reduceMotion = v === '1';
        if (key === 'lang') {
          s.lang = v === 'auto' ? null : (v as 'ru' | 'en');
          this.i18n.lang = s.lang ?? detectLang();
          document.documentElement.lang = this.i18n.lang;
        }
        writeSave(this.save);
        this.applySettings();
        this.resize();
        return this.go('settings');
      }
      case 'replay':
        return this.play(true);
    }
  }

  private applySettings(): void {
    const s = this.save.settings;
    this.audio.setEnabled(s.sound, s.music);
    this.haptics.enabled = s.haptics;
    this.input.sensitivity = s.sensitivity;
    this.game.camera.reduceMotion = s.reduceMotion;
    this.game.particles.enabled = true;
  }

  // ───────────────────────────── flow between screens ─────────────────────────────

  private go(screen: Screen): void {
    this.screen = screen;
    const ui = this.els.screen;
    this.els.hud.classList.toggle('hidden', screen !== 'play' && screen !== 'pause');
    if (screen !== 'play') this.els.hint.classList.add('hidden');
    switch (screen) {
      case 'menu':
        ui.innerHTML = this.menuHtml();
        break;
      case 'play':
        ui.innerHTML = '';
        break;
      case 'pause':
        ui.innerHTML = this.pauseHtml();
        break;
      case 'over':
        break;
      case 'settings':
        ui.innerHTML = this.settingsHtml();
        break;
      case 'shop':
        ui.innerHTML = this.shopHtml();
        this.preview = new Preview(ui.querySelector<HTMLCanvasElement>('#preview')!);
        this.updateShop();
        break;
      case 'revive':
        ui.innerHTML = this.reviveHtml();
        break;
      case 'levels':
        ui.innerHTML = this.levelsHtml();
        break;
    }
    const first = ui.firstElementChild as HTMLElement | null;
    if (screen !== 'shop') this.preview = null;
    if (first && screen !== 'settings' && screen !== 'shop' && screen !== 'levels') {
      first.classList.remove('fade-in');
      void first.offsetWidth;
      first.classList.add('fade-in');
    }
  }

  private showMenu(): void {
    this.renderer.resetCosmetics();
    this.go('menu');
  }

  private play(tutorial = !this.save.tutorialDone): void {
    this.audio.unlock();
    this.currentLevel = null;
    if (tutorial || this.game.mode !== 'menu') {
      this.game.setup({ tutorial });
      this.renderer.resetCosmetics();
    }
    this.startPhase = phaseFromClock();
    this.beginRun();
  }

  private startLevel(l: LevelDef): void {
    this.audio.unlock();
    this.currentLevel = l;
    this.game.setup({ level: l });
    this.renderer.resetCosmetics();
    this.startPhase = DISTRICTS[l.district].phase;
    this.beginRun();
  }

  private startEndless(): void {
    this.audio.unlock();
    this.currentLevel = null;
    this.game.setup({});
    this.renderer.resetCosmetics();
    this.startPhase = phaseFromClock();
    this.beginRun();
  }

  private retry(): void {
    if (this.currentLevel) return this.startLevel(this.currentLevel);
    this.startEndless();
  }

  /** District of the first level not yet finished. */
  private defaultTab(): number {
    const l = LEVELS.find((x) => !(this.save.levels[x.id]?.best > 0)) ?? LEVELS[LEVELS.length - 1];
    return l.district;
  }

  private beginRun(): void {
    this.overShown = false;
    this.recordToastShown = this.save.bestDistance <= 0;
    this.lastPhase = phaseIndex(0, this.startPhase);
    this.hud = { main: '', sub: '', pill: '', prog: -1, flow: '', level: -1, mode: '' };
    this.earned = null;
    this.doubled = false;
    this.game.start();
    this.go('play');
  }

  private pause(): void {
    if (this.screen !== 'play' || this.game.mode === 'over') return;
    this.go('pause');
  }

  private resume(): void {
    this.lastTime = 0;
    this.go('play');
  }

  private toMenu(): void {
    this.game.setup({});
    this.startPhase = phaseFromClock();
    this.showMenu();
  }

  // ───────────────────────────── game feedback ─────────────────────────────

  private onFx(e: FxEvent): void {
    this.audio.event(e);
    const h = (k: HapticKind): void => this.haptics.play(k);
    switch (e.type) {
      case 'jump':
        h('light');
        break;
      case 'land':
        if (e.fall > 2.5) h('medium');
        break;
      case 'vault':
        h(e.perfect ? 'medium' : 'light');
        if (e.perfect) this.renderer.doFlash(this.accent, 0.06);
        break;
      case 'climb':
      case 'ledge':
      case 'mantle':
        h('light');
        break;
      case 'roll':
        h('medium');
        break;
      case 'hardland':
      case 'stumble':
      case 'trickFail':
      case 'slam':
        h('heavy');
        break;
      case 'trick':
        h('medium');
        break;
      case 'special':
        h(e.grade === 'perfect' ? 'success' : 'medium');
        this.renderer.doFlash(e.grade === 'perfect' ? GOLD : this.accent, e.grade === 'perfect' ? 0.22 : 0.12);
        break;
      case 'specialDone':
        h('medium');
        break;
      case 'shard':
        h('select');
        break;
      case 'bonus':
        h('success');
        this.showToast(this.i18n.t('bonusToast', { n: e.count }));
        this.els.pill.parentElement!.classList.remove('pop');
        void this.els.pill.offsetWidth;
        this.els.pill.parentElement!.classList.add('pop');
        break;
      case 'finish':
        h('success');
        this.renderer.doFlash([255, 255, 255], 0.35);
        break;
      case 'revive':
        h('success');
        this.renderer.doFlash(this.accent, 0.3);
        this.renderer.resetCosmetics();
        break;
      case 'flowUp':
        h('success');
        this.renderer.doFlash(this.accent, 0.08);
        this.els.flowLabel.classList.add('pop');
        setTimeout(() => this.els.flowLabel.classList.remove('pop'), 180);
        break;
      case 'caught':
        h('error');
        this.renderer.doFlash([255, 255, 255], 0.75);
        break;
      case 'gameOver':
        h('error');
        break;
      case 'tutorialDone':
        this.save.tutorialDone = true;
        writeSave(this.save);
        this.showBanner(this.i18n.t('go'));
        break;
      default:
        break;
    }
  }

  private showBanner(text: string): void {
    const b = this.els.banner;
    b.textContent = text;
    b.classList.remove('hidden');
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';
  }

  private showToast(text: string): void {
    const t = this.els.toast;
    t.textContent = text;
    t.classList.remove('hidden');
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
  }

  private updateHud(): void {
    const g = this.game;
    const t = this.i18n;
    const L = this.currentLevel;
    const mode = L ? 'level' : 'endless';
    if (mode !== this.hud.mode) {
      this.hud.mode = mode;
      this.els.prog.classList.toggle('hidden', !L);
      this.els.dia.classList.toggle('hidden', !L);
    }
    let main: string;
    let sub: string;
    let pill: string;
    if (L) {
      main = t.time(g.stats.time);
      const best = this.save.levels[L.id]?.best ?? 0;
      sub = best > 0 ? t.t('bestTime', { t: t.time(best) }) : t.t('parTime', { t: t.time(L.par) });
      pill = `${g.stats.bonuses} / ${BONUSES_PER_LEVEL}`;
      const pr = Math.round(g.progress * 200) / 200;
      if (pr !== this.hud.prog) {
        this.hud.prog = pr;
        this.els.progBar.style.width = `${pr * 100}%`;
      }
    } else {
      const d = Math.floor(g.distance);
      main = `${t.num(d)} ${t.t('m')}`;
      sub = this.save.bestDistance > 0 ? `${t.t('best')} ${t.num(this.save.bestDistance)} ${t.t('m')}` : '';
      pill = t.num(g.totalScore);
      if (!this.recordToastShown && d > this.save.bestDistance) {
        this.recordToastShown = true;
        this.showToast(t.t('recordToast'));
      }
      const ph = phaseIndex(d, this.startPhase);
      if (ph !== this.lastPhase) {
        this.lastPhase = ph;
        this.showBanner(t.t(`phase${ph}` as 'phase0'));
      }
    }
    if (main !== this.hud.main) {
      this.hud.main = main;
      this.els.main.textContent = main;
    }
    if (sub !== this.hud.sub) {
      this.hud.sub = sub;
      this.els.sub.textContent = sub;
    }
    if (pill !== this.hud.pill) {
      this.hud.pill = pill;
      this.els.pill.textContent = pill;
    }
    const f = g.flow;
    const flowKey = f.toFixed(2);
    if (flowKey !== this.hud.flow) {
      this.hud.flow = flowKey;
      this.els.flowSegs.forEach((el, i) => el.style.setProperty('--fill', `${Math.round(Math.max(0, Math.min(1, f - i)) * 100)}%`));
    }
    if (g.flowLevel !== this.hud.level) {
      this.hud.level = g.flowLevel;
      this.els.flowLabel.textContent = g.flowLevel > 0 ? `${t.t('flow')} ×${g.multiplier}` : '';
    }
    // tutorial hint
    const hint = g.activeHint && g.activeHint.kind !== 'go' ? g.activeHint : null;
    const key = hint ? `${hint.kind}|${g.hintSlow}` : '';
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (hint) {
        const [glyph, text] = this.i18n.hint(hint.kind);
        this.els.hint.querySelector('.glyph')!.textContent = glyph;
        this.els.hint.querySelector('.text')!.textContent = text;
        this.els.hint.classList.remove('hidden');
        this.els.hint.classList.toggle('waiting', g.hintSlow);
      } else {
        this.els.hint.classList.add('hidden');
      }
    }
  }

  private showOver(): void {
    this.overShown = true;
    if (this.game.canRevive) return this.showRevive();
    this.showResults();
  }

  // ───────────────────────────── second chance ─────────────────────────────

  private showRevive(): void {
    this.go('revive');
    const token = ++this.reviveTimer;
    // the offer declines itself after a few seconds; nobody has to tap "no"
    setTimeout(() => {
      if (token === this.reviveTimer && this.screen === 'revive' && !this.busy && !this.modal) this.declineRevive();
    }, 6500);
  }

  private async acceptRevive(): Promise<void> {
    if (this.screen !== 'revive' || this.busy) return;
    this.reviveTimer++;
    let ok = isSupporter(this.save);
    if (!ok) {
      this.busy = true;
      ok = await this.ads.rewarded('revive');
      this.busy = false;
    }
    if (this.screen !== 'revive') return;
    if (!ok) return this.showRevive();
    if (!this.game.revive()) return this.showResults();
    this.overShown = false;
    this.lastTime = 0;
    this.go('play');
  }

  private declineRevive(): void {
    if (this.screen !== 'revive' || this.busy) return;
    this.reviveTimer++;
    this.showResults();
  }

  private reviveHtml(): string {
    const t = this.i18n;
    const free = isSupporter(this.save);
    const st = this.game.stats;
    const L = this.currentLevel;
    const where = L ? `${Math.round(this.game.progress * 100)}%` : `${t.num(this.game.distance)} ${t.t('m')}`;
    return `
      <div class="panel center revive">
        <div class="kicker">${st.cause === 'caught' ? t.t('caught') : t.t('fell')} · ${where}</div>
        <h3 class="result-title">${t.t('secondChance')}</h3>
        <div class="ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/></svg><span>↻</span></div>
        <p class="note">${t.t('reviveNote')}</p>
        <div class="row">
          <button class="btn primary" data-action="revive">${free ? t.t('reviveFree') : t.t('reviveAd')}</button>
          <button class="btn ghost" data-action="decline">${t.t('noThanks')}</button>
        </div>
        ${free ? `<div class="keys">${t.t('supporterPerk')}</div>` : ''}
      </div>`;
  }

  // ───────────────────────────── results ─────────────────────────────

  /** Credit the run's shards: pickups plus the reward, doubled for supporters. */
  private credit(bonus: number): Earnings {
    const e = earnings(this.game.stats.shards, bonus, isSupporter(this.save) ? 2 : 1);
    this.save.shards += e.total;
    this.save.totalShards += e.total;
    this.earned = e;
    this.doubled = false;
    return e;
  }

  private earnHtml(e: Earnings): string {
    const t = this.i18n;
    const parts = [`${t.t('pickups')} ${e.pickups}`];
    if (e.bonus) parts.push(`${t.t('reward')} ${t.num(e.bonus)}`);
    if (e.mult > 1) parts.push(t.t('supporterX2'));
    if (this.doubled) parts.push(t.t('doubled'));
    const canDouble = !this.doubled && !isSupporter(this.save) && e.total > 0;
    return `<div class="earn" id="earn">
      <i class="dia"></i><b>+${t.num(e.total * (this.doubled ? 2 : 1))}</b><small>${parts.join(' · ')}</small>
      ${canDouble ? `<button class="btn small ad" data-action="double">${t.t('doubleAd')}</button>` : ''}
    </div>`;
  }

  private async doubleShards(): Promise<void> {
    const e = this.earned;
    if (!e || this.doubled || this.busy || this.screen !== 'over') return;
    this.busy = true;
    const ok = await this.ads.rewarded('double');
    this.busy = false;
    if (!ok || this.screen !== 'over' || this.earned !== e || this.doubled) return;
    this.doubled = true;
    this.save.shards += e.total;
    this.save.totalShards += e.total;
    writeSave(this.save);
    const el = document.getElementById('earn');
    if (el) el.outerHTML = this.earnHtml(e);
    this.audio.event({ type: 'purchase' });
    this.haptics.play('success');
  }

  private showResults(): void {
    this.overShown = true;
    if (this.currentLevel) return this.showLevelResult(this.currentLevel);
    const g = this.game;
    const st = g.stats;
    const sv = this.save;
    const record = st.distance > sv.bestDistance;
    sv.runs++;
    sv.bestDistance = Math.max(sv.bestDistance, st.distance);
    sv.bestScore = Math.max(sv.bestScore, st.score);
    const earned = this.credit(endlessBonus(st.distance));
    writeSave(sv);
    const t = this.i18n;
    this.els.hud.classList.add('hidden');
    this.screen = 'over';
    this.els.screen.innerHTML = `
      <div class="panel fade-in">
        <div class="kicker">${st.cause === 'caught' ? t.t('caught') : t.t('fell')}</div>
        <div class="big">${t.num(st.distance)}<small>${t.t('m')}</small></div>
        ${record ? `<div class="badge">${t.t('newRecord')}</div>` : ''}
        <div class="stats">
          <div>${t.t('score')}<b>${t.num(st.score)}</b></div>
          <div>${t.t('tricks')}<b>${st.tricks}</b></div>
          <div>${t.t('bestChain')}<b>${st.bestChain}</b></div>
          <div>${t.t('best')}<b>${t.num(sv.bestDistance)}</b></div>
        </div>
        ${this.earnHtml(earned)}
        <div class="row">
          <button class="btn primary" data-action="retry">${t.t('retry')}</button>
          <button class="btn" data-action="menu">${t.t('menu')}</button>
        </div>
      </div>`;
    if (record) this.haptics.play('success');
  }

  /** Level results: stars (finish / all bonuses / par time), time, bonuses, or how far you got. */
  private showLevelResult(L: LevelDef): void {
    this.overShown = true;
    const g = this.game;
    const st = g.stats;
    const sv = this.save;
    const t = this.i18n;
    const done = st.cause === 'finish';
    const prev = sv.levels[L.id] ?? { best: 0, bonusMask: 0 };
    const before = starsOf(L, prev);
    let newBest = false;
    if (done) {
      newBest = prev.best <= 0 || st.time < prev.best;
      sv.levels[L.id] = { best: newBest ? st.time : prev.best, bonusMask: prev.bonusMask | st.bonusMask };
    }
    sv.runs++;
    const after = starsOf(L, sv.levels[L.id]);
    const earned = this.credit(levelBonus(done, starCount(after) - starCount(before)));
    writeSave(sv);
    const district = DISTRICTS[L.district];
    const dName = t.lang === 'ru' ? district.ru : district.en;
    this.els.hud.classList.add('hidden');
    this.screen = 'over';
    const next = nextLevel(L);
    if (done) {
      const star = (bit: number, label: string, i: number): string => {
        const on = (after & bit) !== 0;
        const fresh = on && (before & bit) === 0;
        return `<div class="star ${on ? 'on' : ''} ${fresh ? 'fresh' : ''}" style="--d:${0.25 + i * 0.22}s"><i></i><span>${label}</span></div>`;
      };
      const allMask = sv.levels[L.id].bonusMask;
      const gems = Array.from({ length: BONUSES_PER_LEVEL }, (_, i) => `<i class="gem ${st.bonusMask & (1 << i) ? 'run' : allMask & (1 << i) ? 'had' : ''}"></i>`).join('');
      this.els.screen.innerHTML = `
        <div class="panel result fade-in">
          <div class="kicker">${dName} · ${t.t('levelN', { n: L.number })}</div>
          <h3 class="result-title">${t.t('levelDone')}</h3>
          <div class="big time">${t.time(st.time)}</div>
          ${newBest && prev.best > 0 ? `<div class="badge">${t.t('newBest')}</div>` : ''}
          <div class="stars">
            ${star(STAR_FINISH, t.t('starFinish'), 0)}
            ${star(STAR_BONUSES, t.t('starBonuses'), 1)}
            ${star(STAR_TIME, t.t('starTime', { t: t.time(L.par) }), 2)}
          </div>
          <div class="gems"><span>${t.t('bonuses')}</span>${gems}<b>${st.bonuses} / ${BONUSES_PER_LEVEL}</b></div>
          ${this.earnHtml(earned)}
          <div class="row">
            ${next ? `<button class="btn primary" data-action="next">${t.t('next')}</button>` : ''}
            <button class="btn ${next ? '' : 'primary'}" data-action="retry">${t.t('retry')}</button>
            <button class="btn ghost" data-action="levels">${t.t('levels')}</button>
          </div>
        </div>`;
      this.haptics.play('success');
    } else {
      const pct = Math.round(g.progress * 100);
      this.els.screen.innerHTML = `
        <div class="panel result fade-in">
          <div class="kicker">${dName} · ${t.t('levelN', { n: L.number })}</div>
          <h3 class="result-title">${st.cause === 'caught' ? t.t('caught') : t.t('fell')}</h3>
          <div class="big">${pct}<small>%</small></div>
          <div class="meter"><i style="width:${pct}%"></i></div>
          <div class="gems"><span>${t.t('bonuses')}</span><b>${st.bonuses} / ${BONUSES_PER_LEVEL}</b></div>
          ${this.earnHtml(earned)}
          <div class="row">
            <button class="btn primary" data-action="retry">${t.t('retry')}</button>
            <button class="btn ghost" data-action="levels">${t.t('levels')}</button>
          </div>
        </div>`;
    }
  }

  // ───────────────────────────── templates ─────────────────────────────

  private menuHtml(): string {
    const t = this.i18n;
    const sv = this.save;
    const desktop = !matchMedia('(pointer: coarse)').matches;
    const stars = LEVELS.reduce((n, l) => n + starCount(starsOf(l, sv.levels[l.id])), 0);
    return `
      <div class="menu">
        <div class="title">MOMENTUM</div>
        <div class="tagline">${t.t('tagline')}</div>
        <button class="btn primary" data-action="play">${t.t('play')}</button>
        <div class="row">
          <button class="btn" data-action="endless">${t.t('endless')}</button>
          <button class="btn" data-action="shop">${t.t('shop')}</button>
          <button class="btn" data-action="settings">${t.t('settings')}</button>
        </div>
      </div>
      <div class="menu-foot">
        <div class="meta">
          <div>${t.t('levels')}<b>★ ${stars} / ${LEVELS.length * 3}</b></div>
          <div>${t.t('best')}<b>${sv.bestDistance > 0 ? `${t.num(sv.bestDistance)} ${t.t('m')}` : '—'}</b></div>
          <div>${t.t('wallet')}<b><i class="dia"></i>${t.num(sv.shards)}</b></div>
        </div>
        <div class="keys">${desktop ? t.t('keys') : t.t('controls')}</div>
      </div>`;
  }

  private levelsHtml(): string {
    const t = this.i18n;
    const sv = this.save;
    const total = LEVELS.reduce((n, l) => n + starCount(starsOf(l, sv.levels[l.id])), 0);
    const tabs = DISTRICTS.map((d, i) => {
      const first = LEVELS[i * LEVELS_PER_DISTRICT];
      const open = isUnlocked(first, sv.levels);
      const got = LEVELS.slice(i * LEVELS_PER_DISTRICT, (i + 1) * LEVELS_PER_DISTRICT).reduce((n, l) => n + starCount(starsOf(l, sv.levels[l.id])), 0);
      return `<button class="tab ph${d.phase} ${i === this.levelTab ? 'on' : ''} ${open ? '' : 'locked'}" data-action="district" data-value="${i}">
        <b>${t.lang === 'ru' ? d.ru : d.en}</b><small>${open ? `★ ${got} / ${LEVELS_PER_DISTRICT * 3}` : t.t('locked')}</small>
      </button>`;
    }).join('');
    const d = this.levelTab;
    const cards = LEVELS.slice(d * LEVELS_PER_DISTRICT, (d + 1) * LEVELS_PER_DISTRICT)
      .map((l) => {
        const open = isUnlocked(l, sv.levels);
        const p = sv.levels[l.id];
        const st = starsOf(l, p);
        const stars = [STAR_FINISH, STAR_BONUSES, STAR_TIME].map((b) => `<i class="${st & b ? 'on' : ''}"></i>`).join('');
        const sub = !open ? '' : p && p.best > 0 ? t.time(p.best) : t.t('parTime', { t: t.time(l.par) });
        return `<button class="lvl ${open ? '' : 'locked'} ${st ? 'done' : ''}" data-action="level" data-value="${l.id}" ${open ? '' : 'disabled'}>
          <span class="num">${open ? l.number : ''}</span>
          <span class="mini-stars">${stars}</span>
          <small>${sub}</small>
        </button>`;
      })
      .join('');
    const first = LEVELS[d * LEVELS_PER_DISTRICT];
    const lockNote = isUnlocked(first, sv.levels)
      ? ''
      : `<div class="keys">${t.t('unlockDistrict', { d: t.lang === 'ru' ? DISTRICTS[d - 1].ru : DISTRICTS[d - 1].en })}</div>`;
    return `
      <div class="panel wide levels">
        <div class="panel-head"><h2>${t.t('levels')} <span class="total">★ ${t.t('starsTotal', { n: total, m: LEVELS.length * 3 })}</span></h2><button class="btn small" data-action="menu">${t.t('back')}</button></div>
        <div class="tabs">${tabs}</div>
        <div class="lvl-grid">${cards}</div>
        ${lockNote}
      </div>`;
  }

  private pauseHtml(): string {
    const t = this.i18n;
    return `
      <div class="panel center">
        <div class="kicker">${t.t('pause')}</div>
        <div class="big">${t.num(this.game.distance)}<small>${t.t('m')}</small></div>
        <div class="row">
          <button class="btn primary" data-action="resume">${t.t('resume')}</button>
          <button class="btn" data-action="restart">${t.t('restart')}</button>
          <button class="btn" data-action="settings">${t.t('settings')}</button>
          <button class="btn ghost" data-action="menu">${t.t('menu')}</button>
        </div>
      </div>`;
  }

  private settingsHtml(): string {
    const t = this.i18n;
    const s = this.save.settings;
    const seg = (key: string, opts: Array<[string, string]>, cur: string): string =>
      `<div class="seg">${opts.map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-action="set" data-value="${key}:${v}">${label}</button>`).join('')}</div>`;
    const onoff = (key: string, v: boolean): string => seg(key, [['1', t.t('on')], ['0', t.t('off')]], v ? '1' : '0');
    return `
      <div class="panel wide">
        <div class="panel-head"><h2>${t.t('settings')}</h2><button class="btn small" data-action="back">${t.t('back')}</button></div>
        <div class="settings-grid">
          <div class="setting"><span>${t.t('sound')}</span>${onoff('sound', s.sound)}</div>
          <div class="setting"><span>${t.t('music')}</span>${onoff('music', s.music)}</div>
          <div class="setting"><span>${t.t('haptics')}</span>${onoff('haptics', s.haptics)}</div>
          <div class="setting"><span>${t.t('reduceMotion')}</span>${onoff('motion', s.reduceMotion)}</div>
          <div class="setting"><span>${t.t('sensitivity')}</span>${seg('sens', [['low', t.t('sensLow')], ['normal', t.t('sensNormal')], ['high', t.t('sensHigh')]], s.sensitivity)}</div>
          <div class="setting"><span>${t.t('quality')}</span>${seg('quality', [['high', t.t('qualityHigh')], ['low', t.t('qualityLow')]], s.quality)}</div>
          <div class="setting"><span>${t.t('language')}</span>${seg('lang', [['auto', 'Auto'], ['ru', 'RU'], ['en', 'EN']], s.lang ?? 'auto')}</div>
          ${this.returnTo === 'menu' ? `<div class="setting"><span>${t.t('tutorial')}</span><div class="seg"><button data-action="replay">${t.t('replayTutorial')}</button></div></div>` : ''}
        </div>
      </div>`;
  }

  // ───────────────────────────── shop ─────────────────────────────

  private syncOwned(): void {
    this.game.ownedTricks = [...this.save.tricks];
  }

  private shopHtml(): string {
    const t = this.i18n;
    return `
      <div class="panel shop">
        <div class="panel-head">
          <h2>${t.t('shop')}</h2>
          <div class="bal" id="shop-bal"></div>
          <button class="btn small" data-action="back">${t.t('back')}</button>
        </div>
        <div class="shop-body">
          <div class="shop-left">
            <canvas id="preview"></canvas>
            <div class="detail" id="shop-detail"></div>
          </div>
          <div class="shop-right">
            <div class="shop-tabs" id="shop-tabs"></div>
            <div class="shop-grid" id="shop-grid"></div>
          </div>
        </div>
      </div>`;
  }

  private shopEntries(tab: ShopTab): ShopEntry[] {
    const t = this.i18n;
    switch (tab) {
      case 'tricks':
        return TRICKS.map((d) => ({
          key: d.id,
          item: { kind: 'trick', id: d.id },
          name: t.trick(d.id),
          sub: `${t.zone(d.zone)} · ${t.t(`tier${d.tier}` as 'tier1')}`,
          tier: d.tier,
        }));
      case 'outfits':
        return OUTFIT_SHOP.map((o) => {
          const L = OUTFITS[o.id];
          return {
            key: o.id,
            item: { kind: 'outfit', id: o.id },
            name: t.outfit(o.id),
            sub: o.product === 'supporter' ? t.t('inSupporter') : o.product ? t.t('iapOnly') : t.t('outfitNote'),
            swatch: `linear-gradient(135deg, ${css(L.top)} 0 45%, ${css(L.stripe ?? L.topTrim)} 45% 55%, ${css(L.pants)} 55%)`,
          };
        });
      case 'scarves':
        return SCARVES.map((sc, i) => ({
          key: String(i),
          item: { kind: 'scarf', index: i },
          name: t.lang === 'ru' ? sc.ru : sc.en,
          sub: t.t('scarfNote'),
          swatch: sc.color,
        }));
      case 'packs':
        return PRODUCTS.map((p) => {
          const [name, desc] = t.product(p.id);
          return { key: p.id, item: { kind: 'product', id: p.id }, name, sub: desc, featured: p.id === 'supporter' };
        });
    }
  }

  /** Short state shown on a card / the action button for an entry. */
  private entryState(e: ShopEntry): { tag: string; owned: boolean; worn: boolean } {
    const t = this.i18n;
    const sv = this.save;
    const it = e.item;
    const worn = (it.kind === 'outfit' && sv.outfit === it.id) || (it.kind === 'scarf' && sv.scarf === it.index);
    if (owns(sv, it)) return { tag: worn ? t.t('equipped') : it.kind === 'trick' ? t.t('inRotation') : t.t('owned'), owned: true, worn };
    if (it.kind === 'product') return { tag: this.store.price(it.id, t.lang), owned: false, worn: false };
    const price = shardPrice(it);
    if (price !== null) return { tag: `◆ ${t.num(price)}`, owned: false, worn: false };
    const prod = it.kind === 'outfit' ? OUTFIT_SHOP.find((o) => o.id === it.id)?.product : undefined;
    if (prod && prod !== 'supporter') return { tag: this.store.price(prod, t.lang), owned: false, worn: false };
    return { tag: t.product('supporter')[0], owned: false, worn: false };
  }

  private selectedEntry(): ShopEntry {
    const list = this.shopEntries(this.shopTab);
    return list.find((e) => e.key === this.shopSel[this.shopTab]) ?? list[0];
  }

  private updateShop(): void {
    if (this.screen !== 'shop') return;
    const t = this.i18n;
    const sv = this.save;
    const root = this.els.screen;
    const q = (id: string): HTMLElement => root.querySelector<HTMLElement>(`#${id}`)!;
    q('shop-bal').innerHTML = `<i class="dia"></i>${t.num(sv.shards)}`;
    const label: Record<ShopTab, 'tabTricks'> = { tricks: 'tabTricks', outfits: 'tabOutfits' as 'tabTricks', scarves: 'tabScarves' as 'tabTricks', packs: 'tabPacks' as 'tabTricks' };
    q('shop-tabs').innerHTML = SHOP_TABS.map(
      (tab) => `<button class="${tab === this.shopTab ? 'on' : ''}" data-action="shopTab" data-value="${tab}">${t.t(label[tab])}</button>`,
    ).join('');
    const sel = this.selectedEntry();
    this.shopSel[this.shopTab] = sel.key;
    const cards = this.shopEntries(this.shopTab)
      .map((e) => {
        const st = this.entryState(e);
        const tier = e.tier ? `<span class="tier t${e.tier}">${'◆'.repeat(e.tier)}</span>` : '';
        const sw = e.swatch ? `<span class="swatch" style="background:${e.swatch}"></span>` : '';
        return `<button class="item ${e.key === sel.key ? 'on' : ''} ${st.owned ? 'owned' : ''} ${st.worn ? 'worn' : ''} ${e.featured ? 'featured' : ''}" data-action="shopSel" data-value="${e.key}">
          ${sw}<span class="txt"><b>${e.name}</b>${this.shopTab === 'packs' ? '' : `<small>${this.shopTab === 'tricks' ? e.sub : ''}</small>`}</span>${tier}
          <span class="tag">${st.tag}</span>
        </button>`;
      })
      .join('');
    const foot =
      this.shopTab === 'packs'
        ? `<div class="shop-foot">${this.store.demo ? `<p class="note">${t.t('demoNote')}</p>` : ''}<button class="btn small ghost" data-action="restore">${t.t('restore')}</button></div>`
        : '';
    q('shop-grid').innerHTML = cards + foot;
    q('shop-detail').innerHTML = this.detailHtml(sel);
    // the showcase plays the selected trick, or runs in the selected look
    const it = sel.item;
    if (it.kind === 'trick') this.preview?.set({ kind: 'trick', id: it.id });
    else if (it.kind === 'product' && it.id === 'starter') this.preview?.set({ kind: 'trick', id: 'corkscrew' });
    else this.preview?.set({ kind: 'run' });
  }

  private detailHtml(e: ShopEntry): string {
    const t = this.i18n;
    const sv = this.save;
    const it = e.item;
    const st = this.entryState(e);
    let sub = e.sub;
    let note = '';
    if (it.kind === 'trick') {
      const d = TRICK_BY_ID[it.id];
      sub = t.t('trickInfo', { zone: t.zone(d.zone), tier: t.t(`tier${d.tier}` as 'tier1'), pts: d.points });
      note = t.t('trickNote');
    } else if (it.kind === 'product') {
      sub = '';
      note = e.sub;
    }
    let btn: string;
    if (st.owned) {
      const canWear = (it.kind === 'outfit' || it.kind === 'scarf') && !st.worn;
      btn = canWear
        ? `<button class="btn primary" data-action="shopAct">${t.t('equip')}</button>`
        : `<button class="btn primary done" disabled>${st.tag}</button>`;
    } else {
      const price = shardPrice(it);
      if (price !== null && sv.shards < price) btn = `<button class="btn primary" disabled>${t.t('notEnough', { n: t.num(price - sv.shards) })}</button>`;
      else btn = `<button class="btn primary" data-action="shopAct">${t.t('buy')} · ${st.tag}</button>`;
    }
    return `
      <div class="d-name">${e.name}${it.kind === 'product' && this.store.demo && !st.owned ? `<span class="demo">${t.t('demoBadge')}</span>` : ''}</div>
      ${sub ? `<div class="d-sub">${sub}</div>` : ''}
      ${note ? `<div class="d-note ${it.kind === 'product' ? 'keep' : ''}">${note}</div>` : ''}
      ${btn}`;
  }

  private shopAct(): void {
    const t = this.i18n;
    const sv = this.save;
    const e = this.selectedEntry();
    const it = e.item;
    if (it.kind === 'product') return void this.buyProduct(it.id);
    if (owns(sv, it)) {
      if (it.kind === 'outfit') sv.outfit = it.id;
      else if (it.kind === 'scarf') sv.scarf = it.index;
      else return;
      writeSave(sv);
      this.haptics.play('light');
      return this.updateShop();
    }
    if (shardPrice(it) === null) {
      // sold as a store product: the outfit's own, or inside the supporter pack
      const prod = it.kind === 'outfit' ? OUTFIT_SHOP.find((o) => o.id === it.id)?.product : undefined;
      if (prod === 'supporter') {
        this.shopTab = 'packs';
        this.shopSel.packs = 'supporter';
        return this.updateShop();
      }
      if (prod) void this.buyProduct(prod);
      return;
    }
    if (!buyWithShards(sv, it)) {
      this.haptics.play('error');
      return;
    }
    if (it.kind === 'outfit') sv.outfit = it.id;
    if (it.kind === 'scarf') sv.scarf = it.index;
    writeSave(sv);
    this.syncOwned();
    this.audio.event({ type: 'purchase' });
    this.haptics.play('success');
    this.showToast(t.t('purchased', { name: e.name }));
    this.updateShop();
  }

  private async buyProduct(id: ProductId): Promise<void> {
    const t = this.i18n;
    const sv = this.save;
    if (this.busy || owns(sv, { kind: 'product', id })) return;
    this.busy = true;
    const r = await this.store.purchase(id);
    this.busy = false;
    if (r !== 'ok') return;
    grantProduct(sv, id);
    const wear = PRODUCT_BY_ID[id].outfits?.[0];
    if (wear) sv.outfit = wear;
    writeSave(sv);
    this.syncOwned();
    this.audio.event({ type: 'purchase' });
    this.haptics.play('success');
    this.showToast(id === 'tip' || id === 'supporter' ? t.t('thanks') : t.t('purchased', { name: t.product(id)[0] }));
    this.updateShop();
  }

  private async restore(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const ids = await this.store.restore();
    this.busy = false;
    for (const id of ids) grantProduct(this.save, id, true);
    writeSave(this.save);
    this.syncOwned();
    this.showToast(this.i18n.t('restored'));
    this.updateShop();
  }

  private drawPreview(dt: number): void {
    const sv = this.save;
    const it = this.selectedEntry().item;
    let outfit: OutfitId = sv.outfit;
    let scarf = this.accent;
    if (it.kind === 'outfit') outfit = it.id;
    else if (it.kind === 'scarf') scarf = SCARVES[it.index].rgb;
    else if (it.kind === 'product') outfit = PRODUCT_BY_ID[it.id].outfits?.[0] ?? outfit;
    this.preview!.frame(dt, OUTFITS[outfit], scarf);
  }

  // ───────────────────────────── modal sheets (demo store / demo ad) ─────────────────────────────

  private openModal(html: string, onOpen?: (el: HTMLElement) => void): Promise<boolean> {
    this.modal?.(false);
    document.querySelector('.modal')?.remove();
    const el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = html;
    document.getElementById('app')!.appendChild(el);
    return new Promise((resolve) => {
      this.modal = resolve;
      onOpen?.(el);
    });
  }

  private confirmSheet(id: ProductId): Promise<boolean> {
    const t = this.i18n;
    const [name, desc] = t.product(id);
    return this.openModal(`
      <div class="sheet fade-in">
        <div class="kicker">${t.t('shop')} · <span class="demo">${t.t('demoBadge')}</span></div>
        <h3>${name}</h3>
        <p>${desc}</p>
        <div class="price">${this.store.price(id, t.lang)}</div>
        <p class="note">${t.t('demoNote')}</p>
        <div class="row">
          <button class="btn primary" data-action="modalYes">${t.t('confirm')}</button>
          <button class="btn ghost" data-action="modalNo">${t.t('cancel')}</button>
        </div>
      </div>`);
  }

  /** Stand-in for a rewarded video: a few seconds, then the reward (closing early gives none). */
  private demoAd(_placement: AdPlacement): Promise<boolean> {
    const t = this.i18n;
    const secs = 3;
    return this.openModal(
      `
      <div class="sheet ad fade-in">
        <div class="kicker">${t.t('adTitle')} · <span class="demo">${t.t('demoBadge')}</span></div>
        <div class="ad-screen"><span>${t.t('adDemo')}</span><i style="animation-duration:${secs}s"></i></div>
        <div class="row"><button class="btn small ghost" data-action="modalNo">${t.t('adClose')}</button></div>
      </div>`,
      () => {
        const mine = this.modal;
        setTimeout(() => {
          if (this.modal === mine) this.action('modalYes');
        }, secs * 1000);
      },
    );
  }
}

interface ShopEntry {
  key: string;
  item: ShopItem;
  name: string;
  sub: string;
  swatch?: string;
  tier?: number;
  featured?: boolean;
}
