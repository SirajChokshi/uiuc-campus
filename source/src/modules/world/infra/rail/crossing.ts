import { B_MARK } from '../../build-roads.ts';
import { ROAD_Y, laneAt, type Street } from '../../layout.ts';
import { tintBytes } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { pathLift } from '../../realism/curbs-plan.ts';
import { L, type Surf } from '../../surfaces.ts';
import { clamp, hash2, hashStr, lerp, noise } from '../../util.ts';
import type { Sink } from '../types.ts';
import { FLUSH, GAUGE, PANEL } from './dims.ts';
import { mkAt, paving, rise, type Span, type Track } from './net.ts';

type C3 = number[];
const OVER = B_MARK + 1;
const HEAD = 0.032, FLANGE = 0.09, SEAL = 0.09, JOINT = 0.02, TAR = 0.05;

const FIELDS = [[-PANEL, -GAUGE - HEAD - SEAL], [-GAUGE + HEAD + FLANGE, GAUGE - HEAD - FLANGE], [GAUGE + HEAD + SEAL, PANEL]];
const SEAMS: [number, number, boolean][] = [
  [-PANEL - TAR, -PANEL, false], [FIELDS[0][1], -GAUGE - HEAD, false], [-GAUGE - HEAD, -GAUGE + HEAD, true], [-GAUGE + HEAD, FIELDS[1][0], false],
  [FIELDS[1][1], GAUGE - HEAD, false], [GAUGE - HEAD, GAUGE + HEAD, true], [GAUGE + HEAD, FIELDS[2][0], false], [PANEL, PANEL + TAR, false],
];

function lanes(st: Street) {
  const out: number[] = [];
  if (st.e.oneway) for (let i = 0; i < st.nF; i++) out.push(st.mid + (i + 0.5 - st.nF / 2) * st.laneW);
  else { for (let i = 0; i < st.nF; i++) out.push(laneAt(st, 1, i)); for (let i = 0; i < st.nB; i++) out.push(laneAt(st, -1, i)); }
  return out.length ? out : [0];
}

const split = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

export function crossing(M: Model, o: Sink, t: Track, p: Span, shine: number) {
  const g = o.world.g, len = p.s1 - p.s0, A = mkAt(), seed = t.seed + Math.round(p.s0);
  if (len < 0.3) return;
  const road = p.kind === 'road', old = t.look.grade === 'dead', fine = o.near;
  const N = Math.ceil(len / 0.5), F = Array.from({ length: N + 1 }, (_, i) => {
    t.at(p.s0 + (len * i) / N, A);
    return { x: A.x, z: A.z, rx: A.rx, rz: A.rz, up: Math.max(rise(M, A.x, A.z), rise(M, A.x + A.rx * GAUGE, A.z + A.rz * GAUGE), rise(M, A.x - A.rx * GAUGE, A.z - A.rz * GAUGE)) };
  });
  const at = (s: number, u: number) => {
    const q = clamp(((s - p.s0) / len) * N, 0, N - 1e-6), i = Math.floor(q), f = q - i, a = F[i], b = F[i + 1];
    const x = lerp(a.x + a.rx * u, b.x + b.rx * u, f), z = lerp(a.z + a.rz * u, b.z + b.rz * u, f);
    return [x, M.t.at(x, z) + lerp(a.up, b.up, f) + FLUSH, z];
  };
  const shade = (c: C3) => { g.c = [clamp(c[0] * 128, 0, 255), clamp(c[1] * 128, 0, 255), clamp(c[2] * 128, 0, 255)]; };
  const sheet = (ss: number[], us: number[], tone: (s: number, u: number, i: number, j: number) => C3, uo = 0, vo = 0, dy = 0) => {
    let prev: number[] = [];
    ss.forEach((s, i) => {
      const row = us.map((u, j) => {
        const [x, y, z] = at(s, u);
        shade(tone(s, u, i, j));
        return g.gv(x, y + dy, z, u + uo, s - p.s0 + vo);
      });
      if (i) for (let j = 0; j < us.length - 1; j++) { g.up(prev[j], prev[j + 1], row[j + 1]); g.up(prev[j], row[j + 1], row[j]); }
      prev = row;
    });
  };

  const layer = old ? L.wood : L.concrete, base = old ? 0.42 : 0.54;
  const SEAM = L.asphalt, rubber: C3 = [0.24, 0.23, 0.22];
  const steel: C3 = shine > 0 ? [0.24 + shine * 0.14, 0.23 + shine * 0.14, 0.225 + shine * 0.14] : [0.3, 0.17, 0.11];
  g.use(layer, 0xffffff, 1, OVER);

  if (o.lod) {
    const ss = split(p.s0, p.s1, Math.max(1, Math.ceil(len / 4)));
    sheet(ss, [-PANEL, PANEL], () => [base * 0.8, base * 0.77, base * 0.73]);
    return;
  }

  const roads = p.roads.map((r) => ({ line: r.st.e.line, lanes: lanes(r.st) }));
  const traffic = new Map<number, number>();
  const wear = (s: number) => {
    const key = Math.round(s * 4);
    let w = traffic.get(key);
    if (w !== undefined) return w;
    w = 0;
    const [x, , z] = at(key / 4, 0);
    for (const r of roads) {
      const off = r.line.project(x, z)[2];
      for (const c of r.lanes) { const d = Math.abs(off - c); w = Math.max(w, 1 - clamp(d / 0.7, 0, 1), 0.7 * (1 - clamp(Math.abs(d - 0.85) / 0.45, 0, 1))); }
    }
    traffic.set(key, w);
    return w;
  };

  const n = Math.max(1, Math.round(len / (old ? 1.6 : road ? 2.44 : 1.6))), cl = len / n;
  const rows = split(p.s0, p.s1, Math.max(n, Math.ceil(len / 0.8)));
  g.use(SEAM, 0xffffff, 1, B_MARK);
  sheet(rows, [-PANEL - TAR, PANEL + TAR], () => [0.5, 0.48, 0.46], 0, 0, -0.004);
  for (const [u0, u1, rail] of SEAMS) {
    g.use(rail ? L.concrete : SEAM, 0xffffff, 1, OVER);
    sheet(rows, [u0, u1], rail ? (s) => { const k = 0.8 + 0.4 * noise(s / 2, u0 * 5, seed); return [steel[0] * k, steel[1] * k, steel[2] * k]; } : () => rubber);
  }

  for (let i = 0; i < n; i++) {
    const a = p.s0 + i * cl, b = a + cl;
    FIELDS.forEach(([u0, u1], j) => {
      const h = hash2(i, j, seed), h2 = hash2(i, j + 7, seed);
      const m = base * (h > 0.93 ? 1.3 : 0.86 + h2 * 0.26) * (j === 1 ? 0.93 : 1);
      g.use(SEAM, 0xffffff, 1, OVER);
      const s0 = a + JOINT, s1 = b - JOINT;
      sheet([a, s0], [u0, u1], () => rubber); sheet([s1, b], [u0, u1], () => rubber);
      g.use(layer, 0xffffff, 1, OVER);
      const rim = fine ? 0.09 : 0, core = split(s0 + rim, s1 - rim, Math.max(1, Math.round(cl / (fine ? 0.45 : 1.2))));
      const ss = fine ? [s0, ...core, s1] : core;
      const across = j === 1 ? (fine ? [-0.5, -0.25, 0, 0.25, 0.5] : [0]) : fine ? [lerp(u0, u1, 0.5)] : [];
      const us = fine ? [u0, u0 + rim * 0.8, ...across, u1 - rim * 0.8, u1] : [u0, ...across, u1];
      sheet(ss, us, (s, u, r, c) => {
        const d = Math.abs(Math.abs(u) - GAUGE), au = Math.abs(u);
        const edge = fine && (r === 0 || r === ss.length - 1 || c === 0 || c === us.length - 1) ? 0.72 : 1;
        const rust = 1 - clamp((d - 0.1) / 0.4, 0, 1), oil = au < 0.4 ? (1 - au / 0.4) * 0.3 : 0;
        const stain = noise(s / 1.3 + h * 9, u / 0.8, seed + j) - 0.5, tyre = road ? wear(s) : 0;
        const k = m * edge * (1 - oil - tyre * 0.32 - rust * 0.25) * (1 + stain * (fine ? 0.65 : 0.25));
        return old ? [k * 0.95, k, k * 1.1] : [k * (1 + rust * 0.06), k * (0.97 - rust * 0.04), k * (0.93 - rust * 0.14)];
      }, h * 17, h2 * 23);
      if (!fine || old) return;
      g.use(SEAM, 0xffffff, 1, OVER);
      for (const q of [0, 1]) {
        const s = lerp(a, b, q ? 0.78 : 0.22), u = (u0 + u1) / 2 + (j === 1 ? (q ? 0.3 : -0.3) : 0);
        sheet([s - 0.035, s + 0.035], [u - 0.025, u + 0.025], () => [0.3, 0.28, 0.26], 0, 0, 0.006);
      }
    });
  }
  if (o.quality !== 'low') approach(M, o, p, at, rows, shade, seed);
}

function approach(M: Model, o: Sink, p: Span, at: (s: number, u: number) => number[], rows: number[], shade: (c: C3) => void, seed: number) {
  const g = o.world.g, inner = PANEL + TAR, W = p.kind === 'road' ? 0.75 : 0.4;
  type Cell = { surf: Surf; c: C3; base: number } | null;
  const paved = (s: number, u: number): Cell => {
    const [x, , z] = at(s, u);
    let q = paving(M, x, z);
    if (!q) return null;
    if (q.prof || q.s.layer === L.dirt || q.s.layer === L.gravel || q.s.layer === L.grass) return null;
    const drive = q.e.cls === 'drive', k = drive ? 0.92 + (hashStr(q.e.road.name ?? q.e.road.id) % 16) / 100 : 1;
    const surf: Surf = q.s.layer === L.pavers ? { layer: L.asphalt, key: 'asphalt', tint: 0xffffff } : q.s;
    return { surf, c: tintBytes(surf.tint, k).map((v) => v / 128), base: drive ? ROAD_Y : pathLift(q) };
  };
  const s0 = rows[0], s1 = rows[rows.length - 1];
  for (const d of [-1, 1]) for (const stretch of stretches(s0, s1, (s) => paved(s, d * (inner + 0.05)))) {
    const { surf, c, base } = stretch.cell, layer = surf.layer === L.sidewalk ? L.concrete : surf.layer;
    const edge = (f: number) => {
      const u = d * (inner + 0.05 + (W - 0.05) * f), has = (s: number) => !!paved(s, u), reach = Math.min(4, (stretch.b - stretch.a) / 2);
      const find = (from: number, dir: number) => {
        let a = from; while (!has(a) && Math.abs(a - from) < reach) a += dir * 0.2;
        if (a === from) return a;
        let b = a - dir * 0.2; for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (has(m)) a = m; else b = m; }
        return a;
      };
      return [find(stretch.a, 1), find(stretch.b, -1)];
    };
    const cols = [[0, 0.006, 0.68], [0.3, 0.003, 0.78], [1, -0.003, 0.95]].map(([f, dy, k]) => ({ f, dy, k, e: edge(f) }));
    g.use(layer, 0xffffff, 1, B_MARK);
    const m = Math.max(1, Math.ceil((stretch.b - stretch.a) / 1));
    let prev: number[] = [];
    for (let i = 0; i <= m; i++) {
      const mid = lerp(stretch.a, stretch.b, i / m), w = W * (0.85 + 0.2 * noise(mid / 1.7, d * 3, seed));
      const cur = cols.map(({ f, dy, k, e }) => {
        const [x, y, z] = at(lerp(e[0], e[1], i / m), d * (inner + w * f));
        shade([c[0] * k, c[1] * k, c[2] * k]);
        return g.gv(x, y - FLUSH + base + dy, z);
      });
      if (i) for (let j = 0; j < 2; j++) { g.up(prev[j], prev[j + 1], cur[j + 1]); g.up(prev[j], cur[j + 1], cur[j]); }
      prev = cur;
    }
  }
}

function stretches<T>(s0: number, s1: number, at: (s: number) => T | null) {
  const out: { a: number; b: number; cell: T }[] = [], n = Math.ceil((s1 - s0) / 0.4);
  let from = NaN, cell: T | null = null, last = s0;
  const edge = (inn: number, off: number) => { for (let i = 0; i < 4; i++) { const m = (inn + off) / 2; if (at(m)) inn = m; else off = m; } return inn; };
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n), c = at(s);
    if (c && !cell) { from = i ? edge(s, last) : s; cell = c; }
    if (cell && (!c || i === n)) { const b = c ? s : edge(last, s); if (b - from > 0.8) out.push({ a: from, b, cell }); cell = null; }
    last = s;
  }
  return out;
}
