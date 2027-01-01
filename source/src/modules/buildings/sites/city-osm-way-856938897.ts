
import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe6e4dd };
const BOARD: Surf = { s: SURF.plain, c: 0xc9c6bd };
const METAL: Surf = { s: SURF.metal, c: 0xa9adae };
const CLAD: Surf = { s: SURF.seam, c: 0xc9cbcc };
const SHADE: Surf = { s: SURF.wood, c: 0x5a4a40 };
const IRON: Surf = { s: SURF.metal, c: 0x3b3a38 };
const RUST: Surf = { s: SURF.metal, c: 0x6e3a30 };
const FLUE: Surf = { s: SURF.brick, c: 0x8a5540 };

const CX = -362, LX0 = -354.9, LX1 = -339.2, LZ = 1484.5, LD = 3.6;
const q = (m: MeshBuf, p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9);

function profile(k: MassSite) {
  const r = k.detail.roof, rise = r.top - r.eave, hw = r.box.hw;
  const inset = hw * 0.4, knee = rise * 0.65;
  const y = (d: number) => r.eave + (d <= inset ? (d / inset) * knee : knee + ((Math.min(d, hw) - inset) / (hw - inset)) * (rise - knee));
  return { inset, knee, hw, rise, y };
}

function rake(m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, h: number, d: number) {
  const A = at(e, s0, y0, d), B = at(e, s1, y1, d), C = at(e, s1, y1 - h, d), E = at(e, s0, y0 - h, d);
  q(m, [A, B, C, E], e.nx, 0, e.nz);
  q(m, [at(e, s0, y0), at(e, s1, y1), B, A], 0, 1, 0);
  q(m, [at(e, s0, y0 - h), at(e, s1, y1 - h), C, E], 0, -1, 0);
}

function gableTrim(k: MassSite, w: Wall) {
  if (k.lod > 1) return;
  const { inset, knee, hw, rise } = profile(k), e = w.e, y = k.detail.roof.eave + 0.04, L = e.len;
  const pts: [number, number][] = [[0, y], [inset, y + knee], [hw, y + rise], [L - inset, y + knee], [L, y]];
  k.m.paint(WHITE);
  for (let i = 0; i < 4; i++) {
    const [a, p] = pts[i], [b, t] = pts[i + 1];
    if (k.lod) q(k.m, [at(e, a, p, 0.1), at(e, b, t, 0.1), at(e, b, t - 0.24, 0.1), at(e, a, p - 0.24, 0.1)], e.nx, 0, e.nz);
    else rake(k.m, e, a, p, b, t, 0.24, 0.14);
  }
}

function loftDoor(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, track = w * 0.45) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  if (k.lod > 0) { m.paint(BOARD).wall(e, a, b, y0, y1, 0, 0, 0.05); return; }
  m.paint(BOARD).relief(e, a, b, y0, y1, 0.06);
  m.paint(WHITE);
  const t = 0.16, d = 0.1, mid = (y0 + y1) / 2;
  const strip = (s0: number, s1: number, p: number, r: number) => m.wall(e, s0, s1, p, r, 0, 0, d);
  for (const s of [a, c - t / 2, b - t]) strip(s, s + t, y0, y1);
  for (const y of [y0, mid - t / 2, y1 - t]) m.wall(e, a, b, y, y + t, 0, 0, d + 0.01);
  for (const [l, r] of [[a + t, c - t / 2], [c + t / 2, b - t]]) for (const [lo, hi] of [[y0 + t, mid - t / 2], [mid + t / 2, y1 - t]])
    q(m, [at(e, l, lo, d), at(e, l + 0.2, lo, d), at(e, r, hi, d), at(e, r - 0.2, hi, d)], e.nx, 0, e.nz);
  m.paint(IRON).relief(e, a - track, b + track, y1 + 0.06, y1 + 0.18, 0.16, true);
}

function doorFrame(k: MassSite, w: Wall) {
  if (k.lod > 1) return;
  const m = k.m, e = w.e;
  for (const o of D.doorsOn(k, w)) {
    const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, top = y + o.h, d = 0.13;
    m.paint(BOARD).wall(e, a, b, y, top, 0, 0, 0.12);
    if (k.lod > 0) continue;
    m.paint(WHITE);
    const t = 0.18, mid = y + o.h * 0.45;
    for (const s of [a, o.s - t / 2, b - t]) m.wall(e, s, s + t, y, top, 0, 0, d);
    for (const v of [y, mid - t / 2, top - t]) m.wall(e, a, b, v, v + t, 0, 0, d + 0.01);
    for (const [l, r, f] of [[a + t, o.s - t / 2, 1], [b - t, o.s + t / 2, -1]])
      q(m, [at(e, l, y + t, d), at(e, l + f * 0.25, y + t, d), at(e, r, mid - t / 2, d), at(e, r - f * 0.25, mid - t / 2, d)], e.nx, 0, e.nz);
    m.relief(e, a - 0.22, a - 0.02, y, top + 0.02, 0.16, true); m.relief(e, b + 0.02, b + 0.22, y, top + 0.02, 0.16, true);
    m.relief(e, a - 0.22, b + 0.22, top + 0.02, top + 0.22, 0.16);
    m.paint(IRON).relief(e, a - 1.2, b + 1.2, top + 0.26, top + 0.38, 0.2, true);
  }
}

function dormer(k: MassSite, w: Wall, c: number) {
  const m = k.m, e = w.e, P = profile(k), st = k.detail.style;
  const hw = 1.15, o = -(P.inset - 1.15), y0 = P.y(-o) - 0.1, y1 = y0 + 1.35, back = -(P.inset + 0.9), yb = P.y(-back) + 0.02;
  const side: Surf = { s: SURF.siding, c: 0xcfcbc2 };
  m.paint(side).wall(e, c - hw, c + hw, y0, y1, 0, 0, o);
  for (const s of [-1, 1]) q(m, [at(e, c + s * hw, y0, o), at(e, c + s * hw, y1, o), at(e, c + s * hw, yb, back), at(e, c + s * hw, yb - 0.3, back)], e.tx * s, 0, e.tz * s);
  const ov = 0.12;
  m.paint(st.roof);
  q(m, [at(e, c - hw - ov, y1 - 0.02, o + ov), at(e, c + hw + ov, y1 - 0.02, o + ov), at(e, c + hw + ov, yb + 0.04, back), at(e, c - hw - ov, yb + 0.04, back)], e.nx * 0.2, 1, e.nz * 0.2);
  if (k.lod > 1) return;
  k.pane(e, c - 0.85, c + 0.85, y0 + 0.4, y1 - 0.2, o + 0.02, { ...st.win, cols: 2, rows: 1 });
  if (k.lod === 0) {
    m.paint(WHITE);
    m.ebox(e, c - 0.95, c + 0.95, y0 + 0.3, y0 + 0.4, o, o + 0.08, 1);
    m.wall(e, c - 0.95, c - 0.85, y0 + 0.4, y1 - 0.2, 0, 0, o + 0.05); m.wall(e, c + 0.85, c + 0.95, y0 + 0.4, y1 - 0.2, 0, 0, o + 0.05);
    m.wall(e, c - hw - ov, c + hw + ov, y1 - 0.14, y1, 0, 0, o + ov + 0.02);
  }
}

function vent(k: MassSite, x: number, z: number, y: number) {
  const m = k.m.paint(METAL), n = k.lod ? 4 : 8, c = y + 1.15;
  m.cyl(x, y - 0.3, z, 0.5, 0.36, 0.5, n, false);
  m.cyl(x, y + 0.2, z, 0.36, 0.36, k.lod ? 0.95 : 0.7, n, false);
  if (!k.lod) m.paint({ s: SURF.louver, c: 0x6d7072 }).cyl(x, y + 0.9, z, 0.34, 0.34, 0.3, n, false);
  m.paint(METAL).cyl(x, c, z, 0.62, 0.5, 0.25, n, false);
  m.cyl(x, c + 0.25, z, 0.5, 0.02, 0.3, n, false);
}

function hood(k: MassSite, w: Wall) {
  const o = D.mainDoor(k); if (!o) return;
  const m = k.m, e = w.e, P = profile(k), st = k.detail.style, a = o.s - 3.6, b = o.s + 3.6;
  const yf = k.mass.y1 - 0.05, of = 1.5, ob = -2.6, yb = P.y(2.6) + 0.03;
  m.paint(st.roof);
  q(m, [at(e, a, yf, of), at(e, b, yf, of), at(e, b, yb, ob), at(e, a, yb, ob)], e.nx * 0.5, 1, e.nz * 0.5);
  m.paint(SHADE);
  q(m, [at(e, a, yf - 0.12, of), at(e, b, yf - 0.12, of), at(e, b, yb - 0.12, ob), at(e, a, yb - 0.12, ob)], 0, -1, 0);
  m.paint(st.wall);
  for (const [s, d] of [[a + 0.2, -1], [b - 0.2, 1]]) {
    const yw = yf + ((yb - yf) * of) / (of - ob);
    q(m, [at(e, s, k.mass.y1 - 0.05, 0), at(e, s, yw - 0.1, 0), at(e, s, yb - 0.1, ob)], e.tx * d, 0, e.tz * d);
  }
  const yw = yf + ((yb - yf) * of) / (of - ob);
  m.wall(e, a + 0.2, b - 0.2, k.mass.y1 - 0.05, yw - 0.1, 0, 0, 0.01);
  if (k.lod > 1) return;
  m.paint(WHITE).ebox(e, a, b, yf - 0.2, yf + 0.02, of - 0.06, of + 0.02);
  for (const [s, d] of [[a, -1], [b, 1]]) q(m, [at(e, s, yf + 0.02, of), at(e, s, yb + 0.02, ob), at(e, s, yb - 0.2, ob), at(e, s, yf - 0.2, of)], e.tx * d, 0, e.tz * d);
  if (k.lod === 0) for (const s of [a + 0.6, b - 0.6]) m.beam(at(e, s, k.mass.y1 - 1.0, 0.05), at(e, s, yf + 0.1, of - 0.3), 0.14);
}

function leanTo(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, top = y0 + 2.9, z1 = LZ + LD;
  const bay = 2.2, posts = [0, 1, 2, 3].map((i) => LX0 + 0.15 + (i * (LX1 - LX0 - bay - 0.15)) / 3), pz = z1 - 0.2;
  if (k.col) {
    for (const x of posts) m.box(x, y0 - 0.5, pz, 0.2, 3.4, 0.2);
    m.box(LX1 - bay / 2, y0 - 0.5, LZ + LD / 2, bay, 3.4, LD - 0.1);
    m.box((LX0 + LX1) / 2, y0 - 0.5, LZ, LX1 - LX0, 3.6, 0.1);
    return;
  }
  m.paint({ s: k.detail.style.wall.s, c: 0x4f392f }); q(m, [[LX0, y0 - 0.6, LZ + 0.01], [LX1, y0 - 0.6, LZ + 0.01], [LX1, top + 0.1, LZ + 0.01], [LX0, top + 0.1, LZ + 0.01]], 0, 0, 1);
  m.paint(CLAD).box(LX1 - bay / 2 - 0.02, y0 - 0.5, LZ + LD / 2 - 0.05, bay - 0.04, 3.55, LD - 0.14, 1, 0, 3);
  m.paint(SHADE); q(m, [[LX0, top - 0.02, LZ], [LX1, top - 0.02, LZ], [LX1, top - 0.02, z1], [LX0, top - 0.02, z1]], 0, -1, 0);
  m.paint(WHITE);
  m.box((LX0 + LX1) / 2, top - 0.22, pz, LX1 - LX0 - 0.2, 0.22, 0.16, 1, 0, 2);
  for (const x of posts) {
    const g = k.groundY(x, pz);
    m.box(x, g - 0.4, pz, 0.16, top - g + 0.3, 0.16, 1, 0, 3);
    if (k.lod === 0) for (const d of [-1, 1]) if (x + d > LX0 && x + d < posts[3]) m.beam([x, top - 0.95, pz], [x + d * 0.75, top - 0.18, pz], 0.1);
  }
}

function earth(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const cell = k.lod ? 8 : 3, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const G = (i: number, j: number): P3 => {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
    return [x, k.groundY(x, z) + 0.06, z];
  };
  k.m.paint({ s: SURF.gravel, c: 0x6e5a45 });
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) q(k.m, [G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
  if (k.lod) return;
  const rim = (a: P3, b: P3, dx: number, dz: number) => {
    const o = (p: P3): P3 => [p[0] + dx * 0.4, k.groundY(p[0] + dx * 0.4, p[2] + dz * 0.4) - 0.08, p[2] + dz * 0.4];
    q(k.m, [a, b, o(b), o(a)], 0, 1, 0);
  };
  for (let i = 0; i < nx; i++) { rim(G(i, 0), G(i + 1, 0), 0, -1); rim(G(i, nz), G(i + 1, nz), 0, 1); }
  for (let j = 0; j < nz; j++) { rim(G(0, j), G(0, j + 1), -1, 0); rim(G(nx, j), G(nx, j + 1), 1, 0); }
}

function pens(k: MassSite) {
  if (k.lod > 1 && !k.col) return;
  const X = -369, XE = -340.6, ZS = 1496, ZW = 1493;
  if (!k.col) { earth(k, X, LZ, LX0, ZS); earth(k, LX0, LZ + LD, XE, ZS); earth(k, -395, LZ, X, ZW); earth(k, -395, 1476, -385.9, LZ); }
  const m = k.m.paint(RUST);
  const runs: [number, number, number, number][] = [
    [XE, LZ + LD, XE, ZS], [XE, ZS, -361, ZS], [-365, ZS, X, ZS], [X, ZS, X, LZ], [X, ZW, -378, ZW], [-381.5, ZW, -395, ZW], [-395, ZW, -395, 1476], [-395, 1476, -385.9, 1476],
  ];
  for (const [ax, az, bx, bz] of runs) {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, n = Math.ceil(L / (k.col ? 4 : 8));
    const P = (i: number, h: number): P3 => { const x = ax + (ux * L * i) / n, z = az + (uz * L * i) / n; return [x, k.groundY(x, z) + h, z]; };
    const postAt = (i: number) => { const [x, g, z] = P(i, 0); m.box(x, g - 0.3, z, 0.1, 1.95, 0.1, 1, 0, 3); };
    for (let i = 0; i < n; i++) {
      if (k.col) { const [x, g, z] = P(i + 0.5, 0); m.box(x, g - 0.4, z, L / n, 1.9, 0.1, ux, uz); continue; }
      for (const h of k.lod ? [0.9, 1.5] : [0.35, 0.65, 0.95, 1.25, 1.55]) {
        const f = [P(i, h), P(i + 1, h), P(i + 1, h + 0.07), P(i, h + 0.07)];
        q(m, f, -uz, 0, ux); q(m, f, uz, 0, -ux);
      }
      if (k.lod === 0) { postAt(i); postAt(i + 0.5); }
    }
    if (!k.col && k.lod === 0) postAt(n);
  }
}

function main(k: MassSite) {
  leanTo(k); pens(k);
  if (k.col) return;
  const S = facing(k, 0, 1), N = facing(k, 0, -1), E = facing(k, 1, 0), W = facing(k, -1, 0);
  if (!S || !N || !E || !W) return;
  const r = k.detail.roof, P = profile(k), y = k.mass.y0;
  hood(k, S);
  for (const d of [-18, -10, 10, 18]) { dormer(k, S, along(S.e, CX + d, LZ)); if (k.lod < 2) dormer(k, N, along(N.e, CX + d, LZ)); }
  for (const d of [-14, 14]) vent(k, CX + d, r.box.cz, r.top);
  k.m.paint(FLUE).box(CX + 4, r.top - 1, r.box.cz - 0.8, 0.7, 2.6, 0.7);
  if (k.lod === 0) k.m.paint({ s: SURF.concrete, c: 0x8d8a84 }).box(CX + 4, r.top + 1.6, r.box.cz - 0.8, 0.82, 0.12, 0.82, 1, 0, 0);
  if (k.lod < 2) for (const w of [S, N]) {
    const c = along(w.e, CX, LZ);
    for (const [a, b] of w === N ? [[0, c - 6], [c + 6, w.e.len]] : [[0, w.e.len]]) {
      const yk = r.eave + P.knee;
      q(k.m.paint(WHITE), [at(w.e, a, yk - 0.2, -P.inset + 0.2), at(w.e, b, yk - 0.2, -P.inset + 0.2), at(w.e, b, yk + 0.06, -P.inset + 0.02), at(w.e, a, yk + 0.06, -P.inset + 0.02)], w.e.nx, 0.6, w.e.nz);
    }
  }
  loftDoor(k, E.e, E.e.len / 2, 3.3, y + 3.6, y + 7.8, 1.0);
  if (k.lod < 2) for (const d of [-2.45, 2.45]) {
    const c = E.e.len / 2 + d;
    k.pane(E.e, c - 0.4, c + 0.4, y + 4.8, y + 6.6, 0.03, k.detail.style.win);
    D.surround(k, [D.opening(E, c - 0.4, c + 0.4, y + 4.8, y + 6.6, 0.03)], { casing: true, sill: 'wood', head: 'none', color: WHITE });
  }
  gableTrim(k, E); gableTrim(k, W);
  doorFrame(k, S); doorFrame(k, E);
  D.eaves(k, [S, N], { d: 0.35, fascia: 0.2, frieze: 0, color: WHITE, rakes: false });
  if (k.lod === 0) D.surround(k, D.windows(k, [S, E], { where: (o) => o.wall !== S || at(S.e, o.s, 0)[0] < LX0 - 0.6 }), { casing: true, sill: 'wood', head: 'none', color: WHITE });
}

export default {
  id: 'osm:way/856938897',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
    for (const o of model.doors ?? []) o.leaf = 'metal';
  },
  draw(k) {
    if (k.mass.part === 0) main(k);
    else if (k.mass.part === 1) {
      const N = facing(k, 0, -1); if (!N) return;
      gableTrim(k, N);
      D.sill(k, D.windows(k, N), { kind: 'wood', color: WHITE });
    } else if (k.mass.part === 2 && k.lod < 2) {
      for (const w of k.detail.walls) {
        const c = w.e.len / 2;
        k.m.paint({ s: SURF.siding, c: 0xa9a69e }).wall(w.e, c - 0.45, c + 0.45, k.mass.y1 - 2.0, k.mass.y1 - 0.6, 0, 0, 0.03);
        if (k.lod > 0) continue;
        k.m.paint(WHITE);
        k.m.relief(w.e, 0, 0.18, k.mass.y0, k.mass.y1, 0.05, true); k.m.relief(w.e, w.e.len - 0.18, w.e.len, k.mass.y0, k.mass.y1, 0.05, true);
        k.m.relief(w.e, 0, w.e.len, k.mass.y1 - 0.25, k.mass.y1, 0.08);
      }
    }
  },
  collide(k) { if (k.mass.part === 0) main(k); },
} satisfies Site;
