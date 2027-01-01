import type { XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import { clamp, dist, edgeDist, hashStr, inPoly, obb } from '../../util.ts';
import { openFrame } from '../../ncol1/frames.ts';
import type { InfraPlan } from '../plan.ts';
import { THINGS } from './catalog.ts';
import { FACTS, type Fact, type Stage } from './facts.ts';
import { Field, OPEN, OUT, within as near, type Around } from './field.ts';
import { lampsOf, wingsOf, type Frame } from './structure.ts';

export interface Item { id: string; x: number; y: number; z: number; yaw: number; k: number }
export interface Run { pts: XZ[]; style: 'screen' | 'mesh' | 'board' | 'gate' | 'silt' }
export interface Heap { x: number; y: number; z: number; yaw: number; rx: number; rz: number; h: number; kind: number; seed: number }
export interface Crane { x: number; y: number; z: number; yaw: number; h: number; jib: number; drop: number; trolley: number; base: number }
export interface Sign { x: number; y: number; z: number; yaw: number; w: number; h: number; cell: number }
export interface Scaffold { x: number; y: number; z: number; yaw: number; len: number; lifts: number }
export interface Canopy { a: XZ; b: XZ; w: number; n: number }
export interface Site {
  id: string; fact: Fact; stage: Stage; c: XZ; r: number; screen: number; lift: number;
  items: Item[]; runs: Run[]; heaps: Heap[]; ruts: XZ[][]; aprons: XZ[][]; pads: XZ[][]; lots: XZ[][]; signs: Sign[]; scaffolds: Scaffold[];
  canopy: Canopy | null;
  frame: Frame | null; crane: Crane | null;
  small: Item[];
}

const ORDER: Record<Stage, string[]> = {
  none: [],
  earth: ['digger', 'bin', 'wc2', 'pipes', 'skid', 'tool', 'pal2', 'light', 'digger2', 'pipes', 'box', 'pal0'],
  foundation: ['digger', 'trailer', 'bin2', 'wc2', 'rebar', 'forms', 'pal0', 'skid2', 'rebar', 'forms', 'light', 'lumber', 'box', 'pipes', 'tool'],
  concrete: ['trailer2', 'bin', 'wc3', 'rebar', 'forms', 'tele', 'light', 'pal0', 'lumber2', 'bin2', 'scissor', 'rebar', 'box', 'pal2', 'skid', 'forms', 'bin3', 'pal3', 'tool', 'spool', 'trailer'],
  steel: ['bin3', 'boom', 'wc3', 'tele', 'pal1', 'box', 'scissor', 'pal0', 'lumber', 'trailer', 'pal3', 'skid2', 'light', 'tool', 'spool', 'bin'],
  wood: ['trailer', 'bin2', 'tele', 'wc3', 'lumber', 'lumber2', 'scissor', 'pal1', 'boom', 'box', 'lumber', 'pal3', 'bin', 'skid', 'light', 'tool', 'forms'],
  finish: ['trailer', 'bin', 'wc3', 'skid2', 'pal1', 'boom', 'digger', 'pipes', 'box', 'pal3', 'spool', 'light', 'bin2', 'tool', 'pal2'],
  renew: ['bin', 'wc2', 'trailer', 'pal3', 'box', 'skid', 'lumber2', 'scissor', 'tool', 'light', 'bin2', 'pal0', 'spool', 'tele'],
};

const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function generic(z: Zone, F: Field, R: () => number): Fact {
  if (F.built > F.inside * 0.25) return { stage: 'none' };
  const a = F.open * F.c * F.c, named = !!z.a.name, r = R(), screen = [0x24402e, 0x24344c, 0x2a2c2e, 0x6a2a24][Math.floor(R() * 4)];
  const title = z.a.name?.toUpperCase();
  const base = { title, screen, line: title ? 'Now under construction' : undefined };
  if (a < 700 || (!named && r < 0.4)) return { ...base, stage: 'earth' };
  if (a < 1400) return { ...base, stage: 'foundation' };
  if (!named && r < 0.65) return { ...base, stage: 'foundation' };
  if (a > 3500 && r > 0.6) return { ...base, stage: 'concrete', floors: 4 + Math.floor(r * 3), storey: 3.4, crane: 'tower' };
  return { ...base, stage: r > 0.85 ? 'steel' : 'wood', crane: r > 0.85 ? 'mobile' : 'none', floors: 3 + Math.floor(r * 4) % 3, storey: 3.3 };
}

export function planSite(p: InfraPlan, A: Around, z: Zone, cellOf: (f: Fact) => number): Site | null {
  const known = FACTS[z.a.id];
  if (known?.stage === 'none' || z.size < 150 || z.patch) return null;
  const R = p.rng(z.a.id), o = obb(z.poly[0]), M = p.M;
  if (known?.cleared) for (const w of near(A.walls, z.b)) if (w.kind === 'wall' && !w.asset && !p.authored(w) && w.pts.every((q) => inPoly(z.poly, q[0], q[1]) || edgeDist(z.poly, q[0], q[1]) < 1)) p.take(w, 'drop');
  const F = new Field(p, A, z, o, !!known?.cleared);
  const fact = known ?? generic(z, F, R), stage = fact.stage;
  if (stage === 'none') return null;
  const openA = F.open * F.c * F.c;
  if (openA < 60 && !fact.scaffold) return null;
  const S: Site = { id: z.a.id, fact, stage, c: [o.cx, o.cz], r: Math.hypot(o.hl, o.hw), screen: fact.screen ?? (fact.campus ? 0x1a2438 : 0x2a2c2e), lift: z.lift, items: [], runs: [], heaps: [], ruts: [], aprons: [], pads: [], lots: [], signs: [], scaffolds: [], canopy: null, frame: null, crane: null, small: [] };
  const G = (u: number, v: number) => { const [x, y] = F.pt(u, v); return M.t.at(x, y); };
  const span = (u: number, v: number, w: number, d: number) => {
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const g = G(u + (w * (i - 2)) / 4, v + (d * (j - 2)) / 4); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    return [lo, hi];
  };
  const dir = (d?: [number, number]): XZ => { if (!d) return [0, 0]; const l = Math.hypot(d[0], d[1]) || 1; return [(d[0] * o.ux + d[1] * o.uz) / l, (-d[0] * o.uz + d[1] * o.ux) / l]; };

  const within = (n: number) => { if (!fact.yard) return true; const [x, y] = F.world(n % F.nu, Math.floor(n / F.nu)), b = fact.yard; return x > b[0] && y > b[1] && x < b[2] && y < b[3]; };
  const fenced = new Set<number>();
  const minA = fact.scaffold ? 40 : stage === 'renew' ? 150 : 120;
  const ranked = F.regions.map((a, i) => [a, i]).filter(([a]) => a >= minA).sort((a, b) => b[0] - a[0]);
  for (const [, i] of ranked.slice(0, fact.yard || fact.scaffold ? 6 : stage === 'renew' ? 2 : 4)) fenced.add(i);
  for (let n = 0; n < F.region.length; n++) if (F.region[n] && (!fenced.has(F.region[n]) || !within(n))) F.region[n] = 0;
  const mask = F.tidy(Uint8Array.from(F.region, (r) => (r ? 1 : 0)));
  for (let n = 0; n < mask.length; n++) if (!mask[n]) F.region[n] = 0;
  const usable = F.region.reduce((s, r, n) => s + (r && F.kind[n] === OPEN ? F.c * F.c : 0), 0);
  if (usable < 50 && !fact.scaffold) return null;

  let fr: { u: number; v: number; w: number; d: number } | null = null;
  if (stage !== 'earth' && stage !== 'renew') {
    const r = F.largest(Math.max(1.6, F.c * 1.5));
    if (r) {
      const q = F.rectOf(r), tight = stage === 'steel' || stage === 'wood' || stage === 'concrete', share = fact.size || fact.toward ? 1 : 0.8;
      const room = fact.room ?? (tight ? clamp(q.w * 0.22, 8, 18) : 3);
      let w = Math.min(q.w - Math.min(room, q.w * 0.3), fact.size?.[0] ?? q.w * share, 90), d = Math.min(q.d - (known ? 0.5 : 1.5), fact.size?.[1] ?? q.d * (stage === 'foundation' ? 0.8 : 0.95), 50);
      if (stage === 'foundation') { w = Math.min(w, 30); d = Math.min(d, 22); }
      if (stage === 'steel' && (w < 24 || d < 24)) w = 0;
      if (w >= 10 && d >= 8) {
        let [tu, tv] = dir(fact.toward);
        if (!fact.toward) { tu = R() < 0.5 ? -1 : 1; tv = R() < 0.5 ? -1 : 1; }
        fr = { u: q.u + (Math.abs(tu) > 0.2 ? Math.sign(tu) * (q.w - w) / 2 : 0), v: q.v + (Math.abs(tv) > 0.2 ? Math.sign(tv) * (q.d - d) / 2 : 0), w, d };
      }
    }
  }

  const loops = F.contours((n) => mask[n] === 1);
  const roads = F.edges.filter((e) => e.cls === 'drive');
  const main = roads.filter((e) => e.rank > 1), gapTo = (list: typeof roads, q: XZ) => { let g = 1e9; for (const e of list) g = Math.min(g, e.line.probeAll(q[0], q[1]).d - e.hw); return g; };
  const roadGap = (q: XZ) => {
    let best = 60;
    for (const e of roads) { const g = e.line.probeAll(q[0], q[1]).d - e.hw + (e.rank > 1 ? 6 : 0); if (g < best) best = g; }
    return best;
  };
  interface Cand { loop: number; i: number; t: number; s: number; inward: XZ }
  let gate: Cand | null = null, GW = 7;
  const want = fact.gate;
  const cd0 = dir(fact.corner), flip: [number, number] = fact.corner ? [Math.sign(cd0[0]) || 1, Math.sign(cd0[1]) || 1] : [1, 1];
  const plan0 = fr ? wingsOf({ stage, w: fr.w, d: fr.d, flip }) : [];
  for (const gw of usable < 1200 ? [4.5] : [7, 4.5]) {
    if (gate) break;
    GW = gw;
    loops.forEach((L, li) => L.forEach((a, i) => {
      const b = L[(i + 1) % L.length], len = dist(a, b);
      if (len < gw + 3) return;
      const du = (b[0] - a[0]) / len, dv = (b[1] - a[1]) / len;
      for (let t = gw / 2 + 1.5; t <= len - gw / 2 - 1.5 + 1e-6; t += Math.max(4, len / 8)) {
        const mu = a[0] + du * t, mv = a[1] + dv * t;
        for (const sg of [1, -1]) {
          const iu = -dv * sg, iv = du * sg, depth = gw === 7 ? 8 : 5;
          const cu = mu + iu * (depth / 2 + 0.8), cv = mv + iv * (depth / 2 + 0.8), n = F.cell(cu, cv);
          if (n < 0 || !mask[n]) continue;
          const ex = Math.abs(du) * gw + Math.abs(iu) * depth, ez = Math.abs(dv) * gw + Math.abs(iv) * depth;
          if (!F.fits(cu, cv, ex - 1.5, ez - 1.5, 0)) continue;
          if (fr && plan0.some(([a2, b2, c2, d2]) => Math.abs(cu - fr!.u - a2) < (c2 + ex) / 2 && Math.abs(cv - fr!.v - b2) < (d2 + ez) / 2)) continue;
          const at = F.pt(mu, mv), s = (want ? dist(at, want) : roadGap(at)) + (1 - F.regions[F.region[n]] / ranked[0][0]) * 20;
          if (!gate || s < gate.s) gate = { loop: li, i, t, s, inward: [iu, iv] };
        }
      }
    }));
  }
  const g = gate as Cand | null;
  let entry: XZ | null = null, ein: XZ = [0, 1];
  if (g) {
    const L = loops[g.loop], a = L[g.i], b = L[(g.i + 1) % L.length], len = dist(a, b), du = (b[0] - a[0]) / len, dv = (b[1] - a[1]) / len;
    entry = [a[0] + du * g.t, a[1] + dv * g.t]; ein = g.inward;
    const depth = GW === 7 ? 10 : 6, e = entry, lane = depth;
    F.take(e[0] + ein[0] * (lane / 2), e[1] + ein[1] * (lane / 2), Math.abs(du) * GW + Math.abs(ein[0]) * lane, Math.abs(dv) * GW + Math.abs(ein[1]) * lane, 0.3);
    const c4 = (s: number, t: number): XZ => F.pt(e[0] + du * s * (GW / 2 - 0.6) + ein[0] * t, e[1] + dv * s * (GW / 2 - 0.6) + ein[1] * t);
    S.aprons.push([c4(-1, -0.8), c4(1, -0.8), c4(1, depth), c4(-1, depth)]);
  }

  const facing = (u: number, v: number, tu: number, tv: number) => { const a = F.pt(u, v), b = F.pt(tu, tv); return yawOf(b[0] - a[0], b[1] - a[1]); };
  const W = (u: number, v: number) => F.pt(u, v);

  if (fr) {
    const { u, v, w, d } = fr, [lo, hi] = span(u, v, w, d), [x, y] = W(u, v);
    const f: Frame = { stage, x, y: hi, z: y, yaw: F.yaw, w, d, drop: hi - lo, floors: fact.floors ?? 4, storey: fact.storey ?? 3.4, seed: hashStr(z.a.id) & 0xffff, wings: plan0, flip, topped: fact.topped, clad: [0x7d858c, 0xa89a84, 0x5d6a70][hashStr(z.a.id) % 3] };
    S.frame = f;
    const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
    lampsOf(f).forEach(([lx, ly, lz], i, all) => { const roof = i === all.length - 1; if (roof || i % 3 === 0) p.light({ x: x + lx * cs + lz * sn, y: hi + ly, z: y - lx * sn + lz * cs, color: 0xffe0b4, power: 40, range: 30 }); });
    for (const [cu, cv, ww, dd] of f.wings) {
      F.take(u + cu, v + cv, ww, dd, stage === 'foundation' ? 1.6 : 2.5);
      const [bx, bz] = W(u + cu, v + cv);
      if (!openFrame(p, f, cu, cv)) p.box(bx, lo - 0.5, bz, ww, hi - lo + 0.5 + (stage === 'foundation' ? 1.2 : 0.3 + f.floors * f.storey), dd, F.yaw, 'construction');
    }
    if (fact.crane === 'tower') {
      const pad = w < 45 && d < 45 ? 4.4 : 6.5, rim2 = pad + 0.5;
      const spots: XZ[] = [[u + w / 2 + rim2, v + d * 0.2], [u - w / 2 - rim2, v + d * 0.2], [u + w * 0.2, v + d / 2 + rim2], [u + w * 0.2, v - d / 2 - rim2], [u + w / 2 + rim2 - 1, v - d * 0.25], [u - w / 2 - rim2 + 1, v - d * 0.25]];
      for (const [su, sv] of spots) {
        const at = F.find(su, sv, pad, pad, 0, 16);
        if (!at) continue;
        F.take(at.u, at.v, pad, pad, 1);
        const [l2, h2] = span(at.u, at.v, pad - 0.5, pad - 0.5), [cx, cz] = W(at.u, at.v), dd = Math.hypot(at.u - u, at.v - v);
        const jib = clamp(dd + Math.min(w, d) * 0.4, 32, 60), h = hi - h2 + f.floors * f.storey + (stage === 'steel' ? 14 : 18);
        S.crane = { x: cx, y: h2, z: cz, yaw: facing(at.u, at.v, u, v), h: Math.ceil(h / 2.4) * 2.4, jib, drop: h2 - l2, trolley: jib * 0.6, base: pad - 0.5 };
        p.box(cx, l2 - 0.3, cz, pad - 0.5, h2 - l2 + 4, pad - 0.5, F.yaw, 'construction');
        break;
      }
    }
    if (fact.paving) {
      const [pu, pv] = dir(fact.paving), r = F.largest(3);
      if (r) {
        const q = F.rectOf(r), pw = Math.min(q.w - 2, 46), pd = Math.min(q.d - 2, 34), cu = q.u + pu * (q.w - pw) * 0.3, cv = q.v + pv * (q.d - pd) * 0.3;
        if (pw > 12 && pd > 12) { S.pads.push([W(cu - pw / 2, cv - pd / 2), W(cu + pw / 2, cv - pd / 2), W(cu + pw / 2, cv + pd / 2), W(cu - pw / 2, cv + pd / 2)]); F.take(cu, cv, pw, pd, 1); }
      }
    }
  }

  if (p.quality !== 'low') {
    for (const i of fenced) for (let k = 0; k < 2; k++) {
      const r = F.largest(1, (n) => F.region[n] === i && !F.bare[n], true);
      if (!r) break;
      const q = F.rectOf(r);
      for (let j = r.j0; j < r.j1; j++) F.bare.fill(1, j * F.nu + r.i0, j * F.nu + r.i1);
      if (q.w * q.d > 100) S.lots.push([W(q.u - q.w / 2, q.v - q.d / 2), W(q.u + q.w / 2, q.v - q.d / 2), W(q.u + q.w / 2, q.v + q.d / 2), W(q.u - q.w / 2, q.v + q.d / 2)]);
    }
  }

  let hub: XZ = [0, 0], bestC = -1;
  const homeR = entry ? F.region[F.cell(entry[0] + ein[0] * 3, entry[1] + ein[1] * 3)] : 0;
  for (let n = 0; n < F.region.length; n++) if (F.region[n] && (!homeR || F.region[n] === homeR) && !F.used[n] && F.kind[n] === OPEN && F.clear[n] > bestC) { bestC = F.clear[n]; hub = [F.u0 + ((n % F.nu) + 0.5) * F.c, F.v0 + (Math.floor(n / F.nu) + 0.5) * F.c]; }
  const home: XZ = entry ? [entry[0] + ein[0] * 6, entry[1] + ein[1] * 6] : hub;

  const lived = new Set<number>(), space = usable > 3000 ? 2.5 : 0;
  const put = (id: string, tu: number, tv: number, o: { pad?: number; limit?: number; face?: XZ; jitter?: number } = {}): XZ | null => {
    const T = THINGS[id], pad = (o.pad ?? 1) + space;
    let jit = (o.jitter ?? 0) * (R() - 0.5) * 2, grow = Math.abs(jit) * Math.max(T.w, T.d) * 0.8;
    let at = F.find(tu, tv, T.w + grow, T.d + grow, 0);
    if (!at && grow) { jit = grow = 0; at = F.find(tu, tv, T.w, T.d, 0); }
    if (!at || (o.limit && Math.hypot(at.u - tu, at.v - tv) > o.limit)) return null;
    F.take(at.u, at.v, (at.rot ? T.d : T.w) + grow, (at.rot ? T.w : T.d) + grow, pad);
    lived.add(F.region[F.cell(at.u, at.v)]);
    const [fu, fv] = o.face ?? hub, base = at.rot ? Math.PI / 2 : 0;
    const fu0 = -Math.sin(base), fv0 = -Math.cos(base);
    const ly = base + ((fu - at.u) * fu0 + (fv - at.v) * fv0 < 0 ? Math.PI : 0) + jit;
    const yaw = F.yaw + ly, [cx, cz] = W(at.u, at.v);
    const ww = at.rot ? T.d : T.w, dd = at.rot ? T.w : T.d, [lo, hi] = span(at.u, at.v, ww, dd);
    const off = (q: number): XZ => [cx + Math.sin(yaw) * q, cz + Math.cos(yaw) * q], [x, y] = off(-(T.cz ?? 0));
    const h = (lo + hi) / 2 - 0.02;
    S.items.push({ id, x, y: h, z: y, yaw, k: 0.92 + R() * 0.14 });
    if (T.h) { const [sc, sd] = T.solid ?? [T.cz ?? 0, T.d * 0.95], [bx, bz] = off(sc - (T.cz ?? 0)); p.box(bx, lo - 0.3, bz, T.w * 0.95, h - lo + 0.3 + T.h, sd, yaw, 'construction'); }
    if (id === 'light') { const [lx, lz] = off(-1); p.light({ x: lx, y: h + 8, z: lz, color: 0xeef0ff, power: 30, range: 34 }); }
    if (id.startsWith('trailer')) { const lx = x + 1.2 * Math.cos(yaw) - 2.4 * Math.sin(yaw), lz = y - 1.2 * Math.sin(yaw) - 2.4 * Math.cos(yaw); p.light({ x: lx, y: h + 3, z: lz, color: 0xffd9a8, power: 4, range: 10 }); }
    return [at.u, at.v];
  };

  if (fr && fact.crane === 'mobile' && S.frame) {
    const { u, v, w, d } = fr;
    const opts: [number, number, boolean][] = [[u, v + d / 2 + 6.5, true], [u, v - d / 2 - 6.5, true], [u + w / 2 + 6.5, v, false], [u - w / 2 - 6.5, v, false]];
    for (const [su, sv, alongU] of opts) {
      const T = THINGS.crane, cw = 6.8, cd = T.d, at = F.find(su, sv, alongU ? cd : cw, alongU ? cw : cd, 0, 16, false);
      if (!at) continue;
      F.take(at.u, at.v, alongU ? cd : cw, alongU ? cw : cd, 1);
      const yaw = (alongU ? facing(at.u, at.v, at.u, v) : facing(at.u, at.v, u, at.v)) + Math.PI / 2, [cx, cz] = W(at.u, at.v), h = G(at.u, at.v);
      S.items.push({ id: 'crane', x: cx - Math.sin(yaw) * T.cz!, y: h, z: cz - Math.cos(yaw) * T.cz!, yaw, k: 1 });
      p.box(cx, h - 0.3, cz, 3, 3.3, 11, yaw, 'construction');
      break;
    }
  }

  const inFrame = (q: XZ, g2: number) => !!fr && S.frame!.wings.some(([a, b, c, d]) => Math.abs(q[0] - fr!.u - a) < c / 2 + g2 && Math.abs(q[1] - fr!.v - b) < d / 2 + g2);
  const track = (a: XZ, b: XZ, bend: number) => {
    const L = dist(a, b);
    if (L < 8) return;
    const nu = -(b[1] - a[1]) / L, nv = (b[0] - a[0]) / L, n0 = Math.ceil(L / 1.5), pts: XZ[] = [];
    for (let i = 0; i <= n0; i++) {
      const t = i / n0, s = Math.sin(t * Math.PI) * bend * L, q: XZ = [a[0] + (b[0] - a[0]) * t + nu * s, a[1] + (b[1] - a[1]) * t + nv * s];
      const n = F.cell(q[0], q[1]);
      if (n < 0 || F.kind[n] !== OPEN || F.clear[n] < 1.8 || inFrame(q, 1.6) || S.pads.some((r) => inPoly([r], ...W(q[0], q[1])))) { if (pts.length) break; continue; }
      pts.push(W(q[0], q[1]));
    }
    if (pts.length >= 5) S.ruts.push(pts);
  };
  const rove = (r: number): XZ => [hub[0] + (R() - 0.5) * 2 * r, hub[1] + (R() - 0.5) * 2 * r];

  let dug = false;
  const digger = stage === 'renew' ? 'skid' : 'digger';
  const heaps = (n: number) => {
    for (let i = 0, placed = 0; i < n * 2 && placed < n; i++) {
      const r = clamp(2.2 + Math.sqrt(usable) * 0.07, 2.2, 6) * (0.7 + R() * 0.5) * (i >= n ? 0.6 : 1), long = 1.2 + R() * 0.6, t = rove(Math.sqrt(usable) * 0.7);
      const at = F.find(t[0], t[1], r * 2 * long, r * 1.8, 0);
      if (!at) continue;
      const rx = r * long, rz = r;
      F.take(at.u, at.v, at.rot ? rz * 2 : rx * 2, at.rot ? rx * 2 : rz * 2, 0.8);
      lived.add(F.region[F.cell(at.u, at.v)]);
      const [x, y] = W(at.u, at.v);
      S.heaps.push({ x, y: G(at.u, at.v), z: y, yaw: F.yaw + (at.rot ? Math.PI / 2 : 0), rx, rz, h: r * (0.45 + R() * 0.15), kind: placed % 3, seed: Math.floor(R() * 1000) });
      p.post(x, G(at.u, at.v) - 0.5, y, rz * 0.65, r * 0.45 + 0.5, 'construction');
      if (!placed) dug = !!put(digger, at.u + (at.rot ? 4 + r : 0), at.v + (at.rot ? 0 : 4 + r), { face: [at.u, at.v], limit: 30 });
      placed++;
    }
  };
  if (stage === 'earth') heaps(clamp(Math.round(usable / 500), 1, 4));
  else if (stage === 'foundation' || stage === 'finish') heaps(usable > 800 ? 2 : 1);

  const budget = clamp(Math.round(usable / 170), 3, 21);
  const side = [ein[1], -ein[0]];
  const store: XZ = fr ? [fr.u + (fr.u > 0 ? -1 : 1) * (fr.w / 2 + 6) * (Math.abs(fr.u) > Math.abs(fr.v) ? 1 : 0), fr.v + (Math.abs(fr.u) > Math.abs(fr.v) ? 0 : (fr.v > 0 ? -1 : 1) * (fr.d / 2 + 6))] : hub;
  let count = S.items.length;
  const seen = new Set<string>();
  for (let round = 0; round < (usable > 3000 ? 2 : 1); round++) for (const [i, id] of ORDER[stage].entries()) {
    if (count >= budget) break;
    if (round && /trailer|wc|light|digger|tele|skid|box|tool|spool|scissor|boom/.test(id)) continue;
    if (id === digger && dug) continue;
    const flip = seen.has(id.replace(/\d/, '')) ? -1 : 1; seen.add(id.replace(/\d/, ''));
    let t: XZ, face: XZ = hub;
    if (/trailer|wc|bin|box/.test(id)) { t = [home[0] + side[0] * flip * (i % 2 ? 12 : -12) + ein[0] * 6, home[1] + side[1] * flip * (i % 2 ? 12 : -12) + ein[1] * 6]; }
    else if (/boom|scissor/.test(id) && fr) { const s = i % 2 ? 1 : -1; t = [fr.u + s * (fr.w / 2 + 5), fr.v + (R() - 0.5) * fr.d]; face = [fr.u, fr.v]; }
    else if (id === 'light') t = [hub[0] + 30, hub[1] + 30];
    else t = [store[0] + (R() - 0.5) * 22, store[1] + (R() - 0.5) * 22];
    let ok = put(id, t[0], t[1], { face, jitter: /digger|skid|tele/.test(id) ? 0.35 : 0.08, pad: /digger|skid|tele|boom/.test(id) ? 2 : 1 });
    if (!ok && id.startsWith('trailer') && !round) ok = put('box', t[0], t[1]);
    if (ok) { count++; if (/digger|skid|tele/.test(id) && S.ruts.length < 6) track(home, ok, (R() - 0.5) * 0.4); }
  }
  if (entry) track(home, dist(home, hub) > 10 ? hub : [hub[0] + ein[0] * 30, hub[1] + ein[1] * 30], 0.1);
  if (!fr) for (let i = 0; i < (usable > 1000 ? 3 : 1); i++) track(rove(20), rove(20), (R() - 0.5) * 0.5);
  if (fr) for (const sg of [-1, 1]) track([fr.u + sg * (fr.w / 2 + 5), fr.v - fr.d / 2], [fr.u + sg * (fr.w / 2 + 5), fr.v + fr.d / 2], 0.04);
  if (p.quality !== 'low') for (let i = 0; i < Math.min(8, 1 + usable / 600); i++) { const t = rove(30); put(`mess${i % 3}`, t[0], t[1], { pad: 0.2, limit: 20 }); }

  let boards = 0;
  const cell = fact.title ? cellOf(fact) : -1;
  const small = (lib: string, own: string, q: XZ, yaw: number, solid?: [number, number, number]) => {
    const [x, y] = W(q[0], q[1]), h = p.ground(x, y);
    if (!p.model(lib, { x, y: h, z: y, yaw })) S.small.push({ id: own, x, y: h, z: y, yaw, k: 1 });
    if (solid) p.box(x, h - 0.3, y, solid[0], solid[1] + 0.3, solid[2], yaw, 'construction');
  };
  if (homeR) lived.add(homeR);
  const used = (L: XZ[]) => { if (stage !== 'renew' || fact.scaffold) return true; const [a, b] = L, du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1; return [1.5, -1.5].some((o2) => { const n = F.cell((a[0] + b[0]) / 2 - (dv / l) * o2, (a[1] + b[1]) / 2 + (du / l) * o2); return n >= 0 && lived.has(F.region[n]); }); };
  loops.forEach((L, li) => {
    if (!used(L)) return;
    if (!fact.cleared) p.clearGround([L.map((q) => W(q[0], q[1]))]);
    let chain: XZ[] = [], style: Run['style'] = 'screen', run = 0;
    const flush = () => { if (chain.length > 1) S.runs.push({ pts: chain.map((q) => W(q[0], q[1])), style }); chain = []; run = 0; };
    const pushRun = (a: XZ, b: XZ, st: Run['style']) => {
      if (chain.length && (st !== style || run > 48)) flush();
      if (!chain.length) { chain = [a]; style = st; }
      chain.push(b); run += dist(a, b);
      const A = W(a[0], a[1]), B = W(b[0], b[1]), len = dist(A, B), pieces = Math.ceil(len / 8);
      for (let k = 0; k < pieces; k++) {
        const t = (k + 0.5) / pieces, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t;
        p.box(x, M.t.at(x, y) - 0.6, y, len / pieces, 3, st === 'board' ? 0.4 : 0.15, Math.atan2(-(B[1] - A[1]), B[0] - A[0]), 'fence');
      }
    };
    const first = g && g.loop === li ? g : null;
    const edge = (i: number, t0: number, t1: number) => {
      const a = L[i], b = L[(i + 1) % L.length], len = dist(a, b);
      if (t1 - t0 < 0.05) return;
      const du = (b[0] - a[0]) / len, dv = (b[1] - a[1]) / len, at = (t: number, o = 0): XZ => [a[0] + du * t - dv * o, a[1] + dv * t + du * o];
      const mid = (t0 + t1) / 2, c = F.cell(...at(mid, 1.2)), sg = c >= 0 && mask[c] ? 1 : -1;
      const whole = W(...at(len / 2)), street = gapTo(main, whole) < 16, front = street || gapTo(F.edges, whole) < 8;
      const outer = [-8, -14].some((o2) => F.cell(...at(len / 2, sg * o2)) < 0 || F.kind[F.cell(...at(len / 2, sg * o2))] === OUT);
      const st: Run['style'] = fact.hoarding && street && len > 12 && cell >= 0 ? 'board' : front || len < 15 || hashStr(`${z.a.id}${li}${i}`) % 3 ? 'screen' : 'mesh';
      for (let t = t0; t < t1 - 1e-6;) {
        const e = t + 30 > t1 ? t1 : t + 24;
        pushRun(at(t), at(e), st);
        if (front && outer && e - t > 10 && boards < (cell >= 0 ? 4 : 2)) {
          signOn(at((t + e) / 2, -sg * (st === 'board' ? 0.16 : 0.2)), at((t + e) / 2, -sg * 5), st);
        }
        if ((stage === 'earth' || stage === 'foundation' || (stage === 'finish' && !street)) && e - t > 8) {
          const A = at(t + 1, sg * 0.9), B = at(e - 1, sg * 0.9);
          const ok = [0, 0.25, 0.5, 0.75, 1].every((f) => { const n = F.cell(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f); return n >= 0 && !!mask[n]; });
          if (ok && G(...at((t + e) / 2, -sg * 6)) <= G(...at((t + e) / 2, sg * 8)) + 0.05) S.runs.push({ pts: [W(...A), W(...B)], style: 'silt' });
        }
        t = e;
      }
    };
    if (first) {
      const len = dist(L[first.i], L[(first.i + 1) % L.length]), a = L[first.i], b = L[(first.i + 1) % L.length], du = (b[0] - a[0]) / len, dv = (b[1] - a[1]) / len;
      edge(first.i, first.t + GW / 2, len);
      for (let k = 1; k < L.length; k++) { const i = (first.i + k) % L.length; edge(i, 0, dist(L[i], L[(i + 1) % L.length])); }
      edge(first.i, 0, first.t - GW / 2);
      flush();
      for (const s of [-1, 1]) {
        const h = (s * GW) / 2, H0: XZ = [entry![0] + du * h, entry![1] + dv * h], H1: XZ = [H0[0] + ein[0] * (GW / 2 - 0.2) - du * s * 0.5, H0[1] + ein[1] * (GW / 2 - 0.2) - dv * s * 0.5];
        S.runs.push({ pts: [W(...H0), W(...H1)], style: 'gate' });
        const A = W(...H0), B = W(...H1), x = (A[0] + B[0]) / 2, y = (A[1] + B[1]) / 2;
        p.box(x, M.t.at(x, y) - 0.5, y, dist(A, B), 2.8, 0.12, Math.atan2(-(B[1] - A[1]), B[0] - A[0]), 'fence');
        for (let k = 0; k < 3; k++) small('prop_traffic_cone', 'cone', [entry![0] + du * s * (GW / 2 - 0.2) + ein[0] * (GW / 2 + 0.8 + k * 1.3), entry![1] + dv * s * (GW / 2 - 0.2) + ein[1] * (GW / 2 + 0.8 + k * 1.3)], R() * 6);
        if (GW === 7 && s > 0 && stage !== 'earth') for (let k = 0; k < 2; k++) {
          const o = 6.5 + k * 3.2, q: XZ = [entry![0] + du * (GW / 2 + 0.2) + ein[0] * o, entry![1] + dv * (GW / 2 + 0.2) + ein[1] * o];
          const n = F.cell(q[0], q[1]);
          if (n >= 0 && F.region[n] && F.clear[n] > 1.5 && !inFrame(q, 2.5) && !S.items.some((it) => { const [x2, y2] = W(q[0], q[1]); const T = THINGS[it.id]; return Math.hypot(it.x - x2, it.z - y2) < Math.max(T.w, T.d) / 2 + 2; })) {
            const yaw = facing(q[0], q[1], q[0] + du, q[1] + dv);
            small('prop_jersey_barrier', 'jersey', q, yaw, [3.05, 0.85, 0.6]);
          }
        }
        small('prop_construction_barrel', 'barrel', [entry![0] + du * s * (GW / 2 + 1.2) + ein[0] * 1.2, entry![1] + dv * s * (GW / 2 + 1.2) + ein[1] * 1.2], R() * 6);
      }
    } else {
      if (L.length) edge(0, 3, dist(L[0], L[1]));
      for (let i = 1; i < L.length; i++) edge(i, 0, dist(L[i], L[(i + 1) % L.length]));
      flush();
    }
  });
  function signOn(q: XZ, to: XZ, st: Run['style']) {
    const [x, y] = W(q[0], q[1]);
    if (S.signs.some((s) => Math.hypot(s.x - x, s.z - y) < 30)) return;
    const board = cell >= 0, wall = st === 'board';
    S.signs.push({ x, y: M.t.at(x, y), z: y, yaw: facing(q[0], q[1], to[0], to[1]), w: board ? (wall ? 4.8 : 3.6) : 1.6, h: board ? (wall ? 1.8 : 1.35) : 0.6, cell: board ? cell : 0 });
    boards++;
  }

  if (fact.scaffold) for (const b of p.buildingsIn(z.poly)) {
    if (b.landmark) continue;
    const r = b.polygon[0];
    for (let i = 0; i < r.length && S.scaffolds.length < 3; i++) {
      let A = r[i], B = r[(i + 1) % r.length];
      const len = dist(A, B);
      if (len < 14) continue;
      const mid: XZ = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
      if (inPoly(b.polygon, mid[0] + uz, mid[1] - ux)) { [A, B] = [B, A]; ux = -ux; uz = -uz; }
      const P = (t: number, o: number): XZ => [A[0] + ux * t + uz * o, A[1] + uz * t - ux * o];
      const clear = (t: number) => [0.8, 1.6, 2.4].every((o) => { const [x, y] = P(t, o); return !M.F.inBuilding(x, y) && !M.L.onRoad(x, y, 0.8) && !M.L.band(x, y) && inPoly(z.poly, x, y) && !F.doors.some((d) => Math.hypot(d.at[0] - x, d.at[1] - y) < 5) && !M.g.near(x, y, 6, (e) => !e.hidden).some((h) => h.d < h.e.hw + 0.8); });
      let best = [0, 0], s0 = -1;
      for (let t = 2; t <= len - 1; t += 1) { if (t <= len - 2 && clear(t)) { if (s0 < 0) s0 = t; } else { if (s0 >= 0 && t - 1 - s0 > best[1] - best[0]) best = [s0, t - 1]; s0 = -1; } }
      if (best[1] - best[0] < 7.5) continue;
      const L = Math.min(17.5, Math.floor((best[1] - best[0]) / 2.5) * 2.5), yaw = Math.atan2(-uz, ux), [x, y] = P(best[0], 0.6), [mx, my] = P(best[0] + L / 2, 1.3), h = M.t.at(mx, my), lifts = clamp(Math.floor((b.height * 0.6) / 2), 2, 6);
      S.scaffolds.push({ x, y: h, z: y, yaw, len: L, lifts });
      p.box(mx, h - 0.5, my, L, lifts * 2 + 1, 1.5, yaw, 'construction');
    }
  }

  if (fact.canopy) {
    const [x0, z0, x1, z1] = fact.canopy, inC = (q: XZ) => q[0] > x0 && q[0] < x1 && q[1] > z0 && q[1] < z1;
    for (const e of F.edges) {
      if (e.cls !== 'walk') continue;
      const idx: number[] = [];
      for (let s = 0; s <= e.line.len; s += 1) if (inC(e.line.pt(s))) idx.push(s);
      if (idx.length < 16) continue;
      const A = e.line.pt(idx[0]), B = e.line.pt(idx[idx.length - 1]), len = dist(A, B);
      if (len < 14) continue;
      const ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len, w = e.hw + 0.35, n = Math.round(len / 3);
      S.canopy = { a: A, b: B, w, n };
      for (let i = 0; i <= n; i++) for (const sd of [-1, 1]) {
        const x = A[0] + (ux * len * i) / n - uz * w * sd, y = A[1] + (uz * len * i) / n + ux * w * sd;
        p.post(x, M.t.at(x, y), y, 0.08, 3, 'construction');
      }
      for (let i = 1; i < n; i += 3) p.light({ x: A[0] + (ux * len * i) / n, y: M.t.at(A[0], A[1]) + 2.6, z: A[1] + (uz * len * i) / n, color: 0xf4f0e8, power: 3, range: 9 });
      break;
    }
  }
  if (fact.cleared && S.runs.length) p.clearGround(z.poly);
  for (let j = 0; j < F.nv; j += 6) for (let i = 0; i < F.nu; i += 6) if (F.used[j * F.nu + i]) { const [x, y] = F.world(i, j); p.hold(x, y, 3 * F.c); }
  return S.items.length || S.frame || S.scaffolds.length ? S : null;
}
