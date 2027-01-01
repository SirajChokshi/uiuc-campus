import type { Flavor, XZ } from '../../../../core/data.ts';
import type { DiscoveryInfo } from '../../../activities/api.ts';
import type { App } from '../../app.ts';
import { topicStyle } from '../../flavor.ts';
import type { AppHost, Child, Control, KeyHint, Kit, Page, PageSpec } from '../../phone-os/api.ts';
import { capital, dist } from '../../util.ts';
import { cover, INK, sceneOf, variantFor } from './art.ts';
import { actsFor, away, cheer, dropCap, factsOf, far, firstTab, HERE, journalOf, laterNote, leadLine, leadText, linked, looseNote, missingNote, neighbours, paragraphs, percent, placed, placeOf, plural, signature, spotFor, START_NOTE, typeset, type Act, type Topic } from './model.ts';

export interface Source { hud: App; still: boolean; all(): readonly DiscoveryInfo[] }

const HINTS: KeyHint[] = [{ keys: 'Enter', label: 'Select' }, { keys: '⌫', label: 'Back' }];
const ink = (d: { group: string }) => INK[sceneOf(d.group)];
const mark = (group: string) => { const g = topicStyle(group)[0]; return g === 'person' && sceneOf(group) === 'other' ? 'book' : g; };

let uid = 0;
function ring(ui: Kit, v: number, size: number, ...mid: Child[]) {
  const e = ui.div('journal-ring'), id = `journal-g${uid++}`, k = Math.max(0, Math.min(1, v));
  e.style.setProperty('--s', `${size}px`);
  e.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b48cff"/><stop offset=".55" stop-color="#6f5cf0"/><stop offset="1" stop-color="#e07ad0"/></linearGradient></defs>`
    + `<circle cx="50" cy="50" r="43"/>${k > 0 ? `<circle class="on" cx="50" cy="50" r="43" pathLength="100" stroke="url(#${id})" stroke-dasharray="${Math.max(1.5, k * 100)} 100"/>` : ''}</svg>`;
  e.append(ui.div('journal-ring-mid', ...mid));
  return e;
}

function art(ui: Kit, cls: string, markup: string, ...kids: Child[]) {
  const e = ui.div(`journal-art ${cls}`);
  e.innerHTML = markup;
  for (const k of kids) if (k) e.append(k as Node);
  return e;
}

class Follow {
  private list: (() => void)[] = [];
  private wait = 0;
  clear() { this.list = []; }
  text(e: HTMLElement, f: () => string) {
    const up = () => { const t = f(); if (e.textContent !== t) e.textContent = t; };
    up(); this.list.push(up);
    return e;
  }
  frame = (dt: number) => { if ((this.wait -= dt) > 0) return; this.wait = 0.5; for (const f of this.list) f(); };
}

function readScroll(c: Control | null, p: Page, still: boolean): boolean {
  if (c !== 'down' || !p.focused?.closest('.ph-footer')) return false;
  const b = p.body, max = b.scrollHeight - b.clientHeight, goal = Number(p.state.goal) || 0;
  const at = goal > b.scrollTop && goal - b.scrollTop <= 240 ? goal : b.scrollTop, left = max - at;
  if (left < 2) return false;
  const to = left < 240 ? max : at + 160;
  p.state.goal = to;
  b.scrollTo({ top: to, behavior: still ? 'instant' : 'smooth' });
  return true;
}

export function journalApp(src: Source) {
  const { hud } = src;
  const flavor = () => (Array.isArray(hud.ctx.data.flavor) ? hud.ctx.data.flavor : []) as readonly Flavor[];
  let index: Map<string, Flavor> | undefined;
  const raw = (id: string) => (index ??= new Map(flavor().filter(Boolean).map((f) => [f.id, f]))).get(id);
  const entryArt = (d: DiscoveryInfo) => cover(d.group, d.id, variantFor(sceneOf(d.group), d.name, d.description, raw(d.id)?.months));
  const fmt = (m: number) => hud.fmtDist(m);
  const current = (d: DiscoveryInfo) => src.all().find((q) => q.id === d.id) ?? d;
  const sig = () => signature(src.all());

  const route = (app: AppHost, d: DiscoveryInfo & { at: XZ }) => app.leave(() => { hud.setWaypoint(d.at, placeOf(d)); hud.toast(`Route set to ${placeOf(d)}`); });

  const head = (ui: Kit, title: string, aside?: string) => {
    const t = ui.div('journal-h', title);
    t.setAttribute('role', 'heading'); t.setAttribute('aria-level', '2');
    return ui.div('journal-head', t, aside ? ui.div('journal-aside', aside) : null);
  };
  const note = (ui: Kit, glyph: string, text: string) => ui.div('journal-note', ui.glyph(glyph), ui.div('', text));

  function leadRow(app: AppHost, d: DiscoveryInfo & { at: XZ }, f: Follow, later = false) {
    const ui = app.ui;
    const sub = later ? [capital(d.time), d.group, d.hint && 'Inside'].filter(Boolean).join(' · ') : leadLine(d);
    const row = ui.tap(ui.div('journal-lead',
      art(ui, 'journal-thumb', entryArt(d)),
      ui.div('journal-lead-main', ui.div('journal-lead-title', placeOf(d)), ui.div('journal-lead-sub', sub)),
      f.text(ui.div('journal-dist'), () => away(far(d, hud.me()), fmt))), () => app.push(leadPage(app, d)), { key: `lead:${d.id}` });
    row.dataset.lead = d.id;
    return row;
  }

  const quickRoute = (app: AppHost, c: Control | null, repeat: boolean, p: Page) => {
    if (c !== 'alt') return false;
    const id = p.focused?.dataset.lead, d = id ? linked(src.all(), id) : undefined;
    if (!d || !placed(d)) return false;
    if (!repeat) { app.phone.sound('tap'); route(app, d); }
    return true;
  };
  const leadHints: KeyHint[] = [HINTS[0], { keys: 'E', pad: ['X'], label: 'Set route' }, HINTS[1]];

  function topicCard(app: AppHost, t: Topic, wide: boolean) {
    const ui = app.ui, done = t.found.length >= t.total;
    const bar = ui.div('journal-bar', ui.el('i'));
    bar.style.setProperty('--v', String(t.found.length / t.total));
    return ui.tap(ui.div(`journal-topic${wide ? ' wide' : ''}`,
      art(ui, 'journal-topic-art', cover(t.name), done ? ui.div('journal-done', ui.glyph('check')) : null),
      ui.div('journal-topic-body', ui.div('journal-topic-name', t.name), ui.div('journal-topic-count', `${t.found.length} of ${t.total}`), bar)),
    () => app.push(topicPage(app, t.name)), { key: `topic:${t.name}` });
  }

  function home(app: AppHost): PageSpec {
    const f = new Follow();
    const tabHint: KeyHint = { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Switch tab' };
    return {
      title: 'Journal', className: 'journal journal-home', live: sig, frame: f.frame,
      tabs: [{ id: 'finds', label: 'Journal', glyph: 'book' }, { id: 'explore', label: 'Explore', glyph: 'compass' }],
      tab: firstTab(src.all(), app.params.tab),
      control: (c, e, p) => quickRoute(app, c, e.repeat, p),
      onShow(p) {
        if (src.still || p.state.drawn) return;
        p.state.drawn = true;
        const arc = p.body.querySelector('.journal-ring circle.on');
        arc?.animate?.([{ strokeDasharray: '0 100' }, { strokeDasharray: arc.getAttribute('stroke-dasharray')! }], { duration: 700, delay: 120, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'backwards' });
      },
      build(p) {
        const ui = p.ui, j = journalOf(src.all(), hud.me());
        f.clear();
        p.setTitle(p.tab === 'explore' ? 'Explore' : 'Journal');
        if (!j.total) return ui.empty({ glyph: 'book', title: 'No journal yet', text: 'There are no stories to collect here.' });
        const all = j.topics.length + j.unseen.length;
        const summary = ui.div('journal-summary',
          ring(ui, j.found / j.total, 92, ui.div('journal-ring-n', j.found), ui.div('journal-ring-of', `of ${j.total}`)),
          ui.div('journal-summary-text',
            ui.div('journal-kicker', 'Discoveries'),
            ui.div('journal-summary-title', cheer(j.found, j.total)),
            j.found ? ui.div('journal-stats', stat(ui, `${percent(j.found, j.total)}%`, 'Found'), stat(ui, `${j.topics.length}/${all}`, 'Topics'), stat(ui, String(j.total - j.found), 'To go'))
              : ui.div('journal-summary-sub', START_NOTE)));
        summary.setAttribute('role', 'img');
        summary.setAttribute('aria-label', `${j.found} of ${j.total} discoveries found`);
        const loose = j.loose ? note(ui, 'chat', looseNote(j.loose)) : null;
        const now = j.now.filter(placed), later = j.later.filter(placed);

        if (p.tab === 'explore') {
          p.setHints(now.length || later.length ? [leadHints[0], leadHints[1], tabHint, leadHints[2]] : [tabHint, HINTS[1]]);
          const out: Child[] = [j.found ? null : summary];
          if (now.length || later.length) {
            out.push(head(ui, 'To find now'));
            out.push(ui.div('journal-list', ...(now.length ? now.map((d) => leadRow(app, d, f)) : [ui.div('journal-quiet', 'Nothing new nearby right now.')])));
          } else out.push(ui.empty({ glyph: j.found >= j.total ? 'trophy' : 'compass', title: j.found >= j.total ? 'Journal complete' : 'Nothing to look for', text: j.found >= j.total ? 'You have found every story on campus.' : 'There are no more places to search just now.' }));
          out.push(loose);
          if (later.length) out.push(head(ui, 'At another hour', laterNote(later.length)), ui.div('journal-list', ...later.map((d) => leadRow(app, d, f, true))));
          return out;
        }

        p.setHints([HINTS[0], tabHint, HINTS[1]]);
        const out: Child[] = [summary];
        if (!j.found) {
          out.push(ui.div('journal-blank', art(ui, 'journal-blank-art', cover('')), ui.div('journal-blank-title', 'Your journal is empty'),
            ui.div('journal-blank-text', 'Each story you find is kept here.'),
            now.length || later.length ? ui.button({ label: 'See what’s nearby', glyph: 'compass', size: 'medium', key: 'explore', run: () => { p.tab = 'explore'; } }) : null));
          return [...out, loose];
        }
        out.push(head(ui, 'Your finds', plural(j.found, 'entry', 'entries')));
        out.push(ui.div('journal-grid', ...j.topics.map((t, i) => topicCard(app, t, i === j.topics.length - 1 && i % 2 === 0))));
        if (now[0] || later.length) {
          const d = now[0];
          out.push(head(ui, 'Keep exploring'), ui.div('journal-list', ui.tap(ui.div('journal-lead', d ? art(ui, 'journal-thumb', entryArt(d)) : ui.div('journal-thumb journal-moon', ui.glyph('moon-fill')),
            ui.div('journal-lead-main', ui.div('journal-lead-title', d ? `${plural(now.length, 'lead')} to find now` : 'At another hour'), ui.div('journal-lead-sub', d ? `Nearest: ${placeOf(d)}` : laterNote(later.length))), ui.glyph('chevron', 'ph-chev')),
          () => { p.tab = 'explore'; }, { key: 'explore' })));
        }
        out.push(loose);
        return out;
      },
    };
  }

  function entryCard(app: AppHost, d: DiscoveryInfo) {
    const ui = app.ui, when = factsOf(d, flavor())[0];
    const where = d.place && d.place !== d.name ? d.place : '';
    const card = ui.tap(ui.div('journal-card',
      ui.div('journal-card-title', typeset(d.name)),
      ui.div('journal-card-text', typeset(d.description)),
      where || when ? ui.div('journal-card-foot',
        where ? ui.div('journal-card-meta', ui.glyph('pin'), ui.div('', where)) : null,
        when ? ui.div('journal-card-meta', ui.glyph(when.kind === 'when' ? 'calendar' : 'clock'), ui.div('', when.text)) : null) : null),
    () => app.push(entryPage(app, d)), { key: `entry:${d.id}` });
    card.style.setProperty('--ink', ink(d));
    return card;
  }

  function topicPage(app: AppHost, name: string): PageSpec {
    return {
      title: name, className: 'journal journal-titled', live: sig,
      build(p) {
        const ui = p.ui, j = journalOf(src.all(), hud.me()), t = j.topics.find((q) => q.name === name);
        if (!t) return ui.empty({ glyph: 'book', title: name, text: 'Nothing found here yet.' });
        const miss = missingNote(t);
        const bar = ui.div('journal-bar', ui.el('i'));
        bar.style.setProperty('--v', String(t.found.length / t.total));
        return [ui.div('journal-topic-head', art(ui, 'journal-banner', cover(name)), ui.div('journal-banner-title', name),
          ui.div('journal-banner-sub', bar, ui.div('', t.found.length >= t.total ? `All ${t.total} found` : `${t.found.length} of ${t.total} found`))),
        ...t.found.map((d) => entryCard(app, d)),
        miss ? note(ui, t.loose === t.total - t.found.length ? 'chat' : 'compass', miss) : null];
      },
    };
  }

  function placeActs(app: AppHost, d: DiscoveryInfo & { at: XZ }, lead: boolean) {
    const ui = app.ui, s = spotFor(d, lead), why = hud.travelBlock(), list = actsFor(d, dist(d.at, hud.me()), lead);
    const A: Record<Act, [string, string, () => void]> = {
      route: ['Directions', 'nav-fill', () => route(app, d)],
      travel: ['Fast travel', 'bolt-fill', () => hud.travel(s)],
      map: [list.length > 2 ? '' : list.length > 1 ? 'Map' : 'Show on map', 'map', () => hud.openMap(s)],
    };
    const row = ui.div(`journal-acts n${list.length}`, ...list.map((a, i) => ui.tap(ui.div(`journal-act${i === 0 && a === 'route' ? ' main' : ''}${A[a][0] ? '' : ' only'}`, ui.glyph(A[a][1]), A[a][0] ? ui.div('', A[a][0]) : null), A[a][2],
      { key: a, label: a === 'map' ? 'Show on map' : A[a][0], disabled: a === 'travel' && !!why, autofocus: i === 0 })));
    return ui.div('journal-acts-wrap', row, why && list.includes('travel') ? ui.div('journal-why', `Fast travel: ${why}`) : null);
  }

  const placeSig = (d: DiscoveryInfo) => (placed(d) ? `${far(d, hud.me()) <= HERE}:${hud.travelBlock()}` : '');

  function leadPage(app: AppHost, first: DiscoveryInfo): PageSpec {
    const f = new Follow();
    return {
      title: placeOf(first), style: 'plain', className: 'journal journal-titled journal-read', frame: f.frame,
      live: () => { const d = current(first); return `${d.found}:${d.available}:${placeSig(d)}`; },
      control: (c, _e, p) => readScroll(c, p, src.still),
      footer(p) {
        const d = current(first);
        if (d.found) return p.ui.button({ label: 'Read entry', glyph: 'book', key: 'read', autofocus: true, run: () => app.replace(entryPage(app, d)) });
        return placed(d) ? placeActs(app, d, true) : null;
      },
      build(p) {
        const ui = p.ui, d = current(first);
        f.clear();
        if (!placed(d)) return ui.empty({ glyph: 'compass', title: placeOf(d) });
        const me = hud.me(), near = dist(d.at, me) <= HERE;
        if (d.found) return [art(ui, 'journal-cover', entryArt(d)), ui.div('journal-kicker', 'Discovered'), ui.div('journal-title', typeset(d.name)),
          ui.div('journal-rule'), ui.div('journal-prose', ui.div('journal-p', 'This story is now in your journal.'))];
        const map = ui.map({ height: 200, pins: [{ at: d.at, color: '#7a5cf0', glyph: 'compass' }], color: '#7a5cf0', ...(near ? { center: d.at, span: 220 } : { route: { from: me, to: d.at, mode: 'walk' as const } }) });
        return [ui.div('journal-mapcard', map),
          ui.div('journal-kicker', ui.glyph(mark(d.group)), ui.div('', d.group)),
          ui.div('journal-title', placeOf(d)),
          ui.div('journal-where', ui.glyph('pin'), f.text(ui.div(''), () => { const m = far(d, hud.me()); return m <= HERE ? 'You are here' : `${fmt(m)} away`; })),
          ui.div('journal-lede', 'There is something to discover here.'),
          ui.div('journal-prose', ui.div('journal-p', typeset(leadText(d)))),
          ui.div('journal-facts',
            d.hint ? fact(ui, 'door', 'Where to look', 'Inside the building') : null,
            fact(ui, d.time ? hourGlyph(d.time) : 'clock', d.available ? 'Can be found now' : 'Come back later', d.time ? capital(d.time) : 'Any time of day'))];
      },
    };
  }

  function entryPage(app: AppHost, first: DiscoveryInfo, from = 0): PageSpec {
    const f = new Follow();
    let map: HTMLElement | undefined, mapKey = '', shown = false;
    const turn = (dir: -1 | 1) => {
      const n = neighbours(src.all(), current(first)), to = dir < 0 ? n.prev : n.next;
      if (!to) { app.phone.sound('error'); return; }
      app.phone.sound('toggle');
      app.replace(entryPage(app, to, dir));
    };
    return {
      title: first.name, style: 'plain', className: 'journal journal-titled journal-read', frame: f.frame,
      focus: 'none',
      footer() { const d = current(first); return placed(d) ? placeActs(app, d, false) : null; },
      live: () => placeSig(current(first)),
      onShow(p) {
        if (shown) return;
        shown = true;
        p.body.scrollTop = 0;
        const body = p.body.firstElementChild;
        if (from && body && !src.still) body.animate?.([{ opacity: 0, transform: `translateX(${from * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
      },
      control(c, e, p) {
        if (c === 'prev' || c === 'next') { if (!e.repeat) turn(c === 'prev' ? -1 : 1); return true; }
        return readScroll(c, p, src.still);
      },
      actions(p) {
        const n = neighbours(src.all(), current(first));
        p.el.classList.toggle('journal-paging', n.of > 1);
        p.setTitle(n.of > 1 ? `${n.at + 1} of ${n.of}` : first.name);
        if (n.of < 2) return null;
        return [p.ui.iconButton('chevron-left', 'Previous entry', () => turn(-1), { key: 'prev', disabled: !n.prev }), p.ui.iconButton('chevron', 'Next entry', () => turn(1), { key: 'next', disabled: !n.next })];
      },
      build(p) {
        const ui = p.ui, all = src.all(), d = all.find((q) => q.id === first.id) ?? first, n = neighbours(all, d), facts = factsOf(d, flavor());
        f.clear();
        p.setHints(n.of > 1 ? [HINTS[0], { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Entries' }, HINTS[1]] : undefined);
        const text = paragraphs(d.description), title = ui.div('journal-title', typeset(d.name));
        title.dataset.entry = d.name;
        const out: Child[] = [art(ui, 'journal-cover', entryArt(d)),
          ui.div('journal-kicker', ui.glyph(mark(d.group)), ui.div('', d.group)),
          title,
          d.place && d.place !== d.name ? ui.div('journal-where', ui.glyph('pin'), ui.div('', d.place)) : null,
          ui.div('journal-rule'),
          ui.div('journal-prose', ...text.map((t, i) => ui.div(`journal-p${i === 0 && dropCap(t) ? ' drop' : ''}`, t))),
          facts.length ? ui.div('journal-facts', ...facts.map((q) => fact(ui, q.kind === 'when' ? 'calendar' : hourGlyph(d.time), q.label, q.text))) : null];
        if (placed(d)) {
          const me = hud.me(), near = dist(d.at, me) <= HERE, key = String(near);
          if (!map || key !== mapKey) {
            mapKey = key;
            map = ui.map({ height: 150, pins: [{ at: d.at, color: ink(d), glyph: mark(d.group) }], color: '#7a5cf0', ...(near ? { center: d.at, span: 220 } : { route: { from: me, to: d.at, mode: 'walk' as const } }) });
          }
          out.push(ui.div('journal-place', ui.div('journal-mapcard', map),
            ui.div('journal-place-body', ui.div('journal-place-name', placeOf(d)),
              f.text(ui.div('journal-place-dist'), () => { const m = far(d, hud.me()); return m <= HERE ? 'You are here' : `${fmt(m)} away`; }))));
        } else out.push(ui.div('journal-ornament', ui.glyph('sparkle')));
        if (n.next) {
          const nx = n.next;
          out.push(ui.tap(ui.div('journal-next', art(ui, 'journal-thumb', entryArt(nx)),
            ui.div('journal-lead-main', ui.div('journal-next-label', `Up next · ${n.at + 2} of ${n.of}`), ui.div('journal-lead-title', typeset(nx.name))), ui.glyph('chevron', 'ph-chev')), () => turn(1), { key: 'upnext' }));
        }
        return out;
      },
    };
  }

  return (app: AppHost): PageSpec => {
    const d = linked(src.all(), app.params.entry);
    if (d) app.push(entryPage(app, d));
    return home(app);
  };
}

const stat = (ui: Kit, v: string, label: string) => ui.div('journal-stat', ui.div('journal-stat-v', v), ui.div('journal-stat-l', label));
function hourGlyph(t: string) { return /night|evening/.test(t) ? 'moon' : /dawn|sunset|morning/.test(t) ? 'sun' : 'clock'; }
function fact(ui: Kit, glyph: string, label: string, text: string) {
  return ui.div('journal-fact', ui.div('journal-fact-icon', ui.glyph(glyph)), ui.div('journal-fact-main', ui.div('journal-fact-label', label), ui.div('journal-fact-text', text)));
}
