import type { Frontage } from './layout.ts';
import { signAspect } from './paint.ts';
import { FOOD, overridden } from './style.ts';
import { clamp } from './util.ts';

export interface Patch { s0: number; s1: number; y0: number; y1: number }
export interface SignWall { s0: number; s1: number; top: number; panes: Patch[]; solid: Patch[] }
interface Spot { du: number; y: number; w: number; h: number }
export interface Seat extends Spot { base: number; tall: number }

export function loneSign(f: Frontage, upper: boolean): [number, number, number] {
  const st = f.style, maxW = Math.max(0.8, f.width - 0.4), h = clamp(Math.min(upper ? 0.9 : 0.75, f.top - 0.3), 0.4, 1);
  return [clamp(signAspect(st) * h, Math.min(maxW, 1.6), maxW), h, upper ? clamp(f.top - h - 0.3, 0, 1.7) : clamp(f.top - h - 0.3, 0.8, FOOD.has(st.kind) || st.kind === 'housing' ? 2.6 : 1.5)];
}

const AIR = 0.1;
const READABLE_W = 2.1, READABLE_STRIP = 0.36;
const area = (l: Patch[], c: number, y: number, w: number, h: number) => {
  let sum = 0;
  for (const p of l) {
    const a = Math.min(c + w / 2, p.s1) - Math.max(c - w / 2, p.s0);
    if (a > 0) { const b = Math.min(y + h, p.y1) - Math.max(y, p.y0); if (b > 0) sum += a * b; }
  }
  return Math.min(1, sum / (w * h));
};
const hits = (l: Patch[], c: number, y: number, w: number, h: number) => {
  for (const p of l) if (p.s0 < c + w / 2 && p.s1 > c - w / 2 && p.y0 < y + h && p.y1 > y) return true;
  return false;
};

export interface Room {
  slide: number; lo: number; hi: number;
  narrow: number; squat: number;
}

const SIZES: [number, number][] = [[1, 1], [0.85, 0.85], [0.72, 0.72], [0.6, 0.75], [0.8, 0.65], [0.5, 0.7], [1, 0.6]];

function sizesFor(w: number, h: number, room: Room): [number, number][] {
  const out: [number, number][] = [];
  for (const [a0, b0] of [...SIZES, [0, 1], [0, 0]]) {
    const a = w * Math.max(a0, room.narrow) < 1.2 ? 1 : Math.max(a0, room.narrow), b = h * Math.max(b0, room.squat) < 0.3 ? 1 : Math.max(b0, room.squat);
    if (!out.some(([x, y]) => x === a && y === b)) out.push([a, b]);
  }
  return out;
}

const within = (l: Patch[], reach: number, lo: number, hi: number) => l.filter((p) => p.s1 > -reach && p.s0 < reach && p.y1 > lo && p.y0 < hi);

function bareFor(wall: SignWall, all: Patch[], y: number, w: number, h: number, room: Room): Spot | undefined {
  const hi = Math.min(room.hi, wall.top - 0.1), lo = room.lo;
  const padded = within(all, room.slide + w / 2 + AIR, lo - AIR, hi + AIR).map((p) => ({ s0: p.s0 - AIR, s1: p.s1 + AIR, y0: p.y0 - AIR, y1: p.y1 + AIR }));
  let best: Spot | undefined, cost = Infinity;
  for (const [a, b] of sizesFor(w, h, room)) {
    const W = w * a, H = h * b, shrink = (1 - a) * 5 + (1 - b) * 6;
    if (shrink >= cost) continue;
    const left = Math.max(-room.slide, wall.s0 + 0.25 + W / 2), right = Math.min(room.slide, wall.s1 - 0.25 - W / 2);
    if (left > right || hi - lo < H) continue;
    const cs = new Set([clamp(0, left, right)]), ys = new Set([clamp(y + (h - H) / 2, lo, hi - H)]);
    for (const p of padded) {
      for (const c of [p.s1 + W / 2 + 0.01, p.s0 - W / 2 - 0.01]) if (c >= left && c <= right) cs.add(+c.toFixed(2));
      for (const v of [p.y1 + 0.01, p.y0 - H - 0.01]) if (v >= lo && v <= hi - H) ys.add(+v.toFixed(2));
    }
    for (const c of cs) for (const v of ys) {
      const price = shrink + Math.abs(c) * 0.5 + Math.abs(v - (y + (h - H) / 2)) * 1.5;
      if (price < cost && !hits(padded, c, v, W, H)) { cost = price; best = { du: c, y: v, w: W, h: H }; }
    }
  }
  return best;
}

export function seatFor(wall: SignWall, others: Patch[], y: number, w: number, h: number, room: Room, wider?: Room): Spot | undefined {
  const hard = [...wall.solid, ...others], all = [...wall.panes, ...hard];
  const was = area(wall.panes, 0, y, w, h), struck = hits(hard, 0, y, w, h);
  if (was < 0.03 && !struck) return undefined;
  let best = bareFor(wall, all, y, w, h, room) ?? (wider && bareFor(wall, all, y, w, h, wider));
  if (best) return best;
  let least = was + (struck ? 1 : 0) - 0.25;
  const hi = Math.min(room.hi, wall.top - 0.1);
  const blocks = within(hard, room.slide + w / 2, room.lo, hi), glass = within(wall.panes, room.slide + w / 2, room.lo, hi);
  const left = Math.max(-room.slide, wall.s0 + 0.25 + w / 2), right = Math.min(room.slide, wall.s1 - 0.25 - w / 2);
  for (let c = left; c <= right; c += 0.25) for (let v = room.lo; v <= hi - h; v += 0.1) {
    const move = Math.abs(c) * 0.03 + Math.abs(v - y) * 0.1;
    if (move >= least || hits(blocks, c, v, w, h)) continue;
    const price = move + area(glass, c, v, w, h);
    if (price < least) { least = price; best = { du: c, y: v, w, h }; }
  }
  return best;
}

type Span = { center: [number, number]; yaw: number; width: number };
type Probe = (b: NonNullable<Frontage['building']>, at: Span, all: Span[], lo: number, hi: number) => SignWall | undefined;
interface Board { list: Frontage[]; x: number; z: number; y: number; w: number; h: number; seat?: Spot }

const shop = (f: Frontage) => f.mode === 'full' || f.mode === 'office';
const centre = (f: Frontage): [number, number] => [f.ox + (f.tx * f.width) / 2, f.oz + (f.tz * f.width) / 2];

export function seatSigns(all: Frontage[], probe: Probe, ground: (x: number, z: number) => number, later: boolean, fronts: Map<string, Span[]>) {
  const hosts = new Map<string, Frontage[]>();
  for (const f of all) if (f.building && !f.stand && f.mode !== 'kiosk') { const l = hosts.get(f.building.id); if (l) l.push(f); else hosts.set(f.building.id, [f]); }
  for (const [id, list] of hosts) {
    const boards: Board[] = [], held: Frontage[] = [], stacks = new Map<string, Frontage[]>();
    for (const f of list) {
      const c = f.ctl ?? {}, st = f.style;
      if (f.mode === 'directory') { const k = `${f.ox}|${f.oz}`, l = stacks.get(k); if (l) l.push(f); else stacks.set(k, [f]); continue; }
      if (shop(f) || f.carrier || f.post || c.mount === 'hidden' || c.mount === 'blade') { held.push(f); continue; }
      if (f.side || c.w || c.h || st.vertical || st.mark || st.bladeSet || f.extras?.length || (f.back ?? 0) > 1 || overridden(f.business, 'detail.front')) { held.push(f); continue; }
      const [x, z] = centre(f);
      boards.push({ list: [f], x, z, y: f.y, w: f.width, h: 0 });
    }
    for (const l of stacks.values()) {
      const f = l[0], [x, z] = centre(f), y = Math.min(...l.map((q) => q.y)), h = Math.max(...l.map((q) => q.y + q.top)) - y;
      if (l.some((q) => q.ctl?.form)) held.push(...l);
      else boards.push({ list: l, x, z, y, w: f.width - 0.3, h });
    }
    if (!boards.length) continue;
    const place = () => {
      for (const b of boards) b.seat = undefined;
      const raised = (f: Frontage, x: number, z: number) => ground(x + f.nx, z + f.nz) < f.y - 2.5;
      for (const b of boards) if (b.list[0].mode === 'wall') { const f = b.list[0], [w, h, v] = loneSign(f, raised(f, b.x, b.z)); b.w = w; b.h = h; b.y = f.y + v; }
      const fixed: { f: Frontage; x: number; z: number; w: number; y0: number; y1: number }[] = [];
      for (const f of held) {
        const [x, z] = centre(f), c = f.ctl ?? {}, k = f.carrier;
        if (k && !k.edge && k.y !== undefined) fixed.push({ f, x: k.ox + k.tx * k.mid, z: k.oz + k.tz * k.mid, w: c.w ?? 3, y0: k.y, y1: k.y + (c.h ?? 0.9) });
        if (shop(f)) fixed.push({ f, x, z, w: f.width + 0.4, y0: f.y - 1, y1: f.y + 4.6 });
        else if (f.mode === 'directory') fixed.push({ f, x, z, w: f.width, y0: f.y, y1: f.y + f.top });
        else if (!k && !f.post && c.mount !== 'hidden' && c.mount !== 'blade') { const [w, h, v] = loneSign(f, raised(f, x, z)); fixed.push({ f, x, z, w: c.w ?? w, y0: f.y + v, y1: f.y + v + (c.h ?? h) }); }
      }
      for (const b of boards) {
        const f = b.list[0];
        let room: Room, wider: Room;
        if (f.mode === 'directory') {
          const floor = Math.min(...b.list.map((q) => q.lowY)), strip = Math.min(...b.list.map((q) => q.top));
          const narrow = clamp(READABLE_W / b.w, 0.6, 1), squat = clamp(READABLE_STRIP / strip, 0.72, 1);
          const near = b.list.some((q) => Array.isArray(q.detail.boardAt));
          room = { slide: near ? 2 : 6, lo: Math.max(floor + 0.4, b.y - 0.5), hi: b.y + b.h + clamp(floor + 3.1 - b.y - b.h, 0.2, 0.8), narrow, squat };
          wider = { ...room, slide: near ? 3 : 12 };
        } else {
          const upper = raised(f, b.x, b.z);
          room = { slide: 5, lo: upper ? f.y - 0.6 : f.y + 0.9, hi: upper ? f.y + Math.max(f.top + 0.4, b.y - f.y + b.h) : f.y + Math.max(4.2, b.y - f.y + b.h), narrow: 0.6, squat: 0.6 };
          wider = { ...room, slide: 8, hi: room.hi + 0.8 };
        }
        const wall = probe(f.building!, { center: [b.x, b.z], yaw: f.yaw, width: b.w + 2 * wider.slide + 1 }, fronts.get(id) ?? [], room.lo - 0.5, wider.hi + 0.5);
        if (!wall) continue;
        const others: Patch[] = [];
        const keep = (o: Frontage, x: number, z: number, w: number, y0: number, y1: number) => {
          const dx = x - b.x, dz = z - b.z, u = dx * f.tx + dz * f.tz;
          if (o.nx * f.nx + o.nz * f.nz > 0.9 && Math.abs(dx * f.nx + dz * f.nz) < 1) others.push({ s0: u - w / 2 - 0.15, s1: u + w / 2 + 0.15, y0: y0 - 0.1, y1: y1 + 0.1 });
        };
        for (const o of fixed) keep(o.f, o.x, o.z, o.w, o.y0, o.y1);
        for (const o of boards) if (o !== b) { const s = o.seat ?? { du: 0, y: o.y, w: o.w, h: o.h }, g = o.list[0]; keep(g, o.x + g.tx * s.du, o.z + g.tz * s.du, s.w, s.y, s.y + s.h); }
        b.seat = seatFor(wall, others, b.y, b.w, b.h, room, wider);
      }
    };
    let state: 'open' | 'busy' | 'done' = 'open', failures = 0;
    const settle = () => {
      if (state !== 'open') return state === 'done';
      state = 'busy';
      try { place(); state = 'done'; } catch (err) {
        for (const b of boards) b.seat = undefined;
        if (!failures++) console.warn(`signage: seating signs on ${id} failed`, err);
        state = failures < 3 ? 'open' : 'done';
      }
      return state === 'done';
    };
    if (!later) settle();
    for (const b of boards) for (const f of b.list) {
      const get = (): Seat | undefined => b.seat && { ...b.seat, base: b.y, tall: b.h };
      if (!later) { if (b.seat) f.seat = get(); continue; }
      const set = (value: Seat | undefined) => { Object.defineProperty(f, 'seat', { value, writable: true, enumerable: true, configurable: true }); return value; };
      Object.defineProperty(f, 'seat', { enumerable: true, configurable: true, set, get: () => (settle() ? set(get()) : undefined) });
    }
  }
}
