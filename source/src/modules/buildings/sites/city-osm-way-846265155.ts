
import { MODE, SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const SILVER = paint(0xc2c8cf), SILVER2 = paint(0xa9b0b8), LIP = paint(0x979ea6), JOINT = paint(0x9aa1a9), SOFFIT = paint(0xb9bec4);
const RAIL = paint(0xe9ecee), MULLION = paint(0x4c5458), PALE = paint(0xb4bcc0), FRAME = paint(0xdfe2e3), DARKFRAME = paint(0x3f4447);
const STONE = paint(0xdedbd3), COPING = paint(0xe6e6e2), CONCRETE = paint(0xaaa79f, SURF.concrete), DOOR = paint(0x6b4a3c);
const RED = paint(0xe8001c, SURF.lamp), REDSIDE = paint(0xa3142a), WHITE = paint(0xffffff), GLOW = paint(0xfff0d6, SURF.lamp);
const BACK = paint(0x5d7680);

const CELL = 160, TALL = 22, SILL = 0.45, HEAD = 9.35, CROWN = 11.25, OUT = 0.75;
const LOBBY_RAILS = [1.45, 2.5, 3.6, 4.7, 5.85, 7.0, 8.15];
const COURT_RAILS: [number, number][] = [[2.5, 0.1], [4.6, 0.24], [6.95, 0.1]];
const LAMP_SEED = 387, LAMP_U = 0.73, LAMP_V = 0.82;
const LIT = [791, 1010, 1261, 1433, 1748, 1891];

const GLYPHS: Record<string, [number, number[], number[], number[]]> = {
  'C': [105, [42,18,30,33,27,57,34,76,41,82,56,85,72,81,81,69,100,74,92,88,79,97,62,101,46,101,31,97,14,83,8,68,6,41,11,25,19,12,31,3,47,-1,63,-1,79,3,92,12,101,27,83,34,70,18,56,15], [6,7,8,6,8,9,6,9,10,6,10,11,6,11,12,6,12,13,13,14,15,13,15,16,13,16,17,13,17,18,18,19,20,18,20,21,18,21,22,18,22,23,23,24,25,23,25,26,23,26,27,5,6,13,18,23,27,18,27,0,18,0,1,18,1,2,4,5,13,13,18,2,13,2,3,13,3,4], [28]],
  'a': [81, [45,4,53,14,57,4,61,0,82,1,82,12,75,12,72,16,70,60,66,68,56,76,41,78,26,76,15,70,9,60,8,55,29,54,32,63,40,65,46,64,50,58,51,47,19,44,9,37,6,30,5,18,8,7,16,1,28,-1,50,24,44,16,36,13,28,15,25,23,28,32,34,35,51,36], [25,33,34,32,33,25,32,25,26,32,26,27,32,27,28,32,28,0,1,2,3,1,3,4,4,5,6,4,6,7,7,8,9,7,9,10,7,10,11,11,12,13,11,13,14,11,14,15,15,16,17,21,22,23,21,23,24,21,24,25,21,25,34,21,34,35,21,35,36,31,32,0,31,0,1,1,4,7,11,15,17,11,17,18,11,18,19,11,19,20,30,31,1,30,1,7,7,11,20,7,20,21,7,21,36,7,36,29,7,29,30], [29,37]],
  'e': [81, [59,2,71,12,75,19,56,21,50,13,37,13,29,20,27,35,76,35,74,50,67,67,54,76,42,78,29,77,15,68,9,58,6,39,9,19,15,9,24,2,42,-1,52,61,57,47,27,47,31,61,42,66], [16,23,24,22,23,16,16,17,18,16,18,19,16,19,20,20,0,1,20,1,2,20,2,3,20,3,4,20,4,5,20,5,6,7,8,9,9,10,11,9,11,12,9,12,13,13,14,15,13,15,16,13,16,24,13,24,25,13,25,21,16,20,6,16,6,7,9,13,21,9,21,22,22,16,7,22,7,9], [21,26]],
  'l': [40, [30,0,30,105,10,105,10,0], [2,3,0,2,0,1], [4]],
  'r': [57, [30,0,32,50,40,61,54,61,54,77,39,76,30,60,29,77,10,77,10,0], [8,9,0,8,0,1,2,3,4,2,4,5,2,5,6,6,7,8,6,8,1,6,1,2], [10]],
};

function letters(m: MeshBuf, e: Edge, text: string, s: number, y: number, cap: number, o: number, depth: number, fit = 1e9, track = 0.04) {
  const adv = (ch: string) => (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) + track;
  let w = -track;
  for (const ch of text) w += adv(ch);
  const k = Math.min(cap, fit / w);
  let x = s - (w * k) / 2;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) {
      const [, P, T, E] = g, n = P.length / 2, i0 = m.nv;
      for (let i = 0; i < n; i++) {
        const u = x + (P[2 * i] / 100) * k, v = y + (P[2 * i + 1] / 100) * k;
        m.v(e.a[0] + e.tx * u + e.nx * o, v, e.a[1] + e.tz * u + e.nz * o, e.nx, 0, e.nz, u, v);
      }
      for (let i = 0; i < T.length; i += 3) m.tri(i0 + T[i], i0 + T[i + 1], i0 + T[i + 2]);
      if (depth > 0) {
        let a = 0;
        for (const b of E) {
          for (let i = a; i < b; i++) {
            const j = i + 1 < b ? i + 1 : a;
            const u0 = x + (P[2 * i] / 100) * k, v0 = y + (P[2 * i + 1] / 100) * k, u1 = x + (P[2 * j] / 100) * k, v1 = y + (P[2 * j + 1] / 100) * k;
            const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = dv / l, nv = -du / l;
            const nx = e.tx * nu, nz = e.tz * nu, q = m.nv;
            for (const [u, v, d] of [[u0, v0, o - depth], [u1, v1, o - depth], [u1, v1, o], [u0, v0, o]]) m.v(e.a[0] + e.tx * u + e.nx * d, v, e.a[1] + e.tz * u + e.nz * d, nx, nv, nz, u, v);
            m.q(q, q + 1, q + 2, q + 3);
          }
          a = b;
        }
      }
    }
    x += adv(ch) * k;
  }
}


const win = (k: MassSite, o: Partial<Win>): Win => ({
  ...k.model.detail![0].style.win, mode: MODE.ribbon, floorH: 10, w: 8, h: 9, sill: 0.4, recess: 0.02, cols: 1, rows: 1, trimBits: 0,
  frame: 0x4c5458, frameW: 0.02, lit: 1.6, band: 0, glass: 0x5f7c86, group: 1, lift: 0, uneven: 0, slab: undefined, deep: undefined, splay: undefined, ...o,
});

interface Node { p: XZ; n: XZ; k: number; s: number }
const off = (q: Node, y: number, o: number): P3 => [q.p[0] + q.n[0] * q.k * o, y, q.p[1] + q.n[1] * q.k * o];

interface Seg { w: Wall; a: Node; b: Node; soft0: boolean; soft1: boolean }

function outline(walls: Wall[]): Seg[] {
  const ws = walls.filter((w) => !w.ring), N = ws.length;
  const joint = (i: number) => {
    const a = ws[(i + N - 1) % N].e, b = ws[i % N].e, x = a.nx + b.nx, z = a.nz + b.nz, l = Math.hypot(x, z) || 1;
    const n: XZ = [x / l, z / l];
    return { n, k: 1 / Math.max(0.5, n[0] * b.nx + n[1] * b.nz), soft: a.nx * b.nx + a.nz * b.nz > 0.9 };
  };
  let s = 0;
  return ws.map((w, i) => {
    const j0 = joint(i), j1 = joint(i + 1), s0 = s;
    s += w.e.len;
    return { w, a: { p: w.e.a, n: j0.n, k: j0.k, s: s0 }, b: { p: w.e.b, n: j1.n, k: j1.k, s }, soft0: j0.soft, soft1: j1.soft };
  });
}

function vert(m: MeshBuf, g: Seg, t: number, y: number, o: number, u: number, v: number) {
  const e = g.w.e, A = off(g.a, y, o), B = off(g.b, y, o), flat = m.style > 0;
  const n0: XZ = g.soft0 && !flat ? g.a.n : [e.nx, e.nz], n1: XZ = g.soft1 && !flat ? g.b.n : [e.nx, e.nz];
  const nx = n0[0] + (n1[0] - n0[0]) * t, nz = n0[1] + (n1[1] - n0[1]) * t, l = Math.hypot(nx, nz) || 1;
  return m.v(A[0] + (B[0] - A[0]) * t, y, A[2] + (B[2] - A[2]) * t, nx / l, 0, nz / l, u, v);
}
function skin(m: MeshBuf, g: Seg, t0: number, t1: number, y0: number, y1: number, o: number, v0 = y0, du = 0) {
  const L = g.w.e.len, u0 = g.a.s + t0 * L + du, u1 = g.a.s + t1 * L + du, v1 = v0 + y1 - y0;
  m.q(vert(m, g, t0, y0, o, u0, v0), vert(m, g, t1, y0, o, u1, v0), vert(m, g, t1, y1, o, u1, v1), vert(m, g, t0, y1, o, u0, v1));
}
function shelf(m: MeshBuf, g: Seg, t0: number, t1: number, y: number, o0: number, o1: number, up: number) {
  const P = (t: number, o: number): P3 => { const A = off(g.a, y, o), B = off(g.b, y, o); return [A[0] + (B[0] - A[0]) * t, y, A[2] + (B[2] - A[2]) * t]; };
  m.faceTo([P(t0, o0), P(t1, o0), P(t1, o1), P(t0, o1)], 0, up, 0);
}

function bar(k: MassSite, e: Edge, s: number, hw: number, y0: number, y1: number, o0: number, o1: number) {
  const m = k.m;
  m.wall(e, s - hw, s + hw, y0, y1, 0, 0, o1);
  if (k.lod === 0 && o1 > o0) {
    m.faceTo([at(e, s - hw, y0, o0), at(e, s - hw, y0, o1), at(e, s - hw, y1, o1), at(e, s - hw, y1, o0)], -e.tx, 0, -e.tz);
    m.faceTo([at(e, s + hw, y0, o0), at(e, s + hw, y0, o1), at(e, s + hw, y1, o1), at(e, s + hw, y1, o0)], e.tx, 0, e.tz);
  }
}

const sheet = (k: MassSite) => k.kit.id('carle-hall', win(k, { floorH: TALL + 2, h: TALL, sill: 1, w: CELL, base: k.model.base - 14, frameW: 0, recess: 0, seed: LAMP_SEED, lit: 3, glass: 0x4f8a8c }));
const lampU = (len: number) => Math.min(CELL - len - 2, Math.max(2, LAMP_U * CELL - len / 2));
const lampV = (h: number) => 1 + Math.min(TALL - h - 1, LAMP_V * TALL - h - 1.5);

const isLobby = (e: Edge) => (e.a[1] + e.b[1]) / 2 < 2578 && e.a[0] > -862 && e.b[0] > -862;

function tangentAt(segs: Seg[], p: XZ, o: number): Edge {
  let best = segs[0], bd = Infinity, bt = 0;
  for (const g of segs) {
    const e = g.w.e, s = Math.min(e.len, Math.max(0, (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz));
    const [x, z] = pt2(e, s), d = Math.hypot(x - p[0], z - p[1]);
    if (d < bd) { bd = d; best = g; bt = s / e.len; }
  }
  const e = best.w.e, n0: XZ = best.soft0 ? best.a.n : [e.nx, e.nz], n1: XZ = best.soft1 ? best.b.n : [e.nx, e.nz];
  let nx = n0[0] + (n1[0] - n0[0]) * bt, nz = n0[1] + (n1[1] - n0[1]) * bt;
  const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  const [x, z] = pt2(e, bt * e.len);
  let lift = 0;
  for (const g of segs) for (const q of [g.a, g.b]) {
    const [qx, , qz] = off(q, 0, o), along = (qx - x) * nz - (qz - z) * nx;
    if (Math.abs(along) < 3.2) lift = Math.max(lift, (qx - x) * nx + (qz - z) * nz);
  }
  lift = Math.max(lift, o) + 0.03;
  const cx = x + nx * lift, cz = z + nz * lift;
  return edgeAB([cx - nz * 5, cz + nx * 5], [cx + nz * 5, cz - nx * 5]);
}

function logo(k: MassSite, e: Edge, s: number, y: number, cap: number) {
  const m = k.m, track = -0.03;
  let w = -track;
  for (const ch of 'Carle') w += GLYPHS[ch][0] / 100 + track;
  const lead = 0.62, total = (w + lead) * cap, x0 = s - total / 2;
  if (k.lod === 2) { m.paint(RED).wall(e, x0 + lead * cap, x0 + total, y, y + cap * 0.75, 0, 0, 0.1); return; }
  const d = k.lod ? 0.04 : 0.12;
  if (!k.lod) letters(m.paint(REDSIDE), e, 'Carle', x0 + (lead + w / 2) * cap, y, cap, d, d, 1e9, track);
  letters(m.paint(RED), e, 'Carle', x0 + (lead + w / 2) * cap, y, cap, d + 0.004, 0, 1e9, track);
  const pitch = (cap * 0.86) / 7, cy = y + cap * 0.05, c = x0 + cap * 0.43;
  const back = (hw: number, i0: number, i1: number) => {
    const g = 0.03 * cap;
    if (k.lod) m.paint(RED).wall(e, c - hw - g, c + hw + g, cy + i0 * pitch - g, cy + i1 * pitch, 0, 0, d);
    else m.paint(REDSIDE).ebox(e, c - hw - g, c + hw + g, cy + i0 * pitch - g, cy + i1 * pitch, 0, d + 0.002 * i0, 0);
  };
  back(0.2 * cap, 0, 7); back(0.43 * cap, 2, 5);
  m.paint(WHITE);
  for (let i = 0; i < 7; i++) {
    const hw = (i >= 2 && i <= 4 ? 0.43 : 0.2) * cap, y0 = cy + i * pitch;
    m.wall(e, c - hw, c + hw, y0, y0 + pitch * 0.7, 0, 0, d + (k.lod ? 0.04 : 0.015));
  }
}

function core(k: MassSite) {
  const { m, lod } = k, B = k.model.base, segs = outline(k.detail.walls);
  const o = [0.1, 0.12, 0.16][lod];
  const glass = sheet(k);
  const door = k.doors.find((d) => d.main);
  const shift = new Map<Seg, number>();
  const start = Math.max(0, segs.findIndex((g) => !g.soft0));
  for (let i = 0; i < segs.length;) {
    const run = [segs[(start + i) % segs.length]];
    while (run[run.length - 1].soft1 && i + run.length < segs.length) run.push(segs[(start + i + run.length) % segs.length]);
    i += run.length;
    const len = run.reduce((t, g) => t + g.w.e.len, 0);
    let at0 = lampU(len);
    for (const g of run) { shift.set(g, at0 - g.a.s); at0 += g.w.e.len; }
  }
  for (const g of segs) {
    const e = g.w.e, L = e.len, lobby = isLobby(e);
    const y0 = B + HEAD, y1 = B + CROWN;
    if (lod < 2) {
      m.paint(SILVER2); skin(m, g, 0, 1, y0, y0 + 0.36, OUT);
      m.paint(LIP); skin(m, g, 0, 1, y0 + 0.36, y0 + 0.44, OUT);
      m.paint(SILVER); skin(m, g, 0, 1, y0 + 0.44, y1, OUT);
      m.paint(SOFFIT); shelf(m, g, 0, 1, y0, 0, OUT, -1);
    } else {
      m.paint(SILVER); skin(m, g, 0, 1, y0, y1, OUT); shelf(m, g, 0, 1, y0, 0, OUT, -1);
    }
    m.paint(SILVER); shelf(m, g, 0, 1, y1, -0.3, OUT, 1);
    if (lod < 2) m.paint(SILVER2).faceTo([off(g.a, k.mass.y1, -0.3), off(g.b, k.mass.y1, -0.3), off(g.b, y1, -0.3), off(g.a, y1, -0.3)], -e.nx, 0, -e.nz);
    if (lod === 0) {
      const n = Math.max(1, Math.round(L / 3));
      m.paint(JOINT);
      for (let i = 0; i < n; i++) { const t = i / n + 0.02 / L; skin(m, g, t, t + 0.025 / L, y0 + 0.44, y1, OUT + 0.015); }
    }
    for (const r of g.w.runs) {
      const lo = Math.max(B + SILL, r.hide);
      if (lo > y0 - 0.3) continue;
      const t0 = r.s0 / L, t1 = r.s1 / L;
      m.paint(BACK, glass, CELL); skin(m, g, t0, t1, lo, y0, o, lampV(HEAD - SILL) + lo - B - SILL, shift.get(g));
      if (r.hide === -Infinity) {
        m.paint(CONCRETE); skin(m, g, t0, t1, B - 1, lo, o + 0.08);
        if (!lod) shelf(m, g, t0, t1, lo, o, o + 0.08, 1);
      }
      if (lod === 2) {
        if (!lobby && lo < B + 4.6) { m.paint(RAIL); skin(m, g, t0, t1, B + 4.5, B + 4.75, o + 0.06); }
        continue;
      }
      const rails: [number, number][] = lobby ? LOBBY_RAILS.map((y): [number, number] => [y, 0.12]) : COURT_RAILS;
      m.paint(RAIL);
      for (const [y, h] of [...rails, [SILL + 0.05, 0.1] as [number, number]]) {
        const Y = B + y;
        if (Y < lo) continue;
        const hh = (lod ? Math.max(h, 0.16) : h) / 2, ro = o + (lod ? 0.05 : 0.12);
        skin(m, g, t0, t1, Y - hh, Y + hh, ro);
        if (!lod) { shelf(m, g, t0, t1, Y + hh, o, ro, 1); shelf(m, g, t0, t1, Y - hh, o, ro, -1); }
      }
      const n = Math.max(1, Math.round((r.s1 - r.s0) / (lobby ? 1.5 : 1.25))), step = (r.s1 - r.s0) / n;
      m.paint(lobby ? MULLION : PALE);
      for (let i = 0; i <= n; i++) {
        if (i === n && g.soft1) continue;
        if (lod && lobby && i % 2 && i !== n) continue;
        bar(k, e, r.s0 + i * step, lod ? 0.07 : lobby ? 0.035 : 0.042, lo, y0, o, o + (lod ? 0.03 : 0.08));
      }
    }
  }
  if (door) entry(k, door, segs);
  logo(k, tangentAt(segs, [-856.2, 2555.3], OUT), 5, B + HEAD + 0.62, 1.08);
  logo(k, tangentAt(segs, [-872.3, 2608.3], OUT), 5, B + HEAD + 0.62, 1.08);
}

function entry(k: MassSite, d: Door, segs: Seg[]) {
  const { m, lod } = k, B = k.model.base;
  if (lod === 2) return;
  const e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, top = y + d.h;
  const front = segs.filter((g) => g.w.e.nz < -0.85 && g.w.e.a[1] < 2560);
  const lo = top + 0.2, hi = B + 3.85;
  for (const g of front) {
    const f = g.w.e, s0 = (f.a[0] - e.a[0]) * e.tx + (f.a[1] - e.a[1]) * e.tz, s1 = (f.b[0] - e.a[0]) * e.tx + (f.b[1] - e.a[1]) * e.tz;
    const t0 = Math.max(0, (a - 3.2 - s0) / (s1 - s0)), t1 = Math.min(1, (b + 1.6 - s0) / (s1 - s0));
    if (t1 <= t0) continue;
    m.paint(SILVER2); skin(m, g, t0, t1, lo, hi, 0.3);
    if (!lod) { m.paint(SOFFIT); shelf(m, g, t0, t1, lo, 0, 0.3, -1); }
    for (const [t, dir] of [[t0, -1], [t1, 1]]) if (t > 0 && t < 1) {
      const u = t * f.len;
      m.paint(SILVER2).faceTo([at(f, u, lo, 0), at(f, u, lo, 0.3), at(f, u, hi, 0.3), at(f, u, hi, 0)], f.tx * dir, 0, f.tz * dir);
    }
  }
  m.paint(SILVER2).ebox(e, a - 0.3, b + 0.3, lo - 0.02, hi, -0.3, 0.36, 2);
  m.paint(FRAME);
  const put = (p: number, q: number, y0: number, y1: number, o = 0.2) => (lod ? m.wall(e, p, q, y0, y1, 0, 0, o + 0.04) : m.ebox(e, p, q, y0, y1, 0, o, 1));
  put(a - 0.14, a, y, top + 0.2); put(b, b + 0.14, y, top + 0.2); put(a, b, top, top + 0.2);
  if (lod) return;
  for (let i = 0; i <= 4; i++) { const s = a + (i * d.w) / 4; put(s - 0.05, s + 0.05, y, top, 0.14); }
  put(a, b, y, y + 0.2, 0.14);
}

function canopy(k: MassSite) {
  const { m, lod } = k;
  if (lod === 2) return;
  const y0 = k.mass.y0, y1 = k.mass.y1, o = lod ? 0.05 : 0.02;
  for (const g of outline(k.detail.walls)) {
    const L = g.w.e.len;
    for (const r of g.w.runs) {
      if (r.hide > y0) continue;
      const t0 = r.s0 / L, t1 = r.s1 / L;
      m.paint(SILVER2); skin(m, g, t0, t1, y0 - 0.01, y0 + 0.38, o);
      if (lod) continue;
      m.paint(LIP); skin(m, g, t0, t1, y0 + 0.38, y0 + 0.44, o + 0.01);
      m.paint(JOINT);
      const n = Math.max(1, Math.round((r.s1 - r.s0) / 2.6));
      for (let i = 1; i < n; i++) { const t = t0 + ((t1 - t0) * i) / n; skin(m, g, t, t + 0.025 / L, y0 + 0.44, y1, o + 0.008); }
    }
  }
  if (lod) return;
  m.paint(SOFFIT).cap(k.mass.poly, y0 - 0.02, true);
  m.paint(GLOW);
  for (const [z, half, n] of [[2545.6, 6.5, 5], [2549, 5, 4], [2552, 3.6, 3]]) for (let i = 0; i < n; i++) {
    const x = -848.6 + (z - 2545) * -0.2 - half + (2 * half * i) / (n - 1), r = 0.16, y = y0 - 0.04;
    m.faceTo([[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r]], 0, -1, 0);
  }
}


const find = (k: MassSite, x: number, z: number) => k.detail.walls.find((w) => Math.hypot(w.e.a[0] - x, w.e.a[1] - z) < 0.3);

function tall(k: MassSite, w: Wall) {
  if (k.lod) return;
  const m = k.m, e = w.e;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.win.h < 4) continue;
    const Y = p.base + p.win.sill, h = p.win.h, f = 0.08;
    m.paint(FRAME);
    for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, a = c - p.win.w / 2, b = c + p.win.w / 2;
      m.relief(e, a - f, a, Y, Y + h, 0.07); m.relief(e, b, b + f, Y, Y + h, 0.07);
      m.relief(e, a - f, b + f, Y + h, Y + h + f, 0.07);
      m.ebox(e, a, b, Y + h - 1.05, Y + h - 0.95, -0.15, 0.01, 0);
    }
  }
}

function course(k: MassSite, w: Wall, y: number, h: number, s0 = 0, s1 = w.e.len, f: Surf = STONE) {
  const Y = k.model.base + y;
  for (const r of w.runs) {
    const a = Math.max(s0, r.s0), b = Math.min(s1, r.s1);
    if (b - a < 0.2 || r.hide > Y) continue;
    k.m.paint(f);
    if (k.lod) k.m.wall(w.e, a, b, Y, Y + Math.max(h, k.lod === 2 ? 0.3 : h), 0, 0, k.lod === 2 ? 0.12 : 0.06);
    else k.m.relief(w.e, a, b, Y, Y + h, 0.05, true);
  }
}

function coping(k: MassSite) {
  if (k.lod === 2) return;
  for (const w of k.detail.walls) course(k, w, k.top - k.model.base - 0.16, 0.18, 0, w.e.len, COPING);
}

function lamp(k: MassSite, e: Edge, s: number, y: number) {
  if (k.lod) return;
  const Y = k.model.base + y;
  k.m.paint(DARKFRAME).ebox(e, s - 0.15, s + 0.15, Y, Y + 0.22, 0, 0.18);
  k.m.paint(GLOW).ebox(e, s - 0.12, s + 0.12, Y - 0.02, Y, 0.03, 0.16, 2);
}

function low(k: MassSite) {
  const { m, lod } = k, B = k.model.base;
  for (const w of k.detail.walls) if (w.e.len > 3 && (w.e.nz < 0.5 || (w.e.nx > 0.5 && w.e.len > 30))) course(k, w, 3.65, 0.2);
  const west = find(k, -890.2, 2608.3);
  if (west) {
    const e = west.e;
    if (lod < 2) { course(k, west, 1.08, 0.2); course(k, west, 2.82, 0.2); }
    m.paint(DOOR).wall(e, 13.7, 14.7, B + 0.1, B + 2.3, 0, 0, [0.03, 0.05, 0.1][lod]);
    lamp(k, e, 14.2, 3.25);
  }
  const sw = find(k, -904.3, 2594.9);
  if (sw) {
    if (lod < 2) { course(k, sw, 1.08, 0.2); course(k, sw, 2.82, 0.2); }
  }
  const east = find(k, -837.7, 2599.4);
  if (east) {
    const e = east.e, L = e.len, y0 = B + 0.5, y1 = B + 3.9, o = [0.1, 0.12, 0.16][lod];
    m.paint(BACK, sheet(k), CELL).wall(e, 0, L, y0, y1, lampU(L), lampV(y1 - y0), o);
    if (!lod) for (const [u, d] of [[0, -1], [L, 1]]) m.paint(MULLION).faceTo([at(e, u, B, 0), at(e, u, B, o), at(e, u, y1, o), at(e, u, y1, 0)], e.tx * d, 0, e.tz * d);
    m.paint(CONCRETE).wall(e, 0, L, B - 1, y0, 0, 0, o + 0.06);
    m.paint(SILVER);
    if (lod) m.wall(e, 0, L, y1, k.top + 0.02, 0, 0, o + 0.08); else m.relief(e, 0, L, y1, k.top + 0.02, 0.25);
    if (lod < 2) {
      m.paint(RAIL);
      for (const y of [1.35, 2.95]) m.wall(e, 0, L, B + y, B + y + 0.1, 0, 0, o + 0.05);
      const n = Math.round(L / (lod ? 6 : 3));
      m.paint(MULLION);
      for (let i = 0; i <= n; i++) bar(k, e, (i * L) / n, 0.06, y0, y1, o, o + 0.07);
      if (!lod) { m.paint(JOINT); for (let i = 1; i < n; i++) m.wall(e, (i * L) / n, (i * L) / n + 0.03, y1, k.top, 0, 0, 0.26); }
    }
  }
}

function westWing(k: MassSite) {
  for (const w of k.detail.walls) if (w.e.nz > 0.3 || (w.e.nx > 0.5 && w.e.a[1] > 2590)) { course(k, w, 5.9, 0.22); course(k, w, 7.3, 0.22); }
  const w = find(k, -863.6, 2564);
  if (w) {
    tall(k, w);
    course(k, w, 5.48, 0.44, 0.7, 6.1);
    course(k, w, 5.72, 0.2, 6.1, w.e.len);
  }
  const se = find(k, -888.03, 2606.0);
  if (se) { course(k, se, 1.08, 0.2); course(k, se, 2.82, 0.2); lamp(k, se.e, 4, 3.25); lamp(k, se.e, 10, 3.25); }
}

function eastWing(k: MassSite) {
  for (const w of k.detail.walls) { course(k, w, 5.68, 0.2); course(k, w, 7.42, 0.2); }
}

export default {
  id: 'osm:way/846265155',
  keepCorrections: true,
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.win.mode !== MODE.punched) continue;
      p.win = { ...p.win, seed: LIT[p.index % LIT.length], lit: 3 };
      p.index = 0;
      p.id = city.addStyle(p.win);
    }
  },
  draw(k) {
    switch (k.mass.part) {
      case 0: coping(k); low(k); break;
      case 1: core(k); break;
      case 2: coping(k); westWing(k); break;
      case 3: case 5: coping(k); eastWing(k); break;
      case 4: canopy(k); break;
    }
  },
} satisfies Site;
