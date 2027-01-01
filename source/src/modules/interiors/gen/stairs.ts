import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { shaftOf } from '../fix/cores-liftfront.ts';
import { keepsPrompt, standAt } from '../climb/clearway-stand.ts';
import type { Stair } from '../furnish.ts';
import { inRect, inset, rCenter, rd, rw, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, PLink, PRoom, Plan } from '../plan.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const cellOf = (p: Plan, [x, z]: XZ) => p.grid.idx(x, z);

const WET: Kind[] = ['restroom', 'bathroom'];
const SHUT: Kind[] = ['dorm', 'bedroom', 'apartment', 'locker', 'office', 'classroom', 'meeting', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'laundry', 'clinic', 'stairs'];

export function rehouse(p: Plan) {
  const parts = p.wings.length ? p.starts().map((k) => p.flood([k])) : null;
  for (const l of p.links) {
    const r = p.rooms[l.room];
    if (!r) continue;
    const lift = l.kind === 'elevator';
    if (!WET.includes(r.kind) && !(lift && SHUT.includes(r.kind) && r.area < 150)) continue;
    const here = parts?.find((m) => m[cellOf(p, l.spot)]);
    const taken = p.links.filter((o) => o !== l);
    const free = (k: number) => !!p.reach[k] && (!here || !!here[k]);
    let k = -1;
    if (lift) {
      const shaft = (q: number) => free(q) && p.rooms[p.cellRoom[q]].kind === 'elevator' && !taken.some((o) => o.kind === 'elevator' && o.room === p.cellRoom[q]);
      k = p.nearest(l.at[0], l.at[1], 10, shaft);
    }
    if (k < 0) {
      const hall = (room: number) => (q: number) => {
        if (!free(q) || !isCirculation(p.rooms[p.cellRoom[q]].kind) || !p.roomy(q, room)) return false;
        const c = p.pt(q);
        return !taken.some((o) => gap(o.spot, c) < 2.6) && !p.exits.some((e) => gap(e.spot, c) < 2);
      };
      k = p.nearest(l.at[0], l.at[1], 16, hall(0.4));
      if (k < 0) k = p.nearest(l.at[0], l.at[1], 16, hall(0.2));
    }
    if (k < 0) continue;
    l.spot = p.pt(k); l.room = p.cellRoom[k];
    const to = p.rooms[l.room], d = to.kind === 'elevator' ? to.doors.find((q) => q.b >= 0) : undefined;
    if (d) { const n = into(d, to.i); l.n = [-n[0], -n[1]]; }
  }
}

 
export function ahead(p: Plan, [x, z]: XZ, yaw: number, over = false, max = 12) {
  const [fx, fz] = yawForward(yaw);
  for (let d = 0.2; d < max; d += 0.2) {
    const k = p.grid.idx(x + fx * d, z + fz * d);
    if (k < 0 || p.cellRoom[k] < 0 || (over ? p.block[k] === 1 : p.block[k] !== 0)) return d - 0.2;
  }
  return max;
}

export function onward(p: Plan, at: XZ, lean: number, barred?: number) {
  if (ahead(p, at, lean) >= 4) return lean;
  const N = 48, ring = (i: number) => (i + N) % N, tries = Array.from({ length: N }, (_, i) => lean + (i / N) * Math.PI * 2);
  const walk = tries.map((a) => ahead(p, at, a)), most = Math.max(...walk);
  let best = 0, bs = -Infinity;
  tries.forEach((a, i) => {
    const back = barred !== undefined && Math.cos(a - barred) > 0.75;
    if (walk[i] < Math.min(2.4, most)) return;
    const far = ahead(p, at, a, true), behind = ahead(p, at, a + Math.PI, true, 2), wide = Math.min(walk[ring(i + 2)], walk[ring(i - 2)]);
    const s = walk[i] * 2 + far * 0.6 + wide * 0.5 + behind * 0.8 + Math.cos(a - lean) * 0.8 + (walk[i] >= 3.2 ? 6 : 0) - (back ? 14 : 0);
    if (s > bs) { bs = s; best = i; }
  });
  return tries[best];
}

export interface Arrival { at: XZ; yaw: number }
const arrivals = new WeakMap<PLink, Arrival & { from: XZ }>();
const BEHIND: Kind[] = ['stairs', 'storage', 'mechanical'];
const core = (r: PRoom | undefined) => r?.kind === 'stairs' || r?.kind === 'elevator';

export function arrival(p: Plan, l: PLink): Arrival {
  const held = standAt(p, l); if (held) return held;
  const hit = arrivals.get(l);
  if (hit?.from === l.spot && p.reach[cellOf(p, hit.at)]) return hit;
  const r = p.rooms[shaftOf(l)] ?? p.rooms[p.cellRoom[cellOf(p, l.spot)]] ?? p.rooms[l.room];
  const lean = yawFromDir(l.n[0], l.n[1]);
  let got = null as Arrival | null, best = -Infinity;
  const weigh = (k: number, face: number, barred?: number, cost = 0) => {
    if (k < 0 || best >= 4) return;
    const at = p.pt(k), yaw = onward(p, at, face, barred), v = ahead(p, at, yaw) - cost;
    if (v > best + 0.5) { best = v; got = { at, yaw }; }
  };
  const around = (o: XZ, room: number, face: number, barred?: number, cost = 0) => {
    for (const t of [0.8, 1.5, 2.2]) for (let i = 0; i < 8 && best < 3; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (ahead(p, o, a, false, t) < t - 0.2) continue;
      const [fx, fz] = yawForward(a), k = cellOf(p, [o[0] + fx * t, o[1] + fz * t]);
      if (p.reach[k] && p.cellRoom[k] === room) weigh(k, face, barred, cost + t * 0.5);
    }
  };
  if (core(r)) {
    const dull = (k: Kind) => (isCirculation(k) ? 0 : WET.includes(k) || k === 'elevator' ? 50 : BEHIND.includes(k) ? 20 : 8);
    const ways = (i: number) => p.rooms[i].doors.filter((d) => d.b >= 0 && d.kind !== 'exit' && p.rooms[across(d, i)]?.reached).map((d) => ({ d, from: i }));
    let exits = ways(r.i);
    const back = exits.filter((w) => BEHIND.includes(p.rooms[across(w.d, w.from)].kind) && p.rooms[across(w.d, w.from)].area < 80);
    if (!exits.some((w) => dull(p.rooms[across(w.d, w.from)].kind) < 20)) exits = [...back.flatMap((w) => ways(across(w.d, w.from))).filter((w) => dull(p.rooms[across(w.d, w.from)].kind) < 20 && gap(w.d.at, l.spot) < 10), ...exits];
    const rank = (w: { d: Door; from: number }) => gap(w.d.at, l.spot) + dull(p.rooms[across(w.d, w.from)].kind) + (w.from === r.i ? 0 : 4);
    for (const w of exits.sort((m, n) => rank(m) - rank(n))) {
      if (best >= 2.5) break;
      const d = w.d, n = into(d, w.from), o = across(d, w.from), out = yawFromDir(-n[0], -n[1]);
      let first = -1;
      for (const t of [1.5, 1.1, 2, 0.8]) {
        const g = t + d.gap, k = p.nearest(d.at[0] - n[0] * g, d.at[1] - n[1] * g, 0.7, (q) => !!p.reach[q] && p.cellRoom[q] === o);
        if (k >= 0 && first < 0) first = k;
        weigh(k, out, out + Math.PI);
      }
      if (first >= 0 && best < 3) around(p.pt(first), o, out, out + Math.PI);
    }
  }
  if (best < 2.2) {
    const cost = got ? 1 : 0, k = cellOf(p, l.spot);
    if (k >= 0 && p.reach[k]) weigh(k, lean, undefined, cost);
    else weigh(p.nearest(l.spot[0], l.spot[1], 3), lean, undefined, cost);
    around(l.spot, shaftOf(l) >= 0 ? p.cellRoom[k] : r?.i ?? -1, lean, undefined, cost);
  }
  let out: Arrival = got ?? { at: l.spot, yaw: lean };
  if (got && ahead(p, out.at, out.yaw + Math.PI, true, 2) < 1.6 && ahead(p, out.at, out.yaw) > 5) {
    const [fx, fz] = yawForward(out.yaw), k = cellOf(p, [out.at[0] + fx, out.at[1] + fz]);
    if (p.reach[k] && p.cellRoom[k] === p.cellRoom[cellOf(p, out.at)] && p.roomy(k, 0.4)) out = { at: p.pt(k), yaw: out.yaw };
  }
  arrivals.set(l, { ...out, from: l.spot });
  return out;
}

const GRAND = /grand|monument|ceremon|\bopen\b|atrium|imperial|great stair|feature stair|floating/i;
export const isGrand = (r: PRoom | undefined) => r?.kind === 'stairs' && GRAND.test(r.src.name ?? '') && !/private/i.test(r.src.name ?? '');

export function openGrandStairs(p: Plan) {
  for (const r of p.rooms) {
    if (!isGrand(r)) continue;
    const hosts = r.doors.filter((d) => d.b >= 0 && !d.gap && d.wall.len >= 1.8 && d.wall.cuts.length === 1 && d.kind !== 'exit');
    const worth = (d: Door) => { const o = p.rooms[across(d, r.i)]; return (isCirculation(o.kind) ? 100 : ['lounge', 'library', 'gallery', 'dining', 'living'].includes(o.kind) ? 50 : 0) + d.wall.len; };
    const d = hosts.sort((a, b) => worth(b) - worth(a))[0];
    if (!d || worth(d) < 50) continue;
    const w = d.wall, m = w.len > 4 ? 0.3 : 0.15, h = Math.max(2.3, p.height - 0.3), c = w.cuts[0];
    Object.assign(c, { t0: m, t1: w.len - m, y1: Math.min(h, p.height), kind: 'open' });
    Object.assign(d, { at: [w.a[0] + (w.dx * w.len) / 2, w.a[1] + (w.dz * w.len) / 2], w: w.len - 2 * m, h: c.y1, kind: 'open' });
    r.doors = [d, ...r.doors.filter((q) => q !== d)];
  }
}

function passes(p: Plan, r: PRoom, doors: Door[], box: Rect) {
  const b = inset(box, -0.3), S = 0.2, x0 = r.box.x0, z0 = r.box.z0, W = Math.ceil(rw(r.box) / S), H = Math.ceil(rd(r.box) / S);
  const open = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S, k = p.grid.idx(x, z);
    if (k >= 0 && p.cellRoom[k] === r.i && p.reach[k] && !inRect(b, x, z)) open[j * W + i] = 1;
  }
  const cell = (d: Door) => {
    const n = into(d, r.i), x = d.at[0] + n[0] * 0.5, z = d.at[1] + n[1] * 0.5;
    let best = -1, bd = 1;
    for (let c = 0; c < W * H; c++) if (open[c]) { const e = Math.hypot(x0 + ((c % W) + 0.5) * S - x, z0 + (((c / W) | 0) + 0.5) * S - z); if (e < bd) { bd = e; best = c; } }
    return best;
  };
  const ends = doors.map(cell);
  if (ends.some((c) => c < 0)) return false;
  const q = [ends[0]]; open[ends[0]] = 2;
  for (const c of q) for (const m of [(c % W) ? c - 1 : -1, (c % W) < W - 1 ? c + 1 : -1, c - W, c + W]) if (open[m] === 1) { open[m] = 2; q.push(m); }
  return ends.every((c) => open[c] === 2);
}

export function hallOfStair(p: Plan, r: PRoom): PRoom | undefined {
  const d = r.doors[0];
  return isGrand(r) && d?.kind === 'open' && d.b >= 0 ? p.rooms[across(d, r.i)] : undefined;
}

export function spareFlight(p: Plan, l: PLink, rect: (s: Stair, pad?: number) => Rect): Stair | null {
  const r = p.rooms[l.room], b = inset(r.inner, 0.12), [cx, cz] = rCenter(b), doors = r.doors.filter((d) => d.kind !== 'window');
  if (!doors.length || Math.max(rw(b), rd(b)) < 2.6 || Math.min(rw(b), rd(b)) < 0.9) return null;
  let best: Stair | null = null, bs = 0;
  for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]] as XZ[]) {
    const len = dir[0] ? rw(b) : rd(b), wid = dir[0] ? rd(b) : rw(b), sx = -dir[1], sz = dir[0];
    for (let run = Math.min(4.2, len - 1); run >= 1.4; run -= 0.3) {
      if (best && run < best.run - 0.5) break;
      for (const w of wid > 2.1 ? [1.4, 1.1] : [Math.min(1.4, wid - 0.04)]) for (const side of [1, -1, 0]) {
        const off = side * (wid - w) / 2, s0 = len / 2 - run;
        const o: XZ = [cx + dir[0] * s0 + sx * off, cz + dir[1] * s0 + sz * off];
        const st: Stair = { link: l, o, yaw: yawFromDir(dir[0], dir[1]), w, run, rise: Math.min(run * 0.65, p.height - 0.4), back: 0, half: 0, at: [o[0] - dir[0] * 0.6, o[1] - dir[1] * 0.6] };
        const score = run * Math.min(w, 1.3) - gap(st.at, doors[0].at) * 0.3 - (side ? 0 : 0.1);
        if (score <= bs) continue;
        const box = rect(st, 0.1), k = cellOf(p, st.at);
        if (doors.some((d) => { const n = into(d, r.i); return inRect(box, d.at[0] + n[0] * 0.5, d.at[1] + n[1] * 0.5, 0.35); })) continue;
        if (!p.reach[k] || p.cellRoom[k] !== r.i || !passes(p, r, doors, rect(st))) continue;
        best = st; bs = score;
      }
    }
  }
  return best;
}

let landed: { link: WeakRef<PLink>; floor: WeakRef<Plan> } | null = null;

export function comeOff(p: Plan, l: PLink) { landed = { link: new WeakRef(l), floor: new WeakRef(p) }; return arrival(p, l); }

export function linkPrompts<T extends Interaction>(p: Plan, l: PLink, y: number, to: { add(q: T): () => void }): (q: T) => () => void {
  const add = (q: T) => to.add(q);
  const { at } = arrival(p, l), [x, z] = p.frame.toWorld(at[0], at[1]), here = { x, y, z };
  return (q) => {
    const off = add(q), c = q.at;
    if (c && keepsPrompt(l)) { const more = add({ ...q, at: here, radius: 1.6, reach: undefined, priority: -1 }); return () => { off(); more(); }; }
    if (!c || typeof c === 'function' || Math.hypot(c.x - x, c.z - z) < (q.radius ?? 2) - 0.4) return off;
    const more = add({ ...q, at: here, radius: 1.3, reach: undefined, priority: -0.5, enabled: () => landed?.floor.deref() === p && landed.link.deref() === l && (q.enabled?.() ?? true) });
    return () => { off(); more(); };
  };
}
