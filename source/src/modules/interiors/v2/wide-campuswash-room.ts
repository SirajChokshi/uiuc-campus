import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import type { PRoom } from '../plan.ts';
import { doomed } from './fill-floor.ts';
import type { Floor, Laid } from './pass.ts';
import type { RoomPurpose } from './sense-purpose.ts';
import { tenantType } from './sense-type.ts';
import { along, dist, on, type Piece, type Score, type Side } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';
import { bagShelf, bathMat, firstAid, hallBoard, lightBar, note, supplies, type Note } from './wide-campuswash-draw.ts';
import { styleFor, type Style } from './wide-campuswash-styles.ts';
import { gear, notice } from './wide-wash-gear.ts';
import { fault } from './wide-wash-restroom.ts';
import { at, by, keepPeople, Room } from './wide-wash-room.ts';
import type { Sign } from './wide-wash-signs.ts';

const NOTES: Record<string, Note[]> = { academic: ['care', 'study', 'water'], research: ['lab', 'water', 'care'], library: ['books', 'care'], union: ['study', 'care'], dorm: ['hall', 'quiet'], arts: ['show', 'care'] };

interface Dress { wash?: Sign; notes?: Note[]; art?: string[]; shelf?: boolean; baby?: boolean; supplies?: boolean; aid?: boolean; chart?: boolean }
const CALM = ['home_lake_dusk', 'home_cove', 'home_monstera', 'home_cranes'];
const DRESS: Record<Exclude<Style, 'campus'>, Dress> = {
  office: { wash: 'handwash', art: ['academic_ink_mountains', 'home_lake_dusk', 'academic_ember_abstract'], supplies: true, chart: true },
  fine: { art: ['cafe_still_life', 'academic_river_valley', 'home_cranes', 'academic_ink_mountains'] },
  dining: { wash: 'staff', art: ['cafe_still_life', 'cafe_tulips', 'cafe_sidewalk'], baby: true },
  bar: { wash: 'staff', art: ['bar_night_street', 'bar_tall_ships', 'bar_farm_sunset'] },
  shop: { wash: 'handwash', notes: ['store'], shelf: true, baby: true, chart: true },
  care: { wash: 'handwash', notes: ['flu'], baby: true, art: CALM },
  works: { wash: 'handwash', notes: ['safety'], aid: true, chart: true },
  faith: { art: ['academic_river_valley', 'academic_coneflowers', 'home_lake_dusk'], baby: true },
  home: { notes: ['residents'], art: CALM },
  sport: { wash: 'handwash', notes: ['hydrate'], shelf: true, supplies: true },
  civic: { wash: 'handwash', notes: ['civic'], baby: true, supplies: true },
};
const CAMPUS = new Set(['academic', 'research', 'library', 'union', 'dorm', 'arts']);
export const hostOf = (f: Floor, r: PRoom, p: RoomPurpose) => { const t = (r.src.tenant && f.tenant(r.src.tenant)) || p.tenant; return (t && t.category !== 'apartments' && tenantType(t)) || p.building; };

function gaps(R: Room): { s: Side; a: number; b: number }[] {
  const out: { s: Side; a: number; b: number }[] = [];
  for (const s of R.sides) {
    const taken: [number, number][] = s.glass.map(([a, b]) => [a, b]);
    for (const p of R.pieces) {
      if (p.it.h < 0.05) continue;
      const q = at(p), o = (q[0] - s.a[0]) * s.n[0] + (q[1] - s.a[1]) * s.n[1], c = Math.abs(p.n[0] * s.n[0] + p.n[1] * s.n[1]);
      const half = (c * p.k.w + (1 - c) * p.k.d) / 2, deep = (c * p.k.d + (1 - c) * p.k.w) / 2;
      if (o - deep < 0.35) taken.push([along(s, q) - half, along(s, q) + half]);
    }
    taken.sort((m, n) => m[0] - n[0]);
    let t = 0;
    for (const [a, b] of [...taken, [s.len, s.len]]) {
      if (a - t > 0.5) out.push({ s, a: t, b: Math.min(a, s.len) });
      t = Math.max(t, b);
    }
  }
  return out.filter((g) => g.b - g.a > 0.5).sort((m, n) => n.b - n.a - (m.b - m.a));
}

function fillGap(R: Room, k: Kit | null, y: number, least = 1.4): Piece | null {
  if (!k) return null;
  for (const g of gaps(R)) {
    if (g.b - g.a < Math.max(least, k.w + 0.4)) break;
    for (const o of [0, -0.4, 0.4, -0.8, 0.8]) {
      const t = (g.a + g.b) / 2 + o;
      if (t - k.w / 2 < g.a + 0.2 || t + k.w / 2 > g.b - 0.2 || spaced(R, k, y, () => 0)(g.s, t) === Infinity) continue;
      const p = R.fix(k, g.s, t, y);
      if (p) return p;
    }
  }
  return null;
}

const spaced = (R: Room, k: Kit, y: number, score: Score, pad = 0.2): Score => (s, t) => {
  const v = score(s, t);
  if (v === Infinity) return v;
  for (const p of R.pieces) {
    if (p.it.y + p.it.h < y - 0.12 || p.it.y > y + k.h + 0.12 || p.it.h < 0.05) continue;
    const q = at(p), c = Math.abs(p.n[0] * s.n[0] + p.n[1] * s.n[1]), o = (q[0] - s.a[0]) * s.n[0] + (q[1] - s.a[1]) * s.n[1];
    const half = (c * p.k.w + (1 - c) * p.k.d) / 2, deep = (c * p.k.d + (1 - c) * p.k.w) / 2;
    if (o - deep < 0.5 && Math.abs(along(s, q) - t) < half + k.w / 2 + pad) return Infinity;
  }
  return v;
};
const hang = (R: Room, k: Kit, score: Score, y: number, seed?: number) => R.wall(k, spaced(R, k, y, score), y, seed);

const within = (p: Piece | XZ, most: number): Score => { const q = Array.isArray(p) ? p : at(p); return (s, t) => { const d = dist(on(s, t), q); return d > most ? Infinity : d; }; };

function mirrors(R: Room, p: Piece) {
  const m = R.get('mirror');
  if (!m || !p.side || p.k.h > 1.3) return;
  for (let i = 0; i < p.k.n; i++) {
    const t = p.t! + ((i + 0.5) / p.k.n - 0.5) * p.k.w;
    if (!R.all('mirror').some((q) => q.side === p.side && Math.abs(q.t! - t) < 0.4)) R.fix(m, p.side, t, 1.1, p);
  }
}

function regroup(R: Room) {
  const lone = R.all('sink');
  if (lone.length < 2) return;
  const k = R.get('basin');
  if (!k) return;
  const lead = lone.slice().sort((a, b) => lone.filter((q) => q.side === b.side).length - lone.filter((q) => q.side === a.side).length)[0];
  for (const p of lone) {
    if (p === lead || p.side === lead.side || !lead.side) continue;
    const saved = R.save(), glass = R.all('mirror').filter((m) => dist(at(m), at(p)) < 0.6);
    R.remove(p, ...glass);
    const got = R.one(k, (s, t) => (dist(on(s, t), at(lead)) < 2.2 ? dist(on(s, t), at(lead)) : Infinity), { only: lead.side });
    if (got) mirrors(R, got); else R.restore(saved);
  }
}

export function lacks(R: Room, was: Item[]): string[] {
  const out: string[] = [], wrong = fault(R, was);
  if (wrong) out.push(wrong);
  if (!R.has('stall')) out.push('no stalls');
  if (!R.has('bin')) out.push('no bin');
  if (!R.has('shower') && !R.has('dryer', 'towels')) out.push('nothing to dry hands');
  for (const p of R.all('sink', 'vanity')) if (p.k.h < 1.3 && !R.all('mirror').some((m) => dist(at(m), at(p)) < 0.6 + p.k.w / 2)) { out.push('basin without mirror'); break; }
  return out;
}

export function mendRestroom(f: Floor, r: PRoom, laid: Laid, styled?: (s: Style, n: number) => void): Laid | undefined {
  const s = r.src, b = branded(r);
  if (r.kind !== 'restroom' || !f.opts.modelOf || r.area < 8 || r.area > 120 || r.h < 2.4 || r.faces || s.unit) return undefined;
  if (Array.isArray(s.furniture) || s.furnishingSet || s.space || r.look || (b && b.role !== 'keep') || curated(f.plan, r) || (s as { verified?: unknown }).verified || f.L.provenance?.status === 'verified') return undefined;
  if (laid.items.some((i) => (i as { fix?: string }).fix || (i.kind === 'custom' && !i.model && i.src !== 'urinal_screen' && i.src !== 'wash_screen'))) return undefined;
  if (!laid.items.some((i) => i.kind === 'stall')) return undefined;
  const R = new Room(f, r);
  if (!R.usable || R.purpose.vague === 'closed') return undefined;
  R.adopt(laid.items);
  if (fault(R, laid.items)) return undefined;

  const wet = R.has('shower'), men = R.has('urinal') || (/\bmen/.test(R.text) && !/women/.test(R.text)), look = R.turn % 2;
  regroup(R);
  for (const p of R.all('oldScreen')) Object.assign(p.it, { src: gear('screen').src, h: 1.15, y: 0.35 });
  const wash = R.all('sink', 'vanity'), lead = wash[0], last = wash[wash.length - 1];
  for (const p of wash) mirrors(R, p);
  if (!R.has('bin')) R.tight(() => R.one(R.get('bin'), R.near(lead)));

  for (const p of R.all('sink').slice(0, 4)) if (!R.all('soap').some((q) => dist(at(q), at(p)) < 0.7)) R.beside(p, gear('soap'), 0.08, 1.12, look);
  if (!wet) {
    const dry = R.all('dryer')[0];
    hang(R, gear('towels'), (sd, t) => { const q = on(sd, t), d = Math.min(dist(q, at(lead)), dist(q, at(last))); return d > 3 || (dry && dist(q, at(dry)) < 1) ? Infinity : d; }, 1.08, look);
  }
  for (const m of R.all('mirror')) if (m.side && r.h > 2.4) R.fix(lightBar(m.k.w * 0.8), m.side, m.t!, m.it.y + m.it.h + 0.04);

  const host = hostOf(f, r, R.purpose), style: Style = CAMPUS.has(f.use) ? 'campus' : styleFor(host);
  styled?.(style, R.turn);
  const notes = NOTES[f.use] ?? NOTES.academic, pick = (i: number) => notes[(R.turn + r.i + i) % notes.length];
  if (wet) {
    const sh = R.all('shower'), end = sh[sh.length - 1];
    if (R.area >= 16 && !R.has('bench')) R.one(R.get('bench'), (sd, t) => { const d = dist(on(sd, t), at(end)); return d > 5 ? Infinity : d + (sd.entry ? 2 : 0); });
    const bench = R.all('bench')[0];
    if (bench) { R.set(bench, 'towelStack', 0.4, 0, 0.15); R.fix(gear('hooks', 1.1), bench.side, bench.t!, 1.05); }
    if (!R.has('hooks')) hang(R, gear('hooks', 1.1), within(end, 4), 1.05);
    for (const c of wash) if (c.k.name === 'vanity' && c.k.h < 1.3) { c.k = { ...c.k, top: 0.86 }; R.set(c, 'caddy', 0.4, -0.12, 0.2); }
    for (const p of sh.slice(0, 3)) { const m = R.leave(bathMat(), ...by(p, 0, p.k.d / 2 + 0.3), 0, p.n); if (m) m.it.tint = R.turn; }
    const m = R.get('mirror');
    if (m) fillGap(R, { ...m, w: 0.6, h: 1.5 }, 0.45);
    hang(R, gear('ledge'), within(lead, 3.5), 1.2);
    if (style === 'campus') fillGap(R, hallBoard(), 1.3, 1.3) ?? hang(R, note(pick(0)), R.bare(), 1.3);
    else {
      const n: Note = host === 'greek' ? 'chapter' : host === 'hotel' ? 'guests' : style === 'sport' ? 'hydrate' : style === 'home' ? 'residents' : style === 'works' ? 'safety' : 'neighbors';
      fillGap(R, note(n), 1.3, 1.2) ?? hang(R, note(n), R.bare(), 1.3);
    }
  } else if (style !== 'campus') {
    const D = DRESS[style];
    if (D.wash) hang(R, D.wash === 'staff' ? notice('staff', 0.24) : notice('handwash', 0.42), within(lead, 3), 1.35);
    if (D.shelf) hang(R, bagShelf(), (sd, t) => { const d = dist(on(sd, t), at(last)); return d > 4 ? Infinity : d + (sd.entry ? 1 : 0); }, 1.15);
    if (D.baby && R.area >= 12) fillGap(R, gear('changing'), 0.85, 1.8);
    if (D.aid) fillGap(R, firstAid(), 1.3, 1.0);
    if (D.supplies && !men && R.area >= 12) fillGap(R, supplies(), 1.15, 1.2);
    const own: Note | undefined = host === 'veterinary' ? 'pets' : host === 'greek' ? 'chapter' : host === 'community' ? 'neighbors' : host === 'arena' || host === 'stadium' ? 'game' : D.notes?.[0];
    if (own) fillGap(R, note(own), 1.3, 1.2) ?? hang(R, note(own), R.bare(), 1.3);
    if (D.art) for (let i = 0; i < (style === 'fine' || style === 'bar' || R.area >= 24 ? 2 : 1); i++) {
      const a = R.get('art', `hd_art_${D.art[(R.turn + r.i + i) % D.art.length]}`);
      if (a) fillGap(R, { ...a, w: a.w * 0.7, h: a.h * 0.7 }, 1.4, 1.3);
    }
    if (D.chart) hang(R, notice('chart', 0.32), (sd, t) => Math.abs(dist(on(sd, t), R.entry) - 1.6), 1.3);
  } else {
    hang(R, notice('handwash', 0.42), within(lead, 3), 1.35);
    hang(R, bagShelf(), (sd, t) => { const d = dist(on(sd, t), at(last)); return d > 4 ? Infinity : d + (sd.entry ? 1 : 0); }, 1.15);
    if (R.area >= 14 && f.use !== 'dorm') fillGap(R, gear('changing'), 0.85, 1.8);
    if (!men && R.area >= 12) fillGap(R, supplies(), 1.15, 1.2);
    fillGap(R, note(pick(0)), 1.3, 1.2) ?? hang(R, note(pick(0)), R.bare(), 1.3);
    if (R.area >= 24) fillGap(R, note(pick(1)), 1.3, 2.5);
  }
  const anchor = R.all('shower')[0] ?? R.all('stall')[0];
  for (const d of [0.8, 1.1]) { const [x, z] = by(anchor, 0.2, anchor.k.d / 2 + d); if (R.clearOf(x, z, 0.4, 0.4, anchor.n) && R.drop('drain', x, z, anchor.n)) break; }

  if (lacks(R, laid.items).length) return undefined;
  const items = R.done(laid.items), before = new Set(laid.items);
  if (items.some((i) => i.solid && !before.has(i)) && doomed(f, r, items) && !doomed(f, r, laid.items)) return undefined;
  return { items, npcs: keepPeople(R, laid.npcs) };
}
