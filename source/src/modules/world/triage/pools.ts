
import type { XZ } from '../../../core/data.ts';
import type { GroundPatch } from '../api.ts';
import { waterY, zoneBox, type Zone } from '../areas.ts';
import type { Model } from '../model.ts';
import { area, clamp, dist, edgeDist, hashStr, inPoly, inRing, lerp, obbPt, rng, segDist, segX, type OBB } from '../util.ts';
import { placeSeed } from '../place-seed.ts';

export type PieceKind = 'lounger' | 'table' | 'umbrella' | 'side' | 'sofa' | 'planter';
export interface Piece { kind: PieceKind; x: number; y: number; z: number; yaw: number; w: number; d: number; v: number }
export interface Ladder { x: number; y: number; z: number; yaw: number; deck: number }
export interface Gate { a: XZ; b: XZ; into: XZ }
export interface Look { deck: 'sidewalk' | 'concrete' | 'pavers_grey' | 'stone' | 'pavers'; deckTint: number; deckK: number; coping: number; copingK: number; tile: number; fence: number; frame: number; cloth: number; shade: number; shade2: number; striped: boolean }
export interface Poolside {
  id: string; box: OBB; look: Look;
  ring: XZ[];
  fence: [XZ, XZ][]; gates: Gate[]; ladders: Ladder[]; pieces: Piece[];
}

declare module '../model.ts' {
  interface WorldInput {   poolsides?: Poolside[] }
}

export const DECK_LIFT = 0.06, FENCE_H = 1.45, COPING = 0.4, COPING_UP = 0.16;
export const GATE_W = 1.8;
const LEAST = 1.5, MOST = 6, APART = 150;

const LOOKS: Look[] = [
  { deck: 'sidewalk', deckTint: 0xfff4e4, deckK: 1.12, coping: 0xffffff, copingK: 1.15, tile: 0x2f6f9a, fence: 0x1e2022, frame: 0x3a3d42, cloth: 0x2f5d8a, shade: 0x2f5d8a, shade2: 0xf0ece2, striped: false },
  { deck: 'stone', deckTint: 0xfff0dc, deckK: 1.05, coping: 0xf4f4f0, copingK: 1.2, tile: 0x1f5f78, fence: 0x2c2622, frame: 0xe8e6e0, cloth: 0xc8643c, shade: 0xd9783e, shade2: 0xf2e6cc, striped: true },
  { deck: 'pavers_grey', deckTint: 0xfff6ee, deckK: 1.3, coping: 0xe8eef4, copingK: 1.05, tile: 0x35608c, fence: 0x1e2022, frame: 0x6a4a32, cloth: 0xd8d2c4, shade: 0x3f7a6a, shade2: 0xe6e2d6, striped: false },
  { deck: 'concrete', deckTint: 0xffeedd, deckK: 1.1, coping: 0xd8c8b0, copingK: 1.0, tile: 0x2a7a86, fence: 0xe4e2dc, frame: 0xf0f0ec, cloth: 0x3c8fa0, shade: 0xe0b040, shade2: 0xf4f0e4, striped: true },
  { deck: 'pavers', deckTint: 0xfff0e8, deckK: 1.35, coping: 0xfff8ec, copingK: 1.15, tile: 0x244e80, fence: 0x24302a, frame: 0xe6e4dc, cloth: 0x8a2f34, shade: 0xefe8d8, shade2: 0x8a2f34, striped: false },
  { deck: 'sidewalk', deckTint: 0xf0f2f4, deckK: 1.05, coping: 0xc8ccd0, copingK: 0.95, tile: 0x3a7fb0, fence: 0x4a4038, frame: 0x2e3034, cloth: 0x6f8a4a, shade: 0xc8b898, shade2: 0x6f8a4a, striped: true },
];

const KEPT: [x: number, z: number, look: number][] = [
  [-257, -1068, 1], [586, -1126, 2], [-787, 716, 0], [1632, 2335, 3], [1008, 678, 4],
  [746, 674, 5], [1238, 44, 0], [-1013, 1, 1], [-1560, -27, 2], [-1150, -207, 3],
];

const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

const pick = <T>(R: () => number, l: T[]) => l[Math.floor(R() * l.length) % l.length];

const plans = new WeakMap<Model, Map<string, Poolside>>();
function planOf(M: Model) {
  let p = plans.get(M);
  if (!p) {
    if (!M.input.poolsides) {
      const pools = M.zones.list.filter((z) => z.basin === 'pool' && z.poly.length === 1 && z.size >= 8 && z.size < 3000).sort((a, b) => (a.a.id < b.a.id ? -1 : 1));
      const out: Poolside[] = [];
      for (const z of pools) {
        const c = zoneBox(z), kept = KEPT.find(([x, y]) => Math.hypot(x - c.cx, y - c.cz) < 5);
        let k = kept ? kept[2] : placeSeed(c.cx, c.cz, 'look') % LOOKS.length;
        if (!kept) {
          const taken = new Set(out.filter((o) => Math.hypot(o.box.cx - c.cx, o.box.cz - c.cz) < APART).map((o) => o.look));
          for (let i = 0; i < LOOKS.length && taken.has(LOOKS[k]); i++) k = (k + 1) % LOOKS.length;
        }
        const q = plan(M, z, LOOKS[k]); if (q) out.push(q);
      }
      M.input.poolsides = out;
    }
    plans.set(M, (p = new Map(M.input.poolsides.map((q) => [q.id, q]))));
  }
  return p;
}
export const poolsOf = (M: Model) => [...planOf(M).values()];
export const poolsideOf = (M: Model, z: Zone) => (z.basin === 'pool' ? planOf(M).get(z.a.id) : undefined);

export const poolPatches = (M: Model): GroundPatch[] => poolsOf(M).map((p) => ({ id: `poolside:${p.id}`, polygon: [p.ring], clear: true }));

export function poolSolids(M: Model) {
  const out: { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; kind: string; id: string }[] = [];
  for (const p of poolsOf(M)) {
    for (const [a, b] of p.fence) {
      const l = dist(a, b), n = Math.max(1, Math.ceil(l / 6)), yaw = yawTo(b[0] - a[0], b[1] - a[1]);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, ya = M.t.at(lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)), yb = M.t.at(lerp(a[0], b[0], t1), lerp(a[1], b[1], t1));
        out.push({ x: lerp(a[0], b[0], (t0 + t1) / 2), y: Math.min(ya, yb) - 0.3, z: lerp(a[1], b[1], (t0 + t1) / 2), w: 0.15, h: FENCE_H + 0.3 + Math.abs(ya - yb), d: l / n, yaw, kind: 'fence', id: `poolside:${p.id}` });
      }
    }
    for (const q of p.pieces) {
      const id = `poolside:${p.id}`;
      if (q.kind === 'table') out.push({ x: q.x, y: q.y, z: q.z, w: 1.0, h: 0.75, d: 1.0, yaw: q.yaw, kind: 'prop', id });
      else if (q.kind === 'umbrella') out.push({ x: q.x, y: q.y, z: q.z, w: 0.3, h: 2.2, d: 0.3, yaw: q.yaw, kind: 'prop', id });
      else out.push({ x: q.x, y: q.y, z: q.z, w: q.w, h: q.kind === 'sofa' || q.kind === 'planter' ? 0.75 : 0.45, d: q.d, yaw: q.yaw, kind: 'prop', id });
    }
  }
  return out;
}

function plan(M: Model, z: Zone, look: Look): Poolside | null {
  const box = zoneBox(z), water = z.poly[0], reach = Math.hypot(box.hl, box.hw) + MOST + 4;
  const near = (x: number, y: number, r = reach) => Math.abs(x - box.cx) < r && Math.abs(y - box.cz) < r;
  const wet = (x: number, y: number) => inRing(water, x, y);
  const off = (x: number, y: number) => edgeDist(z.poly, x, y);
  if (z.a.landmark || M.patches.some((q) => q.id.startsWith('poolyard:') && inPoly(q.polygon, box.cx, box.cz))) return null;
  const items = M.F.items.filter((it) => near(it.x, it.z) && it.kind !== 'manhole');
  const sites = (M.input.sites ?? []).filter((s) => !s.gone && s.at && near(s.at[0], s.at[1], reach + s.r));
  if (sites.some((s) => s.r > 2 && (wet(s.at![0], s.at![1]) || off(s.at![0], s.at![1]) < 2))) return null;
  if (M.cuts?.list.length && M.cuts.clears(box.cx, box.cz, 1)) return null;

  const R = rng(hashStr(z.a.id) ^ M.input.seed);
  const trees = M.input.props.filter((p) => p?.kind === 'tree' && p.at && near(p.at[0], p.at[1])).map((p) => p.at);
  const posts: [number, number, number][] = [...items.filter((it) => !it.fixed).map((it): [number, number, number] => [it.x, it.z, 0.9]), ...trees.map(([x, y]): [number, number, number] => [x, y, 1.0]), ...sites.map((s): [number, number, number] => [s.at![0], s.at![1], s.r])];
  const bars: [XZ, XZ][] = [];
  for (const b of M.F.barriers) for (let i = 1; i < b.pts.length; i++) if (near(b.pts[i][0], b.pts[i][1], reach + 30) || near(b.pts[i - 1][0], b.pts[i - 1][1], reach + 30)) bars.push([b.pts[i - 1], b.pts[i]]);
  const doors = M.input.buildings.flatMap((b) => (b.entrances ?? []).filter((e) => e?.at && near(e.at[0], e.at[1], reach + 10)));
  if (water.filter(([x, y]) => M.F.inBuilding(x, y)).length > water.length / 2) return null;
  type Walk = { a: XZ; b: XZ; hw: number; line: XZ[] };
  const walks: Walk[] = [], pavements: Walk[] = [];
  for (const { e } of M.g.near(box.cx, box.cz, reach + 4, (e) => e.cls === 'walk' && !e.hidden)) for (let i = 1; i < e.line.p.length; i++) {
    const a = e.line.p[i - 1], b = e.line.p[i], street = /sidewalk|crossing/.test(e.road.tags?.footway ?? '');
    if (segDist(box.cx, box.cz, a, b) < reach + e.hw) (street ? pavements : walks).push({ a, b, hw: e.hw, line: e.line.p });
  }
  const walkAt = (x: number, y: number, pad: number, l = walks) => l.some((w) => segDist(x, y, w.a, w.b) < w.hw + pad);
  const W = (u: number, v: number) => obbPt(box, u, v);
  const dir = (u: number, v: number): XZ => [u * box.ux - v * box.uz, u * box.uz + v * box.ux];

  const kerbed = M.g.near(box.cx, box.cz, reach + 15, (e) => e.cls !== 'walk').length > 0;
  const shut = (x: number, y: number) => {
    if (M.F.inBuilding(x, y, 0.4) || M.L.onRoad(x, y, 1.2) || M.L.inLane(x, y, 1.2)) return true;
    const q = M.zones.at(x, y);
    if (q && q !== z && (q.water || q.front || /^(parking|pitch|track|construction)$/.test(q.a.kind) || q.sport)) return true;
    if (kerbed) { const g = M.ground(x, y, -1e9); if (g.st && g.st.e.cls !== 'walk') return true; }
    if (M.cuts?.list.length && M.cuts.clears(x, y, 0.5)) return true;
    if (pavements.length && walkAt(x, y, 0.4, pavements)) return true;
    return bars.some(([a, b]) => segDist(x, y, a, b) < 0.6);
  };
  const crowded = (x: number, y: number, pad = 0) => posts.some(([a, b, r]) => Math.hypot(a - x, b - y) < r + pad);

  const C = 0.5, NU = Math.ceil((box.hl + MOST + 4) / C), NV = Math.ceil((box.hw + MOST + 4) / C), cols = 2 * NU + 1;
  const cells = new Uint8Array(cols * (2 * NV + 1));
  const SHUT = 2, CROWD = 4, WALK = 8;
  const cell = (i: number, j: number) => {
    const k = (j + NV) * cols + i + NU;
    if (!cells[k]) {
      const [x, y] = W(i * C, j * C);
      cells[k] = wet(x, y) ? 1 : 1 | (shut(x, y) ? SHUT : 0) | (crowded(x, y) ? CROWD : 0) | (walkAt(x, y, 0.3) ? WALK : 0);
    }
    return cells[k];
  };


  const bu = Math.ceil(box.hl / C - 0.01), bv = Math.ceil(box.hw / C - 0.01);
  const ext = [0, 0, 0, 0];
  const span = (s: number, e: number): [number, number, number] => [s < 2 ? -bv - ext[3] : -bu - ext[1], s < 2 ? bv + ext[2] : bu + ext[0], s === 0 ? bu + e : s === 1 ? -bu - e : s === 2 ? bv + e : -bv - e];
  const share = (s: number, e: number, bits: number) => {
    const [lo, hi, at] = span(s, e);
    let hits = 0;
    for (let k = lo; k <= hi; k++) if ((s < 2 ? cell(at, k) : cell(k, at)) & bits) hits++;
    return hits / (hi - lo + 1);
  };
  const n = (m: number) => Math.round(m / C);
  const blocked = (s: number, e: number) => {
    if (e > n(MOST + 3)) return true;
    const [lo, hi, at] = span(s, e), bits = e > n(LEAST) ? SHUT | CROWD : SHUT, cut = Math.min(n(5), (hi - lo) / 4);
    for (let k = lo; k <= hi; k++) {
      const i = s < 2 ? at : k, j = s < 2 ? k : at, c = cell(i, j);
      if (!(c & bits)) continue;
      if (c & SHUT && (k - lo < 2 || hi - k < 2)) { const [, , was] = span(s, 0); if ((s < 2 ? cell(was, k) : cell(k, was)) & SHUT) continue; }
      if (c & CROWD || (k - lo >= cut && hi - k >= cut) || off(...W(i * C, j * C)) < 2.2) return true;
    }
    return false;
  };
  const onWalk = (s: number, e: number) => (walks.length ? share(s, e, WALK) : 0);
  const want = [0, 0, 0, 0].map(() => n(2.5 + R()));
  const open = [true, true, true, true];
  const grow = (limit: (s: number) => number) => {
    for (let moved = true; moved;) {
      moved = false;
      for (let s = 0; s < 4; s++) {
        if (!open[s] || ext[s] >= limit(s)) continue;
        if (blocked(s, ext[s] + 1)) open[s] = false; else { ext[s]++; moved = true; }
      }
    }
  };
  grow(() => n(LEAST));
  for (let s = 0; s < 4 && walks.length; s++) {
    let e = ext[s], seen = onWalk(s, e) > 0.4;
    while (e < n(5) && !blocked(s, e + 1)) {
      if (onWalk(s, e + 1) > 0.4) seen = true; else if (seen) { e++; break; } else if (e > n(3)) break;
      e++;
    }
    if (seen) ext[s] = e;
  }
  const base = [...ext];
  const room = [0, 1, 2, 3].map((s) => {
    let e = ext[s];
    while (open[s] && e < base[s] + n(MOST - LEAST) && !blocked(s, e + 1) && onWalk(s, e + 1) < 0.3) e++;
    return (e - base[s]) * C + R() * 1.5 + (s >= 2 ? 0.8 : 0);
  });
  const order = [0, 1, 2, 3].sort((a, b) => room[b] - room[a]);
  for (let s = 0; s < 4; s++) want[s] += base[s] - n(LEAST);
  want[order[0]] = base[order[0]] + n(3 + R() * 1.5);
  want[order[1]] = base[order[1]] + n(2 + R() * 1.5);
  grow((s) => want[s]);
  if (!order.some((k) => ext[k] - base[k] >= n(2))) grow((s) => base[s] + n(3));
  for (let s = 0; s < 4; s++) {
    let best = ext[s], least = onWalk(s, ext[s]);
    if (least < 0.25) continue;
    for (let e = ext[s] + 1; e <= ext[s] + n(3) && !blocked(s, e) && least >= 0.15; e++) { const k = onWalk(s, e); if (k < least - 0.1) { least = k; best = e; } }
    for (let e = ext[s] - 1; e >= n(1) && least >= 0.25; e--) { const k = onWalk(s, e); if (k < least - 0.1) { least = k; best = e; } }
    ext[s] = best;
  }

  const u0 = -(bu + ext[1]) * C, u1 = (bu + ext[0]) * C, v0 = -(bv + ext[3]) * C, v1 = (bv + ext[2]) * C;
  const corners: XZ[] = [];
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const cu = su > 0 ? u1 : u0, cv = sv > 0 ? v1 : v0, ru = Math.min(5, (u1 - u0) / 4), rv = Math.min(5, (v1 - v0) / 4);
    let cut = 0, most = Infinity;
    for (let a = 0; a <= ru + 3; a += C) for (let b = 0; b <= rv + 3; b += C) {
      const u = cu - su * a, v = cv - sv * b, c = cell(Math.round(u / C), Math.round(v / C));
      if (c === 1 && wet(...W(u, v))) most = Math.min(most, a + b - 0.5);
      else if (c & SHUT && a <= ru && b <= rv && off(...W(u, v)) >= 2.2) cut = Math.max(cut, a + b + 0.5);
    }
    cut = Math.min(cut, most, ru + rv);
    if (cut < 0.75) corners.push([cu, cv]);
    else if (su === sv) corners.push([cu, cv - sv * cut], [cu - su * cut, cv]);
    else corners.push([cu - su * cut, cv], [cu, cv - sv * cut]);
  }
  const ring = corners.map(([u, v]) => W(u, v));
  const inward = corners.map((c, i): XZ => { const d = corners[(i + 1) % corners.length], l = dist(c, d); return [-(d[1] - c[1]) / l, (d[0] - c[0]) / l]; });

  type Side = { a: XZ; b: XZ; l: number; n: XZ; gaps: [number, number][] };
  const sides: Side[] = corners.map((c, i) => { const a = ring[i], b = ring[(i + 1) % ring.length]; return { a, b, l: dist(a, b), n: dir(...inward[i]), gaps: [] }; });
  const on = (s: Side, t: number, k = 0): XZ => [lerp(s.a[0], s.b[0], t / s.l) + s.n[0] * k, lerp(s.a[1], s.b[1], t / s.l) + s.n[1] * k];
  const every = [...walks, ...pavements];
  for (const s of sides) {
    for (const { a: p, b: q, hw } of every) {
      const hit = segX(s.a, s.b, p, q);
      if (!hit) continue;
      const l = dist(p, q) || 1, cross = Math.abs(((q[0] - p[0]) * s.n[0] + (q[1] - p[1]) * s.n[1]) / l);
      const half = clamp((Math.max(hw, 0.7) + 0.3) / Math.max(cross, 0.4), GATE_W / 2, 4);
      s.gaps.push([hit[0] * s.l - half, hit[0] * s.l + half]);
    }
    if (every.length) {
      let from = -1;
      for (let t = 0; t <= s.l + 0.25; t += 0.25) {
        const [x, y] = on(s, Math.min(t, s.l)), hit = t <= s.l && walkAt(x, y, 0.25, every);
        if (hit && from < 0) from = t;
        if (!hit && from >= 0) { s.gaps.push([from - 0.25, t]); from = -1; }
      }
    }
    s.gaps.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (let [a, b] of s.gaps) {
      if (b - a < GATE_W) { const m = (a + b) / 2; a = m - GATE_W / 2; b = m + GATE_W / 2; }
      a = a < 0.6 ? 0 : a; b = b > s.l - 0.6 ? s.l : b;
      const last = merged[merged.length - 1];
      if (last && a < last[1] + 0.8) last[1] = Math.max(last[1], b); else merged.push([a, b]);
    }
    s.gaps = merged;
  }
  const standable = ([x, y]: XZ) => !wet(x, y) && !M.F.inBuilding(x, y, 0.45) && !crowded(x, y, -0.3);
  if (!sides.some((s) => s.gaps.some(([a, b]) => b - a >= GATE_W - 0.01))) {
    const door = doors.sort((a, b) => off(...a.at) - off(...b.at))[0];
    const walk = M.g.near(box.cx, box.cz, 60, (e) => !e.hidden && e.cls !== 'rail')[0];
    let best: { s: Side; t: number; score: number } | null = null;
    for (const s of sides) for (let t = GATE_W / 2 + 0.8; t <= s.l - GATE_W / 2 - 0.8; t += 0.5) {
      const inn = on(s, t, 1.0), out = on(s, t, -1.2);
      if (![-0.6, 0, 0.6].every((k) => standable(on(s, t + k, 0.7)) && standable(on(s, t + k, -0.8)) && !shut(...on(s, t + k, -0.8)))) continue;
      let score = R() * 2 + (off(...inn) < 0.8 ? 6 : 0) + (shut(...on(s, t, -2)) || !standable(on(s, t, -1.6)) ? 8 : 0);
      if (door) score += dist(out, door.at);
      else if (walk) score += dist(out, [walk.x, walk.z]) * 0.5;
      for (let k = 2; k < 14; k += 2) if (M.F.inBuilding(...on(s, t, -k))) { score -= (14 - k) * 0.6; break; }
      if (!best || score < best.score) best = { s, t, score };
    }
    if (!best) {
      let most = -1;
      for (const s of sides) for (let t = GATE_W / 2; t <= s.l - GATE_W / 2; t += 0.5) { const p = on(s, t, 0.5); const d = wet(...p) ? 0 : off(...p); if (d > most) { most = d; best = { s, t, score: 0 }; } }
    }
    if (best) {
      const g: [number, number] = [best.t - GATE_W / 2, best.t + GATE_W / 2];
      for (const [a, b] of best.s.gaps) if (a < g[1] + 0.8 && b > g[0] - 0.8) { g[0] = Math.min(g[0], a); g[1] = Math.max(g[1], b); }
      best.s.gaps = [...best.s.gaps.filter(([a, b]) => b < g[0] || a > g[1]), g].sort((m, n) => m[0] - n[0]);
    }
  }
  const fence: [XZ, XZ][] = [], gates: Gate[] = [];
  for (const s of sides) {
    const run = (a: number, b: number) => {
      if (b - a <= 0.1) return;
      const steps = Math.ceil((b - a) / 0.5), walled = (t: number) => { const q = on(s, t); return (wet(...q) || off(...q) < 0.6) && M.F.inBuilding(...on(s, t, -1.2)); };
      let from = a, open = false;
      for (let i = 0; i <= steps; i++) {
        const t0 = a + ((b - a) * i) / steps, w = i < steps && walled(t0 + (b - a) / steps / 2);
        if (w && !open && t0 - from > 0.3) fence.push([on(s, from), on(s, t0)]);
        if (!w && open) from = t0;
        open = w;
      }
      if (b - from > 0.1 && (from === a || b - from > 0.3)) fence.push([on(s, from), on(s, b)]);
    };
    let t = 0;
    for (const [a, b] of s.gaps) { run(t, a); gates.push({ a: on(s, a), b: on(s, b), into: s.n }); t = b; }
    run(t, s.l);
  }

  const kept: [number, number, number][] = [];
  for (const g of gates) {
    const l = dist(g.a, g.b);
    for (let t = 0; t <= l + 0.01; t += Math.max(0.5, l / Math.ceil(l / 1))) for (const k of [0.5, 1.5, 2.5]) kept.push([lerp(g.a[0], g.b[0], t / l) + g.into[0] * k, lerp(g.a[1], g.b[1], t / l) + g.into[1] * k, 1.1]);
  }

  const through = every.filter((w) => !w.line.every((q) => inRing(ring, q[0], q[1])));
  const deckY = (x: number, y: number) => M.t.at(x, y) + DECK_LIFT;
  const sg = area(water) > 0 ? 1 : -1;
  const spots: { p: XZ; n: XZ; score: number }[] = [];
  water.forEach((a, i) => {
    const b = water[(i + 1) % water.length], l = dist(a, b);
    if (l < 1.4) return;
    const n: XZ = [(-(b[1] - a[1]) / l) * sg, ((b[0] - a[0]) / l) * sg];
    for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const t = clamp(f * l, 0.7, l - 0.7), p: XZ = [lerp(a[0], b[0], t / l), lerp(a[1], b[1], t / l)];
      const land: XZ = [p[0] - n[0] * 0.9, p[1] - n[1] * 0.9];
      if (!wet(p[0] + n[0] * 1.2, p[1] + n[1] * 1.2) || wet(...land)) continue;
      const fits = inRing(ring, ...land) && !M.F.inBuilding(...land, 0.2);
      spots.push({ p, n, score: (fits ? 10 : 0) + (kept.some(([x, y, k]) => Math.hypot(x - land[0], y - land[1]) < k + 1) ? -4 : 0) + Math.min(l, 8) * 0.3 + R() * 3 });
    }
  });
  spots.sort((a, b) => b.score - a.score);
  const ladders: Ladder[] = [], many = z.size > 90 ? 2 : 1;
  for (const { p, n } of spots) {
    if (ladders.length >= many) break;
    if (ladders.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < box.hl)) continue;
    const y = waterY(z, M.t, p[0], p[1]);
    ladders.push({ x: p[0], y, z: p[1], yaw: yawTo(n[0], n[1]), deck: deckY(p[0] - n[0] * 0.6, p[1] - n[1] * 0.6) });
    kept.push([p[0] - n[0] * 0.8, p[1] - n[1] * 0.8, 1.0]);
  }

  const pieces: Piece[] = [];
  const taken: { u: number; v: number; hu: number; hv: number }[] = [];
  const fits = (u: number, v: number, hu: number, hv: number, gap: number) => {
    if (u - hu < u0 + 0.35 || u + hu > u1 - 0.35 || v - hv < v0 + 0.35 || v + hv > v1 - 0.35) return false;
    if (taken.some((q) => Math.abs(q.u - u) < q.hu + hu + 0.15 && Math.abs(q.v - v) < q.hv + hv + 0.15)) return false;
    const [cx, cz] = W(u, v), r = Math.hypot(hu, hv);
    if (wet(cx, cz) || off(cx, cz) < gap + Math.min(hu, hv)) return false;
    if (kept.some(([x, y, k]) => Math.hypot(x - cx, y - cz) < k + Math.min(hu, hv))) return false;
    if (crowded(cx, cz, r * 0.8)) return false;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
      const [x, y] = W(u + i * hu, v + j * hv);
      if (wet(x, y) || off(x, y) < gap || (corners.length > 4 && (!inRing(ring, x, y) || edgeDist([ring], x, y) < 0.3)) || walkAt(x, y, 0.3, through) || (cell(Math.round((u + i * hu) / C), Math.round((v + j * hv) / C)) & SHUT)) return false;
    }
    return true;
  };
  const put = (kind: PieceKind, u: number, v: number, fu: number, fv: number, w: number, d: number, gap = 1.0, twist = 0) => {
    const along = Math.abs(fu) > 0.5, hu = (along ? d : w) / 2, hv = (along ? w : d) / 2;
    if (!fits(u, v, hu, hv, gap)) return false;
    const [x, y] = W(u, v), f = dir(fu, fv);
    taken.push({ u, v, hu, hv });
    let low = deckY(x, y);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) low = Math.min(low, deckY(...W(u + i * hu * 0.8, v + j * hv * 0.8)));
    pieces.push({ kind, x, y: Math.max(low, deckY(x, y) - 0.06), z: y, yaw: yawTo(f[0], f[1]) + twist, w, d, v: R() });
    return true;
  };
  const frames = [0, 1, 2, 3].map((s) => {
    const len = s < 2 ? v1 - v0 : u1 - u0;
    const at = (t: number, k: number): XZ => (s === 0 ? [u1 - k, v0 + t] : s === 1 ? [u0 + k, v0 + t] : s === 2 ? [u0 + t, v1 - k] : [u0 + t, v0 + k]);
    const f: XZ = s === 0 ? [-1, 0] : s === 1 ? [1, 0] : s === 2 ? [0, -1] : [0, 1];
    return { s, len, at, f };
  });
  type Fr = (typeof frames)[number];
  const place = (F: Fr, kind: PieceKind, t: number, k: number, w: number, d: number, gap?: number, twist?: number) => put(kind, ...F.at(t, k), F.f[0], F.f[1], w, d, gap, twist);
  const budget = clamp(Math.round(z.size / 18), 4, 10), perSide = Math.ceil(budget * 0.6);
  const count = (k: PieceKind) => pieces.filter((q) => q.kind === k).length;
  const bySide = order.map((s) => frames[s]);
  const scan = (F: Fr, from: number, fn: (t: number) => boolean) => { for (let i = 0; i < F.len; i += 0.5) if (fn(1.4 + ((from + i) % Math.max(0.5, F.len - 2.8)))) return true; return false; };

  const tables = z.size > 150 ? 3 : z.size > 90 ? 2 : 1;
  for (let i = 0; i < tables; i++) for (const F of i % 2 ? [bySide[1], bySide[0], ...bySide.slice(2)] : bySide) {
    if (scan(F, R() < 0.5 ? 0.5 : F.len - 4.5, (t) => [2.4, 1.8, 3.2, 4.2].some((k) => place(F, 'table', t, k, 2.5, 2.5, 1.0, R() * 1.5)))) break;
  }
  if (R() < 0.6) for (const F of bySide) if (scan(F, F.len * R() * 0.6, (t) => place(F, 'sofa', t, 0.95, 2.0, 0.9, 1.1))) break;

  const group = pick(R, [2, 2, 3, 4]), pitch = 1.0 + R() * 0.35, between = 0.9 + R() * 1.2, shade = R() < 0.7;
  for (const F of bySide) {
    let deep = 1.4;
    while (deep < 8 && !wet(...W(...F.at(F.len / 2, deep + 0.5)))) deep += 0.5;
    const rows = [Math.max(1.4, deep - 2.4), 1.4, 2.2, 3.2];
    let t = 0.9 + R() * 2.5, run = 0;
    const had = count('lounger');
    while (t < F.len - 0.8 && count('lounger') < budget && count('lounger') - had < perSide) {
      const k = rows.find((k) => place(F, 'lounger', t, k, 0.7, 1.95, 1.0, (R() - 0.5) * 0.12));
      if (k === undefined) { t += 0.5; run = 0; continue; }
      if (++run >= group) {
        run = 0;
        if (shade && R() < 0.75 && place(F, 'umbrella', t + 0.95, k - 0.3, 0.6, 0.6, 1.2)) { t += 1.9; continue; }
        if (R() < 0.5) place(F, 'side', t + 0.85, k - 0.5, 0.45, 0.45, 1.2);
        t += pitch + between;
      } else t += pitch;
    }
  }
  if (R() < 0.65) for (const [u, v] of [[u0 + 0.9, v0 + 0.9], [u1 - 0.9, v0 + 0.9], [u1 - 0.9, v1 - 0.9], [u0 + 0.9, v1 - 0.9]]) if (R() < 0.7) put('planter', u, v, 1, 0, 0.7, 0.7, 0.8);

  if (count('lounger') + count('table') < 3) for (const F of bySide) for (let t = 1.4; t < F.len - 1; t += 0.5) {
    if (count('lounger') >= 4) break;
    const [u, v] = F.at(t, 0.8);
    if (put('lounger', u, v, -F.f[1], F.f[0], 0.7, 1.95, 0.45)) t += 2.2;
  }
  if (count('lounger') + count('table') < 2) for (let u = u0 + 0.7; u < u1; u += 0.4) for (let v = v0 + 0.7; v < v1; v += 0.4) if (count('side') < 3) put('side', u, v, 1, 0, 0.5, 0.5, 0.45);

  return { id: z.a.id, box, look, ring, fence, gates, ladders, pieces };
}
