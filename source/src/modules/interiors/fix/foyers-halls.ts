
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { isWayIn, rayOf, sameDoor } from '../gen/exitseat.ts';
import { trimmable } from '../gen/overhang.ts';
import { clamp, edgeDist, inPoly, inRect, inset, overlaps, polyArea, rPoly, rd, rectOf, rw, segDist, type Frame2, type Rect } from '../geom.ts';
import { exactKind, isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, frameFor, groundFloor, type Door, type Exit, type PRoom, type Wall } from '../plan.ts';
import { innerOf, sharedEdges, split, union, type Shared } from './foyers-geom.ts';
import { leadOn } from './foyers-onward.ts';
import { pinsOf, setPins, type Pin, type Pins } from './foyers-pin.ts';

type Into = (p: Plan, e: Entrance) => Exit | undefined;
type Ways = () => { b: Building; host: Building; door: Entrance }[];

const WORKS = /warehouse|workshop|garage|auto|storage|util|agri|farm|barn|greenhouse|industrial|parking|kiosk|stadium|arena|tower|press_box|observatory|laundry/;
const TRADE = /retail|restaurant|fast_food|cafe|bar|salon|bank|convenience|grocery|pharmacy|commercial/;
const BACK = new Set<Kind>(['storage', 'mechanical']);
const PRIVATE = new Set<Kind>(['apartment', 'dorm', 'bedroom']);
const CHORE = new Set<Kind>(['kitchen', 'kitchen_pro', 'laundry', 'locker']);
const WET = new Set<Kind>(['restroom', 'bathroom']);
const CLOSED = new Set<Kind>(['office', 'meeting', 'classroom', 'music', 'mailroom', 'computer_lab']);
const RECEIVES = /leas|recept|lobby|front|waiting|welcome|check|admiss|ticket|box office|post office|rental|sales|showroom|visitor|customer|branch|suite|gallery/i;
const SHARED = new Set<Kind>(['lounge', 'living', 'dining', 'dining_room', 'library', 'gallery', 'ballroom', 'gym', 'worship', 'open_office', 'game_room', 'fitness']);
const VENUE = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'bar', 'salon', 'bank']);
const BACKDOOR = /\b(service|staff|loading|dock|receiving|deliver|garage|vehicle|freight|emergency|unit|apt|patio|kitchen|maintenance|employee)\b/i;
const FIXED = /dock|loading|receiving|shipping|vault|garage|data cent|collection|archive|townho|town ho|bi-level|loft|cooler|freezer|coffee bar|open kitchen/i;
const PLAIN = /^((typical|shared|communal|community|resident|building|small|main|rear) )*((one|two|three|four|five|\d)[- ]?(bed|bedroom|br)s?[- ,]*)*(single |double )?(apartment|flat|unit|studio|bedroom|room|double|single|storage|storeroom|stockroom|closet|pantry|service|mechanical|electrical|utility|equipment|storage and service|kitchen|laundry|break)( rooms?)?( unit)?( #?\w?\d+\w?)?( \(.*\))?$/i;

const FAR = 16, CELL = 0.4;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const mm = (v: number) => Math.round(v * 1000) / 1000;
const sum = (l: Polygon[]) => l.reduce((s, p) => s + polyArea(p), 0);
const other = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const breadth = (p: Polygon) => { const r = innerOf(p, 1500); return Math.min(rw(r), rd(r)); };
const wrongKind = (k: Kind) => BACK.has(k) || PRIVATE.has(k) || CHORE.has(k) || WET.has(k);
const editable = (r: InteriorRoom) => !r.verified && !r.unit && !r.home && !r.furniture?.length && !r.space?.stair && (r.space?.spanLevels ?? 1) <= 1;
const plain = (r: InteriorRoom) => !r.name || PLAIN.test(r.name.trim());
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home && r.src.kind !== 'void' && (!!exactKind(r.src.kind) || /hall|corr|lobb|vestib|foyer|entr|atrium|recept|narthex|passag/i.test(r.src.kind));
const longest = (a: Polygon, b: Polygon): Shared | undefined => (overlaps(inset(rectOf(a[0]), -0.4), rectOf(b[0])) ? sharedEdges(a, b, (x, z) => inPoly(b, x, z)).sort((m, n) => n.len - m.len)[0] : undefined);

const closedKind = (k: Kind, r: InteriorRoom) => CLOSED.has(k) && !r.tenant && !RECEIVES.test(`${r.kind.replace(/_/g, ' ')} ${r.name ?? ''}`);

function isWrongRoom(P: Plan, r: PRoom) {
  if (closedKind(r.kind, r.src)) return editable(r.src) && !r.faces && r.area <= (r.kind === 'mailroom' ? 60 : 130) && P.rooms.some((q) => hall(q) && q.reached && off(q.poly, r.spot) < FAR);
  if (!wrongKind(r.kind) || !editable(r.src) || r.src.kind === 'loading_dock' || FIXED.test(r.src.name ?? '')) return false;
  if (r.src.tenant && !PRIVATE.has(r.kind)) return false;
  const total = P.rooms.reduce((s, q) => s + q.area, 0);
  if (!PRIVATE.has(r.kind) && (r.area > total * 0.5 || (r.area > 200 && (r.src.name || r.kind !== 'storage')))) return false;
  if (r.kind === 'locker' && r.area > 100) return false;
  return true;
}

class Site {
  P: Plan; L: InteriorLayout; host: PRoom; body = new Set<number>();
  price: number[];
  goal: number[];
  links: XZ[];
  front: boolean; service: boolean;
  constructor(P: Plan, L: InteriorLayout, host: PRoom, front: boolean, service = false) {
    this.P = P; this.L = L; this.host = host; this.front = front; this.service = service;
    this.body.add(host.i);
    for (const i of this.body) for (const d of P.rooms[i].doors) if (d.b >= 0) this.body.add(other(d, i));
    const rooms = [...this.body].map((i) => P.rooms[i]).filter((r) => r.reached);
    const onward = (r: PRoom) => {
      const seen = new Set([r.i]);
      let a = 0;
      for (const i of seen) {
        a += P.rooms[i].area;
        if (a > 120 || P.rooms[i].kind === 'stairs') return true;
        for (const d of P.rooms[i].doors) if (d.b >= 0 && other(d, i) !== host.i) seen.add(other(d, i));
      }
      return false;
    };
    const halls = rooms.filter((r) => hall(r) && r.area >= 4 && Math.min(rw(r.box), rd(r.box)) > 1.2 && onward(r));
    const near = halls.some((r) => off(r.poly, host.spot) < FAR + Math.sqrt(host.area) / 2);
    const trade = TRADE.test(L.kind ?? '');
    this.links = P.links.filter((l) => !['stairs', 'elevator'].includes(P.rooms[l.room]?.kind)).map((l) => l.at);
    this.goal = P.rooms.map((r) => {
      if (r === host || !this.body.has(r.i) || !r.reached || r.src.unit || r.src.home) return Infinity;
      if (halls.includes(r)) return r.kind === 'lobby' ? 0 : 1;
      if (CLOSED.has(host.kind) || !front && PRIVATE.has(host.kind) && this.service) return Infinity;
      if (r.kind === 'stairs') return near ? 14 : 6;
      if (near || r.area < 15 || r.faces || r.src.kind === 'pool') return Infinity;
      if (SHARED.has(r.kind)) return (trade && r.src.tenant ? Infinity : 8) + (r.area < 30 ? 6 : 0);
      if (!front) return r.area >= 80 && !wrongKind(r.kind) && !r.src.tenant && r.kind !== 'garage' ? 14 : Infinity;
      if (r.kind === 'workshop' && r.area >= 150 && !r.src.tenant) return 12;
      return r.area >= 60 && /office|lab|classroom|studio|meeting/.test(r.kind) && !r.src.tenant ? 18 : Infinity;
    });
    this.price = P.rooms.map((r) => {
      if (!this.body.has(r.i) || !editable(r.src) || FIXED.test(r.src.name ?? '') || this.goal[r.i] < Infinity) return Infinity;
      if (r === host) return BACK.has(r.kind) ? 0.3 : 0.8;
      if (r.kind === 'mailroom' && r.area <= 30) return 1.2;
      if (r.src.tenant) return Infinity;
      if (BACK.has(r.kind)) return r.src.name && !plain(r.src) ? 2 : 0.6;
      if (PRIVATE.has(r.kind)) return plain(r.src) ? 2.2 : Infinity;
      return r.kind === 'office' && !r.src.name ? 2.5 : Infinity;
    });
  }
  mayTake(r: PRoom) {
    const alike = this.P.rooms.filter((q) => q.kind === r.kind).length;
    if (r.kind === 'mailroom') return r.area <= 30;
    if (CLOSED.has(r.kind)) return r === this.host && !r.src.name && !r.src.number && !r.src.space && r.area <= (this.front ? 36 : 16) && alike >= 3;
    if (!this.front) return BACK.has(r.kind) ? r.area <= 40 : r === this.host && r.kind === 'dorm' && r.area <= 20 && alike >= 8;
    if (BACK.has(r.kind)) return r.area <= (r === this.host ? 160 : 60);
    if (r !== this.host) return false;
    if (r.kind === 'apartment') return r.area <= 36 && alike >= 4;
    if (PRIVATE.has(r.kind)) return r.area <= 40 && (alike >= 3 || r.area < 12);
    return r.area <= 30 && alike >= 2;
  }
}

class Bay {
  o: XZ; n: XZ;
  constructor(o: XZ, n: XZ) { this.o = o; this.n = n; }
  pt(s: number, t: number): XZ { return [this.o[0] + this.n[1] * s + this.n[0] * t, this.o[1] - this.n[0] * s + this.n[1] * t]; }
  st([x, z]: XZ): XZ { const dx = x - this.o[0], dz = z - this.o[1]; return [dx * this.n[1] - dz * this.n[0], dx * this.n[0] + dz * this.n[1]]; }
  rect(s0: number, s1: number, t0: number, t1: number) { return rectOf([this.pt(s0, t0), this.pt(s1, t1)]); }
}

interface Anchor { at: XZ; n: XZ; cost: number }
interface Shape { cut: Rect[]; goal: PRoom; cost: number; whole?: boolean }
interface Laid { way: Polygon; goal: PRoom; gives: { r: PRoom; keep: Polygon[] }[]; cost: number; anchor: Anchor }

class Field {
  S: Site; B: Bay; w: number; h: number; at: Int32Array;
  constructor(S: Site, B: Bay) {
    this.S = S; this.B = B; this.w = Math.round((2 * FAR) / CELL); this.h = Math.round((FAR + 4) / CELL);
    this.at = new Int32Array(this.w * this.h);
    const g = S.P.grid;
    for (let k = 0; k < this.at.length; k++) { const [x, z] = B.pt(this.s(k), this.t(k)), c = g.idx(x, z); this.at[k] = c < 0 ? -1 : S.P.cellRoom[c]; }
  }
  s(k: number) { return ((k % this.w) + 0.5) * CELL - FAR; }
  t(k: number) { return (Math.floor(k / this.w) + 0.5) * CELL - 4; }
  room(s: number, t: number) { const i = Math.floor((s + FAR) / CELL), j = Math.floor((t + 4) / CELL); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.at[j * this.w + i]; }
  free(q: number) { return q >= 0 && this.S.price[q] < Infinity; }
  ends(q: number) { return q >= 0 && this.S.goal[q] < Infinity; }
}

interface Leg { deep: boolean; c: number; from: number; dir: number; w: number }

function shapes(S: Site, A: Anchor, width: number): Shape[] {
  const out: Shape[] = [], axes: XZ[] = [];
  if (Math.abs(A.n[0]) > 0.5) axes.push([Math.sign(A.n[0]), 0]);
  if (Math.abs(A.n[1]) > 0.5) axes.push([0, Math.sign(A.n[1])]);
  for (const n of axes) {
    const B = new Bay(A.at, n), F = new Field(S, B), base = A.cost + (1 - (n[0] * A.n[0] + n[1] * A.n[1])) * 4;
    const seen = new Set<string>(), corners = S.host.poly[0].map((p) => B.st(p));
    const at = (l: Leg, d: number, o = 0) => (l.deep ? F.room(l.c + o, l.from + l.dir * d) : F.room(l.from + l.dir * d, l.c + o));
    const box = (l: Leg, d0: number, d1: number) => {
      const a = l.from + l.dir * d0, b = l.from + l.dir * d1, lo = Math.min(a, b), hi = Math.max(a, b);
      return l.deep ? [l.c - l.w / 2, l.c + l.w / 2, lo, hi] : [lo, hi, l.c - l.w / 2, l.c + l.w / 2];
    };
    const add = (boxes: number[][], goal: number, cost: number) => {
      const key = boxes.flat().map((v) => Math.round(v * 3)).join() + ':' + goal;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ cut: boxes.map(([a, b, c, d]) => B.rect(a, b, c, d)), goal: S.P.rooms[goal], cost: base + cost + S.goal[goal] });
    };
    const walk = (l: Leg, start: number, most: number, meet: (d: number, q: number, cost: number) => void) => {
      const offs = [-l.w / 2 + 0.35, -l.w / 4, 0, l.w / 4, l.w / 2 - 0.35];
      let cost = 0, d = start, met = -1;
      for (; d <= most; d += CELL) {
        const row = offs.map((o) => at(l, d, o)), open = row.filter((q) => F.free(q) || F.ends(q));
        if (open.length < 4 && !(start === 0 && d < 1.6 && l.deep)) break;
        const g = row.find((q) => F.ends(q) && row.filter((o) => o === q).length >= 3);
        if (g !== undefined && g !== met) { met = g; meet(d, g, cost); }
        if (row.filter((q) => F.ends(q)).length >= 4) break;
        cost += CELL * (1 + Math.max(0, ...row.filter((q) => F.free(q)).map((q) => S.price[q])));
      }
      return d;
    };
    const hug = (l: Leg): Leg => {
      let a = l.c - l.w / 2, b = l.c + l.w / 2;
      const near = corners.filter((p) => p[1] > -1 && p[1] < 6).map((p) => p[0]);
      const lo = near.filter((v) => v < a + 0.25 && v > a - 1.4).sort((m, k) => k - m)[0], hi = near.filter((v) => v > b - 0.25 && v < b + 1.4).sort((m, k) => m - k)[0];
      if (lo !== undefined) a = lo - 0.02;
      if (hi !== undefined) b = hi + 0.02;
      return { ...l, c: (a + b) / 2, w: b - a };
    };
    for (const w of [width, 2.2, 1.9]) for (const lean of [0, -1, 1]) {
      const pen = (width - w) * 4, c = lean * Math.max(0, w / 2 - 0.9);
      const first: Leg = { deep: true, c, from: 0, dir: 1, w }, wide = hug(first);
      const back = -3;
      const far = walk(first, 0, FAR, (d, q, cost) => add([box(wide, back, d + 1.2)], q, cost + pen));
      const turns = new Set<number>([w / 2 + 0.2, Math.round((far - w / 2) * 5) / 5]);
      for (let t = w / 2 + 1.6; t < far - w / 2; t += 1.6) turns.add(t);
      for (const t of turns) {
        if (t < w / 2 || t > far - w / 2 + 0.3) continue;
        const early = t - w / 2 < 1.3;
        for (const dir of [1, -1]) {
          const leg: Leg = { deep: false, c: t, from: c, dir, w };
          const head = (end: number) => { const b2 = box(leg, -w / 2, end); if (early) b2[2] = back; return [box(wide, back, t + w / 2), b2]; };
          const run = walk(leg, 0, 13, (d, q, cost) => add(head(d + 1.2), q, cost + t * 1.8 + 4 + pen));
          if (lean || (!S.front && !S.service)) continue;
          for (let d = w; d <= run - w / 2 + 0.3; d += 1.6) {
            const on: Leg = { deep: true, c: c + dir * d, from: t, dir: 1, w };
            walk(on, 0, 10, (e, q, cost) => add([...head(d + w / 2), box(on, -w / 2, e + 1.2)], q, cost + (t + d) * 1.8 + 8 + pen));
          }
        }
      }
    }
  }
  return out;
}

function lay(S: Site, A: Anchor, sh: Shape): Laid | undefined {
  const cut = sh.cut.map(rPoly), win = rectOf(cut.flatMap((p) => p[0]));
  const take: Polygon[] = [], gives: Laid['gives'] = [], grown = new Map<PRoom, Polygon>();
  let cost = sh.cost * 0.5;
  for (const r of S.P.rooms) {
    if (!overlaps(win, r.box) || S.price[r.i] === Infinity || (sh.whole && r !== S.host)) continue;
    const { inside, outside } = sh.whole ? { inside: [r.poly], outside: [] } : split(r.poly, cut);
    if (sum(inside) < 0.5) continue;
    const least = r.kind === 'apartment' ? 20 : PRIVATE.has(r.kind) ? 10 : CHORE.has(r.kind) ? Math.max(9, r.area * 0.45) : CLOSED.has(r.kind) ? Math.max(r.kind === 'classroom' ? 24 : 10, r.area * 0.55) : BACK.has(r.kind) ? 8 : 10;
    const thin = CLOSED.has(r.kind) ? Math.min(3, Math.min(rw(r.inner), rd(r.inner)) * 0.95) : Math.min(r.kind === 'apartment' ? 2.8 : 2.3, Math.min(rw(r.inner), rd(r.inner)) * 0.8);
    const good = outside.filter((p) => polyArea(p) >= least && breadth(p) >= thin);
    const keep = good.slice(0, plain(r.src) && !r.src.number && (BACK.has(r.kind) || r.kind === 'apartment') ? 2 : 1);
    if (!keep.length && !S.mayTake(r)) return undefined;
    if (S.links.some((l) => off(r.poly, l) < 0.1 && !keep.some((p) => inPoly(p, l[0], l[1])) && !sh.whole)) return undefined;
    let scraps = 0;
    const left: Polygon[] = [];
    for (const p of outside) {
      if (keep.includes(p)) continue;
      const a = polyArea(p);
      if (a > 6 && keep.length && !BACK.has(r.kind)) {
        const to = S.P.rooms.filter((q) => q !== r && q.kind === r.kind && editable(q.src) && plain(q.src) && !q.src.tenant && (!overlaps(win, q.box) || S.price[q.i] === Infinity || sum(split(q.poly, cut).inside) < 0.5))
          .map((q) => ({ q, e: longest(p, grown.get(q) ?? q.poly) })).filter((o) => (o.e?.len ?? 0) >= 2).sort((m, k) => k.e!.len - m.e!.len)[0];
        const u = to && union([grown.get(to.q) ?? to.q.poly, p]);
        if (to && u?.length === 1) { grown.set(to.q, u[0]); left.push(p); continue; }
      }
      scraps += a;
    }
    if (scraps > (BACK.has(r.kind) ? (S.front ? 70 : 20) : CLOSED.has(r.kind) ? 12 : 24)) return undefined;
    const gone = r.area - sum(keep) - sum(left);
    cost += gone * S.price[r.i] + scraps * 0.8 + sum(left) * 0.4 + (keep.length ? 0 : BACK.has(r.kind) ? 4 : 40) + (keep.length > 1 ? 6 : 0);
    gives.push({ r, keep });
    const stay = [...keep, ...left];
    take.push(...(stay.length ? split(r.poly, stay).outside : [r.poly]));
  }
  if (!gives.length) return undefined;
  for (const [r, p] of grown) gives.push({ r, keep: [p] });
  const joined = union(take), way = joined[0];
  if (!way || sum(joined.slice(1)) > 0.5) return undefined;
  const inn = (d: number, o = 0): XZ => [A.at[0] + A.n[0] * d - A.n[1] * o, A.at[1] + A.n[1] * d + A.n[0] * o];
  const open = (p: XZ) => inPoly(way, p[0], p[1]) || S.goal[S.P.roomAt(p[0], p[1])] < Infinity;
  if (off(way, inn(0.5)) > 0.2) return undefined;
  for (const d of [0.6, 1.4]) for (const o of [-0.6, 0, 0.6]) if (!open(inn(d, o))) return undefined;
  if (breadth(way) < 1.6) return undefined;
  const meet = longest(way, sh.goal.poly);
  if (!meet || meet.len < 1.5) return undefined;
  let clear = 0;
  for (const o of [-0.5, 0, 0.5]) { let d = 0.5; while (d < 7 && open(inn(d, o))) d += 0.5; clear += d / 3; }
  return { way, goal: sh.goal, gives, anchor: A, cost: cost + (meet.len < 2 ? 6 : 0) + (7 - clear) * 2 };
}

interface Part { id: string; poly: Polygon; r?: PRoom; way?: boolean }

function apply(S: Site, laid: Laid, front: boolean) {
  const { P } = S, F = P.frame, f = P.floor;
  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
  const poly = (p: Polygon): Polygon => p.map((r) => r.map(world));
  const ids = new Set(f.rooms.map((r) => r.id));
  const fresh = (base: string) => { let id = base; for (let i = 2; ids.has(id); i++) id = `${base}${i}`; ids.add(id); return id; };
  const given = new Map(laid.gives.map((g) => [g.r, g.keep]));
  const whole = laid.gives.find((g) => g.r === S.host && !g.keep.length);
  const id = whole ? S.host.src.id : fresh(`${f.level}.foyer`);
  const parts = new Map<PRoom, Part[]>(), rooms: InteriorRoom[] = [];
  for (const r of P.rooms) {
    const keep = given.get(r);
    parts.set(r, keep ? keep.map((p, i) => ({ id: i ? fresh(`${r.src.id}b`) : r.src.id, poly: p, r })) : [{ id: r.src.id, poly: r.poly, r }]);
  }
  const way: Part = { id, poly: laid.way, way: true };
  const made = dress(S, laid, id, poly(laid.way), front);
  for (const r of f.rooms) {
    const q = P.rooms.find((o) => o.src === r);
    if (!q || !given.has(q)) { rooms.push(r); continue; }
    for (const p of parts.get(q)!) rooms.push({ ...r, id: p.id, polygon: poly(p.poly) });
  }
  rooms.push(made);

  const openings: InteriorOpening[] = [];
  const touched = new Set([...given.keys()].map((r) => r.src.id));
  const near = (o: InteriorOpening) => { const p = F.toLocal(o.at[0], o.at[1]); return [...given.keys()].some((r) => inRect(r.box, p[0], p[1], 0.6) && edgeDist(r.poly, p[0], p[1]) < 0.6); };
  for (const o of f.openings ?? []) if (o.kind === 'exit' || o.kind === 'window' || !(o.between?.length === 2 ? o.between.some((k) => touched.has(k)) : near(o))) openings.push(o);
  const done = new Set<string>(), key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const door = (a: Part, b: Part, at: XZ, n: XZ, width: number, kind: 'door' | 'open', h?: number) => {
    done.add(key(a.id, b.id));
    openings.push({ at: world(at), yaw: mm(yawFromDir(n[0], n[1]) + F.angle), width: mm(width), kind, between: [a.id, b.id], ...(h ? { height: h } : {}) });
  };
  const join = (a: Part, b: Part, width = 1.3, kind: 'door' | 'open' = 'door') => {
    if (done.has(key(a.id, b.id))) return true;
    const e = longest(a.poly, b.poly);
    if (!e || e.len < 1.1) return false;
    door(a, b, e.mid, e.n, Math.min(width, e.len), kind);
    return true;
  };
  const goal = parts.get(laid.goal)![0];
  const into = (g: Part, r: PRoom) => (hall(r) ? join(way, g, 8, 'open') : r.kind === 'stairs' ? join(way, g, 1.6) : join(way, g, 3.2, 'open'));
  into(goal, laid.goal);
  for (const r of P.rooms) if (r !== laid.goal && hall(r) && S.goal[r.i] < Infinity && (longest(way.poly, r.poly)?.len ?? 0) >= 1.8) into(parts.get(r)![0], r);

  const holder = (r: PRoom, at: XZ) => { const l = given.has(r) ? [...parts.get(r)!, way] : parts.get(r)!; return l.slice().sort((a, b) => edgeDist(a.poly, at[0], at[1]) - edgeDist(b.poly, at[0], at[1]))[0]; };
  const later: [PRoom, PRoom, Door][] = [];
  for (const d of P.doors) {
    if (d.b < 0) continue;
    const A = P.rooms[d.a], B = P.rooms[d.b];
    if (!given.has(A) && !given.has(B)) { done.add(key(A.src.id, B.src.id)); continue; }
    const a = holder(A, d.at), b = holder(B, d.at);
    if (a === b) continue;
    const kind = d.kind === 'open' ? 'open' : 'door';
    if (edgeDist(a.poly, d.at[0], d.at[1]) < 0.8 && edgeDist(b.poly, d.at[0], d.at[1]) < 0.8) {
      if (done.has(key(a.id, b.id)) && (a.way || b.way)) continue;
      door(a, b, d.at, d.n, d.w, kind);
    } else later.push([A, B, d]);
  }
  for (const [A, B, d] of later) {
    const as = [...parts.get(A)!, ...(given.has(A) ? [way] : [])], bs = [...parts.get(B)!, ...(given.has(B) ? [way] : [])];
    outer: for (const a of as) for (const b of bs) if (a !== b && join(a, b, Math.min(d.w, 2), d.kind === 'open' ? 'open' : 'door')) break outer;
  }
  for (const r of given.keys()) for (const p of parts.get(r)!) {
    const onHall = [...done].some((k) => k.split('|').includes(p.id) && (k.split('|').includes(id) || P.rooms.some((q) => hall(q) && k.split('|').includes(q.src.id))));
    if (!onHall && !join(way, p)) for (const q of P.rooms) if (hall(q) && join(parts.get(q)![0], p)) break;
  }
  return { rooms, openings, id };
}

function dress(S: Site, laid: Laid, id: string, polygon: Polygon, front: boolean): InteriorRoom {
  const { P, L } = S, a = polyArea(laid.way), wide = breadth(laid.way) >= 3.4;
  const house = /^(house|residential)$/.test(L.kind ?? '');
  const lobby = P.rooms.find((r) => r.kind === 'lobby' && hall(r) && r.src.finish);
  const like = lobby ?? (hall(laid.goal) ? laid.goal : P.rooms.find((r) => hall(r) && r.src.finish) ?? (laid.goal.kind === 'stairs' ? undefined : laid.goal));
  const fin = L.finishes ?? {};
  let finish = fin.lobby ? 'lobby' : like?.src.finish ?? (fin.corridor ? 'corridor' : fin.residential ? 'residential' : undefined);
  if (finish && /concrete|block/.test(`${fin[finish]?.floor} ${fin[finish]?.wall}`) && !hall(laid.goal)) finish = fin.corridor ? 'corridor' : undefined;
  const big = front && a > 28 && wide;
  const room: InteriorRoom = house ? { id, kind: 'hall', name: front ? 'Entry hall' : undefined, polygon }
    : { id, kind: big ? 'lobby' : front || wide ? 'vestibule' : 'corridor', ...(front ? { name: big ? 'Lobby' : 'Foyer' } : {}), polygon };
  if (!room.name) delete room.name;
  if (finish) room.finish = finish;
  if (hall(laid.goal) && laid.goal.src.tenant) room.tenant = laid.goal.src.tenant;
  return room;
}

function anchors(S: Site, e: Entrance, x: Exit): Anchor[] {
  const { P } = S, ray = rayOf(P.frame, e), out: Anchor[] = [{ at: x.door.at, n: x.door.n, cost: 0 }];
  let best: Anchor | undefined;
  for (const w of P.walls) {
    if ((w.left < 0) === (w.right < 0) || w.len < 1.6) continue;
    const i = Math.max(w.left, w.right), n = inward(w), face = n[0] * ray.n[0] + n[1] * ray.n[1];
    if (face < 0.6 || S.price[i] === Infinity) continue;
    const s = segDist(ray.at[0], ray.at[1], w.a, w.b);
    if (s.d > 5) continue;
    const t = clamp(s.t * w.len, 0.8, w.len - 0.8), at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t], c = gap(at, ray.at) + (1 - face) * 3;
    if (!best || c < best.cost) best = { at, n, cost: c };
  }
  out[0].cost = gap(x.door.at, ray.at);
  if (best && gap(best.at, x.door.at) > 1) out.unshift(best);
  const deep = (at: XZ, n: XZ) => { let d = 0.3; while (d < 6) { const i = P.roomAt(at[0] + n[0] * d, at[1] + n[1] * d); if (i < 0 || (S.price[i] === Infinity && S.goal[i] === Infinity)) break; d += 0.3; } return d; };
  const w = x.door.wall;
  if (deep(x.door.at, x.door.n) < 3 && w.len > 4) {
    const t0 = segDist(x.door.at[0], x.door.at[1], w.a, w.b).t * w.len;
    const alt = [-3, -2, 2, 3].map((o) => t0 + o).filter((t) => t > 1 && t < w.len - 1).map((t): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t])
      .filter((at) => deep(at, x.door.n) >= 4 && !P.exits.some((y) => y !== x && gap(y.door.at, at) < 3)).sort((m, n) => gap(m, ray.at) - gap(n, ray.at))[0];
    if (alt) out.push({ at: alt, n: x.door.n, cost: gap(alt, ray.at) });
  }
  return out;
}

function candidates(S: Site, e: Entrance, x: Exit): Laid[] {
  const width = clamp((Number(e.width) || 1.6) + 1, 2.6, 3.4), all: Laid[] = [];
  for (const A of anchors(S, e, x)) {
    const list = shapes(S, A, width).sort((a, b) => a.cost - b.cost);
    if (S.mayTake(S.host)) for (const r of S.P.rooms) if (S.goal[r.i] < Infinity && (longest(S.host.poly, r.poly)?.len ?? 0) >= 1.5) list.unshift({ cut: [S.host.box], goal: r, cost: S.goal[r.i] + A.cost, whole: true });
    let n = 0, tries = 0;
    const tried = new Map<PRoom, number>();
    for (const sh of list) {
      const k = tried.get(sh.goal) ?? 0;
      if (k >= (S.front ? 24 : 10) || n > (S.front ? 10 : 5) || (!S.front && ++tries > 40)) continue;
      tried.set(sh.goal, k + 1);
      const l = lay(S, A, sh);
      if (l) { all.push(l); n++; }
    }
  }
  return all.sort((a, b) => a.cost - b.cost);
}

const lost = (P: Plan) => P.rooms.reduce((s, r) => s + (r.reached ? 0 : r.area), 0);

function sound(P: Plan, Q: Plan, e: Entrance, id: string, goal: string | undefined, hold: Pins['hold'], into: Into) {
  const x = into(Q, e);
  if (!x || Q.rooms[x.door.a].src.id !== id || x.land) return false;
  const r = Q.rooms[x.door.a];
  if (goal !== undefined && !r.doors.some((d) => d.b >= 0 && Q.rooms[other(d, r.i)].src.id === goal)) return false;
  if (lost(Q) > lost(P) + 4 || Q.links.length < P.links.length) return false;
  for (const dir of ['up', 'down'] as const) if (P.links.some((l) => l[dir]) && !Q.links.some((l) => l[dir])) return false;
  if (Q.links.filter((l) => Q.rooms[l.room]?.kind === 'stairs').length < P.links.filter((l) => P.rooms[l.room]?.kind === 'stairs').length) return false;
  return [...hold, ...(pinsOf(Q.floor)?.list ?? [])].every((h) => { const y = into(Q, h.door); return !!y && gap(Q.frame.toWorld(y.door.at[0], y.door.at[1]), h.at) < ('room' in h ? 6 : 1.5); });
}

const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);

function beside(S: Site, e: Entrance, x: Exit): (Anchor & { r: PRoom }) | undefined {
  const { P } = S, ray = rayOf(P.frame, e), now = gap(x.door.at, ray.at);
  let best: (Anchor & { r: PRoom }) | undefined;
  for (const w of P.walls) {
    if ((w.left < 0) === (w.right < 0) || w.len < 1.2) continue;
    const r = P.rooms[Math.max(w.left, w.right)], n = inward(w), face = n[0] * ray.n[0] + n[1] * ray.n[1];
    if (face < 0.7 || !S.body.has(r.i) || !r.reached || !((hall(r) && S.goal[r.i] < Infinity) || (r.kind === 'stairs' && S.goal[r.i] < 10))) continue;
    const s = segDist(ray.at[0], ray.at[1], w.a, w.b), lim = Math.min(w.len / 2, 0.9), t = clamp(s.t * w.len, lim, w.len - lim);
    const at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t], d = gap(at, ray.at);
    if (d > Math.max(3, Math.min(5, now + 1)) || (best && d + (r.kind === 'stairs' ? 1 : 0) >= best.cost)) continue;
    if (![0.6, 1.4].every((k) => [-0.4, 0.4].every((o) => P.roomAt(at[0] + n[0] * k - n[1] * o, at[1] + n[1] * k + n[0] * o) === r.i))) continue;
    if (P.exits.some((y) => y !== x && gap(y.door.at, at) < 2)) continue;
    best = { at, n, cost: d + (r.kind === 'stairs' ? 1 : 0), r };
  }
  return best;
}

function swap(S: Site): InteriorRoom[] | undefined {
  const { P, host } = S;
  if (!CHORE.has(host.kind) || host.src.space || !plain(host.src)) return undefined;
  const to = P.rooms.filter((r) => S.body.has(r.i) && /^(living|dining_room|lounge)$/.test(r.kind) && editable(r.src) && !r.src.space && !r.src.tenant && (!r.src.name || /^(living|dining|family) room$|^parlou?r$/i.test(r.src.name))
    && r.area > host.area * 0.6 && r.area < Math.max(30, host.area * 1.8) && !r.doors.some((d) => d.kind === 'exit') && !P.links.some((l) => l.room === r.i))
    .sort((a, b) => off(a.poly, host.spot) - off(b.poly, host.spot))[0];
  if (!to) return undefined;
  return P.floor.rooms.map((r) => (r === host.src ? { ...to.src, id: r.id, polygon: r.polygon } : r === to.src ? { ...host.src, id: r.id, polygon: r.polygon } : r));
}

function widen(S: Site): { rooms: InteriorRoom[]; openings: InteriorOpening[]; id: string } | undefined {
  const { P, host } = S, f = P.floor;
  if (PRIVATE.has(host.kind) || host.area > 40 || Math.min(rw(host.inner), rd(host.inner)) > 2.6 || P.links.some((l) => l.room === host.i)) return undefined;
  const to = P.rooms.filter((r) => hall(r) && S.goal[r.i] < Infinity && editable(r.src) && !r.src.tenant).map((r) => ({ r, e: longest(host.poly, r.poly) }))
    .filter((q) => (q.e?.len ?? 0) >= Math.max(4, Math.max(rw(host.box), rd(host.box)) * 0.6)).sort((a, b) => b.e!.len - a.e!.len)[0]?.r;
  const u = to && union([to.poly, host.poly]);
  if (!to || u?.length !== 1 || polyArea(u[0]) < to.area + host.area - 1) return undefined;
  const id = to.src.id, old = host.src.id;
  const polygon = u[0].map((r) => r.map((p): XZ => { const w = P.frame.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; }));
  const openings = (f.openings ?? []).filter((o) => !(o.between?.includes(old) && o.between.includes(id))).map((o) => (o.between?.includes(old) ? { ...o, between: o.between.map((k) => (k === old ? id : k)) } : o));
  for (const d of host.doors) {
    const q = d.b >= 0 ? P.rooms[other(d, host.i)] : undefined;
    if (!q || q === to || openings.some((o) => o.between?.includes(id) && o.between.includes(q.src.id))) continue;
    const w = P.frame.toWorld(d.at[0], d.at[1]);
    openings.push({ at: [mm(w[0]), mm(w[1])], yaw: mm(yawFromDir(d.n[0], d.n[1]) + P.frame.angle), width: mm(d.w), kind: d.kind === 'open' ? 'open' : 'door', between: [id, q.src.id] });
  }
  return { rooms: f.rooms.filter((r) => r !== host.src).map((r) => (r === to.src ? { ...r, polygon } : r)), openings, id };
}

function doubtful(f: InteriorFloor, e: Entrance, kind: string, front: boolean) {
  const near = f.rooms.filter((r) => r.kind !== 'void').map((r) => ({ r, d: off(r.polygon, e.at) })).filter((q) => q.d < 8);
  const odd = Math.min(...near.filter((q) => {
    const k = normKind(q.r.kind, kind);
    return editable(q.r) && (e.kind ? PRIVATE.has(k) : wrongKind(k) || (closedKind(k, q.r) && (front || !q.r.number)));
  }).map((q) => q.d));
  if (odd === Infinity) return false;
  const way = Math.min(...near.filter((q) => isCirculation(normKind(q.r.kind, kind)) && !q.r.unit).map((q) => q.d));
  return odd < way + (front ? 4 : 1);
}

const isPublic = (e: Entrance) => !e.kind && isWayIn(e) && Number.isFinite(e.yaw) && !BACKDOOR.test(e.name ?? '');
const isService = (e: Entrance) => e.kind === 'service' && e.door !== 'overhead' && Number.isFinite(e.yaw);
const REAR = /\b(rear|back|fire|emergency|pool|courtyard)\b/i;

function sideWants(P: Plan, e: Entrance, x: Exit, r: PRoom, kind: string) {
  if (e.kind) return PRIVATE.has(r.kind) && P.rooms.some(hall);
  if (x.land) return true;
  if (e.door === 'metal' || TRADE.test(kind) || (r.src.number && r.kind === 'apartment')) return false;
  if (CLOSED.has(r.kind)) return r.area <= 90 && !r.src.number && (!r.src.name || r.kind === 'mailroom') && !r.src.space && !/house|residential/.test(kind);
  if (r.kind === 'storage') return !r.src.name && r.src.kind !== 'stockroom' && r.area <= 120;
  if (r.kind === 'dorm') return true;
  if (r.kind === 'apartment') return e.door === 'glass' && P.rooms.some(hall) && P.exits.filter((y) => P.rooms[y.door.a].kind === 'apartment').length <= 2;
  return false;
}

export function layFoyers(b: Building, L: InteriorLayout, ents: Entrance[], into: Into, ways: Ways = () => [], open: (x: number, z: number, y: number) => boolean = () => true) {
  try {
    const kind = String(L.kind ?? '');
    if (L.provenance?.status !== 'inferred' || !trimmable(L, b) || WORKS.test(`${b.kind} ${kind}`)) return;
    const lead = ents.find((e) => e.main) ?? ents[0];
    if (!lead) return;
    const floors = () => ents.map((e) => entryFloor(L, ents, e, b.entrances).level).join();
    const per = new Map<InteriorFloor, Entrance[]>();
    for (const e of [lead, ...ents.filter((q) => q !== lead)]) {
      if (!isService(e) && (!isPublic(e) || (e !== lead && (REAR.test(e.name ?? '') || (e.door === 'metal' && !/dorm/.test(kind)))))) continue;
      const f = entryFloor(L, ents, e, b.entrances);
      if ((f === groundFloor(L) && f.basement) || f.under?.length || f.rooms.length < 3 || (e !== lead && f.rooms.length > 120) || !doubtful(f, e, kind, e === lead && !e.kind)) continue;
      if (TRADE.test(kind) && f.rooms.some((r) => r.tenant && VENUE.has(normKind(r.kind, kind)))) continue;
      per.set(f, [...(per.get(f) ?? []), e]);
    }
    const onward = () => {
      if (!isPublic(lead) || TRADE.test(kind)) return;
      const f = entryFloor(L, ents, lead, b.entrances), i = L.floors.indexOf(f), frame = frameFor(f, footprintOf(b));
      leadOn(L, i, lead, ents.filter((e) => entryFloor(L, ents, e, b.entrances) === f), into, () => new Plan(L, i, b, frame, ents, false, (x, z) => open(x, z, f.y)));
    };
    if (!per.size) return onward();
    const pass = ways().filter((q) => q.b.id === b.id || q.host.id === b.id).map((q) => q.door), levels = floors();
    for (const [f, list] of per) {
      const i = L.floors.indexOf(f), frame: Frame2 = frameFor(f, footprintOf(b));
      const build = () => new Plan(L, i, b, frame, ents, false, (x, z) => open(x, z, f.y));
      const doors = ents.filter((e) => entryFloor(L, ents, e, b.entrances) === f);
      let P = build(), done = 0, spent = 0;
      for (const e of list) {
        const front = e === lead && !e.kind;
        if (done >= 3 || pass.some((d) => gap(d.at, e.at) < 10)) continue;
        const x = into(P, e);
        if (!x) continue;
        const host = P.rooms[x.door.a];
        if (!isWrongRoom(P, host) || gap(frame.toWorld(...x.door.at), e.at) > 10 || (!front && !sideWants(P, e, x, host, kind))) continue;
        if (PRIVATE.has(host.kind) && host.kind !== 'dorm' && !P.rooms.some(hall) && (P.rooms.filter((r) => PRIVATE.has(r.kind)).length < 3 || /townho/i.test(L.name ?? ''))) continue;
        const was = { rooms: f.rooms, openings: f.openings }, old = pinsOf(f), now = P;
        const hold = doors.filter((q) => !sameDoor(q, e) && !old?.list.some((o) => sameDoor(o.door, q))).flatMap((q) => { const y = into(now, q); return y && y !== x ? [{ door: q, at: frame.toWorld(...y.door.at) }] : []; });
        const also = front ? [] : doors.filter((q) => !sameDoor(q, e) && into(now, q) === x);
        const had = P.exits.map((y) => frame.toWorld(...y.door.at));
        const inHall = (A: Plan, q: Entrance) => { const y = into(A, q), r = y && A.rooms[A.cellRoom[A.grid.idx(...(y.land ?? y.spot))]]; return !!r && isCirculation(r.kind); };
        const settled = doors.filter((q) => !sameDoor(q, e) && inHall(now, q));
        const S = new Site(P, L, host, front, !!e.kind);
        const attempt = (rooms: InteriorRoom[], openings: InteriorOpening[], { at, n }: Anchor, id: string, goal?: string) => {
          if (spent >= 8) return false;
          spent++;
          const w = frame.toWorld(at[0], at[1]), tip = frame.toWorld(at[0] + n[0], at[1] + n[1]);
          const pin: Pin = { door: e, at: w, n: [tip[0] - w[0], tip[1] - w[1]], room: id, width: Math.max(x.door.w, 1.6), also };
          f.rooms = rooms; f.openings = openings;
          setPins(f, { list: [...(old?.list ?? []), pin], hold, had });
          const Q = floors() === levels ? build() : undefined;
          if (Q && sound(now, Q, e, id, goal, hold, into) && settled.every((q) => inHall(Q, q))) { P = Q; done++; return true; }
          f.rooms = was.rooms; f.openings = was.openings; setPins(f, old);
          return false;
        };
        const wide = front || host.kind === 'mailroom' ? widen(S) : undefined;
        if (wide && attempt(wide.rooms, wide.openings, { at: x.door.at, n: x.door.n, cost: 0 }, wide.id)) continue;
        const near = beside(S, e, x);
        if (near && attempt(was.rooms, was.openings, near, near.r.src.id)) continue;
        const swapped = front ? swap(S) : undefined;
        if (swapped && attempt(swapped, was.openings, { at: x.door.at, n: x.door.n, cost: 0 }, host.src.id)) continue;
        for (const laid of candidates(S, e, x).slice(0, front ? 5 : 2)) {
          const { rooms, openings, id } = apply(S, laid, front);
          if (attempt(rooms, openings, laid.anchor, id, laid.goal.src.id)) break;
        }
      }
    }
    onward();
  } catch (err) { console.warn(`[interiors] could not lay a foyer in ${b.id}`, err); }
}
