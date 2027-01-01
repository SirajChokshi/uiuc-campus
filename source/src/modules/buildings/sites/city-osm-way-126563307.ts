import { forced, layout } from '../model.ts';
import { MODE, SURF, TRIM, at, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xdccfb4 };
const STONE2: Surf = { s: SURF.dressed, c: 0xc9bca2 };
const IRON: Surf = { s: SURF.metal, c: 0x4a4c4c };
const CAP: Surf = { s: SURF.metal, c: 0xb4b8ba };
type Q = [number, number];

const flat = (m: MeshBuf, e: Edge, p: Q[], o: number) => m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function slab(m: MeshBuf, e: Edge, p: Q[], o0: number, o1: number, sides = true) {
  flat(m, e, p, o1);
  if (!sides) return;
  let cs = 0, cy = 0;
  for (const [s, y] of p) { cs += s / p.length; cy += y / p.length; }
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ds = (a[0] + b[0]) / 2 - cs, dy = (a[1] + b[1]) / 2 - cy;
    m.faceTo([at(e, a[0], a[1], o0), at(e, b[0], b[1], o0), at(e, b[0], b[1], o1), at(e, a[0], a[1], o1)], e.tx * ds, dy, e.tz * ds);
  }
}
const box = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, o0 = 0) => slab(m, e, [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], o0, d);

function ring(m: MeshBuf, e: Edge, c: number, y: number, r0: number, r1: number, d: number, n: number, a0 = 0, a1 = Math.PI * 2, sides = true) {
  const P = (r: number, a: number): Q => [c + Math.cos(a) * r, y + Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const u = a0 + ((a1 - a0) * i) / n, v = a0 + ((a1 - a0) * (i + 1)) / n, w = (u + v) / 2;
    flat(m, e, [P(r0, u), P(r1, u), P(r1, v), P(r0, v)], d);
    if (!sides) continue;
    for (const [r, k] of [[r1, 1], [r0, -1]]) {
      const A = P(r, u), B = P(r, v);
      m.faceTo([at(e, A[0], A[1], 0), at(e, B[0], B[1], 0), at(e, B[0], B[1], d), at(e, A[0], A[1], d)], e.tx * Math.cos(w) * k, Math.sin(w) * k, e.tz * Math.cos(w) * k);
    }
  }
}
const disc = (c: number, y: number, rx: number, ry: number, n: number, rot = 0): Q[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, x = Math.cos(a) * rx, v = Math.sin(a) * ry; return [c + x * Math.cos(rot) - v * Math.sin(rot), y + x * Math.sin(rot) + v * Math.cos(rot)] as Q; });

function strip(m: MeshBuf, e: Edge, pts: Q[], w0: number, w1: number, d: number, sides: boolean) {
  const n = pts.length - 1;
  const off = (i: number, k: number): Q => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = ((w0 + ((w1 - w0) * i) / n) / 2) * k;
    return [pts[i][0] - ((b[1] - a[1]) / l) * w, pts[i][1] + ((b[0] - a[0]) / l) * w];
  };
  for (let i = 0; i < n; i++) slab(m, e, [off(i, -1), off(i + 1, -1), off(i + 1, 1), off(i, 1)], 0, d, sides);
}

function rake(m: MeshBuf, e: Edge, a: Q, b: Q, t: number, d: number, sides: boolean) {
  slab(m, e, [[a[0], a[1] - t], [b[0], b[1] - t], [b[0], b[1] + 0.02], [a[0], a[1] + 0.02]], 0, d, sides);
}

const dressed = (k: MassSite, w: Wall) => k.mass.part === 5 ? w.e.nx > -0.9 : w.e.nx > 0.9 || (k.mass.part === 1 && (w.e.nz > 0.9 || (w.e.nz < -0.9 && at(w.e, 0, 0)[0] > 650)));

function courses(k: MassSite, ys: number[], t: number, d: number, only?: (w: Wall) => boolean) {
  const { m, lod } = k;
  m.paint(STONE);
  for (const w of k.detail.walls) if (!only || only(w)) for (const r of w.runs) for (const y of ys) {
    if (r.hide > y) continue;
    if (k.mass.part === 1 && w.e.nz < -0.9 && at(w.e, r.s0, 0)[0] < 640) continue;
    const cuts = k.doors.filter((o) => o.wall === w && o.ground + o.rise + o.h + 0.3 > y).map((o) => [o.s - o.w / 2 - 0.2, o.s + o.w / 2 + 0.2]).sort((a, b) => a[0] - b[0]);
    let s = r.s0;
    for (const [a, b] of [...cuts, [r.s1, r.s1]]) {
      const end = Math.min(a, r.s1);
      if (end - s > 0.1) {
        if (lod === 2) m.wall(w.e, s, end, y, y + t, 0, 0, 0.1);
        else box(m, w.e, s, end, y, y + t, d);
      }
      s = Math.max(s, b);
    }
  }
}

function ornament(k: MassSite, e: Edge, c: number, y: number, r: number) {
  const { m } = k, near = k.lod === 0, n = near ? 20 : 10;
  const blob = (x: number, v: number, rx: number, ry: number, d: number, rot = 0, s = STONE) => { m.paint(s); slab(m, e, disc(x, v, rx, ry, near ? 8 : 5, rot), 0, d, near); };
  const curve = (pts: Q[], w0: number, w1: number, d: number, s = STONE) => { m.paint(s); strip(m, e, near ? pts : pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1), w0, w1, d, near); };
  const arc = (N: number, f: (t: number) => Q): Q[] => Array.from({ length: N + 1 }, (_, i) => f(i / N));
  m.paint(STONE2);
  ring(m, e, c, y, r + 0.15, r + 0.42, 0.1, n, 0, Math.PI * 2, near);
  m.paint(STONE);
  ring(m, e, c, y, r - 0.02, r + 0.2, 0.18, n, 0, Math.PI * 2, near);
  for (let i = -2; i <= 2; i++) { const a = Math.PI / 2 + i * 0.32; blob(c + Math.cos(a) * (r + 0.42), y + Math.sin(a) * (r + 0.42), 0.26, 0.11, 0.2, a, i % 2 ? STONE2 : STONE); }
  blob(c, y - r - 0.42, 0.34, 0.2, 0.22);
  for (const s of [-1, 1]) {
    const X = (v: number) => c + v * s, R = (a: number) => (s > 0 ? a : Math.PI - a);
    const curl = (cx: number, cy: number, rad: number, a0: number, dir: number) => arc(10, (t) => { const a = a0 + dir * t * 5, q = rad * (1 - t * 0.75); return [X(cx + Math.cos(a) * q), cy + Math.sin(a) * q]; });
    curve(curl(r + 0.55, y - 0.45, 0.5, 2.6, 1), 0.34, 0.12, 0.2);
    curve(curl(r + 0.4, y + 0.62, 0.36, -2.4, -1), 0.26, 0.1, 0.18);
    curve(curl(0.62, y - r - 0.45, 0.3, 2.8, 1), 0.22, 0.1, 0.18);
    for (let i = 0; i < 6; i++) {
      const a = -1.1 + i * 0.42, d = r + 0.45 + (i % 2) * 0.12;
      if (near || i % 2 === 0) blob(X(Math.cos(a) * d), y + Math.sin(a) * d, 0.3, 0.12, 0.16 + (i % 2) * 0.06, R(a + 0.5), i % 2 ? STONE2 : STONE);
    }
    for (let i = 0; i < 7; i++) {
      const x = 1.55 + i * 0.22, v = y - 0.3 + (i % 2 ? 0.28 : -0.22) - i * 0.03;
      if (near || i % 2 === 0) blob(X(x), v, 0.3, 0.13, 0.12 + (i % 3) * 0.04, R(i % 2 ? 0.7 : -0.6), i % 2 ? STONE : STONE2);
    }
    const cx = 2.3, cy = y - 0.3;
    blob(X(cx), cy, 0.42, 0.5, 0.2, 0, STONE2);
    m.paint(STONE);
    slab(m, e, [[X(cx - 0.24), cy + 0.3], [X(cx + 0.24), cy + 0.3], [X(cx + 0.22), cy - 0.08], [X(cx), cy - 0.38], [X(cx - 0.22), cy - 0.08]], 0.1, 0.28, near);
    curve(curl(cx - 0.4, cy + 0.35, 0.24, 0.5, 1), 0.14, 0.08, 0.24);
    curve(curl(cx + 0.4, cy + 0.35, 0.24, 2.6, -1), 0.14, 0.08, 0.24);
    blob(X(cx), cy + 0.58, 0.22, 0.12, 0.22);
    const a = 2.75, b = 4.5, top = y - 0.35, sag = 0.42;
    const G = (t: number): Q => [X(a + (b - a) * t), top - sag * Math.sin(Math.PI * t)];
    curve(arc(8, G), 0.2, 0.2, 0.14, STONE2);
    const N = near ? 11 : 5;
    for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, [gx, gy] = G(t), q = 0.1 + 0.1 * Math.sin(Math.PI * t); blob(gx, gy + (i % 2 ? 0.05 : -0.05), q * 1.2, q, 0.2 + (i % 2) * 0.04, i, i % 3 ? STONE : STONE2); }
    const u = 3.62;
    m.paint(STONE);
    slab(m, e, [[X(u - 0.16), y - 0.2], [X(u + 0.16), y - 0.2], [X(u + 0.26), y + 0.12], [X(u - 0.26), y + 0.12]], 0, 0.2, near);
    box(m, e, X(u) - 0.3, X(u) + 0.3, y + 0.12, y + 0.2, 0.22);
    box(m, e, X(u) - 0.18, X(u) + 0.18, y - 0.32, y - 0.2, 0.16);
    blob(X(u), y + 0.3, 0.1, 0.12, 0.2);
    for (const px of [a, b]) {
      blob(X(px), top + 0.02, 0.18, 0.16, 0.24);
      for (let i = 0; i < 3; i++) blob(X(px + (i % 2 ? 0.05 : -0.05)), top - 0.2 - i * 0.2, 0.12 - i * 0.02, 0.14, 0.16, 0, i % 2 ? STONE2 : STONE);
    }
  }
}

function pediments(k: MassSite) {
  const { m, lod } = k;
  for (const g of k.detail.gables ?? []) {
    const { e, segs, base } = g.end, L = g.lights;
    m.paint(STONE);
    if (lod < 2) for (const s of segs) if (Math.abs(s.y1 - s.y0) > 0.1) {
      rake(m, e, [s.s0, s.y0], [s.s1, s.y1], 0.42, 0.3, lod === 0);
      if (lod === 0) { m.paint(STONE2); rake(m, e, [s.s0, s.y0 - 0.42], [s.s1, s.y1 - 0.42], 0.16, 0.14, true); m.paint(STONE); }
    }
    if (!L) continue;
    const c = L.a + (L.n * L.bw) / 2, y0 = L.y + L.win.sill;
    if (L.win.mode === MODE.round) {
      if (e.nx < 0) { if (lod < 2) ring(m, e, c, y0 + L.win.h / 2, L.win.w / 2 - 0.02, L.win.w / 2 + 0.3, 0.12, lod ? 10 : 18, 0, Math.PI * 2, lod === 0); }
      else if (lod < 2) ornament(k, e, c, y0 + L.win.h / 2, L.win.w / 2);
      else { m.paint(STONE); ring(m, e, c, y0 + L.win.h / 2, L.win.w / 2, L.win.w / 2 + 0.5, 0.2, 8, 0, Math.PI * 2, false); flat(m, e, [[c - 4.6, base + 0.9], [c - 1.1, base + 0.9], [c - 1.1, base + 2.2]], 0.2); flat(m, e, [[c + 4.6, base + 0.9], [c + 1.1, base + 0.9], [c + 1.1, base + 2.2]], 0.2); }
    } else if (lod < 2) {
      m.paint(STONE);
      const hw = L.win.w / 2, spring = y0 + L.win.h - hw;
      ring(m, e, c, spring, hw, hw + 0.25, 0.12, lod ? 6 : 12, 0, Math.PI, lod === 0);
      box(m, e, c - hw - 0.3, c + hw + 0.3, y0 - 0.15, y0, 0.15);
    }
  }
}

function doorway(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, c = o.s, y = o.ground + o.rise, hw = o.w / 2, head = y + o.h, near = lod === 0;
  const W = 2.15, ent = head + 1.25;
  m.paint(STONE);
  if (lod === 2) { m.wall(e, c - W, c - hw, y, ent, 0, 0, 0.3); m.wall(e, c + hw, c + W, y, ent, 0, 0, 0.3); m.wall(e, c - W, c + W, head, ent + 0.5, 0, 0, 0.3); flat(m, e, [[c - W, ent + 0.5], [c + W, ent + 0.5], [c, ent + 1.6]], 0.3); return; }
  for (const s of [-1, 1]) {
    const a = Math.min(c + s * hw, c + s * W), b = Math.max(c + s * hw, c + s * W);
    box(m, e, a, b, y - 1.2, ent, 0.22);
    const p0 = Math.min(c + s * 1.55, c + s * 2.1), p1 = Math.max(c + s * 1.55, c + s * 2.1);
    box(m, e, p0, p1, y - 1.2, ent, 0.42);
    if (near) {
      m.paint(STONE2);
      for (let v = y + 0.5; v < ent - 0.3; v += 0.5) m.wall(e, p0, p1, v, v + 0.05, 0, 0, 0.43);
      m.paint(STONE);
      box(m, e, p0 - 0.06, p1 + 0.06, ent - 0.25, ent, 0.5);
    }
  }
  box(m, e, c - hw, c + hw, head, ent, 0.22);
  const R = hw + 0.05;
  m.paint(STONE2);
  slab(m, e, Array.from({ length: 11 }, (_, i) => [c + Math.cos((i / 10) * Math.PI) * R, head + 0.05 + Math.sin((i / 10) * Math.PI) * R] as Q), 0.22, 0.25, false);
  m.paint(STONE);
  ring(m, e, c, head + 0.05, R, R + 0.3, 0.34, near ? 12 : 6, 0, Math.PI, near);
  slab(m, e, [[c - 0.14, head + R - 0.05], [c + 0.14, head + R - 0.05], [c + 0.22, ent], [c - 0.22, ent]], 0.2, 0.42, near);
  box(m, e, c - W - 0.05, c + W + 0.05, ent, ent + 0.4, 0.5);
  box(m, e, c - W - 0.2, c + W + 0.2, ent + 0.4, ent + 0.58, 0.62);
  const b = ent + 0.58, top = b + 1.15, H = W + 0.15;
  m.paint(STONE2);
  slab(m, e, [[c - H + 0.2, b], [c + H - 0.2, b], [c, top - 0.1]], 0, 0.4);
  m.paint(STONE);
  for (const s of [-1, 1]) slab(m, e, [[c + s * H, b - 0.05], [c, top - 0.2], [c, top + 0.05], [c + s * (H + 0.1), b + 0.12]], 0, 0.62);
  if (near) slab(m, e, disc(c, b + 0.35, 0.45, 0.22, 8), 0.4, 0.5);
}

function surrounds(k: MassSite) {
  const { m, lod } = k;
  if (lod === 2) return;
  const near = lod === 0;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    const c = p.a + p.bw / 2, y0 = p.base + p.win.sill, r = p.win.w / 2;
    m.paint(STONE);
    if (p.win.mode === MODE.round) {
      ring(m, w.e, c, y0 + p.win.h / 2, r - 0.02, r + 0.3, 0.12, near ? 18 : 10, 0, Math.PI * 2, near);
      if (near) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, x = c + Math.cos(a) * (r + 0.17), v = y0 + p.win.h / 2 + Math.sin(a) * (r + 0.17); box(m, w.e, x - 0.13, x + 0.13, v - 0.13, v + 0.13, 0.17); }
    } else if (p.win.mode === MODE.arched) {
      const spring = y0 + p.win.h - r;
      ring(m, w.e, c, spring, r, r + 0.3, 0.12, near ? 12 : 6, 0, Math.PI, near);
      box(m, w.e, c - r - 0.25, c - r, y0, spring, 0.1); box(m, w.e, c + r, c + r + 0.25, y0, spring, 0.1);
      slab(m, w.e, [[c - 0.13, spring + r], [c + 0.13, spring + r], [c + 0.2, spring + r + 0.45], [c - 0.2, spring + r + 0.45]], 0, 0.18, near);
    }
  }
}

function heads(k: MassSite) {
  if (k.lod) return;
  const { m, mass: q } = k;
  m.paint(STONE);
  for (const w of k.detail.walls) {
    const st = w.style, g = st.ground;
    if (!g || st.win.mode !== MODE.punched || !dressed(k, w)) continue;
    for (const r of w.runs) {
      if (r.hide > q.y0) continue;
      const rows: [number, typeof st.win, number[]][] = [[q.y0, g.win, layout(r.s0, r.s1, g.bay, g.win.fit ? 0.1 : st.margin, g.win, forced(w, r, g))]];
      const L = layout(r.s0, r.s1, st.bay, st.margin, st.win, forced(w, r));
      for (let f = 0; f < st.floors; f++) rows.push([q.y0 + g.h + f * st.floorH, st.win, L]);
      for (const [y, win, [n, bw, a]] of rows) for (let i = 0; i < n; i++) {
        const c = a + (i + 0.5) * bw, lo = y + win.sill, hi = lo + win.h, hw = win.w / 2;
        if (w.fit?.cuts.some((t) => (!t.coat || t.blank) && c + hw > t.s0 && c - hw < t.s1 && hi > t.y0 && lo < t.y1)) continue;
        if (k.doors.some((o) => o.wall === w && Math.abs(o.s - c) < o.w / 2 + hw + 0.15 && o.ground + o.rise + o.h + 0.5 > lo)) continue;
        if (hi + 0.3 > q.y1 - st.cornice * 1.5 + 0.2) {
          if (q.part === 5 && hi < q.y1 - 0.5) slab(m, w.e, [[c - hw - 0.1, hi], [c + hw + 0.1, hi], [c + hw + 0.22, hi + 0.3], [c - hw - 0.22, hi + 0.3]], 0, 0.16);
          continue;
        }
        if (win.trimBits & TRIM.lintel) slab(m, w.e, [[c - hw - 0.15, hi], [c + hw + 0.15, hi], [c + hw + 0.28, hi + 0.28], [c - hw - 0.28, hi + 0.28]], 0, 0.07);
        slab(m, w.e, [[c - 0.1, hi - 0.02], [c + 0.1, hi - 0.02], [c + 0.15, hi + 0.4], [c - 0.15, hi + 0.4]], 0, 0.12);
      }
    }
  }
}

function vestibule(k: MassSite) {
  const { m, lod } = k;
  for (const o of k.doors) {
    if (o.seat === undefined || o.seat > -0.1) continue;
    const e = o.wall.e, p = o.wall.fit?.panels.find((x) => x.depth < 0);
    if (!p) continue;
    const d = o.seat, y = o.ground + o.rise, head = y + o.h, a = o.s - o.w / 2 - 0.12, b = o.s + o.w / 2 + 0.12, top = p.y1;
    const glass: Surf = { s: SURF.glass, c: 0x1e262b }, frame: Surf = { s: SURF.plain, c: 0x15171a };
    const cells: [number, number, number, number][] = [[p.s0, a, y, top], [b, p.s1, y, top], [a, b, head + 0.1, top]];
    if (lod === 2) { m.paint(glass); for (const [s0, s1, y0, y1] of cells) m.wall(e, s0, s1, y0, y1, s0, y0, d + 0.03); continue; }
    const win = { ...k.detail.style.win, frame: frame.c };
    for (const [s0, s1] of [[p.s0, a], [b, p.s1]]) { k.pane(e, s0, s1, y + 0.3, head, d + 0.03, win); k.pane(e, s0, s1, head + 0.1, top, d + 0.03, win); }
    k.pane(e, a, b, head + 0.1, top, d + 0.03, win);
    m.paint(frame);
    const bar = (s0: number, s1: number, y0: number, y1: number) => lod ? m.wall(e, s0, s1, y0, y1, 0, 0, d + 0.1) : slab(m, e, [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], d, d + 0.1);
    for (const s of [p.s0 + 0.05, (p.s0 + a) / 2, a, b, (b + p.s1) / 2, p.s1 - 0.05]) bar(s - 0.05, s + 0.05, y, top);
    bar(o.s - 0.05, o.s + 0.05, head, top);
    bar(p.s0, p.s1, head, head + 0.14); bar(p.s0, p.s1, top - 0.1, top);
    bar(p.s0, a, y, y + 0.3); bar(b, p.s1, y, y + 0.3);
  }
}

function pipes(k: MassSite, w: Wall, list: number[]) {
  if (k.lod) return;
  k.m.paint(IRON);
  for (const s of list) box(k.m, w.e, s - 0.07, s + 0.07, k.mass.y0, k.mass.y1 - 0.7, 0.2);
}

function chimney(k: MassSite) {
  const { m, mass: q, lod } = k;
  const xs = q.poly[0].map((p) => p[0]), zs = q.poly[0].map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0;
  const brick = k.detail.style.wall;
  if (q.part === 7) {
    m.paint({ s: SURF.plain, c: 0x2a2a2a }); m.box(cx, q.y1, cz, sx - 0.5, 0.6, sz - 0.5, 1, 0, 3);
    m.paint(CAP); m.box(cx, q.y1 + 0.6, cz, sx + 0.2, 0.15, sz + 0.2, 1, 0, 0);
    if (lod < 2) { m.box(cx, q.y1 - 0.5, cz, sx + 0.1, 0.5, sz + 0.1); for (const i of [-1, 1]) for (const j of [-1, 1]) m.box(cx + i * (sx / 2 - 0.1), q.y1, cz + j * (sz / 2 - 0.1), 0.1, 0.6, 0.1, 1, 0, 3); }
    return;
  }
  if (lod === 2) return;
  m.paint(brick);
  m.box(cx, q.y1 - 2.6, cz, sx + 0.16, 0.3, sz + 0.16, 1, 0, 0);
  m.box(cx, q.y1 - 0.5, cz, sx + 0.2, 0.3, sz + 0.2, 1, 0, 0);
  if (lod) return;
  m.paint({ s: brick.s, c: shade(brick.c, 0.82) });
  for (const w of k.detail.walls) {
    const L = w.e.len, n = L > 2 ? 2 : 1, u = L / n;
    for (let i = 0; i < n; i++) m.wall(w.e, i * u + 0.35, (i + 1) * u - 0.35, q.y1 - 2.1, q.y1 - 0.75, 0, 0, 0.02);
  }
}

export default {
  id: 'osm:way/126563307',
  keepCorrections: true,
  style(st, { mass }) {
    st.bands = false;
    if (mass.part === 13 && st.ground) {
      st.floorH = 3.4; st.floors = 2;
      st.ground = { ...st.ground, h: 4.6, win: { ...st.ground.win, floorH: 4.6, sill: 1.8, h: 2.1 } };
      st.win = { ...st.win, floorH: 3.4, sill: 0.7, h: 2.1 };
    }
  },
  arrange(_city, model) {
    for (const d of model.detail!) {
      for (const w of d.walls) if (w.fit) w.fit.bands = [];
      const st = d.style, ids = d.ids.get(st);
      if (!st.ground || !ids) continue;
      d.style = { ...st, ground: { ...st.ground, frontOnly: true } };
      d.ids.set(d.style, ids);
    }
  },
  draw(k) {
    const { m, mass: q, lod } = k, p = q.part, b = k.model.base;
    if (q.kind === 'chimney') return chimney(k);
    if (p === 0 || p === 1 || p === 5) {
      courses(k, [b + 4.75], 0.3, 0.1, (w) => dressed(k, w));
      if (p === 5) courses(k, [b + 9.12], 0.3, 0.1);
      surrounds(k);
      if (p === 5) { pediments(k); for (const o of k.doors) if (o.main) doorway(k, o); }
      heads(k);
      if (p === 0) for (const w of k.detail.walls) if (w.e.nx > 0.9) pipes(k, w, w.runs.filter((r) => r.hide < q.y0).map((r) => (r.s0 < 20 ? 18.85 : 44.45)));
      return;
    }
    if (p === 6) {
      for (const g of k.detail.gables ?? []) if (lod < 2) { m.paint(STONE); for (const s of g.end.segs) { rake(m, g.end.e, [s.s0, s.y0], [s.s1, s.y1], 0.45, 0.45, lod === 0); if (!lod) { m.paint(STONE2); rake(m, g.end.e, [s.s0, s.y0 - 0.45], [s.s1, s.y1 - 0.45], 0.18, 0.18, true); m.paint(STONE); } } }
      vestibule(k);
      return;
    }
    if (p === 13) {
      for (const g of k.detail.roof.walls) {
        const e = g.e, S = (v: P3): Q => [(v[0] - e.a[0]) * e.tx + (v[2] - e.a[1]) * e.tz, v[1]];
        if (e.nz > -0.9 || lod === 2) continue;
        const pts = g.pts.map(S);
        m.paint(STONE);
        for (let i = 0; i < pts.length; i++) { const A = pts[i], B = pts[(i + 1) % pts.length]; if (Math.max(A[1], B[1]) > q.y1 + 0.1 && Math.abs(A[0] - B[0]) > 0.1) rake(m, e, A, B, 0.22, 0.12, lod === 0); }
      }
      for (const g of k.detail.gables ?? []) if (g.lights && lod < 2) {
        const L = g.lights, c = L.a + L.bw / 2, r = L.win.w / 2, y0 = L.y + L.win.sill;
        m.paint(STONE);
        ring(m, g.end.e, c, y0 + L.win.h - r, r, r + 0.25, 0.12, lod ? 6 : 10, 0, Math.PI, lod === 0);
      }
      return;
    }
    if (k.detail.roof.shape === 'flat') courses(k, [k.top - 0.3], 0.32, 0.08);
  },
} satisfies Site;
