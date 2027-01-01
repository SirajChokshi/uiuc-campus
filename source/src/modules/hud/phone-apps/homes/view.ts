import './homes.css';
import type { Home } from '../../../../core/data.ts';
import type { App } from '../../app.ts';
import type { AppHost, Glyph, KeyHint, Kit, Page, PageSpec } from '../../phone-os/api.ts';
import { aim, insetTop, scaleOf, scrollTo } from '../../phone-os/nav-scroll.ts';
import type { Spot } from '../../places.ts';
import { isXZ } from '../../util.ts';
import { homeArt } from './art.ts';
import { chores, countLine, describe, facts, favoured, HOME_USES, lightAt, sceneOf, type Chore, type HomeView } from './model.ts';

interface Entry { home: Home; spot: Spot; v: HomeView }

const G = {
  bed: 'bed',
  food: { path: 'M6 3h12v18H6zM6 10h12M9 6v1.5M9 13v3' },
  wardrobe: 'shirt',
  desk: 'book',
} satisfies Record<Chore['id'], Glyph>;

export function entries(hud: App): Entry[] {
  const { ctx } = hud, H = ctx.services.homes, list = H?.homes?.length ? H.homes : ctx.data.homes ?? [];
  const route = ctx.state.waypoint;
  const w = { me: hud.me(), current: H?.current?.id, blocked: hud.travelBlock(), route: isXZ(route) ? route : null, fmt: (m: number) => hud.fmtDist(m) };
  const out: Entry[] = [];
  for (const home of list) {
    const spot = home && hud.places.homeSpot(home);
    if (spot) out.push({ home, spot, v: describe(home, spot, w, (H?.provenance?.(home.id) ?? home.provenance)?.status) });
  }
  return out;
}

const signature = (hud: App, list: Entry[]) => `${hud.travelBlock()}|${lightAt(hud.ctx.services.env?.time ?? 12)}|${list.map(({ v }) => `${v.id}:${+v.here}${+v.routed}`).join()}`;

function actions(hud: App, app: AppHost) {
  const refuse = (why: string) => { app.phone.sound('error'); app.toast(why, 'lock'); };
  return {
    go({ spot, v }: Entry) {
      const why = v.here ? v.blocked : hud.travelBlock();
      if (why) return refuse(why);
      app.phone.haptic();
      hud.travel(spot);
    },
    route({ spot, v }: Entry) {
      if (v.here) return refuse('You are already here');
      app.leave(() => { hud.setWaypoint(spot.at, spot.name); hud.toast(`Route set to ${spot.name}`); });
    },
    map({ spot }: Entry) { hud.openMap(spot); },
  };
}

function control(ui: Kit, el: HTMLElement, run: () => void, o: { key: string; label: string; off?: boolean; auto?: boolean }) {
  if (o.off) { el.classList.add('homes-off'); el.setAttribute('aria-disabled', 'true'); }
  return ui.tap(el, run, { key: o.key, label: o.label, autofocus: o.auto });
}

const badge = (ui: Kit, v: HomeView) => ui.div(`homes-badge${v.here ? ' homes-here' : ''}`, ui.glyph(v.here ? 'home-fill' : 'nav-fill'), ui.el('span', 'homes-away', v.away));

function art(hud: App, e: Entry, w: number, h: number, above = 0, below = 0) {
  return homeArt(sceneOf(e.home, e.spot.building), lightAt(hud.ctx.services.env?.time ?? 12), w, h, above, below);
}

function tracker(hud: App, page: () => Page) {
  let wait = 0;
  return (dt: number) => {
    if ((wait -= dt) > 0) return;
    wait = 0.5;
    const root = page().el;
    for (const { v } of entries(hud)) {
      for (const el of root.querySelectorAll<HTMLElement>(`[data-home="${CSS.escape(v.id)}"] .homes-away`)) if (el.textContent !== v.away) el.textContent = v.away;
      for (const el of root.querySelectorAll<HTMLElement>(`[data-home="${CSS.escape(v.id)}"] .homes-facts`)) { const t = facts(v).join(' · '); if (el.textContent !== t) el.textContent = t; }
    }
  };
}

const BACK: KeyHint = { keys: '⌫', label: 'Back' };
const SAYS: Record<string, string> = { open: 'Details', go: 'Go home', route: 'Directions', map: 'Map' };

export function homesPage(hud: App, app: AppHost): PageSpec {
  const act = actions(hud, app);
  let page: Page, list: Entry[] = [], hinted = '';
  const hint = () => {
    const [kind = 'open', ...rest] = (page.focused?.dataset.key ?? '').split(':'), e = list.find((q) => q.v.id === rest.join(':'));
    const out: KeyHint[] = [{ keys: 'Enter', label: SAYS[kind] ?? 'Select' }];
    if (e && !e.v.here) {
      if (kind !== 'go' && !e.v.blocked) out.push({ keys: 'E', pad: ['X'], label: 'Go home' });
      if (kind !== 'route') out.push({ keys: 'R', pad: ['Y'], label: 'Directions' });
    }
    const sig = out.map((q) => q.label).join();
    if (sig !== hinted) { hinted = sig; page.setHints([...out, BACK]); }
  };
  const tick = tracker(hud, () => page);
  const focused = () => {
    const id = page?.focused?.closest<HTMLElement>('[data-home]')?.dataset.home;
    return id ? entries(hud).find((e) => e.v.id === id) : undefined;
  };
  const deep = app.params.home;
  if (typeof deep === 'string' && entries(hud).some((e) => e.v.id === deep)) app.push(detailPage(hud, app, deep));

  const card = (ui: Kit, e: Entry, tall: number, first: boolean) => {
    const { v } = e;
    const btn = (kind: string, g: Glyph, text: string, label: string, run: () => void, off = false) =>
      control(ui, ui.div(`homes-act homes-${kind}`, ui.glyph(g), text ? ui.el('span', '', text) : null), run, { key: `${kind}:${v.id}`, label: `${label}: ${v.name}`, off });
    const route = v.here ? null : btn('route', 'nav-fill', '', v.routed ? 'On route' : 'Directions', () => act.route(e));
    if (v.routed) route?.classList.add('homes-routed');
    const el = ui.div('homes-card',
      ui.div('homes-art', art(hud, e, 328, tall, 6), badge(ui, v)),
      ui.div('homes-foot',
        ui.div('homes-caption', ui.div('homes-name', v.title, v.unit ? ui.el('span', 'homes-unit', v.unit) : null), ui.div('homes-line', v.routed ? ui.el('span', 'homes-going', 'On route · ') : null, v.line)),
        v.here ? ui.div('homes-more', ui.glyph('chevron')) : btn('go', v.blocked ? 'lock' : 'bolt-fill', 'Go home', 'Go home', () => act.go(e), !!v.blocked)),
      ui.div('homes-quick', route, btn('map', 'map', '', 'Show on map', () => act.map(e))));
    el.dataset.home = v.id;
    return control(ui, el, () => app.push(detailPage(hud, app, v.id)), { key: `open:${v.id}`, label: `${v.name}, ${v.away}`, auto: first });
  };

  return {
    title: 'Home',
    className: 'homes-page homes-root',
    live: () => signature(hud, entries(hud)),
    frame(dt) { tick(dt); if (list.length) hint(); },
    build(p) {
      page = p;
      const { ui } = p;
      list = entries(hud);
      p.setTitle('Home', list.length ? countLine(list.length) : '');
      if (!list.length) { p.setHints([BACK]); return ui.empty({ glyph: 'home', title: 'No homes yet', text: 'Places of your own will show up here.' }); }
      const why = hud.travelBlock(), first = favoured(list.map((e) => e.v), hud.ctx.services.homes?.last?.id);
      const tall = list.length === 1 ? 236 : list.length === 2 ? 164 : 110;
      return [
        why ? ui.div('homes-warn', ui.glyph('lock'), ui.div('', ui.div('homes-warn-title', 'Can’t travel home right now'), ui.div('', why))) : null,
        ...list.map((e) => card(ui, e, tall, e.v.id === first)),
        ui.div('homes-uses', HOME_USES),
      ];
    },
    onShow(p) { const box = p.focused?.closest<HTMLElement>('.homes-card'); if (box) { reveal(p.body, box, false, false); hint(); } },
    control(c, e, p) {
      if (c === 'alt' || c === 'alt2') {
        const f = focused();
        if (f && !e.repeat) { app.phone.sound('tap'); if (c === 'alt') act.go(f); else act.route(f); }
        return true;
      }
      if (c !== 'up' && c !== 'down' && c !== 'left' && c !== 'right') return false;
      const at = p.focused, box = at?.closest<HTMLElement>('.homes-card');
      if (!at || !box) return false;
      const cards = [...p.body.querySelectorAll<HTMLElement>('.homes-card')], i = cards.indexOf(box);
      const stops = (b: HTMLElement) => [b, ...b.querySelectorAll<HTMLElement>('[data-tap]')];
      let to: HTMLElement | undefined;
      if (c === 'left' || c === 'right') { const s = stops(box); to = s[s.indexOf(at) + (c === 'left' ? -1 : 1)]; }
      else {
        const next = cards[i + (c === 'up' ? -1 : 1)];
        if (!next) { scrollTo(p.body, c === 'up' ? 0 : p.body.scrollHeight); return true; }
        const kind = at.dataset.key!.split(':')[0], s = stops(next);
        to = s.find((q) => q.dataset.key!.split(':')[0] === kind) ?? s[0];
        p.focus(to);
        reveal(p.body, next, c === 'up' && i === 1);
        app.phone.sound('move'); hint();
        return true;
      }
      if (to) { p.focus(to); app.phone.sound('move'); hint(); }
      return true;
    },
  };
}

function reveal(body: HTMLElement, el: HTMLElement, top: boolean, smooth = true) {
  if (top) { scrollTo(body, 0, 'y', smooth); return; }
  const a = el.getBoundingClientRect(), b = body.getBoundingClientRect(), k = scaleOf(body, b), at = aim(body);
  const y0 = (a.top - b.top) / k + body.scrollTop - insetTop(body) - 10, y1 = (a.bottom - b.top) / k + body.scrollTop + 10 - body.clientHeight;
  if (y0 < at) scrollTo(body, y0, 'y', smooth); else if (y1 > at) scrollTo(body, y1, 'y', smooth);
}

export function detailPage(hud: App, app: AppHost, id: string): PageSpec {
  const act = actions(hud, app);
  let page: Page, map: HTMLElement | undefined, mapFor = '';
  const tick = tracker(hud, () => page);
  const find = () => entries(hud).find((e) => e.v.id === id);
  const many = entries(hud).length > 1;
  const step = (d: number) => {
    const all = entries(hud), i = all.findIndex((e) => e.v.id === id);
    if (all.length < 2) return;
    app.phone.sound('toggle');
    app.replace(detailPage(hud, app, all[(i + d + all.length) % all.length].v.id));
  };

  return {
    title: find()?.v.title ?? 'Home',
    style: 'bleed',
    className: 'homes-page homes-detail',
    chrome: 'light',
    live: () => signature(hud, entries(hud)),
    frame(dt, p) {
      tick(dt);
      const low = p.body.scrollTop > 180;
      if (low !== p.el.classList.contains('homes-low')) { p.el.classList.toggle('homes-low', low); p.setChrome(low ? undefined : 'light'); }
    },
    build(p) {
      page = p;
      const { ui } = p, e = find();
      if (!e) { p.setChrome(undefined); return ui.empty({ glyph: 'home', title: 'This home is gone' }); }
      const { v } = e;
      const hints: KeyHint[] = [{ keys: 'Enter', label: 'Select' }];
      if (many) hints.push({ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Next home' });
      p.setHints([...hints, BACK]);

      const tile = (kind: string, g: Glyph, text: string, run: () => void, off = false, auto = false) =>
        control(ui, ui.div(`homes-tile homes-${kind}`, ui.glyph(g), ui.el('span', '', text)), run, { key: kind, label: text, off, auto });
      const tiles = v.here
        ? ui.div('homes-tiles', ui.div('homes-why homes-athome', ui.glyph('home-fill'), ui.div('', ui.div('homes-athome-title', 'You are home'), ui.div('', 'Make yourself comfortable'))), tile('map', 'map', 'Map', () => act.map(e), false, true))
        : ui.div('homes-tiles',
          tile('go', v.blocked ? 'lock' : 'bolt-fill', 'Go home', () => act.go(e), !!v.blocked, !v.blocked),
          tile('route', 'nav-fill', 'Directions', () => act.route(e), false, !!v.blocked),
          tile('map', 'map', 'Map', () => act.map(e)));

      const sig = `${v.here}`;
      if (!map || mapFor !== sig) {
        mapFor = sig;
        const me = hud.me(), mode = hud.ctx.services.player?.mode === 'drive' ? 'drive' : 'walk';
        const m = ui.map(v.here || v.far < 40
          ? { center: e.spot.at, span: 260, height: 150, pins: [{ at: e.spot.at, color: 'orange', glyph: 'home-fill' }] }
          : { height: 150, pins: [{ at: e.spot.at, color: 'orange', glyph: 'home-fill' }], route: { from: me, to: e.spot.at, mode }, color: 'orange' });
        map = ui.tap(ui.div('homes-preview', m, ui.div('homes-map-open', ui.glyph('expand'))), () => act.map(e), { key: 'preview', label: 'Show on map' });
      }

      const body = ui.div('homes-sheet',
        ui.div('homes-kicker', [v.unit, v.line].filter(Boolean).join(' · ')),
        ui.div('homes-title', v.title),
        v.about !== v.line ? ui.div('homes-about', v.about) : null,
        ui.div('homes-facts', facts(v).join(' · ')),
        tiles,
        v.blocked && !v.here ? ui.div('homes-why', ui.glyph('lock'), v.blocked) : null,
        ui.div('homes-head', 'At home'),
        ui.div('homes-chores', ...chores(e.home).map((c) => ui.div('homes-chore', ui.div('homes-chip', ui.glyph(G[c.id])), ui.div('', ui.div('homes-chore-title', c.title), ui.div('homes-chore-text', c.text))))),
        ui.div('homes-head', 'Location'),
        map,
      );
      const root = ui.div('homes-one', ui.div('homes-hero', art(hud, e, 360, 280, 74, 20), ui.div('homes-hero-shade')), body);
      root.dataset.home = id;
      return root;
    },
    control(c, e, p) {
      if (c === 'prev' || c === 'next') { if (!e.repeat) step(c === 'prev' ? -1 : 1); return true; }
      if (c !== 'up' && c !== 'down') return false;
      const body = p.body, at = aim(body);
      if (c === 'up' && p.focused?.classList.contains('homes-tile')) { scrollTo(body, 0); return true; }
      const preview = body.querySelector<HTMLElement>('.homes-preview');
      const tile = body.querySelector<HTMLElement>('.homes-tile:not(.homes-off)') ?? body.querySelector<HTMLElement>('.homes-tile');
      if (!preview || !tile) return false;
      const b = body.getBoundingClientRect(), k = scaleOf(body, b);
      const y = (v: number) => (v - b.top) / k + body.scrollTop;
      if (c === 'down' && p.focused !== preview) {
        const r = preview.getBoundingClientRect();
        if (y(r.top) - at > body.clientHeight - 40) { scrollTo(body, at + 140); return true; }
        p.focus(preview); app.phone.sound('move');
        return true;
      }
      if (c === 'up' && p.focused === preview) {
        if (at + insetTop(body) - y(tile.getBoundingClientRect().top) > 120) scrollTo(body, at - 140);
        else { p.focus(tile); scrollTo(body, 0); app.phone.sound('move'); }
        return true;
      }
      return false;
    },
  };
}
