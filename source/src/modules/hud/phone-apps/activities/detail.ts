import type { XZ } from '../../../../core/data.ts';
import type { ActivityInfo } from '../../../activities/api.ts';
import { activityKind } from '../../catalog.ts';
import { device, say } from '../../dom.ts';
import { padFor } from '../../pad.ts';
import { onDemand } from '../../places.ts';
import type { Child, KeyHint, LiveMap, MapSpec, Page, PageSpec } from '../../phone-os/api.ts';
import { dist, isXZ, money, timer } from '../../util.ts';
import { garageHint } from '../common.ts';
import { medalArt } from './art.ts';
import { about, engaged, titles, FAR, find, lookOf, medal, plan, runKey, type Act, type ActId, type Plan } from './model.ts';
import { ACCENT, actsNow, badge, bar, head, HINTS, Live, medalName, readout, runButtons, tinted, type Ctx } from './view.ts';

const MAP_H = 236;
const SHORT: Partial<Record<ActId, string>> = { guide: 'Guide me', route: 'Set route', map: 'Map' };
const LOOK: Record<ActId, string> = { travel: 'bolt-fill', guide: 'route', start: 'play', route: 'nav-fill', map: 'map', resume: 'play' };

export function detailPage(c: Ctx, first: ActivityInfo): PageSpec {
  const { w, ui, app } = c, live = new Live(), id = first.id;
  let a = first, map: LiveMap | undefined, mapKey = '', mark: HTMLElement | undefined, markAt: XZ | undefined, far = w.away(a) > FAR, wait = 0, wired = false;
  const color = lookOf(a).color;
  const get = () => (a = find(w.A, id) ?? a);
  const mine = () => !!w.A?.objective && w.A.active?.id === a.id;
  const now = (): Plan => { const d = w.away(a); return plan(w.A!, a, far ? Math.max(d, FAR + 1) : Math.min(d, FAR), w.why(), w.far(d)); };

  const run = (q: Act) => {
    if (q.off) return;
    const s = w.spot(a), A = w.A!;
    switch (q.id) {
      case 'travel': app.leave(() => A.start(a.id, { travel: true })); break;
      case 'guide': case 'start': app.leave(() => A.start(a.id)); break;
      case 'route': app.leave(() => { w.hud.setWaypoint(s.at, s.name); w.hud.toast(`Route set to ${s.name}`); }); break;
      case 'map': w.hud.openMap(s); break;
      case 'resume': app.leave(); break;
      default: { const never: never = q.id; return never; }
    }
  };

  const place = () => { if (map && mark && markAt) { const [x, y] = map.project(markAt); mark.style.transform = `translate(${x}px, ${y}px)`; } };
  const view = (): MapSpec => {
    const me = w.me(), padding = { top: 80, bottom: 22, left: 8, right: 8 }, o = mine() ? w.A!.objective! : undefined;
    const base: MapSpec = { height: MAP_H, padding, color, pins: [], zones: [], path: [], route: undefined, center: undefined, span: undefined, me: true };
    if (o && isXZ(o.target)) {
      const line = [...(w.hud.goal?.line() ?? []), ...(w.hud.goal?.ahead ?? [])];
      markAt = o.target;
      return { ...base, pins: [{ at: o.target, color, size: 3 }], path: line.length > 1 ? line : [me, o.target] };
    }
    if (onDemand(a) || o) { markAt = undefined; return { ...base, center: me, span: 420, zones: [{ at: me, radius: 110, color }] }; }
    markAt = a.at;
    const d = dist(me, a.at), mode = w.hud.ctx.services.player?.mode === 'drive' || d > 700 ? 'drive' : 'walk';
    return { ...base, pins: [{ at: a.at, color, size: 3 }], route: d > 30 ? { from: me, to: a.at, mode } : undefined };
  };
  const keyOfMap = () => { const t = mine() ? w.A!.objective!.target : undefined; return `${runKey(w.A)}|${isXZ(t) ? `${Math.round(t[0] / 25)},${Math.round(t[1] / 25)}` : ''}`; };
  const syncMap = () => {
    const k = keyOfMap();
    if (!map) {
      map = ui.liveMap(view()); mapKey = k;
      mark = badge(ui, a, 34, false); mark.classList.add('activities-pin');
      map.overlay.append(mark);
      map.onView(place);
    } else if (k !== mapKey) { mapKey = k; map.update(view()); }
    mark!.hidden = !markAt;
    place();
    return map.el;
  };

  const chrome = (p: Page) => {
    const low = p.body.scrollTop > MAP_H - 110;
    p.el.classList.toggle('activities-low', low);
  };

  const fact = (label: string, value: Child, sub?: string) => ui.div('activities-fact', ui.div('activities-cap', label), ui.div('activities-val', value), sub ? ui.div('activities-sub', sub) : null);

  const build = (p: Page): Child[] => {
    live.clear(); get();
    if (!wired) { wired = true; p.body.dataset.inset = '90'; p.body.addEventListener('scroll', () => chrome(p), { passive: true }); }
    chrome(p);
    const A = w.A!, d = about(a), m = medal(a), any = onDemand(a), pl = now(), col = a.kind === 'collectibles' ? A.collectibles : undefined;
    const t = titles(a), kind = d.chapter ? `Chapter ${d.chapter.n} of ${d.chapter.of}` : t.kind, spot = any || /\b(Played|Held) (at|near|by|in|on|outside)\b/.test(d.text) ? '' : w.near(a.at);

    const facts: HTMLElement[] = [];
    if (a.reward > 0) facts.push(fact('Reward', money(a.reward), A.reputation?.payBonus ? `+${Math.round(A.reputation.payBonus * 100)}% rep bonus` : 'Cash'));
    if (any) facts.push(fact('Start', ui.glyph('locate'), 'Anywhere'));
    else facts.push(fact('Distance', live.text(ui.el('span'), () => w.far(w.away(a))), far ? 'From you' : 'Nearby'));
    if (a.bestTime) facts.push(fact('Best time', timer(a.bestTime), a.completions ? `${a.completions} ${a.completions === 1 ? 'win' : 'wins'}` : 'Personal best'));
    else if (d.best) facts.push(fact('Best', d.best, 'Score'));
    else if (d.level) facts.push(fact('Difficulty', d.level, 'Rivals'));
    else if (a.done) facts.push(fact('Status', ui.glyph('check'), a.completions && a.completions > 1 ? `${a.completions} wins` : 'Completed'));
    else if (m) facts.push(fact('Medal', medalArt(m, 18), medalName(m)));
    if (facts.length < 3 && !any && d.level && (a.bestTime || d.best)) facts.push(fact('Difficulty', d.level, 'Rivals'));

    const steps = d.chapter && ui.div('activities-steps', ...Array.from({ length: Math.min(d.chapter.of, 12) }, (_, i) => ui.el('i', i + 1 < d.chapter!.n || (i + 1 === d.chapter!.n && a.done) ? 'on' : i + 1 === d.chapter!.n ? 'now' : '')));
    const body: Child[] = [
      ui.div('activities-titlebox', badge(ui, a, 54, false), ui.div('activities-main', ui.div('activities-eyebrow', kind), ui.div('activities-title', t.title),
        d.chapter ? ui.div('activities-spot', d.chapter.series) : spot && !a.name.includes(spot) ? ui.div('activities-spot', `Near ${spot}`) : null)),
      steps ? ui.div('activities-series', steps) : null,
    ];
    if (mine()) body.push(tinted(ui.div('activities-run inset', ui.div('activities-eyebrow', ui.el('i', 'activities-pulse'), engaged(A) ? 'In progress' : 'On the way'), readout(c, live), runButtons(c, actsNow(w).filter((q) => q.id !== 'travel'))), { color: ACCENT, deep: ACCENT }));
    if (facts.length) body.push(ui.div('activities-facts', ...facts));
    if (d.text) body.push(ui.div('activities-about', say(garageHint(d.text, device.pad ? padFor('vehicle') : ''))));

    if (col?.total) body.push(ui.div('activities-panel', ui.div('activities-panelhead', ui.div('activities-name', 'Keepsakes'), ui.div('activities-aside', `${col.found} / ${col.total} found`)), bar(ui, col.found / col.total)));
    if (d.next || d.levels) body.push(ui.div('activities-panel',
      d.next ? ui.div('activities-eyebrow', `Up next · ${d.next.rank}`) : null, d.next ? ui.div('activities-next', d.next.text) : null,
      d.levels ? ui.div('activities-panelhead gap', ui.div('activities-meta', 'Levels cleared'), ui.div('activities-aside', `${d.levels.done} of ${d.levels.of}`)) : null,
      d.levels ? bar(ui, d.levels.done / Math.max(1, d.levels.of)) : null));

    if (d.ladder.length) {
      const rank = (x: string) => ['bronze', 'silver', 'gold'].indexOf(x);
      body.push(head(ui, 'Medals', m ? `Best: ${medalName(m)}` : undefined), ui.div('activities-ladder', ...d.ladder.map((r) => {
        const got = !!m && rank(r.medal) <= rank(m);
        return ui.div(`activities-rung${got ? ' got' : ''}`, medalArt(r.medal, 26, !got && !!m), ui.div('activities-val', r.goal), ui.div('activities-sub', medalName(r.medal)));
      })));
    } else if (m || d.gold) {
      body.push(ui.div('activities-panel side', medalArt(m ?? 'gold', 32), ui.div('activities-main',
        ui.div('activities-name', m ? `Best: ${medalName(m)} medal` : 'For gold'),
        d.gold ? ui.div('activities-note', m ? `For gold: ${say(d.gold)}` : say(d.gold)) : null)));
    }


    p.setHints(hints(pl));
    const toMap = pl.more.find((q) => q.id === 'map');
    const top = ui.div('activities-map', syncMap(), any && !markAt ? ui.div('activities-chip', ui.glyph('locate'), 'Starts near you') : null,
);
    if (toMap) map!.el.onclick = () => run(toMap);
    return [top, tinted(ui.div('activities-sheet', ...body), a)];
  };

  const second = (pl: Plan) => pl.more.find((q) => (q.id === 'guide' || q.id === 'route') && !q.off);
  const hints = (pl: Plan): KeyHint[] => {
    const s = second(pl), h = [...HINTS];
    if (s) h.push({ keys: 'E', pad: ['X'], label: s.id === 'guide' ? 'Guide me' : 'Set route' });
    if (pl.more.some((q) => q.id === 'map')) h.push({ keys: 'R', pad: ['Y'], label: 'Map' });
    return h;
  };

  return {
    title: first.name, style: 'bleed', className: 'activities activities-detail',
    live: () => {
      const d = w.away(get());
      if (far ? d < FAR - 10 : d > FAR + 10) far = !far;
      return `${w.facts()}|${far}|${a.done}|${a.medal ?? ''}|${a.bestTime ?? ''}|${a.completions ?? 0}|${a.reward}`;
    },
    build,
    actions: () => {
      const toMap = now().more.find((q) => q.id === 'map');
      return toMap ? ui.tap(ui.div('activities-chip right', ui.glyph('map'), toMap.label), () => run(toMap), { key: 'do:map' }) : null;
    },
    footer: () => {
      const pl = now(), q = pl.main, s = pl.more.find((x) => x.id === 'guide' || x.id === 'route');
      const note = pl.why ? ui.div('activities-why', ui.glyph(w.chased && !engaged(w.A) ? 'shield' : 'lock'), pl.why) : pl.note ? ui.div('activities-foot', pl.note) : null;
      const side = s && !(s.off && pl.why) ? ui.button({ key: `do:${s.id}`, label: s.off ? 'On the way' : SHORT[s.id], glyph: s.off ? 'check' : LOOK[s.id], kind: 'tinted', disabled: s.off, run: () => run(s) }) : null;
      side?.setAttribute('aria-label', s!.label);
      return [note, ui.div('activities-go', side, ui.button({ key: 'main', label: q.label, glyph: LOOK[q.id], disabled: q.off, autofocus: !q.off, run: () => run(now().main) }))];
    },
    frame: (dt) => { live.frame(dt); if ((wait -= dt) <= 0) { wait = 0.5; if (map && mine() && keyOfMap() !== mapKey) syncMap(); } },
    onShow: (p) => { chrome(p); if (map) syncMap(); },
    control: (k, e, p) => {
      if (k === 'up' || k === 'down') {
        const b = p.body, f = p.focused, rest = b.scrollHeight - b.clientHeight - b.scrollTop, inBody = !!f && b.contains(f);
        const inner = [...b.querySelectorAll<HTMLElement>('[data-tap]')], last = inner[inner.length - 1];
        if (k === 'down' && rest > 8 && (inBody ? f === last : !!f?.closest('.ph-footer'))) { b.scrollTop += 120; return true; }
        if (k === 'up' && !inBody && b.scrollTop > 8 && (!last || last.getBoundingClientRect().top < b.getBoundingClientRect().top + 90)) { b.scrollTop -= 120; return true; }
      }
      if (k === 'alt') { const s = second(now()); if (s && !e.repeat) run(s); return !!s; }
      if (k === 'alt2') { const s = now().more.find((q) => q.id === 'map'); if (s && !e.repeat) run(s); return !!s; }
    },
  };
}
