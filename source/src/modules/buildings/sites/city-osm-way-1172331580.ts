import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';


const S = (s: number, c: number): Surf => ({ s, c });
const WHITE = S(SURF.panel_composite, 0xe6e4de), SOFFIT = S(SURF.plain, 0xc9c7c1);
const IRON = S(SURF.metal, 0x1f2022), GLASS = S(SURF.glass, 0x7d929b), COPING = S(SURF.stone, 0xcfc6b4);
const CEDAR = S(SURF.wood, 0xd2a066);
const POST = S(SURF.concrete, 0xcfcac2);
const NAVY = 0x2f2a5c, PLUM = 0x3a2c5e;

const X0 = 679.9, Z0 = -941.6, Z1 = -930.0;
const W = edgeAB([X0, Z0], [X0, Z1]);
const sz = (z: number) => z - Z0;

function strip(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o = 0) {
  const m = k.m, P = at(e, a, y0, o), Q = at(e, b, y0, o);
  m.q(m.v(P[0], y0, P[2], e.nx, 0, e.nz, 0, 0), m.v(Q[0], y0, Q[2], e.nx, 0, e.nz, b - a, 0), m.v(Q[0], y1, Q[2], e.nx, 0, e.nz, b - a, y1 - y0), m.v(P[0], y1, P[2], e.nx, 0, e.nz, 0, y1 - y0));
  m.q(m.v(Q[0], y0, Q[2], -e.nx, 0, -e.nz, 0, 0), m.v(P[0], y0, P[2], -e.nx, 0, -e.nz, b - a, 0), m.v(P[0], y1, P[2], -e.nx, 0, -e.nz, 0, y1 - y0), m.v(Q[0], y1, Q[2], -e.nx, 0, -e.nz, b - a, y1 - y0));
}

function face(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number) { k.m.wall(e, a, b, y0, y1, 0, 0); }

function bars(k: MassSite, e: Edge, y: number, h = 1.0, gap = 0.16) {
  const L = e.len;
  if (L < 0.1) return;
  if (k.lod) {
    k.m.paint(IRON);
    face(k, e, 0, L, y + h - 0.06, y + h);
    face(k, e, 0, L, y + 0.06, y + 0.1);
    for (const s of [0.02, L / 2, L - 0.02]) face(k, e, s - 0.015, s + 0.015, y + 0.1, y + h - 0.06);
    return;
  }
  k.m.paint(IRON);
  strip(k, e, 0, L, y + h - 0.06, y + h);
  strip(k, e, 0, L, y + 0.06, y + 0.1);
  const n = Math.max(1, Math.round(L / gap));
  for (let i = 0; i <= n; i++) { const s = Math.min(L - 0.02, Math.max(0.02, (L * i) / n)); strip(k, e, s - 0.015, s + 0.015, y + 0.06, y + h - 0.05); }
}

function arch(k: MassSite) {
  const m = k.m, top = k.mass.y0, L = W.len, rise = 1.0, n = k.lod === 2 ? 4 : k.lod ? 6 : 16, deep = 10.6;
  const Y = (s: number) => { const t = (2 * s) / L - 1; return top - rise * t * t; };
  for (let i = 0; i < n; i++) {
    const a = (L * i) / n, b = (L * (i + 1)) / n, ya = Y(a), yb = Y(b);
    m.paint(WHITE);
    m.faceTo([at(W, a, ya), at(W, b, yb), at(W, b, top + 0.02), at(W, a, top + 0.02)], -1, 0, 0);
    m.faceTo([at(W, a, ya, -deep), at(W, b, yb, -deep), at(W, b, top + 0.02, -deep), at(W, a, top + 0.02, -deep)], 1, 0, 0);
    m.paint(SOFFIT).faceTo([at(W, a, ya - 0.01), at(W, b, yb - 0.01), at(W, b, yb - 0.01, -deep), at(W, a, ya - 0.01, -deep)], 0, -1, 0);
  }
}

function juliet(k: MassSite) {
  const m = k.m;
  for (const w of k.detail.walls) {
    if (w.e.nx > -0.9 || w.e.a[0] > X0 + 1) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || Math.abs(p.depth - 0.7) > 0.01) continue;
      for (let r = 0; r < p.rows; r++) {
        const c = p.a + p.bw / 2, y = p.base + r * p.win.floorH + p.win.sill, hw = p.win.w / 2 + 0.15, o = p.depth, d = o + 0.3;
        if (k.lod) m.paint(IRON).wall(w.e, c - hw, c + hw, y - 0.1, y, 0, 0, d + 0.03);
        else m.paint(IRON).ebox(w.e, c - hw, c + hw, y - 0.1, y, o, d + 0.03);
        bars(k, edgeAB(pt2(w.e, c - hw, d), pt2(w.e, c + hw, d)), y);
        if (k.lod) bars(k, edgeAB(pt2(w.e, c - hw, d), pt2(w.e, c - hw, o)), y);
        else bars(k, edgeAB(pt2(w.e, c - hw, o), pt2(w.e, c - hw, d)), y);
        bars(k, edgeAB(pt2(w.e, c + hw, o), pt2(w.e, c + hw, d)), y);
      }
    }
  }
}

function terrace(k: MassSite) {
  const m = k.m, y = k.mass.y1, L = W.len;
  if (k.lod < 2) m.paint(COPING).ebox(W, 0, L, y - 0.12, y + 0.08, -0.3, 0.08);
  m.paint(GLASS);
  strip(k, W, 0.05, L - 0.05, y + 0.1, y + 1.1, -0.12);
  if (k.lod === 2) return;
  m.paint(IRON).ebox(W, 0, L, y + 1.1, y + 1.15, -0.15, -0.09);
  if (!k.lod) for (let i = 1; i < 8; i++) m.ebox(W, (L * i) / 8 - 0.02, (L * i) / 8 + 0.02, y + 0.08, y + 1.1, -0.15, -0.09, 3);
  if (!k.lod) bars(k, edgeAB([699.4, Z1], [699.4, Z0]), y, 1.05, 0.25);
}

function mural(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const m = k.m, e = o.wall.e, y = o.ground + o.rise, a = sz(-933.75), b = e.len - 0.02, top = y + 3.05;
  const cols: [number, number][] = [[a, o.s - o.w / 2 - 0.12], [o.s + o.w / 2 + 0.12, b]];
  const hues = [0xd9506a, 0x4a3f8f, 0xe98aa8, 0xc23f55, 0x3fb0c0, 0x5a4aa8, 0xd9506a];
  const head = y + o.h + 0.1;
  m.paint(S(SURF.plain, NAVY));
  for (const [p, q] of cols) if (q - p > 0.1) m.wall(e, p, q, y, top, 0, 0, 0.03);
  m.wall(e, a, b, head, top, 0, 0, 0.03);
  let n = 0;
  const patch = (p: number, q: number, y0: number, y1: number) => {
    const i = n++, w = q - p, h = y1 - y0, sk = w * (i % 2 ? 0.3 : -0.3), r = Math.min(w, h) * 0.55;
    const P = (u: number, v: number) => at(e, p + u, y0 + v, 0.045);
    const pts: P3[] = [];
    if (i % 3 === 0) {
      pts.push(P(0, 0), P(w, 0));
      for (let j = 0; j <= 4; j++) { const t = (j / 4) * Math.PI / 2; pts.push(P(w - r + r * Math.cos(t), h - r + r * Math.sin(t))); }
      pts.push(P(0, h));
    } else if (sk > 0) pts.push(P(0, 0), P(w - sk, 0), P(w, h), P(sk, h));
    else pts.push(P(-sk, 0), P(w, 0), P(w + sk, h), P(0, h));
    m.paint(S(SURF.plain, hues[(i * 5 + (i >> 2)) % hues.length])).faceTo(pts, e.nx, 0, e.nz);
  };
  const fill = (p: number, q: number, y0: number, y1: number, rows: number, cw: number) => {
    if (q - p < 0.15) return;
    const h = (y1 - y0) / rows;
    for (let r = 0; r < rows; r++) {
      const c = Math.max(1, Math.round((q - p) / cw) + (r % 2 && q - p > cw * 1.4 ? 1 : 0)), w = (q - p) / c;
      for (let j = 0; j < c; j++) {
        if ((r * 3 + j * 2) % 7 === 4) { n++; continue; }
        const inset = (r + j) % 2 ? 0.0 : 0.12;
        patch(p + j * w, p + (j + 1) * w, y0 + r * h + inset, y0 + (r + 1) * h);
      }
    }
  };
  for (const [p, q] of cols) fill(p, q, y + 0.05, top, k.lod ? 3 : 5, 0.55);
  fill(a, b, head, top, 1, 0.6);
  const cy = top + 0.08;
  m.paint(IRON).ebox(e, a, b, cy, cy + 0.16, 0, 1.1);
  if (k.lod) return;
  for (const s of [a + 0.3, b - 0.3]) { m.beam(at(e, s, cy + 0.16, 1.0), at(e, s, cy + 1.0, 0.02), 0.03); m.relief(e, s - 0.1, s + 0.1, cy + 0.9, cy + 1.1, 0.06); }
  const l = o.s - o.w / 2, r = o.s + o.w / 2;
  for (const s of [a, l - 0.1, r]) m.relief(e, s, s + 0.1, y, top, 0.09);
  m.relief(e, a, b, head - 0.1, head, 0.09); m.relief(e, a, b, top - 0.08, top + 0.02, 0.09);
  m.paint(S(SURF.lamp, 0xffe8c8)).faceTo([at(e, o.s - 0.3, cy - 0.02, 0.4), at(e, o.s + 0.3, cy - 0.02, 0.4), at(e, o.s + 0.3, cy - 0.02, 0.7), at(e, o.s - 0.3, cy - 0.02, 0.7)], 0, -1, 0);
}

const CX = 687, CZ = -959.6;
const uv = (u: number, v: number): XZ => [CX - (u + v) * Math.SQRT1_2, CZ - (u - v) * Math.SQRT1_2];
const rad = (r: number, deg: number): XZ => { const t = (deg * Math.PI) / 180; return [CX + r * Math.cos(t), CZ + r * Math.sin(t)]; };

function rod(k: MassSite, a: P3, b: P3, w: number) {
  if (k.lod < 2) { k.m.beam(a, b, w); return; }
  const h = w * 0.6, q: P3[] = [[a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]];
  const nx = b[2] - a[2], nz = a[0] - b[0];
  k.m.faceTo(q, nx, 0, nz); k.m.faceTo(q, -nx, 0, -nz);
}

function fan(k: MassSite) {
  const m = k.m, y = k.mass.y1, n = k.lod === 2 ? 5 : k.lod ? 8 : 13;
  const rim = [uv(4.8, 2.5), uv(5.75, 1.35), uv(5.75, -1.35), uv(4.8, -2.5)];
  if (k.lod < 2) for (let i = 0; i < 3; i++) bars(k, edgeAB(rim[i], rim[i + 1]), y + 0.35, 0.75, 0.18);
  m.paint(S(SURF.brick, 0x9c5a45));
  if (k.lod < 2) for (const sg of [1, -1]) {
    const c = uv(4.7, 3.0 * sg);
    m.box(c[0], y + 0.3, c[1], 0.8, 0.7, 1.0, -Math.SQRT1_2, Math.SQRT1_2);
    m.paint(COPING).box(c[0], y + 1.0, c[1], 0.9, 0.08, 1.1, -Math.SQRT1_2, Math.SQRT1_2);
    m.paint(S(SURF.brick, 0x9c5a45));
  }
  const A = uv(4.6, 3.0), B = uv(4.6, -3.0), foot = y + 2.6, crown = 1.1;
  const rib = (t: number): P3 => {
    const v = 3.0 - 6.0 * t, bulge = Math.sin(Math.PI * t), [x, z] = uv(4.6 + 1.5 * bulge, v);
    return [x, foot + crown * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), z];
  };
  const seg = k.lod === 2 ? 4 : k.lod ? 8 : 14;
  m.paint(IRON);
  for (let i = 0; i < seg; i++) rod(k, rib(i / seg), rib((i + 1) / seg), 0.16);
  m.paint(CEDAR);
  for (let i = 1; i < n; i++) {
    const t = i / n, r = rib(t), [x, z] = rad(3.9, 190 + 70 * t);
    const dx = r[0] - x, dz = r[2] - z, l = Math.hypot(dx, dz), out = 0.7 / l;
    rod(k, [x, r[1] + 0.2, z], [r[0] + dx * out, r[1] + 0.2, r[2] + dz * out], k.lod === 2 ? 0.25 : 0.14);
  }
  for (const c of [A, B]) m.box(c[0], y + 1.05, c[1], 0.2, foot - y - 1.0, 0.2);
}

function curve(k: MassSite) {
  const win = { ...k.model.detail![0].style.win, frame: 0x26282a };
  for (const w of k.detail.walls) {
    const e = w.e, mid = at(e, e.len / 2, 0), t = (Math.atan2(mid[2] - CZ, mid[0] - CX) * 180) / Math.PI + 360;
    if (e.nx > 0.01 || e.nz > 0.01 || Math.abs(t - 225) > 20) continue;
    for (let i = 0; i < 2; i++) {
      const y = k.mass.y0 + i * 3.1 + 0.25;
      k.pane(e, 0, e.len, y, y + 2.6, 0.05, win, 1);
      if (k.lod) continue;
      k.m.paint(IRON);
      k.m.relief(e, 0, 0.08, y, y + 2.6, 0.1, true); k.m.relief(e, 0, e.len, y + 2.6, y + 2.7, 0.1); k.m.relief(e, 0, e.len, y - 0.1, y, 0.12);
    }
  }
}

function logo(k: MassSite) {
  const m = k.m, e = edgeAB([687, -968.5], [687, -959.6]), c = 2.4, y = k.model.base + 15.5, R = 1.7, n = k.lod === 2 ? 10 : k.lod ? 16 : 24;
  const P = (r: number, t: number, o: number) => at(e, c + r * Math.cos(t), y + r * Math.sin(t), o);
  const ring = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
  m.paint(S(SURF.plain, PLUM)).faceTo(ring.map((t) => P(R, t, k.lod ? 0.1 : 0.2)), -1, 0, 0);
  m.paint(S(SURF.plain, shade(PLUM, 0.7)));
  if (!k.lod) for (let i = 0; i < n; i++) { const t = ring[i], u = ring[(i + 1) % n]; m.faceTo([P(R, t, 0), P(R, u, 0), P(R, u, 0.2), P(R, t, 0.2)], 0, Math.sin(t), Math.cos(t)); }
  const petals = [0xe8506a, 0x5fd0a0, 0x4a6fe0, 0xf2b33a, 0xf08aa8, 0x8a5cd8];
  if (k.lod < 2) petals.forEach((h, i) => {
    const t0 = (i / 6) * Math.PI * 2 + 0.3, pts: P3[] = [];
    for (let j = 0; j <= 4; j++) pts.push(P(R * 0.97, t0 + j * 0.2, 0.22));
    for (let j = 3; j >= 1; j--) pts.push(P(R * (0.97 - 0.25 * Math.sin((j / 4) * Math.PI)), t0 + j * 0.2, 0.22));
    m.paint(S(SURF.plain, h)).faceTo(pts, -1, 0, 0);
  });
  if (k.lod === 0) k.signs.push({ text: 'yugo', p: at(e, c, y, 0.24), nx: -1, nz: 0, w: 1.9, h: 0.75, fg: 0xffffff, bg: shade(PLUM, 0.8), serif: false, lit: false });
}

const PIER = S(SURF.brick, 0x9c5a45), ASPHALT = S(SURF.concrete, 0x55575a), LINE = S(SURF.plain, 0xd8d6cc);
const BACK = -922.7, GATE = 759.2;
const PIERS: [number, boolean][] = [...Array.from({ length: 7 }, (_, i): [number, boolean][] => [[740.8 + 11 * i, true], [744.6 + 11 * i, true]]).flat(), [816.2, false]];

function columns(k: MassSite, solid: boolean) {
  const top = k.mass.y0, m = k.m;
  for (const [i, [x, brick]] of PIERS.entries()) {
    const g = k.groundY(x, -918.1), w = brick ? 0.7 : 0.5;
    m.paint(brick ? PIER : POST);
    if (k.lod === 2 && !solid) { if (i % 2) continue; m.wall(edgeAB([x - w / 2, -917.8], [x + w / 2, -917.8]), 0, w, g, top, 0, 0); continue; }
    m.box(x, g - 0.3, -918.1, w, top - g + 0.3, 0.6, 1, 0, 3);
  }
  if (solid) return;
  const P = (x: number, z: number, lift: number): P3 => [x, k.groundY(x, z) + lift, z];
  if (k.lod === 2) return;
  const n = k.lod ? 4 : 16, X = (i: number) => 737.5 + ((816.6 - 737.5) * i) / n;
  m.paint(ASPHALT);
  for (let i = 0; i < n; i++) m.faceTo([P(X(i), BACK, 0.08), P(X(i + 1), BACK, 0.08), P(X(i + 1), -916.2, 0.08), P(X(i), -916.2, 0.08)], 0, 1, 0);
  if (k.lod) return;
  m.paint(LINE);
  for (let i = 0; i < 7; i++) {
    const x = 748.2 + 11 * i;
    if (Math.abs(x - GATE) < 3 || x > 815) continue;
    m.faceTo([P(x - 0.06, BACK + 0.3, 0.11), P(x + 0.06, BACK + 0.3, 0.11), P(x + 0.06, -917.6, 0.11), P(x - 0.06, -917.6, 0.11)], 0, 1, 0);
  }
  m.paint(S(SURF.lamp, 0xfff0d8));
  for (let x = 742.7; x < 816; x += 11) m.faceTo([[x - 0.6, top - 0.03, -920.3], [x + 0.6, top - 0.03, -920.3], [x + 0.6, top - 0.03, -920], [x - 0.6, top - 0.03, -920]], 0, -1, 0);
}

function stallDoor(k: MassSite) {
  for (const o of k.doors) {
    const e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2;
    k.m.paint(IRON);
    k.m.relief(e, a - 0.12, a, y, y + o.h + 0.12, 0.08); k.m.relief(e, b, b + 0.12, y, y + o.h + 0.12, 0.08);
    k.m.relief(e, a, b, y + o.h, y + o.h + 0.12, 0.08);
  }
}

 
const UNITS: Record<number, number[][]> = {
  0: [[701.5, -959.4, 1.7, 1.7, 2.3], [723, -956.2, 1.4, 1.6, 3.2], [725, -952.3, 1.9, 1.2, 2.7], [687.3, -951.7, 1.4, 1.2, 2.6], [730.7, -912.2, 2.1, 1.6, 2.9], [693.8, -948.8, 1.7, 1.3, 1.8], [705.8, -952.5, 2, 1.4, 3.5], [721, -918.9, 2.2, 1.6, 3.3], [726.7, -918.4, 2.2, 1.4, 2], [730.2, -935.2, 2.1, 1.4, 3.3], [728, -929.5, 2.1, 1.6, 3.6], [725.5, -932.9, 1.9, 1.3, 2.8], [726.6, -957.4, 1.5, 1.5, 2.4], [699.4, -956.3, 1.7, 1.3, 2.9], [728.7, -945, 2.2, 1.5, 3.4], [727, -909.4, 1.7, 1.3, 2.7], [723.7, -914.6, 2, 1.4, 2.6], [718.1, -956.4, 1.5, 1.5, 2.9], [718.5, -950.4, 1.3, 1.6, 2.6], [695.4, -943.7, 2.1, 1.5, 3], [705.1, -956.3, 1.7, 1.6, 3.3], [726, -922.2, 2, 1.7, 3.6], [690.5, -946.1, 1.7, 1.9, 2.8], [714.4, -959.3, 2.3, 1.1, 3.6], [720.6, -945.6, 2.3, 1.2, 3], [709.3, -952.1, 2.1, 1.3, 2.9], [730, -955.6, 1.7, 1.3, 3.6], [708.7, -958.5, 1.8, 1.4, 2.9], [728.9, -925.5, 2.3, 1.1, 2.7], [719.9, -913.1, 2, 1.4, 3.3], [722.4, -935, 1.4, 1.8, 2.9], [696.1, -957.9, 2, 1.6, 2.3], [721.3, -940.4, 1.5, 1.7, 3.4], [697.2, -963.4, 1.5, 1.4, 2.2], [728.6, -948.9, 1.5, 1.8, 3], [693.6, -956.4, 1.8, 1.1, 3.2]],
  1: [[764, -924.5, 2.4, 1.4, 1.7], [757.6, -924.1, 3.5, 1.5, 1.9], [763.3, -931.1, 2.5, 1.4, 1.7], [758.1, -929.9, 3.1, 1.5, 2.1], [776.9, -922.1, 3.2, 1.7, 1.3], [803.2, -922.1, 1.9, 1.1, 2.2], [777, -930.6, 2.3, 1.8, 1.8], [775.7, -926.2, 1.8, 1.8, 1.7], [786.7, -921.3, 2.7, 1.3, 1.4], [798.2, -931.8, 2.4, 1.4, 2], [770.6, -921.6, 3.4, 1.4, 1.7], [791.7, -928.6, 2.7, 1.6, 1.7], [795.3, -920.9, 3.5, 1.3, 2], [753.6, -920.2, 3.4, 1.7, 2.2], [768.7, -931.7, 3.1, 1.3, 1.8], [782.8, -925.1, 2.1, 1.1, 2], [786.6, -932.1, 3.6, 1.6, 1.5], [779.7, -926.9, 3.5, 1.7, 2.2]],
  3: [[688.6, -917.2, 1.4, 1.2, 3.5], [696, -912.1, 1.3, 1.2, 3.3], [687.7, -926, 1.4, 1.7, 3.3], [691.2, -914.7, 1.5, 1.7, 3.3], [683, -924.1, 1.6, 1.5, 3.2], [690.9, -921.3, 1.9, 1.6, 3.1], [687.3, -904.3, 1.5, 1.8, 2.8], [683.8, -912.8, 1.7, 1.4, 2], [686.6, -921.4, 1.4, 1.7, 2.8], [691.3, -904.3, 1.5, 1.4, 3.5], [696.1, -919.5, 1.3, 1.3, 1.8], [695.7, -924.9, 1.8, 1.5, 2.4]],
};
const BODY = S(SURF.plain, 0x9a988f), COIL = S(SURF.plain, 0x6c6e6e), VENT = S(SURF.plain, 0x2c2d2e);

function units(k: MassSite) {
  const list = UNITS[k.mass.part];
  if (!list || k.lod === 2) return;
  const m = k.m, y = k.mass.y1;
  for (const [x, z, w, h, d] of list) {
    if (k.lod) { m.paint(BODY).box(x, y, z, w, h - 0.08, d); continue; }
    const c = x - w / 2 + w * 0.62, r = w * 0.38;
    m.paint(BODY).box(x - w / 2 + w * 0.31, y, z, w * 0.62, h - 0.08, d);
    m.paint(COIL).box(c + r / 2, y, z, r - 0.04, h - 0.22, d - 0.08, 1, 0, 3);
    m.paint(COIL).box(c + r / 2, y + h - 0.22, z, r, 0.14, d);
    const f = Math.min(0.4, r * 0.36), fx = c + r / 2, fy = y + h - 0.05;
    m.paint(VENT).faceTo([[fx - f, fy, z - f], [fx + f, fy, z - f], [fx + f, fy, z + f], [fx - f, fy, z + f]], 0, 1, 0);
  }
}

const FLOORS: Record<number, [number, number, number, number][]> = {
  0: [[717.5, 722.5, -920, -902.5], [732.5, 737.5, -922.7, -900.2]],
  3: [[694.5, 699.5, -928.5, -902.5]],
};

function floors(k: MassSite) {
  for (const [x0, x1, z0, z1] of FLOORS[k.mass.part] ?? []) {
    const n = k.lod === 2 ? 1 : k.lod ? 2 : 4, P = (x: number, i: number): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x, k.groundY(x, z) + 0.07, z]; };
    k.m.paint(ASPHALT);
    for (let i = 0; i < n; i++) k.m.faceTo([P(x0, i), P(x1, i), P(x1, i + 1), P(x0, i + 1)], 0, 1, 0);
  }
}

const PINE = S(SURF.wood, 0xecbd66), PINE2 = S(SURF.wood, 0xdcaa55), BLACK = S(SURF.plain, 0x26272a), SOIL = S(SURF.plain, 0x3b2e25);
const LEAF = S(SURF.foliage, 0x4f6e36), LEAF2 = S(SURF.foliage, 0x65843f), BLOOMS = [0xd8407a, 0xe86a9a, 0xe8873a, 0xc8325e];
const PLANK = S(SURF.wood, 0x7a5444), PAVING = S(SURF.concrete, 0xbdb8ae), JOINT = S(SURF.plain, 0x9a968e), CHAIR = S(SURF.plain, 0xe8e8e4);

const TRELLIS: [number, number, number, number][] = [[-942.1, -938.4, 677.45, 679.3], [-936.85, -933.05, 677.45, 679.3]];
const FRAME = 2.35, LIFT = 0.05;

function clump(k: MassSite, x: number, y: number, z: number, r: number, h: number, c: Surf = LEAF) {
  k.m.paint(c).cyl(x, y, z, r * 0.8, r, h * 0.5, 6, false);
  k.m.cyl(x, y + h * 0.5, z, r, r * 0.45, h * 0.5, 6);
}

function planter(k: MassSite, x: number, g: number, z: number, w: number, d: number, h = 0.7) {
  const m = k.m, t = g + h;
  m.paint(BLACK).box(x, g - 0.15, z, w, h + 0.15, d, 1, 0, 3);
  m.paint(SOIL).box(x, t - 0.06, z, w - 0.06, 0.02, d - 0.06);
  m.paint(BLACK);
  for (const s of [-1, 1]) {
    m.box(x + s * (w / 2 - 0.02), t - 0.06, z, 0.04, 0.06, d, 1, 0, 1);
    m.box(x, t - 0.06, z + s * (d / 2 - 0.02), w - 0.08, 0.06, 0.04, 1, 0, 1);
  }
  if (!k.close) { m.paint(LEAF).box(x, t - 0.04, z, w - 0.14, 0.16, d - 0.14); return; }
  const L = Math.max(w, d), n = Math.max(1, Math.round(L / 0.45));
  for (let i = 0; i < n; i++) {
    const u = -L / 2 + (L * (i + 0.5)) / n, v = i % 2 ? 0.04 : -0.04;
    clump(k, x + (w > d ? u : v), t - 0.06, z + (w > d ? v : u), Math.min(0.24, Math.min(w, d) * 0.38), 0.24 + 0.06 * (i % 2), i % 2 ? LEAF2 : LEAF);
  }
}

function basket(k: MassSite, x: number, y: number, z: number, i: number, d: number) {
  const m = k.m, c = BLOOMS[i % BLOOMS.length];
  m.paint(IRON);
  m.beam([x + 0.05, y + 0.7, z + d * 0.42], [x, y + 0.5, z], 0.02);
  m.beam([x, y + 0.5, z], [x, y + 0.2, z], 0.015);
  m.paint(BLACK).cyl(x, y - 0.12, z, 0.1, 0.2, 0.2, 7, false);
  clump(k, x, y + 0.06, z, 0.27, 0.26, S(SURF.foliage, c));
  if (k.close) for (let j = 0; j < 5; j++) {
    const t = j * 1.257 + i, px = x + Math.cos(t) * 0.22, pz = z + Math.sin(t) * 0.22;
    m.paint(j % 2 ? LEAF2 : S(SURF.foliage, shade(c, 0.85))).cyl(px, y - 0.06, pz, 0.03, 0.09, 0.16, 5, false);
  }
}

function picnic(k: MassSite, x: number, g: number, z: number, L = 1.8) {
  const m = k.m;
  m.paint(PLANK);
  for (const o of [-0.26, 0, 0.26]) m.box(x + o, g + 0.72, z, 0.24, 0.05, L, 1, 0, 0);
  for (const o of [-0.68, 0.68]) m.box(x + o, g + 0.42, z, 0.28, 0.05, L, 1, 0, 0);
  m.paint(IRON);
  for (const e of [-L / 2 + 0.3, L / 2 - 0.3]) {
    m.box(x, g + 0.36, z + e, 1.6, 0.06, 0.06, 1, 0, 0);
    for (const s of [-1, 1]) {
      m.beam([x + s * 0.62, g, z + e], [x + s * 0.3, g + 0.72, z + e], 0.07);
    }
  }
}

function chair(k: MassSite, x: number, g: number, z: number, fx: number, fz: number, c: Surf = CHAIR) {
  const m = k.m, ux = -fz, uz = fx;
  m.paint(c).box(x, g + 0.42, z, 0.46, 0.04, 0.46, ux, uz, 0);
  m.box(x - fx * 0.22, g + 0.46, z - fz * 0.22, 0.46, 0.42, 0.03, ux, uz, 1);
  for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) m.box(x + ux * a + fx * b, g, z + uz * a + fz * b, 0.035, 0.42, 0.035, ux, uz, 3);
}

function bistro(k: MassSite, x: number, g: number, z: number) {
  const m = k.m;
  m.paint(CHAIR).box(x, g + 0.72, z, 0.7, 0.04, 0.7, 1, 0, 0);
  m.box(x, g, z, 0.06, 0.72, 0.06, 1, 0, 3);
  m.box(x, g, z, 0.45, 0.03, 0.45);
  chair(k, x, g, z - 0.68, 0, 1); chair(k, x, g, z + 0.68, 0, -1);
}

function lattice(k: MassSite, x: number, za: number, zb: number, y0: number, y1: number) {
  const m = k.m, h = y1 - y0, L = zb - za;
  m.paint(PINE2);
  m.box(x, y0, (za + zb) / 2, 0.06, 0.06, L, 1, 0, 0);
  m.box(x, y1 - 0.06, (za + zb) / 2, 0.06, 0.06, L, 1, 0, 0);
  for (const z of [za + 0.03, zb - 0.03]) m.box(x, y0, z, 0.06, h, 0.06, 1, 0, 3);
  const pitch = k.close ? 0.13 : 0.26, w = k.close ? 0.022 : 0.04, a = y0 + 0.05, b = y1 - 0.05, H = b - a;
  for (const dir of [1, -1]) {
    const xx = x + dir * 0.008;
    for (let t = -H; t < L; t += pitch) {
      const u0 = Math.max(0, -t), u1 = Math.min(H, L - t - w);
      if (u1 - u0 < 0.03) continue;
      const Z = (u: number) => (dir > 0 ? za + u : zb - u);
      const q: P3[] = [[xx, a + u0, Z(t + u0)], [xx, a + u0, Z(t + u0 + w)], [xx, a + u1, Z(t + u1 + w)], [xx, a + u1, Z(t + u1)]];
      m.faceTo(q, -1, 0, 0); m.faceTo(q, 1, 0, 0);
    }
  }
}

function trellis(k: MassSite, i: number, solid: boolean) {
  const [za, zb, x0, x1] = TRELLIS[i], m = k.m, zc = (za + zb) / 2, xc = (x0 + x1) / 2, g = k.groundY(xc, zc) + LIFT, top = g + FRAME;
  const ends = [za + 0.4, zb - 0.4];
  if (solid) { for (const z of ends) for (const x of [x0, x1]) m.box(x, g - 0.2, z, 0.5, 0.9, 0.8); return; }
  if (k.lod === 2) { m.paint(PINE).wall(edgeAB([x0, za], [x0, zb]), 0, zb - za, top - 0.5, top + 0.2, 0, 0); return; }
  if (k.lod) {
    m.paint(PINE).box(xc, top - 0.1, zc, x1 - x0 + 0.2, 0.3, zb - za, 1, 0, 0);
    m.paint(PINE2).wall(edgeAB([x0 - 0.1, za], [x0 - 0.1, zb]), 0, zb - za, top - 0.5, top - 0.1, 0, 0);
    for (const z of ends) for (const x of [x0, x1]) { m.paint(BLACK).box(x, g, z, 0.5, 0.7, 0.8); m.paint(PINE).box(x, g + 0.7, z, 0.12, FRAME - 0.8, 0.12, 1, 0, 3); }
    return;
  }
  for (const z of ends) {
    for (const x of [x0, x1]) {
      planter(k, x, g, z, 0.5, 0.8);
      m.paint(PINE).box(x, g + 0.6, z, 0.12, top - g - 0.6 + (x === x0 ? 0.5 : 0.2), 0.12);
    }
    m.paint(PINE);
    for (const s of [-0.085, 0.085]) m.box(xc, top - 0.16, z + s, x1 - x0 + 0.24, 0.18, 0.05, 1, 0, 0);
  }
  m.paint(PINE);
  for (const x of [x0 - 0.085, x0 + 0.085, x1 - 0.085, x1 + 0.085]) m.box(x, top + 0.02, zc, 0.05, 0.18, zb - za + 0.1, 1, 0, 0);
  lattice(k, x0 - 0.085, ends[0] + 0.06, ends[1] - 0.06, top - 0.5, top + 0.02);
  ends.forEach((z, j) => basket(k, x0 - 0.05, top - 1.1, z + (j ? -0.42 : 0.42), i * 2 + j, j ? 1 : -1));
}

function forecourt(k: MassSite) {
  const m = k.m, P = (x: number, z: number, l = LIFT): P3 => [x, k.groundY(x, z) + l, z];
  const slabs: [number, number, number, number][] = [[676.6, 679.25, -946.8, -941.6], [676.0, X0, -941.6, -936.4]];
  m.paint(PAVING);
  for (const [x0, x1, z0, z1] of slabs) {
    const n = k.lod ? 1 : Math.ceil((z1 - z0) / 2);
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
      m.faceTo([P(x0, a), P(x1, a), P(x1, b), P(x0, b)], 0, 1, 0);
      if (!k.lod) m.faceTo([P(x0, a), P(x0, b), P(x0, b, -0.2), P(x0, a, -0.2)], -1, 0, 0);
    }
    if (!k.lod) {
      m.faceTo([P(x0, z0), P(x1, z0), P(x1, z0, -0.2), P(x0, z0, -0.2)], 0, 0, -1);
      m.faceTo([P(x0, z1), P(x1, z1), P(x1, z1, -0.2), P(x0, z1, -0.2)], 0, 0, 1);
    }
  }
  if (k.lod) return;
  m.paint(JOINT);
  for (const [x0, x1, z0, z1] of slabs) {
    for (let z = z0 + 1.4; z < z1 - 0.3; z += 1.5) m.faceTo([P(x0, z, LIFT + 0.01), P(x1, z, LIFT + 0.01), P(x1, z + 0.025, LIFT + 0.01), P(x0, z + 0.025, LIFT + 0.01)], 0, 1, 0);
    m.faceTo([P(677.6, z0, LIFT + 0.01), P(677.625, z0, LIFT + 0.01), P(677.625, z1, LIFT + 0.01), P(677.6, z1, LIFT + 0.01)], 0, 1, 0);
  }
}

const TABLES: XZ[] = [[678.3, -945.6], [678.3, -943.45]];

function plaza(k: MassSite, solid: boolean) {
  const m = k.m, G = (x: number, z: number) => k.groundY(x, z) + LIFT;
  if (k.lod === 2 && !solid) { TRELLIS.forEach((_, i) => trellis(k, i, false)); return; }
  if (!solid) forecourt(k);
  TRELLIS.forEach((_, i) => trellis(k, i, solid));
  for (const [x, z] of TABLES) {
    if (solid) m.box(x, G(x, z) - 0.2, z, 1.6, 0.95, 1.7);
    else if (!k.lod) picnic(k, x, G(x, z), z, 1.7);
    else m.paint(PLANK).box(x, G(x, z) + 0.4, z, 1.5, 0.35, 1.7);
  }
  TRELLIS.forEach(([za, zb, x0, x1], i) => {
    const x = (x0 + x1) / 2, z = (za + zb) / 2;
    if (!i) {
      if (solid) m.box(x, G(x, z) - 0.2, z, 1.5, 0.95, 1.7);
      else if (!k.lod) picnic(k, x, G(x, z), z, 1.7);
      return;
    }
    if (solid) m.box(x, G(x, z) - 0.2, z, 0.7, 0.95, 1.8);
    else if (!k.lod) bistro(k, x, G(x, z), z);
  });
}

function numerals(k: MassSite) {
  const m = k.m, e = edgeAB([X0 - 0.7, -942.85], [X0 - 0.7, -941.6]), y = k.model.base + 3.3, t = 0.07, h = 0.5, w = 0.28;
  m.paint(IRON);
  const bar = (a: number, b: number, p: number, q: number) => m.relief(e, a, b, y + p, y + q, 0.05);
  bar(0, t, h * 0.35, h); bar(0, w, h * 0.3, h * 0.3 + t); bar(w - t - 0.03, w - 0.03, 0, h);
  bar(0.46, 0.46 + t, 0, h); bar(0.4, 0.46, h - t - 0.03, h - 0.03);
  bar(0.68, 0.68 + t, 0, h); bar(0.68 + w - t, 0.68 + w, 0, h); bar(0.68 + t, 0.68 + w - t, 0, t); bar(0.68 + t, 0.68 + w - t, h - t, h);
}

const DECKING = S(SURF.wood, 0x8a6c52), CUSHION = S(SURF.plain, 0xd9d4c8), WICKER = S(SURF.plain, 0x4a4642), WATER = S(SURF.plain, 0x4a93a8);

function sofa(k: MassSite, x: number, y: number, z: number, L: number, fx: number, fz: number) {
  const m = k.m, ux = -fz, uz = fx;
  m.paint(WICKER).box(x, y, z, L, 0.3, 0.85, ux, uz);
  m.box(x - fx * 0.35, y + 0.3, z - fz * 0.35, L, 0.45, 0.15, ux, uz);
  m.paint(CUSHION).box(x + fx * 0.06, y + 0.3, z + fz * 0.06, L - 0.1, 0.14, 0.68, ux, uz);
  const n = Math.max(1, Math.round(L / 0.8));
  for (let i = 0; i < n; i++) {
    const o = -L / 2 + (L * (i + 0.5)) / n;
    m.paint(i % 2 ? S(SURF.plain, 0x5a6fa8) : CUSHION).box(x + ux * o - fx * 0.2, y + 0.44, z + uz * o - fz * 0.2, L / n - 0.12, 0.36, 0.16, ux, uz);
  }
}

function lounge(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, y = k.mass.y1;
  const px = 695.2, pz = -938.8;
  m.paint(DECKING).box(px, y, pz, 6.4, 0.45, 3.8);
  m.paint(WATER).faceTo([[px - 2.6, y + 0.47, pz - 1.2], [px + 2.6, y + 0.47, pz - 1.2], [px + 2.6, y + 0.47, pz + 1.2], [px - 2.6, y + 0.47, pz + 1.2]], 0, 1, 0);
  m.paint(DECKING).box(693.5, y, -932.2, 8, 0.12, 4);
  if (k.lod) { m.paint(CUSHION).box(693.5, y + 0.12, -931.2, 5, 0.6, 0.8); m.box(686, y, -931.4, 5, 0.5, 1); return; }
  m.paint(COPING);
  for (const s of [-1, 1]) { m.box(px, y + 0.45, pz + s * 1.3, 5.6, 0.08, 0.2); m.box(px + s * 2.7, y + 0.45, pz, 0.2, 0.08, 2.4); }
  for (const x of [683.2, 684.6, 686.0, 687.4]) {
    m.paint(WICKER).box(x, y, -932.2, 0.7, 0.25, 1.9);
    m.paint(CUSHION).box(x, y + 0.25, -932.5, 0.62, 0.1, 1.2);
    m.paint(CUSHION).faceTo([[x - 0.31, y + 0.35, -931.9], [x + 0.31, y + 0.35, -931.9], [x + 0.31, y + 0.8, -931.3], [x - 0.31, y + 0.8, -931.3]], 0, 1, -0.7);
    m.faceTo([[x - 0.31, y + 0.35, -931.9], [x + 0.31, y + 0.35, -931.9], [x + 0.31, y + 0.8, -931.3], [x - 0.31, y + 0.8, -931.3]], 0, -1, 0.7);
  }
  sofa(k, 693.5, y + 0.12, -931.0, 4.2, 0, -1);
  sofa(k, 690.4, y + 0.12, -932.6, 2.2, 1, 0);
  sofa(k, 696.6, y + 0.12, -932.6, 2.2, -1, 0);
  m.paint(WICKER).box(693.5, y + 0.12, -932.8, 1.8, 0.38, 0.9);
  m.paint(S(SURF.plain, 0x2a2a2a)).box(693.5, y + 0.5, -932.8, 1.2, 0.02, 0.4);
  bistro(k, 684, y, -938.5); bistro(k, 687.5, y, -938.5);
  for (const x of [682, 685.7, 689.5]) planter(k, x, y, -941.0, 0.6, 0.6, 0.6);
}

const TRIMW = S(SURF.plain, 0xeeede8), SPANDREL = S(SURF.plain, 0xb4b5b2), CAPW = S(SURF.plain, 0xd6d5cf);

function relief(k: MassSite) {
  if (k.lod) return;
  const m = k.m, lite = !k.close;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (!(e.nx < -0.9 && e.a[0] < X0 + 1) && !(e.nz < -0.9 && e.a[1] < -955)) continue;
    for (const p of w.fit?.panels ?? []) {
      const o = p.depth, white = p.wall.c === 0xe6e4de, brick = p.wall.s === SURF.brick || p.wall.s === SURF.brick2;
      const R = (a: number, b: number, y0: number, y1: number, d: number) => m.ebox(e, a, b, y0, y1, o, o + d, lite ? 1 : 0);
      if (o > 0.05 && p.y1 > k.mass.y1) m.paint(CAPW).ebox(e, p.s0 - 0.04, p.s1 + 0.04, p.y1 - 0.14, p.y1 + 0.04, -0.05, o + 0.06);
      if (o > 0.05 && brick && p.y1 > k.mass.y0 + 5) m.paint(S(p.wall.s, shade(p.wall.c, 0.88))).ebox(e, p.s0 - 0.03, p.s1 + 0.03, p.y1 - 0.22, p.y1, 0, o + 0.05);
      if (!p.win || p.blank) continue;
      const { w: ww, h, sill, floorH } = p.win, jul = Math.abs(o - 0.7) < 0.01;
      if (h >= 2.5 && p.base < k.model.base + 0.5) continue;
      for (let c = 0; c < p.n; c++) {
        const mid = p.a + (c + 0.5) * p.bw, a = mid - ww / 2, b = mid + ww / 2;
        const lo = p.base + sill, hi = p.base + (p.rows - 1) * floorH + sill + h;
        if (white && !jul) {
          m.paint(TRIMW);
          R(a - 0.2, a, lo - 0.12, hi + 0.2, 0.16); R(b, b + 0.2, lo - 0.12, hi + 0.2, 0.16); R(a, b, hi, hi + 0.2, 0.16);
          for (let r = 0; r + 1 < p.rows; r++) m.paint(SPANDREL).wall(e, a, b, lo + r * floorH + h, lo + (r + 1) * floorH, 0, 0, o + 0.02);
        }
        for (let r = 0; r < p.rows; r++) {
          const y0 = lo + r * floorH, y1 = y0 + h;
          if (jul) { if (brick) { m.paint(S(p.wall.s, shade(p.wall.c, 0.85))); R(a - 0.1, b + 0.1, y1, y1 + 0.24, 0.04); } continue; }
          if (white) { m.paint(TRIMW); R(a, b, y0 - 0.12, y0, 0.08); }
          else if (brick) {
            m.paint(COPING); R(a - 0.08, b + 0.08, y0 - 0.1, y0, 0.08);
            m.paint(S(p.wall.s, shade(p.wall.c, 0.85))); R(a - 0.08, b + 0.08, y1, y1 + 0.24, 0.04);
          } else if (ww > 1) { m.paint(TRIMW); R(a - 0.06, b + 0.06, y0 - 0.08, y0, 0.07); }
        }
      }
    }
  }
}

function masonry(k: MassSite) {
  if (k.lod) return;
  const m = k.m, st = k.detail.style.wall, dark = S(st.s, shade(st.c, 0.82));
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.runs.every((r) => r.hide > k.mass.y1 - 0.1)) continue;
    m.paint(dark).relief(e, 0, e.len, k.top - 0.3, k.top - 0.12, 0.05, !k.close);
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      for (let r = 0; r < p.rows; r++) {
        const c = p.a + p.bw / 2, a = c - p.win.w / 2, b = c + p.win.w / 2, y0 = p.base + r * p.win.floorH + p.win.sill, y1 = y0 + p.win.h;
        m.paint(dark).relief(e, a - 0.08, b + 0.08, y1, y1 + 0.25, 0.05, !k.close);
        if (p.win.h < 2.5) m.paint(dark).relief(e, a - 0.08, b + 0.08, y0 - 0.12, y0, 0.09);
      }
    }
  }
}

 
function underpass(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m;
  for (const h of k.detail.hollows ?? []) {
    m.paint(PIER);
    for (const [x, z] of h.posts) { const g = k.groundY(x, z); m.box(x, g - 0.3, z, 0.62, h.top - g + 0.3, 0.62, 1, 0, 3); }
    if (k.lod) continue;
    for (const l of h.sides) {
      const L = l.s1 - l.s0;
      if (L < 10) continue;
      const e = l.e, n = Math.round(L / 8.5);
      m.paint(S(SURF.concrete, 0x8d8880)).wall(e, l.s0, l.s1, h.floor - 0.4, h.top, 0, 0, 0.03);
      for (let i = 0; i <= n; i++) {
        const s = Math.min(l.s1 - 0.35, Math.max(l.s0 + 0.35, l.s0 + (L * i) / n));
        m.paint(PIER).relief(e, s - 0.35, s + 0.35, h.floor - 0.4, h.top, 0.2);
        if (i === n) break;
        const c = l.s0 + (L * (i + 0.5)) / n;
        m.paint(S(SURF.door, 0x4a4d50)).wall(e, c - 0.9, c + 0.9, h.floor - 0.1, h.floor + 2.2, 0, 0, 0.06);
        m.paint(IRON).relief(e, c - 1.0, c + 1.0, h.floor + 2.2, h.floor + 2.3, 0.1, true);
        m.paint(S(SURF.lamp, 0xfff0d8)).faceTo([at(e, c - 0.6, h.top - 0.03, 2.3), at(e, c + 0.6, h.top - 0.03, 2.3), at(e, c + 0.6, h.top - 0.03, 2.6), at(e, c - 0.6, h.top - 0.03, 2.6)], 0, -1, 0);
      }
    }
  }
}

const wob = (i: number, j: number) => { const v = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v); };

function lobe(k: MassSite, x: number, y: number, z: number, r: number, h: number, seed: number, col: number) {
  const m = k.m, N = 6, rings = k.lod ? [-0.3, 0.7] : [-0.4, 0.4, 1.05], first = m.nv, turn = wob(seed, 1) * 6.28;
  m.paint(S(SURF.foliage, col));
  rings.forEach((a, q) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i <= N; i++) {
      const w = i % N, t = turn - ((i + (q % 2) * 0.5) / N) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t);
      const bump = wob(w + seed * 3.1, q), R = r * ca * (0.82 + 0.34 * bump);
      const nx = cx * ca + (wob(w, seed + q) - 0.5) * 0.8, ny = sa + 0.35, nz = cz * ca + (wob(q + 4, w + seed) - 0.5) * 0.8, l = Math.hypot(nx, ny, nz);
      m.col = shade(col, 0.5 + 0.65 * ((sa + 0.4) / 1.4) + 0.4 * (bump - 0.5));
      m.v(x + cx * R, y + h * (0.3 + 0.7 * sa) * (q ? 0.9 + 0.2 * bump : 1), z + cz * R, nx / l, ny / l, nz / l, (i / N) * 2.5 * r + seed, a * r * 0.4);
    }
  });
  m.col = shade(col, 1.15);
  const top = m.v(x, y + h, z, 0, 1, 0, seed + 1.2 * r, 0.7 * r);
  for (let q = 0; q + 1 < rings.length; q++) for (let i = 0; i < N; i++) { const a = first + q * (N + 1) + i; m.q(a, a + 1, a + N + 2, a + N + 1); }
  for (let i = 0; i < N; i++) { const a = top - N - 1 + i; m.tri(a, a + 1, top); }
}

const MULCH = S(SURF.gravel, 0x5a4434), FRAMEC = S(SURF.plain, 0x1d1f21), GREENS = [0x4a6a2c, 0x5c7a30, 0x3f5c2a, 0x6e8a34];
const SLAB = S(SURF.concrete, 0xa9a59d), WALK = 0.06, MEET = 0.03, ARC = 9.0;

const kerb = (z: number): XZ => [676.6 + 2.7 * Math.min(1, Math.max(0, (z + 964.3) / 6.9)), z];

type Cut = [XZ, XZ];
const APRON: Cut[] = [
  [[680.2, -958.6], kerb(-958.6)], [[680.2, -960.0], kerb(-960.6)], [[681.3, -960.0], kerb(-962.6)], [[681.3, -960.6], kerb(-964.4)],
  [[681.8, -961.1], [678.0, -964.4]], [[682.0, -961.4], [679.0, -964.6]],
];
const ON_KERB = 4;
const arcCuts = (n: number): Cut[] => Array.from({ length: n + 1 }, (_, i): Cut => { const d = 216 + (54 * i) / n; return [rad(5.0, d), rad(ARC, d)]; });
const TERRACE: Cut[] = [
  [[687.4, -965.0], [686.9, -969.8]], [[687.4, -968.2], [688.2, -970.6]], [[689.4, -968.2], [691.2, -973.6]],
  [[692.0, -968.2], [692.0, -973.6]], [[695.0, -968.2], [695.0, -973.6]], [[697.5, -968.2], [697.5, -972.4]],
  [[700.0, -968.2], [700.0, -971.2]], [[704.0, -968.2], [704.0, -971.0]], [[707.6, -968.2], [707.6, -970.4]],
];
const RIM: XZ[] = [[688.2, -970.6], [691.2, -973.6], [695.0, -973.6]];
const RIM_D = 1.5, RIM_H = 0.6;

const lerp2 = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const lay = (k: MassSite, p: XZ, l = WALK): P3 => [p[0], k.groundY(p[0], p[1]) + l, p[1]];

function cover(k: MassSite, cuts: Cut[], lift: (i: number, out: boolean) => number, skirt: boolean) {
  const m = k.m;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = cuts[i], [c, d] = cuts[i + 1];
    const A = lay(k, a, lift(i, false)), B = lay(k, b, lift(i, true)), C = lay(k, c, lift(i + 1, false)), D = lay(k, d, lift(i + 1, true));
    m.faceTo([A, B, D, C], 0, 1, 0);
    if (!skirt) continue;
    const nx = b[0] - a[0], nz = b[1] - a[1];
    m.faceTo([B, D, [D[0], D[1] - 0.25, D[2]], [B[0], B[1] - 0.25, B[2]]], nx, 0, nz);
  }
}

function endSkirt(k: MassSite, cut: Cut, next: Cut, l0 = WALK, l1 = WALK) {
  const A = lay(k, cut[0], l0), B = lay(k, cut[1], l1);
  k.m.faceTo([A, B, [B[0], B[1] - 0.25, B[2]], [A[0], A[1] - 0.25, A[2]]], cut[1][0] - next[1][0] + cut[0][0] - next[0][0], 0, cut[1][1] - next[1][1] + cut[0][1] - next[0][1]);
}

function bush(k: MassSite, x: number, y: number, z: number, r: number, h: number, seed: number, col: number) {
  if (k.lod) { lobe(k, x, y, z, r, h, seed, col); return; }
  const m = k.m, cy = y + h * 0.42, ry = h * 0.58, n = Math.round((k.close ? 150 : 60) * (0.3 + r)), size = (k.close ? 0.1 : 0.14) * (0.6 + r);
  lobe(k, x, y, z, r * 0.86, h * 0.9, seed, shade(col, 0.7));
  m.paint(S(SURF.foliage, col));
  for (let i = 0; i < n; i++) {
    const v = 1 - (1.35 * (i + 0.5)) / n, t = i * 2.39996 + seed, c = Math.sqrt(1 - v * v), dx = Math.cos(t) * c, dz = Math.sin(t) * c;
    const a = wob(seed * 7 + i, 1), b = wob(seed * 7 + i, 2), out = 0.86 + 0.2 * a + 0.1 * Math.sin(t * 3 + v * 5);
    const px = x + dx * r * out, py = cy + v * ry * out, pz = z + dz * r * out, L = size * (0.7 + 0.6 * b);
    const spin = a * 20, ux = -dz * Math.cos(spin) - dx * v * Math.sin(spin), uy = c * Math.sin(spin), uz = dx * Math.cos(spin) - dz * v * Math.sin(spin);
    const wx = v * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - v * ux, tip = L * 0.45;
    const nl = Math.hypot(dx, v + 0.5, dz), nx = dx / nl, ny = (v + 0.5) / nl, nz = dz / nl;
    m.col = shade(col, 0.62 + 0.45 * (v + 0.35) / 1.35 + 0.3 * (b - 0.5));
    const P = (p: number, q: number, o: number) => m.v(px + ux * p + wx * q + dx * o, py + uy * p + wy * q + v * o, pz + uz * p + wz * q + dz * o, nx, ny, nz, a * 3 + p, b * 3 + q);
    m.tri(P(-L * 0.7, -L * 0.75, -tip * 0.5), P(L * 1.1, 0, tip), P(-L * 0.7, L * 0.75, -tip * 0.5));
  }
}

function tuft(k: MassSite, x: number, y: number, z: number, h: number, seed: number) {
  const m = k.m, n = k.close ? 22 : 10;
  m.paint(S(SURF.foliage, 0x7d8448));
  for (let i = 0; i < n; i++) {
    const t = i * 2.4 + seed, c = Math.cos(t), d = Math.sin(t), v = wob(seed, i), out = h * (0.25 + 0.45 * v), up = h * (1.05 - 0.4 * v), w = 0.035;
    m.col = shade(i % 3 ? 0x7d8448 : 0x9a8f5a, 0.75 + 0.4 * wob(i, seed));
    const A: P3 = [x - d * w, y, z + c * w], B: P3 = [x + d * w, y, z - c * w], T: P3 = [x + c * out, y + up, z + d * out];
    m.faceTo([A, B, T], c, 0.5, d); m.faceTo([A, B, T], -c, -0.5, -d);
  }
}

function rimLine(o: number, t = 0): XZ[] {
  const E = [edgeAB(RIM[0], RIM[1]), edgeAB(RIM[1], RIM[2])];
  const [e, f] = E, mx = -(e.nx + f.nx), mz = -(e.nz + f.nz), dot = -(mx * e.nx + mz * e.nz);
  return [pt2(e, t, -o), [RIM[1][0] + (mx * o) / dot, RIM[1][1] + (mz * o) / dot], pt2(f, f.len - t, -o)];
}

function band(k: MassSite, L: XZ[], y0: number, y1: number, side: number) {
  for (let i = 0; i + 1 < L.length; i++) {
    const e = edgeAB(L[i], L[i + 1]);
    k.m.faceTo([[L[i][0], y0, L[i][1]], [L[i + 1][0], y0, L[i + 1][1]], [L[i + 1][0], y1, L[i + 1][1]], [L[i][0], y1, L[i][1]]], -e.nx * side, 0, -e.nz * side);
  }
}

function lid(k: MassSite, A: XZ[], B: XZ[], ya: number, yb = ya, up = 1) {
  for (let i = 0; i + 1 < A.length; i++) k.m.faceTo([[A[i][0], ya, A[i][1]], [A[i + 1][0], ya, A[i + 1][1]], [B[i + 1][0], yb, B[i + 1][1]], [B[i][0], yb, B[i][1]]], 0, up, 0);
}

function ends(k: MassSite, A: XZ[], B: XZ[], y0: number, y1: number, side = 1) {
  const n = A.length - 1;
  for (const [i, j] of [[0, 1], [n, n - 1]]) {
    k.m.faceTo([[A[i][0], y0, A[i][1]], [B[i][0], y0, B[i][1]], [B[i][0], y1, B[i][1]], [A[i][0], y1, A[i][1]]], (A[i][0] - A[j][0]) * side, 0, (A[i][1] - A[j][1]) * side);
  }
}

function raisedBed(k: MassSite, solid: boolean) {
  const m = k.m, g = k.groundY(RIM[1][0], RIM[1][1]), top = g + RIM_H;
  if (solid) {
    for (let i = 0; i < 2; i++) { const e = edgeAB(RIM[i], RIM[i + 1]); m.ebox(e, i ? -0.5 : 0, e.len, g - 0.4, top, -RIM_D, 0); }
    return;
  }
  const A = rimLine(0), B = rimLine(RIM_D), C = rimLine(-0.06, -0.06), D = rimLine(RIM_D + 0.06, -0.06), E = rimLine(0.3, 0.3), F = rimLine(RIM_D - 0.3, 0.3);
  const wall = top - 0.1, soil = top - 0.08;
  m.paint(PIER);
  band(k, A, g - 0.4, wall, -1); band(k, B, g - 0.4, wall, 1); ends(k, A, B, g - 0.4, wall);
  m.paint(COPING);
  lid(k, C, E, top); lid(k, F, D, top);
  for (const i of [0, 2]) m.faceTo([[C[i][0], top, C[i][1]], [D[i][0], top, D[i][1]], [F[i][0], top, F[i][1]], [E[i][0], top, E[i][1]]], 0, 1, 0);
  band(k, C, wall, top, -1); band(k, D, wall, top, 1); ends(k, C, D, wall, top);
  m.paint(MULCH); lid(k, E, F, soil);
  const mid = rimLine(RIM_D / 2, 0.75);
  if (k.lod) {
    m.paint(S(SURF.foliage, GREENS[0]));
    const P = rimLine(0.4, 0.4), Q = rimLine(RIM_D / 2, 0.6), R = rimLine(RIM_D - 0.4, 0.4);
    lid(k, P, Q, soil, soil + 0.5); lid(k, Q, R, soil + 0.5, soil);
    return;
  }
  lid(k, C, A, wall, wall, -1); lid(k, B, D, wall, wall, -1);
  m.paint(COPING); band(k, E, soil, top, 1); band(k, F, soil, top, -1); ends(k, E, F, soil, top, -1);
  let s = 40;
  for (let i = 0; i < 2; i++) {
    const L = Math.hypot(mid[i + 1][0] - mid[i][0], mid[i + 1][1] - mid[i][1]), n = Math.round(L / 0.95);
    for (let j = i; j <= n; j++) {
      const [x, z] = lerp2(mid[i], mid[i + 1], j / n), v = wob(s, 3);
      if (s % 3 === 1) tuft(k, x, soil - 0.02, z, 0.8, s); else bush(k, x, soil - 0.03, z, 0.42 + 0.1 * v, 0.45 + 0.3 * v, s, GREENS[s % 4]);
      s++;
    }
  }
}

function beds(k: MassSite) {
  const m = k.m, n = k.lod ? 4 : 8, L = () => 0.04;
  const width = (t: number) => 0.15 + 1.6 * Math.sqrt(Math.sin((Math.PI / 2) * Math.min(1, t * 1.6)));
  const outer: Cut[] = Array.from({ length: n + 1 }, (_, i): Cut => { const t = i / n, d = 217 + 53 * t; return [rad(ARC - 0.05, d), rad(ARC + width(t), d)]; });
  outer.push([[687.0, -969.8], [685.4, -970.4]], [[688.2, -970.55], [687.1, -971.7]]);
  const foot: Cut[] = [[[687.2, -968.4], [687.2, -968.7]], [[687.8, -968.4], [687.8, -969.5]], [[700, -968.4], [700, -969.6]], [[707.4, -968.4], [707.4, -969.6]]];
  const side: Cut[] = [[[687.1, -965.68], [686.1, -965.68]], [[687.1, -968.6], [686.1, -968.6]]];
  m.paint(MULCH);
  cover(k, outer, L, !k.lod);
  if (!k.lod) { endSkirt(k, outer[0], outer[1], 0.04, 0.04); }
  cover(k, foot, () => WALK + 0.03, !k.lod); cover(k, side, () => WALK + 0.03, !k.lod);
  if (k.lod) {
    m.paint(S(SURF.foliage, GREENS[0]));
    for (let i = 0; i < 4; i++) { const [x, z] = rad(ARC + 0.8, 226 + 12 * i); lobe(k, x, k.groundY(x, z), z, 0.55, 0.7, i, GREENS[i]); }
    return;
  }
  let s = 1;
  const put = (p: XZ, r: number, h: number, col = GREENS[s % 4]) => bush(k, p[0], k.groundY(p[0], p[1]) + 0.03, p[1], r, h, s++, col);
  const grass = (p: XZ, h: number) => tuft(k, p[0], k.groundY(p[0], p[1]) + 0.02, p[1], h, s++);
  for (let i = 0; i < 8; i++) {
    const d = 226 + i * 6, v = wob(i, 9);
    put(rad(ARC + 0.55 + 0.2 * v, d), 0.32 + 0.16 * v, 0.5 + 0.4 * v);
    if (i % 2) grass(rad(ARC + 1.3, d + 3), 0.75); else put(rad(ARC + 1.3, d + 3), 0.36, 0.38, i % 4 ? 0x6a4a34 : GREENS[2]);
  }
  put([686.3, -969.9], 0.45, 0.8); grass([686.9, -970.9], 0.8);
  for (const z of [-966.3, -967.3, -968.3]) put([686.55, z], 0.36, 0.5);
  for (const x of [687.9, 690.6, 691.5, 695.25, 699.5, 703.75, 707.0]) put([x, -969.2], 0.38, 0.55);
  for (const x of [694.6, 695.9, 698.85, 700.15, 703.1, 704.4]) grass([x, -969.25], 0.6);
}

function cornerWalk(k: MassSite, solid: boolean) {
  raisedBed(k, solid);
  if (solid || k.lod === 2) return;
  const m = k.m, cuts = [...APRON, ...arcCuts(k.lod ? 3 : 9), ...TERRACE];
  const lift = (i: number, out: boolean) => (out && i < ON_KERB ? MEET : WALK);
  m.paint(SLAB);
  cover(k, cuts, lift, !k.lod);
  if (!k.lod) {
    const N = cuts.length - 1;
    endSkirt(k, cuts[0], cuts[1], WALK, MEET); endSkirt(k, cuts[N], cuts[N - 1]);
    m.paint(S(SURF.plain, 0x8c8982));
    const joint = (a: XZ, b: XZ) => { const e = edgeAB(a, b), l = WALK + 0.012; m.faceTo([lay(k, a, l), lay(k, b, l), lay(k, pt2(e, e.len, 0.025), l), lay(k, pt2(e, 0, 0.025), l)], 0, 1, 0); };
    for (const [z, x] of [[-960.2, 681.0], [-961.6, 681.8], [-963.0, 682.1]]) joint([kerb(z)[0] + 0.5, z], [x, z]);
    for (let d = 222; d < 270; d += 12) joint(rad(5.5, d), rad(ARC, d));
    joint([687, -967.2], [687 - Math.sqrt(ARC ** 2 - 7.6 ** 2) + 0.1, -967.2]);
    for (const x of [689.5, 692, 694.5, 697, 699.5, 702, 704.5]) joint([x, -969.6], [x, x < 691 ? -971.8 : x < 695 ? -973.6 : x < 697.5 ? -972.6 : -971.0]);
  }
  beds(k);
}

function storefronts(k: MassSite) {
  const m = k.m, lite = !k.close, bay = k.mass.part === 2;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.blank) continue;
      const { w: ww, h, sill, floorH } = p.win, o = p.depth, low = p.base < k.model.base + 0.5;
      if (low ? h < 2.5 : !bay) continue;
      const R = (a: number, b: number, p0: number, p1: number, d = 0.03) => m.ebox(e, a, b, p0, p1, o - 0.14, o + d, lite || !low ? 1 : 0);
      for (let c = 0; c < p.n; c++) for (let r = 0; r < p.rows; r++) {
        const mid = p.a + (c + 0.5) * p.bw, a = mid - ww / 2, b = mid + ww / 2, y0 = p.base + r * floorH + sill, y1 = y0 + h;
        m.paint(FRAMEC);
        if (low) {
          R(a - 0.02, a + 0.07, y0, y1); R(b - 0.07, b + 0.02, y0, y1);
          R(a + 0.07, b - 0.07, y1 - 0.07, y1 + 0.02); R(a + 0.07, b - 0.07, y0 - 0.02, y0 + 0.1);
          R(a + 0.07, b - 0.07, y1 - 0.58, y1 - 0.5, 0.01);
        } else {
          R(a, b, y1 - 0.36, y1 - 0.3, 0.0); R(a, b, y0 + 0.5, y0 + 0.56, 0.0);
        }
        if (bay) {
          const wide = ww > 2;
          if (wide) { R(a - 0.02, a + 0.2, y0, y1, 0.05); R(b - 0.2, b + 0.02, y0, y1, 0.05); }
          else if (Math.abs(e.nx) > 0.5) R(a - 0.02, a + 0.18, y0, y1, 0.05);
          else R(b - 0.18, b + 0.02, y0, y1, 0.05);
        }
      }
    }
  }
}

export default {
  id: 'osm:way/1172331580',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const h of d.hollows ?? []) {
      h.road ??= 'paved';
    }
  },
  draw(k: MassSite) {
    const part = k.mass.part;
    units(k);
    floors(k);
    if (part === 5) arch(k);
    if (part === 1) columns(k, false);
    if (part === 0) logo(k);
    if (part === 2) { fan(k); cornerWalk(k, false); }
    if (part === 6) curve(k);
    if (part === 4) { terrace(k); lounge(k); plaza(k, false); }
    if (k.lod === 2) return;
    if (part === 0 || part === 3) { juliet(k); relief(k); underpass(k); }
    if (part === 2) masonry(k);
    if ((part === 0 || part === 2) && !k.lod) storefronts(k);
    if (part === 0 && !k.lod) numerals(k);
    if (part === 4) mural(k);
    if (part === 7 && !k.lod) stallDoor(k);
  },
  collide(k: MassSite) {
    if (k.mass.part === 1) columns(k, true);
    if (k.mass.part === 4) plaza(k, true);
    if (k.mass.part === 2) cornerWalk(k, true);
  },
} satisfies Site;
