import { MODE, SURF, at, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';


const STONE: Surf = { s: SURF.stone, c: 0xd3c8b4 };
const DIM: Surf = { s: SURF.stone, c: 0xb3a894 };
const BRICK: Surf = { s: SURF.brick, c: 0x7e4034 };
const WOOD: Surf = { s: SURF.plain, c: 0x4a302a };
const END = 28;
const MID: [number, number] = [-1143, -1040.6];

type Q = [number, number];

function dresser(k: MassSite, e: Edge) {
  const m = k.m, y = k.model.base, near = k.lod === 0, far = k.lod === 2;
  const flat = (a: number, b: number, lo: number, hi: number, o = 0.03) => m.wall(e, a, b, y + lo, y + hi, a, lo, far ? Math.max(o, 0.1) : o);
  const box = (a: number, b: number, lo: number, hi: number, d: number) => {
    if (b - a < 0.01) return;
    if (far || (!near && d < 0.2)) flat(a, b, lo, hi, Math.min(d, 0.1)); else m.relief(e, a, b, y + lo, y + hi, d, !near);
  };
  const quad = (p: Q[], o: number) => m.faceTo(p.map(([s, v]) => at(e, s, y + v, o)), e.nx, 0, e.nz);
  const seg = near ? 10 : 4;
  const arc = (c: number, sp: number, r: number, i: number): Q => { const t = Math.PI * (1 - i / seg); return [c + r * Math.cos(t), sp + r * Math.sin(t)]; };
  const ring = (c: number, sp: number, r0: number, r1: number, o: number) => {
    for (let i = 0; i < seg; i++) {
      const A = arc(c, sp, r0, i), B = arc(c, sp, r0, i + 1), Cc = arc(c, sp, r1, i + 1), D = arc(c, sp, r1, i);
      quad([A, B, Cc, D], o);
      if (near) {
        const t = Math.PI * (1 - (i + 0.5) / seg), nx = e.tx * Math.cos(t), nz = e.tz * Math.cos(t), ny = Math.sin(t);
        m.faceTo([at(e, A[0], y + A[1], 0), at(e, B[0], y + B[1], 0), at(e, B[0], y + B[1], o), at(e, A[0], y + A[1], o)], -nx, -ny, -nz);
        m.faceTo([at(e, D[0], y + D[1], 0), at(e, Cc[0], y + Cc[1], 0), at(e, Cc[0], y + Cc[1], o), at(e, D[0], y + D[1], o)], nx, ny, nz);
      }
    }
  };
  const fan = (c: number, sp: number, r: number, o: number) => quad(Array.from({ length: seg + 1 }, (_, i) => arc(c, sp, r, i)), o);
  const casing = (c: number, hw: number, lo: number, hi: number, t: number, d = 0.06) => {
    box(c - hw - t, c - hw, lo, hi, d); box(c + hw, c + hw + t, lo, hi, d); box(c - hw - t, c + hw + t, hi, hi + t, d);
  };
  return { m, y, near, far, flat, box, ring, fan, casing };
}

function cornice(k: MassSite, e: Edge, a: number, b: number, top: number, deep: number) {
  const d = dresser(k, e);
  d.m.paint(STONE);
  if (d.far) { d.flat(a, b, top - 1.05, top); return; }
  d.box(a, b, top - 1.05, top - 0.45, 0.05);
  d.box(a, b, top - 0.3, top + 0.02, deep);
  if (!d.far) d.box(a, b, top - 0.45, top - 0.3, deep * 0.5);
}

function plinth(k: MassSite, w: Wall) {
  const d = dresser(k, w.e);
  const gaps: Q[] = [...w.taken, ...k.doors.filter((o) => o.wall === w).map((o): Q => [o.s - o.w / 2, o.s + o.w / 2])].sort((p, q) => p[0] - q[0]);
  d.m.paint(STONE);
  let t = 0;
  for (const [a, b] of [...gaps, [w.e.len, w.e.len]]) { if (a > t) d.box(t, a, -2, 1.1, 0.07); t = Math.max(t, b); }
}

function attic(k: MassSite, e: Edge, a: number, b: number, top: number, h: number) {
  const d = dresser(k, e), y = d.y + top;
  d.m.paint(STONE);
  if (d.far) { d.flat(a, b, top, top + h); return; }
  d.m.ebox(e, a, b, y, y + h, -0.5, 0.02, 1);
  if (d.far) return;
  d.m.ebox(e, a, b, y + h, y + h + 0.14, -0.55, 0.1, 0);
}

function windows(w: Wall, base: number) {
  const out: { c: number; hw: number; lo: number; hi: number; arch: boolean; bw: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    for (let i = 0; i < p.n; i++) {
      const lo = p.base - base + p.win.sill;
      out.push({ c: p.a + (i + 0.5) * p.bw, hw: p.win.w / 2, lo, hi: lo + p.win.h, arch: p.win.mode === MODE.arched, bw: p.bw });
    }
  }
  return out.sort((p, q) => p.c - q.c);
}

function bay(k: MassSite, e: Edge, o: { c: number; hw: number; lo: number; hi: number }) {
  const d = dresser(k, e), { c, hw, lo, hi } = o;
  d.m.paint(STONE);
  if (lo < 5) {
    d.casing(c, hw, lo, hi, 0.3, 0.08);
    d.box(c - hw - 0.4, c + hw + 0.4, hi + 0.3, hi + 0.6, 0.14);
    d.box(c - hw - 0.55, c + hw + 0.55, hi + 0.6, hi + 0.78, 0.28);
  } else {
    d.casing(c, hw, lo, hi, 0.22);
    d.box(c - hw - 0.3, c + hw + 0.3, lo - 0.14, lo, 0.12);
    d.box(c - hw - 0.2, c + hw + 0.2, lo - 1.05, lo - 0.6, 0.04);
  }
}

function pier(k: MassSite, e: Edge, c: number, hw: number, from: number) {
  const d = dresser(k, e);
  d.m.paint(BRICK); d.box(c - hw, c + hw, from, 8.0, 0.14);
  d.m.paint(STONE);
  if (from < 1) d.box(c - hw - 0.1, c + hw + 0.1, 0.9, 1.5, 0.22);
  d.box(c - hw - 0.06, c + hw + 0.06, 8.0, 8.45, 0.2);
}

function niche(k: MassSite, e: Edge, c: number) {
  const d = dresser(k, e);
  d.m.paint(STONE);
  d.box(c - 0.6, c + 0.6, 1.0, 2.4, 0.06); d.fan(c, 2.4, 0.6, 0.06);
  d.box(c - 0.14, c + 0.14, 3.3, 3.8, 0.06);
  d.m.paint(DIM); d.flat(c - 0.4, c + 0.4, 1.15, 2.4, 0.08); d.fan(c, 2.4, 0.4, 0.08);
}

function wing(k: MassSite, w: Wall) {
  const e = w.e, d = dresser(k, e), { m } = d, base = k.model.base;
  const dist = (s: number) => Math.hypot(e.a[0] + e.tx * s - MID[0], e.a[1] + e.tz * s - MID[1]);
  const flip = dist(0) > dist(e.len);
  const S = (u: number) => (flip ? e.len - u : u);
  const R = (u0: number, u1: number): [number, number] => (flip ? [e.len - u1, e.len - u0] : [u0, u1]);
  const clear = (a: number, b: number) => !w.taken.some(([p, q]) => a < q && b > p);
  const [w0, w1] = R(0, END), [p0, p1] = R(END, e.len);
  plinth(k, w);
  cornice(k, e, 0, e.len, 9.5, 0.4);
  attic(k, e, p0, p1, 9.5, 1.1);
  m.paint(STONE);
  d.box(w0, w1, 5.6, 5.9, 0.1);
  let t = w0;
  for (const [a, b] of [...w.taken].sort((p, q) => p[0] - q[0])) { if (a > t) d.box(t, Math.min(a, w1), 4.4, 4.7, 0.05); t = Math.max(t, b); }
  if (t < w1) d.box(t, w1, 4.4, 4.7, 0.05);
  if (d.far) return;
  const ws = windows(w, base);
  const arches = ws.filter((o) => o.arch).map((o) => ({ ...o, foot: o.lo }));
  for (const o of k.doors) if (o.wall === w) {
    const ref = arches[0]; if (!ref) continue;
    const c = S(4.25), hw = ref.hw, top = o.ground + o.rise + o.h - base;
    arches.push({ ...ref, c, foot: 0 });
    m.paint(WOOD);
    d.flat(c - hw, c + hw, top, ref.hi - hw, 0.02);
    const pane = w.fit?.panels.find((q) => q.win?.mode === MODE.arched)?.win;
    if (pane) k.pane(e, c - hw, c + hw, d.y + ref.lo, d.y + ref.hi, 0.03, { ...pane, frame: 0x4a302a }, MODE.arched, w.style.wall);
    m.paint(WOOD); d.box(c - hw, c + hw, top, top + 0.15, 0.08);
    if (o.w / 2 < hw) { d.box(c - hw, o.s - o.w / 2, 0.1, top, 0.08); d.box(o.s + o.w / 2, c + hw, 0.1, top, 0.08); }
  }
  arches.sort((p, q) => p.c - q.c);
  m.paint(STONE);
  arches.forEach((o, i) => {
    const sp = o.hi - o.hw, gap = (o.bw - 2 * o.hw) / 2;
    d.ring(o.c, sp, o.hw, o.hw + gap, 0.1);
    for (const side of [-1, 1]) {
      const j = o.c + side * o.hw, f = j + side * gap;
      d.box(Math.min(j, f), Math.max(j, f), o.foot, sp, 0.1);
      const nb = arches[i + side];
      if (d.near && (side < 0 || !nb || nb.c - o.c > o.bw + 0.1)) d.box(Math.min(j, f + side * gap) - 0.04, Math.max(j, f + side * gap) + 0.04, sp - 0.16, sp, 0.15);
    }
  });
  for (const u of [1.5, 26.75]) if (clear(S(u) - 0.7, S(u) + 0.7)) niche(k, e, S(u));
  for (const o of ws) {
    if (o.arch) continue;
    const u = flip ? e.len - o.c : o.c;
    if (u > END) { bay(k, e, o); continue; }
    m.paint(STONE);
    if (o.hw > 0.45) d.casing(o.c, o.hw, o.lo, o.hi, 0.18);
  }
  const from = clear(p0, p1) ? 0.9 : 5;
  for (const u of [END + 0.45, (END + e.len) / 2, e.len - 0.45]) pier(k, e, S(u), 0.45, from);
}

function end(k: MassSite, w: Wall) {
  const e = w.e, base = k.model.base;
  plinth(k, w);
  cornice(k, e, 0, e.len, 9.5, 0.45);
  attic(k, e, 0, e.len, 9.5, 1.1);
  if (k.lod === 2) return;
  const ws = windows(w, base), up = ws.filter((o) => o.lo > 5);
  for (const o of ws) bay(k, e, o);
  for (const o of k.doors) if (o.wall === w) bay(k, e, { c: o.s, hw: o.w / 2 + 0.05, lo: o.ground + o.rise - base, hi: o.ground + o.rise + o.h - base + 0.05 });
  if (up.length) for (let i = 0; i <= up.length; i++) {
    const c = up[0].c + (i - 0.5) * up[0].bw;
    pier(k, e, Math.min(e.len - 0.45, Math.max(0.45, c)), 0.45, 0.9);
  }
}

function centre(k: MassSite, w: Wall) {
  const e = w.e, d = dresser(k, e), base = k.model.base;
  const open = w.runs.some((r) => r.hide < k.mass.y1 - 0.5);
  if (!open) return;
  if (k.mass.part === 3) {
    d.m.paint(STONE);
    if (Math.abs(e.nx) < 0.7) { d.flat(0, e.len, 9.5, 11.9); return; }
    d.box(0, e.len, 9.5, 10.15, 0.12); d.box(0, e.len, 11.4, 11.92, 0.14);
    for (const [a, b] of [[0, 1.2], [e.len - 1.2, e.len]]) d.box(a, b, 10.15, 11.4, 0.1);
    if (d.far) return;
    for (const o of windows(w, base)) { d.casing(o.c, o.hw, o.lo, o.hi, 0.2); if (o.c + o.bw < e.len - 1.2) d.box(o.c + o.bw / 2 - 0.3, o.c + o.bw / 2 + 0.3, 10.15, 11.4, 0.08); }
    return;
  }
  if (!w.taken.length) plinth(k, w);
  cornice(k, e, 0, e.len, 9.5, 0.5);
  const from = w.taken.length ? 5 : 0;
  d.m.paint(STONE);
  for (const [a, b] of [[0, 1.2], [e.len - 1.2, e.len]]) d.box(a, b, from, 8.45, 0.14);
  if (d.far) return;
  const ws = windows(w, base);
  for (const o of ws) {
    if (o.lo < 5) { d.casing(o.c, o.hw, o.lo, o.hi, 0.25, 0.08); continue; }
    d.casing(o.c, o.hw, o.lo, o.hi, 0.2);
    d.box(o.c - o.hw - 0.28, o.c + o.hw + 0.28, o.lo - 0.14, o.lo, 0.12);
    if (o.c + o.bw < e.len - 1.2) { const c = o.c + o.bw / 2; d.box(c - 0.35, c + 0.35, from, 8.0, 0.14); d.box(c - 0.45, c + 0.45, 8.0, 8.45, 0.22); }
  }
}

function porch(k: MassSite, w: Wall) {
  const e = w.e, d = dresser(k, e);
  if (e.nx > 0.7) return;
  d.m.paint(STONE);
  if (d.far) return;
  d.box(-0.1, e.len + 0.1, 4.8, 5.02, 0.25);
  d.box(0, e.len, 4.62, 4.8, 0.1);
  for (const p of w.fit?.portals ?? []) {
    const c = (p.s0 + p.s1) / 2, top = p.top - k.model.base;
    d.box(c - 0.16, c + 0.16, top - 0.15, top + 0.3, 0.14);
    for (const s of [p.s0 - 0.4, p.s1 + 0.4]) if (s > 0 && s < e.len) { d.box(s - 0.22, s + 0.22, 1.0, 3.9, 0.1); d.box(s - 0.32, s + 0.32, 3.9, 4.25, 0.18); }
  }
}

export default {
  id: 'osm:way/275859779',
  keepCorrections: true,
  style(st) { st.bands = false; st.cornice = 0; },
  draw(k) {
    const part = k.mass.part;
    for (const w of k.detail.walls) {
      if (w.ring) continue;
      if (part === 0 || part === 2) {
        if (Math.abs(w.e.nx) > 0.7) wing(k, w);
        else if (w.runs.some((r) => r.hide < k.mass.y1 - 0.5)) end(k, w);
      } else if (part === 1 || part === 3) centre(k, w);
      else if (part === 4 || part === 5) porch(k, w);
    }
  },
} satisfies Site;
