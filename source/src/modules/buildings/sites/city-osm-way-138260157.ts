
import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const S = (s: number, c: number): Surf => ({ s, c });
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function tube(m: MeshBuf, a: P3, b: P3, r: number, n: number, caps = 0, r1 = r) {
  const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]);
  if (L < 1e-4) return;
  const w = unit(d), u = unit(cross(w, Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(w, u);
  const dir = (i: number): V => { const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; };
  const s0 = m.nv;
  for (let i = 0; i <= n; i++) {
    const q = dir(i), arc = (i / n) * 6.283 * r;
    m.v(a[0] + q[0] * r, a[1] + q[1] * r, a[2] + q[2] * r, q[0], q[1], q[2], arc, 0);
    m.v(b[0] + q[0] * r1, b[1] + q[1] * r1, b[2] + q[2] * r1, q[0], q[1], q[2], arc, L);
  }
  for (let i = 0; i < n; i++) m.q(s0 + i * 2, s0 + i * 2 + 2, s0 + i * 2 + 3, s0 + i * 2 + 1);
  if (!caps) return;
  for (const [p, k, rr] of [[a, -1, r], [b, 1, r1]] as [P3, number, number][]) {
    if (!(caps & (k < 0 ? 1 : 2))) continue;
    const c = m.nv;
    for (let i = 0; i < n; i++) { const q = dir(i); m.v(p[0] + q[0] * rr, p[1] + q[1] * rr, p[2] + q[2] * rr, w[0] * k, w[1] * k, w[2] * k, q[0] * rr, q[2] * rr); }
    for (let i = 1; i < n - 1; i++) { if (k > 0) m.tri(c, c + i, c + i + 1); else m.tri(c, c + i + 1, c + i); }
  }
}

function post(m: MeshBuf, x: number, y: number, z: number, r0: number, r1: number, h: number, n: number) {
  m.cyl(x, y, z, r0, r1, h, n, false);
  lid(m, x, y + h, z, r1, n);
}
function lid(m: MeshBuf, x: number, y: number, z: number, r: number, n: number) {
  const c = m.nv;
  for (let i = 0; i < n; i++) { const a = (-i / n) * Math.PI * 2; m.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 1, 0, Math.cos(a) * r, Math.sin(a) * r); }
  for (let i = 1; i < n - 1; i++) m.tri(c, c + i, c + i + 1);
}

function run(m: MeshBuf, path: P3[], r: number, n: number, bend = r * 1.3, steps = 3, open = false) {
  if (n < 8) r *= 1 + 0.4 * (1 / Math.cos(Math.PI / n) - 1);
  const out: P3[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i], a = sub(path[i - 1], p), b = sub(path[i + 1], p);
    const k = Math.min(bend, Math.hypot(...a) / 2, Math.hypot(...b) / 2), ua = unit(a), ub = unit(b);
    if (!steps) { out.push(p); continue; }
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, wa = (1 - t) * (1 - t) * k, wb = t * t * k;
      out.push([p[0] + ua[0] * wa + ub[0] * wb, p[1] + ua[1] * wa + ub[1] * wb, p[2] + ua[2] * wa + ub[2] * wb]);
    }
  }
  out.push(path[path.length - 1]);
  const s0 = m.nv; let len = 0, u: V | null = null;
  for (let i = 0; i < out.length; i++) {
    const p = out[i], A = out[Math.max(0, i - 1)], B = out[Math.min(out.length - 1, i + 1)], w = unit(sub(B, A));
    if (i) len += Math.hypot(...sub(p, A));
    const seed: V = u ?? (Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const v = unit(cross(w, seed)); u = cross(v, w);
    let turn: V = [0, 0, 0], girth = 0;
    if (!steps && i && i < out.length - 1) {
      const o = unit(sub(B, p)), c = o[0] * w[0] + o[1] * w[1] + o[2] * w[2];
      turn = unit([o[0] - w[0] * c, o[1] - w[1] * c, o[2] - w[2] * c]); girth = 1 / Math.max(0.7, c) - 1;
    }
    for (let j = 0; j <= n; j++) {
      const t = ((j + (n === 3 ? 0.25 : 0)) / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), q: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      const g = girth * r * (q[0] * turn[0] + q[1] * turn[1] + q[2] * turn[2]);
      m.v(p[0] + q[0] * r + turn[0] * g, p[1] + q[1] * r + turn[1] * g, p[2] + q[2] * r + turn[2] * g, q[0], q[1], q[2], (j / n) * 6.283 * r, len);
    }
  }
  for (let i = 0; i + 1 < out.length; i++) for (let j = 0; j < n; j++) {
    const a = s0 + i * (n + 1) + j;
    if (open && m.f[a * 10 + 4] + m.f[a * 10 + 14] < -0.9) continue;
    m.q(a, a + 1, a + n + 2, a + n + 1);
  }
}

const bx = (m: MeshBuf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, open = 1) => m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
const TEXT_W = 16.62;
const HI = {pts:[78,0,7,200,46,200,101,29,154,200,193,200,123,0,228,0,228,200,358,200,358,170,264,170,264,116,351,116,351,86,264,86,264,30,359,30,359,0,394,170,394,200,553,200,553,170,491,170,491,0,455,0,455,170,592,0,592,200,722,200,722,170,628,170,628,116,715,116,715,86,628,86,628,30,723,30,723,0,766,0,766,200,862,198,880,192,894,182,910,154,911,123,903,101,887,85,876,79,919,0,879,0,840,73,802,73,802,0,802,103,858,107,871,118,874,146,866,161,848,169,802,170,990,200,990,0,954,0,954,200,1038,0,1038,200,1078,200,1172,43,1170,200,1206,200,1206,0,1166,0,1072,156,1074,0,1241,0,1311,200,1357,200,1428,0,1389,0,1372,50,1297,50,1280,0,1306,78,1362,78,1333,172,1315,104,1463,0,1463,200,1559,198,1576,192,1590,182,1606,154,1607,123,1599,101,1583,85,1572,79,1615,0,1575,0,1536,73,1498,73,1498,0,1498,103,1554,107,1567,118,1570,146,1562,161,1544,169,1498,170,1710,0,1710,77,1637,200,1678,200,1729,107,1778,200,1819,200,1746,77,1746,0,1931,0,1931,200,1985,200,2038,40,2053,97,2091,200,2145,200,2145,0,2109,0,2108,159,2053,0,2023,0,1965,166,1967,0,2193,0,2193,200,2323,200,2323,170,2229,170,2229,116,2316,116,2316,86,2229,86,2229,30,2323,30,2323,0,2367,0,2367,200,2455,199,2488,188,2512,167,2527,138,2532,100,2527,62,2512,33,2487,12,2454,1,2403,31,2433,31,2468,39,2489,62,2496,100,2490,138,2469,161,2434,169,2403,169,2610,200,2610,0,2574,0,2574,200,2726,-1,2696,10,2673,31,2657,61,2652,100,2657,139,2673,169,2696,190,2726,201,2771,199,2804,180,2824,147,2828,133,2791,133,2783,153,2766,166,2744,171,2715,162,2695,138,2688,100,2695,61,2715,37,2744,29,2775,39,2788,56,2791,67,2828,67,2814,32,2785,7,2758,-2,2904,200,2904,0,2869,0,2869,200,2953,0,2953,200,2993,200,3087,43,3085,200,3121,200,3121,0,3080,0,2987,156,2989,0,3169,0,3169,200,3299,200,3299,170,3205,170,3205,116,3292,116,3292,86,3205,86,3205,30,3300,30,3300,0],tri:[6,5,4,3,2,1,6,4,3,3,1,0,0,6,3,7,18,17,15,14,13,11,10,9,7,17,16,15,13,12,11,9,8,8,7,16,12,11,8,8,16,15,15,12,8,20,19,26,26,25,24,23,22,21,21,20,26,26,24,23,23,21,26,27,38,37,35,34,33,31,30,29,27,37,36,35,33,32,31,29,28,28,27,36,32,31,28,28,36,35,35,32,28,39,54,60,39,53,52,51,50,49,48,47,46,46,45,44,44,43,42,42,41,40,40,39,60,54,39,52,51,49,48,48,46,44,44,42,40,40,60,59,55,54,52,52,51,48,44,40,59,55,52,48,44,59,58,56,55,48,44,58,57,57,56,48,48,44,57,62,61,64,64,63,62,66,65,74,73,72,71,71,70,69,68,67,66,66,74,73,71,69,68,68,66,73,73,71,68,75,83,86,83,75,82,80,79,78,76,75,86,83,82,81,80,78,77,76,86,85,84,83,81,77,76,85,84,81,80,80,77,85,85,84,80,87,102,108,87,101,100,99,98,97,96,95,94,94,93,92,92,91,90,90,89,88,88,87,108,102,87,100,99,97,96,96,94,92,92,90,88,88,108,107,103,102,100,100,99,96,92,88,107,103,100,96,92,107,106,104,103,96,92,106,105,105,104,96,96,92,105,110,109,117,116,115,114,113,112,111,110,117,116,116,114,113,113,111,110,110,116,113,119,118,131,130,129,128,127,126,125,123,122,121,119,131,130,127,125,124,120,119,130,127,124,123,121,120,130,128,127,123,121,130,128,128,123,121,132,143,142,140,139,138,136,135,134,132,142,141,140,138,137,136,134,133,133,132,141,137,136,133,133,141,140,140,137,133,144,155,163,156,155,144,144,154,153,153,152,151,151,150,149,149,148,147,147,146,145,145,144,163,157,156,144,153,151,149,147,145,163,157,144,153,147,163,162,158,157,153,147,162,161,159,158,153,149,147,161,159,153,149,149,161,160,160,159,149,165,164,167,167,166,165,169,168,197,197,196,195,195,194,193,182,181,180,180,179,178,178,177,176,176,175,174,174,173,172,172,171,170,170,169,197,195,193,192,183,182,180,180,178,176,176,174,172,197,195,192,183,180,176,197,192,191,184,183,176,197,191,190,185,184,176,170,197,190,186,185,176,170,190,189,186,176,172,172,170,189,187,186,172,172,189,188,188,187,172,199,198,201,201,200,199,203,202,211,210,209,208,208,207,206,205,204,203,203,211,210,208,206,205,205,203,210,210,208,205,212,223,222,220,219,218,216,215,214,212,222,221,220,218,217,216,214,213,213,212,221,217,216,213,213,221,220,220,217,213],rings:[0,7,7,12,19,8,27,12,39,15,54,7,61,4,65,10,75,8,83,4,87,15,102,7,109,9,118,14,132,12,144,11,155,9,164,4,168,30,198,4,202,10,212,12]};
const LO = {pts:[78,0,7,200,46,200,101,29,154,200,193,200,123,0,228,0,228,200,358,200,358,170,264,170,264,116,351,116,351,86,264,86,264,30,359,30,359,0,394,170,394,200,553,200,553,170,491,170,491,0,455,0,455,170,592,0,592,200,722,200,722,170,628,170,628,116,715,116,715,86,628,86,628,30,723,30,723,0,766,0,766,200,894,182,903,101,876,79,919,0,879,0,840,73,802,73,802,0,802,103,866,112,866,161,802,170,990,200,990,0,954,0,954,200,1038,0,1038,200,1078,200,1172,43,1170,200,1206,200,1206,0,1166,0,1072,156,1074,0,1241,0,1311,200,1357,200,1428,0,1389,0,1372,50,1297,50,1280,0,1306,78,1362,78,1333,172,1315,104,1463,0,1463,200,1590,182,1599,101,1572,79,1615,0,1575,0,1536,73,1498,73,1498,0,1498,103,1562,112,1562,161,1498,170,1710,0,1710,77,1637,200,1678,200,1729,107,1778,200,1819,200,1746,77,1746,0,1931,0,1931,200,1985,200,2043,61,2091,200,2145,200,2145,0,2109,0,2090,101,2053,0,2023,0,1967,101,1967,0,2193,0,2193,200,2323,200,2323,170,2229,170,2229,116,2316,116,2316,86,2229,86,2229,30,2323,30,2323,0,2367,0,2367,200,2488,188,2532,100,2520,47,2487,12,2403,31,2433,31,2496,100,2434,169,2403,169,2610,200,2610,0,2574,0,2574,200,2696,10,2652,100,2696,190,2783,194,2828,133,2791,133,2744,171,2703,152,2688,100,2703,47,2775,39,2791,67,2828,67,2785,7,2904,200,2904,0,2869,0,2869,200,2953,0,2953,200,2993,200,3087,43,3085,200,3121,200,3121,0,3080,0,2987,156,2989,0,3169,0,3169,200,3299,200,3299,170,3205,170,3205,116,3292,116,3292,86,3205,86,3205,30,3300,30,3300,0],tri:[6,5,4,3,2,1,6,4,3,3,1,0,0,6,3,7,18,17,15,14,13,11,10,9,7,17,16,15,13,12,11,9,8,8,7,16,12,11,8,8,16,15,15,12,8,20,19,26,26,25,24,23,22,21,21,20,26,26,24,23,23,21,26,27,38,37,35,34,33,31,30,29,27,37,36,35,33,32,31,29,28,28,27,36,32,31,28,28,36,35,35,32,28,39,49,52,39,48,47,46,45,44,43,42,41,40,39,52,49,39,47,46,44,43,41,40,52,50,49,47,47,46,43,41,52,51,50,47,43,43,41,51,51,50,43,54,53,56,56,55,54,58,57,66,65,64,63,63,62,61,60,59,58,58,66,65,63,61,60,60,58,65,65,63,60,67,75,78,75,67,74,72,71,70,68,67,78,75,74,73,72,70,69,68,78,77,76,75,73,69,68,77,76,73,72,72,69,77,77,76,72,79,89,92,79,88,87,86,85,84,83,82,81,80,79,92,89,79,87,86,84,83,81,80,92,90,89,87,87,86,83,81,92,91,90,87,83,83,81,91,91,90,83,94,93,101,100,99,98,97,96,95,94,101,100,100,98,97,97,95,94,94,100,97,103,102,114,113,112,111,110,109,108,108,107,106,105,104,103,103,114,113,110,108,106,105,103,113,111,110,106,105,113,111,111,106,105,115,126,125,123,122,121,119,118,117,115,125,124,123,121,120,119,117,116,116,115,124,120,119,116,116,124,123,123,120,116,127,133,137,134,133,127,127,132,131,131,130,129,128,127,137,134,127,131,129,128,137,135,134,131,129,137,136,135,131,129,129,136,135,139,138,141,141,140,139,155,154,153,148,147,146,155,153,152,148,146,145,142,155,152,149,148,145,142,152,151,149,145,144,143,142,151,150,149,144,143,151,150,150,144,143,157,156,159,159,158,157,161,160,169,168,167,166,166,165,164,163,162,161,161,169,168,166,164,163,163,161,168,168,166,163,170,181,180,178,177,176,174,173,172,170,180,179,178,176,175,174,172,171,171,170,179,175,174,171,171,179,178,178,175,171]};
const DUCT = S(SURF.metal, 0xd9dad6), WHITE = S(SURF.panel, 0xdededa), GREY = S(SURF.panel, 0xa9aaa6), RUST = S(SURF.panel, 0x8a5a48);
const STEEL = S(SURF.plain, 0x55585b), DARK = S(SURF.plain, 0x2b2e33), FRAME = S(SURF.plain, 0x6b6e72), NAVY = S(SURF.plain, 0x252c45), ORANGE = S(SURF.plain, 0xe8541a);
const OX = 2.5;

const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, 0, 0, o);

function letters(k: MassSite) {
  const m = k.m, e = edgeAB([568.5, 1650.4], [568.3, 1626.3]), H = 0.62, y = k.model.base + 8.85, s0 = e.len - 1.6 - TEXT_W * H;
  const F = k.lod === 2 ? 0 : OUT, P = (g: { pts: number[] }, i: number, o: number): P3 => at(e, s0 + (g.pts[i * 2] / 200) * H, y + (g.pts[i * 2 + 1] / 200) * H, F + o);
  const front = k.lod ? 0.08 : 0.1;
  if (k.lod === 2) { m.paint(S(SURF.plain, 0x5a5a66)); flat(m, e, s0, s0 + TEXT_W * H, y + 0.1, y + H - 0.1, 0.15); }
  else {
    const g = k.lod ? LO : HI;
    m.paint(NAVY);
    const v0 = m.nv;
    for (let i = 0; i < g.pts.length / 2; i++) { const p = P(g, i, front); m.v(p[0], p[1], p[2], e.nx, 0, e.nz, 0, 0); }
    for (let i = 0; i < g.tri.length; i += 3) {
      const [a, b, c] = [g.tri[i], g.tri[i + 1], g.tri[i + 2]], q = g.pts;
      const ccw = (q[b * 2] - q[a * 2]) * (q[c * 2 + 1] - q[a * 2 + 1]) - (q[b * 2 + 1] - q[a * 2 + 1]) * (q[c * 2] - q[a * 2]) > 0;
      if (ccw) m.tri(v0 + a, v0 + b, v0 + c); else m.tri(v0 + a, v0 + c, v0 + b);
    }
    if (!k.lod) {
      m.paint(S(SURF.plain, 0x191e30));
      for (let r = 0; r < HI.rings.length; r += 2) for (let j = 0; j < HI.rings[r + 1]; j++) {
        const a = HI.rings[r] + j, b = HI.rings[r] + ((j + 1) % HI.rings[r + 1]);
        const dx = HI.pts[b * 2] - HI.pts[a * 2], dy = HI.pts[b * 2 + 1] - HI.pts[a * 2 + 1];
        if (dx > 0 && dx > Math.abs(dy) * 2) continue;
        m.faceTo([P(HI, a, 0.03), P(HI, b, 0.03), P(HI, b, front), P(HI, a, front)], -e.tx * dy, dx, -e.tz * dy);
      }
    }
  }
  const ih = 1.2, cx = s0 - 1.0, cy = y + H / 2;
  const I = (d: number, o: number, depth: boolean) => {
    const cap = (0.27 + d) * ih, st = (0.14 + d) * ih, t = (0.5 + d) * ih, n = (0.34 - d) * ih;
    for (const [w, a, b] of [[cap, n, t], [st, -n, n], [cap, -t, -n]]) { if (depth) m.ebox(e, cx - w, cx + w, cy + a, cy + b, F, F + o); else flat(m, e, cx - w, cx + w, cy + a, cy + b, F + o); }
  };
  if (k.lod < 2) { m.paint(NAVY); I(0.035, front, !k.lod); }
  m.paint(ORANGE); I(0, front + (k.lod ? 0.1 : 0.015), false);
}


const OUT = 0.26, GLASS = 0.04, ROUND = 0.62, ROLL = 0.3, PARAPET = 0.45, INNER = -0.32;
const GROOVE = 0.04;
const BRONZE = S(SURF.plain, 0x3f332b), BRONZE_D = S(SURF.plain, 0x2e251f), PAVE = S(SURF.concrete, 0x9d988f), LAMP = S(SURF.lamp, 0xffe2b8);
const ALU = S(SURF.plain, 0xa9a9a4);

type Row = [number, number];
const G0: Row = [0.3, 3.0], R1: Row = [6.0, 7.5], R2: Row = [10.3, 11.8], R3: Row = [11.0, 12.4];
const COURSES = [1.5, 3.0, 4.5, 6.0, 7.5, 8.9, 10.3, 11.8, 13.2];
const COURSES_WING = [1.5, 3.0, 4.5, 6.0, 7.5, 8.4];
const COURSES_OVER = [11.0, 12.4, 13.4];

type Kind = 'up' | 'low' | 'entry' | 'door' | 'lobby';
interface Hole { s0: number; s1: number; y0: number; y1: number; kind: Kind; n: number; doors: Door[]; leaves?: [number, number][] }
interface End {   s: number;   turn: number;   below: number }
interface Face { w: Wall; e: Edge; key: string; foot: number; holes: Hole[]; courses: number[]; a: End; b: End; front: boolean }
interface Shell { faces: Face[]; top: number }
const shells = new WeakMap<Model, Shell[]>();

const hash = (a: number, b: number, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

function strips(key: string, add: (a: number, b: number, row: Row, n: number, kind?: Kind) => void) {
  const bays = (a: number, b: number, row: Row, count: number, lights: number, gap = 0.9, kind?: Kind) => {
    const L = (b - a - (count - 1) * gap) / count;
    for (let i = 0; i < count; i++) add(a + i * (L + gap), a + i * (L + gap) + L, row, lights, kind);
  };
  switch (key) {
    case '0E':
      for (const r of [R1, R2]) {
        add(7.0, 9.3, r, 3); bays(10.2, 43.3, r, 4, 10);
        add(47.5, 50.6, r, 4); add(51.5, 59.9, r, 10); add(60.8, 67.6, r, 8);
      }
      add(7.0, 9.3, [0, 3.0], 2, 'entry');
      bays(18.7, 43.3, G0, 3, 4); add(44.2, 50.6, G0, 3);
      break;
    case '1E': add(1.4, 23.0, G0, 12); break;
    case '1S': bays(1.2, 26.8, R1, 2, 14, 1.0); bays(1.2, 19.5, G0, 2, 5, 1.0); break;
    case '1D':
      bays(1.2, 35.0, R1, 4, 8, 1.0);
      bays(1.2, 15.6, G0, 2, 4, 1.0); bays(18.6, 35.0, G0, 2, 4, 1.0);
      break;
    case '0S':
      add(1.4, 5.6, R3, 5); add(6.5, 14.5, R3, 10); add(15.4, 24.2, R3, 11); add(25.1, 27.3, R3, 3);
      add(30.6, 37.8, R3, 9); add(38.7, 44.3, R3, 7); add(45.2, 54.8, R3, 12); add(55.7, 59.9, R3, 5);
      add(64.6, 66.8, R3, 3);
      break;
    case '0W':
      for (const r of [R1, R2]) { add(14, 22, r, 10); add(33, 41, r, 10); add(52, 60, r, 10); }
      break;
    case '0N':
      for (const r of [R1, R2]) { add(6, 8.3, r, 3); add(16, 24, r, 10); add(35, 43, r, 10); add(54, 62, r, 10); }
      break;
    case '1W': add(12, 20, R1, 10); add(32, 40, R1, 10); break;
  }
}

const keyOf = (part: number, e: Edge) => part + (Math.abs(e.nx) > 0.4 && Math.abs(e.nz) > 0.4 ? 'D' : Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');
const hideOf = (w: Wall) => Math.min(...w.runs.map((r) => r.hide));

function arrange(_c: unknown, model: Model) {
  if (model.masses.length !== 2) return;
  const B = model.base, out: Shell[] = [];
  model.masses.forEach((q, i) => {
    const d = model.detail![i], ws = d.walls, faces: Face[] = [];
    const other = model.masses[1 - i];
    for (const w of ws) {
      const e = w.e, hide = hideOf(w);
      if (hide > q.y1 - 1) continue;
      const key = keyOf(q.part, e), foot = Math.max(hide, Math.min(q.y0, q.foot) - 1.2);
      const holes: Hole[] = [];
      strips(key, (s0, s1, r, n, kind) => holes.push({ s0, s1, y0: B + r[0], y1: B + r[1], n, kind: kind ?? (r === G0 ? 'low' : 'up'), doors: [] }));
      for (const o of model.doors!) {
        if (o.wall !== w) continue;
        if (o.seat && o.room) { holes.push({ s0: o.room[0], s1: o.room[1], y0: B, y1: B + 3.0, n: 0, kind: 'lobby', doors: [o] }); continue; }
        const host = holes.find((h) => h.kind === 'entry' && o.s > h.s0 && o.s < h.s1);
        if (host) { host.doors.push(o); continue; }
        const top = o.leaf === 'glass' ? Math.max(B + 3.0, o.ground + o.rise + o.h + 0.14) : o.ground + o.rise + o.h + 0.14;
        holes.push({ s0: o.s - o.w / 2 - 0.14, s1: o.s + o.w / 2 + 0.14, y0: Math.min(B, o.ground), y1: top, n: 0, kind: 'door', doors: [o] });
      }
      for (const h of holes) if (h.kind === 'entry' && !h.doors.length) h.leaves = [[h.s0 + 0.15, h.s1 - 0.15]];
      const end = (j: number, sign: number): End => {
        const nb = ws[(w.i + j + ws.length) % ws.length], f = nb.e;
        const turn = Math.acos(Math.max(-1, Math.min(1, e.tx * f.tx + e.tz * f.tz)));
        const s = (sign < 0 ? 0 : e.len) + sign * (OUT - ROUND) * Math.tan(turn / 2);
        const nh = hideOf(nb);
        return { s, turn, below: nh > -Infinity ? Math.min(other.y1, q.y1) + PARAPET : -Infinity };
      };
      const courses = (hide > B ? COURSES_OVER : q.part === 1 ? COURSES_WING : COURSES).map((h) => B + h).filter((y) => y < q.y1 + PARAPET - ROLL - 0.5);
      faces.push({ w, e, key, foot, holes, courses, a: end(-1, -1), b: end(1, 1), front: key !== '0W' && key !== '0N' && key !== '1W' });
    }
    out.push({ faces, top: q.y1 + PARAPET });
  });
  shells.set(model, out);
}

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, v = 0) => { if (s1 - s0 > 0.004 && y1 - y0 > 0.004) m.wall(e, s0, s1, y0, y1, s0, y0 - v, o); };
const level = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);

function bar(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  m.wall(e, s0, s1, y0, y1, 0, 0, o1);
  if (y1 - y0 > s1 - s0) { cheek(m, e, s0, y0, y1, o0, o1, -1); cheek(m, e, s1, y0, y1, o0, o1, 1); }
  else { level(m, e, s0, s1, y1, o0, o1, 1); level(m, e, s0, s1, y0, o0, o1, -1); }
}

function glazing(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, n: number, low: boolean, seed: number) {
  const h = Math.round((y1 - y0) * 20) / 20, sill = low ? 0.3 : 1.0, bw = (s1 - s0) / n;
  const base = k.detail.style.win;
  const win: Win = { ...base, mode: MODE.ribbon, floorH: 4.3, w: 1, h, sill, recess: k.lod ? 0.15 : 0.02, cols: 1, rows: 1, trim: BRONZE.c, trimBits: 0, frame: BRONZE.c, frameW: k.lod ? 0.06 : 0.035, group: 1, band: 0, glass: 0x3b3631, lift: 0, uneven: 0, seed: low ? 17 : 29 };
  const id = k.kit.id(`vmbsb|${h}|${sill}|${win.frameW}`, win);
  k.m.paint(BRONZE_D, id, bw).wall(e, s0, s1, y0, y1, (seed % 37) * bw, sill, o);
}

function clear(a: number, b: number, cuts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let t = a;
  for (const [c, d] of cuts.sort((p, q) => p[0] - q[0])) { if (c > t + 0.02) out.push([t, Math.min(c, b)]); t = Math.max(t, d); if (t >= b) break; }
  if (b > t + 0.02) out.push([t, b]);
  return out;
}

const grounded = (h: Hole) => h.kind === 'entry' || h.kind === 'door' || h.kind === 'lobby';

function panel(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, lo: boolean, hi: boolean, tone: Surf, v: number) {
  quad(m.paint(tone, 0, v), e, s0, s1, lo ? y0 + GROOVE : y0, hi ? y1 - GROOVE : y1, OUT, v);
}

function bend(m: MeshBuf, f: Face, g: Face, prof: [number, number, number][], n: number, v: number) {
  const e = f.e, c = pt2(e, f.b.s, OUT - ROUND), a0 = Math.atan2(e.nz, e.nx);
  let da = Math.atan2(g.e.nz, g.e.nx) - a0;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const s = m.nv, P = prof.length;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (da * i) / n, cx = Math.cos(a), cz = Math.sin(a);
    for (const [ins, y, t] of prof) {
      const r = ROUND - ins, h = Math.cos(t);
      m.v(c[0] + cx * r, y, c[1] + cz * r, cx * h, Math.sin(t), cz * h, f.b.s + (Math.abs(da) * ROUND * i) / n, y - v + ins);
    }
  }
  const flip = da > 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < P - 1; j++) {
    const p = s + i * P + j, q = p + P;
    if (flip) m.q(p, p + 1, q + 1, q); else m.q(p, q, q + 1, p + 1);
  }
}

function straight(m: MeshBuf, e: Edge, s0: number, s1: number, prof: [number, number, number][], v: number) {
  const s = m.nv, P = prof.length;
  for (const u of [s0, s1]) for (const [ins, y, t] of prof) {
    const p = at(e, u, y, OUT - ins), h = Math.cos(t);
    m.v(p[0], y, p[2], e.nx * h, Math.sin(t), e.nz * h, u, y - v + ins);
  }
  for (let j = 0; j < P - 1; j++) m.q(s + j, s + P + j, s + P + j + 1, s + j + 1);
}

function shell(k: MassSite, sh: Shell) {
  const m = k.m, B = k.model.base, wall = k.detail.style.wall, v = k.gr;
  const tone = (f: number) => S(wall.s, shade(wall.c, f));
  const dark = tone(0.8), side = tone(0.86), head = tone(0.72), sill = tone(1.04), joint = tone(0.86);
  const top = sh.top, spring = top - ROLL;
  const next = (f: Face) => sh.faces.find((g) => g.w.i === (f.w.i + 1) % k.detail.walls.length);

  if (k.lod === 2) {
    let i = 0;
    for (const f of sh.faces) for (const h of f.holes) {
      if (h.kind === 'door' || h.kind === 'lobby') continue;
      glazing(k, f.e, h.s0, h.s1, Math.max(h.y0, B + 0.3), h.y1, 0.08, Math.max(1, h.n), h.kind !== 'up', i++);
    }
    return;
  }
  const near = k.lod === 0 && k.fine;
  const steps = near ? 4 : 2, arc = near ? 5 : 2;
  const roll: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) { const t = (i / steps) * Math.PI / 2; roll.push([ROLL * (1 - Math.cos(t)), spring + ROLL * Math.sin(t), t]); }
  roll.push([OUT - INNER, top, Math.PI / 2]);

  let seed = k.index * 11;
  for (const f of sh.faces) {
    const e = f.e, holes = f.holes.map((h) => ({ s0: h.s0, s1: h.s1, y0: grounded(h) ? f.foot - 1 : h.y0, y1: h.y1 }));
    const lines = [f.foot, ...f.courses.filter((y) => y > f.foot + 0.2), spring];

    const runs = (end: End) => end.below - ROLL;
    for (const y of [runs(f.a), runs(f.b)]) if (y > f.foot && y < spring && !lines.some((l) => Math.abs(l - y) < 0.05)) lines.push(y);
    lines.sort((p, q) => p - q);
    const span = (y: number): [number, number] => [y < runs(f.a) ? 0 : f.a.s, y < runs(f.b) ? e.len : f.b.s];
    const g = next(f);
    if (!near) {
      if (f.front) m.cuts = { e, list: holes };
      m.paint(wall, 0, v);
      const cutAt = [runs(f.a), runs(f.b)].find((y) => y > f.foot && y < spring);
      const parts = cutAt ? [[f.foot, cutAt], [cutAt, spring]] : [[f.foot, spring]];
      for (const [y0, y1] of parts) { const [a, b] = span((y0 + y1) / 2); quad(m, e, a, b, y0, y1, OUT, v); }
      m.cuts = null;
      m.paint(joint);
      for (const y of f.courses) {
        if (y < f.foot + 0.2 || (!f.front && Math.abs(y - B - 6) > 0.01 && Math.abs(y - B - 10.3) > 0.01)) continue;
        const [a, b] = span(y);
        for (const [p, q] of clear(a, b, holes.filter((h) => h.y0 < y + 0.05 && h.y1 > y - 0.05).map((h) => [h.s0, h.s1]))) if (q - p > 3) quad(m, e, p, q, y - 0.06, y + 0.06, OUT + 0.04);
      }
      if (g) { m.paint(wall, 0, v); bend(m, f, g, [[0, Math.max(f.foot, runs(f.b)), 0], [0, spring, 0]], arc, v); }
    } else {
      for (let i = 0; i + 1 < lines.length; i++) {
        const y0 = lines[i], y1 = lines[i + 1], mid = (y0 + y1) / 2, [a, b] = span(mid);
        const lo = f.courses.includes(y0), hi = f.courses.includes(y1);
        const here = holes.filter((h) => h.y0 < y1 - 0.01 && h.y1 > y0 + 0.01);
        const pieces: [number, number, number, number][] = clear(a, b, here.map((h) => [h.s0, h.s1])).map(([p, q]) => [p, q, y0, y1]);
        for (const h of here) { if (h.y0 > y0 + 0.01) pieces.push([h.s0, h.s1, y0, h.y0]); if (h.y1 < y1 - 0.01) pieces.push([h.s0, h.s1, h.y1, y1]); }
        m.paint(dark, 0, v);
        if (lo) for (const [p, q] of clear(a, b, here.filter((h) => h.y0 < y0 + 0.01).map((h) => [h.s0, h.s1]))) quad(m, e, p, q, y0, y0 + GROOVE, OUT, v);
        if (hi) for (const [p, q] of clear(a, b, here.filter((h) => h.y1 > y1 - 0.01).map((h) => [h.s0, h.s1]))) quad(m, e, p, q, y1 - GROOVE, y1, OUT, v);
        for (const [p, q, c, d] of pieces) {
          const count = Math.max(1, Math.round((q - p) / 9.5)), L = (q - p) / count;
          for (let j = 0; j < count; j++) {
            const u0 = p + j * L + (j === 1 && count > 2 ? (hash(i, f.w.i) - 0.5) * 2 : 0), u1 = p + (j + 1) * L + (j === 0 && count > 2 ? (hash(i, f.w.i) - 0.5) * 2 : 0);
            const t = tone(0.975 + 0.05 * hash(u0, i, f.w.i + k.index * 7));
            panel(m, e, u0, u1, c, d, lo && c === y0, hi && d === y1, t, v);
            if (j && f.front && !(f.key === '1E' && y0 > B + 8)) quad(m.paint(joint, 0, v), e, u0 - 0.03, u0 + 0.03, c + GROOVE, d - GROOVE, OUT + 0.02, v);
          }
        }
        if (g && mid > runs(f.b)) {
          m.paint(wall, 0, v);
          bend(m, f, g, [[0, lo ? y0 + GROOVE : y0, 0], [0, hi ? y1 - GROOVE : y1, 0]], arc, v);
          m.paint(dark, 0, v);
          if (lo) bend(m, f, g, [[0, y0, 0], [0, y0 + GROOVE, 0]], arc, v);
          if (hi) bend(m, f, g, [[0, y1 - GROOVE, 0], [0, y1, 0]], arc, v);
        }
      }
    }
    const [a, b] = [f.a.below > spring ? 0 : f.a.s, f.b.below > spring ? e.len : f.b.s];
    m.paint(wall, 0, v); straight(m, e, f.a.below > spring ? OUT - ROUND : a, f.b.below > spring ? e.len + ROUND - OUT : b, roll, v);
    const back = edgeAB(pt2(e, e.len, INNER), pt2(e, 0, INNER));
    m.paint(side).wall(back, e.len - b, e.len - a, k.mass.y1, top, 0, 0);
    if (g && f.b.below < spring) {
      m.paint(wall, 0, v); bend(m, f, g, roll, arc, v);
      m.paint(side); bend(m, f, g, [[OUT - INNER, top, 0], [OUT - INNER, k.mass.y1, 0]], arc, v);
    }
    for (const [end, s, dir] of [[f.a, OUT - ROUND, -1], [f.b, e.len + ROUND - OUT, 1]] as [End, number, number][]) if (end.below > spring) {
      m.paint(side).faceTo([at(e, s, k.mass.y1, OUT), at(e, s, spring, OUT), at(e, s, top, OUT - ROLL), at(e, s, top, INNER), at(e, s, k.mass.y1, INNER)], e.tx * dir, 0, e.tz * dir);
    }
    for (const h of f.holes) opening(k, f, h, ++seed, near, side, head, sill);
  }
}

function leaves(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o: number, near: boolean) {
  const top = y + 2.3, n = s1 - s0 > 1.5 ? 2 : 1, w = (s1 - s0) / n;
  m.paint(BRONZE);
  if (!near) { quad(m, e, s0, s1, top, top + 0.12, o + 0.03); return; }
  bar(m, e, s0 - 0.06, s1 + 0.06, top, top + 0.14, o, o + 0.08);
  bar(m, e, s0 - 0.08, s0, y, top, o, o + 0.08); bar(m, e, s1, s1 + 0.08, y, top, o, o + 0.08);
  for (let i = 0; i < n; i++) {
    const p = s0 + i * w, q = p + w;
    m.paint(BRONZE);
    bar(m, e, p, p + 0.08, y, top, o, o + 0.05); bar(m, e, q - 0.08, q, y, top, o, o + 0.05);
    bar(m, e, p + 0.08, q - 0.08, y, y + 0.25, o, o + 0.05); bar(m, e, p + 0.08, q - 0.08, top - 0.1, top, o, o + 0.05);
    bar(m.paint(ALU), e, p + 0.1, q - 0.1, y + 1.0, y + 1.05, o + 0.04, o + 0.09);
  }
}

function opening(k: MassSite, f: Face, h: Hole, seed: number, near: boolean, side: Surf, head: Surf, sill: Surf) {
  const m = k.m, e = f.e, v = k.gr, B = k.model.base, { s0, s1, y1 } = h;
  const y0 = grounded(h) ? f.foot : h.y0, back = h.kind === 'lobby' ? 0 : h.kind === 'door' ? 0.02 : GLASS;
  if (k.lod && !f.front) {
    if (h.kind === 'up') glazing(k, e, s0, s1, y0, y1, OUT + 0.04, h.n, false, seed);
    return;
  }
  m.paint(side, 0, v);
  cheek(m, e, s0, y0, y1, back, OUT, 1); cheek(m, e, s1, y0, y1, back, OUT, -1);
  level(m.paint(head, 0, v), e, s0, s1, y1, back, OUT, -1);
  if (!grounded(h)) level(m.paint(sill, 0, v), e, s0, s1, y0, back, OUT, 1);
  if (h.kind === 'lobby') return;
  if (h.kind === 'door') {
    const o = h.doors[0], top = o.ground + o.rise + o.h;
    quad(m.paint(o.leaf === 'glass' ? BRONZE_D : S(SURF.plain, 0x4c4a46)), e, s0, s1, y0, y1, 0.02);
    if (near && o.leaf === 'glass') {
      bar(m.paint(BRONZE), e, s0, s1, top, top + 0.14, 0.02, 0.2);
      bar(m, e, s0, o.s - o.w / 2, y0, top, 0.02, 0.2); bar(m, e, o.s + o.w / 2, s1, y0, top, 0.02, 0.2);
      bar(m.paint(ALU), e, o.s - o.w / 2 + 0.1, o.s + o.w / 2 - 0.1, o.ground + o.rise + 1.0, o.ground + o.rise + 1.05, 0.14, 0.19);
    }
    return;
  }
  const low = h.kind !== 'up';
  if (h.kind === 'entry') {
    const fy = B + 0.02;
    glazing(k, e, s0, s1, fy, y1, GLASS, h.n, true, seed);
    for (const [p, q] of h.leaves ?? []) leaves(m, e, p, q, fy, GLASS, near);
    const taken: [number, number][] = (h.leaves ?? []).map(([p, q]) => [p - 0.1, q + 0.1]);
    for (const o of h.doors) {
      const p = o.s - o.w / 2, q = o.s + o.w / 2, y = o.ground + o.rise;
      taken.push([p - 0.14, q + 0.14]);
      m.paint(BRONZE);
      if (near) {
        bar(m, e, p - 0.14, p, y, y + o.h + 0.14, GLASS, 0.2); bar(m, e, q, q + 0.14, y, y + o.h + 0.14, GLASS, 0.2);
        bar(m, e, p, q, y + o.h, y + o.h + 0.14, GLASS, 0.2);
        bar(m, e, o.s - 0.06, o.s + 0.06, y, y + o.h, 0.1, 0.14);
        for (const [a, b] of [[p, o.s], [o.s, q]]) { bar(m.paint(BRONZE), e, a, b, y, y + 0.25, 0.1, 0.13); bar(m.paint(ALU), e, a + 0.1, b - 0.1, y + 1.0, y + 1.05, 0.14, 0.19); }
      } else quad(m, e, p - 0.14, q + 0.14, y + o.h, y + o.h + 0.14, 0.2);
    }
    m.paint(BRONZE);
    for (const [p, q] of clear(s0, s1, taken)) {
      if (near) { bar(m, e, p, q, fy + 0.75, fy + 0.85, GLASS, GLASS + 0.07); bar(m, e, p, q, fy, fy + 0.3, GLASS, GLASS + 0.07); }
      else quad(m, e, p, q, fy, fy + 0.3, GLASS + 0.03);
    }
  } else glazing(k, e, s0, s1, y0, y1, GLASS, h.n, low, seed);
  if (!near) {
    if (h.kind === 'low') quad(m.paint(BRONZE), e, s0, s1, y0 + 0.5, y0 + 0.62, GLASS + 0.03);
    return;
  }
  const d = GLASS + 0.06, t = low ? 0.04 : 0.042, bw = (s1 - s0) / h.n;
  m.paint(BRONZE);
  for (let i = 1; i < h.n; i++) {
    const s = s0 + i * bw;
    if (h.doors.some((o) => Math.abs(o.s - s) < o.w / 2 + 0.3) || h.leaves) continue;
    if (f.front) bar(m, e, s - t, s + t, Math.max(y0, B), y1, GLASS, d); else quad(m, e, s - t, s + t, y0, y1, GLASS + 0.03);
  }
  if (!f.front) return;
  bar(m, e, s0, s0 + 0.08, Math.max(y0, B), y1, GLASS, d); bar(m, e, s1 - 0.08, s1, Math.max(y0, B), y1, GLASS, d);
  bar(m, e, s0, s1, y1 - 0.08, y1, GLASS, d);
  if (h.kind !== 'entry') bar(m, e, s0, s1, y0, y0 + 0.08, GLASS, d);
  if (h.kind === 'low') bar(m, e, s0, s1, y0 + 0.52, y0 + 0.62, GLASS, d - 0.01);
}


const X = (x: number) => x + OX;
const SKY = S(SURF.glass, 0x2a3038), GALV = S(SURF.metal, 0xb9bcbb), FAN = S(SURF.metal, 0xc9cccb);

function skylight(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number) {
  const m = k.m, lo = k.lod ? y : y + 0.35, hi = lo + 0.75, w = (z1 - z0) / 3;
  if (!k.lod) bx(m.paint(FRAME), x0, y, z0, x1, lo, z1, 3);
  for (let i = 0; i < 3; i++) {
    const a = z0 + i * w, b = a + w, c = a + w / 2;
    m.paint(k.lod === 2 ? DARK : SKY);
    m.faceTo([[x0, lo, a], [x1, lo, a], [x1, hi, c], [x0, hi, c]], 0, 1, -1);
    m.faceTo([[x0, lo, b], [x1, lo, b], [x1, hi, c], [x0, hi, c]], 0, 1, 1);
    if (k.lod === 2) continue;
    m.faceTo([[x0, lo, a], [x0, lo, b], [x0, hi, c]], -1, 0, 0); m.faceTo([[x1, lo, a], [x1, lo, b], [x1, hi, c]], 1, 0, 0);
    if (k.lod) continue;
    m.paint(FRAME);
    for (let j = 0; j <= 5; j++) {
      const x = x0 + ((x1 - x0) * j) / 5;
      for (const z of [a, b]) m.faceTo([[x - 0.05, lo + 0.03, z], [x + 0.05, lo + 0.03, z], [x + 0.05, hi + 0.03, c], [x - 0.05, hi + 0.03, c]], 0, 1, 0);
    }
    bx(m, x0, hi - 0.03, c - 0.07, x1, hi + 0.06, c + 0.07);
  }
}

function guard(m: MeshBuf, path: XZ[], y: number, h = 1.1) {
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i], [bx2, bz] = path[i + 1], n = Math.max(1, Math.round(Math.hypot(bx2 - ax, bz - az) / 2.4));
    for (const t of [h, h / 2]) m.beam([ax, y + t, az], [bx2, y + t, bz], 0.05);
    for (let j = 0; j <= n; j++) { const x = ax + ((bx2 - ax) * j) / n, z = az + ((bz - az) * j) / n; bx(m, x - 0.03, y, z - 0.03, x + 0.03, y + h, z + 0.03, 3); }
  }
}

function nozzle(k: MassSite, x: number, z: number, y: number, h: number, r: number) {
  const m = k.m, n = [8, 5, 4][k.lod];
  m.paint(FAN);
  if (k.lod === 2) { m.cyl(x, y, z, r * 1.2, r * 0.8, h, n, false); return; }
  m.cyl(x, y, z, r * 0.72, r * 0.72, h * 0.5, n, false);
  if (k.lod) { m.cyl(x, y + h * 0.45, z, r * 1.05, r * 0.7, h * 0.55, n, false); return; }
  m.cyl(x, y + h * 0.45, z, r * 1.05, r * 0.95, h * 0.2, n, false);
  m.cyl(x, y + h * 0.65, z, r * 0.95, r * 0.66, h * 0.35, n, false);
  m.paint(DARK); lid(m, x, y + h * 0.98, z, r * 0.66, n);
  m.paint(GALV).cyl(x, y + h * 0.2, z, r * 0.8, r * 0.8, 0.1, n, false);
}

function fan(k: MassSite, x: number, z: number, y: number) {
  const m = k.m, n = [10, 6, 6][k.lod];
  if (k.lod === 2) { bx(m.paint(FAN), x - 1.1, y, z - 0.8, x + 1.1, y + 2.4, z + 0.8); nozzle(k, x + 0.3, z, y + 2.4, 4.0, 0.75); return; }
  m.paint(FAN);
  tube(m, [x, y + 1.45, z - 0.7], [x, y + 1.45, z + 0.7], 1.25, n, 3);
  bx(m, x - 0.4, y + 1.4, z - 0.7, x + 1.1, y + 2.9, z + 0.7);
  if (!k.lod) m.cyl(x + 0.35, y + 2.9, z, 0.85, 0.62, 0.4, n, false);
  nozzle(k, x + 0.35, z, y + 3.2, 3.2, 0.8);
  if (!k.lod) { m.paint(STEEL); bx(m, x - 1.2, y, z - 0.9, x + 1.2, y + 0.5, z + 0.9); }
  m.paint(DUCT); tube(m, [x, y + 1.2, z - 0.6], [x, y + 1.2, 1616.2], 0.7, k.lod ? 4 : 6);
  if (k.lod) return;
  m.paint(FRAME); tube(m, [x, y + 1.45, z + 0.7], [x, y + 1.45, z + 1.5], 0.42, 6, 2);
  bx(m.paint(GREY), x - 0.5, y, z + 0.9, x + 0.5, y + 1.05, z + 1.5);
  bx(m.paint(GALV), x + 0.9, y, z + 1.0, x + 1.4, y + 1.3, z + 1.4);
}

function handler(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, h: number, body: Surf) {
  const m = k.m;
  bx(m.paint(body), x0, y, z0, x1, y + h, z1);
  if (k.lod) return;
  bx(m.paint(GREY), x0 - 0.06, y + h, z0 - 0.06, x1 + 0.06, y + h + 0.12, z1 + 0.06);
  m.paint(S(SURF.louver, 0x5d5a55));
  m.faceTo([[x0 + 0.3, y + 0.4, z1 + 0.02], [x1 - 0.3, y + 0.4, z1 + 0.02], [x1 - 0.3, y + h - 0.3, z1 + 0.02], [x0 + 0.3, y + h - 0.3, z1 + 0.02]], 0, 0, 1);
  m.faceTo([[x0 + 0.3, y + 0.4, z0 - 0.02], [x1 - 0.3, y + 0.4, z0 - 0.02], [x1 - 0.3, y + h - 0.3, z0 - 0.02], [x0 + 0.3, y + h - 0.3, z0 - 0.02]], 0, 0, -1);
  const n = Math.max(1, Math.floor((x1 - x0) / 2.2));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n, z = (z0 + z1) / 2;
    m.paint(GALV).cyl(x, y + h + 0.12, z, 0.6, 0.6, 0.25, 6, false);
    m.paint(DARK); lid(m, x, y + h + 0.35, z, 0.56, 6);
  }
}

function vent(k: MassSite, x: number, z: number, y: number, i: number) {
  const m = k.m, s = 0.8 + 0.6 * hash(x, z);
  if (i % 3 === 0) {
    bx(m.paint(GREY), x - 0.5 * s, y, z - 0.5 * s, x + 0.5 * s, y + 0.7 * s, z + 0.5 * s);
    bx(m.paint(DARK), x - 0.4 * s, y + 0.7 * s, z - 0.4 * s, x + 0.4 * s, y + 0.95 * s, z + 0.4 * s, 3);
    bx(m.paint(WHITE), x - 0.65 * s, y + 0.95 * s, z - 0.65 * s, x + 0.65 * s, y + 1.1 * s, z + 0.65 * s);
  } else if (i % 3 === 1) {
    m.paint(GALV).cyl(x, y, z, 0.3 * s, 0.3 * s, 0.9 * s, 6, false);
    post(m.paint(WHITE), x, y + 0.9 * s, z, 0.6 * s, 0.15, 0.4 * s, 6);
  } else {
    bx(m.paint(GALV), x - 0.35 * s, y, z - 0.35 * s, x + 0.35 * s, y + 0.4, z + 0.35 * s);
    m.paint(GREY).cyl(x, y + 0.4, z, 0.22 * s, 0.22 * s, 0.9 * s, 6, false);
    lid(m.paint(DARK), x, y + 0.4 + 0.88 * s, z, 0.2 * s, 6);
  }
}

function drain(k: MassSite, x: number, z: number, y: number) {
  const m = k.m, deck = k.detail.style.deck;
  m.paint(S(deck.s, shade(deck.c, 0.88))).faceTo([[x - 1.1, y + 0.03, z - 1.1], [x + 1.1, y + 0.03, z - 1.1], [x + 1.1, y + 0.03, z + 1.1], [x - 1.1, y + 0.03, z + 1.1]], 0, 1, 0);
  post(m.paint(DARK), x, y, z, 0.3, 0.2, 0.18, 5);
}

function plant(k: MassSite) {
  const m = k.m, y = k.mass.y1, lod = k.lod, n = [10, 5, 3][lod], st = [3, 1, 0][lod], h = y + 1.6;
  const B = (x0: number, z0: number, x1: number, z1: number, a: number, b: number, open = 1) => bx(m, X(x0), y + a, z0, X(x1), y + b, z1, open);
  m.paint(DUCT);
  run(m, [[X(505.8), y, 1552.8], [X(505.8), h, 1552.8], [X(505.8), h, 1624.3], [X(515), h, 1624.3], [X(531.5), h, 1616], [X(534), h, 1616]], 1.05, n, 2.6, st, lod > 0);
  run(m, [[X(542), h - 0.2, 1616], [X(556), h - 0.2, 1616], [X(556), h - 0.2, 1556.5]], 0.7, n, 2.2, st, lod > 0);
  B(533, 1614.8, 542.5, 1617.4, 0, 2.9);
  if (lod < 2) {
    run(m, [[X(533), y, 1551.9], [X(533), h, 1551.9], [X(551), h, 1551.9], [X(553), h, 1554]], 0.6, lod ? 3 : 8, 1.2, lod ? 0 : 1, lod > 0);
    const branch = (a: number, b: number, z: number) => {
      const r = 0.28 + 0.12 * hash(z, a), top = h + 0.1 * hash(a, z);
      m.paint(DUCT);
      if (lod) run(m, [[X(a), h, z], [X(b), h - 0.2, z]], r + 0.08, 3, 0, 0, true);
      else {
        run(m, [[X(a), top, z], [X(b), top, z], [X(b), y + 0.3, z]], r, 6, 0.7, 1, true);
        m.paint(GREY); B(b - 0.5, z - 0.5, b + 0.5, z + 0.5, 0, 0.4);
      }
    };
    const W = [1554.5, 1558.6, 1560, 1561.4, 1562.6, 1566.4, 1567.4, 1570.2, 1571.2, 1572.2, 1573.2, 1575.5, 1576.4, 1579.3, 1580.4, 1581.5, 1585, 1586, 1590.5, 1591.5, 1598.6, 1599.6, 1601.6, 1602.6, 1603.6, 1607.5, 1610.6, 1611.6, 1615.5, 1617.3];
    const E = [1559.5, 1562.6, 1563.6, 1564.6, 1566.5, 1568.5, 1578.3, 1580, 1581, 1585.7, 1587.3, 1592, 1597, 1598, 1609.7];
    W.forEach((z, i) => { if (!lod || i % 3 === 0) branch(505.8, 513 + 1.2 * hash(z, 1), z); });
    E.forEach((z, i) => { if (!lod || i % 3 === 0) branch(556, i % 5 === 1 ? 547.6 : 550.3 - hash(z, 2), z); });
    m.paint(S(SURF.concrete, 0x8a857c)); if (!lod) { B(510.3, 1555, 512.3, 1622.5, 0, 0.6); B(548.3, 1553, 550.3, 1613, 0, 0.6); }
    m.paint(GALV); B(511.6, 1574, 512.4, 1597, 0.6, 1.3);
    if (!lod) {
      m.paint(STEEL);
      for (let z = 1558; z < 1622; z += 8) B(505.2, z, 506.4, z + 0.25, 0, 0.8, 3);
      for (let z = 1560; z < 1614; z += 8) B(555.6, z, 556.4, z + 0.2, 0, 1.0, 3);
      for (let x = 545; x < 554; x += 4) B(x, 1615.6, x + 0.2, 1616.4, 0, 1.0, 3);
      m.paint(GALV);
      for (let z = 1557; z < 1621; z += 8) tube(m, [X(505.8), h, z], [X(505.8), h, z + 0.12], 1.1, 10);
      for (const [z, a, b] of [[1590.2, 512.3, 526.8], [1590.2, 533.2, 548.3], [1606.6, 534.6, 548.3], [1567.6, 518, 526.8]]) for (const d of [0, 0.35]) tube(m.paint(d ? GALV : RUST), [X(a), y + 0.7, z + d], [X(b), y + 0.7, z + d], 0.12, 4);
      m.paint(STEEL);
      for (let x = 514; x < 548; x += 3.5) if (x < 526 || x > 534) B(x, 1590, x + 0.1, 1590.8, 0, 0.6, 3);
      for (const [x, z] of [[502, 1559], [502, 1577.5], [502, 1596], [520.5, 1577.5], [520.5, 1596], [539, 1577.5], [559, 1559], [559, 1577.5], [559, 1596]]) drain(k, X(x), z, y);
      const vents: XZ[] = [[520.5, 1560], [522.5, 1568], [519.5, 1572], [523, 1580], [520, 1588], [524, 1594], [521, 1600], [519.5, 1610], [522, 1614], [522, 1556], [527.5, 1553.5], [531, 1555.5], [539, 1566], [540, 1569.5], [537, 1574], [537.5, 1583], [541, 1586], [539, 1592.5], [541.5, 1592.5], [538, 1596.5], [540, 1597.5], [544, 1601], [542.5, 1609.5], [546, 1604], [545.5, 1571.5], [544, 1583], [500, 1570], [501, 1606], [562, 1580], [561, 1608], [562, 1568], [525, 1624.5], [550, 1621]];
      vents.forEach(([x, z], i) => vent(k, X(x), z, y, i));
      W.forEach((z, i) => { if (i % 3 === 1 && !((z > 1555 && z < 1560) || (z > 1563 && z < 1567) || (z > 1581 && z < 1585.5) || (z > 1603 && z < 1607.5) || z > 1616)) { m.paint(i % 2 ? GREY : WHITE); B(515, z - 0.45, 516.2, z + 0.45, 0, 1.0); post(m.paint(GALV), X(515.6), y + 1.0, z, 0.3, 0.25, 0.9, 5); } });
      for (const z of [1569.5, 1571.5, 1582.5, 1589, 1601, 1606]) { m.paint(GREY); B(546.6, z - 0.5, 547.8, z + 0.5, 0, 1.1); post(m.paint(GALV), X(547.2), y + 1.1, z, 0.3, 0.25, 1.0, 5); }
    }
    const units: [number, number, number, number][] = [[512.8, 1556, 518, 1559], [512.8, 1563.8, 518, 1566.5], [512.8, 1582.3, 518, 1584.6], [512.8, 1603.8, 518, 1606.6], [512.8, 1617.8, 518.5, 1620.3], [543.5, 1593.8, 547.5, 1596.3], [543.5, 1573.8, 547.5, 1576.3], [543, 1565, 547, 1567.3], [537.5, 1560, 541.5, 1562.4], [513.5, 1552.3, 515.8, 1555]];
    units.forEach(([a, b, c, d], i) => handler(k, X(a), b, X(c), d, y, 1.6 + 0.5 * hash(a, b), i % 3 === 2 || i === 4 ? GREY : RUST));
  }
  for (const z0 of [1559.5, 1569, 1578.5, 1598.5, 1607.5]) skylight(k, X(527), z0, X(534.5), z0 + 7.3, y);
  const PENT = S(SURF.panel, 0x6f5d55);
  m.paint(PENT); B(527, 1590, 533, 1597, 0, 3.0);
  if (lod < 2) {
    m.paint(S(SURF.panel, 0x8a5a48));
    if (lod) B(526.9, 1589.9, 533.1, 1597.1, 3.0, 3.4); else { B(526.9, 1589.9, 533.1, 1590.3, 3.0, 3.5); B(526.9, 1596.7, 533.1, 1597.1, 3.0, 3.5); B(526.9, 1590.3, 527.3, 1596.7, 3.0, 3.5); B(532.7, 1590.3, 533.1, 1596.7, 3.0, 3.5); }
    if (!lod) { m.paint(S(SURF.louver, 0x4a4440)); B(528, 1597, 532, 1597.05, 0.8, 2.4); B(533, 1591.5, 533.05, 1595.5, 0.8, 2.4); }
  }
  m.paint(S(SURF.panel, 0x8d8a84)); B(536.5, 1552.8, 547.5, 1559.2, 0, 2.8, lod < 2 ? 3 : 1);
  if (lod < 2) {
    m.paint(WHITE); B(536.4, 1552.7, 547.6, 1559.3, 2.8, 3.0);
    m.paint(GREY); B(542.5, 1559.2, 547.5, 1561.5, 0, 1.6);
    if (!lod) { m.paint(S(SURF.louver, 0x55524e)); for (let x = 537.2; x < 542; x += 2.7) B(x, 1559.2, x + 2.2, 1559.25, 0.6, 2.3); }
  }
  m.paint(GALV); B(552.5, 1553, 554.6, 1556.6, 0, 2.0);
  for (const z of [1553.7, 1556.0]) {
    if (lod < 2) { bx(m.paint(FAN), X(555.2), y, z - 0.8, X(556.8), y + 2.3, z + 0.8); if (!lod) tube(m.paint(DUCT), [X(554.6), y + 1.2, z], [X(555.3), y + 1.2, z], 0.5, 6); }
    nozzle(k, X(556), z, lod < 2 ? y + 2.3 : y, lod < 2 ? 3.6 : 5.9, 0.65);
  }
  m.paint(S(SURF.concrete, 0x77797a)); B(532.5, 1617.3, 544.5, 1624.3, 0, 0.5);
  if (lod < 2) {
    m.paint(WHITE); B(532.5, 1619.5, 532.75, 1624.3, 0.5, 1.7); B(544.25, 1619.5, 544.5, 1624.3, 0.5, 1.7);
    m.paint(GALV); B(541.6, 1617.4, 544, 1619.4, 0.5, 3.2); B(532.9, 1617.5, 534.2, 1619.2, 0.5, 2.4);
  }
  for (const x of [535.0, 538.3, 541.6]) fan(k, X(x), 1621.6, y + 0.5);
  if (!lod) { m.paint(STEEL); guard(m, [[X(532.9), 1624.1], [X(544.1), 1624.1]], y + 0.5); }
  if (lod < 2) {
    const x = 526.5, z = 1626.66 + OUT, low = k.model.base + 10.2;
    m.paint(DUCT); run(m, [[x - 2, h, 1620.5], [x, h, 1623.5], [x, h, z + 0.6], [x, low + 0.5, z + 0.6], [x + 6, low + 0.5, z + 0.6]], 0.3, lod ? 3 : 6, 0.5, lod ? 0 : 1);
  }
}

function lower(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  if (k.lod === 2) return;
  for (const x0 of [516, 527]) handler(k, X(x0), 1657, X(x0) + 4.5, 1659.8, y, 2.0, RUST);
  m.paint(DUCT); bx(m, X(520.5), y + 0.3, 1657.9, X(527), y + 1.3, 1658.9);
  m.paint(GALV); bx(m, X(522), y, 1659.2, X(525.5), y + 1.0, 1660.4);
  if (!k.lod) { m.paint(GREY); bx(m, 532.3, y, 1627.4, 532.7, y + 0.4, 1657.9); }
  bx(m.paint(WHITE), X(557), y, 1652.5, X(558.6), y + 0.9, 1654.8);
  if (k.lod) return;
  for (const [x, z] of [[505, 1633], [522, 1633], [540, 1633], [558, 1633], [505, 1651], [522, 1651], [540, 1651], [505, 1669], [522, 1669], [541, 1669]]) drain(k, X(x), z, y);
  const vents: XZ[] = [[500, 1632], [530, 1638], [553, 1632], [501, 1645], [501.5, 1653], [512, 1652.5], [527, 1649], [513, 1661], [521, 1664.5], [516, 1673], [548, 1641], [536, 1646]];
  vents.forEach(([x, z], i) => vent(k, X(x), z, y, i));
  m.paint(S(SURF.membrane, shade(k.detail.style.deck.c, 0.9)));
  const pad = (x0: number, z0: number, x1: number, z1: number) => m.faceTo([[x0, y + 0.02, z0], [x1, y + 0.02, z0], [x1, y + 0.02, z1], [x0, y + 0.02, z1]], 0, 1, 0);
  pad(X(514), 1661, X(556), 1662); pad(533.2, 1628, 534.2, 1657);
}


function pave(k: MassSite, ring: XZ[], lift = 0.08, cell = 2.4, grid?: [number[], number[], Surf]) {
  const m = k.m, G = (x: number, z: number, up = lift): P3 => [x, k.groundY(x, z) + up, z];
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  let area = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const sgn = area > 0 ? 1 : -1;
  const clip = (poly: XZ[], inside: (p: XZ) => number): XZ[] => {
    const out: XZ[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], a = inside(p), b = inside(q);
      if (a >= 0) out.push(p);
      if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    });
    return out;
  };
  const c = k.lod ? cell * 3 : cell, nx = Math.ceil((x1 - x0) / c), nz = Math.ceil((z1 - z0) / c);
  const cut = (a: number, p: number, b: number, q: number) => {
    let poly: XZ[] = [[a, p], [b, p], [b, q], [a, q]];
    for (let r = 0; r < ring.length && poly.length; r++) {
      const A = ring[r], C = ring[(r + 1) % ring.length];
      poly = clip(poly, (u) => sgn * ((C[0] - A[0]) * (u[1] - A[1]) - (C[1] - A[1]) * (u[0] - A[0])));
    }
    if (poly.length >= 3) m.faceTo(poly.map((u) => G(u[0], u[1])), 0, 1, 0);
  };
  if (grid) {
    const [gx, gz, seam] = grid, h = 0.05;
    for (let i = 0; i + 1 < gx.length; i++) for (let j = 0; j + 1 < gz.length; j++) {
      const a = gx[i], b = gx[i + 1], p = gz[j], q = gz[j + 1];
      if (b <= x0 || a >= x1 || q <= z0 || p >= z1) continue;
      m.paint(PAVE); cut(a + h, p + h, b, q);
      m.paint(seam); cut(a, p, a + h, q); cut(a + h, p, b, p + h);
    }
    m.paint(PAVE);
  } else for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) cut(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * (j + 1)) / nz);
  if (k.lod) return;
  ring.forEach((A, r) => {
    const C = ring[(r + 1) % ring.length], L = Math.hypot(C[0] - A[0], C[1] - A[1]), n = Math.ceil(L / cell);
    const P = (t: number, up: number) => G(A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t, up);
    for (let i = 0; i < n; i++) m.faceTo([P(i / n, lift), P((i + 1) / n, lift), P((i + 1) / n, -0.3), P(i / n, -0.3)], sgn * (C[1] - A[1]), 0, -sgn * (C[0] - A[0]));
  });
}

const COURT: XZ[][] = [
  [[568.1, 1605.8], [569.3, 1605.8], [569.5, 1606.0], [569.5, 1620.9], [568.1, 1620.9]],
  [[569.5, 1606.0], [576.76, 1613.36], [576.76, 1623.57], [572.16, 1623.68], [569.5, 1620.9]],
  [[576.76, 1613.36], [580.6, 1612.82], [580.6, 1623.48], [576.76, 1623.57]],
];
const JOINTS: [number[], number[], Surf] = [[567.9, 570.2, 572.2, 574.9, 577.7, 580.7], [1605.7, 1609, 1612, 1615, 1618, 1621.1, 1623.8], S(SURF.concrete, 0x807c73)];
function forecourt(k: MassSite) {
  if (k.lod === 2) return;
  k.m.paint(PAVE);
  for (const r of COURT) pave(k, r, k.lod ? 0.14 : 0.07, 3, k.lod ? undefined : JOINTS);
}

function landing(k: MassSite) {
  if (k.lod) return;
  for (const d of k.doors) {
    const e = d.wall.e;
    if (d.seat || e.nx < 0.4 || e.nz < 0.4) continue;
    k.m.paint(PAVE);
    pave(k, [pt2(e, d.s - 1.0, 0), pt2(e, d.s + 1.0, 0), pt2(e, d.s + 1.0, 1.8), pt2(e, d.s - 1.0, 1.8)]);
  }
}
function terrace(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, e = edgeAB([499, 1677.8], [544.3, 1677.3]), lift = k.lod ? 0.14 : 0.09;
  const edge: [number, number][] = [[13.5, 2.5], [16, 8.2], [27.5, 8.2], [29.5, 8.2], [45, 8.4]];
  const reach = (s: number) => { for (let i = 1; i < edge.length; i++) if (s <= edge[i][0]) { const [a, b] = [edge[i - 1], edge[i]]; return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]); } return 8.4; };
  const G = (s: number, o: number, up = lift): P3 => { const p = at(e, s, 0, o); p[1] = k.groundY(p[0], p[2]) + up; return p; };
  const strip = (s0: number, s1: number, o0: number, far: (s: number) => number, up: number) => {
    const n = Math.ceil((s1 - s0) / (k.lod ? 8 : 2.5)), rows = k.lod ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, A = far(a), B = far(b);
      for (let j = 0; j < rows; j++) {
        const f = j / rows, g = (j + 1) / rows;
        m.faceTo([G(a, o0 + (A - o0) * f, up), G(b, o0 + (B - o0) * f, up), G(b, o0 + (B - o0) * g, up), G(a, o0 + (A - o0) * g, up)], 0, 1, 0);
      }
      if (!k.lod) m.faceTo([G(a, A, up), G(b, B, up), G(b, B, -0.3), G(a, A, -0.3)], e.nx, 0, e.nz);
    }
  };
  m.paint(S(SURF.concrete, 0xa39e94));
  if (k.lod) { strip(13.5, 16, 0, reach, lift); strip(16, 45, 0, reach, lift); } else strip(13.5, 45, 0, reach, lift);
  m.paint(S(SURF.gravel, 0x5a4a3c)); strip(28.5, 45, 0, () => 6.2, lift + 0.05);
}

function lobby(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, B = k.model.base;
  for (const d of k.doors) {
    if (!d.seat || !d.room) continue;
    const e = d.wall.e, [a, b] = d.room, y = Math.max(d.ground, B) + 0.1, p = d.s - d.w / 2, q = d.s + d.w / 2, top = d.ground + d.rise + d.h;
    m.paint(PAVE);
    if (k.lod) level(m, e, a, b, y, d.seat, 0.7, 1); else m.ebox(e, a, b, y - 0.5, y, d.seat, 0.7, 1);
    const pier = Math.min(b, q + 0.75);
    quad(m.paint(BRONZE_D), e, q + 0.12, pier, y, top, d.seat + 0.04);
    for (const [u, w] of [[a, p - 0.12], [pier, b]]) {
      if (w - u < 0.2) continue;
      const lights = Math.max(1, Math.round((w - u) / 1.5));
      glazing(k, e, u, w, y + 0.2, top, d.seat + 0.03, lights, true, Math.round(u));
      m.paint(BRONZE); quad(m, e, u, w, y, y + 0.2, d.seat + 0.03);
      if (k.lod) continue;
      for (let i = 1; i < lights; i++) { const s = u + ((w - u) * i) / lights; bar(m, e, s - 0.04, s + 0.04, y, top, d.seat, d.seat + 0.1); }
      bar(m, e, u, w, y + 0.55, y + 0.63, d.seat, d.seat + 0.09);
    }
    m.paint(BRONZE);
    if (k.lod) continue;
    bar(m, e, a, b, top, B + 3.0, d.seat, d.seat + 0.2);
    bar(m, e, p - 0.14, p, y, top, d.seat, d.seat + 0.2); bar(m, e, q, q + 0.14, y, top, d.seat, d.seat + 0.2);
    const n = Math.max(2, 2 * Math.round(d.w / 2.2)), w = d.w / n, o = d.seat + 0.1;
    for (let i = 0; i < n; i++) {
      const u = p + i * w;
      bar(m.paint(BRONZE), e, u, u + 0.08, y, top, o, o + 0.04); bar(m, e, u + w - 0.08, u + w, y, top, o, o + 0.04);
      bar(m, e, u, u + w, y, y + 0.22, o, o + 0.03);
      bar(m.paint(ALU), e, u + 0.12, u + w - 0.12, y + 1.0, y + 1.05, o + 0.04, o + 0.09);
    }
    m.paint(LAMP);
    for (let i = 0; i < 3; i++) { const s = a + ((b - a) * (i + 0.5)) / 3; m.ebox(e, s - 0.25, s + 0.25, B + 2.96, B + 3.0, d.seat / 2 - 0.15, d.seat / 2 + 0.15); }
  }
}

export default {
  id: 'osm:way/138260157',
  arrange,
  draw(k) {
    const f = k.m.facade, c = k.m.cuts, coarse = k.m.coarse; k.m.facade = null; k.m.cuts = null; k.m.coarse = false;
    const sh = shells.get(k.model)?.[k.index];
    if (sh) shell(k, sh);
    lobby(k);
    if (k.mass.part === 0) { plant(k); forecourt(k); }
    else if (k.mass.part === 1) { letters(k); lower(k); terrace(k); landing(k); }
    k.m.facade = f; k.m.cuts = c; k.m.coarse = coarse;
  },
} satisfies Site;
