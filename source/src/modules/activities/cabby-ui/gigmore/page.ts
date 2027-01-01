import type { XZ } from '../../../../core/data.ts';
import type { Child, KeyHint, MapSpec, Page, PageSpec } from '../../../hud/phone-os/api.ts';
import type { ActiveGig, Gig } from '../../cabby-core/api.ts';
import { GIG_BRAND } from '../kit/index.ts';
import type { GigsApp } from '../types.ts';
import { askQuit, liveParts } from './active.ts';
import { findGig, gigSig, goalText, isHere, isMissing, isSaved, medalName, needsOf, offerOf, pastOf, span, story, wasRefused, type Offer } from './model.ts';
import { cat, glide, group, MEDAL, medalChip, needGlyph, outcome, payOf, save, start, tint, tradeGlyph, whereOf } from './view.ts';

const MAP_W = 360, MAP_H = 270, MAP_TOP = 92, MAP_LOW = 46, NAV = 94;
const PIN_Y = (MAP_TOP + MAP_H - MAP_LOW) / 2;

function framing(g: GigsApp, gig: Gig, a: ActiveGig | null): MapSpec {
  const me = g.app.phone.me(), o = a?.objective;
  const to: XZ = o?.target ?? (gig.startsHere ? me : gig.at);
  const base: MapSpec = { height: MAP_H, color: GIG_BRAND };
  const near = Math.hypot(to[0] - me[0], to[1] - me[1]) < 25;
  let path: readonly XZ[] = [];
  if (!near) {
    path = o?.path && o.path.length > 1 ? o.path : [];
    if (!path.length) {
      const mode = gig.category === 'errand' && gig.distance < 500 ? 'walk' : 'drive';
      try { path = g.app.ctx.services.world?.route(me, to, mode) ?? []; } catch { path = []; }
      if (path.length < 2) path = [me, to];
    }
  }
  const pts = [me, to, ...path];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const clear = MAP_H - MAP_TOP - MAP_LOW;
  const k = near ? 0.8 : Math.min((MAP_W - 150) / Math.max(120, x1 - x0), (clear - 20) / Math.max(80, z1 - z0), 1.4);
  const shift = (MAP_TOP - MAP_LOW) / 2 / k;
  return {
    ...base, center: [(x0 + x1) / 2, (z0 + z1) / 2 - shift], span: Math.min(MAP_W, MAP_H) / k,
    path: near ? undefined : path, me: !near,
    pins: near ? [] : [{ at: to, color: GIG_BRAND, glyph: tradeGlyph(gig) }],
  };
}

function stepper() {
  let from = 0;
  return (p: Page, d: 1 | -1): boolean => {
    const b = p.body, f = p.focused, v = b.getBoundingClientRect(), k = v.height / (b.offsetHeight || 1) || 1, H = b.clientHeight;
    const end = Math.max(0, b.scrollHeight - H), at = b.scrollTop;
    const items = [...b.querySelectorAll<HTMLElement>('[data-tap]')].map((e) => { const r = e.getBoundingClientRect(); return { e, y: (r.top - v.top) / k + at, h: r.height / k }; });
    const i = items.findIndex((x) => x.e === f), pinned = !!f && i < 0 && !f.classList.contains('gm-ui-save');
    const main = p.el.querySelector<HTMLElement>('[data-autofocus]');
    const go = (x: { e: HTMLElement; y: number }) => { from = x.y; p.focus(x.e); return true; };
    if (pinned && d > 0) {
      if (from === Infinity && at >= end - 1) return true;
      from = at < 2 ? 0 : at + NAV;
    }
    if (i >= 0) from = items[i].y;
    else if (!pinned) from = 0;
    if (d > 0) {
      const next = items.find((x) => x.y > from + 1);
      if (next && next.y < at + H + 40) return go(next);
      if (at < end - 1) { glide(b, 130); from = Math.max(from, at + NAV); return true; }
      from = Infinity;
      if (main && !b.contains(main) && !pinned) p.focus(main);
      return true;
    }
    const prev = [...items].reverse().find((x) => x.y < from - 1 && x.y < at + H);
    if (prev && prev.y + prev.h > at + NAV - 40) return go(prev);
    if (at > 1) { glide(b, -130); from = Math.min(from, at + H); return true; }
    from = 0;
    const heart = p.el.querySelector<HTMLElement>('.gm-ui-save');
    if (heart) p.focus(heart);
    return true;
  };
}

export function gigPage(g: GigsApp, id: string): PageSpec {
  const { app, gigs } = g, ui = app.ui, phone = app.phone, f = phone.fmt;
  let saved = isSaved(gigs, id), leaving = false;
  let map: { key: string; el: HTMLElement } | undefined, dist: HTMLElement | undefined, wait = 0;

  const read = () => {
    const gig = findGig(gigs, id), active = gigs.active();
    return { gig, active, offer: gig ? offerOf(gig, active, phone.travelBlock(), wasRefused(gigs, id)) : null };
  };
  const sync = () => { saved = isSaved(gigs, id); };

  const toggle = (p: Page) => {
    if (!findGig(gigs, id)) return;
    const was = saved;
    saved = save(g, id);
    if (saved === was) return;
    p.refresh();
    if (saved) p.el.querySelector('.gm-ui-save')?.animate?.([{ transform: 'scale(0.8)' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
  };

  const accept = (p: Page, travel: boolean) => {
    if (leaving) return;
    const { offer } = read();
    if (!offer || (travel ? !offer.travel : offer.state !== 'open')) {
      phone.sound('error');
      app.toast(offer?.why || offer?.noTravel || 'This gig is no longer available', 'warning');
      p.refresh();
      return;
    }
    leaving = true;
    start(g, id, travel);
  };

  const fact = (value: Child, label: string, cls = '') => ui.div(`gm-ui-fact ${cls}`, ui.div('gm-ui-fact-v', value), ui.div('gm-ui-fact-l', label));

  const header = (gig: Gig, mine: ActiveGig | null) => {
    const t = mine?.objective?.target;
    const key = `${mine ? 1 : 0}:${t ? `${Math.round(t[0] / 20)},${Math.round(t[1] / 20)}` : ''}`;
    if (map?.key !== key) {
      const spec = framing(g, gig, mine);
      const pin = spec.me ? null : ui.div('gm-ui-pin', ui.div('gm-ui-pin-head', ui.glyph(tradeGlyph(gig))));
      if (pin) pin.style.top = `${PIN_Y}px`;
      map = { key, el: ui.div('gm-ui-map', ui.map(spec), pin) };
    }
    return map.el;
  };

  const body = (gig: Gig, active: ActiveGig | null, offer: Offer): Child[] => {
    const k = cat(gig.category), mine = offer.state === 'mine' ? active : null, where = whereOf(app, gig);
    const label = gig.label?.trim() || k.name, client = gig.client?.trim() ?? '', clientGender = gig.clientGender;
    const known = app.ctx.services.activities?.list?.find((x) => x.id === id);
    const past = pastOf(gig, gigs.stats(), known?.bestTime ?? 0);
    const { needs, goals } = needsOf(gig), met = needs.filter((n) => !isMissing(n)).length, { text, next } = story(gig), won = past.medal === 'gold';

    const here = isHere(gig), under = !!mine && !mine.enRoute;
    dist = here || under ? undefined : ui.el('span', '', f.dist(gig.distance));
    const facts = ui.div(`gm-ui-facts${under ? ' gm-ui-two' : ''}`,
      fact(payOf(app, gig), gig.estimate ? 'Est. pay' : 'Pay', 'gm-ui-fact-pay'),
      under ? null : fact(dist ?? 'Here', gig.startsHere ? 'Starts nearby' : here ? 'At the start' : 'To start'),
      fact(span(gig.seconds), 'Duration'));

    let now: HTMLElement | null = null;
    if (mine) {
      const l = liveParts(g, mine);
      now = ui.div('gm-ui-now', ui.div('gm-ui-now-top', ui.div('gm-ui-main', ui.div('gm-ui-live', ui.el('i', 'gm-ui-pulse'), l.status, l.prog), l.goal), l.clock),
        ui.tap(ui.div('gm-ui-now-quit', 'Quit this gig'), () => askQuit(g, mine), { key: 'gm-ui-quit' }));
      l.follow(now);
    }

    const head = ui.div('',
      ui.div('gm-ui-tags',
        tint(ui, ui.div('gm-ui-tag', ui.glyph(tradeGlyph(gig)), label), k.color),
        gig.featured && !mine ? ui.div('gm-ui-tag gm-ui-tag-hot', ui.glyph('flame'), 'Top pick') : null),
      ui.div(`gm-ui-title${gig.title.length > 30 ? ' gm-ui-long' : ''}`, gig.title),
      client ? ui.div('gm-ui-client', ui.avatar({ name: client, size: 26, ...(clientGender ? { gender: clientGender } : {}) }), ui.el('span', 'gm-ui-client-name', client)) : null);

    const place = ui.div('gm-ui-row gm-ui-place',
      ui.div('gm-ui-place-icon', ui.glyph(here ? 'locate' : 'pin')),
      ui.div('gm-ui-main', ui.div('gm-ui-row-title', gig.startsHere ? 'Starts wherever you are' : where),
        ui.div('gm-ui-row-sub', gig.startsHere ? 'Pick it up from anywhere on campus' : under ? 'Starting point' : here ? 'You’re at the start' : 'Starting point')),
      gig.startsHere ? null : ui.div('gm-ui-link', 'Map'));
    if (!gig.startsHere) ui.tap(place, () => phone.showMap(gig.at, where), { key: 'gm-ui-place', label: `Show ${where} on the map` });

    const checklist = group(ui, 'Requirements', needs.length ? ui.el('span', met === needs.length ? 'gm-ui-ok' : 'gm-ui-bad', met === needs.length ? 'All set' : `${met} of ${needs.length} met`) : null,
      ui.div('gm-ui-list', ...(needs.length ? needs.map((n) => {
        if (n.kind === 'rank') return ui.div('gm-ui-row gm-ui-need gm-ui-rank', ui.div('gm-ui-check', ui.glyph('trophy')),
          ui.div('gm-ui-main', ui.div('gm-ui-row-title', n.label), ui.div('gm-ui-row-sub', 'Your standing')));
        const no = isMissing(n); return ui.div(`gm-ui-row gm-ui-need ${no ? 'gm-ui-unmet' : ''}`,
        ui.div('gm-ui-check', ui.glyph(no ? 'close' : 'check')),
        ui.div('gm-ui-main', ui.div('gm-ui-row-title', n.label), no ? ui.div('gm-ui-row-sub', 'Not met yet') : null),
        ui.glyph(needGlyph(n.kind, n.label), 'gm-ui-need-kind')); })
        : [ui.div('gm-ui-row gm-ui-need', ui.div('gm-ui-check', ui.glyph('check')), ui.div('gm-ui-main', ui.div('gm-ui-row-title', 'Open to everyone'), ui.div('gm-ui-row-sub', 'Nothing special needed')))]),
      ...goals.map((n) => ui.div(`gm-ui-row gm-ui-need gm-ui-aim gm-ui-gold${won ? ' gm-ui-on' : ''}`,
        ui.div('gm-ui-check', ui.glyph(won ? 'check' : MEDAL)),
        ui.div('gm-ui-main', ui.div('gm-ui-aim-l', won ? 'Gold earned' : 'Gold goal'), ui.div('gm-ui-row-title', goalText(n)))))));

    const tried = past.done > 0 || past.recent.length > 0 || !!past.medal;
    const record = group(ui, 'Your record', null, tried
      ? ui.div('gm-ui-list',
        ui.div('gm-ui-record',
          past.medal ? medalChip(ui, past.medal, `${medalName(past.medal)} medal`) : null,
          ui.div('gm-ui-record-figs',
            fact(String(past.done), past.done === 1 ? 'Time done' : 'Times done'),
            past.best ? fact(f.timer(past.best), 'Best time') : null,
            past.top ? fact(f.money(past.top), 'Best pay') : null)),
        ...past.recent.slice(0, 3).map((r, i) => outcome(app, r, { key: `gm-ui-past-${i}`, brief: true })))
      : ui.div('gm-ui-list', ui.div('gm-ui-row gm-ui-first', ui.div('gm-ui-first-icon', ui.glyph('trophy')),
        ui.div('gm-ui-main', ui.div('gm-ui-row-title', 'First time here'), ui.div('gm-ui-row-sub', 'Finish this gig to start your record.')))));

    const sheet = ui.div('gm-ui-sheet', head, now, facts,
      text || next ? group(ui, 'About this gig', null, text ? ui.div('gm-ui-about', text) : null,
        next || !under ? ui.div('gm-ui-list', next ? ui.div('gm-ui-row gm-ui-next', ui.div('gm-ui-place-icon', ui.glyph('flag')), ui.div('gm-ui-main', ui.div('gm-ui-row-title', next), ui.div('gm-ui-row-sub', mine ? 'This shift' : 'Up next'))) : null, under ? null : place) : null)
        : under ? null : ui.div('gm-ui-list gm-ui-alone', place),
      checklist, record);
    return [header(gig, mine), sheet];
  };

  const footer = (p: Page): Child => {
    const { gig, active, offer } = read();
    if (!gig || !offer) return null;
    const note = offer.noTravel ? ui.div('gm-ui-note', ui.glyph('info'), `Fast travel off: ${offer.noTravel}`) : null;
    const travel = offer.travel ? ui.button({ key: 'gm-ui-travel', label: 'Travel there', kind: 'tinted', glyph: 'bolt-fill', run: () => accept(p, true) }) : null;
    if (offer.state === 'mine' && active) return ui.div('gm-ui-foot', note, ui.div('gm-ui-acts', travel,
      ui.button({ key: 'gm-ui-resume', label: 'Back to gig', glyph: travel ? undefined : 'play', autofocus: true, run: () => app.leave() })));
    if (offer.state === 'blocked') return ui.div('gm-ui-foot',
      ui.div('gm-ui-blocked', ui.glyph('lock'), ui.div('gm-ui-main', ui.div('gm-ui-blocked-t', 'Can’t accept right now'), ui.div('gm-ui-blocked-why', offer.why))),
      ui.button({ key: 'gm-ui-accept', label: 'Accept', disabled: true, autofocus: true, run: () => {} }));
    const again = gig.completions > 0;
    return ui.div('gm-ui-foot',
      note,
      ui.div('gm-ui-acts', travel,
        ui.button({ key: 'gm-ui-accept', label: offer.travel ? 'Accept' : `${again ? 'Accept again' : 'Accept'} · ${payOf(app, gig)}`, autofocus: true, run: () => accept(p, false) })));
  };

  const first = findGig(gigs, id), step = stepper();
  function hints(): KeyHint[] {
    const { offer } = read();
    if (!offer) return [{ keys: '⌫', label: 'Back' }];
    return [{ keys: 'Enter', label: 'Select' }, { keys: 'E', pad: ['X'], label: saved ? 'Unsave' : 'Save' },
      ...(offer.travel ? [{ keys: 'R', pad: ['Y'], label: 'Travel there' }] : []), { keys: '⌫', label: 'Back' }];
  }
  return {
    title: first?.title ?? 'Gig', style: 'bleed', large: false, className: 'cb-app gm-ui-page',
    hints: hints(),
    live() { const { gig, offer } = read(); return gigSig(gig, offer, isSaved(gigs, id)); },
    build(p) {
      sync();
      const { gig, active, offer } = read();
      dist = undefined;
      p.el.classList.toggle('gm-ui-gone', !gig);
      p.setHints?.(hints());
      if (!gig || !offer) {
        return ui.empty({ glyph: 'briefcase', title: 'This gig is gone', text: 'Someone else may have taken it. There’s more work nearby.' },
          ui.button({ key: 'gm-ui-back', label: 'Find more work', size: 'medium', autofocus: true, run: () => app.back() }));
      }
      return body(gig, active, offer);
    },
    actions(p) {
      if (!findGig(gigs, id)) return null;
      const b = ui.iconButton(saved ? 'heart-fill' : 'heart', saved ? 'Remove from Saved' : 'Save gig', () => toggle(p), { key: 'gm-ui-save' });
      b.classList.add('gm-ui-save');
      b.classList.toggle('gm-ui-on', saved);
      b.setAttribute('aria-pressed', String(saved));
      return b;
    },
    footer,
    onShow(p) {
      if (p.state.gmWired) return;
      p.state.gmWired = true;
      const edge = () => {
        const on = p.body.scrollTop > MAP_H - NAV - 30;
        p.el.classList.toggle('gm-ui-solid', on);
      };
      p.body.addEventListener('scroll', edge, { passive: true });
      p.body.dataset.inset = String(NAV);
      edge();
    },
    frame(dt) {
      if (!dist || (wait -= dt) > 0) return;
      wait = 1;
      const gig = gigs.get(id), s = gig ? f.dist(gig.distance) : '';
      if (s && dist.textContent !== s) dist.textContent = s;
    },
    control(c, e, p) {
      if (c === 'alt') { if (!e.repeat) toggle(p); return true; }
      if (c === 'alt2') { if (read().offer?.travel) { if (!e.repeat) accept(p, true); return true; } return false; }
      return c === 'up' || c === 'down' ? step(p, c === 'down' ? 1 : -1) : false;
    },
  };
}
