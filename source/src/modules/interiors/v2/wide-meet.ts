import { makeRng } from '../../../core/load.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import type { Plan, PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { boardFault, teaches } from './rule-boards.ts';
import { forChildren } from './sense-boards.ts';
import { purposeOf } from './sense-purpose.ts';
import { about } from './sense-rooms.ts';
import { drawMeet } from './wide-meet-draw.ts';
import { Shelf, faultsOf, mendMeeting, mendMore, ordinary, usual } from './wide-meet-room.ts';
import { styleOf, wider } from './wide-meet-style.ts';
import type { Lane } from './wide.ts';

const PURPOSES = new Set(['meeting_room', 'boardroom', 'seminar_room', 'study_room', 'home_study']);
const OTHER = /vacant|unassigned|unfinished|for lease|for rent|leasable|storage|courtroom|moot|interrogat|recording|broadcast|control room|lactation|prayer|meditation|sensory|phone|booth|unknown|undocumented/;

const shelves = new WeakMap<Plan, Shelf>();
export const second = new WeakSet<PRoom>();
const seedOf = (f: Floor) => Math.floor(makeRng(31, `widemeet:${f.b.id}`)() * 1000);
function shelfOf(f: Floor) {
  let K = shelves.get(f.plan);
  if (!K) shelves.set(f.plan, (K = new Shelf(f, seedOf(f))));
  return K;
}

export function takes(f: Floor, r: PRoom, laid: Laid): boolean {
  const s = r.src;
  if (r.kind !== 'meeting' || !f.opts.modelOf || r.area < 8 || r.area > 140 || r.h < 2.4) return false;
  if (s.furnishingSet || s.unit || s.space || s.verified || Array.isArray(s.furniture) || r.look || r.faces || f.L.provenance?.status === 'verified') return false;
  if (OTHER.test(about(s)) || teaches(r) || forChildren(f, r) || !PURPOSES.has(purposeOf(f, r).id)) return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  return ordinary(laid.items);
}

const WIDER = new Set([...PURPOSES, 'training_room', 'study_lounge']);

export function takesMore(f: Floor, r: PRoom, laid: Laid): boolean {
  const s = r.src, sp = s.space;
  if (r.kind !== 'meeting' || !f.opts.modelOf || r.area < 8 || r.area > 320 || r.h < 2.4) return false;
  if (s.furnishingSet || s.unit || s.verified || Array.isArray(s.furniture) || r.faces || r.look?.set || f.L.provenance?.status === 'verified') return false;
  if (sp ? !sp.derived && (sp.features?.length || sp.accents?.length || sp.signs?.length || sp.furniture?.some((q) => q.asset) || sp.density === 'sparse') : !!r.look) return false;
  if (OTHER.test(about(s).replace(/room for rent/, '')) || forChildren(f, r) || !WIDER.has(purposeOf(f, r).id)) return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  return usual(laid.items) && !faultsOf(r, laid.items, true).includes('shape');
}

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  let got: Laid | undefined;
  if (takes(f, r, laid) && !faultsOf(r, laid.items).includes('shape')) {
    const K = shelfOf(f);
    got = mendMeeting(f, r, K, styleOf(f, r, K.seed), laid);
  }
  if (!got && takesMore(f, r, laid)) {
    const K = shelfOf(f), taught = teaches(r) || purposeOf(f, r).id === 'training_room';
    got = mendMore(f, r, K, wider(f, r, styleOf(f, r, K.seed), taught), laid);
    if (got && teaches(r) && boardFault(r, got.items) && !boardFault(r, laid.items)) got = undefined;
    if (got) second.add(r);
  }
  if (got) for (const i of got.items) if (i.model && i.src?.startsWith('furn_') && !laid.items.includes(i)) hold(f.plan, r.i, i.model);
  return got;
}

export const lane: Lane = { mend, after: { draw: (f, st) => { if (shelves.has(f.plan)) drawMeet(st, f.b.name || f.L.name || '', seedOf(f)); } } };
