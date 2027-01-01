import type { Prop, XZ } from '../../../../core/data.ts';
import { Line, bbox, clamp, dedupe, dist, lerp, segX } from '../../util.ts';
import { placeSeed } from '../../place-seed.ts';
import type { Kit, V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { COMMS, DARKSTEEL, Frame, GALV, GUY, HV, POLYMER, PORCELAIN, PRIMARY, STATIC, YELLOW, add3, cable, dir2, dot3, droop, drum, groundShade, insulator, len3, norm3, placard, stick, strung, sub3, timber, truss, up3, yawZ, type Gauge } from './geom.ts';
import { VERTICES } from './known.ts';
import { lift, type Clear, type Grounds } from './site.ts';
import { isReal, kvOf, landingFor, yardAt, type Yard } from './yard.ts';

export type Form = 'mono' | 'wood' | 'lattice';
interface Slot { x: number; h: number; hang: number }

export interface Tower {
  i: number; x: number; z: number; y: number; line: string;
  src?: Prop; mapped: boolean; kv: number; circuits: number; form: Form; concrete: boolean;
  edges: Edge[]; yaw: number; slots: Slot[]; shield: Slot[]; under: Slot[];
    h: number; top: number; r: number;
  dead: boolean; turn: number; guys: XZ[];
    yard?: Yard; fixed?: V[]; from?: XZ;
}
export interface Edge { a: Tower; b: Tower; kv: number; circuits: number; line: string; len: number; sag: number; under: boolean; need: [number, number][]; ends: [V[], V[], V[], V[]] }
export interface Mains { towers: Tower[]; edges: Edge[]; used: Set<string> }

const wires = (p: Prop) => !!p?.points && p.points.length > 1 && !p.landmark && /power|minor_line/.test(p.kind);
export const isMain = (p: Prop) => wires(p) && kvOf(p.tags?.voltage) >= 60;
export const isMinor = (p: Prop) => wires(p) && kvOf(p.tags?.voltage) < 60;
const isPylon = (p: Prop) => p.kind === 'power_pylon' || p.kind === 'power_tower' || p.tags?.power === 'tower';
const isSupport = (p: Prop) => !p.points && !p.landmark && (isPylon(p) || /^(utility_pole|power_pole|telephone_pole|pole)$/.test(p.kind) || p.tags?.power === 'pole');

const spacing = (kv: number, form: Form) => (form === 'lattice' ? [320, 450] : kv >= 100 ? [190, 270] : form === 'mono' ? [140, 220] : [100, 160]);
const xz = (t: Tower): XZ => [t.x, t.z];
const other = (e: Edge, t: Tower) => (e.a === t ? e.b : e.a);

function formOf(sp: Prop | undefined, kv: number, guess: Form): Form {
  const t = sp?.tags ?? {}, how = `${t.design ?? ''} ${t.structure ?? ''} ${t.type ?? ''}`, mat = t.material ?? '';
  if (/lattice/.test(how)) return 'lattice';
  if (/tubular|monopole|steel|concrete|metal/.test(how + ' ' + mat)) return 'mono';
  if (kv >= 200) return 'lattice';
  if (/wood/.test(mat) || (sp && !isPylon(sp) && kv < 100)) return 'wood';
  return sp ? 'mono' : guess;
}

export function surveyMains(G: Grounds, yards: Yard[]): Mains {
  const p = G.p, props = p.M.input.props, B = p.M.input.bounds, real = isReal(p);
  const lines = props.filter(isMain), supports = props.filter((q) => q?.at && isSupport(q));
  const towers: Tower[] = [], edges: Edge[] = [], used = new Set<string>(), byProp = new Map<Prop, Tower>();
  const border = (q: XZ) => Math.min(q[0] - B.minX, B.maxX - q[0], q[1] - B.minZ, B.maxZ - q[1]) < 3;
  const courses = new Map(lines.map((l) => [l, new Line(dedupe(l.points!, 0.5))]));
  const yardNear = (q: XZ) => yardAt(yards, q[0], q[1], 12);

  const node = (q: XZ, line: string, kv: number, circuits: number, src?: Prop, yard?: Yard): Tower => {
    const old = yard ? undefined : (src && byProp.get(src)) || towers.find((t) => !t.yard && Math.hypot(t.x - q[0], t.z - q[1]) < 4);
    if (old) { old.kv = Math.max(old.kv, kv); if (src && !old.src) { old.src = src; byProp.set(src, old); }
      if (src) used.add(src.id);
      return old;
    }
    const t: Tower = { i: towers.length, x: q[0], z: q[1], y: 0, line, src, mapped: !!src, kv, circuits, form: 'mono', concrete: src?.tags?.material === 'concrete', edges: [], yaw: 0, slots: [], shield: [], under: [], h: 0, top: 0, r: 0.4, dead: false, turn: 0, guys: [], yard };
    towers.push(t);
    if (src) { byProp.set(src, t); used.add(src.id); }
    return t;
  };
  const join = (a: Tower, b: Tower, kv: number, circuits: number, line: string) => {
    if (a === b || a.edges.some((e) => other(e, a) === b)) return;
    const e: Edge = { a, b, kv, circuits, line, len: Math.hypot(a.x - b.x, a.z - b.z), sag: 0, under: false, need: [], ends: [[], [], [], []] };
    a.edges.push(e); b.edges.push(e); edges.push(e);
  };

  const dist2 = new Map<Prop, number>();
  const reach = [...courses.values()].filter((c) => c.p.length > 1).map((c) => ({ c, b: bbox(c.p) }));
  for (const sp of supports) {
    const [x, z] = sp.at; let d = Infinity;
    for (const { c, b } of reach) if (x > b.minX - 9 && x < b.maxX + 9 && z > b.minZ - 9 && z < b.maxZ + 9) d = Math.min(d, c.project(sp.at[0], sp.at[1])[1]);
    dist2.set(sp, d);
  }

  for (const l of lines) {
    const c = courses.get(l)!;
    if (c.p.length < 2) continue;
    const tg = l.tags ?? {}, kv = kvOf(tg.voltage);
    const circuits = clamp(Math.max(parseInt(tg.circuits ?? '') || 1, (tg.voltage ?? '').split(';').length, Math.floor((parseInt(tg.cables ?? '') || 3) / 3)), 1, 2);
    type Stop = { q: XZ; s: number; src?: Prop; end?: boolean };
    let stops: Stop[] = c.p.map((q, i) => ({ q, s: c.s[i], end: i === 0 || i === c.p.length - 1 }));
    for (const q of (real && VERTICES[l.id]) || []) { const [s, d] = c.project(q[0], q[1]); if (d < 6 && s > 5 && s < c.len - 5) stops.push({ q, s }); }
    for (const sp of supports) {
      if (dist2.get(sp)! > 9) continue;
      const [s, d] = c.project(sp.at[0], sp.at[1]), tol = isPylon(sp) ? 9 : 5;
      if (d > tol) continue;
      let best: Stop | undefined, bd = tol;
      for (const o of stops) { if (o.end && yardNear(o.q)) continue; const e = dist(o.q, sp.at); if (e < bd) { bd = e; best = o; } }
      if (best) { used.add(sp.id); if (!best.src || (isPylon(sp) && !isPylon(best.src))) best.src = sp; }
      else if (d < 3.5 && d <= dist2.get(sp)! + 0.5 && s > 20 && s < c.len - 20) stops.push({ q: c.pt(s), s, src: sp });
    }
    stops.sort((a, b) => a.s - b.s);
    const shared = (q: XZ) => lines.some((o) => o !== l && [o.points![0], o.points![o.points!.length - 1]].some((e) => dist(e, q) < 4));
    const trim = () => {
      const last = stops[stops.length - 1], y = yardNear(last.q);
      if (!y) return undefined;
      let k = stops.length - 1;
      while (k > 1 && yardAt([y], stops[k - 1].q[0], stops[k - 1].q[1], 8)) k--;
      stops = [...stops.slice(0, k), { ...stops[k], src: undefined, end: true }];
      return y;
    };
    const y1 = trim();
    stops.reverse(); const y0 = y1 && yardNear(stops[stops.length - 1].q) === y1 ? undefined : trim(); stops.reverse();
    const keep: Stop[] = [stops[0]];
    for (let i = 1; i < stops.length; i++) {
      const a = keep[keep.length - 1], s = stops[i];
      if (!s.end && !shared(s.q)) {
        let j = i + 1; while (j < stops.length - 1 && !stops[j].src && dist(s.q, stops[j].q) < 30) j++;
        const n = stops[j], u = dir2(a.q, s.q), v = dir2(s.q, n.q), bend = 1 - (u[0] * v[0] + u[1] * v[1]);
        const gap = dist(a.q, s.q), next = dist(s.q, stops[i + 1].q);
        if ((gap < 24 && bend < 0.03) || gap < 12 || (!s.src && bend < 0.004 && gap + next < 70) || (i === stops.length - 2 && next < 14 && bend < 0.05)) continue;
      }
      keep.push(s);
    }
    stops = keep;
    const mine = stops.filter((s) => s.src).map((s) => s.src!);
    const guess = (q: XZ): Form => {
      if (kv >= 200) return 'lattice';
      if (kv >= 100 || circuits > 1) return 'mono';
      if (!mine.length) return 'wood';
      const m = mine.reduce((a, b) => (dist(a.at, q) < dist(b.at, q) ? a : b));
      return formOf(m, kv, 'wood');
    };
    const make = (s: Stop, y?: Yard) => {
      const n = node(s.q, l.id, kv, circuits, y ? undefined : s.src, y);
      const f = formOf(n.src, n.kv, guess(s.q));
      if (!n.edges.length || f !== 'wood') n.form = f;
      return n;
    };
    const first = stops[0], last = stops[stops.length - 1];
    if (!y0 && border(first.q) && dist(first.q, stops[1].q) > 40) first.q = c.pt(6);
    if (!y1 && border(last.q) && dist(last.q, stops[stops.length - 2].q) > 40) last.q = c.pt(c.len - 6);
    let prev = make(first, y0);
    if (y0) { prev.from = stops[1].q; y0.arrivals.push({ id: l.id, at: first.q, from: stops[1].q, kv }); }
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i], end = i === stops.length - 1 ? y1 : undefined, L = dist(a.q, b.q);
      const f = b.src ? formOf(b.src, kv, guess(b.q)) : a.src ? formOf(a.src, kv, 'wood') : guess(b.q), [typ, max] = spacing(kv, f);
      const n = L > max ? Math.ceil(L / typ) : 1;
      for (let k = 1; k < n; k++) {
        const q: XZ = [lerp(a.q[0], b.q[0], k / n), lerp(a.q[1], b.q[1], k / n)], t = node(q, l.id, kv, circuits);
        if (!t.edges.length) t.form = guess(q);
        join(prev, t, kv, circuits, l.id); prev = t;
      }
      const t = make(b, end);
      if (end) { t.from = a.q; end.arrivals.push({ id: l.id, at: b.q, from: a.q, kv }); }
      join(prev, t, kv, circuits, l.id); prev = t;
    }
  }
  for (const sp of supports) if (isPylon(sp) && !used.has(sp.id)) {
    const t = node(sp.at, sp.id, kvOf(sp.tags?.voltage) || 69, 1, sp);
    t.form = formOf(sp, t.kv, 'mono');
  }
  for (const l of lines) for (const q of l.points!) used.add(`v${q[0]},${q[1]}`);
  return { towers, edges, used };
}

const CLEAR: Clear = { open: 8, walk: 8, drive: 9, road: 10, rail: 11, roof: 6 };
const UNDER: Clear = { open: 5, walk: 5, drive: 5.5, road: 6, rail: 8, roof: 3.5 };
const UB = 3.6, UB2 = 6.2, ubSag = (e: Edge) => Math.min(2.2, e.sag * 0.5);

export function rigMains(G: Grounds, m: Mains) {
  const { towers, edges } = m, p = G.p, M = p.M;
  for (const t of towers) {
    if (t.yard) {
      t.fixed = landingFor(t.yard, t.line, t.from!) ?? undefined;
      if (t.fixed) { t.x = t.fixed[1][0]; t.z = t.fixed[1][2]; } else t.yard = undefined;
    }
  }
  for (const t of towers) {
    if (t.fixed) continue;
    const d = t.edges.length ? dir2(xz(t), xz(other(t.edges[0], t))) : undefined;
    if (t.form === 'wood' && t.edges.length > 2) t.form = 'mono';
    [t.x, t.z] = G.settle(xz(t), t.form === 'lattice' ? 3 : t.form === 'mono' ? 0.9 : 0.35, 24, d, t.mapped);
    t.y = G.footing(t.x, t.z);
    const ways = new Set(t.edges.map((e) => e.line)).size;
    t.circuits = t.edges.some((e) => e.circuits > 1) || t.edges.length > 3 || (ways > 1 && new Set(t.edges.map((e) => e.kv)).size > 1) ? 2 : 1;
  }
  for (const e of edges) e.len = Math.hypot(e.a.x - e.b.x, e.a.z - e.b.z);

  const seen = new Set<Tower>();
  const order = [...towers.filter((t) => t.edges.length !== 2 && !t.fixed), ...towers.filter((t) => !t.fixed)];
  const dirTo = (t: Tower, e: Edge) => dir2(xz(t), xz(other(e, t)));
  for (const root of order) {
    if (seen.has(root)) continue;
    const stack: [Tower, XZ | null][] = [[root, null]];
    while (stack.length) {
      const [t, from] = stack.pop()!;
      if (seen.has(t) || t.fixed) continue;
      seen.add(t);
      const ds = t.edges.map((e) => dirTo(t, e));
      let f: XZ;
      if (!ds.length) f = [-Math.sin(t.src?.yaw ?? 0), -Math.cos(t.src?.yaw ?? 0)];
      else if (ds.length === 2) {
        t.turn = Math.acos(clamp(-(ds[0][0] * ds[1][0] + ds[0][1] * ds[1][1]), -1, 1));
        f = dir2(ds[0], ds[1]);
        t.dead = t.turn > 0.3;
      } else { f = ds[0]; t.dead = true; }
      if (from && f[0] * from[0] + f[1] * from[1] < 0) f = [-f[0], -f[1]];
      t.yaw = yawZ(f[0], f[1]);
      for (const e of t.edges) stack.push([other(e, t), dirTo(t, e)]);
    }
  }
  for (const t of towers) if (!t.fixed) arrange(t, beside(t, edges));

  for (const t of towers) {
    if (t.fixed) { t.y = p.ground(t.x, t.z); t.h = t.fixed[1][1] - t.y; continue; }
    const L = Math.max(60, ...t.edges.map((e) => e.len));
    const want = t.form === 'lattice' ? 22 : t.form === 'wood' ? 16 : 17;
    t.h = Math.max(want, CLEAR.open + 1 + sagOf(L, t.kv));
    if (t.src?.height) t.h = Math.max(t.h, t.src.height - t.top);
  }
  for (const e of edges) e.sag = sagOf(e.len, e.kv) * (e.a.fixed || e.b.fixed ? 0.6 : 1);
  for (const e of edges) {
    e.need = G.under(xz(e.a), xz(e.b), e.a.fixed || e.b.fixed ? { ...CLEAR, open: 4, walk: 5, drive: 6, road: 7 } : CLEAR, 3, 6);
    if (e.kv >= 100) for (const o of edges) if (o.kv < 100 && o.a !== e.a && o.a !== e.b && o.b !== e.a && o.b !== e.b) {
      const hit = segX(xz(e.a), xz(e.b), xz(o.a), xz(o.b));
      if (hit) e.need.push([hit[0], lerp(o.a.y + o.a.h, o.b.y + o.b.h, hit[1]) + 5]);
    }
  }
  for (let pass = 0; pass < 3; pass++) for (const e of edges) {
    const [ya, yb] = lift(e.need, e.a.y + e.a.h, e.b.y + e.b.h, e.sag, !!e.a.fixed, !!e.b.fixed, 12, 12);
    e.a.h = Math.min(ya - e.a.y, 40); e.b.h = Math.min(yb - e.b.y, 40);
  }
  for (const t of towers) if (!t.fixed) t.top += t.h;

  const world = (t: Tower, s: Slot): V => new Frame(t.x, t.y, t.z, t.yaw).P(s.x, t.h + s.h, 0);
  const endOf = (t: Tower, e: Edge): [V[], V[]] => {
    const d = dirTo(t, e);
    if (t.fixed) return [t.fixed, []];
    let mine = t.slots;
    if (t.circuits === 2 && e.circuits === 1) {
      const ways = [...new Set([...t.edges].sort((u, v) => v.kv - u.kv || v.circuits - u.circuits).map((o) => o.line))];
      const through = ways.find((w) => t.edges.filter((o) => o.line === w && o.circuits === 1).length > 1);
      if (through && t.edges.every((o) => o.kv === e.kv && o.circuits === 1)) ways.splice(0, ways.length, through, ...ways.filter((w) => w !== through));
      const side = Math.max(0, ways.indexOf(e.line)) % 2;
      mine = mine.slice(side * 3, side * 3 + 3);
    }
    const hook = t.dead ? strain(t) : 0;
    return [mine.map((s) => { const w = world(t, s); return [w[0] + d[0] * hook, w[1] - (hook ? 0.1 : 0), w[2] + d[1] * hook]; }), t.shield.map((s) => world(t, s))];
  };
  for (const e of edges) {
    const [A, SA] = endOf(e.a, e), [B, SB] = endOf(e.b, e);
    e.ends = [A, pair(A, B, e), SA, pair(SA, SB, e)];
  }

  for (const e of edges) {
    const a = e.a, b = e.b;
    if (a.fixed || b.fixed || e.kv >= 100 || a.circuits > 1 || b.circuits > 1 || e.len > 170) continue;
    if (!M.g.near((a.x + b.x) / 2, (a.z + b.z) / 2, 40, (q) => q.cls === 'drive' && q.rank >= 3).length) continue;
    const ya = a.y + a.h - UB2, yb = b.y + b.h - UB2;
    e.under = G.under(xz(a), xz(b), UNDER, 1.2, 6).every(([u, f]) => lerp(ya, yb, u) - ubSag(e) * droop(u) > f);
  }
  for (const e of edges) if (e.under) for (const t of [e.a, e.b]) t.under = [-1.4, 0.6, 1.4].map((x) => ({ x, h: -UB, hang: 0 }));

  for (const t of towers) {
    if (t.fixed || t.form !== 'wood' || !t.dead) continue;
    const ds = t.edges.map((e) => dirTo(t, e));
    const want: XZ[] = ds.length === 2 && t.turn < 0.9 ? [dir2([ds[0][0] + ds[1][0], ds[0][1] + ds[1][1]], [0, 0])] : ds.slice(0, 2).map((d) => [-d[0], -d[1]]);
    for (const w of want) for (const k of [6.5, 5, 8]) {
      const q: XZ = [t.x + w[0] * k, t.z + w[1] * k], mid: XZ = [t.x + w[0] * k * 0.6, t.z + w[1] * k * 0.6];
      if (G.ok(q[0], q[1], 0.4) && G.ok(mid[0], mid[1], 0.3) && !M.zones.has(q[0], q[1], 'parking') && !G.crossed(xz(t), q).length) { t.guys.push(q); break; }
    }
  }
}

const sagOf = (L: number, kv: number) => clamp(L * (0.012 + L * 0.00008), 0.2, kv >= 100 ? 12 : 8);
const strain = (t: Tower) => (t.kv >= 200 ? 3 : t.kv >= 100 ? 1.9 : 1.2);

function pair(A: V[], B: V[], e: Edge): V[] {
  if (!A.length || !B.length) return [];
  const out: V[] = [], d = dir2(xz(e.a), xz(e.b)), across = (q: V) => q[0] * d[1] - q[2] * d[0];
  const cost = (c: V[]) => c.reduce((s, q, i) => s + (q[0] - A[i][0]) ** 2 + (q[1] - A[i][1]) ** 2 + (q[2] - A[i][2]) ** 2, 0);
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  if (A.length % 3 || B.length < 3) return A.length === 2 && B.length === 2 && (across(A[0]) - across(A[1])) * (across(B[0]) - across(B[1])) < 0 ? [B[1], B[0]] : B.slice(0, A.length);
  let groups = B;
  if (B.length === 6 && A.length === 3) groups = cost(B.slice(0, 3)) <= cost(B.slice(3)) ? B.slice(0, 3) : B.slice(3);
  if (groups.length === 3 && A.length === 6) groups = [...B, ...B.map((q) => [q[0] + 0.3 * d[1], q[1] - 0.5, q[2] - 0.3 * d[0]])];
  for (let g = 0; g + 3 <= A.length; g += 3) {
    const a = A.slice(g, g + 3), b = groups.slice(g, g + 3);
    let best = b, bc = Infinity;
    const gap = (c: V[]) => {
      let g = Infinity;
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, u = sub3(a[j], a[i]), w = sub3(c[j], c[i]), du = sub3(w, u), l = dot3(du, du);
        g = Math.min(g, len3(add3(u, du, l ? clamp(-dot3(u, du) / l, 0, 1) : 0)));
      }
      return g;
    };
    const twist = gap(b) < 1.3;
    perms.forEach((pm, k) => {
      const c = pm.map((i) => b[i]);
      const v = c.reduce((s, q, i) => s + (q[0] - a[i][0]) ** 2 + (q[1] - a[i][1]) ** 2 + (q[2] - a[i][2]) ** 2, 0) + (twist ? Math.max(0, 1.6 - gap(c)) * 400 : k ? e.len * 0.6 : 0);
      if (v < bc) { bc = v; best = c; }
    });
    out.push(...best);
  }
  return out;
}

function beside(t: Tower, edges: Edge[]) {
  if (t.circuits > 1 || t.form === 'lattice' || !t.edges.length) return 0;
  const f = new Frame(t.x, 0, t.z, t.yaw);
  let reach = 6.5, side = 0;
  for (const e of edges) {
    if (t.edges.includes(e) || e.a === t || e.b === t || e.a.fixed || e.b.fixed || t.edges.some((o) => o.line === e.line || o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b)) continue;
    const [u, v] = f.local(e.a.x, e.a.z), [w, s] = f.local(e.b.x, e.b.z);
    if (v * s > 0 || Math.abs(s - v) < 2 * Math.abs(w - u)) continue;
    const x = lerp(u, w, v / (v - s));
    if (Math.abs(x) < reach + (e.circuits > 1 ? 1.5 : 0) && Math.abs(x) > 0.5) { reach = Math.abs(x); side = Math.sign(x); }
  }
  return side;
}

function arrange(t: Tower, crowd = 0) {
  const sp = t.kv >= 200 ? 5.5 : t.kv >= 100 ? 3.6 : t.form === 'wood' ? 2.3 : 2.8;
  const drop = (h: number) => (t.dead ? 0 : h);
  const slot = (x: number, h: number, hang: number): Slot => ({ x, h, hang: drop(hang) });
  let top: number;
  if (t.form === 'lattice') {
    const n = t.circuits === 2 ? [6.5, 8, 7] : [];
    if (n.length) t.slots = [1, -1].flatMap((s) => n.map((x, i) => slot(s * x, (2 - i) * sp, 3)));
    else t.slots = [slot(-8, 0, 3), slot(0, 0, 3), slot(8, 0, 3)];
    top = (n.length ? 2 * sp : 0) + 3 + 5;
    t.shield = [{ x: -4, h: top, hang: 0 }, { x: 4, h: top, hang: 0 }];
    t.r = 4.5;
  } else if (t.circuits === 2) {
    const a = t.kv >= 100 ? 3.2 : 2.6;
    t.slots = [1, -1].flatMap((s) => [0, 1, 2].map((i) => slot(s * (a + (i === 1 ? 0.5 : 0)), (2 - i) * sp, t.kv >= 100 ? 1.9 : 1.3)));
    top = 2 * sp + drop(1.6) + sp * 0.9;
    t.shield = [{ x: 0, h: top - 0.1, hang: 0 }];
    t.r = t.kv >= 100 ? 0.6 : 0.5;
  } else if (t.form === 'wood') {
    const a = t.kv >= 100 ? 2.1 : 1.6;
    t.slots = [slot(a, 2 * sp, 0), slot(-a, sp, 0), slot(a, 0, 0)];
    top = 2 * sp + 2;
    t.shield = [{ x: 0.3, h: top - 0.15, hang: 0 }];
    t.r = t.kv >= 100 ? 0.34 : 0.27;
  } else {
    const a = t.kv >= 100 ? 3.1 : 2.4, hang = t.kv >= 100 ? 1.9 : 1.3;
    t.slots = [slot(a, 1.5 * sp, hang), slot(-a, 0.75 * sp, hang), slot(a, 0, hang)];
    top = 1.5 * sp + drop(hang) + sp * 0.8;
    t.shield = [{ x: 0, h: top - 0.1, hang: 0 }];
    t.r = t.kv >= 100 ? 0.55 : 0.45;
  }
  if (crowd) {
    t.slots.forEach((s, i) => { s.x = -crowd * Math.abs(s.x); s.h = (2 - i) * sp; });
    if (t.form === 'mono') top += 0.5 * sp;
    t.shield[0].h = top - 0.15;
  }
  t.top = top;
}


const HEAVY: Gauge = { ...HV, r: 0.022, reach: 1300 };

export function fileMains(G: Grounds, m: Mains) {
  const p = G.p;
  for (const t of m.towers) {
    if (t.fixed) continue;
    p.add(t.x, t.z, (o) => drawTower(o, t, G));
    if (t.form === 'lattice') for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = new Frame(t.x, 0, t.z, t.yaw).XZ(i * t.r, j * t.r); p.post(q[0], t.y - 0.5, q[1], 0.6, 6); }
    else p.post(t.x, t.y - 0.5, t.z, t.r * (t.form === 'mono' ? 1.5 : 1), 10);
    p.hold(t.x, t.z, t.form === 'lattice' ? 7 : 1.5);
    for (const g of t.guys) p.post(g[0], G.footing(g[0], g[1]), g[1], 0.15, 1.5);
  }
  for (const e of m.edges) p.add((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, (o) => drawSpan(o, e));
}

function drawSpan(o: Sink, e: Edge) {
  const [A, B, SA, SB] = e.ends, n = o.lod ? clamp(Math.round(e.len / 35), 3, 8) : clamp(Math.round(e.len / 12), 6, 20);
  const g = e.kv >= 100 ? HEAVY : HV;
  A.forEach((a, i) => { if (B[i]) strung(o, a, B[i], e.sag, g, n); });
  SA.forEach((a, i) => { if (SB[i]) strung(o, a, SB[i], e.sag * 0.85, STATIC, Math.ceil(n * 0.75)); });
  if (!e.under) return;
  const fa = new Frame(e.a.x, e.a.y, e.a.z, e.a.yaw), fb = new Frame(e.b.x, e.b.y, e.b.z, e.b.yaw);
  const at = (f: Frame, t: Tower, s: Slot) => f.P(s.x, t.h + s.h + 0.3, 0);
  const ua = e.a.under.map((s) => at(fa, e.a, s)), ub = pair(ua, e.b.under.map((s) => at(fb, e.b, s)), e);
  ua.forEach((a, i) => { if (!o.lod || !i) strung(o, a, ub[i], ubSag(e), PRIMARY, Math.ceil(n * 0.7)); });
  if (!o.lod) strung(o, fa.P(radiusAt(e.a, e.a.h - UB2) + 0.12, e.a.h - UB2, 0), fb.P(radiusAt(e.b, e.b.h - UB2) + 0.12, e.b.h - UB2, 0), ubSag(e), COMMS, Math.ceil(n * 0.7));
}

const radiusAt = (t: Tower, y: number) => lerp(t.r, t.form === 'wood' ? t.r * 0.6 : t.r * 0.42, clamp(y / t.top, 0, 1));

function skin(k: Kit, t: Tower, kk = 1) {
  if (t.form === 'wood') return k.paint('polewood', 0xe8e0d8, kk, 0.3);
  if (t.concrete) return k.paint('precast', 0xd8d6d0, kk, 0.4);
  if (t.form === 'lattice') return k.paint('steel', GALV, kk, 0.3);
  return k.paint('steel', DARKSTEEL, kk, 0.12);
}

function shaft(k: Kit, t: Tower, y0: number, y1: number, seg: number, flat: boolean, bulge = 1) {
  const r0 = radiusAt(t, y0) * bulge, r1 = radiusAt(t, y1) * bulge;
  if (!flat) { k.cyl(0, y0, 0, r0, r1, y1 - y0, seg, false); return; }
  const rows = [0, 0.08, 0.3, 1];
  for (let s = 0; s < seg; s++) {
    const a = (s / seg) * Math.PI * 2, b = ((s + 1) / seg) * Math.PI * 2, m = (a + b) / 2, i0 = k.n, nx = Math.cos(m) * k.cs + Math.sin(m) * k.sn, nz = -Math.cos(m) * k.sn + Math.sin(m) * k.cs;
    for (const u of rows) {
      const r = lerp(r0, r1, u), y = lerp(y0, y1, u);
      [a, b].forEach((q, j) => { const w = k.P(Math.cos(q) * r, y, Math.sin(q) * r); k.v(w[0], w[1], w[2], nx, 0.01, nz, ((s + j) / seg) * r0 * 6.28, y); });
    }
    for (let i = 0; i < rows.length - 1; i++) { const j = i0 + i * 2; k.idx.push(j, j + 2, j + 3, j, j + 3, j + 1); }
  }
}

function drawTower(o: Sink, t: Tower, G: Grounds) {
  const lv = o.lod ? 0 : 1, k = o.big.frame(t.x, t.y, t.z, t.yaw), P = (x: number, y: number, z: number) => k.P(x, y, z);
  const F = o.near ? o.fine(t.x, t.z).frame(t.x, t.y, t.z, t.yaw) : null;
  const ilv = !lv ? 0 : o.quality === 'low' ? 1 : 2;
  const v = placeSeed(t.x, t.z) % 997;
  k.u0 = (v * 0.61) % 7; k.v0 = (v * 1.37) % 9;
  const porcelain = t.kv >= 100 ? PORCELAIN : POLYMER, caps = t.kv >= 100;

  if (t.form === 'lattice') lattice(k, t, lv);
  else {
    skin(k, t, 0.9 + (placeSeed(t.x, t.z, 'skin') % 7) * 0.03);
    if (t.form === 'wood') {
      k.paint('polewood', 0xe8e0d8, 0.7, 0.3); k.cyl(0, -0.6, 0, t.r, t.r * 0.99, 1.2, lv ? 12 : 5, false);
      skin(k, t); shaft(k, t, 0.6, t.top, lv ? 12 : 5, false);
      if (lv) skin(k, t).cyl(0, t.top, 0, radiusAt(t, t.top), 0.02, 0.12, 12, false);
    } else if (t.concrete) {
      k.cyl(0, -0.5, 0, t.r * 1.03, t.r, 1.1, lv ? 16 : 6, false); shaft(k, t, 0.6, t.top, lv ? 16 : 6, false);
      if (lv) k.cyl(0, t.top - 0.05, 0, radiusAt(t, t.top), 0.05, 0.2, 12, false);
    } else {
      shaft(k, t, 0.45, t.top, lv ? 12 : 6, !!lv);
      if (lv) {
        k.cyl(0, t.top, 0, radiusAt(t, t.top) * 1.1, 0.04, 0.15, 12, false);
        const j = t.top * 0.42; skin(k, t, 0.85).cyl(0, j, 0, radiusAt(t, j) * 1.06, radiusAt(t, j) * 1.03, 1.2, 12, false);
        skin(k, t, 0.8).cyl(0, 0.42, 0, t.r * 1.4, t.r * 1.4, 0.08, 16);
      }
      k.paint('concrete', 0xe0ddd6, 1, 0.6);
      const i1 = k.n;
      k.cyl(0, -0.8, 0, t.r * 1.7, t.r * 1.65, 1.22, lv ? 18 : 6);
      groundShade(k, i1, t.y, 0.4, 0.6);
      if (F) {
        F.paint('steel', 0x8a8d90, 1, 0.5);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; F.cyl(Math.cos(a) * t.r * 1.22, 0.5, Math.sin(a) * t.r * 1.22, 0.04, 0.04, 0.12, 6); F.cyl(Math.cos(a) * t.r * 1.22, 0.62, Math.sin(a) * t.r * 1.22, 0.02, 0.02, 0.08, 4); }
        skin(F, t, 0.9);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; F.strut(P(Math.cos(a) * t.r * 1.3, 0.5, Math.sin(a) * t.r * 1.3), P(Math.cos(a) * t.r * 0.98, 1.0, Math.sin(a) * t.r * 0.98), 0.03, 0.14); }
        for (let y = 3.5, i = 0; y < t.h - 1; y += 0.9, i++) { const s = i % 2 ? 1 : -1, r = radiusAt(t, y); F.rod(s * 0.2, y, r * 0.95, s * 0.22, y, r + 0.2, 0.015, 3); }
        placard(F, 0, 2, -t.r - 0.01, 0.4, 0.3);
        F.paint('matte', 0x9a6644, 0.8, 0.4).pipe([P(0, 1.2, t.r + 0.01), P(0, 0.6, t.r * 1.45), P(0, 0.45, t.r * 1.72), P(0, -0.1, t.r * 1.75)], 0.012, 4);
      }
    }
  }

  for (const s of t.slots) {
    const y = t.h + s.h, tip = P(s.x, y, 0), root = Math.sign(s.x) || 1;
    if (t.form === 'wood') {
      const r = radiusAt(t, y), base = P(root * r * 0.8, y - 0.2, 0);
      if (t.dead) {
        if (lv) { k.paint('steel', GALV, 1, 0.2); k.tube(base, P(s.x, y, 0), 0.06, 6, 0.04); k.tube(P(root * r * 0.8, y - 0.9, 0), P(s.x * 0.7, y, 0), 0.025, 4); }
        else { skin(k, t).tube(base, tip, 0.08, 3); }
      } else if (lv) { k.paint('steel', GALV, 1, 0.2).cyl(0, y - 0.45, 0, r * 1.12, r * 1.12, 0.3, 10, false); }
      if (!t.dead) insulator(k, base, tip, 0.1, ilv, POLYMER);
    } else if (t.form === 'mono') {
      const ya = y + s.hang, r = radiusAt(t, ya), arm = P(s.x, ya, 0);
      if (t.concrete) k.paint('steel', GALV, 1, 0.2); else skin(k, t);
      if (lv) {
        const c1 = P(s.x * 0.55, ya + 0.28, 0);
        k.tube(P(root * r * 0.7, ya, 0), c1, t.r * 0.28, 8, t.r * 0.2); k.tube(c1, arm, t.r * 0.2, 8, 0.06);
        k.cyl(0, ya - 0.25, 0, r * 1.08, r * 1.08, 0.5, 12, false);
        k.tube(up3(arm, 0.05), up3(arm, -0.12), 0.05, 5);
      } else stick(k, P(0, ya + 0.1, 0), arm, 0.28);
    }
    const head = P(s.x, y + s.hang, 0);
    if (!t.dead && t.form !== 'wood') {
      insulator(k, up3(head, -0.1), up3(tip, 0.1), 0.13, ilv, porcelain, caps);
      if (lv) {
        k.paint('steel', GALV, 0.9, 0.2).box(s.x, y - 0.05, 0, 0.08, 0.14, 0.4, true);
        if (t.kv >= 100) { const a = P(s.x, y - 0.12, 0.9); k.paint('steel', 0x777a7c).tube(up3(a, 0.12), a, 0.012, 3); k.tube(add3(a, [-k.sn * 0.25, 0, -k.cs * 0.25]), add3(a, [k.sn * 0.25, 0, k.cs * 0.25]), 0.035, 6); }
      }
    }
  }
  if (t.dead && lv) {
    const ends = t.edges.map((e) => (e.a === t ? e.ends[0] : e.ends[1]));
    for (const s of t.slots) {
      const tip = P(s.x, t.h + s.h, 0);
      const here = ends.flatMap((l, i) => l.filter((q) => Math.abs(Math.hypot(q[0] - tip[0], q[2] - tip[2]) - strain(t)) < 0.05 && Math.abs(q[1] - tip[1]) < 0.2).map((q) => ({ q, i })));
      for (const { q } of here) {
        insulator(k, add3(tip, norm3(sub3(q, tip)), 0.15), q, 0.12, ilv, porcelain, caps);
        k.paint('steel', GALV).tube(tip, add3(tip, norm3(sub3(q, tip)), 0.15), 0.04, 4);
      }
      for (let i = 1; i < here.length; i++) strung(o, here[0].q, here[i].q, 0.7 + strain(t) * 0.3, HV, 8);
    }
  }
  if (t.form === 'mono' && lv) k.paint('steel', t.concrete ? GALV : DARKSTEEL, 1, 0.15).box(0, t.top - 0.3, 0, 0.6, 0.3, 0.3, true);

  if (t.under.length) {
    const y = t.h + t.under[0].h, z = radiusAt(t, y) + 0.06;
    if (t.form === 'wood') skin(k, t, 1.05); else k.paint('matte', 0x8f969a, 1, 0.2);
    if (!lv) stick(k, P(-1.7, y, 0), P(1.7, y, 0), 0.16);
    else if (t.form === 'wood') for (const s of [-1, 1]) timber(k, P(-1.7, y - 0.07, s * z), P(1.7, y - 0.07, s * z), 0.12, 0.14);
    else k.box(0, y - 0.14, 0, 3.4, 0.14, 0.2, true);
    if (lv) {
      k.paint('steel', GALV, 0.9, 0.2);
      for (const s of [-1, 1]) k.tube(P(0, y - 0.9, 0), P(s * 0.9, y - 0.1, 0), 0.03, 4);
      for (const s of t.under) { const w = t.form === 'wood' ? z : 0; insulator(k, P(s.x, y, w), P(s.x, y + 0.3, w * 0.3), 0.06, 1, 0xa8b0b5); }
      k.paint('steel', GALV).box(radiusAt(t, t.h - UB2) + 0.05, t.h - UB2 - 0.05, 0, 0.16, 0.08, 0.3, true);
    }
  }
  for (const g of t.guys) {
    const gy = G.footing(g[0], g[1]), A = P(0, t.h + t.top - t.h - 2.5, 0), B = [g[0], gy + 0.2, g[1]], A2 = P(0, t.h, 0);
    if (lv) {
      cable(o, [A, B], { ...GUY, r: 0.011, reach: 300 }); cable(o, [A2, B], { ...GUY, r: 0.011, reach: 300 });
      const d = norm3(sub3(A2, B));
      k.paint('matte', YELLOW, 1, 0.3).tube(add3(B, d, 0.15), add3(B, d, 2.6), 0.04, 8);
      k.paint('steel', GALV, 0.7, 0.6); drum(k, [g[0], gy - 0.2, g[1]], add3(B, d, 0.25), 0.03, 6);
    }
  }
  k.u0 = 0; k.v0 = 0;
}

function lattice(k: Kit, t: Tower, lv: number) {
  const P = (x: number, y: number, z: number) => k.P(x, y, z);
  const waist = Math.min(...t.slots.map((s) => t.h + s.h + s.hang)), crown = t.h + t.shield[0].h;
  const dc = t.circuits === 2, body = dc ? waist - 3 : waist - 9, W = 1.2;
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.paint('concrete', 0xe0ddd6, 1, 0.6).cyl(i * t.r, -0.6, j * t.r, 0.6, 0.5, 1.2, lv ? 10 : 4);
  skin(k, t);
  const stage = (y0: number, y1: number, w0: number, w1: number) => truss(k, P(0, y0, 0), P(0, y1, 0), w0 * 2, w0 * 2, lv, 0.22, w1 / w0, [k.sn, 0, k.cs], 'x');
  const split = body * 0.55, mid = lerp(t.r, W, 0.6);
  stage(0.5, split, t.r, mid); stage(split, body, mid, W);
  if (dc) {
    stage(body, crown - 4, W, 0.7);
    for (const s of t.slots) truss(k, P(Math.sign(s.x) * 0.9, t.h + s.h + s.hang + 0.9, 0), P(s.x, t.h + s.h + s.hang + 0.1, 0), 1.6, 1.8, lv, 0.1, 0.15);
    for (const s of t.shield) truss(k, P(Math.sign(s.x) * 0.6, crown - 4.5, 0), P(s.x, crown, 0), 1.2, 1.4, lv, 0.08, 0.2);
    return;
  }
  for (const sg of [-1, 1]) truss(k, P(sg * W, body, 0), P(sg * 4, waist + 1.5, 0), 1.8, 1.8, lv, 0.14, 0.7);
  truss(k, P(-8.3, waist + 1, 0), P(8.3, waist + 1, 0), 1.4, 1.6, lv, 0.12);
  for (const s of t.shield) truss(k, P(s.x, waist + 1.8, 0), P(s.x, crown, 0), 1.2, 1.2, lv, 0.08, 0.2);
  for (const s of t.slots) k.tube(P(s.x, waist + 0.3, 0), P(s.x, t.h + s.h + s.hang, 0), 0.06, 4);
}
