import './theme.css';
import './kit.css';
import './frame.css';
import './status.css';
import './home.css';
import './pages.css';
import './notices.css';
import './lock.css';
import './actions.css';
import type { XZ } from '../../../core/data.ts';
import { BINDINGS } from '../../../core/input.ts';
import { keyLabel } from '../../../core/keymap.ts';
import type { App } from '../app.ts';
import { cap, clicks, device } from '../dom.ts';
import { phoneToPack } from '../ninput/quickheal.ts';
import { padFor } from '../pad.ts';
import type { Spot } from '../places.ts';
import { clock, duration, isXZ, keyName, money, timer } from '../util.ts';
import { describe } from '../phone-messages/attach-model.ts';
import { bodyGender, worldPerson } from '../../activities/phone-offers/people.ts';
import type { Gender } from '../../characters/api.ts';
import { MessageStore } from '../phone-messages/store.ts';
import { Library } from '../phone-photos/library.ts';
import { attachPhone, type LiveActivity, type Notice, type PhoneApp, type PhonePrefs, type PhoneService } from './api.ts';
import { hooks } from './focus.ts';
import { filledIn, hasToken, scheme, schemePhoneName } from './nav-scheme.ts';
import { loadScheme } from './nav-scheme-load.ts';
import { makeKit } from './kit.ts';
import { icons } from './icons.ts';
import { liveMap } from './livemap.ts';
import { stillMap } from './map.ts';
import { motion } from './motion.ts';
import { Banners } from './notices.ts';
import { arrange, banners, DEFAULT_PREFS, lookAt, safe, viewing, type OS, type Posted } from './os.ts';
import type { Plugin } from './plugin.ts';
import { Shell } from './shell.ts';
import { playCue } from './sound.ts';

const found = import.meta.glob<Plugin>(['../phone-*/plugin.ts', '../phone-*/*/plugin.ts', '!./plugin.ts'], { eager: true, import: 'default' });

export function createPhone(hud: App): Shell {
  const { ctx } = hud, S = ctx.services, flags = () => ctx.state.flags;
  loadScheme(ctx.input);
  const persist = !ctx.config.capture && !ctx.config.params.has('fresh');
  motion.still = ctx.config.capture || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const apps = new Map<string, PhoneApp>(), lives = new Map<string, LiveActivity>(), ticks: ((dt: number) => void)[] = [];
  let n = 0, started = false;
  const load = <T>(k: string, d: T): T => { const v = flags()[`phone.${k}`]; if (typeof v !== 'string') return d; try { return JSON.parse(v) as T; } catch { return d; } };
  const store = (k: string, v: unknown) => { if (v === undefined || v === null) delete flags()[`phone.${k}`]; else flags()[`phone.${k}`] = JSON.stringify(v); };
  const prefs: PhonePrefs = { ...DEFAULT_PREFS, ...load<Partial<PhonePrefs>>('prefs', {}) };
  const ui = makeKit((o) => stillMap(hud, o), (o) => liveMap(hud, o));
  const hour = () => S.env?.time ?? 12;
  const played = () => Number(flags()['hud.played']) || 0;
  const spot = (at: XZ, name: string): Spot => ({ id: 'point', cat: 'point', name, detail: '', at, icon: 'pin', color: '#c77dff', weight: 0 });

  const calm = () => {
    const P = S.player;
    return !!P && !P.dead && P.mode !== 'locked' && !P.cameraShotActive && !ctx.state.paused && (S.police?.level ?? 0) <= 0 && !S.activities?.objective;
  };
  const placeName = (at?: XZ) => {
    const p = at ?? hud.me();
    return safe(() => {
      const inside = !at && S.interiors?.inside;
      if (inside && inside.building?.name) return inside.building.name;
      return hud.places.here(p) || ctx.geo.buildingAt(p[0], p[1])?.name || nearestName(p);
    }, 'Campus');
  };
  const nearestName = (p: XZ) => {
    let best = 'Campus', low = 250;
    for (const s of hud.places.spots) { if (s.cat !== 'landmark' && s.cat !== 'building' && s.cat !== 'area') continue; const d = Math.hypot(s.at[0] - p[0], s.at[1] - p[1]); if (d < low) { low = d; best = s.name; } }
    return best;
  };

  const messages = new MessageStore({
    hour, played, load, store,
    world: (id) => worldPerson(id, ctx),
    player: () => bodyGender(S.player?.character, S.characters),
    sent: () => phone.sound('send'),
    replied: (c, r, prompt) => ctx.events.emit('phone:reply', { contact: c.id, prompt, reply: r.id, intent: r.intent }),
    arrived(c, m, t) {
      ctx.events.emit('phone:message', { contact: c.id, text: m.text });
      if (viewing.thread === c.id && shell.open) { if (!t.quiet) phone.sound('receive'); messages.markRead(c.id); return; }
      if (t.quiet) return;
      const body = m.text || (m.attach ? describe(m.attach) : '');
      phone.notify({ id: `msg:${c.id}`, app: 'messages', title: c.name, body, params: { thread: c.id }, avatar: c, sound: 'receive', level: t.urgent ? 'urgent' : 'active', seconds: 6 });
    },
  });
  const photos = new Library(persist, () => ({ hour: hour(), at: hud.me(), place: placeName() }));
  const add = photos.add.bind(photos);
  photos.add = async (image, meta) => {
    const gender = bodyGender(S.player?.character, S.characters), p = await add(image, meta);
    if (p && gender && (p.selfie || p.tags?.includes('selfie'))) store('selfies', { ...load<Record<string, Gender>>('selfies', {}), [p.id]: gender });
    return p;
  };

  const register = (a: PhoneApp) => {
    apps.set(a.id, a); os.bump();
    if (started && a.setup) safe(() => a.setup!(phone), undefined);
    return () => { if (apps.get(a.id) === a) { apps.delete(a.id); shell.forget(a.id); os.bump(); } };
  };

  const phone: PhoneService = {
    ctx, ui, register, messages, photos,
    get apps() { return [...apps.values()]; },
    app: (id) => apps.get(id),
    claimedBy: (kind) => { for (const a of apps.values()) if (a.claims?.includes(kind)) return a; return undefined; },
    ownerOf: (q) => { for (const a of apps.values()) if (a.claims?.includes(q.kind) || (a.claimsActivity && safe(() => a.claimsActivity!(q), false))) return a; return undefined; },
    get isOpen() { return shell.open; },
    get current() { return shell.open ? shell.host?.id ?? null : null; },
    open(app, params) {
      if (app && !apps.has(app)) return false;
      if (shell.open) { if (app) return shell.launch(app, params ?? {}); shell.goHome(); return true; }
      if (ctx.input.blocked || ctx.state.paused || S.player?.dead) return false;
      const def = app ? apps.get(app) : undefined;
      if (def && !def.root) { install(); safe(() => def.launch?.(phone), undefined); return true; }
      shell.next = app ? { app, params } : undefined;
      hud.push(shell);
      return shell.open;
    },
    close: () => hud.close(shell),
    home: () => shell.goHome(),
    refresh: () => { os.bump(); shell.host?.top.refresh(); },
    notify(q: Notice) {
      const id = q.id ?? `n${++n}`, p: Posted = { ...filledIn(q, ['title', 'body']), id, at: played(), hour: hour() };
      if (p.actions?.some((a) => hasToken(a?.label))) p.actions = p.actions.map((a) => filledIn(a, ['label']));
      os.notices = [p, ...os.notices.filter((o) => o.id !== id)].slice(0, 12);
      os.bump();
      if (banners(q, { quiet: prefs.quiet, idle: calm() && !ctx.input.blocked, open: shell.open })) notes.post(p);
      return id;
    },
    dismiss(id) { os.notices = os.notices.filter((o) => o.id !== id); notes.drop(id); os.bump(); },
    get showing() { return notes.current?.id ?? null; },
    noticeState: (id) => (notes.current?.id === id ? 'showing' : notes.has(id) ? 'queued' : os.notices.some((o) => o.id === id) ? 'stored' : 'gone'),
    live(key, a) { if (a) lives.set(key, filledIn(a, ['title', 'detail', 'short'])); else lives.delete(key); os.bump(); },
    get appearance() { return lookAt(prefs.appearance, hour(), S.env?.night); },
    prefs,
    setPrefs(p) { Object.assign(prefs, p); store('prefs', prefs); os.bump(); },
    load, store,
    get idle() { return calm() && !ctx.input.blocked; },
    get played() { return played(); },
    keyName: () => (scheme() ? schemePhoneName(device.pad) : device.pad ? padFor('phone', device.layout) : keyLabel(keyName(BINDINGS.phone[0]))),
    me: () => hud.me(), hour, placeName,
    fmt: { money, dist: (m) => hud.fmtDist(m), clock, duration, timer },
    route: (at, name) => hud.setWaypoint(at, name),
    showMap: (at, name = '') => hud.openMap(isXZ(at) ? spot(at, name || placeName(at)) : undefined),
    travelBlock: () => hud.travelBlock(),
    travel: (at, name) => hud.travel(spot(at, name)),
    sound: (s) => { if (prefs.sounds) playCue(hud, s); },
    haptic: (k = 0.3) => ctx.input.rumble?.(k, 80),
  };
  const os: OS = {
    ctx, phone, ui, apps, notices: [], lives, version: 0, still: motion.still, persist,
    shown: () => { const a = arrange(apps.values()); return [...a.grid, ...a.dock]; },
    bump: () => { os.version++; },
    calm,
    openNotice(q) { phone.dismiss(q.id); if (q.run) safe(q.run, undefined); else phone.open(q.app, q.params); },
  };
  hooks.sound = (s) => phone.sound(s);
  hooks.after = () => clicks.after();
  const notes = new Banners(os, () => cap('phone'));
  const shell = new Shell(os, hud, notes);

  const builtin = (a: PhoneApp) => register(icons[a.id] ? Object.assign(a, { icon: icons[a.id] }) : a);

  const install = () => {
    if (started) return;
    started = true;
    for (const a of apps.values()) if (a.setup) safe(() => a.setup!(phone), undefined);
    for (const p of Object.values(found).filter(Boolean).sort((a, b) => (a.order ?? 50) - (b.order ?? 50))) {
      const r = safe(() => p.install({ os, hud }), undefined);
      if (!r) continue;
      const list = Array.isArray(r) ? r : 'id' in r ? [r] : r.apps ?? [];
      list.forEach(builtin);
      if (!Array.isArray(r) && !('id' in r) && r.tick) ticks.push(r.tick);
    }
    const root = ctx.ui.querySelector('.gc');
    root?.querySelector('.gc-screens')?.before(notes.outside);
  };
  ctx.events.on('game:ready', install);

  const show = shell.onShow.bind(shell);
  shell.onShow = () => { install(); if (!shell.next && !notes.current && phoneToPack(hud)) shell.next = { app: 'pack' }; show(); };

  let failed = 0;
  const guard = (f: () => void) => { try { f(); } catch (e) { if (failed++ < 5) console.error('[phone]', e); } };
  driver.tick = (dt) => {
    if (!started) return;
    notes.tick(dt);
    if (dt <= 0) return;
    guard(() => messages.tick(dt));
    for (const a of apps.values()) if (a.tick) guard(() => a.tick!(dt, phone));
    for (const t of ticks) guard(() => t(dt));
  };
  addEventListener('pagehide', () => messages.flush());

  S.phone = phone;
  attachPhone(phone, register, (a) => { if (apps.get(a.id) === a) { apps.delete(a.id); shell.forget(a.id); os.bump(); } });
  return shell;
}

const driver = { tick: (_dt: number) => {} };
export const tickPhone = (dt: number) => driver.tick(dt);
