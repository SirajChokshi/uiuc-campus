import type { Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { rArea, rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { woody } from '../ornament.ts';
import { drawLeisure, timberRoof } from './leisure-draw.ts';
import { exhibit, gallery, hall } from './leisure-halls.ts';
import { listed, words } from './leisure-kit.ts';
import { chancel, cinema, overflow, playhouse, sanctuary } from './leisure-seats.ts';
import { boxing, courtPlan, gymnasium } from './leisure-sport.ts';
import { themeOf } from './leisure-themes.ts';
import type { Floor, Laid, Pass } from './pass.ts';

export type Venue = 'gym' | 'boxing' | 'cinema' | 'playhouse' | 'sanctuary' | 'overflow' | 'hall' | 'gallery' | 'exhibit' | 'chancel';

const COMMUNITY = /^(worship|community|recreation|event_venue|performing_arts)$/;
const HOME = /^(apartments|mixed_use|dorm|hotel|residence_hall)$/;
const claimed = new WeakMap<Plan, Map<number, Venue>>();
export const venueIn = (plan: Plan, r: PRoom) => claimed.get(plan)?.get(r.i);
const timbered = new WeakMap<Plan, Set<number>>();

export function venueOf(f: Floor, r: PRoom): Venue | undefined {
  const s = r.src, raw = String(s.kind ?? '').toLowerCase();
  if (s.unit || (r.look?.set && r.look.set !== 'exhibit_hall') || r.faces || Array.isArray(s.furniture) || (s.furnishingSet && s.furnishingSet !== s.kind && !(s.furnishingSet === 'sense_tables' && r.kind === 'dining')) || branded(r)) return undefined;
  if (Math.min(rw(r.inner), rd(r.inner)) < 3.2 || f.opts.local?.(r).length) return undefined;
  const text = words(r), has = listed(r), host = String(f.L.kind ?? '');
  const themed = r.kind === 'gallery' && raw !== 'observatory_dome' && host !== 'civic' && r.area >= 30 && !has.has('mannequin') && !has.has('desk') && !/photograph|crypt|columbari|study/.test(text)
    && (has.has('display_case') || has.has('exhibit_panel') || (raw === 'exhibit' && !has.has('wall_display'))) && themeOf(f, r) >= 0;
  if (themed) return 'exhibit';
  if (s.space) return r.kind === 'worship' ? 'chancel' : r.kind === 'theater' && raw === 'theater' && !HOME.test(host) && !has.has('lectern') ? 'playhouse' : undefined;
  switch (r.kind) {
    case 'gym': return sportOf(s, r.kind) || Math.min(rw(r.inner), rd(r.inner)) < 10 ? undefined : 'gym';
    case 'fitness': return /\bboxing|kickbox/.test(text) && r.area > 100 ? 'boxing' : undefined;
    case 'theater':
      if (raw === 'other') return 'cinema';
      if (raw === 'stage') return r.area >= 40 && !has.size ? 'playhouse' : undefined;
      if (raw === 'theater' && !HOME.test(host) && !has.has('lectern') && !has.has('fixed_lecture_seat') && !/movie|cinema|screening|film/.test(text)) return 'playhouse';
      if (has.has('stage') || has.has('stage_platform') || has.has('stage_curtain') || has.has('lectern')) return undefined;
      return /movie|cinema|screening|film|media|single.?screen/.test(text) || (HOME.test(host) && raw === 'theater') ? 'cinema' : undefined;
    case 'worship':
      if (has.has('prayer_rug') || has.has('torah_ark') || has.has('rug') || has.has('kitchenette') || has.has('wall_display') || /mosque|musalla|child|multi.?faith|interfaith/.test(text)) return undefined;
      return /balcony|rear of|under the balcony|overflow|narthex/.test(text) ? 'overflow' : 'sanctuary';
    case 'ballroom': case 'dining':
      if (!COMMUNITY.test(host) && f.use !== 'worship' && f.use !== 'gym') return undefined;
      if (r.area < 20 || r.area > 600 || sportOf(s, r.kind) || has.has('drum_kit') || has.has('sofa') || /story|concert|outdoor|terrace|patio/.test(text)) return undefined;
      return 'hall';
    case 'gallery':
      if (raw === 'observatory_dome' || r.area < 150 || Math.min(rw(r.inner), rd(r.inner)) < 7 || /crypt|columbari|mausoleum/.test(text) || host === 'civic' || has.has('cafe_table') || has.has('fireplace')) return undefined;
      return 'gallery';
    default: return undefined;
  }
}

const count = (l: Item[], ...k: string[]) => l.filter((i) => k.includes(i.kind)).length;
const places = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'pew' || i.kind === 'seat_row' ? Math.round(i.w / 0.6) : i.seat ? 1 : 0), 0);

function lay(f: Floor, r: PRoom, v: Venue, usual: () => Laid): Laid | undefined {
  switch (v) {
    case 'gym': {
      const was = usual().items, had = count(was, 'court'), plan = courtPlan(r.inner);
      const broken = count(was, 'hoop') < Math.max(1, had * 2) || !had || r.h < 4.2;
      if (!broken && plan.length <= had) return undefined;
      const got = gymnasium(f, r);
      return got && (broken || !count(was, 'bleachers') || count(got.items, 'bleachers')) ? got : undefined;
    }
    case 'boxing': return boxing(f, r);
    case 'cinema': return cinema(f, r);
    case 'playhouse': {
      if (r.src.kind === 'stage') return playhouse(f, r);
      const was = places(usual().items), want = r.src.space?.seats ?? r.src.capacity ?? r.area * 0.6;
      if (was >= want * 0.6) return undefined;
      const got = playhouse(f, r);
      return got && places(got.items) > was * 1.3 ? got : undefined;
    }
    case 'chancel': return chancel(f, r, usual());
    case 'exhibit': return exhibit(f, r, themeOf(f, r), usual());
    case 'overflow': return overflow(usual());
    case 'sanctuary': {
      const has = listed(r), was = places(usual().items);
      if (was >= rArea(r.inner) * 0.36 && r.area > 60) return undefined;
      const got = sanctuary(f, r, has.has('chair') && !has.has('pew'));
      return got && places(got.items) >= Math.max(was * 1.25, 2) ? got : undefined;
    }
    case 'hall': {
      const was = places(usual().items);
      if (was >= r.area / 8) return undefined;
      const got = hall(f, r);
      return got && places(got.items) >= Math.max(was * 1.5, 4) ? got : undefined;
    }
    case 'gallery': {
      const was = usual().items;
      return count(was, 'display_case') + count(was, 'statue') >= 3 ? gallery(f, r) : undefined;
    }
    default: { const never: never = v; return never; }
  }
}

export const pass: Pass = {
  plan(_s, plan) {
    for (const r of plan.rooms) if (r.kind === 'lounge' && r.src.kind === 'other' && !r.src.space && !r.src.unit && listed(r).has('projection_screen') && /single.?screen|cinema|movie|auditorium/.test(words(r))) r.kind = 'theater';
  },
  room(f, r, usual) {
    const v = venueOf(f, r);
    if (!v) return undefined;
    const got = lay(f, r, v, usual);
    if (!got) return undefined;
    let m = claimed.get(f.plan);
    if (!m) claimed.set(f.plan, (m = new Map()));
    m.set(r.i, v);
    return got;
  },
  light(f, r, tone) {
    const v = venueIn(f.plan, r);
    if (v === 'cinema') return { col: tone.col, power: Math.max(0.8, Math.min(tone.power, 0.85)) };
    if (v === 'playhouse') return { col: tone.col, power: Math.max(tone.power, r.src.space?.light === 'dim' ? 1.5 : 1.1) };
    if (v === 'sanctuary') return { col: tone.col, power: Math.max(tone.power, 1) };
  },
  finish(f, r, fin) {
    if (r.kind !== 'worship' || fin.ceil !== 'open') return undefined;
    let set = timbered.get(f.plan);
    if (!set) timbered.set(f.plan, (set = new Set()));
    set.add(r.i);
    return { ...fin, ceil: 'beam', roof: 'wood', rc: 0x9a7450, deep: false, lamp: fin.lamp ?? (r.h > 6 ? 'chandelier' : undefined) };
  },
  draw(f, stage) {
    for (const i of timbered.get(f.plan) ?? []) {
      const trim = f.plan.rooms[i].look?.trim;
      stage.M.place();
      timberRoof(stage.M, f.plan.rooms[i], trim !== undefined && woody(trim) ? trim : 0x5a3c28);
    }
    drawLeisure(stage);
  },
};
