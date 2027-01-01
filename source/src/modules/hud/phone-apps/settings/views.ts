import { bodyGender } from '../../../activities/phone-offers/people.ts';
import { BINDINGS, type PadLayout } from '../../../../core/input.ts';
import { keymap } from '../../../../core/keymap.ts';
import { thisRelease } from '../../../../core/release.ts';
import { retitle, TITLE } from '../../../../core/title.ts';
import { saveSettings, type App } from '../../app.ts';
import { device } from '../../dom.ts';
import { boundAs, padButton, volumeControls, withControls, withPadControls, type VolumeControl } from '../../gameplay.ts';
import { heldControls } from '../../move-popin/hold.ts';
import { padFor } from '../../pad.ts';
import type { AppHost, Child, Color, Content, Glyph, KeyHint, Kit, Page, PageSpec } from '../../phone-os/api.ts';
import { reveal } from '../../phone-os/focus.ts';
import { awayKey, controlOf, does, isPhoneKey } from '../../phone-os/input.ts';
import { phoneGroups } from '../../peaceful-screen/classic.ts';
import { answerName, schemeListing, schemePhoneName, schemeStamp, schemeWalkCaps, tables } from '../../phone-os/nav-scheme.ts';
import { arrange, DEFAULT_PREFS, safe, type OS } from '../../phone-os/os.ts';
import { wallpaper, WALLPAPERS } from '../../phone-os/wallpaper.ts';
import { grouped, keyName, pretty, shortAddress } from '../../util.ts';
import { apply } from './apply.ts';
import { G, ICON } from './art.ts';
import { inkFor, luma, paintAt, type RGBA } from './ink.ts';
import { build, gameCaps, GAME_KEYS, gamePad, LOOKS, lookName, lookNote, nudge, pageId, paperOf, papers, percent, phoneKeys, played, plural, snap, splitLabel, standing, volumeName, type Appearance, type KeyGroup, type Look, type PageId, type Paper } from './model.ts';

export interface Env { os: OS; hud: App; cls: string }
const ADJUST: KeyHint[] = [{ keys: ['←', '→'], label: 'Adjust' }, { keys: '⌫', label: 'Back' }];
const SCROLL: KeyHint[] = [{ keys: ['↑', '↓'], label: 'Scroll' }, { keys: '⌫', label: 'Back' }];

const allPapers = () => papers(WALLPAPERS, wallpaper);
const currentPaper = (os: OS) => paperOf(allPapers(), os.phone.prefs.wallpaper, DEFAULT_PREFS.wallpaper);
const prefsSig = (os: OS) => { const p = os.phone.prefs; return `${p.appearance}|${p.wallpaper}|${p.quiet}|${p.sounds}|${os.phone.appearance}`; };

function livePage(x: Env, sig: () => string, spec: Omit<PageSpec, 'live' | 'className' | 'build'> & { cls: string; build(page: Page, own: () => void): Content }): PageSpec {
  let seen = '', n = 0;
  const { cls, build: make, ...rest } = spec, own = () => { seen = sig(); };
  return {
    ...rest, className: `${x.cls} settings-${cls}`,
    live: () => { const now = sig(); if (now !== seen) { seen = now; n++; } return String(n); },
    build: (page) => { own(); return make(page, own); },
  };
}

export function root(x: Env, app: AppHost): PageSpec {
  let deep = pageId(app.params.page);
  const { os } = x, phone = os.phone;
  return livePage(x, () => prefsSig(os), {
    cls: 'root', title: 'Settings',
    onShow: () => { if (deep) { const id = deep; deep = null; app.push(PAGES[id](x, app)); } },
    build(page, own) {
      const ui = page.ui, p = phone.prefs, go = (id: PageId) => () => app.push(PAGES[id](x, app));
      const me = profile(x);
      const card = ui.row({ key: 'profile', title: me.name, subtitle: me.line, lead: face(ui, 58, x), run: go('profile') });
      card.classList.add('settings-me');
      const paper = currentPaper(os);
      return [
        ui.section(null, card),
        ui.section({ footer: 'Do Not Disturb holds notifications on your Lock Screen. Urgent ones still come through.' },
          ui.toggle({ key: 'quiet', title: 'Do Not Disturb', glyph: G.moon, color: 'indigo', on: !!p.quiet, change: (on) => { apply(page, { quiet: on }); own(); } }),
          ui.row({ key: 'sounds', title: 'Sounds', lead: tile(ui, speaker(ui, 'high'), 'pink'), run: go('sounds') })),
        ui.section(null,
          ui.row({ key: 'appearance', title: 'Appearance', glyph: G.contrast, color: 'blue', value: lookName(p.appearance), run: go('appearance') }),
          ui.row({ key: 'wallpaper', title: 'Wallpaper', glyph: G.wall, color: 'cyan', value: paper?.name, run: go('wallpaper') })),
        ui.section(null,
          ui.row({ key: 'controls', title: 'Controls', glyph: G.pad, color: 'orange', run: go('controls') }),
          ui.row({ key: 'about', title: 'About', glyph: G.gear, color: 'gray', run: go('about') })),
      ];
    },
  });
}


function tile(ui: Kit, inner: Child, color: Color) {
  const e = ui.div('ph-icon', inner);
  e.style.setProperty('--c', ui.color(color));
  return e;
}

function speaker(ui: Kit, kind: 'low' | 'high' | 'off') {
  const g = kind === 'off' ? G.muted : kind === 'low' ? G.speakerLow : G.speakerHigh;
  return ui.div(`settings-spk settings-spk-${kind}`, ui.glyph(g.body), kind === 'low' ? null : ui.glyph(g.waves));
}

function face(ui: Kit, size: number, x: Env) {
  const e = ui.div('settings-face', ui.glyph(G.person)), S = x.os.ctx.services, gender = bodyGender(S.player?.character, S.characters);
  if (gender) e.setAttribute('data-gender', gender);
  e.style.setProperty('--s', `${size}px`);
  return e;
}

const radio = (ui: Kit) => ui.div('settings-radio', ui.glyph(G.check));

function info(ui: Kit, title: string, value: string | number) {
  const r = ui.row({ title, value });
  r.classList.add('settings-info');
  return r;
}


function profile(x: Env) {
  const S = x.os.ctx.services, r = standing(safe(() => S.activities?.reputation, undefined));
  return { name: 'My Profile', line: r?.line ?? 'Student on campus', rank: r };
}

function profilePage(x: Env, app: AppHost): PageSpec {
  const { os } = x, phone = os.phone, S = os.ctx.services;
  return {
    title: 'Profile', className: `${x.cls} settings-profile`,
    live: () => `${os.ctx.state.money}|${profile(x).line}|${Math.floor(phone.played / 60)}`,
    build({ ui }) {
      const me = profile(x), r = me.rank, st = os.ctx.state;
      const home = safe(() => S.homes?.current ?? S.homes?.last ?? S.homes?.homes?.[0], undefined);
      const link = (id: string, title: string, glyph: Glyph, color: Color, value?: string | number) => {
        const a = phone.app(id);
        if (!a || (a.available && !safe(() => a.available!(), false))) return null;
        return ui.row({ key: id, title, glyph, color, value, run: () => phone.open(id) });
      };
      const done = Number(st.flags?.['hud.completed']) || 0;
      const links = [link('stats', 'Stats', 'chart', 'green'), link('homes', 'Homes', 'home-fill', 'teal'), link('journal', 'Journal', 'book', 'indigo'), link('pack', 'Backpack', 'pack', 'brown')].filter(Boolean);
      const rep = S.activities?.openProgress && r ? ui.row({ key: 'rep', title: 'Reputation', glyph: 'trophy', color: 'orange', run: () => app.leave(() => S.activities!.openProgress!()) }) : null;
      return [
        ui.div('settings-id', face(ui, 84, x), ui.div('settings-id-name', me.name), ui.div('settings-id-line', r?.title || 'Student on campus')),
        r ? ui.section({ title: 'Standing', footer: r.left }, ui.div('settings-rank', ui.div('settings-rank-head', ui.div('settings-rank-level', `Level ${r.level}`), ui.div('settings-rank-pts', `${plural(Math.floor(r.points), 'point')}`)), ui.progress(r.v))) : null,
        ui.section(null,
          info(ui, 'Cash', phone.fmt.money(st.money)),
          info(ui, 'Time played', played(phone.played, phone.fmt.duration)),
          info(ui, 'Activities won', grouped(done)),
          home ? info(ui, 'Home', shortAddress(home.address) || home.name) : null,
          info(ui, 'Now at', phone.placeName())),
        rep || links.length ? ui.section(null, rep, links) : null,
      ];
    },
  };
}


function miniScreen(ui: Kit, look: Look, paper: Paper | undefined) {
  const top = ui.div('settings-mini-top', ui.div('settings-mini-time', '9:41'));
  if (paper) top.style.background = paper[look];
  const card = (c: string) => ui.div('settings-mini-card', ui.el('i', c), ui.div('', ui.el('b'), ui.el('b')));
  return ui.div(`settings-mini is-${look}`, top, ui.div('settings-mini-body', card('a'), card('b'), card('c')));
}

function appearancePage(x: Env, app: AppHost): PageSpec {
  const { os } = x, phone = os.phone;
  return livePage(x, () => prefsSig(os), {
    cls: 'appearance', title: 'Appearance',
    build(page, own) {
      const ui = page.ui, paper = currentPaper(os);
      const now = () => (LOOKS.some((l) => l.id === phone.prefs.appearance) ? phone.prefs.appearance : 'auto');
      const opts = LOOKS.map((l) => {
        const art = l.id === 'auto' ? ui.div('settings-mini-wrap is-split', miniScreen(ui, 'light', paper), miniScreen(ui, 'dark', paper)) : ui.div('settings-mini-wrap', miniScreen(ui, l.id, paper));
        const e = ui.tap(ui.div('settings-look', art, ui.div('settings-look-name', l.name), radio(ui)), () => choose(l.id), { key: l.id, label: l.name, autofocus: l.id === now() });
        e.setAttribute('role', 'radio');
        return e;
      });
      const sec = ui.section({ footer: lookNote(now(), phone.appearance) }, ui.div('settings-looks', ...opts));
      const swatch = ui.div('settings-swatch');
      const wall = ui.row({ key: 'wallpaper', title: 'Wallpaper', glyph: G.wall, color: 'cyan', value: paper?.name, trail: swatch, chevron: true, run: () => app.push(wallpaperPage(x)) });
      const paint = () => {
        if (paper) swatch.style.background = paper[phone.appearance];
        opts.forEach((e, i) => { const on = LOOKS[i].id === now(); e.classList.toggle('on', on); e.setAttribute('aria-checked', String(on)); });
        const foot = sec.querySelector('.ph-section-foot');
        if (foot) foot.textContent = lookNote(now(), phone.appearance);
      };
      function choose(a: Appearance) { if (a !== phone.prefs.appearance) apply(page, { appearance: a }); own(); paint(); }
      paint();
      return [sec, paper ? ui.section(null, wall) : null];
    },
  });
}


const inkCache = new Map<string, string>();
function inkOn(bg: string) {
  let v = inkCache.get(bg);
  if (!v) {
    const base: RGBA = [0, 0, 0, 1], r = paintAt(bg, base, 0.5, 0.22);
    v = r.known && r.c !== base ? inkFor(luma(r.c), 'light', true) : 'light';
    inkCache.set(bg, v);
  }
  return v;
}

function wallShot(ui: Kit, bg: string, kind: 'lock' | 'home' | 'thumb', os: OS) {
  const e = ui.div(`settings-shot is-${kind}`);
  e.style.background = bg;
  e.dataset.ink = inkOn(bg);
  if (kind === 'home') {
    const { dock, grid } = arrange(os.apps.values()), icons = (l: typeof grid, n: number) => l.slice(0, n).map((a) => ui.appIcon(a.icon, 16));
    e.append(ui.div('settings-shot-grid', ...icons(grid.length < 4 ? [...grid, ...dock] : grid, 12)), ui.div('settings-shot-dock', ...icons(dock, 4)));
  } else {
    const t = os.phone.fmt.clock(os.phone.hour()).replace(/\s*[AP]M$/, '');
    e.append(ui.div('settings-shot-day'), ui.div('settings-shot-time', t));
  }
  return e;
}

function wallpaperPage(x: Env): PageSpec {
  const { os } = x, phone = os.phone;
  return livePage(x, () => prefsSig(os), {
    cls: 'wallpaper', title: 'Wallpaper',
    onShow: (page) => { if (page.focused) reveal(page.focused); },
    build(page, own) {
      const ui = page.ui, list = allPapers(), look = phone.appearance;
      if (!list.length) return ui.empty({ glyph: G.wall, title: 'No wallpapers', text: 'There are no wallpapers to choose from.' });
      const cur = () => paperOf(list, phone.prefs.wallpaper, DEFAULT_PREFS.wallpaper);
      const stage = ui.div('settings-stage');
      const cells = list.map((p) => {
        const e = ui.tap(ui.div('settings-paper', ui.div('settings-paper-art', wallShot(ui, p[look], 'thumb', os), radio(ui)), ui.div('settings-paper-name', p.name)), () => {
          if (phone.prefs.wallpaper !== p.id) apply(page, { wallpaper: p.id });
          own(); paint();
        }, { key: `w:${p.id}`, label: p.name, autofocus: p.id === cur().id });
        e.setAttribute('role', 'radio');
        return e;
      });
      function paint() {
        const c = cur();
        cells.forEach((e, i) => { const on = list[i] === c; e.classList.toggle('on', on); e.setAttribute('aria-checked', String(on)); });
        stage.replaceChildren(ui.div('settings-pair', ui.div('settings-pair-one', wallShot(ui, c[look], 'lock', os), ui.div('settings-cap', 'Lock Screen')), ui.div('settings-pair-one', wallShot(ui, c[look], 'home', os), ui.div('settings-cap', 'Home Screen'))));
      }
      paint();
      const varies = list.some((p) => p.light !== p.dark);
      return [
        ui.section(null, stage),
        ui.section({ title: 'Wallpapers', footer: varies ? 'Wallpapers have a day and a night look that follow your appearance setting.' : undefined }, ui.div('settings-papers', ...cells)),
      ];
    },
  });
}


function volumes(x: Env): VolumeControl[] {
  const { hud, os } = x, audio = os.ctx.services.audio;
  const buses = safe(() => volumeControls(audio), []);
  if (!audio || !hud.settings || typeof audio.volume !== 'number') return buses;
  const master: VolumeControl = {
    label: 'Overall volume', lo: 0, hi: 1,
    get: () => hud.settings.volume ?? audio.volume ?? 1,
    put: (v) => { hud.settings.volume = v; audio.volume = v; if (!os.ctx.config.capture) saveSettings(hud.settings); },
  };
  return [master, ...buses];
}

function slider(x: Env, ui: Kit, c: VolumeControl, i: number, changed: () => void) {
  const step = 0.1, name = volumeName(c.label);
  let v = c.get(), last = 0;
  const out = ui.div('settings-vol-out'), fill = ui.div('settings-vol-fill'), knob = ui.div('settings-vol-knob');
  const track = ui.div('settings-vol-track', ui.div('settings-vol-rail', fill, c.hi > 1 && c.lo < 1 ? ui.el('b') : null), knob);
  if (c.hi > 1 && c.lo < 1) track.style.setProperty('--one', String((1 - c.lo) / (c.hi - c.lo)));
  const lo = ui.div('settings-vol-end'), hi = ui.div('settings-vol-end', speaker(ui, 'high'));
  let lowKind = '';
  const e = ui.div('settings-vol', ui.div('settings-vol-head', ui.div('settings-vol-name', name), out), ui.div('settings-vol-row', lo, track, hi));
  const paint = () => {
    track.style.setProperty('--v', String((v - c.lo) / (c.hi - c.lo || 1)));
    out.textContent = percent(v);
    e.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    const k = v <= c.lo ? 'off' : 'low';
    if (k !== lowKind) { lowKind = k; lo.replaceChildren(speaker(ui, k)); }
  };
  const set = (n: number, cue: boolean) => {
    if (n === v) return;
    v = n; safe(() => c.put(n), undefined); paint(); changed();
    const t = performance.now();
    if (cue && t - last > 140) { last = t; x.os.phone.sound('toggle'); }
  };
  const at = (ev: PointerEvent) => { const b = track.getBoundingClientRect(); set(snap(c.lo + ((ev.clientX - b.left) / (b.width || 1)) * (c.hi - c.lo), c.lo, c.hi, 0.05), true); };
  track.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); track.setPointerCapture(ev.pointerId); e.classList.add('drag'); at(ev); });
  track.addEventListener('pointermove', (ev) => { if (track.hasPointerCapture(ev.pointerId)) at(ev); });
  const end = () => e.classList.remove('drag');
  track.addEventListener('pointerup', end); track.addEventListener('lostpointercapture', end);
  lo.addEventListener('click', (ev) => { ev.stopPropagation(); set(nudge(v, -1, c.lo, c.hi, step), true); });
  hi.addEventListener('click', (ev) => { ev.stopPropagation(); set(nudge(v, 1, c.lo, c.hi, step), true); });
  e.setAttribute('role', 'slider'); e.setAttribute('aria-valuemin', String(c.lo * 100)); e.setAttribute('aria-valuemax', String(c.hi * 100));
  paint();
  ui.tap(e, () => {}, { key: `vol:${i}`, label: `${name} volume`, adjust: (d) => set(nudge(v, d, c.lo, c.hi, step), false) });
  return { el: e, reset: () => set(snap(1, c.lo, c.hi, step), false) };
}

function soundsPage(x: Env): PageSpec {
  const { os } = x, phone = os.phone;
  const list = volumes(x);
  return livePage(x, () => `${phone.prefs.sounds}|${list.map((c) => c.get()).join()}`, {
    cls: 'sounds', title: 'Sounds', hints: list.length ? [{ keys: 'Enter', label: 'Select' }, ...ADJUST] : undefined,
    build(page, own) {
      const ui = page.ui;
      const changed = () => { own(); reset.classList.toggle('settings-idle', list.every((c) => Math.abs(c.get() - 1) < 0.001)); };
      const rows = list.map((c, i) => slider(x, ui, c, i, changed));
      const reset = ui.row({ key: 'reset', title: 'Reset Volume', tone: 'tint', run: () => rows.forEach((r) => r.reset()) });
      changed();
      const boosted = list.some((c) => c.hi > 1);
      return [
        ui.section({ footer: 'Taps, toggles and alerts from your phone.' },
          ui.toggle({ key: 'sounds', title: 'Phone Sounds', glyph: G.bell, color: 'red', on: !!phone.prefs.sounds, change: (on) => { apply(page, { sounds: on }); own(); if (on) phone.sound('notify'); } })),
        rows.length ? ui.section({ title: 'Game volume', footer: boosted ? 'The mark on the track is the normal level. Slide past it for a boost.' : undefined }, rows.map((r) => r.el)) : ui.section({ title: 'Game volume', footer: 'Volume controls aren’t available right now.' }),
        rows.length ? ui.section(null, reset) : null,
      ];
    },
  });
}


const bound = (a: string): readonly string[] => (BINDINGS as Record<string, readonly string[]>)[a] ?? [];
const capsFor = (a: string) => {
  const b = boundAs(a);
  return bound(b).map((code, i) => (i === 0 ? keymap.label(keyName(code)) : keyName(code)));
};

function keyGroups(x: Env, pad: boolean): KeyGroup[] {
  const { os } = x, ctx = os.ctx, S = ctx.services;
  if (tables()) {
    const own = phoneKeys({ pad, phoneKey: schemePhoneName(pad), walk: schemeWalkCaps(), answer: answerName(pad, 'foot'), closes: !pad && !!awayKey(), works: does });
    const list: KeyGroup[] = (schemeListing(pad, S, ctx.interactions, ctx.input.tuning) ?? []).map((g) => ({ ...g, rows: g.rows.filter((r) => r.keys.length) })).filter((g) => g.rows.length);
    if (list.length) list[list.length - 1].note = pad ? 'L3 and R3 mean pressing in the left and right sticks.' : 'You can change these keys under Controls in the pause menu (Esc).';
    return [...own, ...list];
  }
  const here = !!device.pad === pad;
  const phys = keymap.keyOf('phone') || bound('phone')[0] || '';
  const phoneKey = here ? os.phone.keyName() : pad ? padFor('phone', device.layout) : capsFor('phone')[0] ?? '';
  const walk = gameCaps('move', capsFor);
  const answer = pad ? padFor('interact', 'foot', true) : capsFor('interact')[0];
  const mine = phoneKeys({
    pad, phoneKey, walk, answer, closes: !pad && !!phys && !controlOf(phys, false, true),
    works: (code, c) => controlOf(code, false, isPhoneKey(code)) === c && !['forward', 'left', 'back', 'right'].includes(keymap.owner(code)),
  });
  const table = () => GAME_KEYS.map(([g, rows]): [string, [string, string][]] => [g, rows.map(([a, l]) => [a, l])]);
  let game: KeyGroup[];
  if (pad) {
    const base = table().map(([g, rows]): [string, PadLayout, [string, string][]] => [g, g === 'Driving' ? 'drive' : 'foot', rows.map(([a, l]) => [a, a === 'slide' ? (ctx.input.tuning?.toggleSprint ? 'Slide (double-tap while sprinting)' : 'Slide (press again while sprinting)') : l])]);
    game = safe(() => withPadControls(heldControls(base), S, ctx.interactions), base).map(([g, layout, rows]) => ({ title: g, rows: rows.filter(([a]) => a !== 'phone').map(([a, label]) => ({ label, keys: gamePad(a, (k) => padButton(k, layout)) })) }));
  } else {
    const base = table();
    game = safe(() => withControls(base, S, ctx.interactions), base).map(([g, rows]) => ({ title: g, rows: rows.filter(([a]) => a !== 'phone').map(([a, label]) => ({ label, keys: gameCaps(a, capsFor), or: a === 'attack' })) }));
  }
  game = game.map((g) => ({ ...g, rows: g.rows.filter((r) => r.keys.length) })).filter((g) => g.rows.length);
  if (game.length) game[game.length - 1].note = pad ? 'L3 and R3 mean pressing in the left and right sticks.' : `You can change these keys under Controls in the pause menu${capsFor('pause')[0] ? ` (${capsFor('pause')[0]})` : ''}.`;
  return [...mine, ...game];
}

function caps(ui: Kit, keys: string[], pad: boolean, or = false) {
  const out: Child[] = [];
  keys.forEach((k, i) => {
    if (or && i) out.push(ui.el('span', 'settings-or', 'or'));
    const c = ui.el('span', `settings-key${pad ? ' is-pad' : ''}`, k);
    if (pad) c.dataset.b = k;
    out.push(c);
  });
  return ui.div('settings-keys', ...out);
}

function controlsPage(x: Env): PageSpec {
  const { os } = x;
  let mode: 'keys' | 'pad' = device.pad ? 'pad' : 'keys', was = !!device.pad;
  const follow = () => { if (!!device.pad !== was) { was = !!device.pad; mode = was ? 'pad' : 'keys'; } };
  return {
    title: 'Controls', className: `${x.cls} settings-controls`,
    hints: [{ keys: ['←', '→'], label: 'Switch' }, { keys: ['↑', '↓'], label: 'Scroll' }, { keys: '⌫', label: 'Back' }],
    live: () => { follow(); return `${mode}|${os.phone.keyName()}|${schemeStamp() || keymap.version}`; },
    control(c, e, page) {
      if (c === 'prev' || c === 'next') { if (!e.repeat) { mode = c === 'prev' ? 'keys' : 'pad'; page.refresh(); } return true; }
      if (c === 'up' || c === 'down') { page.body.scrollBy({ top: c === 'down' ? 120 : -120, behavior: os.still ? 'auto' : 'smooth' }); return true; }
    },
    build(page) {
      const ui = page.ui;
      follow();
      const pad = mode === 'pad';
      const seg = ui.segmented({ options: [['keys', 'Keyboard'], ['pad', 'Controller']] as const, value: mode, change: (v) => { mode = v; page.refresh(); } });
      seg.setAttribute('data-key', 'mode');
      return [seg, ...phoneGroups(keyGroups(x, pad)).map((g, gi) => {
        const s = ui.section({ title: g.title, footer: g.note }, g.rows.map((r) => {
          const [t, sub] = splitLabel(r.label);
          return ui.row({ title: t, subtitle: sub || undefined, trail: caps(ui, r.keys, pad, r.or) });
        }));
        if (gi === 0) s.classList.add('settings-first');
        return s;
      })];
    },
  };
}


function aboutPage(x: Env): PageSpec {
  const { os, hud } = x, phone = os.phone, ctx = os.ctx;
  return {
    title: 'About', className: `${x.cls} settings-about`, hints: SCROLL, focus: 'none',
    build({ ui }) {
      const rel = safe(() => thisRelease(), null);
      const threads = safe(() => phone.messages.threads, []), texts = threads.reduce((n, t) => n + t.messages.length, 0);
      const shots = safe(() => phone.photos.list.length, 0), max = safe(() => phone.photos.max, 0);
      const data = ctx.data, m = data?.manifest;
      const count = (label: string, xs: readonly unknown[] | undefined) => (xs?.length ? info(ui, label, grouped(xs.length)) : null);
      const world = [count('Buildings', data?.buildings), count('Businesses', data?.businesses), count('Bus stops', data?.transit?.stops)].filter(Boolean);
      const credits = (m?.attribution ?? []).filter((a) => a?.name).map((a) => ui.row({ title: retitle(a.name), subtitle: retitle(a.license) || undefined, wrap: true }));
      if (!m?.fixture && hud.places?.allLines?.length && !(m?.attribution ?? []).some((a) => /not affiliated with MTD/i.test(`${a.name} ${a.license}`))) credits.push(ui.row({ title: `Data provided by MTD. ${TITLE} not affiliated with MTD`, subtitle: 'MTD Developer License Agreement', wrap: true }));
      const store = max > 0 ? ui.div('settings-store',
        ui.div('settings-vol-head', ui.div('settings-vol-name', 'Photo storage'), ui.div('settings-vol-out', `${shots} of ${max}`)),
        ui.progress(shots / max, shots >= max ? 'red' : 'blue')) : info(ui, 'Photos', grouped(shots));
      return [
        ui.div('settings-id', ui.appIcon(phone.app('settings')?.icon ?? ICON, 64), ui.div('settings-id-name', 'Campus Phone'), ui.div('settings-id-line', TITLE)),
        ui.section(null,
          info(ui, 'Software Build', build(rel?.id)),
          ctx.config?.quality ? info(ui, 'Graphics', pretty(ctx.config.quality)) : null),
        ui.section(null,
          info(ui, 'Apps', grouped(safe(() => os.shown().length, phone.apps.length))),
          info(ui, 'Conversations', grouped(threads.length)),
          info(ui, 'Messages', grouped(texts)),
          store),
        world.length ? ui.section({ title: 'On this map' }, world) : null,
        credits.length ? ui.section({ title: 'Map data' }, credits) : null,
        ui.div('settings-legal', 'A private, non-commercial fan project. Not affiliated with the University of Illinois or any business shown.'),
      ];
    },
  };
}

const PAGES: Record<PageId, (x: Env, app: AppHost) => PageSpec> = {
  profile: profilePage, appearance: appearancePage, wallpaper: wallpaperPage, sounds: soundsPage, controls: controlsPage, about: aboutPage,
};
