import type { XZ } from '../../../../core/data.ts';
import { Route, type App } from '../../app.ts';
import { guideTo } from '../../nsave/guide.ts';
import type { AppHost, Child, Control, KeyHint, Page, PageSpec } from '../../phone-os/api.ts';
import { phoneMap } from '../../phone-os/livemap.ts';
import { markOf } from '../../phone-os/map-glyphs.ts';
import type { Pin, Spec } from '../../phone-os/map-view.ts';
import { anim } from '../../phone-os/motion.ts';
import type { Spot } from '../../places.ts';
import { dist, hours, isXZ, shortAddress } from '../../util.ts';
import { details, type Details } from './about.ts';
import { companyEl } from '../../casey-objective/line.ts';
import { catOf, CATS, describe, frame, homeName, look, minutes, nearby, remember, resultPins, seconds, status, summary, type Cat, type Result } from './find.ts';

type Mode = 'walk' | 'drive';
type Screen =
  | { at: 'browse' }
  | { at: 'results'; cat: Cat; list: Result<Spot>[]; from: XZ }
  | { at: 'place'; s: Spot; back: Screen }
  | { at: 'go'; s: Spot; back: Screen };
interface Trip { s: Spot; from: XZ; mode: Mode; path: XZ[]; m: number; direct: boolean }

const TOP = 54, SPAN = 520, NEAR = 150, FAR = 3600;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const safe = <T>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };

export function mapsPage(hud: App, app: AppHost): PageSpec {
  const { ui, phone } = app, S = hud.ctx.services, P = hud.places;
  const div = (c: string, ...k: Child[]) => ui.div(c, ...k);
  const icon = (g: string, cls = '') => { const m = markOf(g); return ui.glyph(m.name ?? m, cls); };
  const mode = (): Mode => (S.player?.mode === 'drive' ? 'drive' : 'walk');
  const fmt = (m: number) => hud.fmtDist(m);
  const eta = (m: number, md = mode()) => minutes(seconds(m, md));

  safe(() => P.addInteriors(), undefined);
  const homes = () => safe(() => P.markers(hud.markers).filter((s) => s.cat === 'home' && !!s.name), [] as Spot[]);
  const find = (cat: Cat, from: XZ) => nearby(cat, cat === 'homes' ? homes() : P.spots, from);

  let page: Page | undefined;
  let screen: Screen = { at: 'browse' };
  let zoomed = false, span = SPAN, free: XZ | null = null, tall = false, focus: Spot | undefined;
  let trip: Trip | null = null;
  const router = new Route(hud.ctx);
  safe(() => guideTo(router, P), undefined);

  const map = phoneMap(hud, { height: 'fill', follow: true, span, padding: { top: TOP, bottom: 300 } });
  const sheet = div('maps-sheet');
  const locate = ui.tap(div('maps-tool', icon('nav-fill')), () => recenter(), { key: 'locate', label: 'Show my location' });
  const tools = div('maps-tools', locate,
    press(div('maps-tool', ui.glyph('plus')), () => zoomBy(0.6), 'Zoom in'),
    press(div('maps-tool', ui.glyph('minus')), () => zoomBy(1 / 0.6), 'Zoom out'));
  function press(e: HTMLElement, run: () => void, label: string) {
    e.setAttribute('role', 'button'); e.setAttribute('aria-label', label);
    e.addEventListener('mousedown', (ev) => ev.preventDefault());
    e.addEventListener('click', (ev) => { ev.stopPropagation(); run(); });
    return e;
  }
  const root = div('maps-root', map.el, div('maps-fade'), div('maps-side', tools), sheet);

  const W = () => root.clientWidth || 338, H = () => root.clientHeight || 720;


  const recent = (): Spot[] => {
    const ids = phone.load<unknown>('maps.recent', []);
    if (!Array.isArray(ids)) return [];
    return ids.map((id) => P.spots.find((s) => s.id === id)).filter((s): s is Spot => !!s);
  };
  const keep = (s: Spot) => {
    if (s.cat === 'point' || s.cat === 'home') return;
    const ids = phone.load<unknown>('maps.recent', []);
    phone.store('maps.recent', remember(Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string') : [], s.id));
  };

  const plan = (s: Spot): Trip => {
    const me = hud.me(), md = mode();
    if (trip && trip.s === s && trip.mode === md && dist(trip.from, me) < 25) return trip;
    let path: XZ[] = [], direct = true, m = dist(me, s.at);
    safe(() => {
      router.set(null); router.name = s.name; router.reset(); router.set(s.at); router.update(0, me);
      path = router.line(); direct = router.direct; m = router.left || m;
    }, undefined);
    if (path.length < 2) { path = [me, s.at]; direct = true; }
    return (trip = { s, from: me, mode: md, path, m, direct });
  };

  const routed = (s: Spot) => !!hud.nav.target && dist(hud.nav.target, s.at) < 3;
  const spotAt = (at: XZ, name: string): Spot =>
    homes().find((s) => dist(s.at, at) < 3) ?? P.spots.find((s) => Math.abs(s.at[0] - at[0]) < 3 && Math.abs(s.at[1] - at[1]) < 3 && (!name || s.name === name) && s.cat !== 'transit')
    ?? { id: 'point', cat: 'point', name: name || phone.placeName(at), detail: 'Dropped pin', at, icon: 'pin', color: '#ff3b30', weight: 0 };

  function show(next: Screen, focusKey?: string) {
    screen = next; tall = false; focus = undefined;
    if (next.at === 'browse') free = null;
    render(true, focusKey);
    aim();
  }
  const browse = (cat: Cat) => {
    const me = hud.me(), from = free ?? me, list = find(cat, from);
    if (free) { for (const r of list) r.d = dist(me, r.s.at); list.sort((x, y) => x.d - y.d); }
    show({ at: 'results', cat, list, from });
  };
  const pick = (s: Spot) => show({ at: 'place', s, back: screen.at === 'place' || screen.at === 'go' ? outer(screen) : screen });
  const outer = (s: Screen): Screen => (s.at === 'place' || s.at === 'go' ? outer(s.back) : s);
  const directions = (s: Spot) => show({ at: 'go', s, back: screen });
  function back() {
    if (screen.at === 'browse') return false;
    const was = screen;
    const to: Screen = was.at === 'results' ? { at: 'browse' } : was.back;
    show(to, was.at === 'results' ? `cat:${was.cat}` : to.at === 'results' ? `r:${was.s.id}` : undefined);
    return true;
  }

  function start(s: Spot) {
    keep(s);
    app.leave(() => { hud.setWaypoint(s.at, s.name); hud.toast(`Route set to ${s.name}`); });
  }
  function end() { hud.setWaypoint(null); if (screen.at === 'go') back(); else { render(false); aim(); } }
  function fullMap(s?: Spot) { app.leave(() => (s && s.cat !== 'point' ? hud.openMap(s) : hud.openMap())); }
  function travel(s: Spot) { keep(s); hud.travel(s); }


  let tallness = 0;
  const cover = () => (tallness || sheet.offsetHeight || 300) + 8;
  function content(): Partial<Spec> {
    const base: Partial<Spec> = { clear: [[W() - 58, TOP, W(), TOP + 136]], pins: [], path: [], lines: [], ends: undefined, direct: false, places: 'all', hide: undefined, color: undefined };
    switch (screen.at) {
      case 'browse': {
        const pins: Pin[] = homes().map((s) => ({ at: s.at, ...look(s), shape: 'round', size: 10, label: homeName(s), ref: s }));
        const lines: { path: XZ[]; color: string }[] = [];
        if (hud.goal?.target) {
          const color = hud.goal.color || '#ff9f0a';
          lines.push({ path: hud.goal.line(), color });
          pins.push({ at: hud.goal.target, color, glyph: 'flag', shape: 'balloon', size: 12 });
        }
        const t = hud.nav.target;
        if (t) {
          const s = spotAt(t, hud.nav.name);
          return { ...base, lines, pins: [...pins.filter((p) => dist(p.at, t) > 3), { at: t, ...look(s), shape: 'balloon', size: 13, label: s.name, ref: s }], path: hud.nav.line(), direct: hud.nav.direct, hide: new Set([s.id]) };
        }
        return { ...base, pins, lines };
      }
      case 'results': return { ...base, places: 'none', hide: new Set(screen.list.map((r) => r.s.id)) };
      case 'place': {
        const s = screen.s, from = outer(screen);
        const others = from.at === 'results' ? from.list.filter((r) => r.s !== s).map((r): Pin => ({ at: r.s.at, color: look(r.s).color, shape: 'dot', size: 4.5, ref: r.s })) : [];
        return { ...base, places: 'few', hide: new Set([s.id]), pins: [...others, { at: s.at, ...look(s), shape: 'balloon', size: 16, label: s.name }] };
      }
      case 'go': {
        const t = plan(screen.s);
        return { ...base, places: 'none', hide: new Set([t.s.id]), path: t.path, direct: t.direct, pins: [{ at: t.s.at, ...look(t.s), shape: 'balloon', size: 13, label: t.s.name }] };
      }
      default: { const never: never = screen; return never; }
    }
  }

  let framed = SPAN;
  function aim(jump = false) {
    const bottom = Math.min(cover(), H() - TOP - 120), top = TOP + (screen.at === 'browse' ? 0 : 14);
    const w = W(), h = Math.max(80, H() - top - bottom), padding = { top, bottom };
    const c = content();
    let view: Partial<Spec>;
    switch (screen.at) {
      case 'browse': {
        const t = hud.nav.target, me = hud.me();
        if (!free && !zoomed) span = t ? clamp(frame([[2 * me[0] - t[0], 2 * me[1] - t[1]], t], w, h).span, SPAN, 2400) : SPAN;
        view = free ? { follow: false, center: free, span } : { follow: true, center: undefined, span };
        break;
      }
      case 'results': {
        const o = screen.from, near = free ? [...screen.list].sort((x, y) => dist(x.s.at, o) - dist(y.s.at, o)) : screen.list;
        const pts = [screen.from, ...near.slice(0, screen.cat === 'homes' ? 6 : 7).map((r) => r.s.at)];
        const f = frame(pts, w - 20, h, 240);
        framed = f.span;
        view = { follow: false, ...f };
        break;
      }
      case 'place': framed = clamp(framed, 260, 420); view = { follow: false, center: screen.s.at, span: framed }; break;
      case 'go': { const f = frame(plan(screen.s).path, w, h, 200, 6000); framed = f.span; view = { follow: false, ...f }; break; }
      default: { const never: never = screen; view = never; }
    }
    if (screen.at === 'results') c.pins = resultPins(screen.list, Math.min(w, h) / framed, focus);
    if (screen.at === 'browse') framed = 360;
    (jump ? map.jump : map.change)({ ...c, ...view, padding });
    paintLocate();
  }
  const paintLocate = () => locate.classList.toggle('on', screen.at === 'browse' && !free);
  const inner = () => Math.min(W(), Math.max(40, H() - TOP - (screen.at === 'browse' ? 0 : 14) - Math.min(cover(), H() - TOP - 120)));
  const nowSpan = () => inner() / map.aim.k;

  function zoomBy(f: number) {
    const next = clamp(nowSpan() * f, NEAR, FAR);
    if (screen.at === 'browse') { span = next; zoomed = true; } else framed = next;
    const o: Partial<Spec> = { span: next };
    if (screen.at === 'results') o.pins = resultPins(screen.list, inner() / next, focus);
    map.change(o);
  }
  function recenter() {
    if (screen.at === 'browse') { free = null; span = SPAN; zoomed = false; aim(); }
    else if (screen.at === 'results') { free = null; browse(screen.cat); }
    else aim();
  }


  let drag: { x: number; y: number; c: XZ; k: number; moved: boolean; id: number } | null = null;
  const local = (e: MouseEvent): [number, number, number] => {
    const b = map.el.getBoundingClientRect(), k = b.width / (map.el.clientWidth || 1) || 1;
    return [(e.clientX - b.left) / k, (e.clientY - b.top) / k, k];
  };
  map.el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, c: [map.aim.cx, map.aim.cz], k: map.aim.k, moved: false, id: e.pointerId };
    map.el.setPointerCapture(e.pointerId);
  });
  map.el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const k = local(e)[2], dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    const b = hud.ctx.data.manifest.bounds, c: XZ = [clamp(drag.c[0] - dx / drag.k, b.minX, b.maxX), clamp(drag.c[1] - dy / drag.k, b.minZ, b.maxZ)];
    if (screen.at === 'browse') { free = c; paintLocate(); }
    map.jump({ follow: false, center: c, span: inner() / drag.k });
  });
  map.el.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved; drag = null;
    if (moved) return;
    const [x, y] = local(e), hit = map.hit(x, y);
    if (hit) {
      const s = hit.ref as Spot, real = hit.pin ? s : P.spots.find((q) => q.id === s.id) ?? s;
      phone.sound('tap'); pick(real);
      return;
    }
    if (screen.at === 'place') { back(); return; }
    if (screen.at !== 'browse') return;
    const at = map.unproject(x, y), b = hud.ctx.geo?.buildingAt(at[0], at[1]);
    const known = b?.name ? P.byBuilding.get(b.id) : undefined;
    if (known) { phone.sound('tap'); pick(known); return; }
    const where = shortAddress(b?.address) || safe(() => S.world?.streetName(at[0], at[1]), undefined) || '';
    phone.sound('tap');
    pick({ id: 'point', cat: 'point', name: where || 'Dropped Pin', detail: 'Dropped pin', at, icon: 'pin', color: '#ff3b30', weight: 0 });
  });
  map.el.addEventListener('pointercancel', () => { drag = null; });
  map.el.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 1.25 : 0.8); }, { passive: false });


  const round = (g: string, color: string, cls = '') => { const e = div(`maps-round ${cls}`, icon(g)); e.style.setProperty('--c', color); return e; };
  const closer = () => ui.tap(div('maps-x', ui.glyph('close')), () => back(), { key: 'close', label: 'Close' });
  const head = (title: string, sub?: Child) => div('maps-head', div('maps-head-text', div('maps-title', title), sub ? div('maps-sub', sub) : null), closer());
  const label = (t: string) => div('maps-label', t);
  const scroller = (...k: Child[]) => { const e = div('maps-scroll', ...k); e.setAttribute('data-scroll', ''); return e; };
  const openNow = (s: Spot) => safe(() => { const id = P.businessOf(s); return id ? status(S.activities?.shopStatus?.(id)) : null; }, null);
  const state = (st: NonNullable<ReturnType<typeof status>>, rest = true) => ui.el('span', 'maps-state', ui.el('span', st.open ? 'maps-open' : 'maps-shut', st.word), rest && st.rest ? ` · ${st.rest}` : null);

  function row(s: Spot, d: number, sub?: string) {
    const { color, glyph } = look(s), st = openNow(s);
    const line = sub ?? summary(s);
    return ui.tap(div('maps-row', round(glyph, color),
      div('maps-row-main', div('maps-row-title', s.name), line ? div('maps-row-sub', line) : null, st ? div('maps-row-sub', state(st)) : null),
      div('maps-row-end', d < 15 ? 'Here' : fmt(d))), () => pick(s), { key: `r:${s.id}` });
  }
  const fullRow = (s?: Spot) => ui.tap(div('maps-row maps-full', round('map', '#34c759'), div('maps-row-main', div('maps-row-title', 'Open full map')), ui.glyph('chevron', 'maps-chev')), () => fullMap(s), { key: 'full' });

  function browseView(): Child[] {
    const me = hud.me(), out: Child[] = [];
    const here = safe(() => phone.placeName(), 'Campus');
    out.push(div('maps-here', div('maps-here-dot'), div('maps-here-text', div('maps-here-name', here), div('maps-here-sub', 'My Location'))));
    const t = hud.nav.target;
    if (t) {
      const s = spotAt(t, hud.nav.name), left = hud.nav.left || dist(me, t);
      out.push(div('maps-active',
        ui.tap(div('maps-active-main', round('turn', 'var(--ph-blue)'), div('maps-row-main', div('maps-row-title', s.name), div('maps-row-sub', `${eta(left)} · ${fmt(left)}`))), () => directions(s), { key: 'active' }),
        ui.tap(div('maps-end', 'End'), end, { key: 'end', label: 'End route' })));
    } else if (hud.goal?.target) {
      const o = S.activities?.objective, left = hud.goal.left || dist(me, hud.goal.target);
      out.push(div('maps-active gc-whole', div('maps-active-main', round('flag', hud.goal.color || '#ff9f0a'), div('maps-row-main', div('maps-row-title', o?.title || 'Objective'), companyEl(o, S.activities?.active), div('maps-row-sub', `${eta(left)} · ${fmt(left)}`)))));
    }
    out.push(label('Find Nearby'), div('maps-cats', ...CATS.map((c, i) =>
      ui.tap(div('maps-cat', round(c.glyph, c.color, 'maps-big'), div('maps-cat-name', c.name)), () => browse(c.id), { key: `cat:${c.id}`, autofocus: i === 0 }))));
    const seen = t ? [] : recent().slice(0, H() < 700 ? 1 : 2);
    if (seen.length) out.push(label('Recents'), div('maps-group', ...seen.map((s) => row(s, dist(me, s.at), summary(s) || undefined))));
    out.push(div('maps-group maps-gap', fullRow()));
    return out;
  }

  function resultsView(sc: Extract<Screen, { at: 'results' }>): Child[] {
    const c = catOf(sc.cat)!;
    const n = sc.list.length;
    const body = n ? sc.list.map((r) => row(r.s, r.d, sc.cat === 'homes' ? describe(r.s).where || (r.s.home?.tagline ?? '').split(/,| at /)[0].replace(/\.$/, '') || 'Home' : undefined))
      : [div('maps-none', icon(c.glyph), div('maps-none-title', c.none), div('maps-row-sub', 'Try another category or the full map.'))];
    return [head(c.name, n ? (sc.cat === 'homes' ? `${n} ${n === 1 ? 'place' : 'places'}` : free ? 'Near this area' : 'Nearby') : undefined), scroller(div('maps-group', ...body), div('maps-group maps-gap', fullRow()))];
  }

  function action(g: string, text: string, run: () => void, o: { key: string; main?: boolean; off?: boolean; label?: string }) {
    return ui.tap(div(`maps-act${o.main ? ' maps-main' : ''}`, icon(g), div('maps-act-text', text)), run, { key: o.key, disabled: o.off, autofocus: o.main, label: o.label ?? text });
  }

  function placeView(s: Spot): Child[] {
    const t = plan(s), { what, where } = describe(s), st = openNow(s), why = safe(() => hud.travelBlock(), '');
    const about = safe<Details>(() => details(hud.ctx.data, s, P.businessOf(s)), { note: '', offerings: [] }), note = about.note;
    const open = safe(() => hours(s.hours || about.hours), [] as string[]);
    const here = t.m < 25;
    const facts: Child[] = [];
    const fact = (k: string, v: Child) => facts.push(div('maps-fact', div('maps-fact-k', k), div('maps-fact-v', v)));
    if (!here) fact(t.mode === 'drive' ? 'Drive' : 'On foot', eta(t.m, t.mode));
    fact('Distance', here ? 'You’re here' : fmt(t.m));
    if (st) fact('Hours', state(st, false));
    else if (open.length) fact('Hours', open[0]);
    const more: Child[] = [];
    if (st?.rest) more.push(div('maps-when', icon('clock'), st.rest));
    if (note) more.push(div('maps-note', note));
    const offers = about.offerings.filter((o) => o.length <= 26).slice(0, 4);
    if (offers.length) more.push(div('maps-chips', ...offers.map((o) => div('maps-chip', o))));
    const inside = s.detail.includes(' · in ');
    const addr = inside ? shortAddress(s.building?.address) : '';
    if (addr) more.push(div('maps-group', div('maps-detail', div('maps-fact-k', 'Address'), div('maps-detail-v', addr))));
    return [
      head(s.name, [what || 'Place', inside ? `in ${where}` : where].filter(Boolean).join(' · ')),
      div('maps-acts',
        action('turn', routed(s) ? 'View Route' : 'Directions', () => directions(s), { key: 'dir', main: true }),
        action(s.home ? 'home' : 'bolt', s.home ? 'Go Home' : 'Travel', () => travel(s), { key: 'travel', off: !!why, label: 'Fast travel' }),
        action('expand', 'Full Map', () => fullMap(s), { key: 'full', label: 'Open full map' })),
      scroller(why ? div('maps-why', `Fast travel unavailable: ${why.toLowerCase()}`) : null, div('maps-facts', ...facts), ...more),
    ];
  }

  function goView(s: Spot): Child[] {
    const t = plan(s), on = routed(s);
    return [
      head('Directions'),
      div('maps-group maps-legs',
        div('maps-leg', div('maps-leg-me'), div('maps-leg-text', 'My Location')),
        div('maps-leg', round(look(s).glyph, look(s).color, 'maps-tiny'), div('maps-leg-text', s.name))),
      div('maps-group maps-gap', ui.tap(div('maps-trip',
        div('maps-trip-main', div('maps-trip-time', eta(t.m, t.mode)), div('maps-row-sub', fmt(t.m)),
          div('maps-trip-mode', icon(t.mode === 'drive' ? 'car' : 'walk'), t.direct && t.m > 40 ? 'Straight line, no path found' : t.mode === 'drive' ? 'Fastest drive' : 'Fastest way on foot')),
        div('maps-go', on ? 'Resume' : 'GO')), () => start(s), { key: 'go', autofocus: true, label: 'Go' })),
      div('maps-pair',
        on ? ui.tap(div('maps-soft maps-danger', 'End Route'), end, { key: 'end' }) : null,
        ui.tap(div('maps-soft', icon('expand'), 'Open full map'), () => fullMap(s), { key: 'full' })),
    ];
  }

  function hints(): KeyHint[] {
    const z: KeyHint = { keys: ['+', '−'], pad: ['RT', 'LT'], label: 'Zoom' }, b: KeyHint = { keys: '⌫', label: 'Back' };
    switch (screen.at) {
      case 'browse': return [{ keys: 'Enter', label: 'Select' }, { keys: 'E', pad: ['X'], label: 'Full map' }, z, b];
      case 'results': return [{ keys: 'Enter', label: 'Select' }, { keys: 'E', pad: ['X'], label: 'Directions' }, { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Category' }, b];
      case 'place': return [{ keys: 'Enter', label: 'Select' }, { keys: 'E', pad: ['X'], label: 'Start route' }, z, b];
      case 'go': return [{ keys: 'Enter', label: 'Go' }, z, b];
      default: { const never: never = screen; return never; }
    }
  }

  const byKey = (k: string) => [...sheet.querySelectorAll<HTMLElement>('[data-key]')].find((e) => e.dataset.key === k);
  const focusedSpot = () => {
    const k = page?.focused?.dataset.key;
    return screen.at === 'results' && k?.startsWith('r:') ? screen.list.find((r) => `r:${r.s.id}` === k)?.s : undefined;
  };

  function render(fresh: boolean, focusKey?: string) {
    const held = page?.focused?.dataset.key, before = sheet.offsetHeight, top = sheet.querySelector('.maps-scroll')?.scrollTop ?? 0;
    const sc = screen;
    for (const a of sheet.getAnimations?.() ?? []) a.cancel();
    const kids = sc.at === 'browse' ? browseView() : sc.at === 'results' ? resultsView(sc) : sc.at === 'place' ? placeView(sc.s) : goView(sc.s);
    const short = sc.at === 'results' && sc.list.length < 4, grows = (sc.at === 'results' && !short) || sc.at === 'place';
    const grip = div(`maps-grip${grows ? ' maps-grip-on' : ''}`, ui.el('i'));
    if (grows) press(grip, () => { tall = !tall; for (const a of sheet.getAnimations?.() ?? []) a.cancel(); sheet.classList.toggle('maps-tall', tall); tallness = sheet.offsetHeight; aim(); }, 'Resize');
    const body = div('maps-body', ...kids);
    sheet.dataset.at = sc.at;
    sheet.classList.toggle('maps-short', short);
    sheet.classList.toggle('maps-tall', tall);
    sheet.replaceChildren(grip, body);
    if (!fresh) { const l = sheet.querySelector('.maps-scroll'); if (l) l.scrollTop = top; }
    if (!page) return;
    page.setHints(hints());
    const want = (focusKey && byKey(focusKey)) || (!fresh && held && byKey(held)) || sheet.querySelector<HTMLElement>('[data-autofocus]') || sheet.querySelector<HTMLElement>('.maps-row[data-tap]') || sheet.querySelector<HTMLElement>('[data-tap]');
    if (want && page.visible) page.focus(want);
    tallness = sheet.offsetHeight;
    if (fresh && before && root.isConnected) {
      const after = tallness;
      if (Math.abs(after - before) > 4) anim(sheet, [{ height: `${before}px` }, { height: `${after}px` }], 340);
      anim(body, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 260);
    }
  }

  const q = app.params ?? {}, cat = catOf(q.cat);
  if (cat) screen = { at: 'results', cat: cat.id, list: find(cat.id, hud.me()), from: hud.me() };
  else if (typeof q.place === 'string') { const s = P.spots.find((o) => o.id === q.place) ?? homes().find((o) => o.id === q.place || o.home?.id === q.place); if (s) screen = { at: 'place', s, back: screen }; }
  else if (isXZ([q.x, q.z])) screen = { at: 'place', s: spotAt([q.x as number, q.z as number], typeof q.name === 'string' ? q.name : ''), back: screen };
  let with0 = S.activities?.objective?.company ?? '';
  render(true);

  let wait = 0, sig = '', last: XZ = hud.me(), watched: HTMLElement | null = null;
  const navSig = () => `${hud.nav.target ?? ''}|${hud.goal?.target ?? ''}`;
  sig = navSig();

  return {
    title: 'Maps', style: 'full', className: 'maps-page',
    build(p) { page = p; p.setHints(hints()); return root; },
    onShow(p) {
      page = p;
      if (with0 !== (S.activities?.objective?.company ?? '')) { with0 = S.activities?.objective?.company ?? ''; sig = ''; }
      if (navSig() !== sig) { sig = navSig(); render(false); }
      for (const a of sheet.getAnimations?.() ?? []) a.cancel();
      tallness = sheet.offsetHeight;
      aim(true);
      if (!p.focused || !sheet.contains(p.focused)) { const f = sheet.querySelector<HTMLElement>('[data-autofocus]') || sheet.querySelector<HTMLElement>('.maps-row[data-tap]') || sheet.querySelector<HTMLElement>('[data-tap]'); if (f) p.focus(f); }
    },
    onBack: () => back(),
    frame(dt, p) {
      if (with0 !== (S.activities?.objective?.company ?? '')) { with0 = S.activities?.objective?.company ?? ''; sig = ''; }
      if (p.focused !== watched) {
        watched = p.focused;
        if (screen.at === 'results') {
          const f = root.closest('.ph-keys') ? focusedSpot() : undefined;
          if (f !== focus) {
            focus = f;
            const o: Partial<Spec> = { pins: resultPins(screen.list, map.aim.k, focus) };
            if (f) {
              const v = map.aim, x = v.ox + (f.at[0] - v.cx) * v.k, y = v.oy + (f.at[1] - v.cz) * v.k;
              if (x < 20 || x > W() - 20 || y < TOP + 30 || y > H() - cover() - 10) o.center = f.at;
            }
            map.change(o);
          }
        }
      }
      if ((wait -= dt) > 0) return;
      wait = 0.5;
      const me = hud.me(), now = navSig();
      if (now !== sig) { sig = now; if (screen.at === 'browse') { render(false); map.change(content()); } return; }
      if (screen.at === 'browse' && (hud.nav.target || hud.goal?.target) && dist(me, last) > 8) { last = me; map.change(content()); }
    },
    control(c: Control | null, e) {
      switch (c) {
        case 'zoomIn': zoomBy(0.7); return true;
        case 'zoomOut': zoomBy(1 / 0.7); return true;
        case 'alt2': if (!e.repeat) recenter(); return true;
        case 'alt': {
          if (e.repeat) return true;
          if (screen.at === 'browse') fullMap();
          else if (screen.at === 'results') { const s = focusedSpot(); if (s) directions(s); }
          else start(screen.s);
          return true;
        }
        case 'prev': case 'next': {
          if (screen.at !== 'results') return false;
          if (!e.repeat) { const i = CATS.findIndex((k) => screen.at === 'results' && k.id === screen.cat); browse(CATS[(i + (c === 'next' ? 1 : CATS.length - 1)) % CATS.length].id); }
          return true;
        }
        default: return false;
      }
    },
  };
}
