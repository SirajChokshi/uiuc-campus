import { SURF, at, edgeAB, mixc, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

interface Glyphs { w: number; v: number[]; t: number[] }
const FINE: Glyphs = {"w":2.979,"v":[278,0,280,247,204,0,159,0,82,247,85,0,29,0,29,300,113,300,182,76,250,300,334,300,334,0,447,-4,426,-2,409,4,395,14,384,28,378,45,376,65,379,87,386,105,399,120,417,130,440,137,517,140,465,193,454,182,449,163,386,166,392,187,403,204,417,217,436,227,459,233,485,235,512,232,535,225,553,213,566,197,574,176,576,152,584,37,604,35,609,3,524,41,503,16,478,1,517,107,451,99,443,90,439,78,442,52,452,41,636,272,636,316,696,316,696,272,636,0,636,230,696,230,696,0,907,0,907,129,902,163,888,183,866,190,852,188,840,182,817,0,757,0,756,224,813,230,815,190,913,232,932,225,947,212,958,195,964,173,966,0,1142,0,1142,300,1378,300,1378,251,1205,251,1205,176,1365,176,1365,128,1205,128,1205,49,1387,49,1387,0,1584,0,1584,129,1579,163,1566,183,1543,190,1529,188,1517,182,1494,0,1435,0,1433,224,1490,230,1493,190,1590,232,1609,225,1624,212,1635,195,1641,173,1643,0,1730,3,1719,11,1711,22,1705,190,1676,190,1676,230,1708,230,1727,284,1764,284,1764,230,1808,230,1808,190,1764,190,1767,52,1776,41,1790,37,1810,40,1810,3,1846,0,1844,230,1901,230,1904,187,1931,226,1944,233,1974,233,1979,182,1939,183,1928,177,1918,167,1906,0,2069,-4,2048,-2,2031,4,2017,14,2006,28,2000,45,1998,65,2001,87,2009,105,2021,120,2039,130,2062,137,2139,140,2087,193,2076,182,2071,163,2009,166,2015,187,2025,204,2039,217,2058,227,2081,233,2108,235,2134,232,2157,225,2175,213,2188,197,2196,176,2198,152,2206,37,2226,35,2231,3,2146,41,2125,16,2100,1,2139,107,2073,99,2065,90,2061,78,2064,52,2074,41,2408,0,2408,129,2403,163,2389,183,2366,190,2353,188,2341,182,2318,0,2258,0,2257,224,2314,230,2316,190,2414,232,2433,225,2448,212,2458,195,2465,173,2467,0,2588,-1,2561,10,2540,27,2524,50,2514,79,2511,114,2514,149,2524,179,2540,203,2562,220,2589,231,2622,235,2647,232,2670,226,2689,214,2704,199,2716,180,2722,158,2662,155,2620,194,2595,185,2579,159,2574,116,2579,72,2595,45,2621,37,2664,79,2724,77,2862,-4,2830,-1,2803,9,2782,27,2766,50,2757,80,2754,116,2757,151,2766,181,2782,204,2804,221,2830,231,2862,235,2893,231,2918,220,2938,202,2953,176,2961,144,2964,105,2817,104,2829,53,2839,43,2850,38,2864,36,2883,39,2896,48,2905,63,2961,58,2939,24,2906,3],"t":[1,0,12,1,12,11,1,11,10,1,10,9,7,6,5,7,5,4,4,3,2,2,1,9,2,9,8,8,7,4,8,4,2,19,51,50,19,50,49,52,51,19,52,19,18,52,18,17,52,17,16,52,16,15,52,15,14,52,14,13,52,13,47,47,46,45,45,44,43,45,43,42,45,42,41,45,41,40,45,40,39,45,39,38,45,38,37,45,37,36,36,35,34,36,34,33,36,33,32,36,32,31,36,31,30,36,30,29,29,28,27,29,27,26,25,24,23,25,23,22,25,22,21,25,21,20,25,20,19,25,19,49,25,49,48,53,52,47,53,47,45,36,29,26,36,26,25,48,53,45,45,36,25,45,25,48,55,54,57,55,57,56,59,58,61,59,61,60,63,62,79,63,79,78,63,78,77,63,77,76,63,76,75,63,75,74,73,72,71,73,71,70,73,70,69,73,69,68,73,68,67,73,67,66,64,63,74,74,73,66,74,66,65,74,65,64,80,91,90,80,90,89,80,89,88,88,87,86,88,86,85,84,83,82,84,82,81,84,81,80,80,88,85,80,85,84,93,92,109,93,109,108,93,108,107,93,107,106,93,106,105,93,105,104,103,102,101,103,101,100,103,100,99,103,99,98,103,98,97,103,97,96,94,93,104,104,103,96,104,96,95,104,95,94,111,110,127,111,127,126,111,126,125,111,125,124,111,124,123,111,123,122,122,121,120,122,120,119,119,118,117,119,117,116,116,115,114,116,114,113,116,113,112,116,112,111,116,111,122,116,122,119,129,128,139,129,139,138,136,135,134,136,134,133,136,133,132,136,132,131,131,130,129,131,129,138,131,138,137,131,137,136,146,178,177,146,177,176,179,178,146,179,146,145,179,145,144,179,144,143,179,143,142,179,142,141,179,141,140,179,140,174,174,173,172,172,171,170,172,170,169,172,169,168,172,168,167,172,167,166,172,166,165,172,165,164,172,164,163,163,162,161,163,161,160,163,160,159,163,159,158,163,158,157,163,157,156,156,155,154,156,154,153,152,151,150,152,150,149,152,149,148,152,148,147,152,147,146,152,146,176,152,176,175,180,179,174,180,174,172,163,156,153,163,153,152,175,180,172,172,163,152,172,152,175,182,181,198,182,198,197,182,197,196,182,196,195,182,195,194,182,194,193,192,191,190,192,190,189,192,189,188,192,188,187,192,187,186,192,186,185,183,182,193,193,192,185,193,185,184,193,184,183,200,199,226,226,225,224,218,217,216,218,216,215,218,215,214,218,214,213,218,213,212,218,212,211,218,211,210,218,210,209,218,209,208,218,208,207,218,207,206,206,205,204,206,204,203,206,203,202,206,202,201,206,201,200,200,226,224,200,224,223,200,223,222,200,222,221,219,218,206,206,200,221,206,221,220,206,220,219,228,227,256,228,256,255,228,255,254,254,253,252,254,252,251,246,245,244,246,244,243,246,243,242,246,242,241,246,241,240,246,240,239,246,239,238,246,238,237,246,237,236,246,236,235,246,235,234,246,234,233,246,233,232,246,232,231,246,231,230,246,230,229,246,229,228,228,254,251,228,251,250,228,250,249,228,249,248,228,248,247,228,247,246]};
const COARSE: Glyphs = {"w":2.979,"v":[278,0,280,247,204,0,105,167,82,247,85,0,29,0,29,300,113,300,182,76,250,300,334,300,334,0,447,-4,395,14,376,65,399,120,517,140,509,185,386,166,417,217,485,235,553,213,576,152,576,68,609,35,581,-2,537,9,517,107,456,102,446,45,492,45,636,0,636,230,696,230,696,0,907,0,907,129,866,190,817,123,817,0,757,0,756,230,813,230,815,185,847,223,890,235,947,212,966,146,966,0,1142,0,1142,300,1378,300,1378,251,1205,251,1205,176,1365,176,1365,128,1205,128,1205,49,1387,49,1387,0,1584,0,1584,129,1543,190,1494,123,1494,0,1435,0,1433,230,1490,230,1493,185,1524,223,1568,235,1624,212,1643,146,1643,0,1760,-4,1705,54,1705,190,1676,230,1727,284,1808,190,1764,70,1810,40,1846,0,1844,230,1901,230,1904,181,1937,230,1979,182,1918,167,1906,0,2069,-4,2017,14,1998,65,2021,120,2139,140,2131,185,2009,166,2039,217,2108,235,2175,213,2198,152,2198,68,2231,35,2203,-2,2159,9,2139,107,2078,102,2068,45,2114,45,2408,0,2408,129,2366,190,2318,123,2318,0,2258,0,2257,230,2314,230,2316,185,2348,223,2391,235,2448,212,2467,146,2467,0,2621,-4,2540,27,2511,114,2540,203,2622,235,2689,214,2722,158,2662,155,2620,194,2574,116,2621,37,2664,79,2724,77,2707,34,2671,6,2862,-4,2782,27,2754,116,2782,204,2862,235,2938,202,2964,105,2817,104,2829,53,2961,58,2862,197,2817,141,2906,141],"t":[1,0,12,1,12,11,1,11,10,1,10,9,7,6,5,7,5,4,4,3,2,2,1,9,2,9,8,8,7,4,8,4,2,30,15,14,30,14,13,30,13,27,30,27,26,30,26,25,24,23,22,24,22,21,21,20,19,21,19,18,17,16,15,15,30,29,31,30,25,31,25,24,24,21,18,24,18,17,17,15,29,17,29,28,28,31,24,28,24,17,33,32,35,33,35,34,37,36,49,37,49,48,37,48,47,37,47,46,37,46,45,44,43,42,44,42,41,44,41,40,44,40,39,44,39,38,38,37,45,38,45,44,50,61,60,50,60,59,50,59,58,58,57,56,58,56,55,54,53,52,54,52,51,54,51,50,50,58,55,50,55,54,63,62,75,63,75,74,63,74,73,63,73,72,63,72,71,70,69,68,70,68,67,70,67,66,70,66,65,70,65,64,64,63,71,64,71,70,77,76,83,77,83,82,77,82,81,77,81,80,80,79,78,80,78,77,85,84,91,85,91,90,90,89,88,90,88,87,87,86,85,87,85,90,109,94,93,109,93,92,109,92,106,109,106,105,109,105,104,103,102,101,103,101,100,100,99,98,100,98,97,96,95,94,94,109,108,110,109,104,110,104,103,103,100,97,103,97,96,96,94,108,96,108,107,107,110,103,107,103,96,112,111,124,112,124,123,112,123,122,112,122,121,112,121,120,119,118,117,119,117,116,119,116,115,119,115,114,119,114,113,113,112,120,113,120,119,126,125,139,126,139,138,138,137,136,138,136,135,133,132,131,133,131,130,133,130,129,133,129,128,133,128,127,126,138,135,126,135,134,134,133,127,134,127,126,142,151,150,152,151,142,142,141,140,140,149,148,146,145,144,144,143,142,144,142,150,144,150,152,142,140,148,142,148,147,142,147,146,146,144,152,146,152,142]};

const CONCRETE: Surf = { s: SURF.concrete, c: 0xa39d93 };
const CEIL: Surf = { s: SURF.concrete, c: 0xa8a297 };
const JOINT: Surf = { s: SURF.plain, c: 0x8f897f };
const FOOT: Surf = { s: SURF.plain, c: 0xc6c3bb };
const COPING: Surf = { s: SURF.plain, c: 0x6f7a72 };
const RIM: Surf = { s: SURF.plain, c: 0x9a9c96 };
const WHITE: Surf = { s: SURF.plain, c: 0xd6d8d8 };
const LIP: Surf = { s: SURF.plain, c: 0xc2c5c6 };
const SEAM: Surf = { s: SURF.plain, c: 0xa3a6a8 };
const UNDER: Surf = { s: SURF.plain, c: 0xbcbdbb };
const MEMBRANE: Surf = { s: SURF.membrane, c: 0x4b535a };
const INK: Surf = { s: SURF.plain, c: 0x26282a };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff1d8 };

const X0 = 15.3, X1 = 27.4, Z0 = -1121.4, Z1 = -1109.5;
const TOP = 5.4, LIPY = 5.22, SOFFIT = 4.2, INSET = 1.7, PW = 0.85;
const WALK0 = 2.95, WALK1 = 3.6;

const WALK: [number, number, number][] = [
  [20.4, -1119.9, 0], [30.2, -1119.9, 2.8], [33.4, -1128.95, 0], [35.5, -1128.1, 0], [37.7, -1126.6, 0], [38.5, -1125.85, 0], [33.6, -1117.5, 3.0], [20.4, -1117.5, 0],
];
const COLUMNS: XZ[] = [[21.4, -1118.7], [32.9, -1126.6], [37.3, -1125.2]];

function outline(n: number): XZ[] {
  const out: XZ[] = [];
  WALK.forEach(([x, z, r], i) => {
    if (!r || n < 1) { out.push([x, z]); return; }
    const a = WALK[i - 1], b = WALK[i + 1];
    const la = Math.hypot(a[0] - x, a[1] - z), lb = Math.hypot(b[0] - x, b[1] - z);
    const p: XZ = [x + ((a[0] - x) / la) * r, z + ((a[1] - z) / la) * r], q: XZ = [x + ((b[0] - x) / lb) * r, z + ((b[1] - z) / lb) * r];
    for (let j = 0; j <= n; j++) {
      const t = j / n, u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * x + t * t * q[0], u * u * p[1] + 2 * u * t * z + t * t * q[1]]);
    }
  });
  return out;
}

function loft(m: MeshBuf, A: P3[], B: P3[], c: XZ) {
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length, mx = (A[i][0] + A[j][0]) / 2 - c[0], mz = (A[i][2] + A[j][2]) / 2 - c[1];
    m.faceTo([A[i], A[j], B[j], B[i]], mx, 0, mz);
  }
}

function pier(k: MassSite, cx: number, cz: number, sx: number, sz: number, solid: boolean) {
  const m = k.m, base = k.model.base, g = k.groundY(cx + sx * 0.5, cz + sz * 0.5), top = base + SOFFIT;
  const ring = (y: number, grow = 0): P3[] => {
    const f = Math.max(0, Math.min(1, (y - g) / (top - g)));
    const d = 1.05 + (INSET - 1.05) * f + grow, w = PW + grow, cut = 0.4 * (1 - f) + 0.02;
    const pts: [number, number][] = [[-grow, -grow], [w, -grow], [d, d - cut], [d - cut, d], [-grow, w]];
    return pts.map(([u, v]) => [cx + sx * u, y, cz + sz * v]);
  };
  const c: XZ = [cx + sx * 0.45, cz + sz * 0.45];
  if (solid) { loft(m, ring(g - 0.4), ring(top), c); return; }
  const y0 = g + 0.45, lip = base + LIPY;
  m.paint(CONCRETE);
  loft(m, ring(y0), ring(top), c);
  const A = ring(top), P = (u: number, v: number, y: number): P3 => [cx + sx * u, y, cz + sz * v];
  const up = (q: P3): P3 => [q[0], lip, q[2]];
  m.faceTo([A[0], A[1], up(A[1]), up(A[0])], 0, 0, -sz);
  m.faceTo([A[0], A[4], up(A[4]), up(A[0])], -sx, 0, 0);
  const t = PW / INSET, ys = lip + (top - lip) * t;
  m.faceTo([A[1], up(A[1]), P(PW, PW, ys), A[2]], sx, 0, -sz);
  m.faceTo([A[4], up(A[4]), P(PW, PW, ys), A[3]], -sx, 0, sz);
  m.paint(FOOT); loft(m, ring(g - 0.4, 0.03), ring(y0, 0.03), c);
  if (k.lod === 0) m.faceTo(ring(y0, 0.03), 0, 1, 0);
}

function frame(k: MassSite) {
  const m = k.m, base = k.model.base;
  const R = (i: number, y: number): P3[] => [[X0 + i, base + y, Z0 + i], [X1 - i, base + y, Z0 + i], [X1 - i, base + y, Z1 - i], [X0 + i, base + y, Z1 - i]];
  const c: XZ = [(X0 + X1) / 2, (Z0 + Z1) / 2];
  const lip = R(0, LIPY), inner = R(INSET, SOFFIT), top = R(0, TOP + 0.02);
  const far = k.lod === 2;
  m.paint(CONCRETE); loft(m, lip, far ? top : R(0, TOP - 0.07), c);
  if (!far) { m.paint(COPING); loft(m, R(0, TOP - 0.07), top, c); }
  const rim = R(0.35, TOP + 0.02);
  m.paint(MEMBRANE).faceTo(far ? top : rim, 0, 1, 0);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    if (!far) m.paint(RIM).faceTo([top[i], top[j], rim[j], rim[i]], 0, 1, 0);
    m.paint(CONCRETE).faceTo([lip[i], lip[j], inner[j], inner[i]], 0, -1, 0);
  }
  m.paint(CEIL).faceTo(inner, 0, -1, 0);
  if (k.lod === 2) return;
  const y = base + SOFFIT - 0.02;
  if (k.lod === 0) {
    m.paint(JOINT);
    for (let i = 1; i < 4; i++) {
      const x = X0 + INSET + ((X1 - X0 - 2 * INSET) * i) / 4, z = Z0 + INSET + ((Z1 - Z0 - 2 * INSET) * i) / 4;
      m.faceTo([[x, y + 0.01, Z0 + INSET], [x + 0.03, y + 0.01, Z0 + INSET], [x + 0.03, y + 0.01, Z1 - INSET], [x, y + 0.01, Z1 - INSET]], 0, -1, 0);
      m.faceTo([[X0 + INSET, y + 0.01, z], [X1 - INSET, y + 0.01, z], [X1 - INSET, y + 0.01, z + 0.03], [X0 + INSET, y + 0.01, z + 0.03]], 0, -1, 0);
    }
  }
  if (k.lod === 0) for (const u of [0.25, 0.75]) for (const v of [0.3, 0.75]) disc(m, X0 + (X1 - X0) * u, y, Z0 + (Z1 - Z0) * v, 0.2, k.lod ? 4 : 10);
  m.paint(WHITE);
  for (const x of [22.6, 24.8]) m.box(x, base + WALK1 - 0.05, -1119.2, 0.45, SOFFIT - WALK1 + 0.1, 0.45, 1, 0, 3);
}

function disc(m: MeshBuf, x: number, y: number, z: number, r: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]); }
  m.paint(LAMP).faceTo(p, 0, -1, 0);
}

function walk(k: MassSite) {
  const m = k.m, base = k.model.base, y0 = base + WALK0, y1 = base + WALK1;
  const R = outline(k.lod === 0 ? 8 : k.lod === 1 ? 3 : 0);
  m.paint(MEMBRANE).cap([R], k.lod ? y1 : y1 - 0.06);
  m.paint(UNDER).cap([R], y0, true);
  for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length];
    const e = edgeAB(b, a), L = e.len;
    if (k.lod > 0) { m.paint(WHITE).wall(e, 0, L, y0, y1, 0, y0); continue; }
    m.paint(WHITE).wall(e, 0, L, y0, y1 - 0.1, 0, y0);
    m.paint(LIP).wall(e, 0, L, y1 - 0.1, y1, 0, y1);
    m.faceTo([at(e, 0, y1, 0), at(e, L, y1, 0), at(e, L, y1, -0.12), at(e, 0, y1, -0.12)], 0, 1, 0);
    if (L < 1.5) continue;
    m.faceTo([at(e, 0, y1 - 0.06, -0.12), at(e, L, y1 - 0.06, -0.12), at(e, L, y1, -0.12), at(e, 0, y1, -0.12)], -e.nx, 0, -e.nz);
    m.paint(SEAM);
    const n = Math.round(L / 1.25);
    for (let j = 1; j < n; j++) { const s = (L * j) / n; m.wall(e, s - 0.012, s + 0.012, y0, y1 - 0.1, s, y0, 0.012); }
  }
  if (k.lod === 2) return;
  if (k.lod === 0) for (const [x, z] of [[23.5, -1118.7], [26.5, -1118.7], [30, -1118.9], [32.6, -1121.4], [34.5, -1124.8]] as XZ[]) disc(m, x, y0 - 0.02, z, 0.13, 8);
  lettering(k, y0 + 0.13, R);
}

function lettering(k: MassSite, y: number, R: XZ[]) {
  const m = k.m, G = k.lod === 0 ? FINE : COARSE, o = 0.03;
  const path = [R[R.length - 1], ...R.slice(0, -1).reverse()], run = [0];
  for (let i = 1; i < path.length; i++) run.push(run[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const seg = (s: number) => { let i = 1; while (i < path.length - 1 && run[i] < s) i++; return i; };
  const on = (s: number, h: number, d: number): P3 => {
    const i = seg(s), a = path[i - 1], b = path[i], l = run[i] - run[i - 1], tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, t = s - run[i - 1];
    return [a[0] + tx * t - tz * d, h, a[1] + tz * t + tx * d];
  };
  const put = (s: number, p: P3[]) => { const i = seg(s), a = path[i - 1], b = path[i]; m.faceTo(p, a[1] - b[1], 0, b[0] - a[0]); };
  const s0 = 30.6 - G.w - 20.4;
  const V = (i: number): P3 => on(s0 + G.v[2 * i] / 1000, y + G.v[2 * i + 1] / 1000, o);
  m.paint(INK);
  for (let i = 0; i < G.t.length; i += 3) put(s0 + G.v[2 * G.t[i]] / 1000, [V(G.t[i]), V(G.t[i + 1]), V(G.t[i + 2])]);
  const c = s0 - 0.32, cy = y + 0.15, r = 0.2, n = k.lod ? 8 : 16, p: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push(on(c + Math.cos(a) * r, cy + Math.sin(a) * r, o)); }
  put(c, p);
  m.paint(WHITE);
  const q = (pts: [number, number][]) => put(c, pts.map(([u, v]) => on(c + u, cy + v, o + 0.01)));
  q([[-0.01, -0.12], [0.04, -0.12], [0.04, 0.12], [-0.01, 0.12]]);
  q([[-0.07, 0.04], [-0.01, 0.07], [-0.01, 0.12], [-0.07, 0.08]]);
}

function posts(k: MassSite, solid: boolean) {
  const m = k.m, y = k.model.base + WALK0;
  for (const [x, z, sx, sz] of [[X0, Z0, 1, 1], [X1, Z0, -1, 1], [X1, Z1, -1, -1], [X0, Z1, 1, -1]]) pier(k, x, z, sx, sz, solid);
  m.paint(WHITE);
  for (const [x, z] of COLUMNS) {
    const g = k.groundY(x, z) - 0.3;
    if (solid || k.lod > 0) m.box(x, g, z, 0.3, y - g, 0.3, 1, 0, 3);
    else m.cyl(x, g, z, 0.17, 0.17, y - g, k.lod ? 6 : 14, false);
  }
}


const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function leaf(m: MeshBuf, a: P3, b: P3, tip: P3, n: P3, c: number, s0: number, s1: number, surf: number = SURF.foliage, both = false) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = tip[0] - a[0], vy = tip[1] - a[1], vz = tip[2] - a[2];
  const l = Math.hypot(n[0], n[1], n[2]) || 1, nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  const out = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz > 0;
  const i = m.nv;
  m.paint({ s: surf, c: shade(c, s0) });
  m.v(a[0], a[1], a[2], nx, ny, nz, a[0] + a[2], a[1]); m.v(b[0], b[1], b[2], nx, ny, nz, b[0] + b[2], b[1]);
  m.paint({ s: surf, c: shade(c, s1) });
  m.v(tip[0], tip[1], tip[2], nx, ny, nz, tip[0] + tip[2], tip[1]);
  if (out || both) m.tri(i, i + 1, i + 2);
  if (!out || both) m.tri(i, i + 2, i + 1);
}

function mound(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, c: number, n = 7, seed = 0, tufts = 0) {
  const rings: [number, number, number][] = [[0.85, -0.05, 0.5], [1, 0.4, 0.8], [0.6, 0.85, 1.05]];
  const core = tufts ? 0.85 : 1, dim = tufts ? 0.7 : 1;
  const b = m.nv;
  for (const [rr, hh, tone] of rings) {
    m.paint({ s: SURF.foliage, c: shade(c, tone * dim) });
    for (let i = 0; i < n; i++) {
      const a = (-i / n) * 6.2832 + seed, j = 0.88 + 0.24 * hash(seed * 13 + i), cx = Math.cos(a), cz = Math.sin(a), l = Math.hypot(rr, hh + 0.3);
      m.v(x + cx * r * rr * j * core, y + h * hh * core, z + cz * r * rr * j * core, (cx * rr) / l, (hh + 0.3) / l, (cz * rr) / l, i * 0.5, hh * h);
    }
  }
  m.paint({ s: SURF.foliage, c: shade(c, 1.1 * dim) });
  const top = m.v(x, y + h * core, z, 0, 1, 0, 0, h);
  for (let i = 0; i < n; i++) {
    const i1 = (i + 1) % n;
    for (let q = 0; q < 2; q++) m.q(b + q * n + i, b + q * n + i1, b + (q + 1) * n + i1, b + (q + 1) * n + i);
    m.tri(b + 2 * n + i, b + 2 * n + i1, top);
  }
  for (let i = 0; i < tufts; i++) {
    const R = (j: number) => hash(i * 1.37 + j * 17.3 + seed * 3.1);
    const t = 0.08 + (0.9 * (i + R(1))) / tufts, el = t * 1.5, a = i * 2.4 + seed;
    const ce = Math.cos(el), se = Math.sin(el), cx = Math.cos(a), cz = Math.sin(a);
    const q = r * (0.13 + 0.1 * R(2)), tw = (R(3) - 0.5) * 3, o = 1.0 + 0.14 * R(4);
    const P = (k: number, s: number, v: number): P3 => {
      const ss = (s * Math.cos(tw) - v * Math.sin(tw)) * q, vv = (s * Math.sin(tw) + v * Math.cos(tw)) * q;
      const d = ce * r * k - se * vv;
      return [x + cx * d - cz * ss, y + h * 0.15 + se * h * 0.85 * k + ce * vv, z + cz * d + cx * ss];
    };
    const up = 0.75 + 0.4 * t, tone = mixc(c, R(5) > 0.5 ? 0x7a8a3c : 0x2e4424, 0.3 * R(6));
    leaf(m, P(0.78, -0.9, -0.7), P(0.86, 0.9, -0.6), P(o, 0, 1.3), [cx * ce, se + 0.4, cz * ce], tone, up * 0.7, up * 1.15);
  }
}

function grass(m: MeshBuf, x: number, y: number, z: number, s: number, seed: number, count = 60) {
  const tones = [0x6f8a40, 0x86a04c, 0x5c7836, 0x9aa85a];
  for (let i = 0; i < count; i++) {
    const R = (j: number) => hash(i * 2.11 + j * 9.7 + seed);
    const a = i * 2.4 + seed, cx = Math.cos(a), cz = Math.sin(a), f = R(1);
    const out = (0.2 + 0.55 * f) * s, h = (1.05 - 0.45 * f + 0.2 * R(2)) * s, w = 0.028 * s, c = tones[i % 4];
    const P = (t: number, e: number): P3 => { const d = 0.06 * s + out * t * t, ww = w * e * (1 - t * 0.6); return [x + cx * d - cz * ww, y - 0.03 + h * (1.9 * t - 1.1 * t * t * (0.6 + 0.6 * f)), z + cz * d + cx * ww]; };
    const l = Math.hypot(1, 1.4), nx = cx / l, ny = 1.4 / l, nz = cz / l, b = m.nv;
    const pts: [P3, number][] = [[P(0, -1), 0.45], [P(0, 1), 0.45], [P(0.55, 1), 0.95], [P(0.55, -1), 0.95], [P(1, 0), 1.15]];
    for (const [p, k] of pts) { m.paint({ s: SURF.plain, c: shade(c, k) }); m.v(p[0], p[1], p[2], nx, ny, nz, 0, 0); }
    for (const [p, q, r] of [[0, 1, 2], [0, 2, 3], [3, 2, 4]]) { m.tri(b + p, b + q, b + r); m.tri(b + p, b + r, b + q); }
  }
}



const PAVE: Surf = { s: SURF.stucco, c: 0x9d9a93 };
const WALKWAY: Surf = { s: SURF.stucco, c: 0xb3afa6 };
const MULCH: Surf = { s: SURF.gravel, c: 0x3d322b };
const LIFT = 0.08;

const DRIVE: [number, number, number][] = [
  [-1128.9, 33.5, 34.4], [-1128.0, 33.0, 35.6], [-1126.5, 32.2, 37.8], [-1124.5, 31.0, 39.6], [-1122.6, 29.6, 40.0],
  [-1121.8, 15.0, 40.1], [-1120.6, 12.0, 40.2], [-1118.8, 9.8, 40.2], [-1116.0, 8.2, 40.0], [-1112.0, 7.4, 39.4], [-1108.6, 7.3, 39.0],
];

function edges(rows: [number, number, number][], z: number): [number, number] {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < z) i++;
  const a = rows[i - 1], b = rows[i], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function cover(k: MassSite, rows: [number, number, number][], lift: number, step: number, fade = false) {
  const zs = [rows[0][0]];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1][0], b = rows[i][0], n = Math.max(1, Math.ceil((b - a) / step));
    for (let j = 1; j <= n; j++) zs.push(a + ((b - a) * j) / n);
  }
  const cols = Math.max(1, Math.ceil(Math.max(...rows.map((r) => r[2] - r[1])) / step));
  const grid = zs.map((z, j) => {
    const [x0, x1] = edges(rows, z), l = fade && j === zs.length - 1 ? 0.02 : lift;
    return Array.from({ length: cols + 1 }, (_, i): P3 => { const x = x0 + ((x1 - x0) * i) / cols; return [x, k.groundY(x, z) + l, z]; });
  });
  for (let j = 1; j < grid.length; j++) for (let i = 0; i < cols; i++) k.m.faceTo([grid[j - 1][i], grid[j - 1][i + 1], grid[j][i + 1], grid[j][i]], 0, 1, 0);
}

function drive(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, near = k.lod === 0, step = near ? 5 : 40;
  m.paint(PAVE);
  cover(k, near ? DRIVE : DRIVE.filter((_, i) => i !== 1 && i !== 3 && i !== 6 && i !== 7 && i !== 9), LIFT, step, true);
  m.paint(WALKWAY);
  if (near) cover(k, [[-1128.8, 33.6, 34.4], [-1128.0, 33.1, 35.6], [-1126.5, 32.3, 37.7], [-1124.5, 31.1, 38.8], [-1122.6, 29.8, 37.8], [-1121.7, 15.2, 37.2], [-1117.2, 15.2, 34.4]], LIFT + 0.02, 6);
  const bed: [number, number, number][] = [[-1111.6, 26.0, 28.4], [-1111.0, 25.2, 29.6], [-1109.8, 25.2, 30.2], [-1109.2, 25.8, 29.8]];
  m.paint(MULCH); cover(k, near ? bed : [bed[1], bed[3]], LIFT + 0.03, 6);
  const g = (x: number, z: number) => k.groundY(x, z) + LIFT + 0.03;
  [[28.6, -1110.2, 0.5], [25.8, -1110.0, 0.4], [29.4, -1109.8, 0.38]].slice(0, near ? 3 : 0).forEach(([x, z, r], i) => mound(m, x, g(x, z), z, r, r * 1.2, i % 2 ? 0x4a6632 : 0x567236, near ? 8 : 5, i, k.close ? 40 : 0));
  if (!near) return;
  [[28.0, -1111.1], [26.2, -1111.2], [27.8, -1109.6]].forEach(([x, z], i) => grass(m, x, g(x, z), z, 0.8, i * 5 + 1, k.close ? 20 : 10));
  m.paint({ s: SURF.plain, c: 0x85827c });
  const G = (x: number, z: number): P3 => [x, k.groundY(x, z) + LIFT + 0.012, z];
  for (let x = 11; x < 38; x += 3) for (let z = -1117; z < -1109.1; z += 4) m.faceTo([G(x, z), G(x + 0.03, z), G(x + 0.03, z + 4), G(x, z + 4)], 0, 1, 0);
  for (const z of [-1115, -1112]) for (let x = 9; x < 38; x += 5) m.faceTo([G(x, z), G(x + 5, z), G(x + 5, z + 0.03), G(x, z + 0.03)], 0, 1, 0);
}

export default {
  id: 'osm:way/1374790131',
  collide(k) { posts(k, true); },
  draw(k) { posts(k, false); frame(k); walk(k); drive(k); },
} satisfies Site;
