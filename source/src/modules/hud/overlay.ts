import type { Gender } from '../characters/api.ts';
import { maySay } from '../audio/peaceful-audio/lines.ts';
import { aged } from './move-layout/bridge.ts';
import { now as live } from '../../core/keys/prompt.ts';
import { hintCaps } from './keys-text/caps.ts';
import { controlsStamp, told, toldNode } from './keys-text/words.ts';
import { shownHints, shownNotice, shownPrompts, shownWanted } from '../../core/peaceful-keys/hud.ts';
import { LabelFit } from './nprompt/fitlabel.ts';
import { payoutLabel } from './nmission/payout.ts';
import * as THREE from 'three/webgpu';
import { showTurns } from './nsave/turnbar.ts';
import { breathCue } from './bugwalk/breathcue.ts';
import type { Area, Place, XZ } from '../../core/data.ts';
import { SpatialHash, boundsOf, inPolygon, ringArea } from '../../core/geo.ts';
import type { DiscoveryInfo } from '../activities/api.ts';
import { ExitLesson } from './nhome/exitlesson.ts';
import type { App, Route } from './app.ts';
import { premises } from './nhome/premises.ts';
import { MAP } from './atlas.ts';
import { syncCompany } from './casey-objective/line.ts';
import { ChaseReadout, readout } from './chase.ts'; import { noticeShown, shownEffects, shownGoal, shownKeys, shownLevel } from './peaceful-hud/block.ts'; import { overlayServices } from './peaceful-hud/view.ts';
import { LEAVE, type Bill } from './nhome/billing.ts';
import { cap, capNamed, chip, device, h, icon, kbd, padCap, reachable, reachableName, say, set, show, text } from './dom.ts';
import { gist, topicStyle } from './flavor.ts';
import { Telling, tooBusy } from './nhome/telling.ts';
import { tellsOf, withExit } from './gameplay.ts';
import { readout as routeReadout } from './nhome/readout.ts';
import { gauge, rev } from './look/gauge.ts';
import { remarkShown } from './nhome/chatter.ts';
import { Minimap } from './minimap.ts';
import { heard, pinHeard } from './njack/heard.ts';
import { Aside } from './nhome/aside.ts';
import { keyHints, NoticeQueue, pickPrompts } from './notices.ts';
import { clamp, clock, dist, edgeDist, floorName, roomLabel, isMinorName, isXZ, money, plainName, shortAddress, speedIn, speedUnit, timer, validPoly } from './util.ts';

import { yieldToCards } from './nhome/oneresult.ts';

const WEATHER: Record<string, string> = { clear: 'sun', cloudy: 'cloud', overcast: 'cloud', rain: 'rain', storm: 'rain', fog: 'fog', snow: 'snow' };
const v3 = new THREE.Vector3();

let still = false;
const envelope = (age: number, life: number, inn = 0.2, out = 0.4) => (still ? 1 : clamp(Math.min(age / inn, (life - age) / out), 0, 1));
const painted = new WeakMap<HTMLElement, number[]>();
const memo = (e: HTMLElement) => { let m = painted.get(e); if (!m) painted.set(e, (m = [NaN, NaN, NaN])); return m; };
function opacity(e: HTMLElement, o: number) {
  const m = memo(e), v = Math.round(o * 100);
  if (m[0] !== v) { m[0] = v; e.style.opacity = String(v / 100); }
}
const flag = (e: HTMLElement, c: string, on: boolean) => { if (e.classList.contains(c) !== on) e.classList.toggle(c, on); };

export class Overlay {
  readonly el = h('div', 'gc-hud');
  readonly menuToasts = h('div', 'gc-toasts gc-menu-toasts');
  private toasts = h('div', 'gc-toasts gc-play-toasts');
  readonly map: Minimap;
  private app: App;
  private clock = text('div', 'gc-clock', '');
  private sky = h('span', 'gc-sky');
  private skyName = '';
  private money = text('div', 'gc-money', '');
  private paid = NaN;
  private minute = -1;
  private deltaAmt = h('b');
  private deltaWhy = h('span');
  private delta = h('div', 'gc-delta', this.deltaWhy, this.deltaAmt);
  private stars = h('div', 'gc-stars');
  private starEls: SVGElement[] = [];
  private status = h('div', 'gc-tr');
  private lvl = 0;
  private chaseText = text('span', '', '');
  private chaseFill = h('i');
  private chase = h('div', 'gc-chase', this.chaseText, h('div', 'gc-bar', this.chaseFill));
  private pursuit = new ChaseReadout(this.chase, this.stars);
  private place = text('div', 'gc-place', '');
  private street = text('div', 'gc-street', '');
  private where = h('div', 'gc-where', this.street, this.place);
  private labelFit = new LabelFit(this.where);
  private health = h('i');
  private hurt = h('b');
  private stamina = h('i');
  private bars = h('div', 'gc-bars', h('div', 'gc-bar gc-health', this.hurt, this.health), h('div', 'gc-bar gc-stamina', this.stamina));
  private vignette = h('div', 'gc-hurt');
  private routeDist = text('span', 'gc-nav-dist', '');
  private routeName = text('span', 'gc-nav-name', '');
  private navBar = h('div', 'gc-nav', icon('pin'), this.routeDist, this.routeName);
  private oTitle = text('div', 'gc-eyebrow', '');
  private oText = text('div', 'gc-obj-text', '');
  private oTime = text('span', 'gc-obj-time', '');
  private oProg = text('span', '', '');
  private oDist = text('span', 'gc-obj-dist', '');
  private obj = h('div', 'gc-obj', this.oTitle, this.oText, h('div', 'gc-obj-meta', this.oTime, this.oProg, this.oDist));
  private effects = h('div', 'gc-effects');
  private effectKey = '';
  private objColor = '';
  private speed = text('div', 'gc-speed', '0');
  private unit = text('div', 'gc-unit', 'mph');
  private gear = text('span', 'gc-gear', 'D');
  private limit = text('div', 'gc-limit', '');
  private rpm = h('i');
  private rpmBar = h('div', 'gc-bar gc-rpm', this.rpm);
  private carHealth = h('i');
  private carBar = h('div', 'gc-bar gc-carhealth', this.carHealth);
  private speedo = h('div', 'gc-speedo', gauge(), h('div', 'gc-speedo-row', this.limit, this.speed, h('div', 'gc-speedo-meta', this.gear, this.unit)), this.rpmBar, this.carBar);
  private prompts = h('div', 'gc-prompts');
  private promptKey = '';
  private fastCar = false;
  private exitLesson?: ExitLesson;
  private sub = h('div', 'gc-sub');
  private subRaw = '';
  private subText = document.createTextNode('');
  private subAge = 0;
  private subLife = 0;
  private bannerEl = h('div', 'gc-banner');
  private banners: Bill[] = [];
  private bannerAge = -1;
  private bannerLife = 3.6;
  private bannerKey: Bill = { title: '', sub: '', tone: '' };
  private notices = queue(this.toasts);
  private menuNotices = queue(this.menuToasts);
  private aside: Aside<HTMLElement>;
  private hints = h('div', 'gc-hints');
  private hintKeys: [string, string][] = [];
  private hintAge = 99;
  private hintLife = 0;
  private lessons = h('div', 'gc-lessons');
  private lessonKey = '';
  private radio = h('div', 'gc-radio');
  private radioTitle = text('div', 'gc-radio-sub', '');
  private radioOn = false;
  private radioGenre = '';
  private radioAge = 99;
  private card = h('div', 'gc-find');
  private cardAge = -1;
  private cardLife = 0;
  private finding?: DiscoveryInfo;
  private findQuiet = 0;
  private fresh?: { d: DiscoveryInfo; count: string; wait: number };
  private told = new Telling<DiscoveryInfo>(tellsOf);
  private pins = h('div', 'gc-pins');
  private navPin = this.pin(MAP.waypoint);
  private goalPin = this.pin(MAP.objective);

  private areas = new SpatialHash<Area>(128);
  private regions: Place[];
  private locate = 0;
  private placeHold = 0;
  private shownMoney = NaN;
  private deltaSum = 0;
  private deltaAge = 99;
  private trail = 100;
  private flash = 0;
  private limitMs = 0;

  constructor(app: App) {
    this.app = app;
    still = !!app.ctx.config.capture;
    this.map = new Minimap(app);
    yieldToCards(this);
    const named = (app.ctx.data.areas ?? []).filter((a) => a.name && validPoly(a) && a.kind !== 'construction' && !isMinorName(a.name));
    for (const { a } of named.map((a) => ({ a, size: Math.abs(ringArea(a.polygon[0])) })).sort((p, q) => p.size - q.size)) this.areas.insert(a, boundsOf(a.polygon[0]));
    this.regions = (app.ctx.data.places ?? []).filter((p) => p.name && /district|neighbo/i.test(p.kind ?? '') && !/way|relation/.test(p.id) && isXZ(p.at));
    for (let i = 0; i < 5; i++) { const s = icon('star', 'gc-star'); this.starEls.push(s); this.stars.append(s); }
    for (const e of [this.chase, this.stars, this.obj, this.speedo, this.sub, this.bannerEl, this.navBar, this.hints, this.lessons, this.radio, this.card, this.delta]) e.hidden = true;
    const right = this.status;
    right.append(h('div', 'gc-clockrow', this.sky, this.clock), this.money, this.stars, this.chase, this.delta, this.toasts);
    this.aside = new Aside(this.el, this.toasts, this.notices, this.menuNotices);
    this.radio.setAttribute('role', 'status');
    this.toasts.setAttribute('role', 'status'); this.menuToasts.setAttribute('role', 'status');
    this.el.append(
      this.vignette, this.pins,
      h('div', 'gc-tl', this.obj, this.effects, this.lessons), right,
      this.bannerEl, this.radio,
      h('div', 'gc-bl', this.navBar, h('div', 'gc-mapbox', this.map.el), this.bars, this.where),
      h('div', 'gc-br', this.card, this.hints, this.speedo),
      h('div', 'gc-bc', this.prompts, this.sub),
    );
    if (app.ctx.data.manifest.fixture) this.el.append(text('div', 'gc-fixture', 'Test fixture'));
  }

  private pin(c: string) {
    const d = h('span'), e = h('div', 'gc-wpin', h('i'), d);
    e.style.setProperty('--c', c);
    e.hidden = true;
    this.pins.append(e);
    return { e, d, at: null as XZ | null, y: 0 };
  }

  toast(t: string, sec = 3.5, overMenu = false) {
    const key = String(t ?? '').trim();
    if (!key) return;
    if (!keyHints(key) && !shownNotice(key)) return;
    const life = clamp(Number(sec) || 3.5, 0.8, 30);
    if (overMenu) return this.menuNotices.push(key, life);
    if (this.pursuit.absorb(key)) return;
    const keys = keyHints(key);
    if (keys) {
      const kept = shownHints(keys);
      if (!kept.length) return;
      this.hintKeys = kept;
      this.drawHints();
      this.hintAge = 0; this.hintLife = Math.max(life, 6);
      return;
    }
    this.notices.push(key, life);
    this.aside.note();
  }
  banner(title: string, sub = '', tone = '') {
    if (!title || !noticeShown(title, this.app.ctx.services.activities) || !noticeShown(sub, this.app.ctx.services.activities)) return;
    const b: Bill = { title: String(title), sub: String(sub ?? ''), tone };
    if (this.bannerAge >= 0 && !this.bannerKey.leaving && this.bannerKey.title === b.title && this.bannerKey.sub === b.sub) return this.bannerKey;
    if (this.bannerAge < 0 && !this.crossing) { this.showBanner(b); return b; }
    this.banners.push(b);
    if (this.banners.length > 3) this.banners.shift();
    return b;
  }
  private showBanner(b: Bill) {
    this.bannerKey = b;
    this.drawBanner();
    this.bannerEl.className = `gc-banner ${b.tone}${b.title.length > 24 ? ' long' : ''}`;
    this.bannerAge = 0;
    this.bannerLife = clamp(3 + b.sub.length * 0.03, 3.6, 5.5);
    opacity(this.bannerEl, envelope(0, this.bannerLife, 0.3, 0.6));
    show(this.bannerEl, true);
  }
  private drawBanner() {
    const b = this.bannerKey;
    this.bannerEl.replaceChildren(text('div', 'gc-banner-title', b.title), ...(b.sub ? [text('div', 'gc-banner-sub', say(b.sub))] : []));
  }
  private drawHints() { this.hintKeys = shownKeys(this.hintKeys);
    if (live.live) { this.hints.replaceChildren(...hintCaps(this.hintKeys).map(([c, l]) => h('div', 'gc-keyhint', c, l))); return; }
    this.hints.replaceChildren(...this.hintKeys.filter(([k]) => reachableName(k)).map(([k, l]) => h('div', 'gc-keyhint', capNamed(k), l)));
  }
  deviceChanged() {
    this.promptKey = '\0';
    this.subText.nodeValue = say(this.subRaw);
    if (this.bannerAge >= 0) this.drawBanner();
    if (this.hintLife > 0) this.drawHints();
    for (const q of [this.notices, this.menuNotices]) for (const n of q.shown) set(n.view!, say(n.key));
    this.card.querySelector('kbd')?.replaceWith(cap('phone'));
  }

  tuned(name: string | null, genre = '') {
    this.radioOn = !!name; this.radioGenre = genre; this.radioAge = 0;
    set(this.radioTitle, name ? this.app.ctx.services.audio?.nowPlaying || genre : '');
    show(this.radioTitle, !!this.radioTitle.textContent);
    this.radio.replaceChildren(h('div', 'gc-radio-top', icon('music'), 'Radio'), text('div', 'gc-radio-name', name || 'Radio off'), this.radioTitle);
    this.radio.classList.toggle('off', !name);
  }
  get noticeSpot() { return this.toasts; }
  teach(look: boolean, map: boolean, more?: [string, string]) {
    const key = `${+look}${+map}${+device.pad}${controlsStamp()}${more?.[0] ?? ''}`;
    if (key === this.lessonKey) return;
    this.lessonKey = key;
    const line = (c: HTMLElement, t: string) => h('div', 'gc-keyhint', c, t);
    this.lessons.replaceChildren(...[
      ...(look ? [device.pad ? line(padCap('RS'), 'Look around') : line(kbd('Click'), 'Use mouse to look around')] : []),
      ...(map ? [line(cap('map'), 'Open the map')] : []),
      ...(more ? [line(more[0] === 'walk' ? capNamed('WASD') : cap(more[0] as 'sprint' | 'phone'), more[1])] : []),
    ]);
    show(this.lessons, look || map || !!more);
  }

  tint(b: Bill, tone: string) {
    b.tone = tone;
    if (b === this.bannerKey && this.bannerAge >= 0 && tone) this.bannerEl.classList.add(tone);
  }
  withdraw(stale: (b: Bill) => boolean) {
    const life = this.banners.length ? 2.2 : this.bannerLife;
    for (let i = this.banners.length - 1; i >= 0; i--) if (stale(this.banners[i])) this.banners.splice(i, 1);
    const b = this.bannerKey;
    if (this.bannerAge < 0 || b.leaving || !stale(b)) return;
    const seen = envelope(this.bannerAge, life, 0.3, 0.6);
    b.leaving = true;
    if (still || seen <= 0) { this.bannerAge = -1; show(this.bannerEl, false); return; }
    this.bannerAge = Math.max(this.bannerAge, 0.3);
    this.bannerLife = this.bannerAge + seen * 0.6;
  }

  subtitle(speaker: string, t: string, sec?: number) {
    if (!t) { this.subLife = 0; show(this.sub, false); return; }
    if (!maySay(t, undefined, speaker)) return;
    const s = String(t);
    if (speaker && this.tell(speaker, s)) return;
    this.sub.replaceChildren();
    if (this.speakerGender) this.sub.setAttribute('data-gender', this.speakerGender); else this.sub.removeAttribute('data-gender');
    if (speaker) this.sub.append(text('b', '', speaker));
    this.subRaw = s;
    this.subText.nodeValue = say(s);
    this.sub.append(this.subText);
    this.subAge = 0;
    this.subLife = clamp(Number(sec) || 1.5 + s.length * 0.06, 0.8, 30);
    show(this.sub, true);
    opacity(this.sub, envelope(0, this.subLife, 0.12, 0.25));
  }

  moneyChanged(d: number, reason?: string) {
    if (!d) return;
    const joined = this.deltaAge < 2.5 && Math.sign(d) === Math.sign(this.deltaSum);
    this.deltaSum = joined ? this.deltaSum + d : d;
    this.deltaAge = 0;
    set(this.deltaAmt, `${this.deltaSum > 0 ? '+' : '−'}${money(Math.abs(this.deltaSum))}`);
    set(this.deltaWhy, payoutLabel(this, d, reason, joined));
    this.delta.classList.toggle('gain', this.deltaSum > 0);
  }
  hurtFlash(a: number) { this.flash = clamp(this.flash + 0.35 + a / 40, 0, 1); }
  relocated() { this.locate = 0; }
  private get crossing() { return !!this.app.ctx.services.portals?.active; }

  say(t: string, x: number, y: number, z: number, name?: string, follow?: { x: number; y: number; z: number }) {
    if (!maySay(t, undefined, name)) return;
    if (follow) for (const b of this.barks.filter((q) => q.follow === follow)) this.dropBark(b);
    if (!name && !heard(follow) && (this.subLife > 0 || this.barks.length)) return;
    if (this.barks.length >= 2) this.dropBark(this.barks[0]);
    const el = h('div', 'gc-bark', name ? text('b', '', name) : null, toldNode(String(t)));
    if (this.speakerGender) el.setAttribute('data-gender', this.speakerGender);
    el.hidden = true;
    this.pins.append(el);
    this.barks.push({ el, x, y, z, follow, lift: follow ? y - follow.y : 0, age: 0, named: !!name });
  }
  speakerGender: Gender | null = null;
  private barks: { el: HTMLElement; x: number; y: number; z: number; lift: number; age: number; named?: boolean; follow?: { x: number; y: number; z: number } }[] = [];
  private dropBark(b: { el: HTMLElement }) { b.el.remove(); this.barks = this.barks.filter((q) => q !== b); }

  tickToasts(dt: number) {
    this.paint(this.menuNotices, still && this.app.ctx.state.paused ? 1 / 30 : dt);
  }
  closeMenus() { this.menuNotices.clear(); }

  private paint(q: NoticeQueue<HTMLElement>, dt: number) {
    q.tick(dt);
    for (const n of q.shown) {
      opacity(n.view!, envelope(n.age, n.life, 0.18, 0.35));
      const m = memo(n.view!), x = still ? 0 : Math.round((1 - clamp(n.age / 0.22, 0, 1)) ** 2 * 16);
      if (m[1] !== x) { m[1] = x; n.view!.style.transform = `translateX(${x}px)`; }
    }
  }

  update(dt: number, draw: boolean) {
    const { app } = this, { ctx, settings } = app, S = overlayServices(ctx.services), st = ctx.state, pl = S.player;
    this.paint(this.notices, dt);
    this.aside.tick(dt);
    this.tickTimers(dt);
    if (!draw || !pl) return;

    if (S.env) {
      const m = Math.floor((S.env.time || 0) * 60 + 1e-6);
      if (m !== this.minute) { this.minute = m; set(this.clock, clock(S.env.time)); }
      const w = S.env.weather === 'clear' || !WEATHER[S.env.weather] ? (S.env.night > 0.5 ? 'moon' : 'sun') : WEATHER[S.env.weather];
      if (w !== this.skyName) { this.skyName = w; this.sky.replaceChildren(icon(w)); }
    }
    if (Number.isNaN(this.shownMoney)) this.shownMoney = st.money;
    const gap = st.money - this.shownMoney;
    this.shownMoney = Math.abs(gap) < 1 ? st.money : this.shownMoney + gap * Math.min(1, dt * 8 + 0.02);
    if (still) this.shownMoney = st.money;
    const paid = Math.round(this.shownMoney);
    if (paid !== this.paid) { this.paid = paid; set(this.money, money(paid)); }
    show(this.delta, this.deltaAge < 3);
    if (this.deltaAge < 3) opacity(this.delta, envelope(this.deltaAge, 3, 0.05, 0.6));
    const lvl = shownWanted(clamp(Math.round(S.police?.level || 0), 0, 5));
    if (lvl !== this.lvl) {
      this.lvl = lvl;
      show(this.stars, lvl > 0);
      this.starEls.forEach((s, i) => s.classList.toggle('on', i >= 5 - lvl));
    }
    if (lvl) {
      opacity(this.stars, S.police.searching && !still ? 0.65 + 0.35 * Math.sin(ctx.time * 4) : 1);
    }
    const arrest = lvl ? S.police.arrest ?? 0 : 0, escaping = lvl > 0 && !!S.police.searching;
    const state = lvl ? readout(S.police, ctx.time) : null;
    this.pursuit.paint(state?.mode ?? '', state?.note, escaping && !!state);
    this.pursuit.track(ctx, this.el);
    show(this.chase, !!state || arrest > 0.01 || escaping);
    if (state) {
      set(this.chaseText, told(state.text));
      show(this.chaseFill.parentElement!, state.fill !== null);
      bar(this.chaseFill, clamp((state.fill ?? 0) * 100, 0, 100));
      flag(this.chase, 'arrest', state.mode === 'arrest');
    } else if (arrest > 0.01 || escaping) {
      set(this.chaseText, arrest > 0.01 ? 'Being arrested' : 'Escaping');
      show(this.chaseFill.parentElement!, arrest > 0.01 || S.police.escape !== undefined);
      bar(this.chaseFill, clamp((arrest > 0.01 ? arrest : S.police.escape ?? 0) * 100, 0, 100));
      flag(this.chase, 'arrest', arrest > 0.01);
    }

    const hp = clamp(st.health ?? 100, 0, 100), sp = clamp(st.stamina ?? 100, 0, 100);
    this.trail = hp > this.trail ? hp : Math.max(hp, this.trail - dt * 25);
    bar(this.health, hp); bar(this.hurt, this.trail); bar(this.stamina, sp); breathCue(this.stamina, S.player);
    flag(this.bars, 'low', hp < 30);
    opacity(this.vignette, Math.max(this.flash * 0.8, hp < 30 ? (0.3 - hp / 100) * 1.6 * (0.8 + 0.2 * Math.sin(ctx.time * 4)) : 0));

    const me = app.me();
    const crossing = this.crossing;
    if (crossing) this.locate = 0;
    else if ((this.locate -= dt) <= 0) { this.whereabouts(me, 0.25); this.locate = 0.25; }
    showTurns(app, this.el, dt);

    const o = S.activities?.objective;
    show(this.obj, !!o);
    if (o) {
      const c = app.goal.color || MAP.objective;
      if (this.objColor !== c) { this.objColor = c; this.obj.style.setProperty('--c', c); this.goalPin.e.style.setProperty('--c', c); }
      set(this.oTitle, o.title ?? ''); set(this.oText, say(o.text ?? '')); set(this.oProg, device.pad ? o.progress ?? '' : say(o.progress ?? '')); syncCompany(this.oText, o, S.activities?.active);
      set(this.oDist, app.goal.target ? app.goal.shown(app.settings.metric) : '');
      const timed = typeof o.timeLeft === 'number' && Number.isFinite(o.timeLeft);
      set(this.oTime, timed ? timer(o.timeLeft!) : '');
      flag(this.oTime, 'urgent', timed && o.timeLeft! <= 10);
    }
    const eff = shownEffects(S.activities?.effects ?? []);
    if (eff?.length || this.effectKey) this.showEffects(eff ?? []);
    show(this.navBar, !!app.nav.target);
    if (app.nav.target) { set(this.routeDist, routeReadout(app.nav, settings.metric)); set(this.routeName, app.nav.name); }

    if (this.barks.length || app.goal.target || app.nav.target) ctx.camera.updateMatrixWorld();
    for (const b of this.barks) {
      if (b.follow) v3.set(b.follow.x, b.follow.y + b.lift + 0.15, b.follow.z); else v3.set(b.x, b.y + 0.15, b.z);
      v3.applyMatrix4(ctx.camera.matrixWorldInverse);
      const shown = remarkShown(settings.subtitles, !!b.named) && !crossing;
      let on = shown && v3.z < -0.5;
      if (shown && heard(b.follow)) on = pinHeard(b, v3, (q) => q.applyMatrix4(ctx.camera.projectionMatrix));
      else if (on) { v3.applyMatrix4(ctx.camera.projectionMatrix); on = Math.abs(v3.x) < 0.9 && Math.abs(v3.y) < 0.9; }
      show(b.el, on);
      if (!on) continue;
      place(b.el, Math.round((v3.x * 0.5 + 0.5) * innerWidth), Math.round((0.5 - v3.y * 0.5) * innerHeight), ' translate(-50%, -100%)');
      opacity(b.el, envelope(b.age, 3, 0.12, 0.4));
    }
    this.vehicle();
    this.prompt(dt);
    this.worldPin(this.goalPin, app.goal, me);
    this.worldPin(this.navPin, app.nav, me);
    if (!crossing) this.map.draw(dt);
  }

  private showEffects(list: readonly { name: string; timeLeft: number }[]) {
    let key = '';
    for (const e of list) key += `${e.name}${Math.ceil(e.timeLeft)}|`;
    if (key === this.effectKey) return;
    this.effectKey = key;
    while (this.effects.children.length > list.length) this.effects.lastChild!.remove();
    while (this.effects.children.length < list.length) this.effects.append(h('span'));
    list.forEach((e, i) => set(this.effects.children[i] as HTMLElement, `${e.name} ${timer(e.timeLeft)}`));
  }

  get location() { return [this.street.textContent, this.place.textContent].filter(Boolean).join(' · '); }

  discovered(d: DiscoveryInfo, found: number, total: number) {
    this.fresh = { d, count: total > 0 ? `${found} / ${total}` : '', wait: 20 };
  }

  private tell(who: string, s: string) {
    const f = this.fresh;
    if (f && tooBusy(this.app.ctx.services)) this.fresh = undefined;
    else if (f && tellsOf(f.d, who, s)) {
      const { d, count } = f, [ic, c] = topicStyle(d.group), body = gist(told(d.description));
      this.fresh = undefined; this.told.begin(d); this.finding = d; this.findQuiet = 0;
      this.notices.remove((k) => k === `Discovered: ${d.name} (${count.replace(' / ', '/')})` || /^Read it again in the campus journal/.test(k));
      this.cardAge = 0; this.cardLife = clamp(4 + body.length * 0.045, 8, 14);
      this.card.style.setProperty('--c', c);
      this.card.replaceChildren(h('div', 'gc-find-top', chip(ic, c), h('div', 'gc-find-head', text('div', 'gc-eyebrow', 'Discovered'), text('div', 'gc-find-title', d.name)), text('span', 'gc-find-count', count)),
        text('p', '', body), h('div', 'gc-find-more', cap('phone'), 'Read in journal'));
      opacity(this.card, envelope(0, this.cardLife, 0.4, 0.6));
      if (tellsOf(d, this.sub.querySelector('b')?.textContent ?? '', this.subRaw)) { show(this.sub, false); this.subLife = 0; }
      show(this.card, !this.crossing);
      return true;
    }
    return this.told.covers(who, s);
  }

  dismissFind() {
    const e = this.finding;
    this.finding = undefined; this.cardAge = -1; show(this.card, false);
    return e;
  }

  private tickTimers(dt: number) {
    for (let i = this.barks.length - 1; i >= 0; i--) if ((this.barks[i].age += dt) > 3) this.dropBark(this.barks[i]);
    this.deltaAge += dt; this.told.tick(dt);
    this.flash = Math.max(0, this.flash - dt * 1.8);
    if (this.hintLife > 0) {
      this.hintAge += dt;
      opacity(this.hints, envelope(this.hintAge, this.hintLife, 0.3, 0.6));
      show(this.hints, this.hintAge < this.hintLife);
      if (this.hintAge >= this.hintLife) this.hintLife = 0;
    }
    if (this.radioAge < 3.2) {
      this.radioAge += dt;
      const S = this.app.ctx.services;
      if (S.player?.mode !== 'drive') this.radioAge = 99;
      else if (this.radioOn) { const t = S.audio?.nowPlaying || this.radioGenre; set(this.radioTitle, t); show(this.radioTitle, !!t); }
    }
    show(this.radio, this.radioAge < 3.2);
    if (this.radioAge < 3.2) opacity(this.radio, envelope(this.radioAge, 3.2, 0.12, 0.5));
    if (this.fresh && (this.fresh.wait -= dt) <= 0) this.fresh = undefined;
    if (this.cardAge === 0 && this.crossing) show(this.card, false);
    else if (this.cardAge >= 0) {
      if (this.cardAge === 0) show(this.card, true);
      this.cardAge += aged(this.card, dt);
      const S = this.app.ctx.services;
      if (this.cardAge < this.cardLife - 0.4 && (shownLevel(S.police) > 0 || shownGoal(S.activities))) this.cardLife = this.cardAge + 0.4;
      opacity(this.card, envelope(this.cardAge, this.cardLife, 0.5, 0.6));
      if (this.cardAge >= this.cardLife) { this.cardAge = -1; show(this.card, false); }
    } else if (this.finding && (this.findQuiet += dt) > 8) this.finding = undefined;
    if (this.subLife > 0) {
      this.subAge += dt;
      opacity(this.sub, envelope(this.subAge, this.subLife, 0.12, 0.25));
      if (this.subAge >= this.subLife) { this.subLife = 0; show(this.sub, false); }
    }
    if (this.bannerAge < 0) {
      if (this.banners.length && this.crossing) return;
      const b = this.banners.shift();
      if (!b) return;
      this.showBanner(b);
    }
    const leaving = this.bannerKey.leaving;
    this.bannerAge += leaving ? (dt * 0.6) / LEAVE : dt;
    const life = this.banners.length && !leaving ? 2.2 : this.bannerLife;
    opacity(this.bannerEl, envelope(this.bannerAge, life, 0.3, 0.6));
    const m = memo(this.bannerEl), k = still ? 1 : Math.round((1 + 0.06 * (1 - clamp(this.bannerAge / 0.45, 0, 1)) ** 3) * 1000) / 1000;
    if (m[1] !== k) { m[1] = k; this.bannerEl.style.scale = String(k); }
    if (this.bannerAge >= life) { this.bannerAge = -1; show(this.bannerEl, false); }
  }

  private whereabouts(at: XZ, dt: number) { this.locateAt(at, dt); this.labelFit.update(); }
  private locateAt([x, z]: XZ, dt: number) {
    const { ctx } = this.app, S = ctx.services, inside = S.interiors?.inside;
    this.el.classList.toggle('indoors', !!inside || !!S.homes?.current);
    if (inside) {
      const f = inside.interior?.floors?.find((q) => q.level === inside.level);
      const at = S.homes?.current?.name || premises(inside, ctx.data);
      const room = roomLabel(inside.room);
      const fl = floorName(f?.name, inside.level, (inside.interior?.floors?.length ?? 0) > 1);
      set(this.street, at);
      set(this.place, [room, fl].filter((s, i, a) => s && s !== at && a.indexOf(s) === i).join(' · '));
      this.placeHold = 0;
      return;
    }
    if (S.homes?.current) { set(this.street, S.homes.current.name); set(this.place, shortAddress(S.homes.current.address)); return; }
    const street = S.world?.streetName(x, z) ?? '';
    const lim = ctx.geo.nearestRoad(x, z, 14);
    this.limitMs = lim && lim.road.kind !== 'service' ? lim.road.speedLimit || 0 : 0;
    let near = '', best = 28;
    const driving = S.player.mode !== 'foot';
    for (const b of ctx.geo.buildingsNear(x, z, best)) {
      if (!b.name || !b.polygon?.[0] || isMinorName(b.name)) continue;
      const n = plainName(b.name), d = inPolygon(b.polygon, x, z) ? 0 : edgeDist(b.polygon[0], x, z) - (n === this.place.textContent ? 6 : 0);
      if (d < best) { best = d; near = n; }
    }
    if (!driving) near = this.app.places.here([x, z], this.place.textContent || this.street.textContent || '') || near;
    if (!near || driving) {
      const a = this.areas.query(x, z).find((q) => inPolygon(q.polygon, x, z) && !(driving && q.kind === 'parking'));
      if (a && (!near || a.kind !== 'parking')) near = a.name!;
      else if (driving && best > 18) near = '';
    }
    if (!near) {
      let r = 350;
      for (const p of this.regions) { const d = dist(p.at, [x, z]); if (d < r) { r = d; near = p.name; } }
    }
    this.placeHold -= dt;
    if (street || near || this.placeHold <= 0) {
      if (street || near) this.placeHold = 1;
      set(this.street, street || near);
      set(this.place, street ? near : '');
    }
  }

  private vehicle() {
    const { ctx, settings } = this.app, pl = ctx.services.player, v = pl.vehicle;
    const drive = pl.mode === 'drive' && !!v;
    show(this.speedo, drive);
    if (!drive || !v) return;
    const sp = v.speed || 0, n = Math.round(speedIn(sp, settings.metric));
    set(this.speed, String(n)); set(this.unit, speedUnit(settings.metric));
    const light = v.kind === 'bike' || v.kind === 'scooter';
    show(this.gear, !light);
    const g = v.gear ?? (sp < -0.5 ? -1 : Math.abs(sp) < 0.3 ? 0 : NaN);
    set(this.gear, g < 0 ? 'R' : g === 0 ? 'N' : g > 0 && !v.object?.userData?.electric ? String(g) : 'D');
    show(this.rpmBar, !light && v.rpm !== undefined);
    rev(this.speedo, light ? undefined : v.rpm);
    if (v.rpm !== undefined) { bar(this.rpm, clamp(v.rpm * 100, 0, 100)); flag(this.rpmBar, 'red', v.rpm > 0.88); }
    const lim = this.limitMs && !light ? Math.max(5, Math.round(speedIn(this.limitMs, settings.metric) / 5) * 5) : 0;
    show(this.limit, lim > 0);
    set(this.limit, String(lim));
    flag(this.limit, 'over', n > lim + 10);
    const hp = v.health ?? 100;
    show(this.carBar, !light && hp < 99.5);
    bar(this.carHealth, clamp(hp, 0, 100));
    flag(this.carBar, 'low', hp < 35);
  }

  private prompt(dt: number) {
    const { interactions, services } = this.app.ctx, list = interactions.withheld ? [] : shownPrompts(interactions.active), pl = services.player;
    this.fastCar = pl.mode === 'drive' && Math.abs(pl.vehicle?.speed ?? 0) > (this.fastCar ? 2.5 : 4);
    const teach = (this.exitLesson ??= new ExitLesson(this.app.ctx.state.flags)).due(pl.mode === 'drive' ? pl.vehicle : null, this.fastCar, dt);
    let key = teach ? '>' : this.fastCar ? '>>' : '';
    if (list) for (const p of list) key += `${p.action}:${p.label}\n`;
    if (key === this.promptKey) return;
    this.promptKey = key;
    const can = (list ?? []).filter((p) => reachable(p.action)), some = pickPrompts(can, this.fastCar), shown = teach ? withExit(some, can, services.vehicles) : some;
    this.prompts.replaceChildren(...shown.map((p, i) => h('div', shown !== some && i === shown.length - 1 ? 'gc-prompt gc-second gc-exit' : i ? 'gc-prompt gc-second' : 'gc-prompt', cap(p.action), text('span', '', say(p.label)))));
  }

  private worldPin(p: { e: HTMLElement; d: HTMLElement; at: XZ | null; y: number }, r: Route, me: XZ) {
    const { ctx, settings } = this.app, t = r.target;
    if (!t || !settings.marker || ctx.services.interiors?.inside || this.crossing) return show(p.e, false);
    const d = dist(t, me);
    if (d < (r === this.app.goal ? 40 : 12)) return show(p.e, false);
    if (p.at !== t) { p.at = t; p.y = ctx.services.world?.groundY(t[0], t[1]) ?? 0; }
    const y = p.y + 3 + Math.min(d, 800) * 0.02;
    v3.set(t[0], y, t[1]).applyMatrix4(ctx.camera.matrixWorldInverse);
    if (v3.z > -0.5) return show(p.e, false);
    v3.applyMatrix4(ctx.camera.projectionMatrix);
    if (Math.abs(v3.x) > 0.92 || v3.y > 0.6 || v3.y < -0.45) return show(p.e, false);
    show(p.e, true);
    place(p.e, Math.round((v3.x * 0.5 + 0.5) * innerWidth * 2) / 2, Math.round((0.5 - v3.y * 0.5) * innerHeight * 2) / 2, '');
    set(p.d, routeReadout(r, settings.metric));
  }
}

function place(e: HTMLElement, x: number, y: number, tail: string) {
  const m = memo(e);
  if (m[1] === x && m[2] === y) return;
  m[1] = x; m[2] = y;
  e.style.transform = `translate(${x}px, ${y}px)${tail}`;
}

function bar(e: HTMLElement, pct: number) {
  const m = memo(e), v = Math.round(pct * 5);
  if (m[0] !== v) { m[0] = v; e.style.transform = `scaleX(${v / 500})`; }
}

function queue(box: HTMLElement) {
  return new NoticeQueue<HTMLElement>((n) => {
    const el = text('div', 'gc-toast', say(n.key));
    opacity(el, envelope(0, n.life, 0.18, 0.35));
    box.append(el);
    return el;
  }, (n) => n.view!.remove(), (n) => set(n.view!, say(n.key)));
}
