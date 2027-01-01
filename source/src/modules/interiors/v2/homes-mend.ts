import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG, itemKind, vocab } from '../catalog.ts';
import { anchors, CUSTOM, itemRect, stamp, type Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import * as K from '../gen/apartments-furnish.ts';
import { curated } from '../gen/dining.ts';
import { approach } from '../gen/ease-clear.ts';
import { inPoly, inRect, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { claimedBy, ownerOf } from './claimed.ts';
import { addBeds, filler, hasBed, housing, odd } from './homes-furnish.ts';
import type { Floor } from './pass.ts';
import { v2Floor } from './run.ts';

type Filler = K.Filler;
type At = K.At;

const named = (i: Item) => `${i.src ?? ''} ${i.model ?? ''}`.toLowerCase();
export const isSeat = (i: Item) => i.kind === 'sofa' || i.kind === 'armchair' || (i.kind === CUSTOM && /sofa|couch|sectional|loveseat|futon|armchair|recliner/.test(named(i)));
export const isScreen = (i: Item) => i.kind === 'tv' || i.kind === 'wall_tv';
const isLamp = (i: Item) => i.kind === 'lamp' && i.y < 0.2 && i.h > 1;
const onFloor = (i: Item) => i.y < 0.3 && i.h > 0.1;
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const atOf = (i: Item): At => { const [x, z] = yawForward(i.yaw); return { x: i.x, z: i.z, f: K.dirOf(x, z) }; };
const square = (i: Item) => { const [x, z] = yawForward(i.yaw); return Math.max(Math.abs(x), Math.abs(z)) > 0.99; };

export function watches(s: Item, t: Item) {
  const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz);
  if (d > 7 || d < 0.5) return false;
  const [sx, sz] = yawForward(s.yaw), [tx, tz] = yawForward(t.yaw);
  return (dx * sx + dz * sz) / d > 0.75 && -(dx * tx + dz * tz) / d > 0.75;
}
export const attended = (l: Item, items: Item[]) => { const q = itemRect(l); return items.some((i) => i !== l && i.solid && gap(q, itemRect(i)) < 0.45); };

const GROUP = new Set(['tv', 'wall_tv', 'coffee_table', 'rug', 'lamp']);
const LESSER = new Set(['plant', 'bookshelf', 'trash', 'cabinet', 'dresser']);

export function mendHomes(plan: Plan, base: Uint8Array, keep: XZ[]) {
  const f = v2Floor(plan);
  if (!f) return;
  try { mend(f, base, keep); } catch (err) { console.warn('[interiors] v2 homes.mend', err); }
}

function mend(f: Floor, base: Uint8Array, keep: XZ[]) {
  const { plan } = f, home = housing(f);
  const rooms = plan.rooms.filter((r) => r.reached && (r.kind === 'living' || r.kind === 'apartment' || (home && (r.kind === 'lounge' || r.kind === 'bedroom' || r.kind === 'dorm'))));
  if (!rooms.length) return;
  const by = new Map<number, Item[]>(rooms.map((r) => [r.i, []]));
  for (const i of plan.items) by.get(i.room)?.push(i);
  const changed = new Map<number, Item[]>();
  let moved = false;
  for (const r of rooms) {
    const s = r.src;
    if (ownerOf(plan, r.i)) continue;
    if (Array.isArray(s.furniture) || r.faces || r.look?.set || s.home || curated(plan, r) || (s.space?.features?.length && !s.space.derived)) continue;
    if (s.tenant && /restaurant|cafe|food|bar|store|shop|salon|bank/.test(f.tenant(s.tenant)?.category ?? '')) continue;
    let items = by.get(r.i)!;
    if ((r.kind === 'living' || r.kind === 'apartment') && !odd(r) && r.area <= 400 && (home || r.kind === 'living' || s.unit)) {
      const seats = items.filter(isSeat), screens = items.filter(isScreen);
      const asked = !s.space || s.space.derived || (s.space.furniture ?? []).some((p) => /^(sofa|armchair)$/.test(itemKind(vocab(p.kind)) ?? ''));
      const fix = r.kind === 'apartment' ? !seats.length && !s.space : (asked || seats.length > 0) && (!seats.length || screens.some((t) => !seats.some((c) => watches(c, t))));
      if (fix) {
        const got = reseat(f, r, items, base, keep);
        if (got) { items = got; changed.set(r.i, got); moved = true; }
      }
    }
    if ((r.kind === 'bedroom' || r.kind === 'dorm') && claimedBy(plan, r.i) === 'homes' && !hasBed(items) && !partOf(r)) {
      const got = rebed(f, r, items, base, keep);
      if (got) { items = got; changed.set(r.i, got); moved = true; }
    }
    if (!(s.space && r.kind !== 'living') && items.some((l) => isLamp(l) && !attended(l, items))) changed.set(r.i, lamps(r, items));
  }
  if (!changed.size) return;
  const before = plan.items, join = () => [...before.filter((i) => !changed.has(i.room)), ...[...changed.values()].flat()];
  if (!moved) { plan.items = join(); return; }
  const relay = () => { plan.items = join(); for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0; stamp(plan); return plan.flood(plan.starts()); };
  const was = plan.reach;
  let got = relay();
  const cut = () => { for (let k = 0; k < got.length; k++) if (was[k] && !got[k] && !changed.has(plan.cellRoom[k]) && !plan.block[k]) return true; return false; };
  if (cut()) {
    const all = [...changed];
    changed.clear();
    for (const [i, list] of all.slice(0, 6)) { changed.set(i, list); got = relay(); if (cut()) changed.delete(i); }
    got = relay();
  }
  plan.reach = got;
  for (const i of changed.keys()) { const r = plan.rooms[i], c = rCenter(r.inner); r.spot = plan.spotNear(c[0], c[1], r.i, Math.max(rw(r.box), rd(r.box))) ?? r.spot; }
}

function own(F: Filler, role: string, i: Item | undefined) {
  if (!i || !square(i)) return;
  const def = { ...(CATALOG[i.kind] ?? F.spec(role)?.def ?? {}), size: [i.w, i.h, i.d] as [number, number, number], seat: i.seat, ghost: !i.solid, y: i.y || undefined };
  F.specs.set(role, { kind: i.kind, model: i.model, def, src: i.src ?? i.kind });
}

function rebed(f: Floor, r: PRoom, items: Item[], base: Uint8Array, keep: XZ[]): Item[] | null {
  const { plan } = f, saved: number[] = [], reach = plan.reach, was = { items, npcs: [] };
  plan.grid.forRect(inset(r.box, -0.6), (k) => { if (plan.block[k] === 2) { plan.block[k] = 0; saved.push(k); } });
  plan.reach = base;
  try { const got = addBeds({ ...f, opts: { ...f.opts, keep } }, r, was, 1); return got === was ? null : got.items; }
  finally { plan.reach = reach; for (const k of saved) plan.block[k] = 2; }
}

function reseat(f: Floor, r: PRoom, items: Item[], base: Uint8Array, keep: XZ[]): Item[] | null {
  const { plan } = f, part = partOf(r), seats = items.filter(isSeat), screens = items.filter(isScreen);
  const saved: number[] = [], reach = plan.reach;
  plan.grid.forRect(inset(r.box, -0.6), (k) => { if (plan.block[k] === 2) { plan.block[k] = 0; saved.push(k); } });
  plan.reach = base;
  let F: Filler;
  try { F = part ? new K.Filler(plan, r, part, { ...f.opts, keep }) : filler({ ...f, opts: { ...f.opts, keep } }, r, 'shared'); }
  finally { plan.reach = reach; for (const k of saved) plan.block[k] = 2; }
  if (part) for (const d of r.doors) F.keep.push(approach(d, r.i, 0.95, 0.12, 2.4));
  const g = plan.grid;
  g.forRect(r.box, (k) => {
    if (plan.cellRoom[k] !== r.i || !base[k]) return;
    for (const m of [k + 1, k - 1, k + g.w, k - g.w]) if (base[m] && plan.cellRoom[m] !== r.i && !r.doors.some((d) => Math.hypot(d.at[0] - g.cx(k), d.at[1] - g.cz(k)) < d.w / 2 + 1)) {
      const c = F.cell(g.cx(k), g.cz(k));
      if (c >= 0 && F.free[c] && !F.goal.some((q) => Math.abs((q % F.W) - (c % F.W)) + Math.abs(Math.floor(q / F.W) - Math.floor(c / F.W)) < 6)) F.goal.push(c);
      break;
    }
  });
  for (const p of anchors(plan, r, keep)) { const c = F.cell(p[0], p[1]); if (c >= 0 && F.free[c] && !F.goal.includes(c)) F.goal.push(c); }
  if (F.goal.length) { F.base = F.walk(); F.goal = F.goal.filter((m) => F.seen[m] === F.stampN); }

  const sofa = seats.find((i) => i.kind === 'sofa'), chair = seats.find((i) => i.kind === 'armchair'), tv = screens[0];
  own(F, 'sofa', sofa); own(F, 'armchair', chair); own(F, 'coffee', items.find((i) => i.kind === 'coffee_table')); own(F, 'rug', items.find((i) => i.kind === 'rug')); own(F, 'lamp', items.find(isLamp));
  own(F, 'screen0', tv);
  const screen = F.specs.get('screen0') ? 'screen0' : tv || r.kind === 'living' ? 'tv' : null;
  const empty = F.mark();

  let kept: Item[] = [];
  const start = (gone: (i: Item) => boolean) => {
    F.reset(empty);
    const out = items.filter(gone), tops = out.filter((i) => i.solid).map((i) => ({ q: itemRect(i), h: i.h }));
    kept = items.filter((i) => !gone(i) && !(i.y > 0.2 && i.y < 1.6 && tops.some((t) => i.y <= t.h + 0.15 && inRect(t.q, i.x, i.z))));
    for (const i of kept) {
      const q = itemRect(i);
      if (i.solid) { F.claimed.push(q); F.taken.push(q); F.cells(inset(q, -0.3), (m) => { if (!F.fixed[m]) F.free[m] = 0; }); }
      else if (onFloor(i)) F.chairs.push(inset(q, 0.05));
      else if (i.y > 0.6 && i.d < 0.3) F.hung.push(inset(q, -0.15));
    }
    if (F.goal.length) { F.goal = F.goal.filter((m) => F.free[m]); if (F.goal.length) F.base = F.walk(); }
  };
  const goals = F.goal.slice();
  const begin = (gone: (i: Item) => boolean) => { F.goal = goals; start(gone); };
  const result = () => [...kept, ...F.items];
  const inGroup = (i: Item) => GROUP.has(i.kind) || isSeat(i);

  if (screen && seats.length && screens.length) {
    begin((i) => isScreen(i));
    for (const s of seats.filter(square).sort((a, b) => b.w - a.w)) if (opposite(F, screen, s)) return result();
    if (screens.length === 1 && square(tv)) {
      begin((i) => i.kind === 'lamp');
      if (before(F, tv, ['loveseat', 'armchair'])) return result();
    }
  }
  const sizes = ['sofa', 'loveseat', 'armchair'].filter((k) => F.spec(k));
  for (const spare of [false, true]) {
    const gone = (i: Item) => inGroup(i) || (spare && LESSER.has(i.kind));
    if (screen) {
      begin(gone);
      if (pair(F, screen, sizes)) { dress(F); return result(); }
    }
  }
  if (seats.length) return items.filter((i) => !isScreen(i) || seats.some((c) => watches(c, i)));
  for (const spare of [false, true]) {
    begin((i) => inGroup(i) || (spare && (LESSER.has(i.kind) || /^(desk|table|cafe_table|chair|office_chair)$/.test(i.kind))));
    if (sizes.some((k) => F.along(k, F.edges, (e, t) => -Math.abs(t - e.len / 2), { top: 0, tries: 20, step: 0.25, more: (p) => [['coffee', K.move(p, F.sz(k)[2] / 2 + 0.7)]] }))) { dress(F); return result(); }
  }
  return screens.length || items.some((i) => i.kind === 'rug' || isLamp(i)) ? items.filter((i) => !GROUP.has(i.kind)) : null;
}

const hungScreen = (F: Filler, k: string) => F.spec(k)!.kind === 'wall_tv';
const screenAt = (F: Filler, k: string, e: K.Edge, t: number): K.Piece => (hungScreen(F, k) ? [k, F.by(e, t, k), { y: Math.min(F.spec(k)!.def.y ?? 1.1, 1.2), soft: true }] : [k, F.by(e, t, k)]);
const fitsScreen = (F: Filler, q: K.Piece) => {
  const it = F.make(q)!, box = itemRect(it);
  return F.fits(it) && !F.hung.some((h) => overlaps(h, box)) && !F.taken.some((h) => overlaps(h, inset(box, -0.05)));
};

function opposite(F: Filler, k: string, s: Item) {
  const p = atOf(s), ahead = K.move(p, 1), fx = ahead.x - p.x, fz = ahead.z - p.z, w = F.sz(k)[0];
  const cands: { q: K.Piece; sc: number }[] = [];
  for (const e of F.edges) {
    if (e.f !== K.turn(p.f, 2)) continue;
    const d = (e.o[0] - p.x) * fx + (e.o[1] - p.z) * fz;
    if (d < 1.9 || d > 6.5) continue;
    const o = F.on(e, 0, 0), one = F.on(e, 1, 0), t0 = (p.x - o.x) * (one.x - o.x) + (p.z - o.z) * (one.z - o.z);
    for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
      const t = t0 + off;
      if (Math.abs(off) > d * 0.4 || t < w / 2 + 0.1 || t > e.len - w / 2 - 0.1 || !F.backed(e, t, w, 9)) continue;
      cands.push({ q: screenAt(F, k, e, t), sc: Math.abs(off) + Math.abs(d - 3) * 0.5 });
    }
  }
  cands.sort((a, b) => a.sc - b.sc);
  return cands.some(({ q }) => fitsScreen(F, q) && sight(F, p, q[1]) && F.put([q]));
}

function sight(F: Filler, a: At, b: At) {
  for (const u of [0.25, 0.5, 0.75]) if (!inPoly(F.r.poly, a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u)) return false;
  return true;
}

function before(F: Filler, t: Item, sizes: string[]) {
  const p = atOf(t);
  for (const k of sizes) {
    if (!F.spec(k)) continue;
    for (const d of [2.8, 2.4, 3.2, 2.1, 3.6, 4.2]) for (const off of [0, 0.4, -0.4, 0.8, -0.8]) {
      const q = K.move(p, d, off, 2);
      if (Math.abs(off) <= d * 0.3 && sight(F, p, q) && F.put([[k, q]])) return true;
    }
  }
  return false;
}

function pair(F: Filler, k: string, sizes: string[]) {
  const [w, , td] = F.sz(k);
  const cands: { e: K.Edge; t: number; sc: number }[] = [];
  for (const e of F.edges) for (let t = w / 2 + 0.15; t <= e.len - w / 2 - 0.15; t += 0.35) {
    if (!F.backed(e, t, w, 9)) continue;
    const p = F.on(e, t, 0);
    cands.push({ e, t, sc: Math.abs(t - e.len / 2) * 0.3 + (e.box === F.part.rects[0] ? 0 : 2) - Math.min(F.near(p), 5) * 0.2 });
  }
  cands.sort((a, b) => a.sc - b.sc);
  for (const s of sizes) {
    const sd = F.sz(s)[2];
    let tries = 40;
    for (const c of cands) {
      if (tries <= 0) break;
      const q = screenAt(F, k, c.e, c.t);
      if (!fitsScreen(F, q)) continue;
      for (const d of [2.5, 2.1, 1.8, 3]) {
        const back = d + td / 2 + sd / 2 - 0.4, at = K.move(q[1], back, 0, 2), seat = F.make([s, at])!;
        if (!F.fits(seat) || !sight(F, q[1], at)) continue;
        tries--;
        if (F.put([[s, at], q, ['coffee', K.move(q[1], (back - sd / 2 + td / 2) / 2 + 0.1)]], 2)) return true;
      }
    }
  }
  return false;
}

function dress(F: Filler) {
  const s = F.items[0], p = atOf(s);
  F.deco('rug', K.move(p, 0.9), 0.003, { w: Math.max(1.8, Math.min(s.w + 0.2, 2.6)), d: 1.5 });
  if (!F.sparse) F.put([['lamp', K.move(p, -0.15, s.w / 2 + 0.28)]]) || F.put([['lamp', K.move(p, -0.15, -s.w / 2 - 0.28)]]);
}

function lamps(r: PRoom, items: Item[]): Item[] {
  const stray = items.filter((l) => isLamp(l) && !attended(l, items));
  const out = items.filter((i) => !stray.includes(i));
  const hosts = out.filter((i) => isSeat(i) && i.solid).sort((a, b) => b.w - a.w);
  const ways = r.doors.map((d) => approach(d, r.i, d.gap + 1.2, 0, 2.4));
  for (const l of stray) for (const h of hosts) {
    const [fx, fz] = yawForward(h.yaw);
    if (out.some((o) => isLamp(o) && gap(itemRect(o), itemRect(h)) < 0.6)) continue;
    const spot = [1, -1].map((s): Item => { const o = s * (h.w / 2 + l.w / 2 + 0.08), b = -(h.d / 2 - l.d / 2); return { ...l, x: h.x - fz * o + fx * b, z: h.z + fx * o + fz * b, yaw: yawFromDir(fx, fz) }; })
      .find((c) => {
        const q = itemRect(c);
        return [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]].every(([x, z]) => inPoly(r.poly, x, z)) && !ways.some((w) => overlaps(w, q)) && !out.some((o) => onFloor(o) && overlaps(itemRect(o), q));
      });
    if (spot) { out.push(spot); break; }
  }
  return out;
}
