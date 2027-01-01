
import { SURF, at, pt2, type Door, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const IRON: Surf = { s: SURF.metal, c: 0x26272a };
const GLOW: Surf = { s: SURF.lamp, c: 0xffe2b0 };
const TRIM: Surf = { s: SURF.dressed, c: 0xb0a48c };
const DARK: Surf = { s: SURF.dressed, c: 0x847a68 };
const COPE: Surf = { s: SURF.dressed, c: 0x5f584d };
const STEP: Surf = { s: SURF.dressed, c: 0xa89f8e };
const SASH: Surf = { s: SURF.plain, c: 0x9a907c };
const CARVE: Surf = { s: SURF.dressed, c: 0x9a8e78 };
const PAVE: Surf = { s: SURF.concrete, c: 0xa39d92 };

const LIFT = 0.35, DECK = 1.9;

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function slab(m: MeshBuf, e: Edge, p: [number, number][], o0: number, o1: number) {
  m.faceTo(p.map(([s, y]) => at(e, s, y, o1)), e.nx, 0, e.nz);
  const cs = p.reduce((t, q) => t + q[0], 0) / p.length, cy = p.reduce((t, q) => t + q[1], 0) / p.length;
  p.forEach(([s, y], i) => {
    const [t, z] = p[(i + 1) % p.length], ds = (s + t) / 2 - cs, dy = (y + z) / 2 - cy;
    m.faceTo([at(e, s, y, o0), at(e, t, z, o0), at(e, t, z, o1), at(e, s, y, o1)], e.tx * ds, dy, e.tz * ds);
  });
}

function faces(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, which: string) {
  for (const c of which) {
    if (c === 'f') m.wall(e, s0, s1, y0, y1, s0, 0, o1);
    else if (c === 'b') m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
    else if (c === 'l' || c === 'r') { const s = c === 'l' ? s0 : s1, d = c === 'l' ? -1 : 1; m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d); }
    else { const y = c === 't' ? y1 : y0; m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, c === 't' ? 1 : -1, 0); }
  }
}

function farCornice(k: MassSite, walls: Wall[], top: number) {
  const m = k.m.paint(TRIM), y = top - 0.5, d = 0.42;
  for (const { e } of walls) {
    if (k.lod === 2 && e.len < 2) continue;
    const a = -d * 0.5, b = e.len + d * 0.5;
    m.wall(e, a, b, y + 0.3, top, a, 0, d);
    if (k.lod === 1) m.faceTo([at(e, 0, y, 0), at(e, e.len, y, 0), at(e, b, y + 0.3, d), at(e, a, y + 0.3, d)], e.nx, -1, e.nz);
  }
}

function unlamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const [lx, lz] = pt2(e, s, 0.1);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    const v0 = m.idx[i] * 10;
    if (Math.abs(f[v0] - lx) > 0.5 || Math.abs(f[v0 + 2] - lz) > 0.5) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, o = (f[v] - e.a[0]) * e.nx + (f[v + 2] - e.a[1]) * e.nz;
      inside = Math.abs(along(e, f[v], f[v + 2]) - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && o > -0.03 && o < 0.28;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function crest(k: MassSite, e: Edge, c: number, wall: Surf) {
  const { m, lod, top } = k, t = 0.3;
  const cuts: [number, number][] = [[c - 2.65, 0], [c - 2.25, LIFT], [c - 1.9, 0.65], [c - 0.65, 0.8], [c + 0.65, 0.65], [c + 1.9, LIFT], [c + 2.25, 0], [c + 2.65, LIFT], [e.len, 0]];
  let a = 0, h = LIFT;
  if (lod === 2) {
    m.paint(wall);
    m.wall(e, 0, e.len, top - 0.05, top + LIFT, 0, 0, 0.015);
    m.wall(e, c - 1.9, c + 1.9, top + LIFT, top + 0.7, 0, 0, 0.015);
    return;
  }
  if (lod === 1) {
    let prev = 0;
    for (const [b, next] of cuts) {
      if (h > 0) {
        m.paint(wall);
        faces(m, e, a, b, top - 0.05, top + h, -t, 0.015, 'fb');
        if (prev < h) faces(m, e, a, b, top + prev, top + h, -t, 0.015, 'l');
        if (next < h) faces(m, e, a, b, top + next, top + h, -t, 0.015, 'r');
      }
      m.paint(COPE).wall(e, a - 0.04, b + 0.04, top + h, top + h + 0.1, 0, 0, 0.07);
      prev = h; a = b; h = next;
    }
    m.paint(DARK).wall(e, c - 0.5, c + 0.5, top - 0.28, top + 0.72, 0, 0, 0.06);
    return;
  }
  for (const [b, next] of cuts) {
    if (h > 0) m.paint(wall).ebox(e, a, b, top - 0.05, top + h, -t, 0.015, 3);
    faces(m.paint(COPE), e, a - 0.04, b + 0.04, top + h, top + h + 0.1, -t - 0.04, 0.07, 'flrtu');
    if (next !== h && b < e.len) faces(m, e, b - 0.05, b + 0.05, top + Math.min(h, next), top + Math.max(h, next) + 0.1, -t - 0.03, 0.06, next > h ? 'fl' : 'fr');
    a = b; h = next;
  }
  const y = top + 0.22;
  m.paint(DARK).relief(e, c - 0.5, c + 0.5, y - 0.5, y + 0.5, 0.06);
  m.paint(TRIM);
  const oval: [number, number][] = Array.from({ length: 12 }, (_, i) => { const q = (i / 12) * Math.PI * 2; return [c + Math.cos(q) * 0.2, y + Math.sin(q) * 0.3]; });
  slab(m, e, oval, 0.06, 0.2);
  for (const s of [-1, 1]) {
    slab(m, e, [[c + s * 0.22, y + 0.36], [c + s * 0.42, y + 0.4], [c + s * 0.36, y], [c + s * 0.24, y + 0.05]], 0.06, 0.14);
    slab(m, e, [[c + s * 0.24, y - 0.05], [c + s * 0.34, y - 0.02], [c + s * 0.4, y - 0.4], [c + s * 0.2, y - 0.36]], 0.06, 0.13);
    faces(m, e, c - 0.14, c + 0.14, y + s * 0.38 - 0.06, y + s * 0.38 + 0.06, 0.06, 0.17, 'flru');
  }
}

function bracket(m: MeshBuf, e: Edge, s: number, y: number) {
  const prof: [number, number][] = [[0.3, y - 0.8], [0.42, y - 0.78], [0.46, y - 0.66], [0.42, y - 0.5], [0.5, y - 0.32], [0.66, y - 0.2], [0.72, y - 0.1], [0.72, y]];
  m.paint(TRIM);
  for (const d of [-1, 1]) {
    const x = s + d * 0.1;
    for (let i = 0; i < prof.length - 1; i++) {
      const [o0, h0] = prof[i], [o1, h1] = prof[i + 1];
      m.faceTo([at(e, x, h0, 0.2), at(e, x, h0, o0), at(e, x, h1, o1), at(e, x, h1, 0.2)], e.tx * d, 0, e.tz * d);
    }
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const [o0, h0] = prof[i], [o1, h1] = prof[i + 1];
    m.faceTo([at(e, s - 0.1, h0, o0), at(e, s + 0.1, h0, o0), at(e, s + 0.1, h1, o1), at(e, s - 0.1, h1, o1)], e.nx, -0.4, e.nz);
  }
  m.faceTo([at(e, s - 0.1, y - 0.8, 0.2), at(e, s + 0.1, y - 0.8, 0.2), at(e, s + 0.1, y - 0.8, 0.3), at(e, s - 0.1, y - 0.8, 0.3)], 0, -1, 0);
  m.paint(DARK).wall(e, s - 0.03, s + 0.03, y - 0.14, y - 0.04, 0, 0, 0.74);
}

function lantern(m: MeshBuf, e: Edge, x: number, y: number) {
  m.paint(IRON).wall(e, x - 0.06, x + 0.06, y - 0.05, y + 0.4, 0, 0, 0.04);
  faces(m, e, x - 0.02, x + 0.02, y + 0.12, y + 0.16, 0, 0.2, 'lru');
  m.paint(GLOW).ebox(e, x - 0.07, x + 0.07, y, y + 0.28, 0.18, 0.32, 3);
  m.paint(IRON);
  for (const a of [-1, 1]) {
    const q = x + a * 0.07, side = a < 0 ? 'l' : 'r';
    faces(m, e, q - 0.012, q + 0.012, y, y + 0.28, 0.17, 0.194, side);
    faces(m, e, q - 0.012, q + 0.012, y, y + 0.28, 0.31, 0.334, 'f' + side);
  }
  faces(m, e, x - 0.1, x + 0.1, y + 0.28, y + 0.33, 0.15, 0.35, 'flrtu');
  faces(m, e, x - 0.05, x + 0.05, y + 0.33, y + 0.4, 0.2, 0.3, 'flr');
  faces(m, e, x - 0.08, x + 0.08, y - 0.05, y, 0.17, 0.33, 'flru');
}

function portal(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, c = o.s, y0 = o.ground + o.rise, y1 = y0 + o.h, hw = o.w / 2, hy = y1 + 0.55;
  m.paint(TRIM);
  if (lod > 0) {
    faces(m, e, c - hw - 0.32, c - hw, y0 - 0.1, hy, 0, 0.24, 'fl');
    faces(m, e, c + hw, c + hw + 0.32, y0 - 0.1, hy, 0, 0.24, 'fr');
    faces(m, e, c - hw, c + hw, y1, hy, 0, 0.24, 'f');
    faces(m, e, c - hw - 0.6, c + hw + 0.6, hy, hy + 0.26, 0, 0.85, 'flru');
    return;
  }
  for (const s of [-1, 1]) {
    const x = c + s * (hw + 0.16);
    faces(m, e, x - 0.16, x + 0.16, y0 - 0.1, hy, 0, 0.24, 'flr');
    const i = c + s * (hw + 0.06), j = c + s * (hw + 0.24);
    faces(m, e, i - 0.06, i + 0.06, y0, y1 + 0.1, 0.24, 0.3, 'flr');
    faces(m, e, j - 0.05, j + 0.05, y0, hy, 0.24, 0.33, 'flr');
    faces(m, e, x - 0.19, x + 0.19, y0 - 0.1, y0 + 0.3, 0, 0.36, 'flrt');
    bracket(m, e, j, hy);
    m.paint(TRIM);
  }
  faces(m.paint(TRIM), e, c - hw, c + hw, y1, hy, 0, 0.24, 'fu');
  {
    faces(m, e, c - hw - 0.12, c + hw + 0.12, y1, y1 + 0.1, 0.2, 0.3, 'flru');
    m.paint(CARVE).wall(e, c - hw + 0.06, c + hw - 0.06, y1 + 0.16, hy - 0.1, 0, 0, 0.25);
    m.paint(TRIM);
    const cy = (y1 + 0.16 + hy - 0.1) / 2;
    slab(m, e, [[c, cy + 0.14], [c + 0.13, cy], [c, cy - 0.14], [c - 0.13, cy]], 0.25, 0.32);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = c + s * (0.22 + i * 0.12), r = 0.09 - i * 0.02, yy = cy + (i % 2 ? 0.04 : -0.03);
        slab(m, e, Array.from({ length: 6 }, (_, q): [number, number] => [x + Math.cos(q * 1.047) * r, yy + Math.sin(q * 1.047) * r * 0.8]), 0.25, 0.29 + (i % 2) * 0.01);
      }
    }
  }
  faces(m.paint(TRIM), e, c - hw - 0.55, c + hw + 0.55, hy, hy + 0.14, 0, 0.78, 'flru');
  faces(m, e, c - hw - 0.65, c + hw + 0.65, hy + 0.14, hy + 0.26, 0, 0.88, 'flrtu');
  faces(m.paint(DARK), e, c - hw - 0.45, c + hw + 0.45, hy - 0.06, hy, 0, 0.4, 'flru');
  m.paint(TRIM);
  slab(m, e, [[c - 1.05, hy + 0.26], [c + 1.05, hy + 0.26], [c + 0.8, hy + 0.6], [c - 0.8, hy + 0.6]], 0, 0.16);
  lantern(m, e, c + hw + 0.6, y0 + 1.75);
  lantern(m, e, c - hw - 0.52, y0 + 1.75);
}

function balustrade(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, h: number) {
  const m = k.m.paint(TRIM), len = Math.hypot(s1 - s0, o1 - o0);
  const beam = (lo: number, hi: number, w: number) => m.ebox(e, Math.min(s0, s1) - w, Math.max(s0, s1) + w, y + lo, y + hi, Math.min(o0, o1) - w, Math.max(o0, o1) + w);
  if (k.col) { beam(0, h, 0.12); return; }
  if (k.lod) { faces(m, e, Math.min(s0, s1) - 0.12, Math.max(s0, s1) + 0.12, y, y + h, Math.min(o0, o1) - 0.12, Math.max(o0, o1) + 0.12, s0 === s1 ? 'r' : 'f'); return; }
  beam(0, 0.12, 0.12); beam(h - 0.12, h, 0.14);
  const n = Math.max(1, Math.round(len / 0.26));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, [x, z] = pt2(e, s0 + (s1 - s0) * t, o0 + (o1 - o0) * t), span = h - 0.24;
    m.cyl(x, y + 0.12, z, 0.05, 0.08, span * 0.4, 5, false);
    m.cyl(x, y + 0.12 + span * 0.4, z, 0.08, 0.04, span * 0.6, 5, false);
  }
}

function terrace(k: MassSite, main: Door, wall: Surf) {
  const { m } = k, w = main.wall, e = w.e;
  const y = Math.max(...k.doors.filter((o) => o.wall === w).map((o) => o.ground + o.rise)) + 0.02;
  const a = 0.1, b = e.len - 0.05, s0 = main.s - 1.0, s1 = main.s + 1.0;
  if (!k.col && k.lod === 2) { m.paint(wall).wall(e, a, b, main.ground - 0.8, y + 0.65, a, 0, DECK); return; }
  if (k.col) m.paint(wall).ebox(e, a, b, main.ground - 0.8, y, -0.05, DECK, 1);
  else faces(m.paint(wall), e, a, b, main.ground - 0.8, y, -0.05, DECK, 'flr');
  if (!k.col) m.paint(PAVE).faceTo([at(e, a, y, 0), at(e, b, y, 0), at(e, b, y, DECK), at(e, a, y, DECK)], 0, 1, 0);
  D.steps(k, w, { s0, s1, top: y, out: DECK, landing: 0, ground: main.ground, rails: 'right', rail: 'iron', color: STEP });
  const f = DECK - 0.15, h = 0.65;
  const solid = (p: number, q: number, o0: number, o1: number) => {
    if (!k.col && k.lod) {
      const side = o1 - o0 > q - p ? 'l' : 'f';
      faces(m.paint(wall), e, p, q, y, y + h - 0.1, o0, o1, side);
      faces(m.paint(TRIM), e, p, q, y + h - 0.1, y + h, o0, o1, side);
      return;
    }
    m.paint(wall).ebox(e, p, q, y, y + h - 0.1, o0, o1, 3);
    m.paint(TRIM).ebox(e, p - 0.04, q + 0.04, y + h - 0.1, y + h, o0 - (o0 > 0.1 ? 0.04 : 0), o1 + 0.04);
  };
  solid(a, s0, DECK - 0.3, DECK);
  solid(a, a + 0.3, 0, DECK - 0.3);
  solid(s1, s1 + 0.8, DECK - 0.3, DECK);
  solid(b - 0.32, b, DECK - 0.32, DECK);
  balustrade(k, e, s1 + 0.92, f, b - 0.44, f, y, h);
  balustrade(k, e, b - 0.15, DECK - 0.44, b - 0.15, 0.12, y, h);
}

const depthOf = (w: Win, panel: boolean) => { const d = w.deep ? Math.max(0.1, w.recess) : Math.min(0.6, Math.max(0.16, w.recess + 0.02)); return panel ? Math.min(0.15, d) : d; };

function sashes(k: MassSite, w: D.Opening) {
  const win = w.win;
  if (!win || win.cols > 1) return;
  const e = w.wall.e, n = Math.max(1, win.group), gw = w.width / n, pad = n > 1 ? 0.12 : 0;
  const mid = w.y0 + w.height / 2, carved = !!k.m.facade?.carves(win);
  const o = w.o + (carved ? 0.02 - depthOf(win, w.zone === 'panel') : 0.015);
  k.m.paint(SASH);
  for (let i = 0; i < n; i++) {
    const a = w.s0 + i * gw + pad + 0.06, b = a + gw - 2 * pad - 0.12;
    for (let j = 1; j < 5; j++) { const s = a + ((b - a) * j) / 5; k.m.wall(e, s - 0.011, s + 0.011, mid, w.y1 - 0.05, 0, 0, o); }
  }
}

function runs(wins: D.Opening[]): D.Opening[] {
  const out: D.Opening[] = [];
  for (const w of wins) {
    const p = out[out.length - 1];
    if (p && Math.abs(p.y0 - w.y0) < 0.01 && w.s0 - p.s1 < 0.4) out[out.length - 1] = { ...D.opening(w.wall, p.s0, w.s1, w.y0, w.y1), left: p.left, right: w.right, below: p.below, above: p.above };
    else out.push(w);
  }
  return out;
}

function dress(k: MassSite, w: Wall, front: boolean) {
  if (k.lod > 1 || (k.lod === 1 && w.e.nx < 0.9 && w.e.nz < 0.9)) return;
  const wins = D.windows(k, w), groups = runs(wins);
  D.sill(k, groups, { kind: 'stone', color: TRIM, h: 0.14, d: 0.13, ext: 0.12 });
  if (k.lod > 0) return;
  if (front) D.head(k, groups, { kind: 'stone', color: TRIM, h: 0.16, d: 0.07, ext: 0.08 });
  for (const x of wins) sashes(k, x);
}

function chimney(k: MassSite, wall: Surf) {
  const w = k.detail.walls.find((q) => q.e.nz > 0.9 && q.e.len > 8);
  if (!w) return;
  const e = w.e, c = along(e, -181.9, -893), g = k.groundY(-181.9, -892.5), top = k.top + LIFT + 1.6;
  if (k.col) { k.m.ebox(e, c - 0.7, c + 0.7, g - 0.5, top, 0, 0.45); return; }
  const m = k.m.paint(wall), mid = k.model.base + 3.6;
  if (k.lod === 2) { faces(m, e, c - 0.55, c + 0.55, g - 0.5, top, -0.5, 0.5, 'flr'); return; }
  faces(m, e, c - 0.7, c + 0.7, g - 0.5, mid, -0.2, 0.45, k.lod ? 'flr' : 'flrt');
  faces(m, e, c - 0.5, c + 0.5, mid, top, -0.5, 0.5, 'flr');
  faces(m, e, c - 0.5, c + 0.5, k.mass.y1, top, -0.5, 0.5, 'b');
  faces(m.paint(COPE), e, c - 0.56, c + 0.56, top, top + 0.14, -0.56, 0.56, k.lod ? 'flr' : 'fblrtu');
}

export default {
  id: 'osm:way/511575868',
  keepCorrections: true,
  style(st) { st.bands = false; st.cornice = 0; },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', trim: true, noSign: true });
    for (const d of model.doors ?? []) {
      const e = d.wall.e;
      (model.terraces ??= []).push({ at: pt2(e, d.s, 1), tx: e.tx, tz: e.tz, hw: 0.5, hd: 0.5, top: d.ground + d.rise });
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    D.budget(k, [7500, 1400, 350]);
    const wall = k.detail.style.wall, walls = D.outerWalls(k, { min: 0.5 }), main = D.mainDoor(k);
    for (const o of k.doors) unlamp(k, o);
    chimney(k, wall);
    const cy = k.mass.y0 + 9.95;
    if (k.lod) farCornice(k, walls, cy);
    else D.cornice(k, walls, { kind: 'classic', y: cy, h: 0.5, d: 0.42, color: TRIM });
    for (const w of walls) {
      if (w === main?.wall) continue;
      const { e } = w, y0 = k.top - 0.05, y1 = k.top + LIFT;
      if (k.lod === 2) { if (e.len >= 2) k.m.paint(wall).wall(e, 0, e.len, y0, y1, 0, 0, 0.015); continue; }
      if (k.lod === 1) {
        faces(k.m.paint(wall), e, 0, e.len, y0, y1, -0.3, 0.015, 'fb');
        k.m.paint(COPE).wall(e, 0, e.len, y1, y1 + 0.1, 0, 0, 0.07);
        continue;
      }
      faces(k.m.paint(wall), e, 0, e.len, y0, y1, -0.3, 0.015, 'fblr');
      faces(k.m.paint(COPE), e, 0, e.len, y1, y1 + 0.1, -0.34, 0.07, 'fblrtu');
    }
    if (main) {
      const e = main.wall.e;
      terrace(k, main, wall);
      crest(k, e, main.s, wall);
      if (k.lod < 2) {
        portal(k, main);
        faces(k.m.paint(wall), e, main.s - 0.8, main.s + 0.8, main.ground + main.rise + main.h + 0.8, cy - 0.45, 0, 0.08, k.lod ? 'f' : 'flr');
      }
      if (k.lod < 2) for (const o of k.doors) if (!o.main) D.entrance(k, o, { kind: 'casing', head: 'plain', width: 0.2, d: 0.2, color: TRIM });
      dress(k, main.wall, true);
    }
    for (const w of walls) if (w !== main?.wall) dress(k, w, false);
  },
  collide(k) {
    if (k.index !== 0) return;
    chimney(k, k.detail.style.wall);
    const main = D.mainDoor(k);
    if (main) terrace(k, main, k.detail.style.wall);
  },
} satisfies Site;
