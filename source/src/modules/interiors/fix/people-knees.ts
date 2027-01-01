import type { XZ } from '../../../core/data.ts';
import { itemRect as bounds, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { inPoly, overlaps, type Rect } from '../geom.ts';
import { leavesAt } from '../v2/doors-leaves.ts';
import type { Choice } from '../match.ts';
import type { Plan } from '../plan.ts';
import { LOW, SLICE, UNDER } from './people-knee-models.ts';

type Box = Pick<Item, 'x' | 'z' | 'y' | 'yaw' | 'w' | 'h' | 'd'>;
type Mark = { position?: number[]; yaw?: number };
const SKIP = new Set(['gym', 'stands', 'garage', 'stairs', 'elevator', 'reserved']);
const ROUND = /round|bistro|table_high/;
const UNFIT = /child|wheel|dental|exam|tablet|car_seat/;
const LEGS: [number, number, number][][] = [
  [[0.3,0.52,-0.14],[0.35,0.52,-0.15],[0.41,0.51,-0.16],[0.46,0.51,-0.16],[0.47,0.4,-0.15],[0.49,0.32,-0.15],[0.5,0.25,-0.14],[0.51,0.17,-0.13],[0.3,0.53,0.14],[0.35,0.52,0.15],[0.41,0.52,0.16],[0.46,0.51,0.17],[0.45,0.41,0.16],[0.44,0.33,0.15],[0.43,0.25,0.14],[0.42,0.17,0.13],[0.47,0.33,0.16],[0.48,0.25,0.16],[0.49,0.17,0.16]],
  [[0.31,0.52,-0.07],[0.36,0.52,-0.07],[0.42,0.51,-0.06],[0.47,0.51,-0.05],[0.46,0.4,-0.03],[0.46,0.33,-0.01],[0.45,0.25,0.01],[0.44,0.17,0.03],[0.29,0.53,0.13],[0.34,0.53,0.14],[0.4,0.52,0.14],[0.45,0.51,0.15],[0.47,0.41,0.12],[0.49,0.34,0.09],[0.5,0.27,0.06],[0.52,0.19,0.04],[0.31,0.53,-0.07],[0.37,0.53,-0.07],[0.42,0.53,-0.06],[0.47,0.53,-0.05],[0.47,0.43,-0.03],[0.46,0.2,0.03],[0.34,0.52,0.14]],
];
const STEP = 0.05, SLIDE = 1.2, BACK = 0.55, TUCK = 0.3, TOL = 0.08, DEEP = 0.15, APART = 0.6;
const FRONTED = /^(bookshelf|wardrobe|dresser|cabinet|washer|fridge|stove|lockers|vending|cooler|tv|fireplace|kitchen_counter|sink|toilet|shower|bathtub|wall_shelf|shelf|stacks|fume_hood)$/;
const SINGLE = 1.45, MOST = 140;
const TRIES: [number, number, number][] = [];
for (let k = -Math.round(SLIDE / STEP); k <= Math.round(SLIDE / STEP); k++) for (let j = 0; j <= Math.round(BACK / STEP); j++) if (k || j) TRIES.push([k * STEP, j * STEP, Math.abs(k * STEP) * 0.5 + j * STEP * 2.5]);
TRIES.sort((a, b) => a[2] - b[2]);
const left = new WeakSet<Item>();
const knees = new WeakMap<Item, number>();
export function withKnees<S extends { items(): object[] }>(s: S, items: () => Item[]): S {
  const read = s.items;
  s.items = () => {
    const now = items();
    return read().map((it, i) => {
      const o = now[i], k = o && knees.get(o);
      return o && left.has(o) ? { ...it, cramped: true } : k ? { ...it, knees: k } : it;
    });
  };
  return s;
}

const decoded = new Map<string, Int32Array>();
function columns(id: string) {
  let c = decoded.get(id);
  if (c) return c;
  const [, , , nx, nz, s] = UNDER[id];
  c = new Int32Array(nx * nz);
  let k = 0;
  for (const t of s.split(' ')) { const [d, n] = t.split('*'), m = n ? Number(n) : 1; c.fill(parseInt(d, 36), k, k + m); k += m; }
  decoded.set(id, c);
  return c;
}

interface Host { it: Item; id: string; c: Int32Array; turn: number; n: number; sx: number; sz: number; sy: number; cos: number; sin: number }
function hostOf(it: Item, chosen: Map<string, Choice>): Host | null {
  const c = it.model && it.y < 0.1 ? chosen.get(it.model) : undefined;
  if (!c || c.lift) return null;
  const id = c.e.id.replace(/^furn_/, ''), u = UNDER[id];
  if (!u) return null;
  const side = Math.abs(Math.sin(c.turn)) > 0.5, n = Math.max(1, c.repeat || 1);
  return { it, id, c: columns(id), turn: c.turn, n, sx: it.w / (side ? u[2] : u[0] * n), sz: it.d / (side ? u[0] * n : u[2]), sy: it.h / u[1], cos: Math.cos(c.turn), sin: Math.sin(c.turn) };
}

function fills(h: Host, x: number, z: number, y: number) {
  const [w, , d, nx, nz] = UNDER[h.id];
  const px = x / h.sx, pz = z / h.sz, mx = px * h.cos - pz * h.sin, mz = px * h.sin + pz * h.cos;
  const j = Math.floor((mz / d + 0.5) * nz), a = (mx / w + h.n / 2);
  if (j < 0 || j >= nz || a < 0 || a >= h.n) return false;
  const k = Math.floor((y / h.sy - LOW) / SLICE);
  return k >= 0 && k < 20 && (h.c[j * nx + Math.min(nx - 1, Math.floor((a % 1) * nx))] & (1 << k)) !== 0;
}

interface Sitter { f: number; r: number; lift: number; turn: number }
function sitterOf(it: Item, chosen: Map<string, Choice>): Sitter {
  const c = it.model ? chosen.get(it.model) : undefined, size = c?.e.scale?.size_m;
  const m = Object.entries((c?.e.extra?.anchors ?? {}) as Record<string, Mark>).find(([k, a]) => /seat/.test(k) && a?.position?.length === 3)?.[1];
  if (!c || !size || !m?.position) return { f: 0, r: 0, lift: it.kind === 'stool' ? Math.max(0, Math.min(0.4, it.h - 0.46)) : 0, turn: 0 };
  const cos = Math.cos(c.turn), sin = Math.sin(c.turn), side = Math.abs(sin) > 0.5, [x, y, z] = m.position;
  return { f: -(z * cos - x * sin) * (it.d / (side ? size[0] : size[2])), r: (x * cos + z * sin) * (it.w / (side ? size[2] : size[0])), lift: Math.max(-0.05, Math.min(0.4, (y * it.h) / size[1] - 0.46)), turn: (Number(m.yaw) || 0) + c.turn };
}

function clash(h: Host, b: Box, s: Sitter, yaw: number, wide = false, stop = 1) {
  const c = Math.cos(b.yaw), n = Math.sin(b.yaw), ox = b.x - n * s.f + c * s.r, oz = b.z - c * s.f - n * s.r;
  const hc = Math.cos(h.it.yaw), hs = Math.sin(h.it.yaw), fc = Math.cos(yaw), fs = Math.sin(yaw);
  const ex = ox - h.it.x, ez = oz - h.it.z, x0 = ex * hc - ez * hs, z0 = ex * hs + ez * hc;
  const rx = Math.cos(yaw - h.it.yaw), rz = -Math.sin(yaw - h.it.yaw);
  let least = 1;
  for (const legs of LEGS) {
    let hit = 0;
    const most = Math.min(least, stop + 0.01) * legs.length;
    for (let k = 0; k < legs.length && hit < most; k++) {
      const l = legs[k];
      if (fills(h, x0 + rz * l[0] + rx * l[2], z0 - rx * l[0] + rz * l[2], l[1] + s.lift)) hit++;
    }
    least = Math.min(least, hit / legs.length);
    if (!least || wide) break;
  }
  return least;
}

const memos = new Map<string, Map<string, number>>();
const movable = (i: Item) => i.y < 0.1 && !i.solid && !!i.seat && (i.kind === 'chair' || i.kind === 'office_chair' || i.kind === 'stool') && i.w < 1.1 && !UNFIT.test(`${i.src ?? ''} ${i.model ?? ''}`);
const body = (i: Item) => i.y < 0.3 && i.h >= 0.25 && (!!i.solid || !!i.seat || (!!i.model && !/rug|mat/.test(i.kind)));

function inside(poly: Parameters<typeof inPoly>[0], b: Box) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2;
  for (const [p, q] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) if (!inPoly(poly, b.x + p * c + q * s, b.z - p * s + q * c)) return false;
  return true;
}

function gapTo(it: Box, x: number, z: number) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - it.w / 2), Math.max(0, Math.abs(dx * s + dz * c) - it.d / 2));
}

function sweeps(plan: Plan, i: number): Rect[] {
  return plan.rooms[i].doors.filter((d) => d.kind !== 'window').map((d) => {
    const leaf = d.kind === 'open' ? 0 : d.w > SINGLE ? d.w / 2 : d.w;
    const z = approach(d, i, d.gap + Math.max(1.1, leaf + 0.1), 0, 4);
    return { x0: z.x0 - 0.08, z0: z.z0 - 0.08, x1: z.x1 + 0.08, z1: z.z1 + 0.08 };
  });
}
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));
const frontOf = (b: Box): Box => ({ x: b.x - Math.sin(b.yaw) * (b.d / 2 + 0.21), z: b.z - Math.cos(b.yaw) * (b.d / 2 + 0.21), y: 0, yaw: b.yaw, w: b.w * 0.9, h: Math.min(b.h, 1.2), d: 0.4 });

function follow(h: Host, from: number, to: number, tops: Item[], over: (a: Box, b: Box, pad?: number) => number) {
  const overlap = (a: Box, b: Box) => over({ ...a, y: 0, h: 1 }, { ...b, y: 0, h: 1 });
  const c = Math.cos(h.it.yaw), s = Math.sin(h.it.yaw), across = (o: Box) => (o.x - h.it.x) * c - (o.z - h.it.z) * s;
  const on = tops.filter((o) => gapTo(h.it, o.x, o.z) === 0), half = h.it.w / 2;
  const pc = on.filter((o) => (o.kind === 'computer' || /laptop/.test(o.model ?? '')) && Math.abs(across(o) - from) < 0.4).sort((a, b) => Math.abs(across(a) - from) - Math.abs(across(b) - from))[0];
  if (!pc) return;
  const x = across(pc), lim = half - pc.w / 2, d = Math.max(-lim, Math.min(lim, x + to - from)) - x;
  if (Math.abs(d) < 0.05) return;
  const at = (o: Item, k: number): Box => ({ ...o, x: o.x + c * k, z: o.z - s * k });
  const moved = at(pc, d), others = on.filter((o) => o !== pc);
  const hit = others.filter((o) => overlap(moved, o) > 0.02 && overlap(moved, o) > overlap(pc, o));
  const plan = hit.map((o) => {
    const k = across(o) > x ? -(pc.w + o.w) / 2 : (pc.w + o.w) / 2, w = Math.max(-half + o.w / 2, Math.min(half - o.w / 2, x + d + k));
    return { o, b: at(o, w - across(o)) };
  });
  for (const { o, b } of plan) if (overlap(b, moved) > 0.03 || others.some((q) => q !== o && overlap(b, plan.find((t) => t.o === q)?.b ?? q) > 0.03)) return;
  for (const { o, b } of plan) { o.x = b.x; o.z = b.z; }
  pc.x = moved.x; pc.z = moved.z;
}

export function fitKnees(plan: Plan, npcs: Npc[], keep: XZ[], chosen: Map<string, Choice>, overlap: (a: Box, b: Box, pad?: number) => number) {
  if (memos.size > 400) memos.clear();
  const by = plan.rooms.map((): Item[] => []);
  const small = plan.rooms.map((): Item[] => []), tops = plan.rooms.map((): Item[] => []);
  for (const it of plan.items) { left.delete(it); knees.delete(it); if (it.h >= 0.25) by[it.room]?.push(it); if (it.y >= 0.3 && it.y < 0.9 && !it.solid && !it.seat && it.w < 0.6) small[it.room]?.push(it); if (it.y >= 0.5 && it.y < 1 && !it.seat && !it.solid && it.w < 1.2) tops[it.room]?.push(it); }
  const hung = plan.doors.flatMap((d) => (leavesAt(plan, d) ?? []).map((l): Box => ({ x: (l.a[0] + l.b[0]) / 2, z: (l.a[1] + l.b[1]) / 2, y: 0, yaw: Math.atan2(l.a[1] - l.b[1], l.b[0] - l.a[0]), w: l.len, h: 2, d: 0.16 })));
  const onLane = (b: Box) => plan.lanes.has(plan.grid.idx(b.x, b.z));
  const busy = [...keep, ...plan.exits.map((e) => e.spot), ...plan.links.map((l) => l.spot)];
  by.forEach((items, i) => {
    const r = plan.rooms[i];
    if (SKIP.has(r.kind) || r.src.home || Array.isArray(r.src.furniture)) return;
    const hosts = items.map((it) => hostOf(it, chosen)).filter((h): h is Host => !!h);
    if (!hosts.length) return;
    const all = items.filter(body);
    let zones: Rect[] | undefined;
    const fronts = all.filter((o) => FRONTED.test(o.kind) && !o.seat && !o.parts && o.h > 0.3).map(frontOf);
    const walls = r.walls.flatMap((w) => plan.solids(w).map(([t0, t1]): Box => ({ x: w.a[0] + w.dx * (t0 + t1) / 2, z: w.a[1] + w.dz * (t0 + t1) / 2, y: 0, yaw: Math.atan2(-w.dz, w.dx), w: t1 - t0, h: 2, d: 0.1 })));
    const kept = [...fronts, ...walls, ...hung.filter((l) => l.x > r.box.x0 - 1 && l.x < r.box.x1 + 1 && l.z > r.box.z0 - 1 && l.z < r.box.z1 + 1)];
    const seatedAt = (it: Item) => {
      const s = sitterOf(it, chosen);
      const h = hosts.filter((o) => gapTo(o.it, it.x, it.z) < 0.5).sort((a, b) => gapTo(a.it, it.x, it.z) - gapTo(b.it, it.x, it.z))[0];
      if (!h) return null;
      const c = Math.cos(h.it.yaw), n = Math.sin(h.it.yaw), dx = it.x - h.it.x, dz = it.z - h.it.z;
      const x = dx * c - dz * n, z = dx * n + dz * c, round = ROUND.test(h.id);
      const end = Math.abs(x) - h.it.w / 2 > Math.abs(z) - h.it.d / 2;
      const len = Math.hypot(x, z) || 1, ox = round ? x / len : end ? Math.sign(x) : 0, oz = round ? z / len : end ? 0 : Math.sign(z);
      const nx = ox * c + oz * n, nz = -ox * n + oz * c, inward = Math.atan2(nx, nz);
      const bare = it.kind === 'stool' && it.h - (s.lift + 0.46) < 0.1;
      const yaw = bare ? (h.it.w <= 1.5 ? Math.atan2(dx, dz) : h.it.yaw + (z < 0 ? Math.PI : 0)) : it.yaw + s.turn;
      if (Math.cos(yaw - inward) < 0.7) return null;
      return { it, s, h, x, z, ox, oz, round, end, yaw, bare, bad: clash(h, it, s, yaw) };
    };
    const seated = items.filter(movable).map(seatedAt).filter((q): q is NonNullable<typeof q> => !!q);
    const stuck = seated.filter((q) => q.bad > TOL);
    if (!stuck.length) return;
    const onSeat = small[i];
    const move = (it: Item, b: Box) => {
      for (const p of npcs) if (p.role === 'sit' && Math.hypot(p.x - it.x, p.z - it.z) < 0.05) { p.x += b.x - it.x; p.z += b.z - it.z; p.yaw += b.yaw - it.yaw; }
      for (const o of onSeat) if (gapTo(it, o.x, o.z) === 0 && o.y <= it.h && !hosts.some((h) => gapTo(h.it, o.x, o.z) === 0)) { o.x += b.x - it.x; o.z += b.z - it.z; }
      it.x = b.x; it.z = b.z; it.yaw = b.yaw;
    };
    const waiting = new Set(stuck.map((q) => q.it)), pulled = new Set<Item>(), used = seated.filter((q) => q.bad <= TOL).map((q) => q.it);
    const spots = new Map<Item, { b: Box; cost: number; yaw: number; back: number; edge: boolean }[]>();
    const find = (q: (typeof seated)[number]) => {
      const rel = Math.round(Math.atan2(Math.sin(q.yaw - q.h.it.yaw), Math.cos(q.yaw - q.h.it.yaw)) * 10) / 10, c0 = Math.cos(q.h.it.yaw), n0 = Math.sin(q.h.it.yaw);
      const mk = `${q.h.it.model},${q.h.it.w.toFixed(2)},${q.h.it.d.toFixed(2)},${q.h.it.h.toFixed(2)},${rel},${q.s.lift.toFixed(2)}`;
      const ic = Math.cos(q.it.yaw), is = Math.sin(q.it.yaw), fx = -is * q.s.f + ic * q.s.r, fz = -ic * q.s.f - is * q.s.r, sx = fx * c0 - fz * n0, sz = fx * n0 + fz * c0;
      let memo = memos.get(mk);
      if (!memo) memos.set(mk, (memo = new Map()));
      const { it, s, h, x, z, round, end } = q, c = Math.cos(h.it.yaw), n = Math.sin(h.it.yaw), list: { b: Box; cost: number; yaw: number; back: number; edge: boolean }[] = [];
      let roomy = 0;
      const half = (end ? h.it.d : h.it.w) / 2, len = Math.hypot(x, z) || 1, a0 = Math.atan2(z, x);
      for (const [slide, back, cost] of TRIES) {
        let px: number, pz: number, turn = 0;
        if (round) {
          turn = -slide / len;
          px = Math.cos(a0 - turn) * (len + back); pz = Math.sin(a0 - turn) * (len + back);
        } else {
          px = x + q.ox * back + (end ? 0 : slide); pz = z + q.oz * back + (end ? slide : 0);
          if (Math.abs(end ? pz : px) > half - 0.2) continue;
        }
        const ct = Math.cos(turn), st = Math.sin(turn), mx = Math.round((px + sx * ct + sz * st) * 25), mz = Math.round((pz - sx * st + sz * ct) * 25);
        const key = `${mx},${mz},${Math.round(turn * 25)}`;
        let v = memo.get(key);
        if (v === undefined) {
          const lx = mx / 25, lz = mz / 25, at = { ...it, x: h.it.x + lx * c + lz * n, z: h.it.z - lx * n + lz * c };
          const yaw = q.bare && h.it.w <= 1.5 ? Math.atan2(at.x - h.it.x, at.z - h.it.z) : q.bare ? q.yaw : h.it.yaw + rel + turn;
          const on = { f: 0, r: 0, lift: s.lift, turn: 0 };
          const state = (i: number, j: number) => {
            const k = `${i},${j},${Math.round(turn * 25)}s`;
            let e = memo.get(k);
            if (e === undefined) {
              const o = { ...it, x: h.it.x + (i / 25) * c + (j / 25) * n, z: h.it.z - (i / 25) * n + (j / 25) * c };
              e = clash(h, o, on, yaw, true, TOL) <= TOL ? 2 : clash(h, o, on, yaw, false, TOL) <= TOL ? 1 : 0;
              memo.set(k, e);
            }
            return e;
          };
          const here = state(mx, mz);
          if (here) {
            const ux = Math.cos(yaw - h.it.yaw) * 1.5, uz = -Math.sin(yaw - h.it.yaw) * 1.5;
            const reach = (k: number) => { let i = 0; while (i < 10 && state(Math.round(mx + k * (i + 1) * ux), Math.round(mz + k * (i + 1) * uz)) >= here) i++; return i; };
            const l = round ? 10 : reach(-1), r = round ? 10 : reach(1), hole = l < 10 && r < 10;
            v = (here > 1 ? 0 : 0.3) + (Math.min(l, r) < 2 ? 0.2 : 0) + (hole ? Math.abs(l - r) * 0.08 : 0);
          } else v = 9;
          memo.set(key, v);
        }
        if (v > 1.5) continue;
        const b = { ...it, x: h.it.x + px * c + pz * n, z: h.it.z - px * n + pz * c, yaw: it.yaw + turn };
        list.push({ b, cost: cost + v, yaw: q.bare && h.it.w <= 1.5 ? Math.atan2(b.x - h.it.x, b.z - h.it.z) : q.bare ? q.yaw : q.yaw + turn, back, edge: v > 0.15 });
        if (++roomy >= MOST) break;
      }
      return list.sort((a, b) => a.cost - b.cost);
    };
    for (const q of stuck) spots.set(q.it, find(q));
    const of = new Map(stuck.map((q) => [q.it, q]));
    stuck.sort((a, b) => (spots.get(a.it)![0]?.cost ?? 9) - (spots.get(b.it)![0]?.cost ?? 9));
    for (const { it } of stuck) {
      const q = of.get(it)!, { h } = q, was = overlap(it, h.it);
      if (q.bad <= TOL) { waiting.delete(it); continue; }
      zones ??= sweeps(plan, i);
      const was0 = bounds(it), had = zones.map((z) => shared(z, was0)), reach = SLIDE + BACK + 0.8;
      const close = (o: Box) => Math.hypot(o.x - it.x, o.z - it.z) < reach + (o.w + o.d) / 2;
      const keptNear = kept.filter(close), near = all.filter((o) => o !== it && close(o));
      const clear = (b: Box) => {
        if (!inside(r.poly, b) || (onLane(b) && !onLane(it))) return false;
        const box = bounds(b);
        if (zones!.some((z, k) => overlaps(z, box) && shared(z, box) > had[k] + 1e-6)) return false;
        return !keptNear.some((k) => { const v = overlap(b, k); return v > 0.03 && v > overlap(it, k) + 1e-6; });
      };
      const ok = (b: Box, pass: boolean) => {
        if (!clear(b)) return false;
        if (busy.some((p) => Math.hypot(p[0] - b.x, p[1] - b.z) < 0.8 && Math.hypot(p[0] - b.x, p[1] - b.z) < Math.hypot(p[0] - it.x, p[1] - it.z))) return false;
        if (npcs.some((p) => p.role !== 'sit' && p.room === i && Math.hypot(p.x - b.x, p.z - b.z) < 0.5)) return false;
        return !near.some((o) => {
          if (o === h.it) return overlap(b, o) > Math.max(TUCK, was);
          if (pass && waiting.has(o)) return false;
          if (o.seat && Math.hypot(o.x - b.x, o.z - b.z) < Math.min(APART, Math.hypot(o.x - it.x, o.z - it.z)) - 1e-6) return true;
          const v = overlap(b, o, o.seat ? 0.03 : 0);
          return v > 0.03 && v > overlap(it, o);
        });
      };
      const list = spots.get(it)!;
      waiting.delete(it);
      const fits = ({ b, yaw, edge }: { b: Box; yaw: number; edge: boolean }, pass: boolean) => {
        if (edge && used.some((o) => Math.hypot(o.x - b.x, o.z - b.z) < 0.9 && Math.hypot(o.x - h.it.x, o.z - h.it.z) < Math.hypot(h.it.w, h.it.d) / 2 + 0.5)) return false;
        return ok(b, pass) && clash(h, b, q.s, yaw) <= TOL;
      };
      let to = list.find((t) => fits(t, true));
      if (to) {
        const b = to.b, inWay = [...waiting].filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < Math.min(APART, Math.hypot(o.x - it.x, o.z - it.z)) - 1e-6 || overlap(b, o, 0.03) > 0.03);
        if (inWay.length > 1) to = list.find((t) => fits(t, false));
        else if (inWay.length) {
          const o = inWay[0], at = { ...o, x: it.x, z: it.z, yaw: it.yaw };
          const blocked = of.get(o)!.h !== h || Math.hypot(at.x - b.x, at.z - b.z) < APART || !clear(at) || near.some((p) => p !== o && p !== h.it && overlap(at, p) > 0.05);
          if (blocked) to = list.find((t) => fits(t, false));
          else {
            const old = { ...o };
            move(o, at);
            const now = seatedAt(o);
            if (!now || now.h !== h) { move(o, old); to = list.find((t) => fits(t, false)); } else { of.set(o, now); spots.set(o, find(now)); }
          }
        }
      }
      if (!to) { if (q.bad > DEEP) left.add(it); continue; }
      if (h.it.kind === 'desk' && !q.end) follow(h, q.x, (to.b.x - h.it.x) * Math.cos(h.it.yaw) - (to.b.z - h.it.z) * Math.sin(h.it.yaw), tops[i], overlap);
      move(it, to.b);
      if (to.back >= 0.2) pulled.add(it); else used.push(it);
    }
    const mixed = new Set(stuck.filter(({ it }) => pulled.has(it)).map(({ it }) => of.get(it)!.h));
    for (const q of seated) {
      const h = (of.get(q.it) ?? q).h;
      if (mixed.has(h)) knees.set(q.it, (hosts.indexOf(h) + 1) * (pulled.has(q.it) ? -1 : 1));
    }
  });
}

export function kneeClash(it: Item, items: Item[], chosen: Map<string, Choice>) {
  const s = sitterOf(it, chosen);
  let bad = 0;
  for (const o of items) {
    if (o === it || gapTo(o, it.x, it.z) > 0.8) continue;
    const h = hostOf(o, chosen);
    if (!h) continue;
    const bare = it.kind === 'stool' && it.h - (s.lift + 0.46) < 0.1;
    const c = Math.cos(o.yaw), n = Math.sin(o.yaw), dx = it.x - o.x, dz = it.z - o.z, z = dx * n + dz * c;
    const yaw = !bare ? it.yaw + s.turn : o.w <= 1.5 ? Math.atan2(dx, dz) : o.yaw + (z < 0 ? Math.PI : 0);
    bad = Math.max(bad, clash(h, it, s, yaw));
  }
  return bad;
}
