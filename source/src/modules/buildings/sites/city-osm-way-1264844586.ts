
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const GROUND = 0, UPPER = 1, TERRACE = 2, PORCH = 3, PORCH2 = 4;
const G = 3.85, B1 = 5.0, B2 = 9.0, B3 = 13.0, T = 0.1;

const STONE: Surf = { s: SURF.dressed, c: 0xd9cdb9 };
const FRAME: Surf = { s: SURF.metal, c: 0x3a4044 };
const STEEL: Surf = { s: SURF.metal, c: 0xb9bec0 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xf1eee7 };
const DECK: Surf = { s: SURF.membrane, c: 0xe4e3df };
const GUARD: Surf = { s: SURF.glass, c: 0x8aa3b0 };
const SKY: Surf = { s: SURF.glass, c: 0xa4bccc };
const GLASS = 0x6f9fbc;

const N: XZ = [-633.3, 1474.2];
const L0 = Math.hypot(-21.8, 21.2), UX = -21.8 / L0, UZ = 21.2 / L0;
const nw = (s: number, o = 0): XZ => [N[0] + UX * s + Math.SQRT1_2 * -o, N[1] + UZ * s + Math.SQRT1_2 * -o];
const along = (p: XZ) => (p[0] - N[0]) * UX + (p[1] - N[1]) * UZ;

type Q = [number, number];
function bez(a: Q, b: Q, c: Q, d: Q, n: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t, f = (k: number) => m * m * m * a[k] + 3 * m * m * t * b[k] + 3 * m * t * t * c[k] + t * t * t * d[k];
    out.push(nw(f(0), f(1)));
  }
  return out;
}

const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function offsets(path: XZ[]): XZ[] {
  const es = path.slice(1).map((p, i) => edgeAB(path[i], p));
  return path.map((_, i) => {
    const a = es[Math.max(0, i - 1)], b = es[Math.min(es.length - 1, i)];
    const k = 1 / Math.max(0.5, 1 + a.nx * b.nx + a.nz * b.nz);
    return [(a.nx + b.nx) * k, (a.nz + b.nz) * k];
  });
}
const shift = (path: XZ[], ns: XZ[], o: number): XZ[] => path.map((p, i) => [p[0] + ns[i][0] * o, p[1] + ns[i][1] * o]);

function strip(k: MassSite, path: XZ[], ns: XZ[], y0: number, y1: number, back = false) {
  const m = k.m, s = m.nv, sg = back ? -1 : 1;
  let u = 0;
  path.forEach((p, i) => {
    if (i) u += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    const l = Math.hypot(ns[i][0], ns[i][1]) || 1, nx = (ns[i][0] / l) * sg, nz = (ns[i][1] / l) * sg;
    m.v(p[0], y0, p[1], nx, 0, nz, u, y0);
    m.v(p[0], y1, p[1], nx, 0, nz, u, y1);
    if (i) { const a = s + i * 2 - 2; if (back) m.q(a + 2, a, a + 1, a + 3); else m.q(a, a + 2, a + 3, a + 1); }
  });
}
function ledge(k: MassSite, path: XZ[], ns: XZ[], o0: number, o1: number, y: number, up: number) {
  const A = shift(path, ns, o0), B = shift(path, ns, o1);
  for (let i = 0; i + 1 < path.length; i++) k.m.faceTo([P(A[i], y), P(A[i + 1], y), P(B[i + 1], y), P(B[i], y)], 0, up, 0);
}
function course(k: MassSite, path: XZ[], ns: XZ[], y0: number, y1: number, d: number) {
  strip(k, shift(path, ns, d), ns, y0, y1);
  if (k.lod === 0) { ledge(k, path, ns, 0, d, y1, 1); ledge(k, path, ns, 0, d, y0, -1); }
}


const kindOf = (src: { muntins?: unknown }) => (Array.isArray(src.muntins) ? src.muntins as number[] : [1, 1]);

function mullions(kind: number, w: number): number[] {
  const side = Math.min(0.85, Math.max(0.6, w * 0.3));
  if (w > 5) { const n = Math.round(w / 1.5); return Array.from({ length: n - 1 }, (_, i) => (w * (i + 1)) / n); }
  if (kind === 2) return [side];
  if (kind === 3) return [w - side];
  if (kind === 4) { const n = Math.max(2, Math.round(w / 1.4)); return Array.from({ length: n - 1 }, (_, i) => (w * (i + 1)) / n); }
  if (kind === 5) return w > 3.6 ? [w / 3 - 0.3, w - side] : [side, w - side];
  return [];
}

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, g: number, d = 0.05) {
  const m = k.m, o = g + d;
  m.wall(e, s0, s1, y0, y1, s0, y0, o);
  if (k.lod > 0 || !k.close) return;
  if (y1 - y0 > s1 - s0) {
    m.faceTo([at(e, s0, y0, g), at(e, s0, y0, o), at(e, s0, y1, o), at(e, s0, y1, g)], -e.tx, 0, -e.tz);
    m.faceTo([at(e, s1, y0, g), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s1, y1, g)], e.tx, 0, e.tz);
  } else m.faceTo([at(e, s0, y0, g), at(e, s1, y0, g), at(e, s1, y0, o), at(e, s0, y0, o)], 0, -1, 0);
}

function windows(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, base = k.model.base, far = k.lod > 0, hw = far ? 0.06 : 0.04;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const win = p.win;
    if (!win) continue;
    const e = w.e, [c, r] = kindOf(p.src), y0 = p.base + win.sill, y1 = y0 + win.h;
    if (win.mode === MODE.curtain) {
      const a = p.a, b = p.a + p.n * p.bw;
      if (r === 1) {
        m.paint(FRAME);
        const y = Math.min(y1 - 0.6, base + 2.95);
        bar(k, e, a, b, y - hw, y + hw, 0, 0.07);
        continue;
      }
      const top = y1 - 0.95;
      m.paint(FRAME);
      bar(k, e, a, b, top - hw, top + hw, 0, 0.07);
      if (r === 3) for (const h of [3.0, 4.4, 5.6]) bar(k, e, a, b, base + h - hw, base + h + hw, 0, 0.07);
      if (r === 3 && far) bar(k, e, a, a + 0.08, y0, y1, 0, 0.05);
      continue;
    }
    const seat = m.facade?.seat(win) ?? 0, g = seat ? seat - 0.05 : 0;
    const upper = y0 > base + 4;
    for (let i = 0; i < p.n; i++) {
      const a = p.a + (i + 0.5) * p.bw - win.w / 2, b = a + win.w, xs = mullions(c, win.w).map((x) => a + x);
      const tr = upper ? y1 - 0.9 : y1 - 0.75;
      m.paint(FRAME);
      for (const x of xs) bar(k, e, x - hw, x + hw, y0, y1, g);
      if (upper || win.w > 2) bar(k, e, a, b, tr - hw, tr + hw, g, 0.045);
    }
  }
}


function open(w: Wall, y: number): [number, number][] {
  const out: [number, number][] = [];
  for (const r of w.runs) {
    if (r.hide > y + 0.05) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - r.s0) < 0.01) last[1] = r.s1; else out.push([r.s0, r.s1]);
  }
  return out;
}
const glazedAt = (w: Wall, kind: number) => !!w.fit?.panels.some((p) => p.win?.mode === MODE.curtain && kindOf(p.src)[1] === kind);

function lines(k: MassSite, hs: number[]) {
  if (k.lod > 1) return;
  const ws = k.detail.walls, n = ws.length, m = k.m, d = 0.06;
  m.paint(STONE);
  for (const h of hs) {
    const y = k.model.base + h;
    ws.forEach((w, i) => {
      if (glazedAt(w, 3)) return;
      const e = w.e;
      for (const [a, b] of open(w, y + 0.05)) {
        const prev = ws[(i + n - 1) % n].e, next = ws[(i + 1) % n].e;
        const ext = (p: Edge, q: Edge) => (p.tx * q.tz - p.tz * q.tx < 0 ? d * Math.min(1, Math.abs(p.tx * q.tz - p.tz * q.tx) / (1 + p.tx * q.tx + p.tz * q.tz)) : 0);
        const s0 = a < 0.01 ? -ext(prev, e) : a, s1 = b > e.len - 0.01 ? e.len + ext(e, next) : b;
        m.wall(e, s0, s1, y, y + T, s0, y, d);
        if (k.lod === 0) {
          m.faceTo([at(e, s0, y + T, d), at(e, s1, y + T, d), at(e, b, y + T, 0), at(e, a, y + T, 0)], 0, 1, 0);
          m.faceTo([at(e, a, y, 0), at(e, b, y, 0), at(e, s1, y, d), at(e, s0, y, d)], 0, -1, 0);
        }
      }
    });
  }
}


function canopyPath(n: number): XZ[] {
  const D = 3.4;
  const a = bez([10.6, 0], [12.6, 0], [12.4, D], [15.0, D], n);
  const b = bez([18.4, D], [20.6, D], [21.5, 1.8], [21.2, 0.1], n);
  return [...a, ...b];
}

function canopy(k: MassSite) {
  const m = k.m, base = k.model.base, y0 = base + G, y1 = base + B1 + T;
  const brick = k.model.detail![UPPER].style.wall;
  const path = canopyPath(k.lod === 0 ? 8 : k.lod === 1 ? 4 : 2), ns = offsets(path);
  const ring = [...path, nw(21.2, -0.3), nw(10.6, -0.3)];
  m.paint(brick);
  strip(k, path, ns, y0, y1);
  m.paint(SOFFIT).cap([ring], y0, true);
  m.paint(DECK).cap([ring], y1 - 0.04);
  if (k.lod > 1) return;
  m.paint(STONE);
  course(k, path, ns, y0 - 0.01, y0 + 0.12, 0.07);
  course(k, path, ns, y1 - 0.12, y1, 0.07);
  ledge(k, path, ns, -0.3, 0, y1, 1);
  if (k.lod > 0) return;
  m.paint({ s: SURF.lamp, c: 0xfff0d8 });
  for (const s of [15, 17, 19]) {
    const [x, z] = nw(s, 2.5);
    m.faceTo([[x - 0.12, y0 - 0.01, z - 0.12], [x + 0.12, y0 - 0.01, z - 0.12], [x + 0.12, y0 - 0.01, z + 0.12], [x - 0.12, y0 - 0.01, z + 0.12]], 0, -1, 0);
  }
}

function flanks(k: MassSite): XZ[][] {
  const door = k.model.doors!.find((o) => o.main);
  if (!door) return [];
  const c = along(pt2(door.wall.e, door.s)), half = door.w / 2 + 0.15, n = k.lod === 0 ? 4 : 2;
  const bow = (from: number, to: number, depth: number) => bez([from, 0.04], [from + (to - from) * 0.1, depth], [from + (to - from) * 0.6, depth], [to, 0.05], n);
  return [bow(14.0, c - half, 1.0), bow(20.4, c + half, 1.0).reverse()];
}

function glaze(k: MassSite, e: Edge, y0: number, y1: number, bay: number, i: number) {
  const src = k.detail.style.win, h = Math.round((y1 - y0) * 20) / 20, b = Math.round(bay * 20) / 20;
  const win: Win = { ...src, mode: MODE.curtain, floorH: h, w: b, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: FRAME.c, trimBits: 0, frame: FRAME.c, frameW: 0.05, seed: 41, band: 0, glass: GLASS, group: 1, shutter: 0, accent: 0, lift: 0, base: k.model.base };
  const id = k.kit.id(`philanthropy|${b}|${h}`, win);
  k.m.paint(FRAME, id, b).wall(e, 0, e.len, y0, y1, i * b, 0);
}

function vestibule(k: MassSite) {
  const m = k.m, base = k.model.base, y0 = base - 0.5, y1 = base + G;
  for (const path of flanks(k)) {
    const bay = path.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0) / (path.length - 1);
    for (let i = 0; i + 1 < path.length; i++) {
      const e = edgeAB(path[i], path[i + 1]);
      if (k.col) { m.wall(e, 0, e.len, y0, y1, 0, 0); continue; }
      glaze(k, e, y0, y1, bay, i);
      if (k.lod > 1) continue;
      m.paint(FRAME);
      bar(k, e, 0, e.len, base + 2.95 - 0.035, base + 2.95 + 0.035, 0, 0.05);
      bar(k, e, 0, 0.06, y0, y1, 0, 0.05);
    }
    if (k.col) continue;
    const a = path[0], b = path[path.length - 1];
    for (const f of [edgeAB(nw(along(a), -0.05), a), edgeAB(b, nw(along(b), -0.05))]) m.paint(FRAME).wall(f, 0, f.len, y0, y1, 0, 0);
  }
}


function guard(k: MassSite) {
  const m = k.m, y = k.mass.y1, ws = k.detail.walls;
  const free = (w: Wall) => open(w, k.model.base + G).length > 0;
  const start = ws.findIndex((w, i) => free(w) && !free(ws[(i + ws.length - 1) % ws.length]));
  if (start < 0) return;
  const path: XZ[] = [ws[start].e.a];
  for (let i = 0; i < ws.length; i++) { const w = ws[(start + i) % ws.length]; if (!free(w)) break; path.push(w.e.b); }
  const ns = offsets(path), inner = shift(path, ns, -0.25);
  if (k.col) { strip(k, inner, ns, y, y + 1.07); return; }
  m.paint(STONE);
  course(k, path, ns, y - T, y + 0.02, 0.06);
  if (k.lod < 2) ledge(k, path, ns, -0.3, 0, y + 0.02, 1);
  m.paint(GUARD);
  if (k.lod > 0) { strip(k, inner, ns, y + 0.08, y + 1.02); strip(k, inner, ns, y + 0.08, y + 1.02, true); }
  if (k.lod > 1) return;
  m.paint(STEEL);
  strip(k, shift(inner, ns, 0.03), ns, y + 1.0, y + 1.07);
  strip(k, shift(inner, ns, -0.03), ns, y + 1.0, y + 1.07, true);
  ledge(k, inner, ns, -0.03, 0.03, y + 1.07, 1);
  if (k.lod > 0) return;
  for (let i = 0; i + 1 < inner.length; i++) {
    const e = edgeAB(inner[i], inner[i + 1]), back = edgeAB(inner[i + 1], inner[i]), n = Math.max(1, Math.round(e.len / 1.6)), w = e.len / n;
    for (let j = 0; j < n; j++) {
      const [x, z] = pt2(e, w * j);
      m.paint(STEEL).box(x, y, z, 0.05, 1.02, 0.05, e.tx, e.tz, 3);
      m.paint(GUARD).wall(e, w * j + 0.06, w * (j + 1) - 0.06, y + 0.1, y + 0.98, 0, 0);
      m.wall(back, w * j + 0.06, w * (j + 1) - 0.06, y + 0.1, y + 0.98, 0, 0);
    }
  }
}

function skylight(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  const A: XZ = [-645.4, 1495.6], B: XZ = [-640.4, 1500.4], C: XZ = [-645.6, 1507.6], D: XZ = [-650.8, 1505.0];
  const mix = (p: XZ, q: XZ, t: number): XZ => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const mid = mix(mix(A, C, 0.5), mix(B, D, 0.5), 0.5);
  const nU = k.lod === 0 ? 6 : 3, nV = k.lod === 0 ? 4 : 2;
  const pt = (u: number, v: number, lift = 0): P3 => {
    let p = mix(mix(A, D, u), mix(B, C, u), v);
    const bow = 1 + 0.12 * Math.sin(Math.PI * u);
    p = mix(mid, p, 1 + (bow - 1) * Math.abs(v * 2 - 1));
    return [p[0], y + 0.25 + 0.35 * Math.sin(Math.PI * v) + lift, p[1]];
  };
  m.paint(SKY);
  for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) m.faceTo([pt(i / nU, j / nV), pt((i + 1) / nU, j / nV), pt((i + 1) / nU, (j + 1) / nV), pt(i / nU, (j + 1) / nV)], 0, 1, 0);
  const rim: P3[] = [];
  for (let i = 0; i < nU; i++) rim.push(pt(i / nU, 0));
  for (let j = 0; j < nV; j++) rim.push(pt(1, j / nV));
  for (let i = nU; i > 0; i--) rim.push(pt(i / nU, 1));
  for (let j = nV; j > 0; j--) rim.push(pt(0, j / nV));
  m.paint(STONE);
  rim.forEach((p, i) => { const q = rim[(i + 1) % rim.length]; m.faceTo([[p[0], y - 0.1, p[2]], [q[0], y - 0.1, q[2]], q, p], p[0] + q[0] - 2 * mid[0], 0, p[2] + q[2] - 2 * mid[1]); });
  if (k.lod > 1) return;
  m.paint(FRAME);
  const du = 0.006, dv = 0.01;
  for (let i = 1; i < 5; i++) for (let j = 0; j < nV; j++) m.faceTo([pt(i / 5 - du, j / nV, 0.03), pt(i / 5 + du, j / nV, 0.03), pt(i / 5 + du, (j + 1) / nV, 0.03), pt(i / 5 - du, (j + 1) / nV, 0.03)], 0, 1, 0);
  for (let i = 0; i < nU; i++) m.faceTo([pt(i / nU, 0.5 - dv, 0.03), pt((i + 1) / nU, 0.5 - dv, 0.03), pt((i + 1) / nU, 0.5 + dv, 0.03), pt(i / nU, 0.5 + dv, 0.03)], 0, 1, 0);
}

export default {
  id: 'osm:way/1264844586',
  keepCorrections: true,
  arrange(city, model) {
    model.masses.forEach((q, i) => {
      const d = model.detail![i];
      if (q.part === GROUND || q.part === TERRACE) d.roof = { ...d.roof, slab: { strips: [], depth: 0, y0: q.y1, y1: q.y1, side: STONE, under: STONE } };
      for (const w of d.walls) {
        for (const p of w.fit?.panels ?? []) {
          if (!p.win) continue;
          const H = p.y1 - p.y0, L = p.s1 - p.s0;
          let win: Win;
          if (p.win.mode === MODE.curtain) {
            p.n = Math.max(1, Math.round(L / (p.src.bayWidth ?? 1.5))); p.bw = L / p.n; p.a = p.s0;
            win = { ...p.win, floorH: H, w: p.bw, h: H, sill: 0, cols: 1, rows: 1, trimBits: 0, frameW: 0.05, seed: 41, glass: GLASS, lift: 0, base: model.base };
          } else {
            win = { ...p.win, floorH: H, w: p.n === 1 ? p.bw - 0.1 : p.win.w, h: H - 0.1, sill: 0.05, cols: 1, rows: 1, trimBits: 0, frameW: 0.05, seed: 41, glass: GLASS, recess: 0.12, deep: true, base: model.base };
          }
          p.win = win; p.rows = 1; p.base = p.y0; p.id = city.addStyle(win);
        }
      }
    });
  },
  draw(k) {
    switch (k.mass.part) {
      case GROUND: lines(k, [G]); windows(k); canopy(k); vestibule(k); break;
      case UPPER: lines(k, [B1, B2, B3]); windows(k); skylight(k); break;
      case TERRACE: lines(k, [G, B1]); windows(k); guard(k); break;
      case PORCH: case PORCH2: lines(k, [G]); break;
    }
  },
  collide(k) {
    if (k.mass.part === GROUND) vestibule(k);
    if (k.mass.part === TERRACE) guard(k);
  },
} satisfies Site;
