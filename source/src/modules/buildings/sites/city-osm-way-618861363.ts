import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const CONC = sf(0xb4afa6, SURF.concrete);

interface Porch {
  a: number; b: number;
    d: number;
    deck: number;
    clear: number;
  posts: number[]; pw?: number;
  wood: number; rail?: number; beam?: number; rim?: number; fascia?: number; soffit?: number;
  skirt: Surf; battens?: number; rimH?: number;
  tread: number; riser?: number; cheek?: Surf; stairRail?: number; iron?: boolean;
    st: number; sw: number;
    pad?: number;
  roof: 'hip' | 'under' | 'none'; rise?: number; oh?: number; beamH?: number;
  gable?: { a: number; b: number; rise: number; face: Surf };
    open?: 'l' | 'r';
  side?: number;
    pipes?: [number, number][];
    vents?: [number, number, number, number][];
    walk?: number;
    run?: number;
    solid?: boolean;
    beds?: [number, number, number, number, number][];
    spouts?: [number, number, number][];
    casing?: number;
    tails?: number;
    dormerRise?: number;
    returns?: [number, number, number, number][];
  fences?: [number, number, number, number, number][];
    fasciaH?: number;
    sloped?: boolean;
    frontTails?: boolean;
    railW?: number; gap?: number;
    padW?: number; padD?: number;
    slats?: number;
    walkW?: number;
    hedges?: [number, number, number, number, number][];
    shrubs?: [number, number, number, number][];
    wrap?: [number, number];
    boards?: [number, number, number, number, number, number, number][];
    trim?: [number, number, number, number, number, number, number][];
    lite?: 'strip' | 'grid';
    cross?: [number, number, number, number, number, number];
    stacks?: [number, number, number, number][];
}

class Pen {
  m: MeshBuf; e: Edge; lod: number; fine: boolean;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.lod = k.lod; this.fine = k.fine && k.lod === 0; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  f(s0: number, s1: number, y0: number, y1: number, o: number, k = 1) {
    this.m.faceTo([this.p(s0, y0, o), this.p(s1, y0, o), this.p(s1, y1, o), this.p(s0, y1, o)], this.e.nx * k, 0, this.e.nz * k);
  }
  c(s: number, o0: number, o1: number, y0: number, y1: number, k: number) {
    this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * k, 0, this.e.tz * k);
  }
  h(s0: number, s1: number, o0: number, o1: number, y: number, k = 1) {
    this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, k, 0);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 7) {
    this.f(s0, s1, y0, y1, o1); this.c(s0, o0, o1, y0, y1, -1); this.c(s1, o0, o1, y0, y1, 1);
    if (!(mask & 1)) this.h(s0, s1, o0, o1, y0, -1);
    if (!(mask & 2)) this.h(s0, s1, o0, o1, y1);
    if (!(mask & 4)) this.f(s0, s1, y0, y1, o0, -1);
  }
  strip(s0: number, o0: number, s1: number, o1: number, y0: number, y1: number, dy = 0) {
    const q = [this.p(s0, y0, o0), this.p(s1, y0 + dy, o1), this.p(s1, y1 + dy, o1), this.p(s0, y1, o0)];
    this.m.face(q); this.m.face(q.reverse());
  }
  bar(s0: number, o0: number, s1: number, o1: number, y0: number, y1: number, w: number) {
    const hw = w / 2;
    if (this.lod) { this.strip(s0, o0, s1, o1, y0, y1); return; }
    if (Math.abs(o1 - o0) < 1e-3) this.box(Math.min(s0, s1), Math.max(s0, s1), y0, y1, o0 - hw, o0 + hw, 0);
    else this.box(s0 - hw, s0 + hw, y0, y1, Math.min(o0, o1), Math.max(o0, o1), 0);
  }
}

function railing(P: Pen, s0: number, o0: number, s1: number, o1: number, y: number, col: Surf) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.3) return;
  P.use(col);
  P.bar(s0, o0, s1, o1, y + 0.86, y + 0.93, 0.14);
  P.bar(s0, o0, s1, o1, y + 0.08, y + 0.14, 0.08);
  const gap = P.fine ? 0.17 : P.lod ? 0.6 : 0.35, n = Math.max(1, Math.round(len / gap));
  const ds = (s1 - s0) / len, dd = (o1 - o0) / len;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * len, s = s0 + ds * t, o = o0 + dd * t, w = P.lod ? 0.05 : 0.025;
    if (P.fine) P.box(s - w, s + w, y + 0.14, y + 0.86, o - w, o + w, 3);
    else P.strip(s - ds * w, o - dd * w, s + ds * w, o + dd * w, y + 0.14, y + 0.86);
  }
}

function flight(P: Pen, map: (u: number, v: number) => [number, number], w: number, top: number, foot: number, Q: Porch, ground: number) {
  const rise = top - foot, n = Math.max(2, Math.round(rise / 0.18)), r = rise / n, t = Q.run ?? 0.29, run = (n - 1) * t;
  const pt = (u: number, y: number, v: number) => { const [s, o] = map(u, v); return P.p(s, y, o); };
  const dir = (u: number, v: number): [number, number] => { const [s0, o0] = map(0, 0), [s1, o1] = map(u, v); return [P.e.tx * (s1 - s0) + P.e.nx * (o1 - o0), P.e.tz * (s1 - s0) + P.e.nz * (o1 - o0)]; };
  const [vx, vz] = dir(0, 1), [ux, uz] = dir(1, 0), hw = w / 2, m = P.m;
  const tread = sf(Q.tread, SURF.wood), riser = sf(Q.riser ?? shade(Q.tread, 0.85)), cheek = Q.cheek ?? sf(Q.wood);
  const low = ground - 0.6;
  if (P.lod) {
    P.use(tread); m.faceTo([pt(-hw, top, 0), pt(hw, top, 0), pt(hw, foot + r * 0.5, run), pt(-hw, foot + r * 0.5, run)], vx, 1, vz);
    if (P.lod < 2) { P.use(riser); m.faceTo([pt(-hw, low, run), pt(hw, low, run), pt(hw, foot + r * 0.5, run), pt(-hw, foot + r * 0.5, run)], vx, 0, vz); }
  } else for (let i = 0; i < n; i++) {
    const y = top - i * r, v = i * t;
    P.use(riser); m.faceTo([pt(-hw, i === n - 1 ? low : y - r, v + 0.005), pt(hw, i === n - 1 ? low : y - r, v + 0.005), pt(hw, y, v + 0.005), pt(-hw, y, v + 0.005)], vx, 0, vz);
    if (i) {
      P.use(tread); m.faceTo([pt(-hw, y, v - t), pt(hw, y, v - t), pt(hw, y, v + 0.03), pt(-hw, y, v + 0.03)], 0, 1, 0);
      m.faceTo([pt(-hw, y - 0.04, v + 0.03), pt(hw, y - 0.04, v + 0.03), pt(hw, y, v + 0.03), pt(-hw, y, v + 0.03)], vx, 0, vz);
    }
  }
  for (const k of [-1, 1]) {
    const u = k * hw;
    P.use(cheek);
    m.faceTo([pt(u, low, 0), pt(u, low, run), pt(u, foot + r, run), pt(u, top, 0)], ux * k, 0, uz * k);
    if (P.lod === 2) continue;
    const rc = sf(Q.stairRail ?? Q.rail ?? Q.wood, Q.iron ? SURF.metal : SURF.plain), uu = k * (hw + (Q.iron ? -0.08 : 0.06));
    P.use(rc);
    const y0 = top + 0.9, y1 = foot + r + 0.9;
    if (P.lod) { const q = [pt(uu, y0 - 0.1, 0), pt(uu, y1 - 0.1, run), pt(uu, y1, run), pt(uu, y0, 0)]; m.face(q); m.face(q.reverse()); continue; }
    m.beam(pt(uu, y0, 0), pt(uu, y1, run), Q.railW ?? (Q.iron ? 0.045 : Q.solid ? 0.16 : 0.1));
    if (Q.solid) {
      for (const j of [-1, 1]) m.faceTo([pt(uu + j * 0.05, top - 0.2, 0), pt(uu + j * 0.05, foot + r - 0.2, run), pt(uu + j * 0.05, y1, run), pt(uu + j * 0.05, y0, 0)], ux * j, 0, uz * j);
      const [s, o] = map(uu, run); P.box(s - 0.1, s + 0.1, low, y1 + 0.1, o - 0.1, o + 0.1, 1);
      continue;
    }
    m.beam(pt(uu, y0 - 0.72, 0), pt(uu, y1 - 0.72, run), Q.iron ? 0.03 : 0.06);
    if (!Q.iron) {
      m.beam(pt(uu, top - 0.08, 0), pt(uu, foot + r - 0.08, run), 0.16);
      const [s, o] = map(uu, run), nw = Q.railW ? 0.065 : 0.08; P.box(s - nw, s + nw, low, y1 + 0.08, o - nw, o + nw, 1);
    } else { m.beam(pt(uu, foot + r, run - 0.05), pt(uu, y1, run - 0.05), 0.04); m.beam(pt(uu, top, 0.05), pt(uu, y0, 0.05), 0.04); }
    const nb = Math.max(2, Math.round(run / (P.fine ? (Q.gap ?? (Q.iron ? 0.2 : 0.16)) : 0.4)));
    for (let i = 1; i < nb; i++) {
      const v = (i / nb) * run, yy = y0 + (y1 - y0) * (i / nb), [s, o] = map(uu, v), bw = Q.iron ? 0.012 : 0.022;
      if (P.fine) P.box(s - bw, s + bw, yy - 0.72, yy, o - bw, o + bw, 3);
      else { const q = [pt(uu, yy - 0.72, v - bw), pt(uu, yy - 0.72, v + bw), pt(uu, yy, v + bw), pt(uu, yy, v - bw)]; m.face(q); m.face(q.reverse()); }
    }
  }
  return run;
}

const runOf = (rise: number, t = 0.29) => (Math.max(2, Math.round(rise / 0.18)) - 1) * t;

function groundAt(k: MassSite, e: Edge, s: number, o: number) { const [x, z] = pt2(e, s, o); return k.groundY(x, z); }

function layout(k: MassSite, e: Edge, Q: Porch) {
  const y = k.model.base + Q.deck, g = groundAt(k, e, Q.st, Q.d + 1.5), pad = Q.pad ?? 0, foot = g + pad * 0.15;
  return { y, g, foot, cy: y + Q.clear, run: runOf(y - foot, Q.run) };
}

function roofAt(k: MassSite, e: Edge, s: number, o: number) {
  const [x, z] = pt2(e, s, o);
  let y = -1e9;
  k.model.detail!.forEach((d, i) => { const b = k.model.masses[i].box; if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) y = Math.max(y, d.roof.heightAt(x, z)); });
  return y > -1e8 ? y : k.detail.roof.heightAt(x, z);
}

function holes(k: MassSite, e: Edge, o: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const d of k.model.detail!) for (const w of d.walls) {
    if (w.e.nx * e.nx + w.e.nz * e.nz < 0.95) continue;
    const dx = w.e.a[0] - e.a[0], dz = w.e.a[1] - e.a[1];
    if (Math.abs(dx * e.nx + dz * e.nz - o) > 0.2) continue;
    const sh = dx * e.tx + dz * e.tz;
    for (const p of w.fit?.panels ?? []) if (p.win) { const c = sh + p.a + p.bw / 2, y0 = p.base + p.win.sill; out.push([c - p.win.w / 2, c + p.win.w / 2, y0, y0 + p.win.h]); }
  }
  return out;
}

function bush(k: MassSite, P: Pen, s: number, o: number, rs: number, ro: number, h: number, i: number) {
  const g = groundAt(k, P.e, s, o), m = k.m, n = k.lod ? 5 : 7, hh = h * (0.93 + ((i * 7) % 5) * 0.035);
  const ring = (f: number, t: number, j: number): P3 => { const a = ((j % n) / n) * Math.PI * 2 + i, w = 1 + (((j % n) * 5 + i * 3) % 4) * 0.05; return P.p(s + Math.cos(a) * rs * f * w, g + hh * t, o + Math.sin(a) * ro * f * w); };
  const lv: [number, number][] = k.lod ? [[0.9, -0.05], [1, 0.7]] : [[0.8, -0.05], [1, 0.35], [0.95, 0.72], [0.6, 0.95]];
  const c = P.p(s, g + hh, o), mid = P.p(s, g + hh * 0.4, o);
  m.paint(sf(i % 2 ? 0x4a6a2c : 0x55752f, SURF.foliage));
  for (let j = 0; j < n; j++) {
    for (let l = 0; l < lv.length - 1; l++) {
      const q = [ring(lv[l][0], lv[l][1], j), ring(lv[l][0], lv[l][1], j + 1), ring(lv[l + 1][0], lv[l + 1][1], j + 1), ring(lv[l + 1][0], lv[l + 1][1], j)];
      m.faceTo(q, q[0][0] - mid[0], q[2][1] - mid[1], q[0][2] - mid[2]);
    }
    const [f, t] = lv[lv.length - 1];
    m.faceTo([ring(f, t, j), ring(f, t, j + 1), c], 0, 1, 0);
  }
}

function crossGable(k: MassSite, P: Pen, Q: Porch) {
  const [a, b, h, rise, back, pr] = Q.cross!, e = P.e, m = k.m, st = k.model.detail![0].style, y = k.model.base + h, c = (a + b) / 2, top = y + rise;
  const fas = sf(Q.fascia ?? 0xe8e6e0), oh = 0.4, sl = rise / ((b - a) / 2);
  P.use(st.wall); m.faceTo([P.p(a, y - 0.02, pr), P.p(b, y - 0.02, pr), P.p(c, top, pr)], e.nx, 0, e.nz);
  const fo = pr + 0.4;
  for (const [s0, kk] of [[a - oh, -1], [b + oh, 1]] as [number, number][]) {
    const y0 = y - oh * sl + 0.08, y1 = top + 0.1;
    P.use(st.roof); m.faceTo([P.p(s0, y0, fo), P.p(c, y1, fo), P.p(c, y1, -back), P.p(s0, y0, -back)], e.tx * kk, 1, e.tz * kk);
    if (k.lod === 2) continue;
    P.use(fas);
    m.faceTo([P.p(s0, y0, fo), P.p(c, y1, fo), P.p(c, y1 - 0.22, fo), P.p(s0, y0 - 0.22, fo)], e.nx, 0, e.nz);
    m.faceTo([P.p(s0, y0 - 0.22, fo), P.p(c, y1 - 0.22, fo), P.p(c, y1 - 0.22, -1), P.p(s0, y0 - 0.22, -1)], 0, -1, 0);
    P.c(s0, -1, fo, y0 - 0.22, y0, kk);
    P.box(Math.min(s0, s0 - kk * 1.0), Math.max(s0, s0 - kk * 1.0), y0 - 0.3, y0 - 0.05, pr - 0.5, fo + 0.02, 4);
  }
  if (k.lod < 2) {
    const w = 0.3, y0 = y + 0.55, y1 = y0 + 0.8;
    P.use(fas).f(c - w - 0.1, c + w + 0.1, y0 - 0.1, y1 + 0.1, pr + 0.03);
    k.pane(e, c - w, c + w, y0, y1, pr + 0.05, { ...st.win, frame: 0xf0eee8 }, MODE.punched);
  }
}

function porch(k: MassSite, o: Door, Q: Porch) {
  const e = o.wall.e, P = new Pen(k, e), m = k.m, st = k.model.detail!.reduce((p, d) => (d.roof.top > p.roof.top ? d : p)).style;
  const { y, g, foot, cy, run } = layout(k, e, Q), low = Math.min(g, o.ground) - 1;
  const wood = sf(Q.wood), rail = sf(Q.rail ?? Q.wood), rim = sf(Q.rim ?? Q.wood), rimH = Q.rimH ?? 0.25;
  const { a, b, d } = Q, pw = (Q.pw ?? 0.22) / 2, po = d - pw - 0.04;

  if (k.lod === 2) P.use(Q.skirt).box(a, b, low, y, 0, d, 5);
  else {
    P.use(Q.skirt).box(a + 0.04, b - 0.04, low, y - rimH, 0, d - 0.04, 7);
    P.use(rim).box(a, b, y - rimH, y, 0, d, 6);
    P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(a, b, 0, d, y);
  }
  if (Q.battens !== undefined && Q.slats && k.lod < 2) {
    P.use(sf(Q.battens));
    const gap = Q.slats * (k.lod ? 2.5 : 1), w = gap * 0.22;
    for (let s = a + gap / 2; s < b - 0.05; s += gap) { if (Math.abs(s - Q.st) < Q.sw / 2) continue; P.f(s - w, s + w, low, y - rimH, d - 0.025); }
    if (!k.lod) for (let oo = gap / 2; oo < d - 0.05; oo += gap) { P.c(a + 0.025, oo - w, oo + w, low, y - rimH, -1); P.c(b - 0.025, oo - w, oo + w, low, y - rimH, 1); }
  } else if (Q.battens !== undefined && k.lod === 0) {
    P.use(sf(Q.battens));
    const n = Math.max(2, Math.round((b - a) / 1.6));
    for (let i = 0; i <= n; i++) { const s = a + 0.1 + ((b - a - 0.2) * i) / n; P.box(s - 0.07, s + 0.07, low, y - rimH, d - 0.04, d, 7); }
    for (const [s, kk] of [[a, -1], [b, 1]]) for (const oo of [d / 2]) P.box(kk < 0 ? s : s - 0.04, kk < 0 ? s + 0.04 : s, low, y - rimH, oo - 0.07, oo + 0.07, 3);
  }

  const hw = Q.sw / 2;
  if (Q.side) {
    const L = Q.side, o1 = d + L;
    if (k.lod === 2) P.use(Q.skirt).box(Q.st - hw, Q.st + hw, low, y, d, o1, 5);
    else {
      P.use(Q.skirt).box(Q.st - hw, Q.st + hw, low, y - rimH, d - 0.05, o1 - 0.04, 7);
      P.use(rim).box(Q.st - hw, Q.st + hw, y - rimH, y, d - 0.05, o1, 6);
      P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(Q.st - hw, Q.st + hw, d, o1, y);
    }
    if (Q.battens !== undefined && k.lod === 0) { P.use(sf(Q.battens)); for (const s of [Q.st - hw + 0.07, Q.st, Q.st + hw - 0.07]) P.box(s - 0.07, s + 0.07, low, y - rimH, o1 - 0.04, o1, 7); }
    flight(P, (u, v) => [Q.st + hw + v, d + L / 2 + u], L, y, foot, Q, g);
    if (k.lod < 2) { railing(P, Q.st - hw, o1 - 0.07, Q.st + hw, o1 - 0.07, y, rail); railing(P, Q.st - hw + 0.07, d, Q.st - hw + 0.07, o1 - 0.07, y, rail); }
    if (k.lod < 2) P.use(CONC).box(Q.st + hw + run - 0.1, Q.st + hw + run + 1.0, low, foot, d - 0.1, o1 + 0.1, 1);
  } else {
    flight(P, (u, v) => [Q.st + u, d + v], Q.sw, y, foot, Q, g);
    const pad = Q.pad ?? 0;
    const xw = Q.padW ?? 0.35, pd = Q.padD ?? 1.1;
    if (pad && k.lod < 2) for (let i = 0; i < pad; i++) P.use(CONC).box(Q.st - hw - xw - i * 0.05, Q.st + hw + xw + i * 0.05, low, foot - i * 0.15, d + run - 0.2, d + run + pd * (i + 1), 5);
  }
  if (Q.wrap) {
    const [ww, wl] = Q.wrap, s0 = b - ww;
    if (k.lod === 2) P.use(Q.skirt).box(s0, b, low, y, -wl, 0, 1);
    else {
      P.use(Q.skirt).box(s0, b - 0.04, low, y - rimH, -wl, 0.01, 7);
      P.use(rim).box(s0, b, y - rimH, y, -wl, 0.01, 6);
      P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(s0, b, -wl, 0.01, y);
      railing(P, b - pw - 0.04, -wl, b - pw - 0.04, 0.02, y, rail);
    }
  }

  P.use(wood);
  for (const s of Q.posts) {
    if (k.lod === 2) { P.strip(s - pw, po, s + pw, po, y, cy); continue; }
    P.box(s - pw, s + pw, y, cy, po - pw, po + pw, 3);
    if (P.fine) {
      P.box(s - pw - 0.03, s + pw + 0.03, y, y + 0.2, po - pw - 0.03, po + pw + 0.03, 1);
      const cap = Q.roof === 'hip' ? cy - (Q.beamH ?? 0.28) : cy;
      P.box(s - pw - 0.03, s + pw + 0.03, cap - 0.1, cap, po - pw - 0.03, po + pw + 0.03, 2);
    }
  }
  if (!Q.posts.length && k.lod < 2) for (const s of [a + pw + 0.04, b - pw - 0.04, Q.st - hw - 0.06, Q.st + hw + 0.06]) P.box(s - 0.06, s + 0.06, y, y + 1.0, po - 0.06, po + 0.06, 1);
  if (k.lod < 2) {
    railing(P, a + pw, po, Q.st - hw, po, y, rail);
    railing(P, Q.st + hw, po, b - pw, po, y, rail);
    if (Q.open !== 'l') railing(P, a + pw + 0.04, 0.02, a + pw + 0.04, po, y, rail);
    if (Q.open !== 'r') railing(P, b - pw - 0.04, 0.02, b - pw - 0.04, po, y, rail);
  }

  if (Q.roof === 'under') P.use(sf(Q.soffit ?? 0xe6e3dc)).h(a, b, 0, d, cy - 0.01, -1);
  if (Q.roof === 'hip') {
    const bh = Q.beamH ?? 0.28, oh = Q.oh ?? 0.45, rise = Q.rise ?? 0.6, beam = sf(Q.beam ?? Q.wood), fas = sf(Q.fascia ?? 0xe8e6e0);
    if (k.lod < 2) P.use(beam).box(a, b, cy - bh, cy, po - pw, po + pw, 2);
    if (k.lod < 2) { P.box(a + 0.04, a + 0.04 + 2 * pw, cy - bh, cy, 0, po - pw, 6); P.box(b - 0.04 - 2 * pw, b - 0.04, cy - bh, cy, 0, po - pw, 6); }
    const A = a - oh, B = b + oh, D = d + oh, fy = k.lod === 2 ? cy : cy + (Q.fasciaH ?? 0.2);
    const sof = sf(Q.soffit ?? 0xe6e3dc);
    if (Q.sloped && k.lod < 2) {
      const ey = cy - (rise * (D - po)) / D, th = Q.fasciaH ?? 0.12;
      P.use(sof).h(a, b, 0, po, cy, -1);
      m.faceTo([P.p(a, cy, po), P.p(b, cy, po), P.p(B, ey, D), P.p(A, ey, D)], 0, -1, 0);
      m.faceTo([P.p(a, cy, 0), P.p(a, cy, po), P.p(A, ey, D), P.p(A, ey, 0)], 0, -1, 0);
      m.faceTo([P.p(b, cy, 0), P.p(b, cy, po), P.p(B, ey, D), P.p(B, ey, 0)], 0, -1, 0);
      P.use(fas).box(A, B, ey, ey + th, 0, D, 7);
      if (k.lod === 0 && Q.tails !== undefined) {
        P.use(sf(Q.tails));
        const step = P.fine ? 0.4 : 0.8;
        for (let s = a + 0.2; s < b - 0.1; s += step) m.beam(P.p(s, cy - 0.03, po + pw), P.p(s, ey - 0.02, D - 0.03), 0.06);
        for (let oo = 0.3; oo < po; oo += step) { m.beam(P.p(a, cy - 0.03, oo), P.p(A + 0.03, ey - 0.02, oo), 0.06); m.beam(P.p(b, cy - 0.03, oo), P.p(B - 0.03, ey - 0.02, oo), 0.06); }
      }
    } else {
      P.use(sof).h(A, B, 0, D, cy, -1);
      if (k.lod < 2) P.use(fas).box(A, B, cy, fy, 0, D, 7);
      if (P.fine && Q.tails !== undefined) { P.use(sf(Q.tails)); for (let s = A + 0.25; s < B - 0.2; s += 0.4) P.box(s - 0.025, s + 0.025, cy - 0.05, cy, po + pw, D - 0.02, 6); }
    }
    const ry = Q.sloped && k.lod < 2 ? cy - (rise * (D - po)) / D + (Q.fasciaH ?? 0.12) : fy;
    const ins = Math.min(1.3, (B - A) / 4);
    P.use(st.roof);
    const ty = Q.sloped ? cy + 0.12 + (rise * po) / D : fy + rise;
    m.faceTo([P.p(A, ry, D), P.p(B, ry, D), P.p(B - ins, ty, 0), P.p(A + ins, ty, 0)], 0, 1, 0);
    m.faceTo([P.p(A, ry, D), P.p(A + ins, ty, 0), P.p(A, ry, 0)], 0, 1, 0);
    m.faceTo([P.p(B, ry, D), P.p(B - ins, ty, 0), P.p(B, ry, 0)], 0, 1, 0);
    if (Q.gable) {
      const G = Q.gable, c = (G.a + G.b) / 2, top = fy + G.rise, fo = d + 0.05;
      P.use(G.face); m.faceTo([P.p(G.a, fy, fo), P.p(G.b, fy, fo), P.p(c, top, fo)], e.nx, 0, e.nz);
      P.use(st.roof);
      m.faceTo([P.p(G.a - 0.3, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top + 0.1, 0), P.p(G.a - 0.3, fy - 0.15, 0)], -e.tx, 1, -e.tz);
      m.faceTo([P.p(G.b + 0.3, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top + 0.1, 0), P.p(G.b + 0.3, fy - 0.15, 0)], e.tx, 1, e.tz);
      if (k.lod < 2) {
        P.use(fas);
        for (const [s0, kk] of [[G.a - 0.3, -1], [G.b + 0.3, 1]] as [number, number][]) {
          m.faceTo([P.p(s0, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top - 0.12, D + 0.05), P.p(s0, fy - 0.37, D + 0.05)], e.nx, 0, e.nz);
          m.faceTo([P.p(s0, fy - 0.37, D + 0.05), P.p(c, top - 0.12, D + 0.05), P.p(c, top - 0.12, fo), P.p(s0, fy - 0.37, fo)], 0, -1, 0);
          P.box(Math.min(s0, s0 - kk * 0.9), Math.max(s0, s0 - kk * 0.9), fy - 0.37, fy - 0.12, fo, D + 0.06, 4);
          if (P.fine && Q.tails !== undefined) {
            P.use(sf(Q.tails));
            for (let t = 0.25; t < 0.95; t += 0.14) { const ss = s0 + (c - s0) * t, yy = fy - 0.37 + (top - 0.12 - fy + 0.37) * t - 0.05; P.box(ss - 0.03, ss + 0.03, yy - 0.08, yy, fo, D, 6); }
            P.use(fas);
          }
        }
      }
    }
  } else if (Q.roof === 'under' && k.lod < 2) {
    P.use(sf(Q.fascia ?? 0xe8e6e0)).box(a - 0.03, b + 0.03, cy - 0.05, cy + 0.2, 0, d + 0.03, 7);
  }

  const slab = (s0: number, s1: number, o0: number, o1: number, lift: number) => {
    const n = Math.max(1, Math.ceil((o1 - o0) / 2.5)), q = (s: number, oo: number) => P.p(s, groundAt(k, e, s, oo) + lift, oo);
    for (let i = 0; i < n; i++) { const v0 = o0 + ((o1 - o0) * i) / n, v1 = o0 + ((o1 - o0) * (i + 1)) / n; m.faceTo([q(s0, v0), q(s1, v0), q(s1, v1), q(s0, v1)], 0, 1, 0); }
  };
  if (k.lod < 2) for (const [s0, s1, o0, o1, c] of Q.beds ?? []) { P.use(sf(c, SURF.gravel)); slab(s0, s1, o0, o1, 0.05); }
  if (Q.walk && k.lod < 2) {
    const v0 = d + run + (Q.padD ?? 1.1) * (Q.pad ?? 0) - 0.05, ww = Q.walkW ?? Math.min(0.9, Math.max(0.7, hw));
    if (Q.walk > v0 + 0.3) { P.use(sf(0xb0aba2, SURF.concrete)); slab(Q.st - ww, Q.st + ww, v0, Q.walk, 0.07); }
  }
  if (k.lod < 2) {
    for (const [s0, s1, o0, o1, h] of Q.hedges ?? []) {
      const n = Math.max(1, Math.round((s1 - s0) / 1.1));
      for (let i = 0; i < n; i++) bush(k, P, s0 + ((s1 - s0) * (i + 0.5)) / n, (o0 + o1) / 2, ((s1 - s0) / n) * 0.68, (o1 - o0) / 2, h, i);
    }
    (Q.shrubs ?? []).forEach(([s, oo, r, h], i) => bush(k, P, s, oo, r, r, h, i + 3));
  }
  if (k.lod < 2) for (const [s0, s1, y0, y1, o0, o1, c] of Q.trim ?? []) P.use(sf(c)).box(s0, s1, k.model.base + y0, k.model.base + y1, o0, o1, 4);
  if (k.lod === 0) for (const [s0, s1, y0, y1, oo, c, gap] of Q.boards ?? []) {
    P.use(sf(c));
    const n = Math.round((s1 - s0) / gap);
    for (let i = 0; i <= n; i++) {
      const s = s0 + 0.04 + ((s1 - s0 - 0.08) * i) / n;
      let spans: [number, number][] = [[k.model.base + y0, k.model.base + y1]];
      for (const [l, r, lo, hi] of holes(k, e, oo)) if (s > l - 0.16 && s < r + 0.16) spans = spans.flatMap(([u, v]): [number, number][] => [[u, Math.min(v, lo - 0.1)], [Math.max(u, hi + 0.14), v]]);
      for (const [u, v] of spans) if (v - u > 0.1) P.box(s - 0.035, s + 0.035, u, v, oo, oo + 0.025, 7);
    }
  }
  if (k.lod < 2) for (const [s, oo, w, h] of Q.stacks ?? []) {
    const yy = roofAt(k, e, s, oo);
    P.use(sf(0x7a4a3c, SURF.brick)).box(s - w / 2, s + w / 2, yy - 1, yy + h, oo - w / 2, oo + w / 2, 3);
    P.use(CONC).box(s - w / 2 - 0.05, s + w / 2 + 0.05, yy + h, yy + h + 0.1, oo - w / 2 - 0.05, oo + w / 2 + 0.05, 0);
  }
  if (Q.cross) crossGable(k, P, Q);
  if (k.lod === 0) {
    P.use(sf(0xe8e6e0));
    for (const [s, oo, h] of Q.spouts ?? []) { const gg = groundAt(k, e, s, oo + 0.3); P.box(s - 0.04, s + 0.04, gg + 0.15, k.model.base + h, oo, oo + 0.08, 7); P.box(s - 0.04, s + 0.04, gg + 0.08, gg + 0.16, oo, oo + 0.4, 5); }
  }
  if (k.lod < 2) for (const [s, dir, h, oo] of Q.returns ?? []) {
    const yy = k.model.base + h, s1 = s + dir * 0.75;
    P.use(sf(Q.fascia ?? 0xe8e6e0)).box(Math.min(s, s1), Math.max(s, s1), yy - 0.3, yy - 0.02, oo, oo + 0.45, 4);
  }
  if (k.lod < 2) for (const [s, oo] of Q.pipes ?? []) {
    const yy = roofAt(k, e, s, oo);
    const [x, z] = pt2(e, s, oo);
    P.use(sf(0x9a9a98, SURF.metal)); m.cyl(x, yy - 0.2, z, 0.05, 0.05, 0.5, 6);
  }
  if (Q.casing !== undefined && k.lod === 0) {
    P.use(sf(Q.casing));
    for (const q of k.doors) if (q.wall === o.wall) {
      const l = q.s - q.w / 2, r = q.s + q.w / 2, t = y + q.h;
      m.relief(e, l - 0.16, r + 0.16, t + 0.1, t + 0.16, 0.22);
      if (Q.lite) {
        P.use(sf(0x39444a, SURF.glass));
        if (Q.lite === 'strip') P.f(q.s - 0.09, q.s + 0.09, y + 0.5, t - 0.25, 0.115);
        else {
          const gl = l + 0.18, gr = r - 0.18, g0 = y + 1.05, g1 = t - 0.2;
          P.f(gl, gr, g0, g1, 0.115); P.use(sf(q.color));
          for (const i of [1, 2]) { const ss = gl + ((gr - gl) * i) / 3, yy = g0 + ((g1 - g0) * i) / 3; P.f(ss - 0.02, ss + 0.02, g0, g1, 0.125); P.f(gl, gr, yy - 0.02, yy + 0.02, 0.13); }
        }
        P.use(sf(Q.casing));
      }
    }
  }
  if (k.lod < 2) for (const [s, h, r, oo] of Q.vents ?? []) {
    const yy = k.model.base + h, arc = (rr: number, off: number) => Array.from({ length: 9 }, (_, i) => P.p(s + rr * Math.cos((i / 8) * Math.PI), yy + rr * Math.sin((i / 8) * Math.PI), off));
    P.use(sf(0xeeece6)); m.faceTo(arc(r, oo + 0.06), e.nx, 0, e.nz);
    P.box(s - r - 0.03, s + r + 0.03, yy - 0.07, yy, oo, oo + 0.09, 4);
    P.use(sf(0x8e8a82, SURF.louver)); m.faceTo(arc(r - 0.1, oo + 0.08), e.nx, 0, e.nz);
    if (P.fine) { P.use(sf(0xc8c4bc)); for (let h2 = 0.1; h2 < r - 0.15; h2 += 0.1) { const w = Math.sqrt((r - 0.1) ** 2 - h2 ** 2); P.f(s - w, s + w, yy + h2, yy + h2 + 0.035, oo + 0.1); } }
  }

  for (const [s0, o0, s1, o1, c] of Q.fences ?? []) {
    if (k.lod === 2) break;
    const gg = groundAt(k, e, (s0 + s1) / 2, (o0 + o1) / 2), len = Math.hypot(s1 - s0, o1 - o0);
    P.use(sf(c, SURF.wood));
    if (P.fine) {
      const n = Math.round(len / 0.2);
      for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 0.8) / n; P.strip(s0 + (s1 - s0) * t0, o0 + (o1 - o0) * t0, s0 + (s1 - s0) * t1, o0 + (o1 - o0) * t1, gg - 0.3, gg + 1.8); }
      P.use(sf(shade(c, 0.8), SURF.wood)); for (const hh of [0.4, 1.5]) m.beam(P.p(s0, gg + hh, o0 - 0.04), P.p(s1, gg + hh, o1 - 0.04), 0.07);
    } else P.strip(s0, o0, s1, o1, gg - 0.3, gg + 1.8);
  }
}


function dress(k: MassSite, Q: Porch) {
  if (k.lod || !k.fine) return;
  const m = k.m;
  if (Q.casing !== undefined) for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.n !== 1 || p.depth) continue;
    const c = p.a + p.bw / 2, l = c - p.win.w / 2, r = c + p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    m.paint(sf(Q.casing));
    m.relief(w.e, l - 0.14, r + 0.14, y0 - 0.07, y0, 0.09);
    m.relief(w.e, l - 0.13, r + 0.13, y1, y1 + 0.12, 0.06);
    m.relief(w.e, l - 0.1, l, y0, y1, 0.04, true); m.relief(w.e, r, r + 0.1, y0, y1, 0.04, true);
  }
  if (Q.tails !== undefined) {
    m.paint(sf(Q.tails));
    const lerp = (a: P3, b: P3, t: number, dy = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t];
    for (const { q, inner } of k.detail.roof.eaves) {
      if (inner) continue;
      if (Q.frontTails) { const o = (k.model.doors ?? [])[0]; if (o && (q[3][0] - q[0][0]) * o.wall.e.nx + (q[3][2] - q[0][2]) * o.wall.e.nz < 0.2) continue; }
      const len = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), n = Math.floor(len / 0.6);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, a = lerp(q[0], q[1], t, -0.2), b = lerp(q[3], q[2], t, -0.2);
        m.beam(a, lerp(a, b, 0.92), 0.07);
      }
    }
  }
}

function solid(k: MassSite, o: Door, Q: Porch) {
  const e = o.wall.e, P = new Pen(k, e), m = k.m, { y, g, cy, run } = layout(k, e, Q), hw = Q.sw / 2, { a, b, d } = Q;
  P.box(a, b, g - 1, y, 0, d, 5);
  if (Q.wrap) { P.box(b - Q.wrap[0], b, g - 1, y, -Q.wrap[1], 0, 5); P.strip(b - 0.15, -Q.wrap[1], b - 0.15, 0, y, y + 0.95); }
  const ramp = (map: (u: number, v: number) => [number, number], w: number, r: number) => {
    const pt = (u: number, yy: number, v: number) => { const [s, oo] = map(u, v); return P.p(s, yy, oo); };
    const h = w / 2;
    m.faceTo([pt(-h, y, 0), pt(h, y, 0), pt(h, g, r + 0.3), pt(-h, g, r + 0.3)], 0, 1, 0);
    for (const u of [-h, h]) { const q = [pt(u, g - 0.5, 0), pt(u, y, 0), pt(u, g, r + 0.3), pt(u, g - 0.5, r + 0.3)]; m.face(q); m.face(q.reverse()); }
  };
  if (Q.side) {
    P.box(Q.st - hw, Q.st + hw, g - 1, y, d, d + Q.side, 5);
    ramp((u, v) => [Q.st + hw + v, d + Q.side! / 2 + u], Q.side, run);
    P.strip(Q.st - hw, d + Q.side - 0.07, Q.st + hw, d + Q.side - 0.07, y, y + 0.95);
    P.strip(Q.st - hw + 0.07, d, Q.st - hw + 0.07, d + Q.side, y, y + 0.95);
  } else ramp((u, v) => [Q.st + u, d + v], Q.sw, run + (Q.pad ?? 0) * 0.6);
  const po = d - 0.15;
  if (Q.st - hw > a + 0.3) P.strip(a + 0.15, po, Q.st - hw, po, y, y + 0.95);
  if (Q.st + hw < b - 0.3) P.strip(Q.st + hw, po, b - 0.15, po, y, y + 0.95);
  if (Q.open !== 'l') P.strip(a + 0.15, 0, a + 0.15, po, y, y + 0.95);
  if (Q.open !== 'r') P.strip(b - 0.15, 0, b - 0.15, po, y, y + 0.95);
  if (Q.roof === 'hip') P.box(a, b, cy - 0.2, cy + 0.3, 0, d, 4);
  for (const [s0, o0, s1, o1] of Q.fences ?? []) P.strip(s0, o0, s1, o1, g - 0.5, g + 1.8);
}

function porchSite(id: string, Q: Porch, more?: (k: MassSite, P: Pen) => void): Site {
  const main = (ds: Door[]) => ds.find((o) => o.main) ?? ds[0];
  return {
    id, keepCorrections: true,
    arrange(_c, model: Model) {
      const o = main(model.doors ?? []);
      if (!o) return;
      for (const q of model.doors!) {
        if (q.wall !== o.wall) continue;
        q.kind = 'flush'; q.ground = model.base + Q.deck - 0.05; q.rise = 0.05; q.ramp = false;
        q.span = q === o ? Q.b - Q.a : q.w + 1; q.depth = Q.d; q.cols = undefined; q.shade = undefined; q.fit = undefined;
        if (model.columns) model.columns = model.columns.filter((c) => c.door !== q);
      }
      if (Q.dormerRise !== undefined) for (const d of model.detail ?? []) for (const w of d.walls) for (const D of w.fit?.dormers ?? []) D.rise = Q.dormerRise;
    },
    draw(k) {
      dress(k, Q);
      const o = k.index === k.model.masses.length - 1 ? main(k.model.doors ?? []) : undefined;
      if (!o) return;
      porch({ ...k, doors: k.model.doors!.filter((q) => q.mass === o.mass) }, o, Q); more?.(k, new Pen(k, o.wall.e));
    },
    collide(k) { const o = k.doors.find((q) => q.main); if (o) solid(k, o, Q); },
  };
}

export default porchSite('osm:way/618861363', {
  a: 8.6,
  b: 11.4,
  d: 1.2,
  deck: 0.5,
  clear: 2.5,
  posts: [],
  wood: 0xa08a70,
  rimH: 0.18,
  skirt: sf(0x5a5048, SURF.wood),
  tread: 0xa08a70,
  st: 10.0,
  sw: 1.1,
  roof: 'none',
  walk: 7.6,
  walkW: 0.6,
  casing: 0xefede7,
  lite: 'grid',
  pipes: [[3.8, -4.2], [3.1, -2.2]],
  spouts: [[0.2, 0.0, 3.2]],
  beds: [[3.8, 8.4, 0.0, 1.0, 0x6e5c48]],
  trim: [[9.05, 9.35, 1.65, 1.85, 0.0, 0.1, 0x222222]],
});
