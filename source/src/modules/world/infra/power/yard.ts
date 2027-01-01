import type { Bounds, XZ } from '../../../../core/data.ts';
import { area, bbox, clamp, cleanRing, dist, edgeDist, hashStr, inRing, lerp, obb, obbPt, segDist } from '../../util.ts';
import type { V } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Sink } from '../types.ts';
import { classOf, drawGear, lampOf, sizeOf, terminals, type Class, type Gear } from './gear.ts';
import { ANSI2, BARB, Frame, GALV, JUMPER, cable, dir2, fabric, groundShade, mix3, placard, stick, strung, yawZ, type Gauge } from './geom.ts';
import { fileGround } from './ground.ts';
import { ANCHOR, YARDS, type KnownYard } from './known.ts';
import { near, type Grounds } from './site.ts';

export interface Block { kind: 'bay' | 'bus' | 'xfmr' | 'cage' | 'house' | 'regs' | 'caps' | 'lineup'; x: number; z: number; w: number; l: number; flow: number; kv?: number; noGantry?: boolean; noBreaker?: boolean }

export interface Landing { at: XZ; slots: V[]; taken: number; kv: number; feeds?: string[] }

export interface Yard { id: string; ring: XZ[]; box: Bounds; size: number; cx: number; cz: number; kv: number; known?: KnownYard; gear: Gear[]; links: Link[]; landings: Landing[];   arrivals: { id: string; at: XZ; from: XZ; kv: number }[] }
interface Link { a: V[]; b: V[] }

const STRAIN: Gauge = { ...JUMPER, r: 0.016, reach: 600 };

export const isReal = (p: InfraPlan) => p.M.input.areas.some((a) => a.id === ANCHOR);

export function findYards(G: Grounds): Yard[] {
  const p = G.p;
  const out: Yard[] = [], real = isReal(p);
  const add = (id: string, r: XZ[], kv: number) => {
    let ring = cleanRing(r);
    if (ring.length < 3) return;
    const known = real ? YARDS[id] : undefined;
    if (!known?.wall) { const cut = inset(G, ring); if (Math.abs(area(cut)) > Math.abs(area(ring)) * 0.6) ring = cut; }
    const size = Math.abs(area(ring)), box = bbox(ring);
    if (size < 30) return;
    const o = obb(ring);
    if (p.claimed(o.cx, o.cz) && !known) return;
    out.push({ id, ring, box, size, cx: o.cx, cz: o.cz, kv: known?.kv ?? kv, known, gear: [], links: [], landings: [], arrivals: [] });
  };
  const seen = new Set<string>();
  for (const a of p.M.input.areas) {
    if (!a.polygon?.[0] || a.landmark) continue;
    if (a.tags?.power === 'substation' || /substation|switch(ing)?[ -]?(yard|station)/i.test(a.name ?? '') || (real && YARDS[a.id])) { seen.add(a.id); add(a.id, a.polygon[0], kvOf(a.tags?.voltage) || 0); }
  }
  if (real) for (const [id, k] of Object.entries(YARDS)) if (!seen.has(id) && k.ring) add(id, k.ring, 0);
  return out;
}

export const kvOf = (v: string | undefined) => Math.max(0, ...String(v ?? '').split(/[;,]/).map((s) => { const n = parseFloat(s) || 0; return n < 1000 ? n : n / 1000; }));

export function yardAt(yards: Yard[], x: number, z: number, pad = 0) {
  for (const y of yards) if (x > y.box.minX - pad && x < y.box.maxX + pad && z > y.box.minZ - pad && z < y.box.maxZ + pad && (inRing(y.ring, x, z) || (pad > 0 && edgeDist([y.ring], x, z) < pad))) return y;
  return undefined;
}

type Make<T> = T extends unknown ? Omit<T, 'f' | 'c' | 'seed' | 'paint'> : never;
const TANKS = [0x56708a, 0x5d7266, 0x7d8a94], FRAMES = [undefined, 0x4c5a50, undefined, 0x56616b], HOUSES = [0xc2b49a, 0xb7a88f, 0xa8ad9c], LINEUPS = [ANSI2, 0x8c8672, 0x5f6f80];

class Builder {
  y: Yard; G: Grounds; c: Class; R: () => number; n = 0; look: number;
  private taken: { x: number; z: number; f: Frame; hx: number; hz: number }[] = [];
  constructor(y: Yard, G: Grounds) { this.y = y; this.G = G; this.c = classOf(y.kv); this.R = G.p.rng(y.id); this.look = hashStr(y.id) >>> 0; }

  frame(x: number, z: number, yaw: number) { return new Frame(x, this.G.p.M.t.at(x, z), z, yaw); }
  sub(f: Frame, dx: number, dz: number, turn = 0) { const [x, z] = f.XZ(dx, dz); return this.frame(x, z, f.yaw + turn); }
  put(f: Frame, g: Make<Gear>, c = this.c, force = false): Gear | null {
    const gear = { ...g, f, c, seed: (hashStr(this.y.id) + this.n++ * 7919) >>> 0, paint: g.kind === 'mast' ? undefined : FRAMES[this.look % FRAMES.length] } as Gear;
    if (!force && !this.fits(gear)) return null;
    if (force && this.G.inHouse(f.x, f.z)) return null;
    const [hx, hz] = sizeOf(gear);
    this.taken.push({ x: f.x, z: f.z, f, hx, hz });
    this.y.gear.push(gear);
    return gear;
  }
  open(x: number, z: number, m = 1.5) { return inRing(this.y.ring, x, z) && edgeDist([this.y.ring], x, z) > m && !this.G.inHouse(x, z, 1.5); }
  fits(g: Gear) {
    const [hx, hz] = sizeOf(g), pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [0, 0]].map(([a, b]) => g.f.XZ(a, b));
    if (!pts.every(([x, z]) => this.open(x, z, g.kind === 'gantry' ? 0.8 : 1.2))) return false;
    return !this.taken.some((t) => {
      if (dist([t.x, t.z], [g.f.x, g.f.z]) > t.hx + t.hz + hx + hz) return false;
      const inside = (f: Frame, a: number, b: number, q: XZ) => { const [u, v] = f.local(q[0], q[1]); return Math.abs(u) < a && Math.abs(v) < b; };
      return pts.some((q) => inside(t.f, t.hx, t.hz, q)) || [[-t.hx, -t.hz], [t.hx, -t.hz], [t.hx, t.hz], [-t.hx, t.hz], [0, 0]].some(([a, b]) => inside(g.f, hx, hz, t.f.XZ(a, b)));
    });
  }
  link(a: Gear | V[] | null, b: Gear | V[] | null) {
    if (!a || !b) return;
    const A = Array.isArray(a) ? a : (terminals(a).out.length ? terminals(a).out : terminals(a).in);
    let B = Array.isArray(b) ? b : terminals(b).in;
    if (!A.length || !B.length) return;
    const n = Math.min(3, A.length, B.length), aa = A.slice(0, n);
    if (B.length > 3) {
      let best = Infinity, pick = B.slice(0, 3);
      for (let i = 0; i + 3 <= B.length; i += 3) { const d = Math.hypot(B[i + 1][0] - aa[1][0], B[i + 1][2] - aa[1][2]); if (d < best) { best = d; pick = B.slice(i, i + 3); } }
      B = pick;
    }
    B = B.slice(0, n);
    if (n > 1) { const d = (p: V, q: V) => Math.hypot(p[0] - q[0], p[2] - q[2]); if (d(aa[0], B[n - 1]) + d(aa[n - 1], B[0]) < d(aa[0], B[0]) + d(aa[n - 1], B[n - 1])) B.reverse(); }
    this.y.links.push({ a: aa, b: B });
  }
  land(g: Gear, feeds?: string[]) {
    const t = terminals(g).in;
    for (let i = 0; i + 3 <= t.length; i += 3) this.y.landings.push({ at: [t[i + 1][0], t[i + 1][2]], slots: t.slice(i, i + 3), taken: 0, kv: g.c.kv, feeds });
  }
  scale(c: Class) { return c.kv >= 200 ? 1.9 : c.kv >= 100 ? 1.6 : c.kv >= 50 ? 1.25 : 0.7; }
  pick = (l: number[]) => l[(this.look >>> 4) % l.length];

  gantry(f: Frame, w: number, c: Class, bays = 1, force = false) {
    return this.put(f, { kind: 'gantry', w, h: c.gantry, bays, lattice: c.kv >= 100 }, c, force);
  }
  chain(f: Frame, z0: number, z1: number, c: Class, prev: Gear | V[] | null, force: boolean, breaker = true): Gear | V[] | null {
    const L = z1 - z0, sw = clamp(1.6 + c.ins * 1.6, 1.8, 5), br = clamp(2 + c.ins * 1.8, 2, 5.5);
    const seq: ['switch' | 'breaker', number][] = !breaker ? [['switch', Math.min(sw, Math.max(L, 2))]] : L >= 2 * sw + br + 1 ? [['switch', sw], ['breaker', br], ['switch', sw]] : L >= sw + br ? [['switch', sw], ['breaker', br]] : L >= br ? [['breaker', br]] : [['switch', Math.max(1.6, Math.min(sw, L))]];
    const used = seq.reduce((s, q) => s + q[1], 0), gap = Math.max(0.2, (L - used) / seq.length);
    let z = z0 + gap / 2;
    for (const [kind, l] of seq) {
      const g = this.put(this.sub(f, 0, z + l / 2), { kind, l: Math.max(l, 1.6) }, c, force);
      if (g) { this.link(prev, g); prev = g; }
      z += l + gap;
    }
    return prev;
  }
  xfmr(f: Frame, c: Class, m: number, force = false) { return this.put(f, { kind: 'xfmr', m, color: this.pick(TANKS) }, c, force); }

  bank(f: Frame, W: number, L: number) {
    const c = this.c, m = Math.max(0.55, Math.min(this.scale(c), (W - 3) / 6.6, (L * 0.55 - 3) / 2.6)), low = classOf(13);
    const pitch = c.s * 2 + 2.5, n = clamp(Math.floor(W / (pitch + 2)), 1, 4), span = (W - 2) / n;
    const xd = 2.5 * m + 3.6;
    let z = -L / 2 + (c.kv >= 100 ? 3 : 1.2);
    const hasG = L > xd + 5;
    let head: Gear | null = null;
    if (hasG) { head = this.gantry(this.sub(f, 0, z), Math.min(W - 1, pitch * n), c, n); if (head) { this.land(head); z += c.kv >= 100 ? 4 : 2; } }
    const deepX = xd, lowD = L - (z + L / 2) - deepX > 22 ? 10 : L - (z + L / 2) - deepX > 8 ? 4.5 : 0;
    const rest = L / 2 - z - deepX - lowD - 1, busD = rest > c.s * 2 + 10 && n > 1 ? c.s * 2 + 3 : 0;
    const tails: (Gear | V[] | null)[] = [];
    const hin = head ? terminals(head).out : null;
    const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (Math.min(W - 1, pitch * n) / n));
    xs.forEach((x, i) => {
      let prev: Gear | V[] | null = hin ? hin.slice(i * 3, i * 3 + 3) : null;
      const run = Math.min(rest, 40);
      if (run >= 2.2) prev = this.chain(this.sub(f, x, 0), z, z + run, c, prev, false);
      tails.push(prev);
    });
    z += Math.max(0, Math.min(rest, 40));
    if (busD) {
      const bz = z + busD / 2, len = n * Math.min(W - 1, pitch * n) / n;
      const b = this.put(this.sub(f, 0, bz), { kind: 'bus', l: len }, c);
      if (b) tails.forEach((t, i) => { if (t) this.link(t, [-1, 0, 1].map((q) => b.f.P(xs[i] + q * c.s, c.bus, q * c.s))); });
      z += busD;
    }
    const nx = clamp(Math.min(n, Math.floor(W / (6.4 * m + 3))), 1, 3);
    for (let i = 0; i < nx; i++) {
      const x = (i - (nx - 1) / 2) * Math.min(W / nx, Math.max(span, 6.4 * m + 4));
      const t = this.xfmr(this.sub(f, x, z + deepX / 2), c, m);
      if (t) this.link(tails[Math.min(i, tails.length - 1)], t);
      if (lowD >= 10) this.link(t, this.put(this.sub(f, x, z + deepX + lowD / 2), { kind: 'cage', w: Math.min(W / nx - 2, 14), d: 8, h: 4.5 }, low));
      else if (lowD) this.link(t, this.put(this.sub(f, x, z + deepX + lowD / 2 + 0.5), { kind: 'lineup', l: Math.min(8, W / nx - 2), color: this.pick(LINEUPS) }, low));
    }
  }

  block(b: Block, feeds: string[]): Gear | V[] | null {
    const c = b.kv ? classOf(b.kv) : this.c, f = this.frame(b.x, b.z, yawZ(Math.sin(b.flow), -Math.cos(b.flow)));
    switch (b.kind) {
      case 'bay': {
        let z = -b.l / 2, prev: Gear | V[] | null = null;
        if (!b.noGantry && feeds.length) {
          const bays = Math.min(2, feeds.length); prev = this.gantry(this.sub(f, 0, z + (c.kv >= 100 ? 2.5 : 0.4)), bays > 1 ? b.w * 1.8 : b.w, c, bays, true);
          if (prev) this.land(prev, feeds);
          z += c.kv >= 100 ? 6 : 1.8;
        }
        return this.chain(f, z, b.l / 2, c, prev && !Array.isArray(prev) ? terminals(prev).out.slice(0, 3) : prev, true, !b.noBreaker);
      }
      case 'bus': return this.put(this.sub(f, 0, 0, Math.PI / 2), { kind: 'bus', l: b.l }, c, true);
      case 'xfmr': return this.xfmr(f, c, clamp(Math.min((b.w - 1.2) / 6.4, (b.l - 0.6) / 4), 0.6, 1.9), true);
      case 'cage': return this.put(f, { kind: 'cage', w: b.w, d: b.l, h: c.kv >= 50 ? 8.5 : b.l > 6 && b.w > 6 ? 5 : 6.6 }, c, true);
      case 'house': return this.put(f, { kind: 'house', w: b.w, d: b.l, h: b.l > 10 ? 4 : 3.2, color: this.pick(HOUSES) }, c, true);
      case 'regs': return this.put(f, { kind: 'regs', n: 3 }, c, true);
      case 'caps': return this.put(f, { kind: 'caps' }, c, true);
      case 'lineup': return this.put(f, { kind: 'lineup', l: b.w, color: this.pick(LINEUPS) }, c, true);
      default: { const n: never = b.kind; throw n; }
    }
  }
}


function edgeOf(g: Gear & { kind: 'cage' }, from: Frame, h: number): V[] {
  const [u, v] = g.f.local(from.x, from.z), s = Math.min(g.c.s, 1.6);
  return Math.abs(u) - g.w / 2 > Math.abs(v) - g.d / 2
    ? [-1, 0, 1].map((i) => g.f.P((Math.sign(u) * g.w) / 2, h, clamp(v, s - g.d / 2, g.d / 2 - s) + i * s))
    : [-1, 0, 1].map((i) => g.f.P(clamp(u, s - g.w / 2, g.w / 2 - s) + i * s, h, (Math.sign(v) * g.d) / 2));
}

function largest(B: Builder, f: Frame, hu: number, hv: number) {
  const st = clamp(Math.max(hu, hv) / 14, 0.75, 4), nu = Math.max(1, Math.floor((2 * hu) / st)), nv = Math.max(1, Math.floor((2 * hv) / st));
  const h = new Array<number>(nu).fill(0);
  let best = { a: 0, u: 0, v: 0, w: 0, l: 0 };
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) { const [x, z] = f.XZ(-hu + (i + 0.5) * st, -hv + (j + 0.5) * st); h[i] = B.open(x, z, 1.2) ? h[i] + 1 : 0; }
    for (let i = 0; i < nu; i++) {
      let m = h[i];
      for (let k = i; k < nu && m > 0; k++) {
        m = Math.min(m, h[k]);
        const a = m * (k - i + 1);
        if (a > best.a) best = { a, u: -hu + ((i + k + 1) / 2) * st, v: -hv + (j + 1 - m / 2) * st, w: (k - i + 1) * st, l: m * st };
      }
    }
  }
  return best;
}

export function layoutYard(G: Grounds, y: Yard) {
  if (!y.kv) y.kv = Math.max(0, ...y.arrivals.map((a) => a.kv)) || (y.size > 6000 ? 138 : y.size > 300 ? 69 : 13);
  const B = new Builder(y, G), K = y.known;
  if (!K?.blocks && B.c.kv >= 50 && y.size < 700) B.c = { ...classOf(y.kv), s: 1.3, bus: 3.8, gantry: 8.5, ins: 0.7, w: 0.18 };
  if (K?.blocks) {
    const owner = new Map<Block, string[]>();
    for (const a of y.arrivals) {
      const q = K.land?.[a.id] ?? a.at;
      const cand = K.blocks.filter((b) => b.kind === 'bay' && !b.noGantry).sort((u, v) => Math.hypot(u.x - q[0], u.z - q[1]) - Math.hypot(v.x - q[0], v.z - q[1]))[0];
      if (cand && Math.hypot(cand.x - q[0], cand.z - q[1]) < 20) owner.set(cand, [...(owner.get(cand) ?? []), a.id]);
    }
    const made = K.blocks.map((b) => ({ b, g: B.block(b, owner.get(b) ?? []) })).filter((q): q is { b: Block; g: Gear } => !!q.g && !Array.isArray(q.g));
    for (const a of y.arrivals) if (!y.landings.some((l) => l.feeds?.includes(a.id))) {
      let q = K.land?.[a.id] ?? a.at;
      const inward = dir2(q, [y.cx, y.cz]);
      for (let i = 0; i < 20 && !B.open(q[0], q[1], 4); i++) q = [q[0] + inward[0], q[1] + inward[1]];
      const d = dir2(a.from, q), c = classOf(a.kv);
      const g = B.gantry(B.frame(q[0], q[1], yawZ(d[0], d[1])), c.s * 2 + 3, c, 1, true);
      if (g) { B.land(g, [a.id]); made.push({ b: { kind: 'bay', x: q[0], z: q[1], w: 1, l: 1, flow: 0 }, g }); }
    }
    const of = (...k: string[]) => made.filter((q) => k.includes(q.g.kind) && (q.g.c.kv >= 50 || q.g.kind !== 'cage')).map((q) => q.g);
    const nearest = (g: Gear, l: Gear[], max: number, ahead = false) => l.filter((o) => o !== g && (!ahead || g.f.local(o.f.x, o.f.z)[1] > 2)).map((o) => [Math.hypot(o.f.x - g.f.x, o.f.z - g.f.z), o] as const).filter(([d]) => d < max).sort((u, v) => u[0] - v[0])[0]?.[1];
    const bays = of('switch', 'breaker', 'gantry'), xs = of('xfmr'), hv = of('cage'), lv = made.filter((q) => q.g.kind === 'cage' && q.g.c.kv < 50).map((q) => q.g);
    const fed = new Map<Gear, number>();
    for (const g of bays) {
      const next = bays.filter((o) => o !== g && Math.abs(g.f.local(o.f.x, o.f.z)[0]) < 3 && g.f.local(o.f.x, o.f.z)[1] > 0 && g.f.local(o.f.x, o.f.z)[1] < 30).sort((u, v) => g.f.local(u.f.x, u.f.z)[1] - g.f.local(v.f.x, v.f.z)[1])[0]
        ?? nearest(g, hv.filter((o) => o.c.kv === g.c.kv), g.kind === 'gantry' ? 20 : 25)
        ?? nearest(g, xs.filter((o) => !fed.has(o)), 40, true) ?? nearest(g, xs.filter((o) => (fed.get(o) ?? 0) < 2), 20);
      if (next) { B.link(g, next.kind === 'cage' ? edgeOf(next, g.f, next.h + next.c.ins) : next); fed.set(next, (fed.get(next) ?? 0) + 1); }
    }
    for (const t of xs) {
      const src = fed.has(t) ? nearest(t, hv, 25) : nearest(t, hv, 40);
      if (src?.kind === 'cage') B.link(edgeOf(src, t.f, src.h + src.c.ins), t);
      else if (!fed.has(t)) { const g = nearest(t, bays, 30); if (g) B.link(g, t); }
      const dst = nearest(t, lv, 40);
      if (dst?.kind === 'cage') B.link(t, edgeOf(dst, t.f, dst.h + 0.4));
    }
  } else {
    const o = obb(y.ring);
    if (y.size < 180) {
      const f = B.frame(y.cx, y.cz, yawZ(-o.uz, o.ux));
      if (!B.put(f, { kind: 'xfmr', m: 0.5, color: TANKS[0] }, classOf(13))) B.put(f, { kind: 'pad', m: 1.2 }, classOf(13), true);
    } else {
      const a = y.arrivals[0];
      const axes: [XZ, number, number][] = [[[o.ux, o.uz], o.hl, o.hw], [[-o.ux, -o.uz], o.hl, o.hw], [[-o.uz, o.ux], o.hw, o.hl], [[o.uz, -o.ux], o.hw, o.hl]];
      const toward = a ? dir2(a.from, [y.cx, y.cz]) : null;
      const score = ([d, l]: [XZ, number, number]) => (toward ? d[0] * toward[0] + d[1] * toward[1] : 0) + (l / Math.max(o.hl, 1)) * 0.8;
      const [d, hl, hw] = axes.sort((p, q) => score(q) - score(p))[0];
      const f = B.frame(o.cx, o.cz, yawZ(d[0], d[1])), r = largest(B, f, hw, hl);
      const W = Math.min(r.w, 90), L = Math.min(r.l, 90);
      if (W > 4 && L > 4) {
        if (B.c.kv >= 50 && W < 2 * B.c.s + 3) B.c = classOf(13);
        const side = W > 30 && L > 20 ? 10 : 0;
        B.bank(B.sub(f, r.u - side / 2, r.v), W - side, L);
        if (side) B.put(B.sub(f, r.u + W / 2 - 4, r.v), { kind: 'house', w: 4.5, d: 8, h: 3.2, color: B.pick(HOUSES) });
      }
    }
  }
  if (y.size > 500) {
    const o = obb(y.ring), corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]].slice(0, y.size > 5000 ? 4 : 2);
    for (const [i, j] of corners) for (const s of [3, 5, 8]) {
      const [x, z] = obbPt(o, i * (o.hl - s), j * (o.hw - s));
      if (B.put(B.frame(x, z, 0), { kind: 'mast', h: B.c.gantry + 7 })) break;
    }
    if (!K?.blocks && y.size > 3000) for (let t = 0; t < 12; t++) {
      const [x, z] = obbPt(o, (B.R() * 2 - 1) * o.hl * 0.8, (B.R() * 2 - 1) * o.hw * 0.8);
      if (B.put(B.frame(x, z, yawZ(o.ux, o.uz)), B.R() < 0.5 ? { kind: 'caps' } : { kind: 'regs', n: 3 }, classOf(13)) && t > 4) break;
    }
  }
}

export function landingFor(y: Yard, id: string, from: XZ): V[] | null {
  let best: Landing | undefined, bs = Infinity;
  for (const l of y.landings) {
    const s = (l.feeds ? (l.feeds.includes(id) ? -1e4 : 1e4) : 0) + dist(l.at, from) + l.taken * 400;
    if (s < bs) { bs = s; best = l; }
  }
  if (!best) return null;
  best.taken++;
  return best.slots;
}


export function fileYard(G: Grounds, y: Yard) {
  const p = G.p, M = p.M;
  p.clearGround([y.ring]);
  for (const g of y.gear) {
    p.add(g.f.x, g.f.z, (o) => drawGear(o, g));
    const [hx, hz, h] = sizeOf(g);
    if (g.kind === 'mast') p.post(g.f.x, g.f.y, g.f.z, 0.4, 8);
    else if (h) p.box(g.f.x, g.f.y, g.f.z, hx * 2 * (g.kind === 'switch' || g.kind === 'breaker' ? 0.85 : 0.95), Math.min(h, 6), hz * 2 * 0.95, g.f.yaw);
    else {
      const posts: XZ[] = g.kind === 'gantry' ? Array.from({ length: g.bays + 1 }, (_, i) => g.f.XZ(-g.w / 2 + (g.w * i) / g.bays, 0))
        : g.kind === 'cage' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => g.f.XZ((i * g.w) / 2, (j * g.d) / 2))
        : g.kind === 'bus' ? [g.f.XZ(-g.l / 2, 0), g.f.XZ(g.l / 2, 0)] : [];
      for (const [x, z] of posts) p.post(x, g.f.y, z, 0.35, 5);
    }
    const lamp = lampOf(g);
    if (lamp) { const q = g.f.P(...lamp); p.light({ x: q[0], y: q[1] - 0.5, z: q[2], color: 0xffdcae, power: 6, range: 26 }); }
    p.hold(g.f.x, g.f.z, Math.max(hx, hz));
  }
  for (let x = y.box.minX; x <= y.box.maxX; x += 8) for (let z = y.box.minZ; z <= y.box.maxZ; z += 8) if (inRing(y.ring, x, z)) p.hold(x, z, 6);
  for (const l of y.links) {
    const L = Math.hypot(l.a[0][0] - l.b[0][0], l.a[0][2] - l.b[0][2]);
    if (L < 0.05 || L > 90) continue;
    p.add((l.a[0][0] + l.b[0][0]) / 2, (l.a[0][2] + l.b[0][2]) / 2, (o) => l.a.forEach((a, i) => strung(o, a, l.b[i], Math.min(1, L * 0.035), STRAIN, o.lod ? 2 : 8)));
  }
  for (const it of M.F.items) if (!it.fixed && it.x > y.box.minX && it.x < y.box.maxX && it.z > y.box.minZ && it.z < y.box.maxZ && inRing(y.ring, it.x, it.z) && it.kind !== 'utility_pole') p.take(it, 'drop');
  for (const b of M.F.barriers) {
    const [x, z] = b.pts[0];
    if (x < y.box.minX - 5 || x > y.box.maxX + 5 || z < y.box.minZ - 5 || z > y.box.maxZ + 5) continue;
    if (b.pts.every(([u, v]) => inRing(y.ring, u, v) || edgeDist([y.ring], u, v) < 4)) p.take(b, 'drop');
  }
  fileGround(G, { ...y, ...fence(G, y) });
}

interface Run { a: XZ; b: XZ; ya: number; yb: number; s: number; out: XZ; gate: boolean }

function inset(G: Grounds, ring: XZ[]): XZ[] {
  const n = ring.length, turn = area(ring) > 0 ? 1 : -1, L = G.p.M.L;
  const side = ring.map((a, i) => {
    const b = ring[(i + 1) % n], d = dir2(a, b), inn: XZ = [-d[1] * turn, d[0] * turn], len = dist(a, b);
    const blocked = (o: number) => { let c = 0; for (let k = 1; k < 10; k++) if (L.onRoad(lerp(a[0], b[0], k / 10) + inn[0] * o, lerp(a[1], b[1], k / 10) + inn[1] * o, 0.4)) c++; return c; };
    let off = 0;
    if (len > 15 && blocked(0) > 2) { off = 1; while (off < 12 && blocked(off) > 1) off += 1; if (off >= 12) off = 0; }
    return { a, d, inn, off };
  });
  return side.map((s, i) => {
    const q = side[(i + n - 1) % n];
    if (!q.off && !s.off) return s.a;
    const A: XZ = [q.a[0] + q.inn[0] * q.off, q.a[1] + q.inn[1] * q.off], B: XZ = [s.a[0] + s.inn[0] * s.off, s.a[1] + s.inn[1] * s.off], cr = q.d[0] * s.d[1] - q.d[1] * s.d[0];
    if (Math.abs(cr) < 0.3) return [s.a[0] + (q.inn[0] * q.off + s.inn[0] * s.off) / 1.5, s.a[1] + (q.inn[1] * q.off + s.inn[1] * s.off) / 1.5];
    const t = ((B[0] - A[0]) * s.d[1] - (B[1] - A[1]) * s.d[0]) / cr;
    return [A[0] + q.d[0] * t, A[1] + q.d[1] * t];
  });
}

function fence(G: Grounds, y: Yard) {
  const p = G.p, M = p.M, wall = y.known?.wall, ring = y.ring, ccw = area(ring) > 0 ? 1 : -1;
  let gates = (y.known?.gates ?? []).map((g) => near(ring, ...g).at);
  if (!gates.length && y.size > 150) {
    let best = Infinity;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]; if (dist(a, b) < 10) return;
      const m: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = M.g.near(m[0], m[1], 80, (e) => e.cls === 'drive')[0];
      const d = h ? h.d - (h.e.rank < 3 ? 10 : 0) : 1e3 - dist(a, b);
      if (d < best) { best = d; gates = [m]; }
    });
  }
  const gw = wall ? 10.5 : y.size > 1000 ? 7 : 4;
  let s = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], L = dist(a, b), d = dir2(a, b);
    let out: XZ = [d[1] * ccw, -d[0] * ccw];
    if (inRing(ring, (a[0] + b[0]) / 2 + out[0] * 0.2, (a[1] + b[1]) / 2 + out[1] * 0.2)) out = [-out[0], -out[1]];
    const cuts: [number, number, boolean][] = [];
    let t = 0;
    for (const g of gates.filter((q) => segDist(q[0], q[1], a, b) < 0.5).map((q) => clamp(dist(a, q), gw / 2, Math.max(gw / 2, L - gw / 2))).sort((u, v) => u - v)) {
      if (g - gw / 2 < t || g + gw / 2 > L + 0.01) continue;
      if (g - gw / 2 > t + 0.05) cuts.push([t, g - gw / 2, false]);
      cuts.push([g - gw / 2, g + gw / 2, true]); t = g + gw / 2;
    }
    if (L > t + 0.05) cuts.push([t, L, false]);
    for (const [c0, c1, gate] of cuts) {
      const n = gate ? 1 : Math.ceil((c1 - c0) / (wall ? 6 : 9));
      for (let j = 0; j < n; j++) {
        const u0 = lerp(c0, c1, j / n), u1 = lerp(c0, c1, (j + 1) / n), A: XZ = [a[0] + d[0] * u0, a[1] + d[1] * u0], B: XZ = [a[0] + d[0] * u1, a[1] + d[1] * u1];
        const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
        if (G.inHouse(mx - out[0] * 0.8, mz - out[1] * 0.8) || (G.inHouse(mx + out[0] * 0.8, mz + out[1] * 0.8) && !wall) || G.inHouse(mx, mz, 0.3)) continue;
        if (!gate && [A, [mx, mz] as XZ, B].some(([x, z]) => M.L.onRoad(x, z, 0.3) || G.onWay(x, z, 0.3, 2.5)) && !wall) continue;
        const r: Run = { a: A, b: B, ya: M.ground(A[0], A[1], -1e9).y, yb: M.ground(B[0], B[1], -1e9).y, s: s + u0, out, gate };
        if (wall) {
          p.box(mx, Math.min(r.ya, r.yb) - 0.5, mz, 0.5, wall.h + 0.8, u1 - u0, yawZ(d[0], d[1]));
          p.add(mx, mz, (o) => (gate ? pickets(o, r, 3) : screen(o, r, wall.h, wall.color)));
        } else {
          p.box(mx, Math.min(r.ya, r.yb) - 0.5, mz, 0.15, 3, u1 - u0, yawZ(d[0], d[1]));
          p.add(mx, mz, (o) => chainLink(o, r, y.size < 180 ? 2 : 2.3));
        }
      }
    }
    s += L;
  });
  return { gates };
}

function chainLink(o: Sink, r: Run, H: number) {
  const A: V = [r.a[0], r.ya, r.a[1]], B: V = [r.b[0], r.yb, r.b[1]], L = dist(r.a, r.b), n = Math.max(1, Math.round(L / 3)), k = o.mid;
  const at = (u: number, h: number, off = 0): V => { const q = mix3(A, B, u); return [q[0] + r.out[0] * off, q[1] + h, q[2] + r.out[1] * off]; };
  fabric(o, at(0, 0.06), at(1, 0.06), at(1, H), at(0, H), r.s);
  k.paint('steel', GALV, 0.7, 0.2);
  if (o.lod) { k.tube(at(0, H), at(1, H), 0.05, 3); k.tube(at(0, 0), at(0, H), 0.06, 3); return; }
  for (let i = 0; i <= n; i++) {
    const u = i / n, rad = r.gate ? (i % n === 0 ? 0.075 : 0.03) : i === 0 ? 0.045 : 0.033;
    k.tube(at(u, -0.2), at(u, H + 0.05), rad * 1.2, 6);
    if (H > 2) k.tube(at(u, H), at(u, H + 0.35, 0.3), 0.022, 4);
  }
  k.tube(at(0, H), at(1, H), 0.032, 5);
  if (r.gate) {
    k.tube(at(0, 0.1), at(1, 0.1), 0.025, 4); k.tube(at(0, H / 2), at(1, H / 2), 0.022, 4);
    k.tube(at(0, 0.1), at(0.5, H), 0.015, 3); k.tube(at(1, 0.1), at(0.5, H), 0.015, 3); k.tube(at(0.5, 0.1), at(0.5, H), 0.03, 4);
  }
  cable(o, [at(0, 0.08), at(1, 0.08)], BARB);
  if (H > 2) for (const t of [0.33, 0.66, 1]) cable(o, [at(0, H + 0.35 * t, 0.3 * t), at(1, H + 0.35 * t, 0.3 * t)], BARB);
  if (L > 2 && (r.gate || Math.round(r.s / 9) % 3 === 1)) {
    const panel = L / n, m = at(r.gate ? 0.3 : ((Math.floor(n / 2) * panel + Math.min(0.6, panel / 2)) / L), 0);
    const f = (o.near ? o.fine(m[0], m[2]) : k).frame(m[0], m[1], m[2], yawZ(-r.out[0], -r.out[1]));
    f.paint('steel', 0x8a8c8e, 0.8, 0.1).box(0, 1.34, 0, 0.45, 0.32, 0.012, true);
    placard(f, 0, 1.5, -0.004, 0.45, 0.32);
  }
  if (o.near) {
    const f = o.fine(A[0], A[2]);
    f.paint('concrete', 0xcccccc, 1, 0.6);
    for (let i = 0; i < n; i++) { const q = at(i / n, 0); f.frame(q[0], q[1], q[2], 0).cyl(0, -0.1, 0, 0.16, 0.14, 0.16, 8); }
  }
}

function screen(o: Sink, r: Run, H: number, color: number) {
  const L = dist(r.a, r.b), d = dir2(r.a, r.b), k = o.big.frame((r.a[0] + r.b[0]) / 2, Math.min(r.ya, r.yb), (r.a[1] + r.b[1]) / 2, yawZ(d[0], d[1]));
  const top = H + Math.abs(r.ya - r.yb), brick = color === 0xffffff, i0 = k.n;
  const body = () => (brick ? k.paint('brick', 0xc8a8a0, 1, 0.3) : k.paint('tinted', color, 1, 0.4));
  body(); k.box(0, -0.5, 0, 0.4, top + 0.5, L + 0.02);
  k.box(0, -0.5, -L / 2, 0.62, top + 0.6, 0.62);
  groundShade(k, i0, k.oy, 1.2, 0.6);
  k.paint('tinted', 0xd6ccb4, 1, 0.3);
  if (!o.lod) k.box(0, top * 0.4, 0, 0.43, 0.22, L + 0.02);
  k.box(0, top, 0, 0.5, 0.14, L + 0.02);
  k.box(0, top + 0.1, -L / 2, 0.7, 0.14, 0.7);
}

function pickets(o: Sink, r: Run, H: number) {
  const L = dist(r.a, r.b), d = dir2(r.a, r.b), k = o.mid.frame((r.a[0] + r.b[0]) / 2, r.ya, (r.a[1] + r.b[1]) / 2, yawZ(d[0], d[1]) + Math.PI / 2);
  k.paint('painted', 0x1f2123, 1, 0.1);
  const n = Math.max(2, Math.round(L / (o.lod ? 0.6 : 0.14))), arch = (x: number) => H + 0.5 * Math.sin(Math.PI * (x / L + 0.5));
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + (L * i) / n;
    if (i % Math.round(n / 2) === 0) k.box(x, 0, 0, 0.12, arch(x), 0.12); else if (o.lod) stick(k, k.P(x, 0.1, 0), k.P(x, arch(x), 0), 0.08); else k.rod(x, 0.08, 0, x, arch(x) + 0.12, 0, 0.022, 4);
  }
  for (const h of [0.25, 1.3]) k.box(0, h, 0, L, 0.06, 0.06, true);
  for (let i = 0; i < 8; i++) { const x0 = -L / 2 + (L * i) / 8, x1 = x0 + L / 8; k.beam([x0, arch(x0) - 0.1, 0], [x1, arch(x1) - 0.1, 0], 0.06, 0.06); }
  if (!o.lod) for (const back of [false, true]) for (const s of [-1, 1]) placard(k, (s * L) / 4, 1.7, back ? 0.04 : -0.04, 0.45, 0.3, back);
}
