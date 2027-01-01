import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const GREEN: Surf = { s: SURF.plain, c: 0x6f8a7c };
const CREAM: Surf = { s: SURF.plain, c: 0xd9d2ba };
const ROSE: Surf = { s: SURF.plain, c: 0xa8808a };
const PURPLE: Surf = { s: SURF.shingle_wood, c: 0x7a6878 };
const ROOF: Surf = { s: SURF.shingle, c: 0x55545a };
const DECK: Surf = { s: SURF.wood, c: 0x6e6a66 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2c2c };
const GLASS: Surf = { s: SURF.glass, c: 0x2c343a };
const STONE: Surf = { s: SURF.concrete, c: 0xa8a49c };
const FASCIA: Surf = { s: SURF.plain, c: 0x4f5f5a };
const DOORWOOD: Surf = { s: SURF.plain, c: 0x4a2c26 };

const XW = 1138.5, XE = 1147.4, ZS = -732.2, ZN = -737.8, CH = 1.6, DOOR = 1139.4;
const POSTS: XZ[] = [[XW + 0.12, -734.4], [XW + 0.12, ZS - 0.12], [DOOR + 0.85, ZS - 0.12], [1142.1, ZS - 0.12], [1143.95, ZS - 0.12], [XE - CH, ZS - 0.12], [XE - 0.12, ZS - CH], [XE - 0.12, -735.8], [XE - 0.12, ZN + 0.12]];
const OPEN = 1;

const p3 = (q: XZ, y: number): P3 => [q[0], y, q[1]];

function disc(m: MeshBuf, e: Edge, s: number, y: number, r: number, o: number, n = 12) {
  const q: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; q.push(at(e, s + Math.cos(a) * r, y + Math.sin(a) * r, o)); }
  m.faceTo(q, e.nx, 0, e.nz);
}

function pent(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, d: number, rise: number, lod: number, ext = d) {
  m.paint(ROOF).faceTo([at(e, s0 - ext, y, d), at(e, s1 + ext, y, d), at(e, s1, y + rise, -0.02), at(e, s0, y + rise, -0.02)], e.nx, 1, e.nz);
  if (lod === 2) return;
  m.paint(GREEN).faceTo([at(e, s0 - ext, y - 0.14, d), at(e, s1 + ext, y - 0.14, d), at(e, s1, y - 0.14, 0), at(e, s0, y - 0.14, 0)], 0, -1, 0);
  m.wall(e, s0 - ext, s1 + ext, y - 0.14, y, 0, 0, d);
}

function levels(k: MassSite) {
  const d = k.model.doors?.find((o) => o.main);
  const g = d ? d.ground : k.model.base, f = g + (d?.rise ?? 0.8) + 0.01;
  return { g, f, c: f + 2.75 };
}

function deck(m: MeshBuf, g: number, f: number, lod = 0) {
  const y = g - 0.5;
  if (lod === 2) {
    m.faceTo([[XW, f, ZS], [XE, f, ZS], [XE, f, ZN], [XW, f, ZN]], 0, 1, 0);
    m.faceTo([[XW, y, ZS], [XE, y, ZS], [XE, f, ZS], [XW, f, ZS]], 0, 0, 1);
    m.faceTo([[XE, y, ZS], [XE, y, ZN], [XE, f, ZN], [XE, f, ZS]], 1, 0, 0);
    m.faceTo([[XW, y, -736.6], [XW, y, ZS], [XW, f, ZS], [XW, f, -736.6]], -1, 0, 0);
    return;
  }
  m.box((XW + 1140.3) / 2, y, (-736.6 + ZS) / 2, 1140.3 - XW, f - y, ZS + 736.6);
  m.box((1140.3 + XE - CH) / 2, y, (-734.6 + ZS) / 2, XE - CH - 1140.3, f - y, ZS + 734.6);
  m.box((1145 + XE) / 2, y, (ZN + ZS - CH) / 2, XE - 1145, f - y, ZS - CH - ZN);
  m.box((XE - CH + 1145) / 2, y, -734.2, 1145 - (XE - CH), f - y, 0.8);
  m.faceTo([[XE - CH, f, ZS], [XE, f, ZS - CH], [XE - CH, f, ZS - CH]], 0, 1, 0);
}

function stair(m: MeshBuf, g: number, f: number, col: boolean) {
  const a = POSTS[OPEN][0] + 0.1, b = POSTS[OPEN + 1][0] - 0.1, n = Math.max(1, Math.ceil((f - g) / 0.18)), t = 0.3;
  if (col) { m.faceTo([[a, f, ZS], [b, f, ZS], [b, g, ZS + n * t], [a, g, ZS + n * t]], 0, 1, 0); return; }
  for (let i = 1; i < n; i++) m.box((a + b) / 2, g - 0.4, ZS + (i - 0.5) * t, b - a, f - ((f - g) * i) / n - g + 0.4, t);
}

function strip(m: MeshBuf, e: Edge, q: [number, number][], o = 0) {
  const pts = q.map(([s, y]) => at(e, s, y, o));
  m.faceTo(pts, e.nx, 0, e.nz); m.faceTo(pts, -e.nx, 0, -e.nz);
}

function arch(m: MeshBuf, e: Edge, s0: number, s1: number, c: number, fine: boolean) {
  const L = s1 - s0, mid = (s0 + s1) / 2, R = L / 2, drop = Math.min(0.75, R * 0.95), t = fine ? 0.1 : 0.13, n = fine ? 10 : 4;
  const P = (i: number, g: number): [number, number] => { const a = (i / n) * Math.PI; return [mid - (R + g) * Math.cos(a), c - drop - 0.04 + (drop + g) * Math.sin(a)]; };
  m.paint(GREEN);
  for (let i = 0; i < n; i++) {
    const a = P(i, -t), b = P(i + 1, -t), d = P(i + 1, 0), f = P(i, 0);
    if (fine) {
      strip(m, e, [a, b, d, f], 0.025);
      const inward = mid - (a[0] + b[0]) / 2;
      m.faceTo([at(e, a[0], a[1], -0.03), at(e, b[0], b[1], -0.03), at(e, b[0], b[1], 0.03), at(e, a[0], a[1], 0.03)], e.tx * inward, -1, e.tz * inward);
    } else m.faceTo([a, b, d, f].map(([s, y]) => at(e, s, y)), e.nx, 0, e.nz);
  }
  if (!fine) return;
  m.paint(CREAM);
  for (const sg of [1, -1]) {
    const s = sg > 0 ? s0 : s1, k = Math.min(1, R / 0.8);
    const a = (0.24) * Math.PI, u = mid - sg * (R - 0.02) * Math.cos(a), v = c - drop - 0.04 + (drop - 0.02) * Math.sin(a);
    strip(m, e, [[s, c - 0.1], [u - sg * 0.025, v - 0.02], [u + sg * 0.025, v + 0.02], [s + sg * 0.05, c - 0.04]], 0.01);
    strip(m, e, [[s, c - 0.04], [s + sg * 0.16 * k, c - 0.04], [s, c - 0.18]]);
    strip(m, e, [[s, c - drop - 0.02], [s + sg * 0.1, c - drop - 0.02], [s + sg * 0.04, c - drop - 0.24]]);
  }
}

function porch(k: MassSite) {
  const m = k.m, { g, f, c } = levels(k), fine = k.lod === 0, top = c + 0.3, hi = top + 0.75;
  m.paint(DECK); deck(m, g, f, k.lod);
  m.paint(STONE); stair(m, g, f, !fine);
  const o = 0.3, r = 1.9;
  const A: XZ = [XW - o, ZS + o], B: XZ = [XE - CH + o * 0.4, ZS + o], C: XZ = [XE + o, ZS - CH + o * 0.4], D: XZ = [XE + o, ZN - o], E: XZ = [XW - o, -736.6];
  const a: XZ = [XW + 0.9, ZS - r], b: XZ = [XE - r, ZS - r], d: XZ = [1145, ZN + 1.2];
  m.paint(ROOF);
  m.faceTo([p3(A, top), p3(B, top), p3(b, hi), p3(a, hi)], 0, 1, 1);
  m.faceTo([p3(B, top), p3(C, top), p3(b, hi)], 1, 1, 1);
  m.faceTo([p3(C, top), p3(D, top), p3(d, hi), p3(b, hi)], 1, 1, 0);
  m.faceTo([p3(D, top), p3([1145, ZN - o], top), p3(d, hi)], 0, 1, -1);
  m.faceTo([p3(E, top), p3(A, top), p3(a, hi), p3([XW + 0.9, -736.6], hi)], -1, 1, 0);
  m.faceTo([p3(a, hi), p3(b, hi), p3([XE - r, -734.6], hi), p3([1140.3, -734.6], hi)], 0, 1, 0);
  m.faceTo([p3(a, hi), p3([1140.3, ZS - r], hi), p3([1140.3, -736.6], hi), p3([XW + 0.9, -736.6], hi)], 0, 1, 0);
  if (k.lod < 2) m.faceTo([p3([1145, ZS - r], hi), p3(b, hi), p3(d, hi)], 0, 1, 0);
  const gx0 = XW - 0.1, gx1 = DOOR + 1.0, gm = (gx0 + gx1) / 2, gz = ZS + 0.35, gy = top + 1.0, gb = ZS - 2.2;
  m.faceTo([[gx0 - 0.15, top, gz + 0.15], [gm, gy + 0.05, gz + 0.15], [gm, gy + 0.05, gb], [gx0 - 0.15, top, gb]], -1, 1, 0);
  m.faceTo([[gx1 + 0.15, top, gz + 0.15], [gm, gy + 0.05, gz + 0.15], [gm, gy + 0.05, gb], [gx1 + 0.15, top, gb]], 1, 1, 0);
  m.paint(PURPLE).faceTo([[gx0, top, gz], [gx1, top, gz], [gm, gy, gz]], 0, 0, 1);
  if (k.lod < 2) m.paint(GREEN).faceTo([[gx0, top, gb], [gx1, top, gb], [gm, gy, gb]], 0, 0, -1);
  if (k.lod === 2) {
    m.paint(GREEN);
    for (const i of [1, 2, 4, 5, 7, 8]) {
      const [x, z] = POSTS[i], h = 0.1;
      m.faceTo([[x - h, f, z], [x + h, f, z], [x + h, top, z], [x - h, top, z]], 0, 0, 1);
      m.faceTo([[x, f, z - h], [x, f, z + h], [x, top, z + h], [x, top, z - h]], i < 2 ? -1 : 1, 0, 0);
    }
    return;
  }
  const ring = [E, A, B, C, D, [1145, ZN - o] as XZ];
  m.paint(GREEN);
  for (let i = 0; i < ring.length - 1; i++) { const e = edgeAB(ring[i], ring[i + 1]); m.wall(e, 0, e.len, top - 0.16, top, 0, 0); }
  m.paint(CREAM).faceTo([p3(E, top - 0.16), p3(A, top - 0.16), p3([1140.3, ZS + o], top - 0.16), p3([1140.3, -736.6], top - 0.16)], 0, -1, 0);
  m.faceTo([p3([1140.3, ZS + o], top - 0.16), p3(B, top - 0.16), p3(C, top - 0.16), p3([1140.3, -734.6], top - 0.16)], 0, -1, 0);
  m.faceTo([p3([1145, ZS - CH], top - 0.16), p3(C, top - 0.16), p3(D, top - 0.16), p3([1145, ZN - o], top - 0.16)], 0, -1, 0);
  for (const [x, z] of POSTS) {
    if (!fine) { m.paint(GREEN).box(x, f, z, 0.14, c - f, 0.14, 1, 0, 3); continue; }
    m.paint(GREEN).box(x, f, z, 0.13, 0.95, 0.13);
    m.box(x, f + 1.85, z, 0.13, c - f - 1.85, 0.13, 1, 0, 2);
    m.paint(ROSE).cyl(x, f + 0.95, z, 0.055, 0.055, 0.9, 6, false);
    m.paint(CREAM);
    for (const h of [1.05, 1.45, 1.78]) m.box(x, f + h, z, 0.13, 0.08, 0.13, 1, 0, 3);
  }
  const runs: [XZ, XZ, boolean][] = [[[XW + 0.12, -736.6], POSTS[0], false]];
  for (let i = 0; i < POSTS.length - 1; i++) runs.push([POSTS[i], POSTS[i + 1], i === OPEN]);
  runs.push([POSTS[8], [1145, ZN + 0.12], false]);
  for (const [p, q, open] of runs) {
    const e = edgeAB(p, q), L = e.len;
    if (fine) m.paint(GREEN).ebox(e, 0, L, c - 0.04, top - 0.14, -0.07, 0.07, 2); else m.paint(GREEN).wall(e, 0, L, c - 0.04, top - 0.14, 0, 0, 0.07);
    arch(m, e, 0.06, L - 0.06, c, fine);
    if (open) continue;
    if (fine) m.paint(GREEN).ebox(e, 0.06, L - 0.06, f + 0.2, f + 0.85, -0.03, 0.03, 1); else m.paint(GREEN).wall(e, 0.06, L - 0.06, f + 0.2, f + 0.85, 0, 0, 0.03);
    m.paint(CREAM).wall(e, 0.22, L - 0.22, f + 0.34, f + 0.72, 0, 0, 0.04);
    if (fine) {
      m.paint(DARK).wall(e, 0.15, L - 0.15, g + 0.05, f - 0.15, 0, 0, 0.13);
      m.paint(CREAM);
      for (let s = 0.2; s < L - 0.15; s += 0.2) m.wall(e, s, s + 0.07, g + 0.05, f - 0.15, 0, 0, 0.14);
    }
  }
}

function gable(k: MassSite) {
  const m = k.m, e = edgeAB([1140.3, -734.6], [1145, -734.6]), y = k.mass.y1, c = e.len / 2;
  pent(m, e, 0, e.len, y, 0.5, 0.55, k.lod, 0.3);
  if (k.lod === 2) return;
  m.paint(GREEN);
  for (const s of [0, e.len - 0.16]) m.relief(e, s, s + 0.16, k.mass.y0 + 0.7, y - 0.14, 0.04, true);
  m.wall(e, 0.16, e.len - 0.16, k.mass.y0 + 3.95, k.mass.y0 + 4.2, 0, 0, 0.03);
  m.paint(GREEN).relief(e, c - 1.25, c + 1.25, y + 0.6, y + 1.4, 0.05);
  m.paint(CREAM).wall(e, c - 1.15, c + 1.15, y + 0.7, y + 1.3, 0, 0, 0.06);
  for (const s of [-0.33, 0.33]) {
    m.paint(GREEN).wall(e, c + s - 0.31, c + s + 0.31, y + 0.68, y + 1.32, 0, 0, 0.07);
    disc(m.paint(CREAM), e, c + s, y + 1.0, 0.27, 0.08, k.lod ? 6 : 12);
    disc(m.paint(GLASS), e, c + s, y + 1.0, 0.2, 0.09, k.lod ? 6 : 12);
  }
}

function tower(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, top = k.mass.y1, fine = k.lod === 0, far = k.lod === 2;
  const C: XZ[] = [[1136.5, -736.6], [1140.3, -736.6], [1140.3, -740.4], [1136.5, -740.4]];
  const out = 0.55, eave = top + 0.12, rise = 3.9, apex: P3 = [1138.4, eave + rise, -738.5];
  const group = (k.detail.walls.find((w) => w.e.nz > 0.9)?.fit?.panels ?? []).filter((p) => p.win && p.id && p.y0 > y0 + 7.5);
  C.forEach((a, i) => {
    const e = edgeAB(a, C[(i + 1) % 4]), c = e.len / 2, L = e.len;
    pent(m, e, 0, L, y0 + 7.0, 0.55, 0.7, k.lod);
    m.paint(ROOF).faceTo([at(e, -out, eave, out), at(e, L + out, eave, out), apex], e.nx, 1, e.nz);
    m.paint(FASCIA).wall(e, -out, L + out, eave - 0.2, eave, 0, 0, out);
    if (!far) {
      m.paint(GREEN).faceTo([at(e, -out, eave - 0.2, out), at(e, L + out, eave - 0.2, out), at(e, L, eave - 0.2, 0), at(e, 0, eave - 0.2, 0)], 0, -1, 0);
      if (fine) m.relief(e, -0.14, L + 0.14, top - 0.2, eave - 0.2, 0.14);
      else m.wall(e, 0, L, top - 0.2, eave - 0.2, 0, 0, 0.03);
      if (i === 1 || i === 2) for (const p of group) m.paint(p.wall, p.id, p.bw).wall(e, p.a, p.a + p.bw, p.base, p.y1, p.bw * ((p.index + i * 3) % 20), 0, 0.02);
    } else if (i === 1 || i === 2) m.paint(GLASS).wall(e, c - 1.1, c + 1.1, y0 + 8.3, y0 + 9.5, 0, 0, 0.05);
    const yb = eave + 0.5, yt = eave + 1.45, w = 0.45, o = 0.05, back = -1.5;
    if (!far) m.paint(CREAM).wall(e, c - w, c + w, yb, yt, 0, 0, o);
    m.paint(ROOF);
    for (const sg of [-1, 1]) {
      if (!far) m.faceTo([at(e, c + sg * w, yb, o), at(e, c + sg * w, yb, back), at(e, c + sg * w, yt, back), at(e, c + sg * w, yt, o)], e.tx * sg, 0, e.tz * sg);
      if (far) m.faceTo([at(e, c + sg * (w + 0.1), yt - 0.05, o + 0.1), at(e, c, yt + 0.5, back), at(e, c, yt + 0.5, o + 0.1)], e.tx * sg, 1, e.tz * sg);
      else m.faceTo([at(e, c + sg * (w + 0.1), yt - 0.05, o + 0.1), at(e, c + sg * (w + 0.1), yt - 0.05, back), at(e, c, yt + 0.5, back), at(e, c, yt + 0.5, o + 0.1)], e.tx * sg, 1, e.tz * sg);
    }
    if (far) { m.paint(CREAM).faceTo([at(e, c - w, yb, o), at(e, c + w, yb, o), at(e, c, yt + 0.48, o)], e.nx, 0, e.nz); return; }
    m.paint(PURPLE).faceTo([at(e, c - w, yt, o), at(e, c + w, yt, o), at(e, c, yt + 0.48, o)], e.nx, 0, e.nz);
    if (fine) disc(m.paint(GREEN), e, c, yb + 0.55, 0.32, o + 0.02);
    disc(m.paint(GLASS), e, c, yb + 0.55, 0.24, o + 0.03, fine ? 12 : 6);
    m.paint(CREAM).wall(e, 0, L, top - 0.42, top - 0.2, 0, 0, 0.03);
    if (!fine) return;
    if (i === 0 || i === 3) {
      m.paint(GREEN); for (const s of [0, L - 0.16]) m.relief(e, s, s + 0.16, y0 + 0.7, y0 + 6.86, 0.04, true);
      m.wall(e, 0.16, L - 0.16, y0 + 3.95, y0 + 4.2, 0, 0, 0.03);
    }
    m.paint(CREAM);
    for (const s of [0.3, L - 0.42]) m.relief(e, s, s + 0.12, y0 + 7.7, top - 0.42, 0.04);
  });
  if (!far) m.paint(CREAM).cyl(1138.4, apex[1] - 0.2, -738.5, 0.1, 0.02, 1.0, fine ? 6 : 3, false);
}

function upperPorch(k: MassSite) {
  const m = k.m, fine = k.lod === 0, far = k.lod === 2;
  const wall = k.detail.walls.find((w) => w.e.nx < -0.9), p = wall?.fit?.panels?.find((q) => q.depth < 0);
  if (!wall || !p) return;
  const { e } = wall, { s0, s1, y0, y1 } = p, mid = (s0 + s1) / 2, top = k.mass.y1;
  const g0 = s0 - 0.2, g1 = s1 + 0.1, gm = (g0 + g1) / 2, gy = top + 1.7, o = 0.5;
  m.paint(ROOF);
  for (const [s, sg] of [[g0 - 0.15, -1], [g1 + 0.15, 1]]) m.faceTo([at(e, s, top - 0.1, o + 0.15), at(e, gm, gy + 0.08, o + 0.15), at(e, gm, gy + 0.08, -3.6), at(e, s, top - 0.1, -3.6)], e.tx * sg, 1, e.tz * sg);
  m.paint(PURPLE).faceTo([at(e, g0, top - 0.1, o), at(e, g1, top - 0.1, o), at(e, gm, gy, o)], e.nx, 0, e.nz);
  pent(m, e, 0.2, e.len, y0 - 0.35, 0.7, 0.35, k.lod, 0);
  if (far) return;
  m.paint(DECK).faceTo([at(e, s0, y0 + 0.02, 0), at(e, s1, y0 + 0.02, 0), at(e, s1, y0 + 0.02, p.depth), at(e, s0, y0 + 0.02, p.depth)], 0, 1, 0);
  m.paint(CREAM).faceTo([at(e, s0, y1 - 0.02, 0), at(e, s1, y1 - 0.02, 0), at(e, s1, y1 - 0.02, p.depth), at(e, s0, y1 - 0.02, p.depth)], 0, -1, 0);
  m.faceTo([at(e, g0, top - 0.1, o), at(e, g1, top - 0.1, o), at(e, g1, top - 0.1, 0), at(e, g0, top - 0.1, 0)], 0, -1, 0);
  m.paint(GREEN).wall(e, mid - 0.55, mid + 0.55, y0, y0 + 2.2, 0, 0, p.depth + 0.02);
  m.paint(DOORWOOD).wall(e, mid - 0.45, mid + 0.45, y0, y0 + 2.1, 0, 0, p.depth + 0.03);
  m.paint(GLASS).wall(e, mid - 0.3, mid + 0.3, y0 + 1.1, y0 + 1.95, 0, 0, p.depth + 0.04);
  m.paint(GREEN);
  const bar = (a: number, b: number, lo: number, hi: number, o0: number, o1: number, open = 0) => { if (fine) m.ebox(e, a, b, lo, hi, o0, o1, open); else m.wall(e, a, b, lo, hi, 0, 0, o1); };
  bar(g0, g1, top - 0.25, top - 0.08, 0, o, 2);
  for (const s of [s0, s1 - 0.14]) bar(s, s + 0.14, y0, y1, -0.12, 0.02, 3);
  bar(s0, s1, y0 + 0.85, y0 + 0.95, -0.1, 0);
  bar(s0, s1, y0 + 0.08, y0 + 0.16, -0.09, -0.01, 1);
  const n = fine ? 10 : 4;
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const h = fine ? 0.025 : 0.05;
    bar(s - h, s + h, y0 + 0.16, y0 + 0.85, -0.08, -0.03, 3);
  }
  if (fine) arch(m, e, s0 + 0.14, s1 - 0.14, y1 + 0.04, true);
}

export default {
  id: 'osm:way/402079667',
  keepCorrections: true,
  arrange(_city, model) {
    const d = model.doors?.find((o) => o.main);
    if (d) model.terraces = [...(model.terraces ?? []), { at: pt2(d.wall.e, d.s, 1), tx: d.wall.e.tx, tz: d.wall.e.tz, hw: 2, hd: 2 }];
  },
  draw(k) {
    if (k.mass.part === 0) { porch(k); gable(k); }
    if (k.mass.part === 2) tower(k);
    if (k.mass.part === 3) upperPorch(k);
    if (k.mass.part === 1 && k.lod < 2) {
      k.m.paint({ s: SURF.brick, c: 0x7a4a3c }).box(1140.2, k.mass.y1 + 1.5, -744.6, 0.7, 2.9, 0.7);
      const e = edgeAB([1134.6, -746.2], [1134.6, -740.4]);
      pent(k.m, e, 0, e.len, k.mass.y1, 0.45, 0.5, k.lod, 0.3);
      k.m.paint(GREEN).wall(e, 0, e.len, k.mass.y0 + 3.95, k.mass.y0 + 4.2, 0, 0, 0.03);
    }
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const m = k.m, { g, f } = levels(k);
    deck(m, g, f); stair(m, g, f, true);
    for (let i = 0; i < POSTS.length - 1; i++) if (i !== OPEN) m.ebox(edgeAB(POSTS[i], POSTS[i + 1]), 0, Math.hypot(POSTS[i + 1][0] - POSTS[i][0], POSTS[i + 1][1] - POSTS[i][1]), f, f + 0.9, -0.05, 0.05);
    m.box(XW + 0.12, f, (-736.6 - 734.4) / 2, 0.1, 0.9, 2.2);
    m.box((1145 + XE) / 2, f, ZN + 0.12, XE - 1145, 0.9, 0.1);
  },
} satisfies Site;
