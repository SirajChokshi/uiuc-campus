import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { at, by, sized } from './tpl-home-dress.ts';
import { cap, dist, type Fit, type Piece } from './tpl-home-fit.ts';
import type { Kit, KitName } from './tpl-home-stock.ts';

const turned = (n: XZ, a: number): XZ => { const c = Math.cos(a), s = Math.sin(a); return [n[0] * c - n[1] * s, n[0] * s + n[1] * c]; };

const SCREENS = new Set(['laptop', 'notebook', 'headphones', 'computer']);

class Mess {
  F: Fit; rnd: () => number; left: number;
  constructor(F: Fit, most: number) { this.F = F; this.rnd = makeRng(53, `${F.f.b.id}:${F.r.src.id}`); this.left = most; }
  r(a = -1, b = 1) { return a + (b - a) * this.rnd(); }
  chance(p: number) { return this.rnd() < p; }
  all(...names: string[]) { return this.F.pieces.filter((p) => names.includes(p.k.name)); }
  used(n: string) { return this.F.pieces.some((p) => p.k.name === n || (SCREENS.has(n) && SCREENS.has(p.k.name))); }
  pick(list: KitName[], scale = 1): Kit | null {
    if (this.left <= 0) return null;
    const free = list.filter((n) => !this.used(n));
    while (free.length) {
      const k = this.F.k(free.splice(Math.floor(this.rnd() * free.length), 1)[0]);
      if (k) return scale === 1 ? k : sized(k, scale);
    }
    return null;
  }
  private took(p: Piece | null) { if (p) this.left--; return p; }

  on(host: Piece | undefined, list: KitName[], o: { y?: number; scale?: number; along?: [number, number]; ahead?: [number, number] } = {}): Piece | null {
    const y = o.y ?? host?.k.top;
    if (!host || y === undefined) return null;
    let rest = list;
    for (let n = 0; n < 4; n++) {
      const k = this.pick(rest, o.scale);
      if (!k) return null;
      rest = rest.filter((q) => q !== k.name);
      const ax = Math.max(0, (host.k.w - k.w) / 2 - 0.04), az = Math.max(0, (host.k.d - k.d) / 2 - 0.04);
      for (let i = 0; i < 12; i++) {
        const a = o.along ? this.r(...o.along) : this.r(-ax, ax), f = o.ahead ? this.r(...o.ahead) : this.r(-az, az);
        const p = this.F.leave(k, ...by(host, a, f), y, turned(host.n, this.r(-0.45, 0.45)), host);
        if (p) return this.took(p);
      }
    }
    return null;
  }
  beside(host: Piece | undefined, list: KitName[], scale = 1): Piece | null {
    if (!host) return null;
    const k = this.pick(list, scale);
    if (!k) return null;
    const m = Math.max(k.w, k.d) / 2 + 0.06, sx = host.k.w / 2 + m, sz = host.k.d / 2 + m;
    const spots: [number, number][] = [[sx, this.r(-0.3, 0.3) * host.k.d], [-sx, this.r(-0.3, 0.3) * host.k.d], [this.r(-0.4, 0.4) * host.k.w, sz], [sx, sz * 0.6], [-sx, sz * 0.6], [sx + 0.3, sz], [-sx - 0.3, sz], [sx, -0.3 * host.k.d], [-sx, -0.3 * host.k.d]];
    const i0 = Math.floor(this.rnd() * spots.length);
    for (let i = 0; i < spots.length; i++) {
      const p = this.F.leave(k, ...by(host, ...spots[(i + i0) % spots.length]), 0, turned(host.n, this.r(-0.8, 0.8)));
      if (p) return this.took(p);
    }
    return null;
  }
  floor(hosts: (Piece | undefined)[], list: KitName[], scale = 1): Piece | null {
    const near = hosts.filter((h): h is Piece => !!h);
    let rest = list;
    for (let n = 0; n < 3; n++) {
      const k = this.pick(rest, scale);
      if (!k) return null;
      rest = rest.filter((q) => q !== k.name);
      const m = Math.max(k.w, k.d) / 2 + 0.04;
      for (const h of near) {
        const sx = h.k.w / 2 + m, sz = h.k.d / 2 + m, spots: [number, number][] = [];
        for (let i = 0; i <= 4; i++) {
          const f = (i / 4 - 0.5) * 1.1;
          spots.push([sx, f * h.k.d], [-sx, f * h.k.d], [f * h.k.w, sz]);
        }
        for (const [a, f] of [...this.mix(spots), [sx + 0.2, sz] as [number, number], [-sx - 0.2, sz] as [number, number]]) {
          const p = this.F.leave(k, ...by(h, a, f), 0, turned(h.n, this.r(-0.9, 0.9)));
          if (p) return this.took(p);
        }
      }
    }
    return null;
  }
  mix<T>(l: T[]): T[] { return l.map((q) => [this.rnd(), q] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]); }
  loosen(share = 0.5) {
    const tables = this.F.pieces.filter((p) => /^(table|desk|coffee_table|reading_table)$/.test(p.k.kind));
    for (const c of this.F.pieces.filter((p) => /^(chair|office_chair|stool)$/.test(p.k.kind))) {
      if (!this.chance(share)) continue;
      const host = tables.find((t) => dist(at(t), at(c)) < Math.max(t.k.w, t.k.d) / 2 + 0.6);
      const back = this.r(0.08, 0.3), side = this.r(-0.1, 0.1), turn = (this.chance(0.5) ? 1 : -1) * this.r(0.15, 0.45);
      for (const k of [1, 0.5, 0]) {
        const [x, z] = by(c, side * k, -back * k);
        if (this.F.nudge(c, x - c.it.x, z - c.it.z, turn * Math.max(k, 0.6), host)) break;
      }
    }
  }
  skew() {
    for (const p of this.F.pieces) if (p.k.kind === 'custom' && p.it.y > 0.3 && p.it.y < 1.3 && !p.side && !/lamp|tv|microwave|coffee|toaster/.test(p.k.name)) p.it.yaw += this.r(-0.3, 0.3);
  }
}

const TABLES = ['table', 'roundTable', 'longTable', 'smallTable'];

function kitchen(M: Mess, casual: boolean) {
  const F = M.F, tops = M.all('counter', 'counterRun', 'dishwasher'), [table] = M.all(...TABLES), [side] = M.all('console');
  const order = tops.map((t) => [M.r(), t] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  for (const t of order.slice(0, 4)) M.on(t, casual ? ['dishes', 'pantry', 'chopping', 'takeaway', 'snacks', 'breakfast'] : ['dishes', 'pantry', 'chopping', 'breakfast', 'wine', 'takeaway', 'bags']);
  if (table) {
    const meal: KitName[] = casual ? ['pizza', 'snacks', 'notebook', 'takeaway', 'dishes', 'textbook'] : ['breakfast', 'wine', 'notepad', 'dishes', 'notebook', 'pastry', 'bags'];
    M.on(table, meal);
    if (table.k.w > 1.1) M.on(table, meal);
  }
  M.on(side, [casual ? 'snacks' : 'wine', 'notepad', 'reading', 'dishes']);
  M.floor([table, side, tops[0]], casual ? ['backpack', 'bags'] : ['bags', 'parcels'], 0.9);
  const [sink] = M.all('kSink', 'sinkRun'), rug = F.k('rug');
  if (sink && rug && !casual && M.chance(0.6)) F.lay(sized(rug, 0.6, 1, 0.4), ...by(sink, 0, sink.k.d / 2 + 0.4), sink.n);
  M.loosen(0.6);
}

function dining(M: Mess) {
  const [table] = M.all(...TABLES), [side] = M.all('console');
  const meal: KitName[] = ['wine', 'dishes', 'breakfast', 'notepad', 'notebook'];
  M.on(table, meal); M.on(table, meal);
  M.on(side, ['wine', 'books', 'dishes']);
  M.beside(side ?? table, ['bags', 'backpack']);
  M.loosen(0.5);
}

function study(M: Mess, shared: boolean) {
  const things: KitName[] = shared ? ['snacks', 'takeaway', 'breakfast', 'headphones', 'notepad', 'books', 'notebook'] : ['breakfast', 'notepad', 'binders', 'books', 'textbook'];
  for (const t of M.all(...TABLES)) { M.on(t, things); M.on(t, things); M.beside(t, shared ? ['backpack', 'shoes'] : ['bags']); }
  for (const d of M.all('desk', 'bigDesk')) M.on(d, things, { scale: 0.85 });
  M.on(M.all('lowTable')[0], ['breakfast', 'boardGames', 'books']);
  if (!shared) M.beside(M.all('desk', 'bigDesk')[0], ['bags', 'parcels'], 0.85);
  M.loosen(0.6);
}

function restroom(M: Mess) {
  const F = M.F, sinks = M.all('vanity', 'basins', 'basin', 'homeSink');
  const s = sinks[0], mat = F.k('mat');
  if (s && mat && s.k.w > 1.5 && M.chance(0.7)) F.lay(sized(mat, Math.min(1.2, s.k.w / mat.w), 1, 0.6), ...by(s, 0, s.k.d / 2 + 0.45), s.n);
  if (M.chance(0.7)) M.beside(s, ['backpack', 'bags']);
  const counter = sinks.find((q) => q.k.name === 'vanity');
  if (counter) { const a = M.chance(0.5) ? 0.4 : -0.4; M.on(counter, ['takeaway', 'bags', 'laundry'], { y: 0.87, scale: 0.6, along: [a, a], ahead: [-0.05, 0.05] }); }
  for (const b of M.all('bench')) M.on(b, ['laundry', 'backpack'], { y: b.k.h, scale: 0.85 });
}

function locker(M: Mess) {
  const benches = M.all('slatBench');
  for (const b of benches.slice(0, 4)) {
    if (M.chance(0.7)) M.on(b, ['backpack', 'laundry', 'bags', 'cans'], { y: b.k.h, scale: 0.85 });
    M.beside(b, ['shoes', 'basket', 'backpack']);
  }
  for (const t of M.all(...TABLES)) M.on(t, ['takeaway', 'notepad', 'breakfast']);
  M.loosen(0.6);
}

export type Scene = { is: 'kitchen'; casual: boolean } | { is: 'dining' } | { is: 'study'; shared: boolean } | { is: 'restroom' } | { is: 'locker' };

export function liveIn(F: Fit, s: Scene, lean: boolean) {
  const M = new Mess(F, lean ? 3 : cap(F.area / 4, 4, 8));
  F.loosen();
  M.skew();
  switch (s.is) {
    case 'kitchen': kitchen(M, s.casual); break;
    case 'dining': dining(M); break;
    case 'study': study(M, s.shared); break;
    case 'restroom': restroom(M); break;
    case 'locker': locker(M); break;
    default: { const never: never = s; return never; }
  }
}
