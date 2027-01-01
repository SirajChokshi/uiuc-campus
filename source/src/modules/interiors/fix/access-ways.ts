
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { Grid, edgeDist, inPoly, rArea, rectOf, type Frame2 } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';
import { inSuite, isBed, isCommons, isWet } from './access-halls.ts';
import { Sheet, type Rm, type Terms } from './access-paths.ts';

const HOSTS = /^(academic|lab|office|school|civic)$/;
const LEFT = /^(parking|garage|stadium|arena|warehouse|industrial|barn|kiosk|tower|press_box|observatory|utility|greenhouse|retail|restaurant|fast_food|bar|cafe|convenience|grocery|salon|pharmacy|auto_shop|laundry|mixed_use|transit|museum)$/;
const WORK = new Set<Kind>(['office', 'meeting', 'classroom', 'lab', 'computer_lab', 'studio', 'music']);
const OPEN = new Set<Kind>(['open_office', 'lounge', 'library', 'gallery', 'dining', 'ballroom', 'living', 'stairs', 'cafe', 'gym', 'fitness', 'workshop', 'game_room']);
const BACK = new Set<Kind>(['storage', 'mechanical', 'locker', 'elevator', 'laundry', 'garage', 'reserved']);
const PRICE: Partial<Record<Kind, number>> = { storage: 0.8, mechanical: 1, office: 1.2, meeting: 1.3, classroom: 1.6, lab: 1.6, computer_lab: 1.6, studio: 1.8, music: 1.8, open_office: 1.6, lounge: 1.6, kitchen: 1.8 };
const HOUSE: Partial<Record<Kind, number>> = { restroom: 1, bathroom: 1, storage: 1.2, mechanical: 1.5, office: 2, meeting: 2.2, bedroom: 2.2, dorm: 2.2, lounge: 2.2, laundry: 2, classroom: 2.5 };

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>(), laid = new WeakMap<InteriorFloor, [string, string][]>();
const curated = (o: object | undefined) => !!(o as { curated?: unknown } | undefined)?.curated;
export function allowWays(L: InteriorLayout, skip: boolean) {
  const s = L.provenance?.status;
  if (!skip && !fitSkips(L.buildingId) && s !== 'fixture' && s !== 'verified' && !LEFT.test(String(L.kind))) allowed.add(L);
}
export function layWays(L: InteriorLayout, i: number, F: Frame2, probe: () => Plan) {
  const f = L.floors[i];
  if (!allowed.has(L) || done.has(f)) return;
  done.add(f);
  if (curated(f) || f.rooms.length < 3 || f.rooms.some((r) => r?.home || r?.kind === 'reserved')) return;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const host = String(L.kind ?? ''), kinds = f.rooms.map((r) => (r?.polygon && r.kind !== 'void' ? normKind(r.kind, host) : null));
    if (HOSTS.test(host) && kinds.some((k) => k && isCirculation(k)) && kinds.filter((k) => k && WORK.has(k)).length >= 3 && rArea(rectOf(f.rooms.flatMap((r) => r.polygon?.[0] ?? []))) < 30000) {
      const joints = joinHalls(L, i, F);
      if (joints) laid.set(f, joints);
    }
    if (kinds.some((k) => k && isWet(k)) && f.rooms.length <= 45 && doubtful(L, i, kinds)) bypass(L, i, F, probe());
  } catch (err) { Object.assign(f, was); laid.delete(f); console.warn(`[interiors] could not lay corridors in ${L.buildingId}`, err); }
}

const fixed = (r: InteriorRoom) => !!(r.unit || r.home || r.tenant || r.furniture?.length || r.verified || curated(r) || curated(r.space) || (r.space && !r.spaceOf && !r.space.shared));
const linksOn = (L: InteriorLayout, i: number) => [...(L.floors[i + 1] ? L.floors[i].links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at);
const isBack = (k: Kind) => k === 'storage' || k === 'mechanical';
const NONE: Terms = { cost: 0, least: 0, thin: 0, spare: false };

function terms(table: Partial<Record<Kind, number>>, share: number) {
  return (k: Kind, r: InteriorRoom, a: number): Terms => {
    const cost = fixed(r) || inSuite(r) ? 0 : table[k] ?? 0;
    if (!cost) return NONE;
    if (isBack(k)) return { cost, least: 5, thin: 1.5, spare: !r.name && !r.number && a < 30 };
    if (isWet(k)) return { cost, least: Math.max(3.5, a * 0.5), thin: 1.5, spare: false };
    return { cost, least: Math.max(isBed(k) ? 8 : 7, a * share), thin: isBed(k) ? 2.2 : 2.1, spare: false };
  };
}

function joinHalls(L: InteriorLayout, i: number, F: Frame2) {
  const f = L.floors[i], links = linksOn(L, i).map((l) => F.toLocal(l.at[0], l.at[1]));
  const S = new Sheet(f, F, String(L.kind), 0.45, 4, links, 'link', terms(PRICE, 0.55)), R = S.rooms;
  const work = (n: number) => WORK.has(R[n].k) && !R[n].r.unit && !R[n].r.tenant && !R[n].gone;
  const pass = (n: number) => R[n].way || (OPEN.has(R[n].k) && !R[n].r.unit && !R[n].r.tenant);
  const all = () => R.map((_, n) => n).filter((n) => !R[n].gone);

  const depths = (from: number[]) => {
    const d = new Int32Array(R.length).fill(99), q = from.slice();
    for (const n of q) d[n] = -1;
    for (let h = 0; h < q.length; h++) {
      const u = q[h], next = pass(u) ? d[u] : d[u] + 1;
      for (const [v, len] of S.adj[u]) if (len >= 1.5 && next < d[v] && R[v].k !== 'elevator') { d[v] = next; if (next === d[u]) q.splice(h + 1, 0, v); else q.push(v); }
    }
    return d;
  };
  const nets = () => {
    const of = new Int32Array(R.length).fill(-1), out: { list: number[]; a: number }[] = [];
    for (const n of all()) {
      if (!R[n].way || of[n] >= 0) continue;
      const list = [n]; of[n] = out.length;
      let a = 0;
      for (const u of list) { a += R[u].a; for (const [v, len] of S.adj[u]) if (R[v].way && len >= 1 && of[v] < 0) { of[v] = of[n]; list.push(v); } }
      out.push({ list, a });
    }
    return out.sort((m, o) => o.a - m.a);
  };
  const first = nets()[0];
  if (!first || first.a < 12) return null;
  const live = new Set(first.list);
  const grow = () => {
    const q = [...live];
    for (const u of q) for (const [v, len] of S.adj[u]) if (R[v].way && len >= 1 && !live.has(v)) { live.add(v); q.push(v); }
  };
  const keep = (n: number) => S.adj[n].some(([v, len]) => live.has(v) && len >= 1.5);
  let count = 0;

  const tried = new Set<number>();
  for (let again = true; again && count < 8;) {
    again = false;
    let d = depths([...live]);
    for (const net of nets()) {
      const id = net.list[0];
      if (live.has(id) || tried.has(id) || net.a < 6) continue;
      if (d[id] === 99) { for (const n of net.list) live.add(n); d = depths([...live]); continue; }
      if (d[id] < 1) { for (const n of net.list) live.add(n); continue; }
      const set = new Set(net.list);
      const got = S.connect({ from: (n) => live.has(n), to: (n) => set.has(n), far: 60, keep, split: true, near: (n) => work(n) && d[n] >= 1 });
      if (got < 0) { tried.add(id); continue; }
      live.add(got); grow(); count++; again = true;
      break;
    }
  }

  const given = new Set<number>();
  for (let round = 0; round < 6; round++) {
    const halls = all().filter((n) => R[n].way), d = depths(halls);
    const deep = all().filter((n) => work(n) && d[n] >= 2 && d[n] < 99 && !given.has(n) && R[n].a >= 8).sort((m, o) => d[o] - d[m] || R[o].a - R[m].a);
    if (!deep.length) break;
    const t = deep[0];
    given.add(t);
    const ask = { from: (n: number) => R[n].way, far: 32, keep: (n: number) => d[n] === 0, near: (n: number) => work(n) && d[n] >= 1 && d[n] < 99 };
    const before = new Set(S.adj[t].filter(([v, len]) => len >= 1.5 && d[v] === d[t] - 1 && work(v)).map(([v]) => v));
    const got = S.connect({ ...ask, to: (n) => n === t });
    if (got >= 0 || (before.size && S.connect({ ...ask, to: (n) => before.has(n) }) >= 0)) count++;
  }
  if (count) S.write();
  return count ? S.joints : null;
}

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const own = (r: InteriorRoom) => !!(r.unit || r.home || r.tenant) || inSuite(r);

function drawnBehind(f: InteriorFloor, kind: Map<string, Kind>, roots: string[]) {
  const adj = new Map<string, string[]>();
  for (const o of f.openings ?? []) if (o?.between?.length === 2) { const [a, b] = o.between; (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); }
  const flood = (through: boolean) => {
    const got = new Set(roots), q = [...got];
    for (const u of q) if (through || !isWet(kind.get(u)!)) for (const v of adj.get(u) ?? []) if (kind.has(v) && !got.has(v)) { got.add(v); q.push(v); }
    return got;
  };
  const dry = flood(false);
  return new Set([...flood(true)].filter((id) => !dry.has(id)));
}
const kindsOf = (f: InteriorFloor, host: string) => new Map(f.rooms.filter((r) => r?.polygon && r.kind !== 'void').map((r) => [r.id, normKind(r.kind, host)]));

function doubtful(L: InteriorLayout, i: number, kinds: (Kind | null)[]) {
  const f = L.floors[i], links = linksOn(L, i), all = (f.openings ?? []).filter((o) => o?.at), exits = all.filter((o) => o.kind === 'exit');
  const wet: number[] = [];
  f.rooms.forEach((r, n) => { const k = kinds[n]; if (k && isWet(k) && !own(r)) wet.push(n); });
  if (!wet.length) return false;
  if (wet.some((n) => links.some((l) => inPoly(f.rooms[n].polygon, l.at[0], l.at[1])) || exits.some((o) => edgeDist(f.rooms[n].polygon, o.at[0], o.at[1]) < 0.8))) return true;
  const box = f.rooms.map((r, n) => (kinds[n] ? rectOf(r.polygon[0]) : null));
  const whole = rectOf(f.rooms.flatMap((r, n) => (box[n] ? r.polygon[0] : [])));
  if (rArea(whole) > 30000) return false;
  const C = 0.5, g = new Grid(whole, C, 2), lab = new Int32Array(g.n).fill(-1), area = box.map((b) => (b ? rArea(b) : 0));
  f.rooms.map((_, n) => n).filter((n) => box[n]).sort((m, n) => area[n] - area[m]).forEach((n) => g.fill(f.rooms[n].polygon, (k) => (lab[k] = n)));
  const len = new Map<number, number>(), bump = (a: number, b: number) => { const k = key(a, b); len.set(k, (len.get(k) ?? 0) + C); };
  for (let k = g.w; k < g.n - g.w; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - g.w] >= 0 && lab[k + g.w] >= 0) lab[k] = lab[k - g.w]; }
  for (let k = 0; k < g.n - g.w; k++) { const a = lab[k]; if (a < 0) continue; if (lab[k + 1] >= 0 && lab[k + 1] !== a) bump(a, lab[k + 1]); if (lab[k + g.w] >= 0 && lab[k + g.w] !== a) bump(a, lab[k + g.w]); }
  const K = (n: number) => kinds[n]!, group = f.rooms.map((_, n) => n), top = (n: number): number => (group[n] === n ? n : (group[n] = top(group[n])));
  const adj: number[][] = f.rooms.map(() => []), join = (a: number, b: number) => { adj[a].push(b); adj[b].push(a); group[top(a)] = top(b); };
  const id = new Map(f.rooms.map((r, n) => [r.id, n]));
  for (const o of all) { const [a, b] = (o.between ?? []).map((q) => id.get(q)); if (a !== undefined && b !== undefined && kinds[a] && kinds[b]) join(a, b); }
  const score = (a: number, b: number, l: number) => Math.min(l, 6) + (isCirculation(K(a)) || isCirculation(K(b)) ? 20 : 0) - [a, b].filter((n) => isWet(K(n)) || isBack(K(n)) || K(n) === 'elevator').length * 10;
  const pairs = [...len].map(([k, l]) => ({ a: Math.floor(k / 1e5), b: k % 1e5, l })).filter((q) => q.l >= 1).sort((m, o) => score(o.a, o.b, o.l) - score(m.a, m.b, m.l));
  for (const { a, b } of pairs) if (top(a) !== top(b) || (isCirculation(K(a)) && isCirculation(K(b)))) join(a, b);
  const through = wet.filter((n) => new Set(adj[n]).size > 1);
  if (!through.length) return false;
  const roots = f.rooms.map((_, n) => n).filter((n) => kinds[n] && isCirculation(K(n)));
  for (const l of links) { const k = g.idx(l.at[0], l.at[1]); if (k >= 0 && lab[k] >= 0) roots.push(lab[k]); }
  if (!roots.length) return true;
  const flood = (through: boolean) => {
    const got = new Set(roots), q = [...got];
    for (const u of q) if (through || !isWet(K(u))) for (const v of adj[u]) if (!got.has(v)) { got.add(v); q.push(v); }
    return got;
  };
  const dry = flood(false);
  return [...flood(true)].some((n) => !dry.has(n) && !isWet(K(n)) && !BACK.has(K(n)) && !own(f.rooms[n]));
}

function passing(k: Kind) {
  if (isCirculation(k)) return 0;
  if (isWet(k)) return 100;
  if (isBed(k) || k === 'apartment' || k === 'elevator') return 60;
  if (isCommons(k)) return 1;
  if (k === 'stairs') return 3;
  if (OPEN.has(k)) return 3;
  if (isBack(k)) return 14;
  return 8;
}
const matters = (r: PRoom) => !isWet(r.kind) && !BACK.has(r.kind) && !own(r.src) && r.area >= 5 && !r.faces;
const shared = (r: PRoom) => !own(r.src) && (isCirculation(r.kind) || isCommons(r.kind) || r.kind === 'stairs');

function arrivals(p: Plan, L: InteriorLayout) {
  const R = p.rooms, out = new Set(p.doors.filter((d) => d.kind === 'exit').map((d) => d.a));
  const at = linksOn(L, p.index).map((l) => { const q = p.frame.toLocal(l.at[0], l.at[1]); return { q, i: p.roomAt(q[0], q[1]), kind: l.kind }; });
  for (const l of at) {
    if (l.i < 0) continue;
    if (!isWet(R[l.i].kind) || l.kind === 'elevator') { out.add(l.i); continue; }
    const core = R.filter((r) => r.kind === 'stairs' && !own(r.src) && !at.some((o) => o.i === r.i) && edgeDist(r.poly, l.q[0], l.q[1]) < 10).sort((m, o) => edgeDist(m.poly, ...l.q) - edgeDist(o.poly, ...l.q))[0];
    out.add(core ? core.i : l.i);
  }
  return [...out];
}

type E = { to: number; w?: Wall; c: number; t: number };
const key = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);
const on = (w: Wall, t: number, o = 0): XZ => [w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o];
function seat(p: Plan, w: Wall): number {
  let best = -1, bs = 1.5;
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const t = Math.min(w.len - 0.7, Math.max(0.7, w.len * f));
    let s = -Math.abs(f - 0.5) * 0.3;
    for (const [i, sg] of [[w.left, 1], [w.right, -1]]) for (let d = 0; d < 1.5 && p.roomAt(...on(w, t, sg * (d + 0.3))) === i; d += 0.3) s += 0.3;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

function route(p: Plan, roots: number[], pass: (i: number) => number, fresh: (a: number, b: number) => number, bridge = false) {
  const R = p.rooms, n = R.length, adj: E[][] = R.map(() => []);
  const link = (a: number, b: number, c: number, w?: Wall, t = 0) => { adj[a].push({ to: b, w, c, t }); adj[b].push({ to: a, w, c, t }); };
  const part = Int32Array.from(R, (r) => r.i), top = (i: number): number => (part[i] === i ? i : (part[i] = top(part[i])));
  const has = new Set(p.doors.filter((d) => d.b >= 0).map((d) => key(d.a, d.b)));
  for (const k of has) { const a = Math.floor(k / 1e5), b = k % 1e5; link(a, b, 0); part[top(a)] = top(b); }
  const longest = new Map<number, Wall>();
  for (const w of p.walls) {
    if (w.left < 0 || w.right < 0 || w.gap || w.len < 1.3 || (!bridge && top(w.left) !== top(w.right))) continue;
    const k = key(w.left, w.right), A = R[w.left], B = R[w.right];
    if (has.has(k) || [A, B].some((r) => r.kind === 'reserved' || r.kind === 'elevator' || r.faces || own(r.src))) continue;
    if ((longest.get(k)?.len ?? 0) < w.len) longest.set(k, w);
  }
  for (const w of longest.values()) {
    const c = fresh(w.left, w.right);
    if (c === Infinity) continue;
    const t = seat(p, w);
    if (t >= 0) link(w.left, w.right, c, w, t);
  }
  const cost = new Float64Array(n).fill(Infinity), via: (E | undefined)[] = [], from = new Int32Array(n).fill(-1), seen = new Uint8Array(n);
  for (const i of roots) cost[i] = 0;
  for (;;) {
    let i = -1;
    for (let q = 0; q < n; q++) if (!seen[q] && cost[q] < Infinity && (i < 0 || cost[q] < cost[i])) i = q;
    if (i < 0) break;
    seen[i] = 1;
    for (const e of adj[i]) {
      const c = cost[i] + pass(i) + e.c + 0.01;
      if (!seen[e.to] && c < cost[e.to]) { cost[e.to] = c; via[e.to] = e; from[e.to] = i; }
    }
  }
  return { cost, via, from, top };
}

const roundBath = (p: Plan) => (a: number, b: number) => {
  const A = p.rooms[a], B = p.rooms[b];
  if (isCirculation(A.kind) || isCirculation(B.kind)) return 0.5;
  if (shared(A) || shared(B)) return A.kind === 'stairs' || B.kind === 'stairs' ? 6 : 2;
  return Infinity;
};

function bypass(L: InteriorLayout, i: number, F: Frame2, p: Plan) {
  const R = p.rooms, roots = arrivals(p, L);
  if (!roots.length) return;
  const pass = (n: number) => passing(R[n].kind);
  const T = route(p, roots, pass, roundBath(p));
  const stuck = R.filter((r) => matters(r) && r.kind !== 'kitchen' && r.kind !== 'kitchen_pro' && T.cost[r.i] >= 100 && T.cost[r.i] < Infinity);
  const bare = !R.some((r) => !own(r.src) && (isCirculation(r.kind) || isCommons(r.kind)));
  const drawn = bare ? drawnBehind(p.floor, kindsOf(p.floor, String(L.kind ?? '')), [...p.doors.filter((d) => d.kind === 'exit').map((d) => d.a), ...linksOn(L, i).map((l) => p.roomAt(...p.frame.toLocal(l.at[0], l.at[1])))].filter((n) => n >= 0).map((n) => R[n].src.id)) : null;
  const offStair = drawn ? R.filter((r) => matters(r) && T.from[r.i] >= 0 && R[T.from[r.i]].kind === 'stairs' && drawn.has(r.src.id)) : [];
  const want = [...stuck, ...offStair];
  if (!want.length || rArea(p.bounds) > 30000) return;
  const moved = new Set(roots);
  const links = linksOn(L, i).map((l) => p.frame.toLocal(l.at[0], l.at[1])).filter((q) => { const n = p.roomAt(q[0], q[1]); return n < 0 || moved.has(n); });
  const S = new Sheet(L.floors[i], F, String(L.kind), 0.25, 6, links, 'byway', terms(HOUSE, 0.6));
  const of = new Map(R.map((r) => [r.src.id, r.i])), idx = (q: Rm) => of.get(q.r.id) ?? -1;
  const reached = (n: number) => { const m = idx(S.rooms[n]); return m >= 0 && T.cost[m] < 100; };
  const live = new Set(S.rooms.map((_, n) => n).filter((n) => reached(n) && shared(R[idx(S.rooms[n])])));
  if (!live.size) return;
  const leave = (n: number) => (S.rooms[n].way ? 0 : S.rooms[n].k === 'stairs' ? 1 : 3);
  let count = 0;
  const left = new Set(want.map((r) => S.rooms.findIndex((q) => q.r.id === r.src.id)).filter((n) => n >= 0));
  const settle = () => { for (const n of [...left]) if (S.adj[n].some(([v, len]) => live.has(v) && S.rooms[v].way && len >= 1.25)) left.delete(n); };
  for (let round = 0; round < 4 && left.size; round++) {
    const got = S.connect({ from: (n) => live.has(n), to: (n) => left.has(n), far: 12, leave, past: (n) => isWet(S.rooms[n].k), near: (n) => left.has(n), keep: (n) => reached(n) });
    if (got < 0) break;
    live.add(got); count++;
    settle();
  }
  if (count) { S.write(); laid.set(L.floors[i], [...(laid.get(L.floors[i]) ?? []), ...S.joints]); }
}

type Cut = (w: Wall, t: number, width: number, kind: 'door' | 'open', h?: number, margin?: number) => Door | null;

function shut(p: Plan, gone: Set<Door>) {
  for (const d of gone) {
    const pair = (w: Wall) => (w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a);
    for (const w of d.gap ? p.walls.filter(pair) : [d.wall]) w.cuts = w.cuts.filter((c) => {
      if (c.y0 >= 0.1) return true;
      const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, off = Math.abs(-(d.at[0] - w.a[0]) * w.dz + (d.at[1] - w.a[1]) * w.dx);
      return off > d.gap + 0.3 || t < c.t0 - 0.05 || t > c.t1 + 0.05;
    });
    for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
  }
  p.doors = p.doors.filter((d) => !gone.has(d));
}

export function routeWays(p: Plan, L: InteriorLayout, cut: Cut) {
  if (!allowed.has(L) || curated(p.floor)) return;
  const R = p.rooms, joints = laid.get(p.floor), made = !!joints, school = HOSTS.test(String(L.kind));
  const hall = (i: number) => isCirculation(R[i].kind) && !R[i].src.unit;
  for (const [m, n] of joints ?? []) {
    const A = R.find((r) => r.src.id === m), B = R.find((r) => r.src.id === n);
    if (!A || !B || A.doors.some((d) => across(d, A.i) === B.i)) continue;
    const between = p.walls.filter((q) => key(q.left, q.right) === key(A.i, B.i));
    const w = between.filter((q) => q.len >= 0.9).sort((u, v) => v.len - u.len)[0];
    const d = w && cut(w, w.len / 2, w.len, 'open', p.height, 0);
    if (d?.gap) for (const o of between) {
      if (o === w || !o.gap || Math.abs(o.dx * w.dx + o.dz * w.dz) < 0.95) continue;
      const t = (d.at[0] - o.a[0]) * o.dx + (d.at[1] - o.a[1]) * o.dz, off = Math.abs(-(d.at[0] - o.a[0]) * o.dz + (d.at[1] - o.a[1]) * o.dx);
      const t0 = Math.max(0, t - d.w / 2), t1 = Math.min(o.len, t + d.w / 2);
      if (off <= d.gap + 0.2 && t1 - t0 > 0.1) o.cuts.push({ t0, t1, y0: 0, y1: d.h, kind: 'open' });
    }
  }
  const wet = (i: number) => isWet(R[i].kind) && !own(R[i].src);
  const work = (i: number) => WORK.has(R[i].kind) && !own(R[i].src);
  const baths = R.some((r) => wet(r.i) && r.doors.filter((d) => d.b >= 0).length > 1) || R.some((r) => wet(r.i) && r.doors.some((d) => d.kind === 'exit'));
  if (!made && !baths && !school) return;
  const ways = arrivals(p, L);
  const loose = (i: number) => R[i].kind === 'reserved' || R[i].kind === 'elevator' || !!R[i].faces || own(R[i].src);
  const group = Int32Array.from(R, (r) => r.i), top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i])));
  for (const d of p.doors) if (d.b >= 0) group[top(d.a)] = top(d.b);
  if (made) for (const w of p.walls) if (w.left >= 0 && w.right >= 0 && !w.gap && w.len >= 1.3 && (hall(w.left) || hall(w.right)) && !loose(w.left) && !loose(w.right)) group[top(w.left)] = top(w.right);
  const parts = new Map<number, number[]>();
  for (const r of R) { const t = top(r.i); (parts.get(t) ?? parts.set(t, []).get(t)!).push(r.i); }
  const roots: number[] = [];
  for (const list of parts.values()) {
    if (list.length < 3) continue;
    const worth = (i: number) => (hall(i) ? 1e6 : 0) + (ways.includes(i) ? 1e5 : 0) - passing(R[i].kind) * 2e3 + Math.min(R[i].area, 1999);
    roots.push(list.reduce((m, i) => (worth(i) > worth(m) ? i : m)));
  }
  const isRoot = new Set(roots), pass = (i: number) => (isRoot.has(i) ? 0 : passing(R[i].kind));
  const was = route(p, roots, pass, () => Infinity);
  const behind = (i: number) => was.cost[i] >= 100 && was.cost[i] < Infinity;
  const depth = new Int8Array(R.length);
  const deep = (i: number): number => (depth[i] || (depth[i] = was.from[i] < 0 ? 1 : Math.min(100, deep(was.from[i]) + 1 + (isRoot.has(was.from[i]) || hall(was.from[i]) || OPEN.has(R[was.from[i]].kind) ? 0 : 1)))) - 1;
  const chained = school && R.some((r) => hall(r.i)) && R.some((r) => work(r.i) && deep(r.i) >= 2);
  const mend = (made && school) || chained;
  if (!made && !chained && !R.some((r) => matters(r) && behind(r.i))) return;
  const round = roundBath(p);
  const T = route(p, roots, pass, (a, b) => {
    if ((made || mend) && (hall(a) || hall(b)) && (made || work(a) || work(b) || (hall(a) && hall(b)))) return 0.5;
    if (behind(a) || behind(b)) return round(a, b);
    if (mend && ((work(a) && deep(a) >= 2) || (work(b) && deep(b) >= 2)) && [a, b].every((i) => work(i) || (OPEN.has(R[i].kind) && R[i].kind !== 'stairs'))) return 6;
    return Infinity;
  }, made);
  const tree = new Set<number>(), kept = new Set<number>();
  for (let i = 0; i < R.length; i++) {
    const e = T.via[i];
    if (!e) continue;
    if (e.w) {
      const w = e.w, both = hall(w.left) && hall(w.right);
      if (!(both ? cut(w, e.t, w.len, 'open', p.height, 0) : cut(w, e.t, 1.3, 'door') ?? cut(w, w.len / 2, 1.2, 'door'))) { kept.add(top(i)); continue; }
    }
    tree.add(key(i, T.from[i]));
  }
  const moved = (i: number) => T.from[i] !== was.from[i];
  const spare = (a: number, b: number) => {
    if (wet(a) || wet(b)) return !isWet(R[wet(a) ? b : a].kind) && (behind(a) || behind(b) || made);
    if (!mend || !(work(a) || work(b))) return false;
    const o = work(a) ? b : a;
    if (hall(o)) return false;
    return (work(o) || R[o].kind === 'stairs' || (OPEN.has(R[o].kind) && (moved(a) || moved(b)))) && (made || moved(a) || moved(b));
  };
  const drop = new Set(p.doors.filter((d) => d.b >= 0 && !tree.has(key(d.a, d.b)) && !kept.has(top(d.a)) && T.cost[d.a] < Infinity && spare(d.a, d.b) && ![R[d.a], R[d.b]].some((r) => r.faces || own(r.src))));
  if (drop.size) shut(p, drop);
}
