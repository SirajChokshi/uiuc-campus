import { MODE, SURF, at, pt2, type Door, type Edge, type MassSite, type Site, type Surf, type MeshBuf, type P3 } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function glaze(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: { cols?: number; rows?: number; frame?: number; glass?: number; lit?: number; fw?: number } = {}) {
  const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10, base = k.detail.style.win;
  const cols = g.cols ?? 1, rows = g.rows ?? 1, frame = g.frame ?? 0x8a8f92, glass = g.glass ?? 0x2e3a40, lit = g.lit ?? 0.45, fw = g.fw ?? 0.06;
  const id = k.kit.id(`site|${w}|${h}|${cols}|${rows}|${frame}|${glass}|${lit}|${fw}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: fw, seed: 3, lit, room: base.room, band: 0, glass, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
  k.m.paint({ s: 0, c: frame }, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function sheet(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }

function textWidth(font: Record<string, number[]>, text: string, h: number) {
  let w = 0;
  for (const c of text) w += font[c]?.[0] ?? 0;
  return (w * h) / 100;
}

function lettering(m: MeshBuf, font: Record<string, number[]>, text: string, e: Edge, s: number, y: number, h: number, o: number, depth: number, face: Surf, side: Surf, up = 0) {
  const k = h / 100, rx = e.nz, rz = -e.nx, dir = rx * e.tx + rz * e.tz > 0 ? 1 : -1;
  let x0 = e.a[0] + e.tx * s, z0 = e.a[1] + e.tz * s;
  for (const c of text) {
    const g = font[c];
    if (!g) continue;
    const rings = g[1], p0 = 2 + rings;
    let n = 0;
    for (let i = 0; i < rings; i++) n += g[2 + i];
    const X = (i: number) => g[p0 + 2 * i] * k, Y = (i: number) => g[p0 + 2 * i + 1] * k;
    const P = (i: number, d: number): P3 => [x0 + rx * X(i) + e.nx * d, y + Y(i), z0 + rz * X(i) + e.nz * d];
    m.paint(face);
    const b = m.nv;
    const nl = Math.hypot(1, up);
    for (let i = 0; i < n; i++) m.v(...P(i, o + depth), e.nx / nl, up / nl, e.nz / nl, X(i), Y(i));
    for (let t = p0 + 2 * n; t < g.length; t += 3) {
      const [i, j, l] = [g[t], g[t + 1], g[t + 2]];
      if ((X(j) - X(i)) * (Y(l) - Y(i)) - (Y(j) - Y(i)) * (X(l) - X(i)) > 0) m.tri(b + i, b + j, b + l); else m.tri(b + i, b + l, b + j);
    }
    if (depth > 0) {
      m.paint(side);
      for (let r = 0, i0 = 0; r < rings; i0 += g[2 + r++]) {
        for (let q = 0; q < g[2 + r]; q++) {
          const i = i0 + q, j = i0 + ((q + 1) % g[2 + r]), dx = X(j) - X(i), dy = Y(j) - Y(i);
          m.faceTo([P(i, o), P(j, o), P(j, o + depth), P(i, o + depth)], rx * dy, -dx, rz * dy);
        }
      }
    }
    x0 += e.tx * dir * g[0] * k; z0 += e.tz * dir * g[0] * k;
  }
}

function coated(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: { n?: number; rows?: number; frame?: number; glass?: number; lit?: number; fw?: number; seed?: number } = {}) {
  const n = g.n ?? 1, bay = (s1 - s0) / n, h = y1 - y0, base = k.detail.style.win;
  const rows = g.rows ?? 1, frame = g.frame ?? 0x8a8f92, glass = g.glass ?? 0x26323a, lit = g.lit ?? 0.6, fw = g.fw ?? 0.04, seed = g.seed ?? 3;
  const id = k.kit.id(`coat|${bay.toFixed(2)}|${h.toFixed(2)}|${rows}|${frame}|${glass}|${lit}|${fw}|${seed}|${k.model.base}`, { mode: MODE.curtain, floorH: h + 0.5, w: bay, h, sill: 0, recess: 0.05, cols: 1, rows, trim: frame, trimBits: 0, frame, frameW: fw, seed, lit, room: base.room, band: 0, glass, group: 1, shutter: 0, accent: 0, lift: -1, base: k.model.base });
  k.m.paint({ s: 0, c: frame }, id, bay).wall(e, s0, s1, y0, y1, 0, 0, o);
}

const FONT: Record<string, number[]> = {
  " ": [25,0],
  "A": [73,2,8,4,45,102,24,102,-1,-2,19,-2,24,21,45,21,50,-2,70,-2,42,40,28,40,34,77,38,56,2,9,10,10,11,8,8,9,2,2,3,4,5,6,7,5,7,0,0,1,2,0,2,10,0,10,8,8,2,4,8,4,5,8,5,0],
  "E": [60,1,12,4,102,4,-2,54,-2,54,19,22,19,22,40,51,40,51,61,22,61,22,81,54,81,54,102,10,11,0,1,2,3,1,3,4,1,4,5,5,6,7,5,7,8,9,10,0,9,0,1,1,5,8,1,8,9],
  "G": [73,1,23,31,-3,45,-2,56,5,68,34,68,55,35,55,35,36,50,36,49,30,39,19,25,27,21,57,28,77,38,81,49,66,67,66,57,93,36,104,22,100,12,89,2,58,9,16,18,3,21,22,0,21,0,1,21,1,2,2,3,4,4,5,6,4,6,7,4,7,8,13,14,15,13,15,16,13,16,17,13,17,18,13,18,19,19,20,21,2,4,8,2,8,9,2,9,10,12,13,19,21,2,10,21,10,11,11,12,19,11,19,21],
  "I": [29,1,4,22,-2,22,102,4,102,4,-2,2,3,0,2,0,1],
  "L": [56,1,6,4,102,4,-2,52,-2,52,19,22,19,22,102,4,5,0,4,0,1,4,1,2,4,2,3],
  "N": [74,1,10,4,102,4,-2,23,-2,22,60,48,-2,67,-2,67,102,49,102,49,41,23,102,8,9,0,0,1,2,0,2,3,3,4,5,5,6,7,5,7,8,5,8,0,5,0,3],
  "O": [75,2,13,8,27,-2,41,-3,54,3,63,16,69,35,66,78,57,93,41,103,27,102,15,93,3,65,6,21,15,7,39,19,27,22,20,42,22,69,36,82,48,74,52,57,50,30,10,15,16,10,16,17,14,15,10,14,10,11,14,11,12,14,12,0,14,0,1,14,1,2,2,3,4,2,4,5,2,5,6,6,7,8,6,8,9,6,9,10,6,10,17,6,17,18,6,18,19,6,19,20,13,14,2,2,6,20,2,20,13],
  "R": [64,2,12,5,33,102,4,102,4,-2,22,-2,22,34,29,34,42,-2,63,-2,48,38,58,58,58,81,49,97,21,53,21,82,35,81,41,74,39,57,2,12,13,12,2,3,12,3,4,12,4,5,5,6,7,5,7,8,5,8,9,5,9,10,10,11,0,10,0,1,1,2,13,1,13,14,16,12,5,16,5,10,10,1,14,10,14,15,10,15,16],
  "S": [64,1,22,25,-3,48,1,59,22,53,49,23,69,24,78,31,82,38,79,41,69,59,69,53,91,35,103,14,97,4,76,9,52,41,31,38,21,31,18,22,23,19,33,2,33,6,10,20,21,0,20,0,1,1,2,3,7,8,9,7,9,10,7,10,11,7,11,12,12,13,14,18,19,20,18,20,1,6,7,12,17,18,1,5,6,12,5,12,14,16,17,1,16,1,3,4,5,14,4,14,15,15,16,3,15,3,4],
  "T": [65,1,8,1,102,1,81,22,81,22,-2,40,-2,40,81,61,81,61,102,6,7,0,0,1,2,2,3,4,2,4,5,5,6,0,5,0,2],
};
const BRICK = flat(0x9a5442, SURF.brick), SOLDIER = flat(0x7e4638, SURF.brick), MORTAR = flat(0x6e5a50), UPRIGHT = [flat(0x6c3a2e), flat(0x724034), flat(0x68372c)], METAL = flat(0x505a68, SURF.siding), SILVER = flat(0xb7bbbd), FRAME = flat(0xc4c8ca), SILL = flat(0xc9c3b6, SURF.concrete);
const DARK = flat(0x2a2b2d), LAMP = flat(0xffe2b0, SURF.lamp), BLUE = flat(0x2c4a8c), WHITE = flat(0xdfe4ea), ORANGE = flat(0xff6c00), BOLLARD = flat(0xd8b23a);
const G = { frame: 0xc4c8ca, glass: 0x2e3a40, lit: 0.5, fw: 0.07 };
const LIT = 919.5;
const off = (k: MassSite) => (k.lod === 2 ? 0.12 : 0.03);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function win(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, brick: boolean) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  if (brick && k.lod < 2) {
    coated(k, e, a, b, y, y + h, off(k), { frame: G.frame, glass: 0x2c3a40, lit: 1.2, fw: 0.035, n: 3, rows: 4, seed: LIT });
    k.m.paint(FRAME);
    const f = 0.06, o = off(k) + 0.015;
    sheet(k.m, e, a, b, y, y + f, o); sheet(k.m, e, a, b, y + h - f, y + h, o);
    sheet(k.m, e, a, a + f, y + f, y + h - f, o); sheet(k.m, e, b - f, b, y + f, y + h - f, o);
  } else glaze(k, e, a, b, y, y + h, off(k), { ...G, cols: 3, rows: 4 });
  if (k.lod > 0) return;
  m.paint(brick ? BRICK : SILVER); const t = brick ? 0.14 : 0.08, d = brick ? 0.14 : 0.08;
  m.relief(e, a - t, a, y, y + h + t, d);
  m.relief(e, b, b + t, y, y + h + t, d);
  m.relief(e, a, b, y + h, y + h + t, d);
  m.paint(brick ? SILL : SILVER).relief(e, a - 0.18, b + 0.18, y - 0.12, y, 0.2);
}

function storefront(k: MassSite, e: Edge, a: number, b: number, top: number) {
  const B = k.model.base, o = off(k);
  const span = (s0: number, s1: number, y0: number) => {
    if (s1 - s0 < 0.3) return;
    coated(k, e, s0, s1, y0, top, o, { frame: G.frame, glass: 0x2c3a40, lit: 2, fw: 0.05, n: Math.max(1, Math.round((s1 - s0) / 1.1)), rows: Math.max(1, Math.round((top - y0) / 0.8)), seed: LIT });
  };
  let s = a;
  const doors = k.doors.filter((d) => d.wall.e === e && d.s > a && d.s < b).sort((p, q) => p.s - q.s);
  for (const d of doors) {
    const hw = d.w / 2 + 0.12;
    span(s, d.s - hw, B + 0.05);
    const head = d.ground + d.rise + d.h + 0.12;
    span(d.s - hw, d.s + hw, head);
    if (k.lod === 0) {
      k.m.paint(FRAME);
      k.m.relief(e, d.s - hw, d.s - d.w / 2, B - 0.2, head, 0.1, true);
      k.m.relief(e, d.s + d.w / 2, d.s + hw, B - 0.2, head, 0.1, true);
      k.m.relief(e, d.s - d.w / 2, d.s + d.w / 2, head - 0.12, head, 0.1, true);
    }
    s = d.s + hw;
  }
  span(s, b, B + 0.05);
  if (k.lod > 0) return;
  k.m.paint(FRAME);
  k.m.relief(e, a - 0.12, a, B - 0.2, top + 0.1, 0.12);
  k.m.relief(e, b, b + 0.12, B - 0.2, top + 0.1, 0.12);
}

function canopy(k: MassSite, e: Edge, a: number, b: number, depth: number, rise: number) {
  const m = k.m, y = k.model.base + 3.9;
  m.paint(SILVER).ebox(e, a, b, y, y + 0.3, 0, depth);
  if (k.lod === 2) return;
  const n = Math.max(2, Math.round((b - a) / 2.6) + 1);
  for (let i = 0; i < n; i++) {
    const s = a + 0.6 + ((b - a - 1.2) * i) / (n - 1);
    m.paint(FRAME).beam(at(e, s, y + 0.3, depth - 0.25), at(e, s, y + 0.3 + rise, 0.02), 0.05);
    if (k.lod > 0) continue;
    m.relief(e, s - 0.1, s + 0.1, y + 0.2 + rise, y + 0.4 + rise, 0.08);
    if (i < n - 1) { const c = s + (b - a - 1.2) / (n - 1) / 2; m.paint(LAMP).faceTo([at(e, c - 0.2, y - 0.02, 1.2), at(e, c + 0.2, y - 0.02, 1.2), at(e, c + 0.2, y - 0.02, 1.6), at(e, c - 0.2, y - 0.02, 1.6)], 0, -1, 0); }
  }
}

function sign(k: MassSite, e: Edge) {
  const m = k.m, h = 0.78, gap = 0.18, y = k.model.base + 4.65, tw = textWidth(FONT, 'ENGINEERING', h), bw = 0.8, s0 = (e.len - tw - bw - 0.2) / 2, bh = 2 * h + gap;
  m.paint(BLUE);
  if (k.lod === 0) m.relief(e, s0, s0 + bw, y, y + bh, 0.12); else sheet(m, e, s0, s0 + bw, y, y + bh, 0.12);
  const c = s0 + bw / 2, o = 0.14;
  m.paint(WHITE);
  const mark = (x0: number, x1: number, y0: number, y1: number) => sheet(m, e, c + x0, c + x1, y + y0, y + y1, o);
  mark(-0.07, 0.07, 0.42, bh - 0.42);
  mark(-0.17, 0.17, 0.3, 0.42); mark(-0.17, 0.17, bh - 0.42, bh - 0.3);
  if (k.lod < 2) {
    mark(-0.12, 0.12, 0.42, 0.5); mark(-0.12, 0.12, bh - 0.5, bh - 0.42);
    const i = 0.06, t = 0.03, hw = bw / 2 - i;
    mark(-hw, hw, i, i + t); mark(-hw, hw, bh - i - t, bh - i);
    mark(-hw, -hw + t, i, bh - i); mark(hw - t, hw, i, bh - i);
  }
  const t = s0 + bw + 0.2;
  if (k.lod === 2) { m.paint(ORANGE); sheet(m, e, t, t + tw * 0.85, y + 0.1, y + h - 0.1, 0.12); sheet(m, e, t, t + tw, y + h + gap + 0.1, y + bh - 0.1, 0.12); return; }
  const d = k.lod === 0 ? 0.1 : 0;
  lettering(m, FONT, 'ENGINEERING', e, t, y + h + gap, h, 0.03, d, ORANGE, DARK, 2);
  lettering(m, FONT, 'AT ILLINOIS', e, t, y, h, 0.03, d, ORANGE, DARK, 2);
}

function soldiers(k: MassSite, e: Edge, s0: number, s1: number) {
  if (k.lod === 2) return;
  const m = k.m, y0 = k.model.base + 3.95, y1 = y0 + 0.28;
  if (k.lod > 0) { m.paint(SOLDIER); sheet(m, e, s0, s1, y0, y1, 0.03); return; }
  m.paint(MORTAR); sheet(m, e, s0, s1, y0, y1, 0.02);
  const n = Math.round((s1 - s0) / 0.1), p = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { m.paint(UPRIGHT[(i * 7 + (i >> 2)) % 3]); sheet(m, e, s0 + i * p + 0.005, s0 + (i + 1) * p - 0.005, y0 + 0.01, y1 - 0.01, 0.03); }
}

function brickBay(k: MassSite, e: Edge) {
  const B = k.model.base;
  for (const c of [e.len / 2 - 3.1, e.len / 2 + 3.1]) win(k, e, c, B + 0.5, 2.3, 2.75, true);
  soldiers(k, e, 0, e.len);
  if (k.mass.part === 2) sign(k, e);
}

function lamp(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(DARK).relief(e, s - 0.2, s + 0.2, y, y + 0.3, 0.25);
  k.m.paint(LAMP).wall(e, s - 0.15, s + 0.15, y + 0.03, y + 0.18, 0, 0, 0.27);
}

function spout(k: MassSite, e: Edge, s: number) {
  const B = k.model.base;
  k.m.paint(FRAME).relief(e, s - 0.08, s + 0.08, B - 0.2, B + 5.0, 0.14);
  k.m.relief(e, s - 0.25, s + 0.25, B + 5.0, B + 5.4, 0.25);
}

function overhead(k: MassSite, d: Door) {
  const e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, o = (d.seat ?? 0) + 0.13;
  glaze(k, e, a, b, y + 0.25, y + d.h, o, { cols: 4, rows: 5, frame: 0xd6d9da, glass: 0x7d8a90, lit: 0.3, fw: 0.1 });
  k.m.paint(FRAME);
  sheet(k.m, e, a, b, y, y + 0.25, o);
  if (k.lod > 0) return;
  k.m.relief(e, a - 0.15, a, y - 0.2, y + d.h + 0.15, 0.2);
  k.m.relief(e, b, b + 0.15, y - 0.2, y + d.h + 0.15, 0.2);
  k.m.relief(e, a, b, y + d.h, y + d.h + 0.15, 0.2);
  k.m.paint(BOLLARD);
  for (const s of [a - 0.5, b + 0.5]) { const [x, z] = pt2(e, s, 0.45); k.m.cyl(x, k.groundY(x, z) - 0.2, z, 0.1, 0.1, 1.3, 8); }
}

function service(k: MassSite, e: Edge) {
  const B = k.model.base, S = (x: number) => along(e, x, 1620.4);
  for (const x of [-752.5, -728.5, -716, -692.5]) win(k, e, S(x), B + 0.8, 2.4, 2.8, false);
  if (k.lod === 2) return;
  for (const d of k.doors) if (d.wall.e === e && d.leaf === 'overhead') overhead(k, d);
  if (k.lod > 0) return;
  for (const x of [-749.3, -732.2, -712.6, -695.8]) spout(k, e, S(x));
  for (const x of [-752.5, -740.7, -728.5, -722.3, -716, -704.3, -692.5]) lamp(k, e, S(x), B + 5.2);
}

export default {
  id: 'osm:way/897755565',
  style(st) {
    st.wall = { ...(st.wall.s === SURF.siding ? METAL : BRICK) };
    st.trim = { ...SILVER };
    st.plinthH = 0;
  },
  draw(k) {
    const m = k.m, B = k.model.base, part = k.mass.part, top = k.mass.y1;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (w.runs.every((r) => r.own && r.hide > top - 0.2)) continue;
      if (k.lod < 2) for (const r of w.runs) if (r.hide < top - 0.2) m.paint(SILVER).ebox(e, r.s0, r.s1, k.top - 0.3, k.top + 0.03, -0.3, 0.06, 0);
      if (part === 0) {
        if (e.nz > 0.9) service(k, e);
        else if (e.nx > 0.9) {
          m.paint(BRICK);
          if (k.lod === 0) m.relief(e, 0, 2.6, B - 0.4, k.top - 0.3, 0.08); else sheet(m, e, 0, 2.6, B - 0.4, top, off(k));
          win(k, e, 4.4, B + 0.5, 2.4, 3.0, false);
          win(k, e, 14, B + 0.5, 2.4, 3.0, false);
          if (k.lod === 0) { spout(k, e, 9.5); lamp(k, e, 14, B + 5.2); }
        } else if (e.nx < -0.9) {
          win(k, e, 6, B + 0.55, 2.2, 3.0, true);
          win(k, e, 14.5, B + 0.55, 2.2, 3.0, true);
        }
      } else if ((part === 1 || part === 2) && Math.abs(e.nx) > 0.9) {
        for (const r of w.runs) if (r.hide < B + 3.9) soldiers(k, e, r.s0, r.s1);
      } else if (e.nz < -0.9) {
        if (part === 1 || part === 2) brickBay(k, e);
        else if (part === 3) {
          storefront(k, e, 0.3, 8.2, B + 3.85);
          storefront(k, e, e.len - 8.2, e.len - 0.3, B + 3.85);
          win(k, e, e.len / 2, B + 0.8, 2.0, 2.8, false);
          canopy(k, e, 0, e.len, 3, 1.6);
        } else {
          const d = k.doors.find((q) => q.wall.e === e);
          if (!d) continue;
          const a = Math.max(0.4, d.s - 3), b = Math.min(e.len - 0.4, d.s + 3);
          storefront(k, e, a, b, B + 3.85);
          canopy(k, e, a - 0.4, b + 0.4, 2.6, 1.1);
        }
      }
    }
  },
} satisfies Site;
