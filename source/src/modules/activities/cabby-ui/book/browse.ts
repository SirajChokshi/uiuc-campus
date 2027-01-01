import type { XZ } from '../../../../core/data.ts';
import type { AppHost, KeyHint, Page, PageSpec } from '../../../hud/phone-os/api.ts';
import type { BookingPlace } from '../../cabby-core/api.ts';
import { away, GROUPS, groupsOf, inGroup, MORE, placeLook, type PlaceGroup } from './logic.ts';
import type { Parts } from './parts.ts';

type Sort = 'best' | 'near' | 'az';
const SORTS: [Sort, string][] = [['best', 'Suggested'], ['near', 'Nearest'], ['az', 'A–Z']];
const MOST = 80;

export interface BrowseAsk {
  title: string;
  prompt: string;
  from: string;
  here: XZ;
  places: BookingPlace[];
  more?(query: string): BookingPlace[];
  pick(p: BookingPlace): void;
  onMap(): void;
  valid(): boolean;
  frame(): void;
}

export function browsePage(app: AppHost, P: Parts, o: BrowseAsk): PageSpec {
  const { d } = P, ui = app.ui, fmt = app.phone.fmt;
  const groups = groupsOf(o.places);
  const chips: (PlaceGroup | 'all')[] = groups.length > 1 && o.places.length > 6 ? ['all', ...groups] : [];
  let group: PlaceGroup | 'all' = 'all', sort: Sort = 'best', shown = MOST;
  const extra = new Map<PlaceGroup, BookingPlace[]>();
  const within = (g: PlaceGroup) => {
    let m = extra.get(g);
    if (!m) { const q = MORE[g]; try { m = (q && o.more?.(q)) || []; } catch { m = []; } extra.set(g, m); }
    return inGroup(o.places, g, m);
  };

  const hints: KeyHint[] = [{ keys: 'Enter', label: 'Choose' },
    ...(chips.length ? [{ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Filter' }] : []),
    { keys: 'E', pad: ['X'], label: 'Sort' }, { keys: 'R', pad: ['Y'], label: 'Map' }, { keys: '⌫', label: 'Back' }];

  const setGroup = (g: PlaceGroup | 'all', p: Page) => {
    group = g; shown = MOST; p.refresh(); p.body.scrollTop = 0;
    const row = p.body.querySelector<HTMLElement>('.cbb-chips'), on = row?.querySelector<HTMLElement>('.cbb-on');
    if (row && on) row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  };
  const setSort = (s: Sort, p: Page) => { sort = s; shown = MOST; p.refresh(); p.body.scrollTop = 0; };
  const list = () => {
    const l = group === 'all' ? o.places : within(group);
    if (sort === 'near') return [...l].sort((a, b) => away(a.at, o.here) - away(b.at, o.here));
    if (sort === 'az') return [...l].sort((a, b) => a.name.localeCompare(b.name));
    return l;
  };

  return {
    title: o.title, style: 'bleed', className: 'cb-app cbb cbb-browse', hints,
    frame(_dt, p) { o.frame(); if (p.visible && !o.valid()) p.close(); },
    control(c, e, p) {
      if (e.repeat && (c === 'alt' || c === 'alt2' || c === 'prev' || c === 'next')) return true;
      if ((c === 'prev' || c === 'next') && chips.length) {
        app.phone.sound('toggle');
        setGroup(chips[(chips.indexOf(group) + (c === 'next' ? 1 : chips.length - 1)) % chips.length], p);
        return true;
      }
      if (c === 'alt') { app.phone.sound('toggle'); setSort(SORTS[(SORTS.findIndex(([s]) => s === sort) + 1) % SORTS.length][0], p); return true; }
      if (c === 'alt2') { app.phone.sound('tap'); o.onMap(); return true; }
      if (c === 'left' || c === 'right') queueMicrotask(() => {
        const f = p.focused, row = f?.closest<HTMLElement>('.cbb-chips');
        if (f && row) row.scrollLeft = Math.max(0, f.offsetLeft - (row.clientWidth - f.offsetWidth) / 2);
      });
    },
    build(p) {
      p.body.dataset.inset = chips.length ? '96' : '52';
      const all = list();
      const row = (q: BookingPlace, i: number) => P.place(q, fmt.dist(away(q.at, o.here)), () => o.pick(q), { autofocus: i === 0 });
      const sectioned = group === 'all' && sort === 'best' && all.length > 6;
      const saved = sectioned ? all.filter((q) => placeLook(q).group === 'saved') : [];
      const rest = saved.length ? all.filter((q) => placeLook(q).group !== 'saved') : all;
      return d('cbb-browse-in',
        d('cbb-ends',
          d('cbb-ends-rail', d('cbb-end-a'), d('cbb-end-line'), d('cbb-end-b')),
          d('cbb-ends-fields', d('cbb-field cbb-clip', o.from), d('cbb-field cbb-field-on cbb-clip', o.prompt))),
        d('cbb-list cbb-pad', P.action('map', 'Set location on map', 'Drop a waypoint, then close the map', o.onMap, { key: 'map', autofocus: !all.length })),
        all.length || chips.length ? d('cbb-filters',
          chips.length ? d('cbb-chips', ...chips.map((g) => ui.tap(d(`cbb-chip${g === group ? ' cbb-on' : ''}`, g === 'all' ? 'All' : GROUPS[g]), () => setGroup(g, p), { key: `chip:${g}` }))) : null,
          d('cbb-sorts', d('cbb-sub cbb-grow', `${all.length} ${all.length === 1 ? 'place' : 'places'}`),
            ...SORTS.map(([s, label]) => ui.tap(d(`cbb-sort${s === sort ? ' cbb-on' : ''}`, label), () => setSort(s, p), { key: `sort:${s}` })))) : null,
        saved.length ? d('cbb-group', 'Saved & recent') : null,
        saved.length ? d('cbb-list cbb-pad', ...saved.map(row)) : null,
        saved.length && rest.length ? d('cbb-group', 'Around town') : null,
        d('cbb-list cbb-pad', ...rest.slice(0, shown).map((q, i) => row(q, i + saved.length))),
        rest.length > shown ? d('cbb-pad cbb-more', P.button(`Show ${Math.min(MOST, rest.length - shown)} more`, () => {
          const at = shown; shown += MOST; p.refresh();
          const next = p.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(`place:${rest[at].id}`)}"]`);
          if (next) p.focus(next);
        }, { kind: 'gray', key: 'more' })) : null,
        all.length ? null : d('cbb-empty', ui.glyph('pin'), d('cbb-strong', 'No places to show'), d('cbb-sub', 'Pick a spot on the map instead.')));
    },
  };
}
