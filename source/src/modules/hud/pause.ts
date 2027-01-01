import { controlsPage, holdSky, type ControlsPage } from './keys-screen/index.ts';
import { setSuggestions, suggestionsOn } from './nmission/suggest.ts';
import { heldControls } from './move-popin/hold.ts';
import type { Provenance } from '../../core/data.ts';
import { keepPrefs, prefs } from './nsave/prefs.ts';
import { BINDINGS, type Action, type PadLayout } from '../../core/input.ts';
import { back } from '../../core/hillclimb/gpuloss/glrecover-fallback.ts';
import { update } from '../../core/release.ts';
import { retitle, TITLE } from '../../core/title.ts';
import type { Weather } from '../render/api.ts';
import { saveSettings, SENSITIVITY, type App, type Screen } from './app.ts';
import { diagnosticsEntry, diagnosticsPage } from './diagnostics.ts';
import { button, h, hint, icon, kbd, Nav, padCap, row, text } from './dom.ts';
import { titleTips, type Tip } from './flavor.ts';
import { CHATTER_LABEL } from './nhome/chatter.ts';
import { boundAs, padButton, volumeControls, withControls, withPadControls } from './gameplay.ts';
import { graphicsPicker } from './graphics.ts';
import { confirmRun, offerRun } from './ngarage/pauserun.ts';
import { logo as titleLogo } from './logo.ts';
import { padFor } from './pad.ts';
import { KeyEditor } from './ninput/rebind.ts';
import { classicAllowed } from './peaceful-screen/classic.ts';
import { partStick, tuningRows } from './ninput/tuning.ts';
import { MTD_CREDIT, stat } from './phone.ts';
import { offerUpdate } from './update.ts';
import { clamp, clock, duration, grouped, keyName, money, pretty, safeUrl } from './util.ts';

const LICENCE_NAMES: Record<string, string> = { 'LicenseRef-CMU-Mocap': 'CMU mocap terms', 'LicenseRef-Generated': 'Generated content', 'LicenseRef-Commercial-Pack': 'Licensed pack' };
const licenceName = (id: string) => (Object.hasOwn(LICENCE_NAMES, id) ? LICENCE_NAMES[id] : id);

const CONTROLS: [string, [Action | string, string][]][] = [
  ['On foot', [['move', 'Move (or arrow keys)'], ['look', 'Look (click the view first)'], ['sprint', 'Sprint'], ['slide', 'Slide (while sprinting)'], ['walk', 'Walk'], ['jump', 'Jump'], ['interact', 'Interact'], ['skateboard', 'Skateboard'], ['attack', 'Attack'], ['unstick', 'Get unstuck']]],
  ['Driving', [['pedals', 'Accelerate / brake'], ['steer', 'Steer'], ['vehicle', 'Enter / exit vehicle'], ['jump', 'Handbrake'], ['sprint', 'Boost'], ['horn', 'Horn / siren'], ['radio', 'Radio'], ['lights', 'Headlights'], ['unstick', 'Reset vehicle']]],
  ['General', [['map', 'Map'], ['phone', 'Phone'], ['pause', 'Pause'], ['camera', 'Change camera'], ['time', 'Skip time (hold to scrub)'], ['weather', 'Change weather']]],
];
const PAD_CONTROLS: [string, PadLayout, [string, string][]][] = [
  ['On foot', 'foot', CONTROLS[0][1].map(([a, l]): [string, string] => [a, a === 'move' ? 'Move' : a === 'look' ? 'Look' : a === 'slide' ? 'Slide (press again while sprinting)' : l])],
  ['Driving', 'drive', CONTROLS[1][1]],
  ['General', 'foot', CONTROLS[2][1]],
];
function nameSlide(toggled: boolean) {
  for (const row of PAD_CONTROLS[0][2]) if (row[0] === 'slide') row[1] = toggled ? 'Slide (double-tap while sprinting)' : 'Slide (press again while sprinting)';
}
const bound = (a: string): readonly string[] => (BINDINGS as Record<string, readonly string[]>)[boundAs(a)] ?? [];
const k1 = (a: string) => keyName(bound(a)[0] ?? '');
function keysFor(a: string): string[] {
  switch (a) {
    case 'move': return [k1('forward'), k1('left'), k1('back'), k1('right')];
    case 'look': return ['Mouse', k1('lookLeft'), k1('lookRight')];
    case 'pedals': return [k1('forward'), k1('back')];
    case 'steer': return [k1('left'), k1('right')];
    case 'attack': return ['Click', k1('attack')];
    case 'sprint': return [k1(a)];
    default: return bound(a).map(keyName);
  }
}

export interface PauseHooks { location(): string; persist: boolean; canSave: boolean; applySettings(): void; hasSave: boolean; reset(): void; baseDensity: { traffic: number; peds: number }; baseScale: number }

export class PauseMenu implements Screen {
  readonly pause = true;
  readonly cover = true;
  readonly el: HTMLElement;
  private app: App;
  private hooks: PauseHooks;
  private start: boolean;
  private nav: Nav;
  private page = h('div', 'gc-page');
  private pageNav?: Nav;
  private keys?: KeyEditor | ControlsPage;
  private pageName = '';
  private body = h('div', 'gc-page-body');

  constructor(app: App, hooks: PauseHooks, start: boolean) {
    this.app = app; this.hooks = hooks; this.start = start;
    this.nav = new Nav('gc-list gc-main-list', app.sound);
    const { ctx } = app, m = ctx.data.manifest;
    const env = ctx.services.env, now = env ? `${clock(env.time)} · ${pretty(env.weather)}` : '';
    const kicker = !start ? text('div', 'gc-brand-kicker', 'Paused') : m.fixture ? h('div', 'gc-brand-kicker', h('i'), text('span', '', 'Synthetic test world')) : null;
    const brand = h('div', 'gc-brand', kicker, titleLogo(h('h1'), 'gc-brand-2'));
    this.page.hidden = true;
    const foot = h('div', 'gc-pause-foot', h('div', 'gc-pause-keys', hint(['↑', '↓'], 'Navigate'), hint('Enter', 'Select'), hint('Esc', 'Back')),
      start ? text('div', 'gc-disclaimer', 'A private, non-commercial fan project. Not affiliated with the University of Illinois or any business shown.') : null);
    this.el = h('div', `gc-screen gc-pause${start ? ' gc-start' : ''}`, h('div', 'gc-main', brand, this.nav.el), this.page,
      start ? null : h('div', 'gc-pause-status', text('span', '', now), text('b', '', money(ctx.state.money)), text('span', 'gc-pause-where', hooks.location())), foot);
    if (start) this.tip();
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', start ? 'Start menu' : 'Paused');
  }

  private tips: Tip[] = [];
  private tipEl = h('div', 'gc-tipcard');
  private tipAt = 0.5;
  private tipI = 0;
  private tip() {
    this.tips = titleTips(this.app.ctx.data.flavor);
    if (!this.tips.length) return;
    this.tipI = this.app.ctx.config.capture ? 0 : Math.floor(Date.now() / 60000) % this.tips.length;
    this.showTip();
    this.el.append(this.tipEl);
  }
  private showTip() {
    const t = this.tips[this.tipI++ % this.tips.length];
    this.tipEl.replaceChildren(text('div', 'gc-eyebrow', t.kind), text('div', 'gc-tipcard-title', t.name), text('p', '', t.text));
  }
  private offered = false;
  private offer() {
    if (this.offered || !(update.ready || back.ready)) return;
    this.offered = true;
    offerUpdate(this.app, this.nav, this.hooks.canSave, this.start);
  }
  frame(dt: number) {
    if (this.nav.items.length) this.offer();
    if (this.tips.length < 2 || this.pageName) return;
    const t = (this.tipAt += dt);
    if (t > 12) { this.tipAt = 0; this.showTip(); }
    this.tipEl.style.opacity = clamp(Math.min(this.tipAt / 0.5, (12 - this.tipAt) / 0.5), 0, 1).toFixed(2);
  }

  onShow() {
    if (this.nav.items.length) return;
    const app = this.app, go = (name: string) => this.nav.add(row(name), () => this.open(name));
    const saved = this.start && this.hooks.hasSave, played = stat(app, 'played');
    const lead = row(this.start ? (saved ? 'Continue' : 'Play') : 'Resume', saved ? [money(app.ctx.state.money), played >= 60 ? `${duration(played)} played` : ''].filter(Boolean).join(' · ') : undefined);
    lead.classList.add('gc-go');
    this.nav.add(lead, () => app.close(this));
    if (!this.start) offerRun(app, this.el, this.nav, (name) => this.open(name));
    if (!this.start) this.nav.add(row('Map'), () => app.openMap());
    go('Settings'); go('Controls'); go('Credits');
    if (this.hooks.canSave && (!this.start || this.hooks.hasSave)) {
      if (!this.start) this.nav.add(row('Save game'), () => { this.app.ctx.state.save(); app.toast('Game saved'); });
      go('New game');
    }
    this.graphics(this.nav);
    this.offer();
    this.nav.first();
  }

  private open(name: string) {
    this.pageName = name;
    this.body = h('div', 'gc-page-body');
    this.pageNav = undefined; this.keys = undefined;
    const back = button('gc-iconbtn', () => this.back(), icon('back'));
    back.setAttribute('aria-label', 'Back');
    switch (name) {
      case 'Settings': this.settings(); break;
      case 'Controls': this.controls(); break;
      case 'Credits': this.credits(); break;
      case 'Diagnostics': diagnosticsPage(this.list()); break;
      default: if (!confirmRun(this.app, this.el, this.body, () => this.list(), () => this.back())) this.confirmReset();
    }
    const picks = !!this.pageNav && name !== 'Diagnostics';
    this.page.className = `gc-page gc-surface gc-page-${name.toLowerCase().replace(' ', '-')}`;
    this.page.replaceChildren(h('div', 'gc-head', back, text('h2', '', name === 'New game' ? 'Start a new game?' : name)), this.body, h('div', 'gc-foot', hint(['↑', '↓'], picks ? 'Select' : 'Scroll', undefined, picks ? 'Navigate' : 'Scroll'), picks ? hint(['←', '→'], 'Change', null) : null, hint('Esc', 'Back')));
    this.page.hidden = false;
    this.el.classList.add('paged');
    (this.pageNav as Nav | undefined)?.first();
  }

  back() {
    if (this.keys?.cancel()) return;
    if (this.pageName === 'Diagnostics') { this.open('Settings'); const n = this.pageNav!; n.select(n.items.length - 1); return; }
    if (this.pageName) { this.pageName = ''; this.pageNav = undefined; this.page.hidden = true; this.el.classList.remove('paged'); }
    else if (!this.start) this.app.close(this);
  }

  key(c: string, r: boolean, e?: KeyboardEvent) {
    if (!this.pageName) return this.nav.key(c, r);
    if (this.keys?.key(c, r, e)) return true;
    if (c === 'Backspace') { this.back(); return true; }
    if (this.pageNav && this.pageName !== 'Diagnostics') return this.pageNav.key(c, r);
    if (this.pageNav && /^(Enter|NumpadEnter|KeyE)$/.test(c)) return this.pageNav.key(c, r);
    const d = c === 'ArrowDown' || c === 'KeyS' ? 60 : c === 'ArrowUp' || c === 'KeyW' ? -60 : c === 'PageDown' || c === 'Space' ? 240 : c === 'PageUp' ? -240 : 0;
    if (d) this.body.scrollTop += d;
    return !!d;
  }

  private graphics(n: Nav) { graphicsPicker(this.app, n, { persist: this.hooks.persist, canSave: this.hooks.canSave, title: this.start }); }

  private list() { this.pageNav = new Nav('gc-list', this.app.sound); this.body.append(this.pageNav.el); return this.pageNav; }

  private confirmReset() {
    this.body.append(text('p', 'gc-lead', 'This erases your saved money and progress. It cannot be undone.'));
    const n = this.list();
    n.add(row('Cancel'), () => this.back());
    n.add(row('Erase and start over'), () => this.hooks.reset());
  }

  private controls() {
    const page = controlsPage(this.app, this.body);
    if (page) { this.keys = page; return; }
    const { services } = this.app.ctx;
    const known = new Set<string>(['heal', 'forward', 'back', 'left', 'right', 'lookLeft', 'lookRight', ...CONTROLS.flatMap((g) => g[1].map((c) => c[0]))]);
    const extra = Object.keys(BINDINGS).filter((a) => !known.has(a) && classicAllowed(a)).map((a): [string, string] => [a, pretty(a.replace(/([A-Z])/g, ' $1').toLowerCase())]);
    const groups = withControls(CONTROLS, services, this.app.ctx.interactions), dense = groups === CONTROLS ? '' : ' gc-dense';
    const grid = h('div', `gc-controls gc-kb-only${dense}`);
    for (const [g, rows] of [...groups, ...(extra.length ? [['More', extra] as const] : [])]) grid.append(h('section', '', text('h3', 'gc-group', g), ...rows.filter(([a]) => keysFor(a).every(Boolean) && keysFor(a).length).map(([a, l]) => h('div', 'gc-control', text('span', '', l), h('span', 'gc-keys', ...keysFor(a).map(kbd))))));
    this.body.append(grid, text('p', 'gc-muted gc-lead gc-kb-only', 'On the map, drag to pan, scroll to zoom, click to set a waypoint and right-click to clear it.'));
    this.keys = new KeyEditor(grid, [...groups, ...(extra.length ? [['More', extra] as const] : [])].map(([g, rows]) => [g, rows.filter(([a]) => keysFor(a).every(Boolean) && keysFor(a).length)]), this.app.sound);
    nameSlide(!!this.app.ctx.input.tuning?.toggleSprint);
    const pad = h('div', `gc-controls gc-pad-only${dense}`);
    for (const [g, layout, rows] of withPadControls(heldControls(PAD_CONTROLS), services, this.app.ctx.interactions)) pad.append(h('section', '', text('h3', 'gc-group', g), ...rows.map(([a, l]) => {
      const keys = a === 'pedals' ? ['RT', 'LT'] : a === 'steer' || a === 'move' ? ['LS'] : a === 'look' ? ['RS'] : [padButton(a, layout)].filter(Boolean);
      return keys.length ? h('div', 'gc-control', text('span', '', l), h('span', 'gc-keys', ...keys.map(padCap))) : null;
    })));
    this.body.append(pad, text('p', 'gc-muted gc-lead gc-pad-only', 'Tilt the left stick gently to walk. On the map, use the triggers to zoom and the bumpers to move through the list.'));
  }

  private settings() {
    const app = this.app, s = app.settings, S = app.ctx.services, n = this.list();
    const commit = () => { this.hooks.applySettings(); if (this.hooks.persist) saveSettings(s); };
    const group = (t: string) => n.note(text('div', 'gc-group', t));
    const choice = (label: string, value: () => string, adjust: (d: number) => void, save = true) => {
      const v = text('span', 'gc-val', value());
      const step = (d: number) => { adjust(d); v.textContent = value(); if (save) commit(); };
      n.add(h('div', 'gc-setting', h('span', 'gc-row-main', text('span', 'gc-row-label', label)), h('span', 'gc-stepper', button('gc-iconbtn', () => step(-1), '‹'), v, button('gc-iconbtn', () => step(1), '›'))), undefined, { adjust: step });
    };
    const slider = (label: string, get: () => number, put: (v: number) => void, lo: number, hi: number, inc: number) => {
      const fill = h('i'), v = text('span', 'gc-val', ''), track = h('span', 'gc-track', fill);
      const paint = () => { fill.style.width = `${((get() - lo) / (hi - lo)) * 100}%`; v.textContent = `${Math.round(get() * 100)}%`; };
      const to = (x: number) => { put(Math.round(clamp(x, lo, hi) * 100) / 100); paint(); commit(); };
      const at = (e: PointerEvent) => { const b = track.getBoundingClientRect(); to(lo + Math.round((clamp((e.clientX - b.left) / b.width, 0, 1) * (hi - lo)) / inc) * inc); };
      track.addEventListener('pointerdown', (e) => { track.setPointerCapture(e.pointerId); at(e); });
      track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) at(e); });
      track.addEventListener('click', (e) => e.stopPropagation());
      paint();
      const el = h('div', 'gc-setting', h('span', 'gc-row-main', text('span', 'gc-row-label', label)), h('span', 'gc-stepper', track, v));
      el.addEventListener('click', (e) => { e.stopImmediatePropagation(); n.select(n.items.findIndex((i) => i.el === el), false); });
      n.add(el, undefined, { adjust: (d) => to(get() + d * inc), slide: true });
    };
    const toggle = (label: string, k: 'invertY' | 'vibration' | 'metric' | 'rotate' | 'subtitles' | 'marker', on = 'On', off = 'Off') => choice(label, () => (s[k] ? on : off), () => { s[k] = !s[k]; });

    this.graphics(n);

    group('General');
    slider('Volume', () => s.volume ?? S.audio?.volume ?? 1, (v) => (s.volume = v), 0, 1, 0.1);
    for (const c of volumeControls(S.audio)) slider(c.label, c.get, c.put, c.lo, c.hi, 0.1);
    toggle('Units', 'metric', 'Metric', 'Imperial');
    if (S.activities) choice('Activity suggestions', () => (suggestionsOn(app.ctx.state) ? 'On' : 'Off'), () => setSuggestions(app.ctx.state, !suggestionsOn(app.ctx.state)), false);
    slider('HUD size', () => s.scale, (v) => (s.scale = v), 0.8, 1.3, 0.1);
    toggle('Minimap', 'rotate', 'Rotating', 'North up');
    choice('Camera shake', () => (prefs.shake ? 'On' : 'Off'), () => keepPrefs(this.hooks, { shake: !prefs.shake }), false);
    toggle(CHATTER_LABEL, 'subtitles');
    toggle('Waypoint marker in world', 'marker');

    group('Controls');
    slider('Mouse sensitivity', () => app.ctx.input.sensitivity, (v) => { partStick(app.ctx.input, this.hooks.persist); s.sensitivity = v; }, SENSITIVITY[0], SENSITIVITY[1], 0.1);
    choice('Invert mouse Y axis', () => (s.invertY ? 'On' : 'Off'), () => { partStick(app.ctx.input, this.hooks.persist); s.invertY = !s.invertY; });
    tuningRows(app.ctx.input, this.hooks.persist, { group, choice, slider }, () => toggle('Gamepad vibration', 'vibration'));

    group('World');
    const sky = holdSky(n, S);
    if (S.env?.setTime) choice('Time of day', () => clock(S.env.time), sky((d) => S.env.setTime((((Math.round(S.env.time) + d) % 24) + 24) % 24)), false);
    const W: Weather[] = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog'];
    if (S.env?.setWeather) choice('Weather', () => pretty(S.env.weather), sky((d) => S.env.setWeather(W[(W.indexOf(S.env.weather) + d + W.length) % W.length], true)), false);
    if (S.env && this.hooks.baseScale > 0) choice('Day / night cycle', () => (S.env.timeScale ? 'Running' : 'Frozen'), () => { S.env.timeScale = S.env.timeScale ? 0 : this.hooks.baseScale; keepPrefs(this.hooks, { frozen: !S.env.timeScale }); }, false);
    const { traffic, peds } = this.hooks.baseDensity;
    if (S.traffic && traffic > 0) {
      let den = Math.round((S.traffic.density / traffic) * 2) / 2;
      choice('Traffic and crowds', () => (den === 0 ? 'Empty' : den === 1 ? 'Normal' : `${den * 100}%`), (d) => {
        den = clamp(den + d * 0.5, 0, 2);
        S.traffic.density = traffic * den;
        if (S.pedestrians) S.pedestrians.density = peds * den;
        keepPrefs(this.hooks, { density: den });
      }, false);
    }
    diagnosticsEntry(n, () => this.open('Diagnostics'));
  }

  private credits() {
    const { data, assets } = this.app.ctx, m = data.manifest;
    const link = (label: string, url: unknown, cls = '') => {
      const href = safeUrl(url);
      if (!href) return null;
      const a = text('a', cls, label);
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      return a;
    };
    const add = (name: string, lic: string, url: unknown, licUrl?: unknown) => {
      name = retitle(name); lic = retitle(lic);
      const t = link(name, url) ?? text('b', '', name);
      return h('div', 'gc-source', t, lic ? (link(lic, licUrl, 'gc-licence') ?? text('span', 'gc-muted', lic)) : null);
    };
    const b = this.body;
    b.append(text('h3', 'gc-group', 'Map data'));
    const attr = (m.attribution ?? []).filter((a) => a?.name);
    for (const a of attr) b.append(add(a.name, a.license, a.url));
    if (!m.fixture && this.app.places.allLines.length && !attr.some((a) => /not affiliated with MTD/i.test(`${a.name} ${a.license}`))) b.append(add(MTD_CREDIT, 'MTD Developer License Agreement', 'https://mtd.dev/license'));
    if (!attr.length && m.fixture) b.append(text('p', 'gc-lead', 'This world is synthetic test geometry. It contains no real map data.'));
    else if (!attr.length) b.append(text('p', 'gc-lead', 'No attribution was included with this map data.'));

    if (!m.fixture) {
      const n = grouped;
      const count = (xs: { provenance?: Provenance }[]) => xs.filter((x) => x.provenance?.status === 'inferred').length;
      const lines = ([['Buildings', data.buildings ?? []], ['Businesses', data.businesses ?? []], ['Homes', data.homes ?? []]] as const).filter(([, xs]) => xs.length);
      if (lines.length) {
        b.append(text('h3', 'gc-group', 'Accuracy'));
        for (const [label, xs] of lines) b.append(h('div', 'gc-stat', text('span', '', label), text('b', '', `${n(xs.length)} total · ${n(count(xs))} with estimates`)));
        const fields = new Map<string, number>();
        for (const x of data.buildings ?? []) for (const f of x.provenance?.inferred ?? []) fields.set(f, (fields.get(f) ?? 0) + 1);
        const top = [...fields].sort((p, q) => q[1] - p[1]).slice(0, 4).map(([f]) => f.replace(/([A-Z])/g, ' $1').toLowerCase());
        b.append(text('p', 'gc-muted gc-lead', `${top.length ? `Building details most often estimated: ${top.join(', ')}. ` : ''}Estimates, and interiors without published plans, are based on similar buildings.`));
      }
    }
    type Lic = { spdx?: string; author?: string; source_url?: string; attribution?: string; trademark_note?: string; components?: Lic[] };
    const seen = new Map<string, HTMLElement>(), rows: HTMLElement[] = [];
    const lic = (l: Lic | undefined, name: string) => {
      if (!l || typeof l !== 'object') return;
      const once = (key: string, make: () => HTMLElement) => { if (!seen.has(key)) { const r = make(); seen.set(key, r); rows.push(r); } };
      if (l.attribution || /BY/i.test(l.spdx ?? '')) { const t = l.attribution || `${name} by ${l.author ?? 'unknown'}`; once(t, () => add(t, licenceName(l.spdx ?? ''), l.source_url)); }
      const note = l.trademark_note;
      if (note) once(note, () => add(note, '', null));
      if (Array.isArray(l.components)) l.components.forEach((c) => lic({ ...c, components: undefined }, name));
    };
    for (const c of assets?.attribution ?? []) if (c.attribution && (c.license_url || !seen.has(c.attribution))) {
      const row = add(c.attribution, licenceName(c.license), c.url, c.license_url);
      if (!seen.has(c.attribution)) seen.set(c.attribution, row);
      rows.push(row);
      for (const terms of [c.terms, c.notice]) if (typeof terms === 'string' && terms) rows.push(h('div', 'gc-source', text('span', 'gc-muted gc-terms', terms)));
    }
    for (const a of assets?.entries.values() ?? []) lic(a.license as Lic, a.name);
    if (seen.size) { b.append(text('h3', 'gc-group', 'Art and audio')); b.append(...rows); }
    b.append(text('h3', 'gc-group', 'Bundled art'), add('MakeHuman base mesh and rig', 'CC0 1.0', 'http://www.makehumancommunity.org'), add('Barlow and Barlow Condensed by The Barlow Project Authors', 'SIL Open Font License 1.1', 'https://github.com/jpt/barlow'), add('Signage fonts from Google Fonts', 'SIL Open Font License 1.1; Roboto Slab and Permanent Marker under Apache-2.0', 'https://fonts.google.com/'), add('Poses in home TV pictures from HOLD by RAI Institute and Boston Dynamics (CC BY 4.0), Microsoft Rocketbox (Copyright (c) 2020 Microsoft, MIT) and mocap.cs.cmu.edu (NSF EIA-0196217)', 'CC BY 4.0, MIT, CMU mocap terms', 'https://github.com/rai-opensource/hold'));
    b.append(text('h3', 'gc-group', 'Engine'), add('three.js', 'MIT', 'https://threejs.org/'), add('Rapier', 'Apache-2.0', 'https://rapier.rs/'));
    b.append(text('p', 'gc-muted gc-lead', `${TITLE} is a private, non-commercial project. It is not affiliated with or endorsed by the University of Illinois, MTD, or any business shown. All trademarks belong to their owners.`));
  }
}
