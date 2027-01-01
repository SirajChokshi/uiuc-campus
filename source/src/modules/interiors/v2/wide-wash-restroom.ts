import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import type { Item } from '../furnish.ts';
import { along, cap, dist, on, out, type Piece, type Row, type Score, type Side } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';
import { gear, notice } from './wide-wash-gear.ts';
import { at, by, type Room } from './wide-wash-room.ts';

const LIVES = /^(house|apartments|dorm|greek|shelter|hotel)$/;
const FOOD = /^(restaurant|cafe|bar|dining_hall|grocery)$/;
const FAMILY = /^(restaurant|cafe|grocery|shop|pharmacy|library|union|museum|theater|event|worship|community|clinic|hospital|government|transit|arena|stadium|gym|strip)$/;
const NICER = /^(restaurant|cafe|bar|salon|hotel|bank|office|worship|museum|event|theater|funeral|clinic)$/;
const SINGLE = /single|individual|family|private|powder|unisex/;
const MEN = /\bmen'?s?\b|\bmale\b|gentlemen|gents|boys/;
const WOMEN = /women|female|ladies|girls/;
const ART: Record<string, string[]> = {
  bar: ['bar_jazz_stage', 'bar_tall_ships', 'bar_hops'], cafe: ['cafe_coffee_hills', 'cafe_tulips', 'cafe_citrus'], restaurant: ['cafe_citrus', 'home_cove', 'cafe_sidewalk'],
  salon: ['home_blush_abstract', 'home_monstera', 'cafe_tulips'], worship: ['home_lake_dusk', 'bar_farm_sunset'],
};
const CALM = ['home_lake_dusk', 'home_cove', 'home_monstera', 'home_cranes'];

interface Sort { wet: boolean; single: boolean; men: boolean; house: boolean; host: string;   glazed: boolean }

function sortOf(R: Room, was: Item[]): Sort {
  const { r, f, text, purpose: p } = R, host = p.building;
  const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  const nb = r.doors.map((d) => f.plan.rooms[d.a === r.i ? d.b : d.a]).filter(Boolean);
  const guest = nb.length > 0 && nb.every((q) => /^(bedroom|dorm|apartment|living)$/.test(q.kind));
  const house = host === 'house' && !r.src.tenant;
  const had = was.some((i) => i.kind === 'shower' || i.kind === 'bathtub');
  const wet = had || /shower/.test(`${text} ${listed}`) || (r.kind === 'bathroom' && !/powder/.test(text));
  const single = house || !!r.src.unit || (guest && r.area < 16) || (SINGLE.test(text) && r.area < 16) || (/accessible/.test(text) && !MEN.test(text) && !WOMEN.test(text) && r.area < 13);
  const men = (MEN.test(text) && !WOMEN.test(text)) || was.some((i) => /urinal/.test(`${i.src} ${i.model}`));
  return { wet, single, men, house, host, glazed: was.some((i) => /utility_vanity/.test(i.model ?? '')) };
}

const toilets = (R: Room) => R.count('stall', 'toilet');
const basins = (R: Room) => R.count('sink', 'vanity');

export function fault(R: Room, was: Item[] = R.items): string | undefined {
  const o = sortOf(R, was), wc = toilets(R), sinks = basins(R);
  if (!wc) return 'no toilet';
  if (!sinks) return 'no basin';
  const floor = R.standing().filter((p) => p.k.name !== 'bin');
  for (let i = 0; i < floor.length; i++) for (let j = i + 1; j < floor.length; j++) if (R.overlap(floor[i], floor[j])) return 'overlapping fixtures';
  if (R.has('stall') && R.has('toilet')) return 'open toilet beside stalls';
  if (R.count('toilet') > 1) return 'open toilets side by side';
  if (o.single) return undefined;
  if (!R.has('stall') && R.count('shower', 'bathtub') > 1) return 'open toilet among showers';
  if (!R.has('stall') && R.area >= 13) return 'one toilet in a large room';
  if (R.area >= 24 && R.short >= 2.6 && wc + R.count('urinal') < R.area / (o.wet ? 20 : 14)) return 'too few toilets';
  if (wc + R.count('urinal') > sinks * 4) return 'too few basins';
  if (o.wet && !R.has('shower', 'bathtub') && R.area >= 8) return 'no shower';
  return undefined;
}

function mirrors(R: Room, ps: Piece[]) {
  const m = R.get('mirror');
  for (const p of ps) if (p.side && p.k.h < 1.3) for (let i = 0; i < p.k.n; i++) R.fix(m, p.side, p.t! + ((i + 0.5) / p.k.n - 0.5) * p.k.w, 1.08, p);
}

function sinks(R: Room, n: number, score: Score, o: Sort): Piece[] {
  const got: Piece[] = [];
  if (o.house || (o.single && o.wet)) {
    const p = R.tight(() => R.one(R.get('homeSink'), score));
    if (p) return [p];
  }
  const long = o.wet && !o.glazed ? R.get('basins') : R.get('vanity');
  if (long && n >= 3) { const row = R.bank(long, Math.min(2, Math.floor(n / 3)), score); if (row) got.push(...row.pieces); }
  if (!got.length) { const row = R.tight(() => R.bank(R.get('basin'), Math.min(n, 3), score)); if (row) got.push(...row.pieces); }
  mirrors(R, got);
  return got;
}

function urinals(R: Room, n: number, score: Score) {
  const row = R.bank(R.get('urinal'), n, score, { gap: 0.05 });
  if (row) screens(R);
  return row;
}

function screens(R: Room) {
  const us = R.all('urinal');
  for (const a of us) for (const b of us) {
    if (a === b || !a.side || a.side !== b.side || b.t! <= a.t! || b.t! - a.t! > 1.3) continue;
    const t = (a.t! + b.t!) / 2;
    if (!R.all('screen').some((s) => s.side === a.side && Math.abs(s.t! - t) < 0.2)) R.fix(gear('screen'), a.side, t);
  }
}

function close(R: Room, sink: Piece | undefined, o: Sort) {
  const near = sink ? R.near(sink) : R.handy;
  if (!o.wet && !o.house) R.wall(R.get('dryer'), near);
  R.tight(() => R.one(R.get('bin'), near));
}

function galley(R: Room, o: Sort, stall: Kit, shower: Kit | null): boolean {
  const ends = R.sides.filter((s) => s.len >= stall.w * 0.95 && s.len <= R.short + 0.4 && R.depth(s, s.len / 2) > 4).sort((a, b) => b.far - a.far);
  const fill = (s: Side, ks: Kit[]) => {
    const sum = ks.reduce((a, k) => a + k.w, 0), k = Math.min(1.2, (s.len - 0.04) / sum);
    return k < 0.9 ? null : R.row(ks.map((q) => ({ ...q, w: q.w * k })), (_s, t) => Math.abs(t - s.len / 2), { only: s, front: 0.9 });
  };
  const rows: Row[] = [];
  for (const s of ends) {
    if (rows.length && (shower || o.men || R.long < 9)) break;
    const row = (s.len >= 1.8 && fill(s, shower ? [stall, shower] : [stall, stall])) || fill(s, [stall]);
    if (row) rows.push(row);
  }
  if (!rows.length) return false;
  const free = ends.find((s) => !rows.some((r) => r.side === s));
  if (shower && free && R.long >= 7) fill(free, free.len >= 1.8 ? [shower, shower] : [shower]);
  const lead = on(rows[0].side, rows[0].side.len / 2, stall.d), end = rows[0].side.n;
  const lengthwise = (s: Side) => Math.abs(s.n[0] * end[0] + s.n[1] * end[1]) < 0.5;
  const gap = clamp(dist(lead, R.entry) * 0.55, 2.4, 6);
  const n = o.men && !shower ? cap(R.long / 5, 1, 3) : 0;
  const got = sinks(R, cap(Math.ceil((R.count('stall') + n) / 1.5), 1, 2), (s, t) => (lengthwise(s) ? Math.abs(dist(on(s, t), R.entry) - gap) : Infinity), o);
  if (!got.length) return false;
  if (n) urinals(R, n, (s, t) => (lengthwise(s) && dist(on(s, t), R.entry) > 2.5 ? dist(on(s, t), lead) : Infinity));
  close(R, got[0], o);
  return true;
}

function relay(R: Room, o: Sort): boolean {
  const stall = R.get('stall'), shower = o.wet ? R.get('shower') : null;
  if (!o.single && stall && R.area >= 9) {
    if (R.short < 2.6) { if (galley(R, o, stall, shower)) return true; R.reset(); }
    let want = o.wet ? cap(R.area / 10, 2, 6) : cap(R.area / 5.5, 2, 10);
    const ur = o.men && !o.wet && R.area >= 13 ? cap(want * 0.6, 1, 4) : 0;
    if (ur) want = Math.max(1, want - Math.ceil(ur / 2));
    const far: Score = (s, t) => R.back(s, t) * 0.7 - Math.min(s.len, want + 1) * 0.8;
    const spot = R.tucked(stall.w * Math.min(want, 3), far, 0.4);
    const first = R.bank(stall, Math.min(want, 8), spot, { least: ur ? 1 : 2 }) ?? R.bank(stall, Math.min(want, 4), spot, { least: ur || R.area < 13 ? 1 : 2, front: 0.7 });
    if (first) {
      const n = o.wet ? cap(R.area / 9, 2, 6) : cap(Math.round((R.count('stall') + ur) / 1.5), 1, 6);
      const got = sinks(R, n, (s, t) => Math.abs(dist(on(s, t), R.entry) - clamp(R.long * 0.35, 2.2, 5)) + (s === first.side ? 2.5 : 0) + (s.entry ? 1.5 : 0), o);
      if (got.length) {
        if (shower) {
          let left = cap(R.area / 10, 1, 6);
          for (let i = 0; i < 2 && left > 0; i++) {
            const row = R.bank(shower, Math.min(left, 5), (s, t) => -dist(on(s, t), R.entry) + (s.entry ? 4 : 0), { gap: 0.03 });
            if (!row) break;
            left -= row.pieces.length;
          }
        }
        if (ur) urinals(R, ur, (s, t) => R.near(first)(s, t) + (s.entry ? 4 : 0) + Math.max(0, 3 - dist(on(s, t), R.entry)) * 2);
        const more = want - R.count('stall');
        if (more >= 2) R.bank(stall, Math.min(more, 6), R.near(first), { least: 2 });
        close(R, got[0], o);
        if (!shower || R.has('shower')) return true;
      }
    }
    R.reset();
    if (R.short >= 2.6 && R.long > 6 && galley(R, o, stall, shower)) return true;
    R.reset();
  }
  return single(R, o, shower);
}

function single(R: Room, o: Sort, shower: Kit | null): boolean {
  const wc = R.get(o.house || (o.wet && o.single) ? 'toilet' : 'wc');
  if (!wc) return false;
  const wcAt: Score = (s, t) => R.back(s, t) + Math.abs(Math.min(t, s.len - t) - 0.45) * 0.6;
  const sinkAt: Score = (s, t) => -Math.min(dist(on(s, t), R.entry), 3) + (s.entry ? 3 : 0);
  for (const ease of [1, 0.6]) for (const order of shower ? ['swt', 'wts', 'tws'] : ['wt', 'tw']) {
    R.reset();
    if (ease < 1) R.snug();
    let sink: Piece | undefined;
    const put: Record<string, () => unknown> = {
      s: () => R.one(shower, R.tucked(shower!.w, R.back, 2)), w: () => R.one(wc, wcAt),
      t: () => (sink = sinks(R, 1, sinkAt, o)[0] ?? (ease < 1 ? R.one(R.get('smallSink'), sinkAt) ?? undefined : undefined)),
    };
    if (R.eased(ease, () => [...order].every((c) => put[c]()))) { close(R, sink, o); return true; }
  }
  R.unsqueeze(); R.reset();
  return false;
}

function flank(R: Room, p: Piece, reach: number): Side | undefined {
  const q = at(p);
  return R.sides.filter((s) => Math.abs(s.n[0] * p.n[0] + s.n[1] * p.n[1]) < 0.1 && out(s, q) > 0 && out(s, q) < reach && along(s, q) > -0.2 && along(s, q) < s.len)
    .sort((a, b) => out(a, q) - out(b, q))[0];
}

function fitToilet(R: Room, wc: Piece, o: Sort, look: number) {
  const s = flank(R, wc, 0.75);
  if (s) {
    const dir = s.dir[0] * wc.n[0] + s.dir[1] * wc.n[1], t = along(s, at(wc));
    if (!o.house) R.fix({ ...gear('grab'), h: 0.06 }, s, t + dir * 0.3, 0.86);
    R.fix(gear('tissue'), s, t + dir * 0.35, 0.52, undefined, look) ?? R.fix(gear('tissue'), s, t + dir * 1.0, 0.55, undefined, look);
    if (!o.house) R.fix(gear('grab', 0.8), wc.side, wc.t! - (s.n[0] * -wc.n[1] + s.n[1] * wc.n[0] > 0 ? -0.25 : 0.25), 0.86, wc);
  } else {
    R.beside(wc, gear('tissue'), 0.12, 0.6, look);
    if (!o.house) R.fix(gear('grab', 0.8), wc.side, wc.t!, 0.9, wc);
  }
  if (!o.house && !o.wet) R.fix(gear('covers'), wc.side, wc.t!, 1.08, wc);
}

function picture(R: Room, o: Sort, over?: Piece) {
  if (R.has('art')) return;
  const list = ART[o.host] ?? CALM, k = R.get('art', `hd_art_${list[R.turn % list.length]}`);
  if (!k) return;
  const small = { ...k, w: k.w * 0.62, h: k.h * 0.62 };
  if (over?.side && R.fix(small, over.side, over.t!, 1.48, over)) return;
  R.wall(small, R.bare(), 1.3);
}

function dress(R: Room, o: Sort) {
  const look = R.turn % 2, wash = R.all('sink', 'vanity'), wet = R.all('shower', 'bathtub'), shared = R.has('stall');
  const food = FOOD.test(o.host) || /food|burger|pizza|diner|bakery|coffee|pub|taproom|chicken|sandwich|noodle|sushi/.test(R.purpose.trade ?? '');
  const family = !o.wet && !o.house && (FAMILY.test(o.host) || food || /family/.test(R.text));

  for (const p of R.all('oldScreen')) Object.assign(p.it, { src: gear('screen').src, h: 1.15, y: 0.35 });

  for (const p of wash) if (p.side && p.k.h < 1.3 && !R.all('mirror').some((m) => dist(at(m), at(p)) < 0.6 + (p.k.n > 1 ? p.k.w / 2 : 0))) mirrors(R, [p]);
  if (!R.has('bin')) R.tight(() => R.one(R.get('bin'), wash[0] ? R.near(wash[0]) : R.handy));

  const lone = wash.filter((p) => p.k.name === 'sink' && p.k.h < 1.3);
  if (!o.house) for (const p of lone.slice(0, 3)) {
    if (!p.side || R.all('soap').some((q) => dist(at(q), at(p)) < 0.75)) continue;
    R.beside(p, gear('soap'), 0.1, 1.12, look);
  }
  const lead = wash[0];
  if (!o.wet && !o.house && lead) {
    if (!R.has('dryer') || (shared && R.area >= 14)) {
      const far = wash[wash.length - 1], dry = R.all('dryer')[0];
      const spot: Score = (s, t) => { const q = on(s, t), d = dist(q, at(far)); return d > 3.2 || (dry && dist(q, at(dry)) < 1.2) ? Infinity : d; };
      R.wall(gear('towels'), spot, 1.05, look);
    }
  }
  for (const wc of R.all('toilet')) fitToilet(R, wc, o, look);

  if (family && R.area >= 5) R.wall(gear('changing'), (s, t) => (s.entry ? 3 : 0) + Math.abs(dist(on(s, t), R.entry) - 3) + (R.all('stall', 'urinal').some((p) => dist(at(p), on(s, t)) < 1.6) ? 4 : 0), 0.85);
  if (!o.house && !o.wet && lead) {
    const kind = food ? 'staff' : /clinic|hospital|school|veterin|academic|research|government|library|union|community/.test(o.host) ? 'handwash' : undefined;
    if (kind) R.wall(kind === 'staff' ? notice('staff', 0.24) : notice('handwash', 0.4), (s, t) => { const d = dist(on(s, t), at(lead)); return d > 3 ? Infinity : d; }, 1.35);
    else if (shared && R.area >= 16 && R.turn % 3 === 0) R.wall(notice('chart', 0.32), (s, t) => Math.abs(dist(on(s, t), R.entry) - 1.6), 1.3);
  }
  if (NICER.test(o.host) || (o.single && LIVES.test(o.host) && !shared)) picture(R, o, R.all('toilet')[0]);

  if (wet.length) {
    const last = wet[wet.length - 1];
    if (!R.has('towel') || shared) R.wall(gear('hooks', shared ? 1.1 : 0.75), (s, t) => { const d = dist(on(s, t), at(last)); return d > 4 ? Infinity : d; }, 1.0);
    if (shared && wet.length > 3) R.wall(gear('hooks', 1.1), (s, t) => { const d = dist(on(s, t), at(wet[0])); return d > 4 || R.all('hooks').some((h) => dist(at(h), on(s, t)) < 2.5) ? Infinity : d; }, 1.0);
    for (const c of wash) if (c.k.name === 'vanity' && c.k.h < 1.3) { c.k = { ...c.k, top: 0.86 }; R.set(c, 'caddy', (R.rnd() < 0.5 ? 0.4 : -0.4) * (c.k.w / 2.4), -0.12, 0.2); }
    if (shared && R.area >= 20 && !R.has('bench')) R.one(R.get('bench'), R.near(last));
    const b = R.all('bench')[0];
    if (b) R.set(b, 'towelStack', 0.45, 0, 0.15);
    if (lead && shared) R.wall(gear('ledge'), R.near(lead), 1.2);
  }

  if (!o.house && R.area >= 6) {
    const anchor = wet[0] ?? R.all('stall')[0] ?? lead;
    if (anchor) for (const d of [0.7, 1.0, 1.3]) {
      const [x, z]: XZ = by(anchor, 0.2, anchor.k.d / 2 + d);
      if (R.clearOf(x, z, 0.4, 0.4, anchor.n) && R.drop('drain', x, z, anchor.n)) break;
    }
  }
}

export function restroom(R: Room, was: Item[]): 'single' | 'shared' | 'repaired' | undefined {
  const o = sortOf(R, was);
  R.adopt(was);
  const wrong = fault(R, was);
  if (wrong) {
    if (wrong === 'open toilet beside stalls' || wrong === 'overlapping fixtures') {
      if (R.has('stall')) R.remove(...R.all('toilet'));
      const floor = R.standing().filter((p) => p.k.name !== 'bin').sort((a, b) => b.k.w * b.k.d - a.k.w * a.k.d);
      const gone = floor.filter((p, i) => floor.slice(0, i).some((q) => R.overlap(p, q)));
      if (gone.length) R.remove(...gone);
    }
    const sh = o.wet && R.has('stall') ? R.get('shower') : null;
    if (sh && R.count('shower') < cap(R.area / 12, 1, 4)) {
      const had = R.all('shower')[0];
      R.bank(sh, cap(R.area / 12, 1, 4) - R.count('shower'), had ? R.near(had) : (s, t) => -dist(on(s, t), R.entry) + (s.entry ? 4 : 0), { gap: 0.03 });
    }
    if (fault(R, was)) {
      R.reset();
      if (!relay(R, o) || fault(R, was)) return undefined;
    }
  }
  dress(R, o);
  return wrong ? 'repaired' : R.has('stall') ? 'shared' : 'single';
}
