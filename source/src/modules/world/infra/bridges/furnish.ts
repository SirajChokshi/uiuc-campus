import { ROAD_Y } from '../../layout.ts';
import { planCheek } from '../../terrainfix/bridges/cheeks.ts';
import { chunkId, clamp, dist, lerp, segDist } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import { Frame } from './geo.ts';
import { clearanceText } from './signs.ts';
import { Below, isHeavy, type Bridge, type EndPlan, type Side } from './survey.ts';

export const stemOf = (b: Bridge, en: EndPlan) => {
  const a = b.A.at(en.s), g = en.k ? -1 : 1;
  return new Frame(a[0], a[1], a[3] * g, -a[2] * g);
};
export const uOf = (en: EndPlan, o: number) => (en.k ? o : -o);

export const raised = (b: Bridge, en: EndPlan) => !!en.fill && !en.through && en.rise > 0.8 && b.cls !== 'walk';
export const SEAT = 0.24, CAP = 0.75;

export function furnish(p: InfraPlan, b: Bridge) {
  const M = p.M, L = M.L, own = new Set([b.st, ...b.mates.map((m) => m.st)]);
  for (const en of b.ends) if (en.fill) own.add(en.fill);
  if (!isHeavy(b)) for (const n of [b.st.e.a, b.st.e.b]) for (const q of n.edges) if (!q.bridge) own.add(L.streets[q.i]);
  for (const m of b.mates) for (const n of [m.st.e.a, m.st.e.b]) for (const q of n.edges) if (!q.bridge) own.add(L.streets[q.i]);
  const below = new Below(M, own, b.deck(b.len / 2));
  const [lo, hi] = [-b.sides[0].out, b.sides[1].out];

  if (!b.ramp) for (const q of b.supports) {
    const a = b.A.xz(q.s + q.skew * (lo + 0.4), lo + 0.4), c = b.A.xz(q.s + q.skew * (hi - 0.4), hi - 0.4);
    for (const v of columns(b, dist(a, c), q.kind)) {
      const f = Frame.between(a, c), x = f.xz(v.u0), y = f.xz(v.u1);
      const g = Math.min(b.t.at(x[0], x[1]), b.t.at(y[0], y[1]));
      b.solids.push({ a: x, b: y, t: v.t, y0: g - 0.5, y1: b.deck(q.s) - b.depth });
    }
  }

  for (const en of b.ends) {
    if (b.ramp || !raised(b, en)) continue;
    const top = b.deck(en.s);
    const g = en.k ? -1 : 1, order = (b.seed + en.k) % 2 ? [lo + 0.1, hi - 0.1] : [hi - 0.1, lo + 0.1];
    en.drain = hi - lo > 4.5 ? order.find((o) => ![-0.3, 0, 0.3].some((e) => below.hit(...b.A.xz(en.s + g * 0.45, o + e), 0.4, 0.05)) && top - b.depth - SEAT - b.ground(en.s + g, o) > 3.2) : undefined;
    if (!b.over) en.drain = undefined;
    const edge = (d: number) => b.sides[d > 0 ? 1 : 0].out + 0.35;
    if (Math.abs(en.s - (en.k ? b.len : 0)) > 0.2 || b.cls !== 'rail') {
      const g = Math.min(b.ground(en.s, -edge(-1)), b.ground(en.s, edge(1)), b.ground(en.s)), back = en.k ? 0.3 : -0.3;
      b.solids.push({ a: b.A.xz(en.s + back, -edge(-1) + 0.2), b: b.A.xz(en.s + back, edge(1) - 0.2), t: 0.6, y0: g - 0.5, y1: top - b.depth });
    }
    if (b.cls === 'rail') for (const d of [-1, 1]) {
      const si = d > 0 ? 1 : 0;
      let shift = 0, toe = en.toe[si];
      const m = [...b.mates].sort((u, v) => (v.o - u.o) * d)[0];
      if (m && m.o * d > 0) {
        const me = m.st.e, node = (me.line.at(0)[2] * b.A.at(0)[2] + me.line.at(0)[3] * b.A.at(0)[3] > 0) === (en.k === 1) ? me.b : me.a;
        const q = node.edges.map((x) => L.streets[x.i]).find((x) => !x.e.bridge && x.prof);
        if (q) {
          shift = m.o * d;
          const fs = q.e.a === node ? 0 : q.e.line.len, fd = ((q.e.a === node) === (en.k === 1) ? 1 : -1) * d;
          toe = shift + Math.max(...[0, 2, 4].map((a) => L.toe(q, clamp(fs ? fs - a : a, 0, q.e.line.len), fd)));
        }
      }
      const e0 = edge(d), s = en.s, full = toe + 0.3;
      let reach = full;
      for (let o = e0; o <= full; o += 0.25) if (below.hit(...b.A.xz(s + g * 0.05, d * o), 0, -0.3)) { reach = o - 0.4; break; }
      if (reach - e0 < (reach < full ? 2.5 : 1.2)) continue;
      const fillTop = (o: number, y: number) => lerp(top + 0.05, y - 0.3, clamp((o - shift - 2) / Math.max(0.1, toe - shift - 2), 0, 1));
      const a = b.A.xz(s, d * e0), c = b.A.xz(s, d * reach), g0 = M.t.at(a[0], a[1]), g1 = M.t.at(c[0], c[1]);
      const top0 = top + 0.1, top1 = reach < full ? g1 + 1 : Math.max(g1 + 0.55, fillTop(reach, g1) + 0.15);
      const fr = Frame.between(a, c), into = b.A.at(s);
      const face = -fr.az * into[2] * g + fr.ax * into[3] * g > 0 ? 1 : -1;
      b.wings.push({ end: en, d, a, b: c, top0, top1, g0, g1, face });
      let clear = true;
      for (let o = e0; o <= reach && clear; o += 0.5) if (below.hit(...b.A.xz(s + g * 0.2, d * o), 0.5, 0.2)) clear = false;
      if (clear) b.solids.push({ a: fr.xz(0, -face * 0.2), b: fr.xz(reach - e0, -face * 0.2), t: 0.4, y0: Math.min(g0, g1) - 0.5, y1: top1 });
  }

  }

  if (!b.ramp && !isHeavy(b)) seats(p, b, below);
  if (b.ramp || !b.over) return;

  const E0 = b.ends[0].through ? 0 : b.ends[0].s - 0.2, E1 = b.ends[1].through ? b.len : b.ends[1].s + 0.2, o0 = lo - 0.6, o1 = hi + 0.6;
  const open = (s: number, o: number) => { const [x, z] = b.A.xz(s, o), zn = M.zones.at(x, z); return !zn?.water && !zn?.hard && !M.F.inBuilding(x, z) };
  const rows = Math.max(2, Math.ceil((o1 - o0) / 3)), cells = Math.ceil((E1 - E0) / 2);
  for (let r = 0; r < rows; r++) {
    const a0 = lerp(o0, o1, r / rows), a1 = lerp(o0, o1, (r + 1) / rows);
    let start = -1;
    for (let i = 0; i <= cells; i++) {
      const s = lerp(E0, E1, (i + 0.5) / cells), on = i < cells && open(s, (a0 + a1) / 2);
      if (on && start < 0) start = i;
      if (!on && start >= 0) { b.paving.push([lerp(E0, E1, start / cells), lerp(E0, E1, i / cells), a0, a1]); start = -1; }
    }
  }
  if (b.paving.reduce((t, q) => t + q[1] - q[0], 0) < rows * (E1 - E0) * 0.9) b.paving = [];
  for (const q of b.paving) p.clearGround([paveQuad(b, q, q[0], q[1])]);

  let mapped = 0;
  const bb = [b.A.xz(0, lo - 3), b.A.xz(0, hi + 3), b.A.xz(b.len, lo - 3), b.A.xz(b.len, hi + 3)];
  const keys = new Set<number>();
  for (let x = Math.min(...bb.map((q) => q[0])); x < Math.max(...bb.map((q) => q[0])) + 256; x += 256) for (let z = Math.min(...bb.map((q) => q[1])); z < Math.max(...bb.map((q) => q[1])) + 256; z += 256) keys.add(chunkId(x, z));
  for (const k of [...keys, ...bb.map((q) => chunkId(q[0], q[1]))].filter((k, i, l) => l.indexOf(k) === i)) for (const it of M.F.byChunk.get(k) ?? []) {
    if (it.fixed || !/lamp|floodlight/.test(it.kind) || it.low) continue;
    const [s, o] = b.A.so(it.x, it.z);
    if (s > -0.5 && s < b.len + 0.5 && o > lo - 1.2 && o < hi + 1.2 && it.y < b.deck(s) - 1) { p.take(it, 'drop'); mapped++; }
  }

  const walls: { s: (o: number) => number; d: number; off: number; drop: number }[] = [];
  for (const en of b.ends) if (raised(b, en)) walls.push({ s: () => en.s, d: en.k ? -1 : 1, off: 0, drop: SEAT });
  const span = hi - lo - 0.8;
  for (const q of b.supports) {
    const cols = columns(b, span, q.kind);
    if (cols.length === 1) for (const d of [-1, 1]) walls.push({ s: (o) => q.s + q.skew * o, d, off: cols[0].t / 2, drop: SEAT + 0.2 });
  }
  for (const w of walls) {
    const n = Math.max(1, Math.round((hi - lo) / 7));
    for (let i = 0; i < n; i++) {
      const o = lerp(lo, hi, (i + 0.5) / n), s = w.s(o) + w.d * w.off;
      if (w.off && !b.under.some((u) => u.e.cls === 'drive' && (u.s - s) * w.d > 0 && Math.abs(u.s - s) < 16)) continue;
      const g = b.ground(s + w.d, o), seat = b.deck(s) - b.depth - w.drop;
      if (seat - g < 2.8) continue;
      b.lamps.push({ s, o, y: Math.min(seat - 0.45, g + 3.6), mount: 'wall', d: w.d });
    }
  }
  for (const q of b.supports) {
    const cols = columns(b, span, q.kind);
    if (cols.length < 2) continue;
    for (const o of [lo + 0.6, hi - 0.6]) {
      const s = q.s + q.skew * o, y = b.deck(q.s) - b.depth - (b.style === 'slab' ? 0 : SEAT) - CAP;
      if (y - b.ground(s, o) > 3) b.lamps.push({ s, o: o < (lo + hi) / 2 ? o + 0.9 : o - 0.9, y, mount: 'soffit', d: 1 });
    }
  }
  const lit: { x: number; y: number; z: number }[] = [];
  for (const l of b.lamps) {
    const [x, z] = b.A.xz(l.s + l.d * 2.5, l.o);
    if (lit.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) continue;
    lit.push({ x, y: l.y - 0.3, z });
    p.light({ x, y: l.y - 0.3, z, color: 0xffe2b8, power: mapped ? 3.5 : 3, range: 14 });
  }

  const ways = b.under.filter((u) => u.e.cls === 'drive' && !u.st.minor);
  if (b.cls !== 'walk' && ways.length) {
    const room = Math.min(...ways.map((u) => u.room)) - b.depth;
    if (room < 4.9 && room > 2.5) for (const si of [0, 1]) {
      const d = si ? 1 : -1, coming = ways.filter((u) => !u.e.oneway || u.dir === -d);
      if (!coming.length) continue;
      const o = d * faceOf(b, b.sides[si].out);
      let s = coming.reduce((t, u) => t + u.s + u.skew * o + (u.e.oneway ? 0 : (d * u.half) / 4), 0) / coming.length;
      s = clamp(s, 1.6, b.len - 1.6);
      for (const q of b.supports) { const c = q.s + q.skew * o; if (Math.abs(s - c) < 1.5) s = c + (s < c ? -1.5 : 1.5); }
      if (b.deck(s) - b.depth - b.ground(s, o) - ROAD_Y < 3) continue;
      b.placards.push({ s, o, y: b.deck(s), d, text: clearanceText(room), cell: 0 });
    }
  }
}

export const capOf = (b: Bridge) => (b.cls === 'walk' ? 0.4 : 1.1);

export function faceOf(b: Bridge, out: number) {
  if (b.style === 'through') return out + 0.01;
  if (b.style === 'girder') return out - (b.cls === 'rail' ? 0.7 : 1.0) + clamp(b.depth * 0.5, 0.35, 0.55) / 2 + 0.01;
  if (b.style === 'beams') return out + (b.cls === 'rail' ? 0.04 : 0.01);
  return out + (b.style === 'precast' ? 0.09 : 0.08);
}

export function columns(b: Bridge, n: number, kind: string): { u0: number; u1: number; t: number }[] {
  if (kind === 'wall' || (b.style === 'slab' && b.cls !== 'walk') || (b.cls === 'rail' && b.style !== 'precast' && b.supports.length < 3 && b.len < 40)) return [{ u0: 0, u1: n, t: b.cls === 'walk' ? 0.3 : kind === 'wall' ? 0.4 : 0.7 }];
  const r = b.cls === 'walk' ? 0.14 : b.cls === 'rail' ? 0.4 : 0.5, gap = b.cls === 'walk' ? 3 : b.cls === 'rail' ? 3.2 : 5;
  const m = Math.max(2, Math.round(n / gap) + 1), inset = r + 0.1;
  return Array.from({ length: m }, (_, i) => { const u = lerp(inset, n - inset, i / (m - 1)); return { u0: u - r, u1: u + r, t: r * 2 }; });
}

export const paveQuad = (b: Bridge, q: Bridge['paving'][number], s0: number, s1: number) => [b.A.xz(s0, q[2]), b.A.xz(s0, q[3]), b.A.xz(s1, q[3]), b.A.xz(s1, q[2])];

function seats(p: InfraPlan, b: Bridge, below: Below) {
  const M = p.M, road = b.cls === 'drive', D = b.depth, [lo, hi] = [-b.sides[0].out, b.sides[1].out], E = b.bank;
  const [x0, z0] = b.A.xz(b.len / 2);
  const walls = E ? M.F.barriers.filter((w) => !w.off && w.pts.some((q) => Math.abs(q[0] - x0) < b.len / 2 + 15 && Math.abs(q[1] - z0) < b.len / 2 + 15)) : [];
  const walled = (x: number, z: number) => walls.some((w) => w.pts.some((q, i) => i > 0 && segDist(x, z, w.pts[i - 1], q) < 0.75));
  for (const en of b.ends) {
    if (en.through || (en.open && b.style !== 'truss') || b.len < 3) continue;
    const g = en.k ? -1 : 1, s0 = en.k ? b.len : 0, P = (r: number, o: number) => b.A.xz(s0 + g * r, o);
    const room = (r: number) => b.deck(s0 + g * r) - b.ground(s0 + g * r);
    const crossed = (r: number) => [lo, 0, hi].some((o) => below.hit(...P(r, o)));
    const arch = b.style === 'arch' || b.style === 'masonry';
    const limit = b.len / 2 - 0.5;
    const shoreTo = (o: number) => { if (E) for (let r = 0; r < limit; r += 0.25) if (E.wet(...P(r, o))) return r; return Infinity; };
    const shore = Math.min(...[lo, 0, hi].map(shoreTo));
    const setback = E?.walled ? 1.1 : 0.35, most = Math.min(4, b.len * 0.2), least = road ? 0.9 : 0.7;
    const onBank = (r: number, wetAt: number) => { r = Math.min(r, wetAt - setback); return r < least ? Math.max(0.5, Math.min(least, wetAt - 0.1)) : r; };
    let reach = least;
    while (!arch && reach + 0.25 <= most && room(reach) < D + 0.4) reach += 0.25;
    const closed = b.high < 1.3 && !b.supports.length && (b.style === 'flat' || (b.style === 'precast' ? b.high < Math.max(D, 0.45) + 0.4 : ['stringer', 'girder', 'beams'].includes(b.style) && b.high < D + 0.5));
    const follow = closed && shore < limit;
    let stop = Infinity;
    if (follow) for (let r = least; r < limit; r += 0.25) if (crossed(r)) { stop = r - 0.4; break; }
    reach = onBank(follow ? stop : reach, shore);
    for (const q of [0.2, reach]) if (room(q) > 0.8 && crossed(q)) reach = Math.min(reach, 0.5);
    const flank = Math.min(reach, road ? 1.2 : 1.0), sf = s0 + g * reach;
    const at: [number, number] = [reach, reach];
    const free = (r: number, o: number) => {
      const [x, z] = P(r, o);
      return !below.hit(x, z, 0.2, 0.1) && !M.F.inBuilding(x, z, 0.2) && !E?.wet(x, z) && !walled(x, z);
    };
    const fits = (sd: Side, c: number) => {
      const [r0, r1] = [s0 + g * c, s0 + g * (c - flank)].sort((u, v) => u - v);
      if (!sd.runs.some((r) => r[0] <= r0 + 0.05 && r[1] >= r1 - 0.05)) return 0;
      let f = 0;
      for (const v of road ? [0.5, 1, 1.6] : [0.42, 0.8, 1.2]) {
        const o = sd.d * (sd.out + v), r = v <= 0.5 ? c + 0.3 : c - flank * 0.6 - (v - 0.45) * 0.6 + 0.3;
        if (!free(r, o) || !free(r - 0.8, o)) break;
        f = v;
      }
      return f;
    };
    const cap = E?.walled && shore - reach < 2.5 ? E.level(...b.A.xz(sf)) + E.proud + 0.08 : -Infinity;
    const run: [number, number] = [flank, flank];
    const flare = b.sides.map((sd, si) => {
      if (sd.mate || E?.stoned) return 0;
      if (!arch) {
        const c = follow ? Math.max(reach, onBank(stop, Math.min(limit, shoreTo(sd.d * (sd.out + 0.5))))) : reach, f = planCheek(p, b, en, si, c, cap, free, run);
        if (f) at[si] = c;
        return f;
      }
      let c = reach;
      if (follow) c = Math.max(reach, onBank(stop, Math.min(limit, shoreTo(sd.d * (sd.out + 0.5)))));
      let f = fits(sd, c);
      for (let r = c - 0.25; follow && !f && r > Math.max(least, c - 3) - 0.01; r -= 0.25) { f = fits(sd, r); if (f) c = r; }
      at[si] = f ? c : reach;
      if (f && E && !arch) {
        const q0 = s0 + g * (c - flank - 1), q1 = s0 + g * (c + 0.3);
        p.clearGround([paveQuad(b, [0, 0, sd.d * sd.out, sd.d * (sd.out + f + 0.2)], Math.min(q0, q1), Math.max(q0, q1))]);
      }
      return f;
    }) as [number, number];
    en.seat = { reach, flank, at, flare, cap, ...(!arch ? { run } : {}) };
    const foot = Math.min(b.ground(sf, lo), b.ground(sf), b.ground(sf, hi)), bed = b.deck(sf) - D;
    if (bed - foot > 0.6 && !arch) b.solids.push({ a: b.A.xz(sf - g * 0.3, lo + 0.3), b: b.A.xz(sf - g * 0.3, hi - 0.3), t: 0.6, y0: foot - 0.5, y1: bed });
  }
  if (E && b.water && b.high < 2.2) p.clearGround([paveQuad(b, [0, 0, lo - 0.2, hi + 0.2], b.water[0] - 0.5, b.water[1] + 0.5)]);
}
