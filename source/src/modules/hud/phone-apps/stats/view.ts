import type { ActivityInfo, Medal } from '../../../activities/api.ts';
import type { App } from '../../app.ts';
import { activityGlyph, activityKind } from '../../catalog.ts';
import { device, say } from '../../dom.ts';
import { padFor } from '../../pad.ts';
import type { AppHost, Child, Content, Control, KeyHint, Kit, Page, PageSpec } from '../../phone-os/api.ts';
import { isXZ, money, timer } from '../../util.ts';
import { busy, garageHint } from '../common.ts';
import { medal, rings, RINGS_GLYPH } from './art.ts';
import { figure, MEDALS, medalChances, medalName, n, offered, parts, pct, replayable, signature, summarize, type Award, type Category, type Figure, type Input, type Ring, type Standing, type Summary } from './model.ts';

const TABS = [{ id: 'summary', label: 'Summary', glyph: RINGS_GLYPH }, { id: 'awards', label: 'Awards', glyph: 'medal' }, { id: 'lifetime', label: 'Lifetime', glyph: 'chart-fill' }];
const HINTS: KeyHint[] = [{ keys: 'Enter', label: 'Select' }, { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Tab' }, { keys: '⌫', label: 'Back' }];
const READ: KeyHint[] = [{ keys: '↑↓', label: 'Scroll' }, { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Tab' }, { keys: '⌫', label: 'Back' }];
const SCROLL: KeyHint[] = [{ keys: '↑↓', label: 'Scroll' }, { keys: '⌫', label: 'Back' }];

const svg = (ui: Kit, cls: string, markup: string, ...kids: Child[]) => { const e = ui.div(cls); e.innerHTML = markup; for (const k of kids) if (k instanceof Node) e.append(k); return e; };
const tint = <E extends HTMLElement>(e: E, c: string) => { e.style.setProperty('--c', c); return e; };
const bar = (ui: Kit, v: number, c?: string) => { const e = ui.div('stats-bar', ui.el('i')); e.style.setProperty('--v', String(v)); return c ? tint(e, c) : e; };
const head = (ui: Kit, title: string, aside?: Child) => ui.div('stats-head', ui.div('stats-h', title), typeof aside === 'string' ? ui.div('stats-aside', aside) : aside);
const disc = (ui: Kit, m: Medal, glyph = 'star-fill', size = 64) => { const e = svg(ui, `stats-medal stats-${m}`, medal(m), ui.glyph(glyph)); e.style.setProperty('--s', `${size}px`); return e; };
const big = (ui: Kit, v: string, cls = '') => {
  const p = parts(v);
  return ui.div(`stats-big ${cls}${p.length > 2 ? ' stats-long' : ''}`, ...p.map((t, i) => (i % 2 ? ui.el('span', 'stats-unit', t) : t)));
};

function scroll(c: Control | null, _e: unknown, page: Page) {
  if (c !== 'up' && c !== 'down') return false;
  page.body.scrollTop += c === 'down' ? 110 : -110;
  return true;
}


export function statsApp(hud: App, still: boolean) {
  const { ctx } = hud;
  const A = () => ctx.services.activities;
  const input = (): Input => ({ flags: ctx.state.flags, money: ctx.state.money, metric: !!hud.settings.metric, A: A() });
  const read = () => summarize(input());
  const live = () => signature(input());
  const play = (app: AppHost, a: ActivityInfo) => app.leave(() => A()?.start(a.id, { travel: !a.dynamic }));
  const full = (app: AppHost) => (typeof A()?.openProgress === 'function' && A()?.reputation ? () => app.leave(() => A()?.openProgress?.()) : undefined);


  const level = (ui: Kit, r: Standing) => ui.div('stats-level', r.level);
  const togo = (r: Standing) => (r.top ? `${n(r.points)} rep · Top level reached` : `${n(r.left)} rep to ${r.next?.title ?? `level ${r.level + 1}`}`);

  const repCard = (app: AppHost, r: Standing) => {
    const { ui } = app;
    return ui.tap(ui.div('ph-card stats-card stats-rep',
      ui.div('stats-rep-top', level(ui, r),
        ui.div('stats-grow1', ui.div('stats-kicker', `Level ${r.level}`), ui.div('stats-rep-title', r.title), r.bonus ? ui.div('stats-chip', `${r.bonus} pay`) : null),
        ui.glyph('chevron', 'ph-chev')),
      bar(ui, r.fill),
      ui.div('stats-rep-foot', ui.div('', togo(r)), r.top ? null : ui.div('stats-num', `${n(r.into)}/${n(r.span)}`))), () => app.push(repPage(app)), { key: 'rep' });
  };

  const repPage = (app: AppHost): PageSpec => ({
    title: 'Reputation', className: 'stats-page', live, control: scroll,
    hints: full(app) ? [{ keys: '↑↓', label: 'Scroll' }, { keys: 'Enter', label: 'Open' }, { keys: '⌫', label: 'Back' }] : SCROLL,
    build({ ui }) {
      const r = read().rep;
      if (!r) return ui.empty({ glyph: 'trophy', title: 'No reputation yet' });
      return [
        ui.div('stats-hero', level(ui, r), ui.div('stats-kicker', `Level ${r.level}`), ui.div('stats-hero-title', r.title), ui.div('stats-hero-sub', togo(r)), bar(ui, r.fill)),
        ui.div('stats-pair',
          ui.div('ph-card stats-card', ui.div('stats-label', 'Total rep'), big(ui, n(r.points))),
          ui.div('ph-card stats-card', ui.div('stats-label', 'Pay bonus'), big(ui, r.bonus || '0%'))),
        r.next ? ui.div('ph-card stats-card stats-next', ui.div('stats-kicker', `Next up · Level ${r.next.level}`), ui.div('stats-next-title', r.next.title),
          ui.div('stats-sub', [`${money(r.next.prize)} reward`, r.next.unlocks].filter(Boolean).join(' · '))) : null,
        r.ladder.length ? head(ui, 'All Levels', `${r.level} of ${r.ladder.length}`) : null,
        r.ladder.length ? ui.section(null, r.ladder.map((k) => ui.div(`ph-row ph-led stats-step stats-step-${k.state}`,
          ui.div('stats-step-n', k.state === 'past' ? ui.glyph('check') : k.level),
          ui.div('stats-grow1', ui.div('stats-row-title', k.title), k.unlocks ? ui.div('stats-sub', k.unlocks) : null),
          ui.div('stats-val', k.state === 'now' ? 'You' : k.at ? n(k.at) : '')))) : null,
        ui.div('stats-note', 'Activities, keepsakes and discoveries raise your reputation.'),
      ];
    },
    footer: ({ ui }) => { const go = full(app); return go ? ui.button({ label: 'Open Reputation & Gear', glyph: 'trophy', run: go, key: 'full' }) : null; },
  });


  const ringCard = (app: AppHost, page: Page, s: Summary, grow: boolean) => {
    const { ui } = app;
    return ui.tap(ui.div('ph-card stats-card stats-rings-card',
      svg(ui, 'stats-rings', rings(s.rings.map((r) => r.fill), grow)),
      ui.div('stats-legend', ...s.rings.map((r, i) => ui.div(`stats-r${i}`, ui.div('stats-label', r.label),
        ui.div('stats-big stats-tint', r.value, ui.el('span', 'stats-unit', `/${r.goal}`)))))), () => app.push(ringPage(app, page)), { key: 'rings' });
  };

  const ABOUT: Record<Ring['id'], string> = {
    activities: 'Different activities you have finished at least once.', keepsakes: 'Keepsakes hidden around campus.',
    discoveries: 'Campus stories, sayings and habits you have found.', medals: 'Activities where you hold a medal.', gold: 'Activities where you hold gold.',
  };

  const ringPage = (app: AppHost, root: Page): PageSpec => ({
    title: 'Activity Rings', className: 'stats-page', live,
    build({ ui }) {
      const s = read(), svc = A();
      const hunt = svc?.list?.find((a) => a?.kind === 'collectibles' && !a.done);
      const go = (r: Ring): [string, () => void] | null => {
        const has = (id: string) => { const q = app.phone.app(id); return !!q && (q.available?.() ?? true); };
        if (r.id === 'activities') return has('activities') ? ['Find an activity', () => app.phone.open('activities')] : null;
        if (r.id === 'discoveries') return has('journal') ? ['Open Journal', () => app.phone.open('journal')] : null;
        if (r.id === 'keepsakes') return hunt && !busy(hud) ? ['Start the hunt', () => app.leave(() => svc!.start(hunt.id))] : null;
        return ['See awards', () => { app.popToRoot(); root.tab = 'awards'; }];
      };
      return [
        ui.div('stats-rings-hero', svg(ui, 'stats-rings', rings(s.rings.map((r) => r.fill), false))),
        ...s.rings.map((r, i) => {
          const g = go(r), e = ui.div(`ph-card stats-card stats-ring-row stats-r${i}`,
            ui.div('stats-grow1', ui.div('stats-label', r.label), ui.div('stats-big stats-tint', r.value, ui.el('span', 'stats-unit', `/${r.goal}`)), ui.div('stats-sub', ABOUT[r.id]), g ? ui.div('stats-go', g[0]) : null),
            ui.div('stats-pct stats-tint', pct(r.fill)), g ? ui.glyph('chevron', 'ph-chev') : null);
          return g ? ui.tap(e, g[1], { key: r.id }) : e;
        }),
      ];
    },
  });


  const counts = (ui: Kit, s: Summary) => ui.div('stats-counts', ...MEDALS.map((m) =>
    ui.div(`stats-count${s.medals[m] ? '' : ' stats-zero'}`, disc(ui, m, 'star-fill', 58), ui.div('stats-count-n', s.medals[m]), ui.div('stats-sub', medalName(m)))));

  const awardSheet = (app: AppHost, w: Award): PageSpec => ({
    title: '', className: 'stats-page',
    build({ ui }) {
      const a = offered(w, A()?.list);
      const why = busy(hud), again = a && replayable(a);
      return [
        ui.div('stats-hero', disc(ui, w.medal, w.glyph, 132), ui.div(`stats-kicker stats-k-${w.medal}`, `${medalName(w.medal)} medal`), ui.div('stats-hero-title', w.name), ui.div('stats-hero-sub', w.kind)),
        ui.section(null, w.best ? ui.row({ title: 'Best time', value: w.best }) : null, ui.row({ title: 'Times won', value: w.wins })),
        again ? ui.button({ label: 'Play Again', kind: 'tinted', disabled: !!why, run: () => play(app, a) }) : null,
        again && why ? ui.div('stats-note', why) : null,
      ];
    },
  });

  const awards = (app: AppHost, page: Page, s: Summary): Content => {
    const { ui } = app, f = (page.state.f as Medal | 'all' | undefined) ?? 'all';
    if (!s.medals.total) {
      const tries = medalChances(A()?.list ?? []);
      return [ui.empty({ glyph: 'medal', title: 'No medals yet', text: 'Races, deliveries, photo challenges and sports award medals. Win one for bronze, and do better for silver or gold.' }),
        tries.length ? head(ui, 'Win Your First') : null,
        tries.length ? ui.section(null, tries.map((a) => ui.row({ key: a.id, glyph: activityGlyph(a) ?? 'medal', color: 'orange', title: a.name, subtitle: activityKind(a), run: () => app.sheet(actSheet(app, a.id)) }))) : null];
    }
    const top = ui.div('ph-card stats-card', counts(ui, s));
    const list = s.medals.list.filter((w) => f === 'all' || w.medal === f);
    return [top,
      ui.segmented<Medal | 'all'>({ options: [['all', 'All'], ['gold', 'Gold'], ['silver', 'Silver'], ['bronze', 'Bronze']], value: f, change: (v) => { page.state.f = v; page.refresh(); } }),
      list.length ? ui.div('stats-shelf', ...list.map((w) => ui.tap(ui.div('stats-award', disc(ui, w.medal, w.glyph, 72), ui.div('stats-award-name', w.name)), () => app.sheet(awardSheet(app, w)), { key: w.id })))
        : ui.div('stats-note stats-center', `No ${f} medals yet.`)];
  };


  const catRow = (app: AppHost, c: Category) => {
    const { ui } = app, col = ui.color(c.color);
    return ui.tap(ui.div('ph-row ph-led stats-row', ui.icon(c.glyph, c.color, 32),
      ui.div('stats-grow1', ui.div('stats-line', ui.div('stats-row-title', c.name), ui.div('stats-val', `${c.done}/${c.total}`)), bar(ui, c.fill, col))), () => app.push(catPage(app, c.id, c.name)), { key: c.id });
  };

  const catPage = (app: AppHost, id: string, name: string): PageSpec => ({
    title: name, className: 'stats-page', live,
    build({ ui }) {
      const s = read(), c = s.categories.find((q) => q.id === id);
      if (!c) return ui.empty({ glyph: 'flag', title: 'Nothing here right now' });
      const won = new Map(s.medals.list.filter((w) => w.a).map((w) => [w.a!.id, w]));
      return [
        ui.div('ph-card stats-card', ui.div('stats-label', 'Completed'), ui.div('stats-line stats-gap', tint(ui.div('stats-big stats-xl', c.done, ui.el('span', 'stats-unit', `/${c.total}`)), `var(--ph-${c.color}-text, ${ui.color(c.color)})`), ui.div('stats-pct', pct(c.fill))), bar(ui, c.fill, ui.color(c.color))),
        ui.section(null, c.list.map((a) => {
          const w = won.get(a.id), m = w?.medal ?? (a.medal && MEDALS.includes(a.medal) ? a.medal : undefined);
          const lead = m ? disc(ui, m, activityGlyph(a) ?? 'star-fill', 34) : ui.div(`stats-tick${a.done ? ' on' : ''}`, ui.glyph(a.done ? 'check' : activityGlyph(a) ?? c.glyph));
          const sub = [activityKind(a), a.bestTime ? `Best ${timer(a.bestTime)}` : a.done ? 'Completed' : a.reward > 0 ? money(a.reward) : ''].filter(Boolean).join(' · ');
          return ui.row({ key: a.id, lead, title: a.name, subtitle: sub, run: () => (w ? app.sheet(awardSheet(app, w)) : app.sheet(actSheet(app, a.id))) });
        })),
      ];
    },
  });

  const actSheet = (app: AppHost, id: string): PageSpec => ({
    title: '', className: 'stats-page',
    build({ ui }) {
      const a = A()?.list.find((q) => q.id === id);
      if (!a) return ui.empty({ title: 'No longer available' });
      const why = busy(hud), over = !replayable(a);
      const text = say(garageHint((a.description || '').replace(/\s*Best: \w+ medal\.\s*$/, ''), device.pad ? padFor('vehicle') : ''));
      return [
        ui.div('stats-hero', ui.icon(activityGlyph(a) ?? 'star', 'indigo', 56), ui.div('stats-hero-title', a.name), ui.div('stats-hero-sub', [activityKind(a), a.reward > 0 ? money(a.reward) : ''].filter(Boolean).join(' · ')),
          text ? ui.div('stats-desc', text) : null),
        over ? ui.div('stats-note stats-center', 'Completed') : null,
        over ? null : ui.button({ label: a.done ? 'Play Again' : 'Start', disabled: !!why, run: () => play(app, a) }),
        !over && !a.dynamic && isXZ(a.at) ? ui.button({ label: 'Show on Map', kind: 'plain', size: 'medium', block: true, run: () => app.phone.showMap(a.at, a.name) }) : null,
        !over && why ? ui.div('stats-note stats-center', why) : null,
      ];
    },
  });


  const figRow = (ui: Kit, f: Figure) => ui.row({ title: f.label, glyph: f.glyph, color: f.color,
    value: f.stars ? undefined : f.value, trail: f.stars ? ui.stars(f.stars) : undefined });

  const tile = (ui: Kit, label: string, v: string, cls: string, run: () => void, key: string) =>
    ui.tap(ui.div(`ph-card stats-card stats-tile ${cls}`, ui.div('stats-label', label), big(ui, v, 'stats-tint')), run, { key });

  const lifetime = (app: AppHost, s: Summary): Content => {
    const { ui } = app;
    return [
      ui.div('ph-card stats-card stats-total stats-r3', ui.div('stats-grow1', ui.div('stats-label', 'Time Played'), big(ui, s.played, 'stats-tint stats-xl')), ui.glyph('clock')),
      ...s.groups.filter((g) => g.id !== 'time').flatMap((g) => [head(ui, g.title), ui.section(null, g.rows.map((f) => figRow(ui, f)))]),
    ];
  };


  const summary = (app: AppHost, page: Page, s: Summary, grow: boolean): Content => {
    const { ui } = app, v = (id: string) => figure(s, id)?.value ?? '';
    const life = () => { page.tab = 'lifetime'; };
    return [
      s.rep ? repCard(app, s.rep) : null,
      s.rings.length ? head(ui, 'Activity Rings') : null,
      s.rings.length ? ringCard(app, page, s, grow) : null,
      s.medals.total ? head(ui, 'Medals', `${s.medals.total} earned`) : null,
      s.medals.total ? ui.tap(ui.div('ph-card stats-card', counts(ui, s)), () => { page.tab = 'awards'; }, { key: 'medals' }) : null,
      s.categories.length ? head(ui, 'Completion', `${s.done} of ${s.total}`) : null,
      s.categories.length ? ui.section(null, s.categories.map((c) => catRow(app, c))) : null,
      head(ui, 'Lifetime'),
      ui.div('stats-pair', tile(ui, 'On Foot', v('walked'), 'stats-r0', life, 't1'), tile(ui, 'Driven', v('driven'), 'stats-r2', life, 't2'),
        tile(ui, 'Total Wins', n(s.wins), 'stats-r1', life, 't3'), tile(ui, 'Time Played', s.played, 'stats-r3', life, 't4')),
      ui.tap(ui.div('ph-card stats-card stats-all', ui.glyph('chart'), ui.div('stats-grow1', 'All Lifetime Stats'), ui.glyph('chevron', 'ph-chev')), life, { key: 'all' }),
    ];
  };

  return (app: AppHost): PageSpec => ({
    title: 'Summary', className: 'stats-page', tabs: TABS, tab: typeof app.params.tab === 'string' ? app.params.tab : undefined, live,
    build(page) {
      const s = read(), t = TABS.find((q) => q.id === page.tab) ?? TABS[0];
      page.setTitle(t.label);
      const grow = !still && page.state.shown !== t.id;
      page.state.shown = t.id;
      const reading = t.id === 'lifetime' || (t.id === 'awards' && !s.medals.total && !medalChances(A()?.list ?? [], 1).length);
      page.state.reading = reading;
      page.setHints(reading ? READ : HINTS);
      return t.id === 'awards' ? awards(app, page, s) : t.id === 'lifetime' ? lifetime(app, s) : summary(app, page, s, grow);
    },
    control(c, e, page) {
      if (page.state.reading) return scroll(c, e, page) || (c === 'select' && !page.focused);
      if (c === 'up' && page.focused && page.focused === page.body.querySelector('[data-tap]') && page.body.scrollTop > 0) { page.body.scrollTop = 0; return true; }
      return false;
    },
  });
}
