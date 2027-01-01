import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { clearBays } from '../fixes/clearance.ts';
import { windowFloor } from '../fixes/side-gaps.ts';
import { ALL, B, L, Pen, R, T as TOP } from '../realism/facades-mesh.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Detail, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xd9d0c0 };
const CAP: Surf = { s: SURF.seam, c: 0x7ea394 };
const RIB: Surf = { s: SURF.metal, c: 0x587a6d };
const ALU: Surf = { s: SURF.metal, c: 0xb3ab9d };
const SLATE: Surf = { s: SURF.dressed, c: 0x8d9a98 };
const COPING: Surf = { s: SURF.dressed, c: shade(STONE.c, 1.04) };
const STEEL: Surf = { s: SURF.metal, c: 0xa4a6a8 };

const OX = -1039.4, OZ = -1060.3, N = Math.hypot(33.9, 12.5), UX = 33.9 / N, UZ = 12.5 / N;
const G = (u: number, v: number): XZ => [OX + u * UX - v * UZ, OZ + u * UZ + v * UX];
const G3 = (u: number, y: number, v: number): P3 => { const p = G(u, v); return [p[0], y, p[1]]; };
const BAND = 0.6, T = 0.18;

const pen = new Pen();
let chamfer = false;
const Q4: P3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
function put(i: number, e: Edge, s: number, y: number, o: number) { const p = Q4[i]; p[0] = e.a[0] + e.tx * s + e.nx * o; p[1] = y; p[2] = e.a[1] + e.tz * s + e.nz * o; }

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, sides = ALL) {
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
  const m = k.m;
  if (k.lod) { m.wall(e, s0, s1, y0, y1, s0, y0, k.lod === 2 ? d + 0.06 : d); return; }
  if (sides === ALL) { m.relief(e, s0, s1, y0, y1, d); return; }
  if (chamfer) { pen.on(m, e).block(s0, s1, y0, y1, 0, d, Math.min(0.02, d * 0.25, Math.min(s1 - s0, y1 - y0) * 0.12), 1, sides); return; }
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  if (sides & TOP) { put(0, e, s0, y1, d); put(1, e, s1, y1, d); put(2, e, s1, y1, 0); put(3, e, s0, y1, 0); m.face(Q4); }
  if (sides & B) { put(0, e, s0, y0, 0); put(1, e, s1, y0, 0); put(2, e, s1, y0, d); put(3, e, s0, y0, d); m.face(Q4); }
  if (sides & L) { put(0, e, s0, y0, 0); put(1, e, s0, y0, d); put(2, e, s0, y1, d); put(3, e, s0, y1, 0); m.face(Q4); }
  if (sides & R) { put(0, e, s1, y0, d); put(1, e, s1, y0, 0); put(2, e, s1, y1, 0); put(3, e, s1, y1, d); m.face(Q4); }
}
function strip(m: MeshBuf, a: P3, b: P3, w: number, nx: number, nz: number, both = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  let ux = dy * nz, uy = dz * nx - dx * nz, uz = -dy * nx;
  const l = (Math.hypot(ux, uy, uz) || 1) / (w / 2); ux /= l; uy /= l; uz /= l;
  const p: P3[] = [[a[0] - ux, a[1] - uy, a[2] - uz], [a[0] + ux, a[1] + uy, a[2] + uz], [b[0] + ux, b[1] + uy, b[2] + uz], [b[0] - ux, b[1] - uy, b[2] - uz]];
  m.faceTo(p, nx, 0, nz);
  if (both) m.faceTo(p, -nx, 0, -nz);
}
function gbox(k: MassSite, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, open = 0) {
  const c = G((u0 + u1) / 2, (v0 + v1) / 2);
  k.m.box(c[0], y0, c[1], u1 - u0, y1 - y0, v1 - v0, UX, UZ, open);
}

function coping(k: MassSite, e: Edge, s0: number, s1: number) {
  const y = k.top;
  block(k, e, s0, s1, y - 0.16, y + 0.03, 0.06);
  if (k.lod === 2) return;
  const n = Math.max(1, Math.round((s1 - s0) / 2.1));
  for (let i = 0; i < n; i++) {
    const c = s0 + ((i + 0.5) * (s1 - s0)) / n;
    if (k.lod === 0) { block(k, e, c - 0.13, c + 0.13, y - 0.42, y - 0.16, 0.05, L | R | B); continue; }
    const v = (s: number, h: number) => k.m.v(e.a[0] + e.tx * s + e.nx * 0.05, h, e.a[1] + e.tz * s + e.nz * 0.05, e.nx, 0, e.nz, s, h);
    k.m.tri(v(c - 0.2, y - 0.16), v(c, y - 0.46), v(c + 0.2, y - 0.16));
  }
}

function row(k: MassSite, e: Edge, s0: number, s1: number, y0: number, win: Win, cs: number[], street: boolean) {
  const y1 = y0 + win.h, band = y0 + win.h * BAND, j = 0.2, hw = win.w / 2;
  let s = s0;
  if (k.lod === 2 || (k.lod === 1 && !street)) {
    if (street) block(k, e, s0, s1, band, band + T + 0.04, 0.04);
    return;
  }
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i] - hw, b = cs[i] + hw;
    if (k.lod === 1) {
      block(k, e, s, a - j, band, band + T, 0.05);
      arch(k.m, e, a, b, band, y1, j, 0.24, 0.05);
      block(k, e, a - 0.08, b + 0.08, y0 - 0.18, y0, 0.09);
    } else {
      block(k, e, s, a - j, band, band + T, 0.04, (i ? 0 : L) | B | TOP);
      block(k, e, a - j, a, band, y1, 0.05, L | R | B);
      block(k, e, b, b + j, band, y1, 0.05, L | R | B);
      block(k, e, a - j, b + j, y1, y1 + 0.24, 0.06);
      block(k, e, a - 0.08, b + 0.08, y0 - 0.18, y0, 0.09);
    }
    s = b + j;
  }
  block(k, e, s, s1, band, band + T, 0.04, (cs.length ? 0 : L) | R | B | TOP);
}
function arch(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, j: number, h: number, o: number) {
  const v = (s: number, y: number) => m.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, s, y);
  const i = v(a - j, y0);
  v(a, y0); v(a, y1); v(a - j, y1 + h); v(b + j, y1 + h); v(b, y1); v(b + j, y0); v(b, y0);
  m.q(i, i + 1, i + 2, i + 3); m.q(i + 2, i + 5, i + 4, i + 3); m.q(i + 7, i + 6, i + 4, i + 5);
}

interface Span { e: Edge; s0: number; s1: number; street: boolean; rows: { y: number; win: Win; cs: number[] }[] }
const spans = new WeakMap<Detail, Span[]>();
function layoutOf(k: MassSite): Span[] {
  const had = spans.get(k.detail);
  if (had) return had;
  const q = k.mass, list: Span[] = [];
  for (const w of k.detail.walls) {
    const e = w.e, st = w.style, ids = k.detail.ids.get(st);
    const street = e.nx > 0.5 || e.nz > 0.5;
    const cuts = (w.fit?.cuts ?? []).filter((c) => !c.coat || c.blank);
    for (const r of w.runs) {
      if (r.hide >= q.y1 - 0.3 || r.s1 - r.s0 < 0.5) continue;
      const over = windowFloor(r);
      const centres = (win: Win, bay: number, margin: number, force: number, on: boolean, y: number) => {
        if (!on || !win.mode || over > y) return [];
        const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force), out: number[] = [];
        const f0 = y - win.sill, cut = new Array<number>(n).fill(f0);
        const gone = n ? clearBays(k.model, e, cut, undefined, a, bw, f0, f0 + win.floorH, win.floorH, win) : undefined;
        for (let i = 0; i < n; i++) {
          if (cut[i] > f0 + 0.05 || gone?.[i]) continue;
          const c = a + (i + 0.5) * bw;
          if (!cuts.some((h) => h.s0 < c + win.w / 2 && h.s1 > c - win.w / 2 && h.y0 < y + win.h && h.y1 > y)) out.push(c);
        }
        return out;
      };
      const rows: Span['rows'] = [];
      for (let f = 0; f < st.floors; f++) {
        const y = q.y0 + f * st.floorH + st.win.sill;
        if (y >= r.hide) rows.push({ y, win: st.win, cs: centres(st.win, st.bay, st.margin, forced(w, r), !!ids?.[0], y) });
      }
      if (st.top) {
        const z = st.top, y = q.y0 + st.floors * st.floorH + z.win.sill;
        if (y >= r.hide) rows.push({ y, win: z.win, cs: centres(z.win, z.bay, zoneMargin(st, z), forced(w, r, z), !!ids?.[2], y) });
      }
      list.push({ e, s0: r.s0, s1: r.s1, street, rows });
    }
  }
  spans.set(k.detail, list);
  return list;
}

function walls(k: MassSite) {
  k.m.paint(STONE);
  const list = layoutOf(k);
  for (let i = 0; i < list.length; i++) {
    const { e, s0, s1, street, rows } = list[i];
    if (k.lod === 2) {
      if (!street) continue;
      let z = i;
      while (list[z + 1]?.e === e && list[z + 1].s0 - list[z].s1 < 4 && list[z + 1].rows.length === rows.length) z++;
      const end = list[z].s1;
      for (const r of rows) row(k, e, s0, end, r.y, r.win, r.cs, street);
      coping(k, e, s0, end);
      i = z;
      continue;
    }
    if (k.lod === 1 && !street) continue;
    for (const r of rows) row(k, e, s0, s1, r.y, r.win, r.cs, street);
    if (street) coping(k, e, s0, s1);
  }
}

function tower(k: MassSite) {
  const m = k.m, base = k.model.base, lower = base + 1.25 + 1.55 * BAND, mid = lower + 3.9, high = base + 9.25 + 1.35 * BAND;
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len;
    const holes = (w.fit?.panels ?? []).filter((p) => p.depth < -0.1).sort((p, q) => q.y1 - p.y1);
    m.paint(STONE);
    const p = holes[0];
    if (p) {
      const j = 0.45, a = p.s0, b = p.s1, foot = Math.max(p.y0, high);
      block(k, e, a - j, a, foot, p.y1, 0.07);
      block(k, e, b, b + j, foot, p.y1, 0.07);
      block(k, e, a - j, b + j, p.y1, p.y1 + 0.5, 0.08);
      if (k.lod === 0) m.ebox(e, a, b, p.y1 - 0.06, p.y1 - 0.01, p.depth, -0.01);
      for (const y of [lower, mid, high]) for (const r of w.runs) {
        if (y < r.hide) continue;
        const open = holes.some((h) => h.y0 < y + T && h.y1 > y);
        if (!open) { block(k, e, r.s0, r.s1, y, y + T, 0.04); continue; }
        const ext = y === high ? j : 0;
        block(k, e, r.s0, a - ext, y, y + T, 0.04);
        block(k, e, b + ext, r.s1, y, y + T, 0.04);
      }
      const door = holes.find((h) => h.y0 <= base + 0.1);
      if (door) { entrance(k, e, door.s0, door.s1, door.depth, door.y1); m.paint(STONE); }
    } else if (k.lod < 2) {
      for (const r of w.runs) for (const y of [lower, mid, high]) if (y > r.hide) block(k, e, r.s0, r.s1, y, y + T, 0.04);
    }
    coping(k, e, 0, L);
  }
  cap(k);
}

function entrance(k: MassSite, e: Edge, a: number, b: number, depth: number, ceil: number) {
  const m = k.m, base = k.model.base, d = k.doors[0];
  const g = d ? d.ground + d.rise : base, head = d ? g + d.h : base + 2.6, dw = d ? d.w / 2 : 1, c = d ? d.s : (a + b) / 2;
  const o = depth + 0.08, top = Math.max(head + 0.75, ceil + 0.1);
  const win = k.detail.style.win;
  for (const [s0, s1] of [[a, c - dw], [c + dw, b]]) {
    if (s1 - s0 < 0.3) continue;
    k.pane(e, s0, s1, g, head, o, win, MODE.punched);
    if (k.lod === 0) m.paint(ALU).ebox(e, s0, s1, g + 0.75, g + 0.81, o, o + 0.03);
  }
  m.paint(ALU);
  if (k.lod === 0) {
    m.ebox(e, c - dw - 0.07, c - dw, g, head, depth, o + 0.06);
    m.ebox(e, c + dw, c + dw + 0.07, g, head, depth, o + 0.06);
  }
  m.paint(STONE);
  if (k.lod === 2) m.wall(e, a, b, head, top, a, head, -0.3); else m.ebox(e, a, b, head, top, depth, -0.3, k.lod ? 2 : 0);
  if (k.lod === 0) k.signs.push({ text: 'CHAMPAIGN POLICE', p: at(e, (a + b) / 2, (head + top) / 2, -0.28), nx: e.nx, nz: e.nz, w: b - a - 0.2, h: 0.55, fg: 0x7d7262, bg: STONE.c, serif: true, lit: false });
}

function cap(k: MassSite) {
  const m = k.m, base = k.mass.y1 - 13.0, cu = 45.17, cv = 11.48;
  const ring = (h: number, y: number): P3[] => [G3(cu - h, y, cv - h), G3(cu + h, y, cv - h), G3(cu + h, y, cv + h), G3(cu - h, y, cv + h)];
  const y0 = base + 13.0, y1 = base + 13.95, y2 = base + 14.45, y3 = base + 16.9, h0 = 3.05, h1 = 2.75;
  m.paint(CAP);
  gbox(k, cu - h0, cu + h0, cv - h0, cv + h0, y0, y1, 1);
  gbox(k, cu - h1, cu + h1, cv - h1, cv + h1, y1, y2, 3);
  const R = ring(h1, y2), apex = G3(cu, y3, cv), mid = G3(cu, y2, cv);
  const lerp = (A: P3, B: P3, t: number): P3 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
  for (let i = 0; i < 4; i++) {
    const A = R[i], B = R[(i + 1) % 4], nx = (A[0] + B[0]) / 2 - mid[0], nz = (A[2] + B[2]) / 2 - mid[2];
    m.paint(CAP).faceTo([A, B, apex], nx, 1, nz);
    if (k.lod === 2) continue;
    m.paint(RIB);
    if (k.lod === 1) {
      const hx = A[0] - mid[0], hz = A[2] - mid[2], hl = Math.hypot(hx, hz) / 0.07;
      strip(m, [A[0] + hx / hl, A[1], A[2] + hz / hl], [apex[0] + hx / hl, apex[1], apex[2] + hz / hl], 0.14, hx, hz);
      const l = Math.hypot(nx, nz) / 0.04, ux = ((B[0] - A[0]) / (2 * h1)) * 0.09, uz = ((B[2] - A[2]) / (2 * h1)) * 0.09;
      for (let q = 1; q < 6; q++) {
        const t = q / 6, P = lerp(A, B, t), E = lerp(t < 0.5 ? A : B, apex, 1 - Math.abs(t - 0.5) * 2), ox = nx / l, oz = nz / l;
        m.faceTo([[P[0] - ux + ox, P[1] + 0.04, P[2] - uz + oz], [P[0] + ux + ox, P[1] + 0.04, P[2] + uz + oz], [E[0] + ox, E[1] + 0.04, E[2] + oz]], nx, 1, nz);
        for (const [h, lo, hi] of [[h1, y1, y2], [h0, y0, y1]]) {
          const D = ring(h + 0.02, lo), c = lerp(D[i], D[(i + 1) % 4], t);
          m.faceTo([[c[0] - ux, lo, c[2] - uz], [c[0] + ux, lo, c[2] + uz], [c[0], hi, c[2]]], nx, 0, nz);
        }
      }
      continue;
    }
    m.beam(A, apex, 0.1);
    const n = 10, l = Math.hypot(nx, nz), ox = (nx / l) * 0.03, oz = (nz / l) * 0.03;
    const off = (P: P3): P3 => [P[0] + ox, P[1] + 0.03, P[2] + oz];
    const side = (h: number, lo: number, hi: number, t: number) => {
      const D = ring(h, lo), f = edgeAB([D[i][0], D[i][2]], [D[(i + 1) % 4][0], D[(i + 1) % 4][2]]);
      const g = f.nx * nx + f.nz * nz > 0 ? f : edgeAB(f.b, f.a), s = g.len * t;
      m.wall(g, s - 0.035, s + 0.035, lo, hi, 0, 0, 0.02);
    };
    for (let q = 1; q < n; q++) {
      const t = q / n, f = 1 - Math.abs(t - 0.5) * 2, E = t < 0.5 ? A : B, dw = 0.035 / (2 * h1);
      const Q = lerp(E, apex, f);
      m.faceTo([off(lerp(A, B, t - dw)), off(lerp(A, B, t + dw)), off([Q[0] + (B[0] - A[0]) * dw, Q[1], Q[2] + (B[2] - A[2]) * dw]), off([Q[0] - (B[0] - A[0]) * dw, Q[1], Q[2] - (B[2] - A[2]) * dw])], nx, 1, nz);
      side(h1, y1, y2, t);
      side(h0, y0, y1, t);
    }
  }
}

const MX = -996.6, MZ = -996.2;
const MON = edgeAB([MX - 0.6, MZ + 0.8], [MX + 0.6, MZ - 0.8]);
function monument(k: MassSite) {
  const m = k.m, e = MON, c = e.len / 2, g = k.groundY(MX, MZ), half = 3.2;
  const bow = (s: number) => -0.45 * (1 - (s / half) ** 2);
  const n = k.col || k.lod === 2 ? 3 : 8;
  const seg = (i: number) => {
    const s0 = -half + (2 * half * i) / n, s1 = -half + (2 * half * (i + 1)) / n;
    return edgeAB(pt2(e, c + s0, bow(s0)), pt2(e, c + s1, bow(s1)));
  };
  m.paint(STONE);
  if (!k.col && k.lod) { monumentAfar(k, g); return; }
  for (let i = 0; i < n; i++) { const f = seg(i); m.ebox(f, -0.03, f.len + 0.03, g - 0.5, g + 0.7, -0.25, 0.25, k.col ? 1 : 3); }
  for (const s of [c - half - 0.35, c + half + 0.35]) m.ebox(e, s - 0.42, s + 0.42, g - 0.5, g + 1.15, -0.42, 0.42, 1);
  if (k.col) return;
  m.paint(COPING);
  for (let i = 0; i < n; i++) { const f = seg(i); m.ebox(f, -0.03, f.len + 0.03, g + 0.7, g + 0.85, -0.32, 0.32); }
  m.paint(STONE);
  for (const s of [c - half - 0.35, c + half + 0.35]) {
    const p = at(e, s, g, 0);
    m.ebox(e, s - 0.34, s + 0.34, g + 1.15, g + 1.27, -0.34, 0.34, 1);
    m.ebox(e, s - 0.24, s + 0.24, g + 1.27, g + 1.37, -0.24, 0.24, 1);
    const q = 12, R = 0.27, steps = 6;
    for (let i = 0; i < steps; i++) {
      const a0 = -1.2 + (2.7 * i) / steps, a1 = -1.2 + (2.7 * (i + 1)) / steps;
      m.cyl(p[0], g + 1.6 + R * Math.sin(a0), p[2], R * Math.cos(a0), R * Math.cos(a1), R * (Math.sin(a1) - Math.sin(a0)), q, i === steps - 1);
    }
  }
  m.paint(STONE).ebox(e, c - 2.3, c + 2.3, g - 0.5, g + 1.0, -1.6, -1.2, 1);
  m.paint(SLATE).ebox(e, c - 2.2, c + 2.2, g + 1.0, g + 1.8, -1.5, -1.3);
  k.signs.push({ text: 'CHAMPAIGN POLICE', p: at(e, c, g + 1.4, -1.28), nx: e.nx, nz: e.nz, w: 4.2, h: 0.6, fg: 0xe6dcc0, bg: SLATE.c, serif: true, lit: false });
}

function monumentAfar(k: MassSite, g: number) {
  const m = k.m, e = MON, c = e.len / 2, half = 3.2, mid = k.lod === 1;
  const n = mid ? 4 : 1, top = g + 0.85, o = 0.28;
  const P = (i: number, y: number, d: number): P3 => { const s = -half + (2 * half * i) / n; return at(e, c + s, y, d - 0.45 * (1 - (s / half) ** 2) - (mid ? 0 : 0.25)); };
  for (let i = 0; i < n; i++) {
    m.paint(STONE).faceTo([P(i, g - 0.5, o), P(i + 1, g - 0.5, o), P(i + 1, top, o), P(i, top, o)], e.nx, 0, e.nz);
    m.faceTo([P(i, g - 0.5, -o), P(i + 1, g - 0.5, -o), P(i + 1, top, -o), P(i, top, -o)], -e.nx, 0, -e.nz);
    if (mid) m.paint(COPING).faceTo([P(i, top, o), P(i + 1, top, o), P(i + 1, top, -o), P(i, top, -o)], 0, 1, 0);
  }
  m.paint(STONE);
  for (const s of [c - half - 0.35, c + half + 0.35]) {
    m.ebox(e, s - 0.42, s + 0.42, g - 0.5, g + (mid ? 1.2 : 1.8), -0.42, 0.42, mid ? 1 : 3);
    if (!mid) continue;
    const p = at(e, s, g, 0);
    m.cyl(p[0], g + 1.2, p[2], 0.2, 0.28, 0.4, 5, false);
    m.cyl(p[0], g + 1.6, p[2], 0.28, 0, 0.3, 5, false);
  }
  m.ebox(e, c - 2.3, c + 2.3, g + 0.5, g + 1.0, -1.6, -1.2, mid ? 1 : 3);
  m.paint(SLATE).ebox(e, c - 2.2, c + 2.2, g + 1.0, g + 1.8, -1.5, -1.3, mid ? 1 : 3);
}

const TX = -1041.5, TZ = -1064.5;
function mast(k: MassSite) {
  const m = k.m, y0 = k.groundY(TX, TZ), H = 48, n = k.lod === 0 ? 20 : 10;
  if (k.col) { m.box(TX, y0 - 0.5, TZ, 2.4, 3.5, 2.4); return; }
  const leg = (i: number, t: number): P3 => { const r = 1.6 - 1.2 * t, a = (i * Math.PI * 2) / 3; return [TX + Math.cos(a) * r, y0 + H * t, TZ + Math.sin(a) * r]; };
  if (k.lod < 2) m.paint({ s: SURF.concrete, c: 0xa8a59e }).box(TX, y0 - 0.5, TZ, 3.6, 0.8, 3.6, UX, UZ, 1);
  m.paint(STEEL);
  const tip0: P3 = [TX, y0 + H - 0.5, TZ], tip1: P3 = [TX, y0 + H + 5, TZ];
  if (k.lod) {
    const cross = (a: P3, b: P3, w: number) => { strip(m, a, b, w, 1, 0, true); strip(m, a, b, w, 0, 1, true); };
    if (k.lod === 2) {
      for (let i = 0; i < 3; i++) { const a = leg(i, 0); strip(m, a, leg(i, 1), 0.3, a[0] - TX, a[2] - TZ, true); }
      strip(m, tip0, tip1, 0.2, 1, 0, true);
      return;
    }
    for (let i = 0; i < 3; i++) cross(leg(i, 0), leg(i, 1), 0.28);
    for (let q = 0; q < n; q++) for (let i = 0; i < 3; i++) {
      const a = leg(i, q / n), b = leg(i + 1, (q + 1) / n), f = q % 2 ? -1 : 1;
      strip(m, a, b, 0.12, f * ((a[0] + b[0]) / 2 - TX), f * ((a[2] + b[2]) / 2 - TZ));
    }
    strip(m, tip0, tip1, 0.16, 1, 0, true); strip(m, tip0, tip1, 0.16, 0, 1, true);
    return;
  }
  for (let i = 0; i < 3; i++) m.beam(leg(i, 0), leg(i, 1), 0.14);
  for (let q = 0; q < n; q++) for (let i = 0; i < 3; i++) {
    m.beam(leg(i, q / n), leg(i + 1, (q + 1) / n), 0.07);
    m.beam(leg(i, (q + 1) / n), leg(i + 1, (q + 1) / n), 0.07);
  }
  m.beam(tip0, tip1, 0.12);
}

function plainUnits(k: MassSite) {
  const m = k.m, n = (k.detail.elements ?? []).reduce((t, el) => t + (el.kind === 'hvac' ? el.count ?? 1 : 0), 0);
  const V = 76, I = 120, v0 = m.nv - n * V, i0 = m.ni - n * I;
  if (!n || v0 < 0 || i0 < 0 || m.facade) return;
  const f = m.f, { ux, uz } = k.detail.roof.box;
  const units: number[][] = [];
  for (let u = 0; u < n; u++) {
    const v = v0 + u * V;
    if (f[v * 10 + 9] !== -7101 || f[(v + 20) * 10 + 9] !== -7103 || f[(v + 68) * 10 + 9] !== -7104 || Math.min(m.idx[i0 + u * I], m.idx[i0 + u * I + 1], m.idx[i0 + u * I + 2]) !== v) return;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = v * 10; i < (v + 68) * 10; i += 10) {
      const a = f[i] * ux + f[i + 2] * uz, b = f[i + 2] * ux - f[i] * uz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]);
    }
    const c = (v + 16) * 4;
    units.push([(a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, y0, y1, (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2]]);
  }
  m.nv = v0; m.ni = i0;
  for (const [a, b, sa, sb, y0, y1, c] of units) m.paint({ c: shade(c, 0.93), s: SURF.plain }, -7101).box(a * ux - b * uz, y0, a * uz + b * ux, sa, y1 - y0, sb, ux, uz, 1);
  m.style = 0;
}

export default {
  id: 'osm:way/245340104',
  keepCorrections: true,
  draw(k) {
    chamfer = false;
    const e = k.detail.walls[0]?.e, m = k.m;
    if (k.lod === 0 && m.facade?.whole && e) {
      const nv = m.nv, ni = m.ni;
      m.paint(STONE); chamfer = m.facade.relief(m, e, 0, 1, 0, 1, 0.05); m.nv = nv; m.ni = ni;
    }
    if (k.mass.part === 3) { tower(k); return; }
    if (k.lod === 1) plainUnits(k);
    walls(k);
    if (k.mass.part === 2) monument(k);
    if (k.mass.part === 0) mast(k);
  },
  collide(k) {
    if (k.mass.part === 2) monument(k);
    if (k.mass.part === 0) mast(k);
  },
} satisfies Site;
