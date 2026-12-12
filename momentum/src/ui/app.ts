import { Audio } from '../audio/audio';
import { css, type RGB } from '../core/math';
import { loadSave, writeSave, type SaveData } from '../core/storage';
import { Game, type FxEvent } from '../game/game';
import { HapticsOut, exitApp, initNative, type HapticKind } from '../platform/native';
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

type Screen = 'menu' | 'play' | 'pause' | 'over' | 'settings' | 'style' | 'levels';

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
  private shardsBefore = 0;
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
      startPhase: this.startPhase,
      high: this.save.settings.quality === 'high',
      reduceMotion: this.save.settings.reduceMotion,
    });
    this.syncColors(accent);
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
      if (this.screen === 'menu') this.action('play');
      else if (this.screen === 'over') this.action(this.game.stats.cause === 'finish' && this.currentLevel && nextLevel(this.currentLevel) ? 'next' : 'retry');
      else if (this.screen === 'pause') this.resume();
    }
  }

  private back(): void {
    switch (this.screen) {
      case 'play':
        this.pause();
        break;
      case 'pause':
        this.resume();
        break;
      case 'settings':
      case 'style':
        this.go(this.returnTo);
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
      case 'style':
        this.returnTo = 'menu';
        return this.go('style');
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
      case 'scarf': {
        const i = Number(value);
        const sc = SCARVES[i];
        if (sc && this.save.totalShards >= sc.unlock) {
          this.save.scarf = i;
          writeSave(this.save);
          this.haptics.play('light');
        }
        return this.go('style');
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
      case 'style':
        ui.innerHTML = this.styleHtml();
        break;
      case 'levels':
        ui.innerHTML = this.levelsHtml();
        break;
    }
    const first = ui.firstElementChild as HTMLElement | null;
    if (first && screen !== 'settings' && screen !== 'style' && screen !== 'levels') {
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
    this.shardsBefore = this.save.totalShards;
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
    if (this.currentLevel) return this.showLevelResult(this.currentLevel);
    this.overShown = true;
    const g = this.game;
    const st = g.stats;
    const sv = this.save;
    const record = st.distance > sv.bestDistance;
    sv.runs++;
    sv.bestDistance = Math.max(sv.bestDistance, st.distance);
    sv.bestScore = Math.max(sv.bestScore, st.score);
    sv.totalShards += st.shards;
    writeSave(sv);
    const unlocked = SCARVES.filter((s) => s.unlock > this.shardsBefore && s.unlock <= sv.totalShards);
    const t = this.i18n;
    const unlockHtml = unlocked
      .map((s) => `<div class="unlock"><span class="swatch" style="background:${s.color}"></span>${t.lang === 'ru' ? 'Новый шарф' : 'New scarf'}: <b>${t.lang === 'ru' ? s.ru : s.en}</b></div>`)
      .join('');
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
          <div>${t.t('shards')}<b>+${st.shards}</b></div>
        </div>
        ${unlockHtml}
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
    sv.totalShards += st.shards;
    writeSave(sv);
    const after = starsOf(L, sv.levels[L.id]);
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
          <button class="btn" data-action="style">${t.t('style')}</button>
          <button class="btn" data-action="settings">${t.t('settings')}</button>
        </div>
      </div>
      <div class="menu-foot">
        <div class="meta">
          <div>${t.t('levels')}<b>★ ${stars} / ${LEVELS.length * 3}</b></div>
          <div>${t.t('best')}<b>${sv.bestDistance > 0 ? `${t.num(sv.bestDistance)} ${t.t('m')}` : '—'}</b></div>
          <div>${t.t('shards')}<b>${t.num(sv.totalShards)}</b></div>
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

  private styleHtml(): string {
    const t = this.i18n;
    const total = this.save.totalShards;
    const items = SCARVES.map((s, i) => {
      const locked = total < s.unlock;
      const on = i === this.save.scarf;
      const sub = locked ? t.t('unlockAt', { n: s.unlock }) : on ? t.t('selected') : '';
      return `<button class="scarf ${on ? 'on' : ''} ${locked ? 'locked' : ''}" data-action="scarf" data-value="${i}">
        <span class="swatch" style="background:${s.color}"></span>
        <span>${t.lang === 'ru' ? s.ru : s.en}<small>${sub}</small></span>
      </button>`;
    }).join('');
    return `
      <div class="panel wide">
        <div class="panel-head"><h2>${t.t('style')}</h2><button class="btn small" data-action="back">${t.t('back')}</button></div>
        <div class="scarves">${items}</div>
        <div class="keys">${t.t('collected', { n: t.num(total) })}</div>
      </div>`;
  }
}
