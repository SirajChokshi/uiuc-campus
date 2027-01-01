import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { itemKind, vocab } from '../catalog.ts';
import { CUSTOM, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { partOf, type Part } from '../gen/apartments.ts';
import * as K from '../gen/apartments-furnish.ts';
import { curated } from '../gen/dining.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, Grid, inRect, inset, maxRect, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { PRoom } from '../plan.ts';
import { free, isGuest, sharedHouse } from './homes-plan.ts';
import type { Floor, Laid } from './pass.ts';

type Filler = K.Filler;
type At = K.At;
type Edge = K.Edge;
type Piece = K.Piece;
type Got = { p: At; e: Edge; t: number };

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const xz = (p: At): XZ => [p.x, p.z];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const count = (items: Item[], ...kinds: string[]) => items.reduce((n, i) => n + +kinds.includes(i.kind), 0);
const beds = (items: Item[]) => items.filter((i) => i.kind === 'bed' || i.kind === 'twin_bed' || (i.kind === CUSTOM && /\bbed|bunk|loft/.test(`${i.src} ${i.model}`) && i.solid)).length;
const sofas = (items: Item[]) => items.filter((i) => i.kind === 'sofa' || (i.kind === CUSTOM && /sofa|couch|sectional|futon/.test(`${i.src} ${i.model}`))).length;
const cooks = (items: Item[]) => +!!count(items, 'stove') + +!!count(items, 'kitchen_counter') + +!!count(items, 'fridge');
const washes = (items: Item[]) => +!!count(items, 'toilet', 'stall') + +!!count(items, 'sink', 'vanity');
const tables = (items: Item[]) => (count(items, 'chair') >= 2 ? count(items, 'table', 'cafe_table', 'round_table') : 0);

const KINDS = new Set(['bedroom', 'dorm', 'living', 'apartment', 'kitchen', 'bathroom', 'dining_room', 'lounge']);
const ODD = /porch|patio|deck|terrace|balcon|courtyard|garage|attic|closet|nursery|playroom|storage|vacant|outdoor|roof/i;
export const odd = (r: PRoom) => ODD.test(r.src.name ?? '') || /^(an? )?(open[- ]air|outdoor|covered|enclosed|screened|rooftop|vacant|porch|patio|deck|terrace|balcon|courtyard|garage|attic|closet|storage)/i.test(r.src.use ?? '');

export const housing = (f: Floor) => f.use === 'house' || f.use === 'apartments' || f.use === 'dorm' || f.use === 'hotel';

export function furnishHome(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  if (!KINDS.has(r.kind) || !housing(f)) return undefined;
  const s = r.src, part = partOf(r);
  if (part) return isGuest(part.main) && part.use !== 'bathroom' ? guest(f, r, part) : undefined;
  if (Array.isArray(s.furniture) || r.faces || r.look?.set || curated(f.plan, r) || r.area > 320 || Math.min(rw(r.inner), rd(r.inner)) < 1.6) return undefined;
  if (odd(r) || (s.furnishingSet && s.furnishingSet !== 'hotel_room' && !(s.furnishingSet === 'sense_tables' && r.kind === 'dining_room'))) return undefined;
  const house = sharedHouse(f);
  if (s.tenant && r.kind !== 'dining_room' && !(house && !/restaurant|cafe|food|bar|store/.test(f.tenant(s.tenant)?.category ?? ''))) return undefined;
  if (f.opts.local?.(r).length) return undefined;

  if (isGuest(r)) return free(r) ? guest(f, r) : undefined;
  if (r.kind === 'lounge') {
    if (!free(r) || !house || s.kind !== 'lounge') return undefined;
    if (r.area < 12 || listed(r).some((w) => /pool_table|ping_pong|arcade|treadmill/.test(w))) { const was = usual(); return { ...was, items: was.items.filter((i) => i.kind !== 'vending') }; }
  } else if (s.space) {
    const sp = s.space;
    if ((r.kind !== 'dorm' && r.kind !== 'bedroom') || sp.features?.length || !(sp.furniture ?? []).some((p) => /bed/.test(itemKind(vocab(p.kind)) ?? ''))) return undefined;
  } else if (r.look) return undefined;
  if (r.kind === 'kitchen' && (s.kind === 'break_room' || f.use === 'hotel')) return undefined;
  if (r.kind === 'apartment' && r.area > 90) return undefined;

  const was = usual(), had = was.items;
  const done = (F: Filler, ok: boolean): Laid => (ok ? { items: F.items, npcs: seat(was.npcs, F.items, r) } : was);
  switch (r.kind) {
    case 'bedroom': case 'dorm': {
      const pair = (r.kind === 'dorm' || house) && r.area >= 11 && !/single/i.test(`${s.name ?? ''} ${s.use ?? ''}`);
      if (beds(had) && !(r.kind === 'bedroom' && r.area > 40)) return was;
      if (s.space || (had.some((i) => i.kind === 'sink' || i.kind === 'toilet') && !beds(had))) return addBeds(f, r, was, pair ? 2 : 1);
      const F = filler(f, r, 'bedroom', pair);
      if (pair) twins(F, r.kind === 'dorm' ? clamp(Math.round(r.area / 10), 2, 4) : 2);
      else {
        const m = F.mark();
        K.bedroom(F);
        if (!beds(F.items)) { F.reset(m); if (squeeze(F)) K.desk(F, F.edges); }
      }
      if (beds(F.items) && r.area > 36 && !pair) K.living(F, [F.items[0].x, F.items[0].z]);
      return done(F, beds(F.items) > 0);
    }
    case 'living': case 'lounge': {
      if (r.kind === 'living' && sofas(had) && !count(had, 'vending') && !(house && r.area > 45)) return was;
      const F = filler(f, r, 'shared');
      parlour(F, house || f.use === 'house');
      return done(F, sofas(F.items) > 0);
    }
    case 'apartment': {
      if (sofas(had) && beds(had)) return was;
      const F = filler(f, r, 'shared');
      K.shared(F);
      return done(F, beds(F.items) > 0 && sofas(F.items) + count(F.items, 'armchair') > sofas(had) + count(had, 'armchair'));
    }
    case 'kitchen': {
      if (cooks(had) === 3) return was;
      const F = filler(f, r, 'shared', false, 2);
      cook(f, F);
      return done(F, cooks(F.items) > cooks(had));
    }
    case 'bathroom': {
      if (washes(had) === 2) return was;
      const F = filler(f, r, 'bathroom');
      K.bathroom(F);
      return done(F, washes(F.items) > washes(had));
    }
    case 'dining_room': {
      const F = filler(f, r, 'shared', false, 2);
      meals(f, F);
      return done(F, tables(F.items) > 0 && tables(F.items) >= Math.min(tables(had), 2));
    }
  }
  return undefined;
}

const listed = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => vocab(String(q?.item ?? ''))) : []);

function seat(npcs: Npc[], items: Item[], r: PRoom): Npc[] {
  const seats = items.filter((i) => i.seat && i.y < 0.2), n = Math.min(npcs.length, seats.length, 3);
  return Array.from({ length: n }, (_, i) => { const c = seats[Math.floor(((i + 0.5) * seats.length) / n)]; return { x: c.x, z: c.z, yaw: c.yaw, role: 'sit' as const, room: r.i }; });
}

function rectsOf(r: PRoom): Rect[] {
  const out = [r.inner];
  if (rArea(r.inner) > r.area * 0.88) return out;
  const cell = Math.max(0.25, Math.sqrt(rArea(r.box) / 6000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n);
  g.fill(r.poly, (k) => (m[k] = 1));
  g.forRect(r.inner, (k) => (m[k] = 0));
  for (let i = 0; i < 3; i++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const b = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: Math.min(r.box.x1, g.x0 + q[2] * cell), z1: Math.min(r.box.z1, g.z0 + q[3] * cell) };
    if (rArea(b) < 6) break;
    for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
    if (Math.min(rw(b), rd(b)) >= 2) out.push(b);
  }
  return out;
}

export function filler(f: Floor, r: PRoom, use: Part['use'], shared = false, n = 0): Filler {
  const { plan } = f;
  const rank = (d: PRoom['doors'][number]) => { const o = plan.rooms[d.a === r.i ? d.b : d.a]; return d.kind === 'exit' ? 1 : o && isCirculation(o.kind) ? 0 : 2; };
  const entry = r.doors.slice().sort((a, b) => rank(a) - rank(b))[0];
  const keep: XZ[] = [...(f.opts.keep ?? []), ...f.keep];
  for (const e of plan.exits) { if (e.door.a === r.i) keep.push(e.spot); if (e.land) keep.push(e.land); }
  for (const l of plan.links) if (l.room === r.i) keep.push(l.spot);
  for (const k of plan.starts()) if (k >= 0 && plan.cellRoom[k] === r.i) keep.push(plan.pt(k));
  const part: Part = { main: r, unit: r.src, use, n: 0, of: 1, prog: { beds: n, baths: 1, shared, told: false }, made: [n, 1], entry, rects: rectsOf(r), inner: [], seed: hash(r.src.id) };
  return guard(f, new K.Filler(plan, r, part, { ...f.opts, keep }));
}

function guard(f: Floor, F: Filler) {
  const open = !partOf(F.r) && F.part.use === 'shared' && !(F.r.kind === 'kitchen' && Math.min(rw(F.r.inner), rd(F.r.inner)) < 2.8);
  for (const d of F.r.doors) {
    F.keep.push(approach(d, F.r.i, 0.95, 0.12, 2.4));
    if (open && !(d.kind === 'open' && d.w > 4)) F.keep.push(approach(d, F.r.i, d.gap + 1.5, 0.1, 0.9));
  }
  for (const e of f.plan.exits) if (e.door.a === F.r.i) F.keep.push(approach(e.door, F.r.i, e.door.gap + 1.8, 0.1, 1.6));
  for (const s of f.stairs) if (s.link.room === F.r.i) F.keep.push(stairRect(s, 0.4));
  return F;
}

function model(f: Floor, F: Filler, role: string, id: string, kind: string = CUSTOM) {
  const m = f.exact(id, kind);
  if (m) F.specs.set(role, { kind, model: m.key, def: m.def, src: kind === CUSTOM ? id.replace(/^furn_(hd_)?/, '') : kind });
  return !!m;
}
const corner = (e: Edge, t: number, w: number) => -K.edgeCost(e, t, w);
const middle = (e: Edge, t: number) => -Math.abs(t - e.len / 2);

function twins(F: Filler, n: number) {
  let got = 0;
  for (let i = 0; i < n; i++) if (K.bedAlong(F, 'twin', F.edges) || K.bedGroup(F, 'twin', F.edges, 'corner') || (!got && squeeze(F))) got++;
  for (let i = 0; i < Math.min(got, 3); i++) if (!K.desk(F, F.edges)) break;
  F.along('dresser', F.edges, (e, t) => corner(e, t, 0.8), { top: 1.3, use: 0.4, tries: 20 });
  F.along('closet', F.edges, (e, t) => corner(e, t, 1), { top: 2.1, use: 0.3, tries: 20 });
  if (F.sparse || !got) return;
  const b = F.part.rects[0], [x, z] = rCenter(b);
  if (Math.min(rw(b), rd(b)) > 3) F.deco('rug', { x, z, f: rw(b) > rd(b) ? 1 : 0 }, 0.003, { w: 1.8, d: 1.3 });
  F.picture('poster'); F.picture('poster');
}

function squeeze(F: Filler) {
  const [w, , d] = F.sz('twin');
  for (const e of F.edges.slice().sort((a, b) => +K.isDoor(F, a) - +K.isDoor(F, b))) {
    for (let t = d / 2 + 0.1; t <= e.len - d / 2 - 0.1; t += 0.2) if (e.depth >= w + 0.8 && F.backed(e, t, d, 0) && F.put([['twin', K.move(F.on(e, t, 0.1 + w / 2), 0, 0, t < e.len / 2 ? 1 : 3)]])) return true;
    for (let t = w / 2 + 0.1; t <= e.len - w / 2 - 0.1; t += 0.2) if (e.depth >= d + 0.3 && F.backed(e, t, w, 0.8) && F.put([['twin', F.by(e, t, 'twin')]])) return true;
  }
  return false;
}

export const hasBed = (items: Item[]) => beds(items) > 0;

export function addBeds(f: Floor, r: PRoom, was: Laid, n: number): Laid {
  const F = filler(f, r, 'bedroom', n > 1), low = (i: Item) => i.y < 1 && i.h > 0.1;
  const fixed = was.items.filter((i) => /^(sink|toilet|vanity|shower|bathtub|stall)$/.test(i.kind) && i.solid).map(itemRect);
  F.claimed.push(...fixed); F.taken.push(...fixed);
  const others = was.items.filter((i) => low(i) && (i.solid || i.seat)).map((i) => [itemRect(i), /desk/.test(i.kind) ? 3 : 1] as const);
  const cost = (q: Rect) => others.reduce((c, [o, k]) => c + (overlaps(o, q) ? k : 0), 0);
  const [w, , d] = F.sz('twin');
  for (let i = 0; i < n; i++) {
    const cands: { p: At; sc: number }[] = [];
    for (const e of F.edges) {
      const add = (p: At, t: number, len: number) => cands.push({ p, sc: cost(itemRect(F.make(['twin', p])!)) * 2 + K.edgeCost(e, t, len) + (K.isDoor(F, e) ? 1.5 : 0) });
      if (e.depth >= w + 0.8) for (let t = d / 2 + 0.1; t <= e.len - d / 2 - 0.1; t += 0.25) if (F.backed(e, t, d, 0)) add(K.move(F.on(e, t, 0.1 + w / 2), 0, 0, t < e.len / 2 ? 1 : 3), t, d);
      if (e.depth >= d + 0.5) for (let t = w / 2 + 0.1; t <= e.len - w / 2 - 0.1; t += 0.25) if (F.backed(e, t, w, 0.8)) add(F.by(e, t, 'twin'), t, w);
    }
    cands.sort((a, b) => a.sc - b.sc);
    if (!cands.slice(0, 40).some((c) => F.put([['twin', c.p]]))) break;
  }
  if (!F.items.length) return was;
  const mine = F.items.map(itemRect), gone: { q: Rect; h: number; desk: boolean }[] = [], out = new Set<Item>();
  const drop = (i: Item) => { out.add(i); gone.push({ q: inset(itemRect(i), -0.35), h: i.h, desk: /desk/.test(i.kind) }); };
  for (const i of was.items) if (low(i) && mine.some((m) => overlaps(m, itemRect(i)))) drop(i);
  const rest = was.items.filter((i) => i.solid && !out.has(i)).sort((a, b) => +/desk/.test(b.kind) - +/desk/.test(a.kind));
  for (const i of rest) if (!F.hold([itemRect(i)])) drop(i);
  const kept = was.items.filter((i) => !out.has(i) && !(i.y > 0.2 && gone.some((g) => i.y <= g.h + 0.15 && inRect(g.q, i.x, i.z))) && !(i.seat && !i.solid && gone.some((g) => g.desk && inRect(g.q, i.x, i.z))));
  const desk = (i: Item) => /desk/.test(i.kind);
  if (was.items.some(desk) && !kept.some(desk)) K.desk(F, F.edges);
  return { items: [...F.items, ...kept], npcs: was.npcs.filter((c) => !mine.some((m) => inRect(m, c.x, c.z, 0.2)) && (c.role !== 'sit' || kept.some((i) => i.seat && i.x === c.x && i.z === c.z))) };
}

function row(F: Filler, set: string[], near?: XZ): XZ | null {
  const len = set.reduce((s, k) => s + F.sz(k)[0] + 0.02, 0), cands: { e: Edge; t: number; sc: number }[] = [];
  for (const e of F.edges) {
    if (e.depth < 1.6) continue;
    for (let t = 0.12; t + len <= e.len - 0.11; t += 0.2) {
      const m = xz(F.on(e, t + len / 2, 0.4));
      cands.push({ e, t, sc: -Math.min(t - 0.12, e.len - t - len) - (e.ext ? 1 : 0) - (near ? dist(m, near) * 2 : 0) });
    }
  }
  cands.sort((a, b) => a.sc - b.sc);
  let tries = 30;
  for (const c of cands) {
    if (tries <= 0) break;
    let t = c.t;
    const list: Piece[] = [];
    for (const k of set) {
      const w = F.sz(k)[0], m = t + w / 2;
      if (!F.backed(c.e, m, w, k === 'fridge' ? 2 : 0)) break;
      list.push([k, F.by(c.e, m, k)]); t += w + 0.02;
    }
    if (list.length < set.length || !list.every((q) => F.fits(F.make(q)!))) continue;
    tries--;
    const mid = F.on(c.e, c.t + len / 2, 0.45);
    if (!F.put(list, list.length, F.front(mid, 'stove', Math.min(0.8, c.e.depth - 0.9), len))) continue;
    if (!F.sparse) for (const [k, p] of list) if (k === 'stove') F.hang('hood', c.e, along(F, c.e, p), 1.62);
    return xz(mid);
  }
  return null;
}
const along = (F: Filler, e: Edge, p: At) => { const o = F.on(e, 0, 0), q = F.on(e, 1, 0); return (p.x - o.x) * (q.x - o.x) + (p.z - o.z) * (q.z - o.z); };

function cook(f: Floor, F: Filler) {
  if (!model(f, F, 'short', 'furn_home_sink_kitchen', 'kitchen_counter')) {
    const c = F.spec('run')!;
    F.specs.set('short', { ...c, def: { ...c.def, size: [Math.min(c.def.size[0], 1.2), c.def.size[1], c.def.size[2]] } });
  }
  const m = F.mark();
  let at: XZ | null = null, best: (() => XZ | null) | null = null, most = 0;
  const split = (c: string, a: string, b: string) => () => { const p = row(F, [c, a]) ?? row(F, [c]); if (p) { if (!count(F.items, a)) row(F, [a], p); row(F, [b], p); } return p; };
  const more = model(f, F, 'more', 'furn_home_cabinet_base', 'kitchen_counter') ? [() => row(F, ['fridge', 'more', 'short', 'more', 'stove']), () => row(F, ['fridge', 'short', 'more', 'stove'])] : [];
  const tries = [() => row(F, ['fridge', 'run', 'stove']), ...more, () => row(F, ['fridge', 'short', 'stove']), split('run', 'stove', 'fridge'), split('short', 'stove', 'fridge'), split('short', 'fridge', 'stove'),
    () => { const p = row(F, ['fridge']) ?? row(F, ['stove']); if (p) for (const k of ['stove', 'short']) if (!count(F.items, F.spec(k)!.kind)) row(F, [k], p); return p; }];
  for (const go of tries) {
    at = go();
    const n = cooks(F.items);
    if (n === 3) break;
    if (n > most) { most = n; best = go; }
    F.reset(m); at = null;
  }
  if (!at && best) at = best();
  if (!at) return;
  const b = F.part.rects[0], deep = Math.min(rw(b), rd(b));
  if (more.length && F.r.area > 8) for (let i = 0; i < 2; i++) {
    const off = (p: At) => Math.min(...F.taken.map((q) => Math.hypot(Math.max(0, q.x0 - p.x, p.x - q.x1), Math.max(0, q.z0 - p.z, p.z - q.z1))));
    if (!F.along('more', F.edges, (_e, _t, p) => { const d = off(p); return d > 0.55 ? -Infinity : -d; }, { top: 0, step: 0.1, tries: 4 })) break;
  }
  if (F.r.area > 24 && deep > 4.6) {
    const c = F.items.find((i) => i.kind === 'kitchen_counter');
    const e = c && F.edges.find((q) => { const [fx, fz] = yawForward(c.yaw); return q.f === K.dirOf(fx, fz) && q.box === b; });
    if (c && e) K.island(F, { p: { x: c.x, z: c.z, f: e.f }, e, len: 3 });
  }
  if (F.r.area > 11 && deep > 3.2 && !count(F.items, 'stool')) { const n = F.keep.length; F.keep.push(...F.taken.map((q) => inset(q, -1.1))); K.dining(F, at); F.keep.length = n; }
  if (!F.sparse) F.corner('bin');
}

function spots(F: Filler, margin: number, step: number, to?: XZ): At[] {
  const out: { p: At; sc: number }[] = [];
  F.part.rects.forEach((b, i) => {
    const c = to ?? rCenter(b), f: K.Dir = rw(b) >= rd(b) ? 1 : 0;
    for (let x = b.x0 + margin; x <= b.x1 - margin + 1e-6; x += step) for (let z = b.z0 + margin; z <= b.z1 - margin + 1e-6; z += step) out.push({ p: { x, z, f }, sc: dist([x, z], c) + i * 3 });
  });
  return out.sort((a, b) => a.sc - b.sc).map((q) => q.p);
}
const clearOf = (F: Filler, p: At, rad: number) => !F.taken.some((t) => overlaps(t, { x0: p.x - rad, x1: p.x + rad, z0: p.z - rad, z1: p.z + rad }));

function facing(F: Filler, p: At, chairs = true) {
  const [sw, , sd] = F.sz('sofa'), [cw, , cd] = F.sz('coffee'), [, , ad] = F.sz('armchair'), o = cd / 2 + 0.45 + sd / 2, side = cw / 2 + 0.6 + ad / 2;
  const list: Piece[] = [['sofa', K.move(p, -o)], ['sofa', K.move(p, o, 0, 2)], ['coffee', p]];
  if (chairs) list.push(['armchair', K.move(p, 0, side, 3)], ['armchair', K.move(p, 0, -side, 1)]);
  list.push(['lamp', K.move(p, -o - 0.1, sw / 2 + 0.3)]);
  if (!F.put(list, 3)) return false;
  F.deco('rug', p, 0.003, { w: Math.max(sw + 0.6, 2.8), d: o * 2 });
  return true;
}

function parlour(F: Filler, hearth: boolean) {
  const a = F.r.area, wants = (w: string) => F.want.has(w);
  const groups: XZ[] = [];
  if (hearth && (a > 30 || wants('fireplace'))) {
    const [sw, , sd] = F.sz('sofa'), [, , fd] = F.sz('fireplace'), o = 1.25 + sd / 2, c = fd / 2 + 0.9 + sw / 2;
    const got = F.along('fireplace', F.edges, (e, t) => (e.depth < c + sw / 2 + 0.6 || e.len < o * 2 + sd ? -Infinity : middle(e, t) + (e.box === F.part.rects[0] ? 3 : 0)), {
      w: 2.2, top: 1.8, need: 4, step: 0.4, tries: 25,
      more: (p) => { const m = K.move(p, c); return [['sofa', K.move(m, 0, -o, 1)], ['sofa', K.move(m, 0, o, 3)], ['coffee', K.move(m, 0, 0, 1)], ['armchair', K.move(m, sw / 2 + 0.9, 0, 2)]]; },
    });
    if (got) {
      const m = K.move(got.p, c);
      F.deco('rug', K.move(m, 0, 0, 1), 0.003, { w: sw + 0.8, d: o * 2 });
      if (!F.sparse) F.hang('art', got.e, got.t, F.sz('fireplace')[1] + 0.25);
      groups.push(xz(m));
    }
  }
  if (!groups.length) { const at = K.living(F, null); if (at) groups.push(at); }
  const most = a > 55 ? clamp(Math.floor(a / 32), 2, 5) : 1;
  if (groups.length < most || !groups.length) {
    let tries = 30;
    for (const p of spots(F, 1.9, 0.6)) {
      if (groups.length >= most || tries <= 0) break;
      if (groups.some((g) => dist(g, xz(p)) < 4.6) || !clearOf(F, p, 1.5)) continue;
      tries--;
      if (facing(F, p) || facing(F, K.move(p, 0, 0, 1))) groups.push(xz(p));
    }
  }
  if (!groups.length) return;
  const near = (p: At) => -Math.min(...groups.map((g) => dist(g, xz(p))));
  if (wants('piano') || wants('grand_piano') || wants('upright_piano')) F.along('piano', F.edges, (e, t) => corner(e, t, 1.5), { tries: 15 });
  if (!count(F.items, 'armchair')) F.along('armchair', F.edges, (_e, _t, p) => near(p), { top: 0.8, tries: 15 });
  F.along('shelf', F.edges, (e, t, p) => corner(e, t, 0.8) + near(p) * 0.3, { top: 2, tries: 15 });
  if (a > 80) {
    F.along('shelf', F.edges, (e, t) => corner(e, t, 0.8), { top: 2, tries: 15 });
    F.along('sofa', F.edges, (e, t, p) => middle(e, t) * 0.3 - near(p) * 0.5 - (K.isDoor(F, e) ? 3 : 0), { top: 0.8, need: 2, tries: 15, more: (p) => [['coffee', K.move(p, F.sz('sofa')[2] / 2 + 0.7)]] });
  }
  if (a > 110 || wants('study_table') || wants('communal_table')) K.dining(F, [F.part.rects[0].x0, F.part.rects[0].z0]);
  if (F.sparse) return;
  F.corner('plant'); if (a > 40) F.corner('plant');
  F.picture(); if (a > 30) F.picture();
}

function setting(F: Filler, k: string, p: At, ends: boolean): Piece[] {
  const [w, , d] = F.sz(k), n = Math.max(1, Math.round(w / 0.75)), o = d / 2 + 0.2, out: Piece[] = [[k, p]];
  for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * w; out.push(['chair', K.move(p, o, s, 2)], ['chair', K.move(p, -o, s)]); }
  if (ends) out.push(['chair', K.move(p, 0, w / 2 + 0.2, 3)], ['chair', K.move(p, 0, -w / 2 - 0.2, 1)]);
  return out;
}

function meals(f: Floor, F: Filler) {
  const a = F.r.area, long = a > 24 && model(f, F, 'long', 'furn_com_table_communal', 'table');
  if (a > 45) model(f, F, 'chair', 'furn_com_chair_wood_slat', 'chair');
  const set: At[] = [];
  const light = (p: At) => { const c = F.spec('chandelier'); if (c?.def && F.r.h - c.def.size[1] >= 1.9 && set.length % 2 === 1 && set.length < 8) F.deco('chandelier', p, F.r.h - c.def.size[1]); };
  const lay = (k: string, p: At, ends: boolean) => { if (!F.put(setting(F, k, p, ends), 3)) return false; set.push(p); light(p); return true; };
  if (long && a > 45) {
    const [w, , d] = F.sz('long');
    for (const b of F.part.rects) {
      const alongX = rw(b) >= rd(b), L = alongX ? rw(b) : rd(b), D = alongX ? rd(b) : rw(b), [cx, cz] = rCenter(b);
      const cols = Math.max(1, Math.floor((L - 1.6 + 1.3) / (w + 1.3))), rows = Math.max(1, Math.floor((D - 1.4 + 1.9) / (d + 1.9)));
      const m = F.mark(), before = set.length;
      let best: { n: number; off: number } | null = null;
      const grid = (off: number) => {
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
          if (set.length >= 10) return;
          const u = (i - (cols - 1) / 2) * (w + 1.3) + off, v = (j - (rows - 1) / 2) * (d + 1.9) + off / 2;
          lay('long', alongX ? { x: cx + u, z: cz + v, f: 1 } : { x: cx + v, z: cz + u, f: 0 }, false);
        }
      };
      for (const off of [0, 0.6, -0.6]) {
        grid(off);
        if (!best || set.length - before > best.n) best = { n: set.length - before, off };
        F.reset(m); set.length = before;
      }
      grid(best!.off);
    }
  }
  if (!set.length) for (const k of long ? ['long', 'table'] : ['table']) {
    let tries = 30;
    for (const p of spots(F, 1.3, 0.35)) {
      if (tries-- <= 0 || lay(k, p, true) || lay(k, K.move(p, 0, 0, 1), true)) break;
    }
    if (set.length) break;
  }
  if (!set.length) { K.dining(F, rCenter(F.part.rects[0])); if (!tables(F.items)) return; }
  else if (!F.sparse && set.length === 1) F.deco('rug', set[0], 0.003, { w: F.sz(long ? 'long' : 'table')[0] + 1, d: 2.4 });
  if (model(f, F, 'sideboard', 'furn_home_tv_stand')) {
    const lamp = model(f, F, 'tlamp', 'furn_home_table_lamp');
    for (let i = 0; i < (a > 80 ? 2 : 1); i++) F.along('sideboard', F.edges, (e, t) => middle(e, t) - (K.isDoor(F, e) ? 2 : 0), { use: 0.5, tries: 15, more: (p) => (lamp ? [['tlamp', K.move(p, 0, 0.45), { y: F.sz('sideboard')[1], soft: true }]] : []) });
  }
  if (F.sparse) return;
  F.picture(); if (a > 40) F.picture();
  F.corner('plant');
}

function guest(f: Floor, r: PRoom, part?: Part): Laid | undefined {
  const F = part ? guard(f, new K.Filler(f.plan, r, part, f.opts)) : filler(f, r, 'bedroom');
  const suite = !!part && part.use === 'shared' && part.made[0] > 0;
  const kitchenette = F.want.has('kitchenette') || F.want.has('kitchen_counter');
  model(f, F, 'closet', 'furn_home_dorm_wardrobe', 'wardrobe');
  let k: XZ | null = null;
  const cookette = () => { const g = F.along('run', F.edges, (e, t, p) => corner(e, t, 2) - F.near(p) * 0.5 - (e.ext ? 2 : 0), { top: 9, use: 0.8, tries: 15 }); return g ? xz(g.p) : null; };
  if (suite) {
    if (kitchenette) k = cookette();
    if (!K.living(F, k)) return undefined;
    K.dining(F, k ?? F.entry);
    K.desk(F, F.edges);
  } else {
    const g = hotelBeds(F);
    if (!g) return undefined;
    if (kitchenette && !part?.made[0]) k = cookette();
    if (r.area > 28 && (F.want.has('sofa') || r.area > 34 || long(F))) sitting(F, xz(g));
    if (F.want.has('dining_table')) K.dining(F, k ?? F.entry);
    K.desk(F, F.edges);
    if (!count(F.items, 'armchair')) F.along('armchair', F.edges, (e, t, p) => corner(e, t, 0.9) + F.near(p) * 0.5, { top: 0.8, tries: 12 });
    F.along('closet', F.edges, (e, t, p) => corner(e, t, 0.9) - F.near(p) * 0.5, { top: 2.1, tries: 12 });
    if (r.area > 26) F.along('dresser', F.edges, (e, t) => corner(e, t, 0.8), { top: 9, tries: 10 });
    if (r.area > 55) K.dining(F, rCenter(F.part.rects[F.part.rects.length - 1]));
  }
  if (!F.sparse) { F.picture(); if (r.area > 30) F.corner('plant'); if (r.area > 45) F.picture(); }
  return { items: F.items, npcs: [] };
}

const long = (F: Filler) => { const b = F.part.rects[0]; return Math.max(rw(b), rd(b)) >= 7; };

function sitting(F: Filler, away: XZ) {
  const [sw, , sd] = F.sz('loveseat'), [aw, , ad] = F.sz('armchair');
  const score = (e: Edge, t: number, p: At) => Math.min(dist(xz(p), away), 7) + middle(e, t) * 0.2 - (K.isDoor(F, e) ? 2 : 0);
  const o = F.sz('stand')[0] / 2 + aw / 2 + 0.1;
  const got = F.along('loveseat', F.edges, (e, t, p) => (dist(xz(p), away) < 3.2 ? -Infinity : score(e, t, p)), { w: sw, top: 0.8, need: 2, tries: 15, more: (p) => [['coffee', K.move(p, sd / 2 + 0.7)], ['lamp', K.move(p, -0.15, sw / 2 + 0.28)]] })
    ?? F.along('stand', F.edges, (e, t, p) => (dist(xz(p), away) < 3 ? -Infinity : score(e, t, p)), { w: o * 2 + aw, top: 0.8, need: 3, tries: 15, more: (p) => [-1, 1].map((s): Piece => ['armchair', K.move(p, (ad - F.sz('stand')[2]) / 2, s * o)]) });
  if (got && !F.sparse) F.deco('rug', K.move(got.p, 1), 0.003, { w: 2.2, d: 1.5 });
}

function hotelBeds(F: Filler): At | null {
  const a = rArea(F.part.rects[0]), [nw, , nd] = F.sz('stand');
  const score = (e: Edge, t: number, p: At, d: number) => (e.depth < d + 1.1 ? -Infinity : F.near(p) * 0.4 + (e.len > 7 ? corner(e, t, 4) * 0.5 : middle(e, t) * 0.4) - (K.isDoor(F, e) ? 4 : 0) + (F.backed(e, t, 1.5, 9) ? 2 : 0) + (e.box === F.part.rects[0] ? 3 : 0));
  let got: Got | null = null;
  const two = a >= 24 && (F.part.seed + F.bs) % 3 !== 0;
  for (const k of two ? ['queen', 'full'] : []) {
    const [w, , d] = F.sz(k), o = w / 2 + nw / 2 + 0.08;
    got = F.along('stand', F.edges, (e, t, p) => score(e, t, p, d), { w: w * 2 + nw + 0.3, top: 0.8, need: 3, tries: 25, step: 0.4, more: (p) => [[k, K.move(p, (d - nd) / 2, -o)], [k, K.move(p, (d - nd) / 2, o)]] });
    if (got) { got = { ...got, p: K.move(got.p, (d - nd) / 2) }; break; }
  }
  got ??= F.along('queen', F.edges, (e, t, p) => score(e, t, p, F.sz('queen')[2]), {
    w: F.sz('queen')[0] + 2 * nw + 0.2, top: 0.8, need: 2, tries: 25, step: 0.4,
    more: (p) => [-1, 1].map((s): Piece => ['stand', K.move(p, (nd - F.sz('queen')[2]) / 2, s * (F.sz('queen')[0] / 2 + nw / 2 + 0.06))]),
  }) ?? K.bedGroup(F, 'full', F.edges, 'corner') ?? K.bedGroup(F, 'twin', F.edges, 'corner');
  if (!got) {
    if (!K.bedAlong(F, 'full', F.edges) && !K.bedAlong(F, 'twin', F.edges)) return null;
    F.along('tv', F.edges, middle, { tries: 12 });
    const b = F.items[0], [fx, fz] = yawForward(b.yaw);
    return { x: b.x, z: b.z, f: K.dirOf(fx, fz) };
  }
  const g = got, bed = F.items.find((i) => i.kind === 'bed' || i.kind === 'twin_bed')!;
  const ahead = K.move(g.p, 1), fx = ahead.x - g.p.x, fz = ahead.z - g.p.z;
  const off = (p: At) => Math.abs((p.x - g.p.x) * fz + (p.z - g.p.z) * fx);
  const opposite = F.edges.filter((e) => e.f === K.turn(g.e.f, 2) && e.box === g.e.box);
  F.along('tv', opposite, (_e, _t, p) => -off(p), { tries: 12, top: 9 }) ?? F.along('tv', F.edges, middle, { tries: 12, top: 9 });
  if (!F.sparse) {
    F.hang('art', g.e, g.t, 1.4);
    F.deco('rug', K.move(g.p, bed.d / 2 - 0.2), 0.003, { w: 2.4, d: 1.5 });
  }
  return g.p;
}
