import type { XZ } from '../../../core/data.ts';
import { Edge, M, clean, edgesOf, inside, mat, mix, sides, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

type Style = 'nw' | 'ne' | 'podium' | 'paneled' | 'lobby' | 'cream' | 'erblank' | 'garden' | 'glass' | 'mid' | 'slab' | 'slabcore'
  | 'core' | 'signcore' | 'er' | 'blank' | 'bay' | 'deck' | 'crown';
type Spec = [Style, number, number, number, number, number, number[]];

const SPECS: Spec[] = [
  ['nw', 0, 34.5, 7, 0xa5654a, 0xdeddda, [931.1, -1127, 931, -1132.6, 958.8, -1143.2, 961.4, -1136.5, 980.5, -1136.9, 980, -1156, 973.5, -1158.2, 983.3, -1186.7, 988.5, -1186.8, 988.5, -1190, 999.3, -1190.2, 999.3, -1187.1, 1007.9, -1187.2, 1008.9, -1128, 997.3, -1128, 997.5, -1117, 1017.6, -1117.5, 1017.6, -1115.3, 1009.2, -1115.2, 1009.3, -1108.7, 931.3, -1107.5, 931.2, -1116.8, 928.2, -1116.7, 928, -1126.9]],
  ['podium', 0, 17.4, 4, 0xa5654a, 0x4d565c, [1016.7, -1184, 1016.9, -1184, 1016.9, -1187.3, 1037, -1187.6, 1037, -1129, 1029.3, -1129, 1029.3, -1132, 1018.5, -1131.9, 1017.7, -1131.1, 1017.7, -1130.5]],
  ['podium', 0, 11.5, 3, 0xa5654a, 0x4d565c, [1046.5, -1129.1, 1037, -1129, 1037, -1187.6, 1076, -1188, 1076, -1175.6, 1073, -1175.5, 1073.1, -1172.4, 1044.3, -1172.3, 1043.3, -1172, 1042.8, -1171.1, 1042.9, -1160.4, 1046.2, -1160.4]],
  ['ne', 0, 43.4, 10, 0xa5654a, 0x4d565c, [1046.5, -1129.1, 1046.2, -1160.4, 1042.9, -1160.4, 1042.8, -1171.1, 1043.3, -1172, 1044.3, -1172.3, 1073.7, -1172.5, 1074.5, -1129.4, 1077.4, -1129.5, 1077.6, -1119.1, 1077.1, -1118.2, 1074.9, -1117.8, 1029.4, -1117.7, 1029.3, -1129]],
  ['paneled', 0, 12.2, 3, 0xd2c8ae, 0xbcbbb6, [992, -1027.1, 997.6, -1027.1, 997.5, -1062.3, 1022.8, -1062.3, 1022.8, -1061, 1039.2, -1061, 1039.3, -1050.8, 1055, -1050.8, 1055.3, -1042.3, 1029.7, -1042.3, 1029.8, -1039.7, 1046.2, -1039.7, 1046.2, -1029.6, 1037.7, -1029.6, 1037.7, -1028.4, 1037, -1028.4, 1037, -1029.9, 1031.9, -1029.9, 1031.9, -1027.6, 1026.4, -1027.6, 1026.4, -1038.5, 1002.1, -1038.4, 1002.2, -1026.4, 1023.2, -1026.6, 1023.2, -1020.2, 994.7, -1020, 994.7, -1019.5, 991.6, -1019.5]],
  ['lobby', 0, 7.8, 2, 0xdcd4c6, 0xbcbbb6, [1055.3, -1042.3, 1055, -1050.8, 1039.3, -1050.8, 1039.2, -1061, 1063.5, -1061.1, 1063.6, -1065.3, 1072, -1065.4, 1072.1, -1062.1, 1068.9, -1062.1, 1069, -1050.9, 1072.7, -1050.9, 1072.8, -1043.7, 1062.8, -1043.6, 1063, -1020.5, 1037.5, -1020.2, 1037.4, -1027.8, 1037, -1027.8, 1037, -1028.4, 1037.7, -1028.4, 1037.7, -1029.6, 1051, -1029.7, 1051, -1039.6, 1029.8, -1039.7, 1029.7, -1042.3]],
  ['cream', 0, 34.3, 8, 0xd6c8a4, 0xcbc3bc, [1026.5, -1070.8, 1026.5, -1077.8, 1029.2, -1077.8, 1029.3, -1067, 1039.1, -1067, 1039.1, -1079.7, 1029.4, -1079.7, 1029.4, -1085.2, 1029.9, -1085.2, 1029.9, -1086.2, 1063.4, -1086.3, 1063.5, -1061.1, 1022.8, -1061, 1022.8, -1070.8]],
  ['lobby', 0, 8.4, 2, 0xdcd4c6, 0xbcbbb6, [1051.9, -1089.2, 1051.8, -1116.7, 1047.5, -1116.7, 1047.5, -1117.7, 1074.9, -1117.8, 1075, -1089.6, 1063.4, -1089.6, 1063.4, -1086.3, 1043.6, -1086.2, 1043.6, -1089.1]],
  ['erblank', 0, 4.7, 1, 0xb9b3a8, 0xdeddda, [1009.3, -1108.7, 1009.2, -1109.6, 1014.4, -1109.7, 1014.7, -1086.5, 986.5, -1086.2, 986.4, -1097, 980.7, -1097, 980.7, -1101.4, 978.6, -1101.3, 978.5, -1108.3]],
  ['garden', 0, 17.5, 5, 0xc4c4c0, 0xb0aca4, [1047.5, -1117.7, 1047.5, -1116.7, 1051.8, -1116.7, 1051.9, -1089.2, 1043.6, -1089.1, 1043.6, -1086.2, 1029.9, -1086.2, 1029.4, -1117.7]],
  ['glass', 0, 10, 2, 0x56656b, 0xdeddda, [929.9, -1134.1, 941.8, -1139.3, 952.3, -1145.2, 957.4, -1149.2, 964.6, -1156.1, 968.8, -1160.8, 974.8, -1170.6, 979.5, -1181.8, 981.2, -1180.7, 973.5, -1158.2, 980, -1156, 980.5, -1136.9, 961.4, -1136.5, 958.8, -1143.2, 931, -1132.6, 931.1, -1127, 921.4, -1127, 921.4, -1131.1]],
  ['mid', 0, 28.6, 7, 0xa5654a, 0xdeddda, [1014.7, -1086.5, 1019.5, -1086.6, 1019.6, -1070.7, 987.1, -1070.5, 986.5, -1086.2]],
  ['podium', 0, 10.1, 3, 0xa5654a, 0x8a837f, [1011.3, -1183.7, 1014.3, -1183.7, 1016.7, -1183.8, 1017.7, -1130.5, 1017.7, -1128.2, 1008.9, -1128, 1008, -1183.6]],
  ['er', 0, 8.1, 2, 0xd2cec6, 0xdeddda, [988.2, -1070.5, 1022.8, -1070.8, 1022.8, -1062.3, 997.5, -1062.3, 997.6, -1027.1, 992, -1027.1, 991.9, -1061.9, 989, -1061.9, 989, -1069.2, 988.2, -1069.2]],
  ['podium', 0, 10, 3, 0xbccdbc, 0xdeddda, [1017.6, -1115.3, 1017.6, -1117.5, 1026, -1117.6, 1026.3, -1086.6, 1014.7, -1086.5, 1014.4, -1109.7, 1009.2, -1109.6, 1009.2, -1115.2]],
  ['slab', 0, 28.8, 8, 0xa5654a, 0xdeddda, [994.7, -1019.5, 994.7, -1020, 1021.1, -1020.1, 1021.1, -1015.7, 1023.9, -1015.7, 1023.9, -1009, 994.8, -1008.8, 994.7, -1012.9, 991.6, -1012.9, 991.6, -1019.5]],
  ['slabcore', 0, 33.2, 9, 0xa5654a, 0xdeddda, [1023.2, -1020.2, 1023.2, -1027.5, 1031.9, -1027.6, 1031.9, -1029.9, 1037, -1029.9, 1037, -1027.8, 1037.4, -1027.8, 1037.5, -1020.2, 1039.5, -1020.3, 1039.6, -1016.3, 1036.8, -1016.3, 1036.8, -1006.7, 1023.9, -1006.6, 1023.9, -1015.7, 1021.1, -1015.7, 1021.1, -1020.1]],
  ['slab', 0, 28.6, 8, 0xa5654a, 0xdeddda, [1039.6, -1016.3, 1039.5, -1020.3, 1068.7, -1020.5, 1068.7, -1014, 1065.9, -1014, 1066, -1009.9, 1036.8, -1009.7, 1036.8, -1016.3]],
  ['paneled', 0, 16.5, 4, 0xdcd4c6, 0xbcbbb6, [1026.4, -1038.5, 1026.4, -1027.6, 1023.2, -1027.5, 1023.2, -1026.6, 1002.2, -1026.4, 1002.1, -1038.4]],
  ['core', 0, 49.2, 11, 0xa5654a, 0xdeddda, [1008.9, -1128, 1017.7, -1128.2, 1017.6, -1117.5, 997.5, -1117, 997.3, -1128]],
  ['lobby', 0, 4.1, 1, 0xdcd4c6, 0xe7e1dd, [1070.3, -1089.7, 1070.4, -1086.1, 1071.9, -1086.1, 1072, -1065.4, 1063.6, -1065.3, 1063.4, -1089.6]],
  ['signcore', 0, 52.4, 12, 0xa5654a, 0x4d565c, [1017.7, -1131.1, 1018.5, -1131.9, 1029.3, -1132, 1029.4, -1117.7, 1026, -1117.6, 1017.6, -1117.5]],
  ['blank', 0, 37.6, 9, 0xdcd4c6, 0x4f565f, [1026.5, -1085.1, 1029.4, -1085.2, 1029.4, -1079.7, 1039.1, -1079.7, 1039.1, -1067, 1029.3, -1067, 1029.2, -1077.8, 1026.5, -1077.8]],
  ['glass', 0, 28.8, 7, 0x56656b, 0x4f565f, [1029.4, -1117.7, 1029.9, -1085.2, 1026.5, -1085.1, 1026.3, -1086.6, 1026, -1117.6]],
  ['glass', 0, 33.2, 8, 0x6d8590, 0xcbc3bc, [1026.3, -1086.6, 1026.5, -1085.1, 1026.5, -1070.8, 1022.8, -1070.8, 1019.6, -1070.7, 1019.5, -1086.6]],
  ['glass', 0, 11.6, 3, 0x56656b, 0x405268, [1051, -1039.6, 1051, -1029.7, 1046.2, -1029.6, 1046.2, -1039.7]],
  ['bay', 34.5, 37.8, 0, 0xa5654a, 0xdeddda, [931.6, -1126.5, 946, -1126.5, 946, -1108.2, 931.6, -1108.2]],
  ['deck', 43.4, 45.4, 0, 0x9a9a98, 0x8d8f90, [1051.5, -1146.5, 1070, -1146.5, 1070, -1128, 1051.5, -1128]],
  ['crown', 34.3, 39.3, 0, 0xd6c8a4, 0xcbc3bc, [1045.5, -1082, 1053.5, -1082, 1053.5, -1065, 1045.5, -1065]],
];

const RED = 0xd0142c;
const BRICK = 0xa86a44;
const brick = mat('brick', BRICK);
const conc = mat('plain', 0xd2ccbf);
const concDim = mat('plain', 0xb9b2a5);
const coping = mat('plain', 0xc9ccce, { r: 0.5, m: 0.2 });
const glass = mat('glass', 0x5a6e6e, { r: 0.16, m: 0.45 });
const darkGlass = mat('glass', 0x36414a, { r: 0.18, m: 0.4 });
const frame = mat('plain', 0xa9b2b2, { r: 0.5, m: 0.2 });
const darkFrame = mat('plain', 0x33383c, { r: 0.5, m: 0.3 });
const spandrel = mat('plain', 0x8fa9a3, { r: 0.28, m: 0.25 });
const spandrelAlt = mat('plain', 0x86a09b, { r: 0.28, m: 0.25 });
const mullion = mat('plain', 0xb4c0bc, { r: 0.45, m: 0.2 });
const greyPanel = mat('plain', 0x9fa4a8, { r: 0.45, m: 0.2 });
const greyLight = mat('plain', 0xc2c6c9, { r: 0.45, m: 0.2 });
const shade = mat('plain', 0xc4c2bc, { r: 0.5, m: 0.2 });
const shadeLow = mat('plain', 0x85837e);
const recess = mat('plain', 0x5a544c);
const alu = mat('plain', 0xd3d6d8, { r: 0.45, m: 0.15 });
const rib = mat('plain', 0xb4b9bd, { r: 0.5, m: 0.2 });
const ribLow = mat('plain', 0x8d9398, { r: 0.5, m: 0.2 });
const basePanel = mat('plain', 0xa39b8d);
const louver = mat('plain', 0x7d8082, { r: 0.6, m: 0.3 });
const red = mat('plain', RED, { r: 0.5, glow: 2.2 });
const white = mat('plain', 0xf2eee8, { r: 0.5, glow: 2.2 });
const farWin: Mat = { s: 'facade', c: 0x445660, r: 0.3, m: 0.3, glow: 0.6 };

interface Span { e: Edge; p: Part; y0: number; y1: number; doors: number[] }
interface Part { i: number; st: Style; y0: number; y1: number; n: number; wall: Mat; roof: Mat; ring: XZ[]; bb: number[]; spans: Span[] }

const surface = (st: Style): Mat['s'] =>
  st === 'paneled' || st === 'lobby' || st === 'cream' || st === 'blank' || st === 'erblank' || st === 'er' || st === 'deck' ? 'plain'
    : st === 'garden' ? 'concrete' : st === 'glass' ? 'glass' : 'brick';

let cache: Part[] | null = null;
function parts(): Part[] {
  if (cache) return cache;
  const ps: Part[] = SPECS.map(([st, y0, y1, n, c, r, f], i) => {
    const pts: XZ[] = [];
    for (let j = 0; j < f.length; j += 2) pts.push([f[j], f[j + 1]]);
    const ring = clean(pts, 0.15), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const s = surface(st);
    return {
      i, st, y0: y0 || -3, y1, n, ring, spans: [],
      wall: mat(s, s === 'brick' ? BRICK : c),
      roof: mat('concrete', r >> 16 > 0xa0 && st !== 'garden' ? mix(r, 0x8a8a88, 0.2) : r),
      bb: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    };
  });
  for (const p of ps) {
    const near = ps.filter((q) => q !== p && q.bb[0] < p.bb[2] + 1 && q.bb[2] > p.bb[0] - 1 && q.bb[1] < p.bb[3] + 1 && q.bb[3] > p.bb[1] - 1);
    for (const e of edgesOf(p.ring)) {
      const cuts = [0, e.len];
      for (const q of near) for (const [x, z] of q.ring) {
        const u = e.u(x, z), d = (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
        if (u > 0.4 && u < e.len - 0.4 && Math.abs(d) < 2) cuts.push(u);
      }
      cuts.sort((a, b) => a - b);
      const runs: [number, number, number][] = [];
      let a = 0;
      for (let j = 1; j < cuts.length; j++) {
        const b = cuts[j];
        if (b - a < 0.35 && j < cuts.length - 1) continue;
        if (b - a < 1e-3) continue;
        const [x, z] = e.at((a + b) / 2, 0.35);
        let y = p.y0;
        for (const q of near) if (q.y0 <= p.y0 + 0.1 && inside(q.ring, x, z)) y = Math.max(y, q.y1);
        const last = runs[runs.length - 1];
        if (last && (Math.abs(last[2] - y) < 0.6 || b - a < 0.8)) { last[1] = b; last[2] = Math.min(last[2], y); }
        else if (last && last[1] - last[0] < 0.8) { last[1] = b; last[2] = Math.min(last[2], y); }
        else runs.push([a, b, y]);
        a = b;
      }
      for (const [u0, u1, y] of runs) if (p.y1 - y > 0.3) p.spans.push({ e: u0 === 0 && u1 === e.len ? e : new Edge(e.at(u0), e.at(u1)), p, y0: y, y1: p.y1, doors: [] });
    }
  }
  return (cache = ps);
}

const grid = (n: number, r: number, v0 = 0): P2[] => [[0, v0], [n, v0], [n, v0 + r], [0, v0 + r]];
const free = (s: Span, u: number, w: number) => s.doors.every((d) => Math.abs(d - u) > w / 2 + 2.6);

function win(k: Kit, u: number, y: number, w: number, h: number, cols = 2, g = glass, fr = frame, z = 0.05, lit = 0.4) {
  k.panel(k.glassFor({ glass: g, lit }), u - w / 2, y, u + w / 2, y + h, z);
  for (let i = 1; i < cols; i++) { const x = u - w / 2 + (w * i) / cols; k.panel(fr, x - 0.05, y, x + 0.05, y + h, z + 0.04); }
}
function deepWin(k: Kit, u: number, y: number, w: number, h: number, cols: number, g: Mat, fr: Mat, sur: Mat, z = 0.05, d = 0.16, row = 0) {
  win(k, u, y, w, h, cols, g, fr, z);
  if (!k.hi) return;
  const x0 = u - w / 2, x1 = u + w / 2, y1 = y + h, t = 0.12, o = z + d;
  k.box(sur, x0 - t, y, 0, x0, y1, o, 'nbtw');
  k.box(sur, x1, y, 0, x1 + t, y1, o, 'nbte');
  k.box(sur, x0 - t, y1, 0, x1 + t, y1 + t, o, 'nt');
  k.box(tint(sur, 1.06), x0 - t - 0.06, y - 0.12, 0, x1 + t + 0.06, y, o + 0.08, 'n');
  if (row) k.panel(fr, x0, y + row, x1, y + row + 0.08, z + 0.05);
}
function glazing(k: Kit, u0: number, u1: number, y0: number, y1: number, c: number, z: number, bay = 1.6, tr = 0, fr = frame) {
  const w = u1 - u0;
  if (!(w >= 0.4) || y1 - y0 < 0.3) return;
  const n = Math.max(1, Math.round(w / bay)), q = w / n;
  curtain(k, u0, u1, y0, y1, c, z, q, y1 - y0);
  if (!k.hi) return;
  for (let i = 0; i <= n; i++) { const u = Math.min(u1 - 0.05, Math.max(u0 + 0.05, u0 + i * q)); k.box(fr, u - 0.05, y0, z, u + 0.05, y1, z + 0.12, 'nbt'); }
  k.box(fr, u0, y0, z, u1, y0 + 0.14, z + 0.13, 'nbew');
  k.box(fr, u0, y1 - 0.1, z, u1, y1, z + 0.13, 'ntew');
  if (tr) k.box(fr, u0, tr, z, u1, tr + 0.09, z + 0.1, 'new');
}
function runs(s: Span, u0: number, u1: number, pad = 2.3): P2[] {
  const out: P2[] = [];
  let a = u0;
  for (const d of [...s.doors].sort((p, q) => p - q)) { if (d - pad > a + 0.6) out.push([a, d - pad]); a = Math.max(a, d + pad); }
  if (u1 > a + 0.6) out.push([a, u1]);
  return out;
}
function farGrid(k: Kit, u0: number, u1: number, y0: number, y1: number, n: number, r: number) {
  if (r < 1 || u1 - u0 < 1) return;
  k.panel(farWin, u0, y0, u1, y1, k.lo ? 0.15 : 0.08, grid(n, r));
}
function floors(s: Span, top = 1) {
  const H = (s.p.y1 - top) / Math.max(1, s.p.n), f0 = Math.max(0, Math.ceil((Math.max(0, s.y0) - 0.5) / H));
  return { H, f0, n: s.p.n };
}
function strip(k: Kit, m: Mat, u0: number, u1: number, y: number, h: number, d = 0.1) {
  if (k.lo || u1 - u0 < 0.2) return;
  if (k.hi && d > 0.12) k.box(m, u0, y, 0, u1, y + h, d, 'n');
  else k.panel(m, u0, y, u1, y + h, d > 0.12 ? 0.14 : d);
}
function louvers(k: Kit, u0: number, u1: number, y0: number, y1: number, m = louver) {
  if (u1 - u0 < 0.5 || k.lo) return;
  k.panel(m, u0, y0, u1, y1, 0.05);
  if (k.hi) for (let y = y0 + 0.3; y < y1 - 0.1; y += 0.45) k.panel(tint(m, 0.7), u0, y, u1, y + 0.12, 0.09);
}
function curtain(k: Kit, u0: number, u1: number, y0: number, y1: number, c = 0x5d7a88, z = 0.05, bay = 1.6, row = 4) {
  const w = u1 - u0, h = y1 - y0;
  if (w < 0.3 || h < 0.3) return;
  const m: Mat = { s: 'curtain', c, r: 0.18, m: 0.4, glow: 0.6 };
  k.panel(m, u0, y0, u1, y1, z, grid(Math.max(1, Math.round(w / bay)), Math.max(1, Math.round(h / row))));
}

function logo(k: Kit, u: number, y: number, h: number, z = 0.1) {
  const c = h * 1.05, tw = h * 2.6, W = c + tw, x0 = u - W / 2, cx = x0 + c / 2;
  if (k.lo) { k.panel(red, x0, y - h * 0.35, x0 + W, y + h * 0.35, 0.2); return; }
  const n = 7, t = c / n;
  for (let i = 0; i < n; i++) {
    const hw = i >= 2 && i <= 4 ? c / 2 : c / 5, yy = y - c / 2 + i * t;
    k.panel(white, cx - hw, yy, cx + hw, yy + (k.hi ? t * 0.75 : t), z);
  }
  k.sign({ text: 'Carle', fg: RED, font: 'bold', glow: 1.2 }, x0 + c + tw / 2, y + h * 0.02, tw * 1.12, h * 1.9, z + 0.05);
}


function paired(k: Kit, s: Span, o: { bay?: number; w?: number; h?: number; m?: number; cols?: number; g?: Mat; fr?: Mat; edge?: Mat | null } = {}) {
  const L = s.e.len, bay = o.bay ?? 4.4, m = o.m ?? 1.4, span = L - 2 * m;
  const fl = floors(s), { H, n } = fl, f0 = fl.f0;
  const w = Math.min(o.w ?? 3, span), h = Math.min(o.h ?? 1.9, H - 1.2), edge = o.edge === undefined ? conc : o.edge;
  if (span < 1.6 || f0 >= n) return;
  const N = Math.max(1, Math.round(span / bay)), p = span / N;
  if (!k.hi) {
    farGrid(k, m, L - m, f0 * H, n * H, N, n - f0);
    if (edge && k.mid) for (let f = Math.max(1, f0); f <= n; f++) if (f * H > s.y0 + 0.3) k.panel(edge, 0, f * H - 0.18, L, f * H + 0.18, 0.05);
    return;
  }
  const ww = Math.min(w, p - 0.4);
  for (let f = f0; f < n; f++) {
    if (edge && f > 0 && f * H > s.y0 + 0.3) k.box(edge, 0, f * H - 0.16, 0, L, f * H + 0.16, 0.16, 'new');
    for (let i = 0; i < N; i++) {
      const u = m + p * (i + 0.5);
      if (f === 0 && !free(s, u, ww)) continue;
      if (f === 0) deepWin(k, u, H * 0.28, ww, h, o.cols ?? 2, o.g ?? glass, o.fr ?? frame, tint(s.p.wall, 0.92));
      else win(k, u, f * H + H * 0.28, ww, h, o.cols ?? 2, o.g ?? glass, o.fr ?? frame);
    }
  }
  if (edge) k.panel(edge, 0, n * H - 0.16, L, n * H + 0.16, 0.1);
}

function slabFront(k: Kit, s: Span, left: number, right: number) {
  const L = s.e.len, top = s.y1, H = 3.4, G = 4.2, n = 7, T = G + n * H, R = 0.45;
  const a = left, b = L - right, N = Math.max(1, Math.round((b - a) / 4.6)), p = (b - a) / N;
  const wall = s.p.wall, rec = -R, sill = 1.75, head = 3.05;
  if (k.lo) {
    k.wall(wall, s.e, s.y0, top);
    for (let f = 0; f < n; f++) curtain(k, a, b, G + f * H + sill, G + f * H + head, 0x4a5258, 0.15, 2.3, 3);
    return;
  }
  k.panel(wall, 0, s.y0, L, G, 0);
  k.panel(wall, 0, T, L, top, 0);
  k.panel(wall, 0, G, a, T, 0);
  k.panel(wall, b, G, L, T, 0);
  k.panel(wall, a, G, b, T, rec);
  k.polyTo(wall, [[a, G, 0], [a, G, rec], [a, T, rec], [a, T, 0]], [1, 0, 0]);
  k.polyTo(wall, [[b, G, 0], [b, G, rec], [b, T, rec], [b, T, 0]], [-1, 0, 0]);
  k.polyTo(wall, [[a, G, 0], [b, G, 0], [b, G, rec], [a, G, rec]], [0, 1, 0]);
  k.polyTo(wall, [[a, T, 0], [b, T, 0], [b, T, rec], [a, T, rec]], [0, -1, 0]);
  for (let i = 1; i < N; i++) {
    const u = a + p * i;
    k.box(conc, u - 0.22, G, rec, u + 0.22, T, rec + 0.3, 'nbt');
  }
  for (let f = 0; f < n; f++) {
    const y = G + f * H, sy = y + head + 0.05;
    if (!k.hi) {
      k.box(shade, a, sy - 0.02, rec, b, sy + 0.16, 1.1, 'new');
      curtain(k, a, b, y + sill, y + head, 0x4f5a5e, rec + 0.06, 1.5, 3);
      continue;
    }
    sunshade(k, a, b, sy, rec, 1.1, N * 2);
    k.box(shade, a, y + sill - 0.1, rec, b, y + sill, rec + 0.14, 'new');
    for (let i = 0; i < N; i++) {
      const u = a + p * (i + 0.5), w = p - 0.44;
      win(k, u, y + sill, w, head - sill, 3, darkGlass, frame, rec + 0.05);
      k.panel(frame, u - w / 2, y + sill + 0.3, u + w / 2, y + sill + 0.38, rec + 0.1);
    }
  }
  for (const [u0, u1] of runs(s, a, b)) {
    if (!k.hi) { if (k.mid) curtain(k, u0, u1, 1.1, 2.7, 0x4f5a5e, 0.06, 1.5, 3); continue; }
    glazing(k, u0, u1, 1.1, 2.7, 0x3c464c, 0.05, 1.5, 1.5);
    k.box(conc, u0 - 0.1, 0.95, 0, u1 + 0.1, 1.1, 0.3, 'n');
    for (let i = 1; i < N; i++) { const u = a + p * i; if (u > u0 + 0.5 && u < u1 - 0.5) k.box(conc, u - 0.22, 0.95, 0, u + 0.22, 2.85, 0.25, 'nbt'); }
    sunshade(k, u0, u1, 2.9, 0, 0.9, N * 2);
  }
  if (k.hi) k.box(tint(wall, 0.85), 0, s.y0, 0, L, 0.45, 0.08, 'nb');
}

function sunshade(k: Kit, a: number, b: number, y: number, z0: number, z1: number, n: number) {
  k.box(shade, a, y - 0.04, z1 - 0.08, b, y + 0.16, z1, '');
  for (let i = 0; i < 4; i++) {
    const z = z0 + 0.12 + ((z1 - z0 - 0.3) * i) / 4, zz = z + (z1 - z0 - 0.3) / 4 - 0.1;
    k.quad(shade, [a, y + 0.08, zz], [b, y + 0.08, zz], [b, y + 0.08, z], [a, y + 0.08, z]);
    k.quad(shadeLow, [a, y + 0.06, z], [b, y + 0.06, z], [b, y + 0.06, zz], [a, y + 0.06, zz]);
    k.panel(shadeLow, a, y + 0.06, b, y + 0.1, zz);
  }
  for (let i = 0; i <= n; i++) { const u = a + 0.05 + ((b - a - 0.1) * i) / n; k.box(shadeLow, u - 0.04, y - 0.04, z0, u + 0.04, y + 0.06, z1 - 0.08, 'nst'); }
}

const NW_G = 15.5, NW_H = 4.6, NW_N = 4;

const fieldGlass = mat('glass', 0x4a5a5c, { r: 0.18, m: 0.4 });

function greenField(k: Kit, u0: number, u1: number, y0: number, y1: number, z: number, rows: number, G: number) {
  const W = u1 - u0, bay = 1.5, N = Math.max(1, Math.round(W / bay)), q = W / N;
  k.panel(spandrel, u0, y0, u1, y1, z);
  const groups = Math.max(1, Math.round(W / 7.5)), per = N / groups, wide = Math.min(N, per >= 4.5 ? 3 : per >= 3 ? 2 : 1);
  const sill = 1.4, head = 3.0;
  for (let f = 0; f < rows; f++) {
    const y = G + f * NW_H;
    if (y < y0 - 0.1) continue;
    if (k.hi) k.panel(spandrelAlt, u0, y, u1, y + sill, z + 0.02);
    for (let g = 0; g < groups; g++) {
      const a = u0 + Math.round(g * per + (per - wide) / 2) * q, w = wide * q;
      if (k.lo) { k.panel(fieldGlass, a + 0.1, y + sill, a + w - 0.1, y + head, z + 0.15); continue; }
      win(k, a + w / 2, y + sill, w - 0.1, head - sill, 0, fieldGlass, mullion, z + 0.05, 0.35);
    }
  }
  if (k.lo) return;
  const zz = z + (k.hi ? 0.1 : 0.12);
  for (let i = 1; i < N; i++) {
    if (k.hi) k.box(mullion, u0 + i * q - 0.05, y0, z, u0 + i * q + 0.05, y1, z + 0.16, 'nbt');
    else if (i % 2 === 0) k.panel(mullion, u0 + i * q - 0.05, y0, u0 + i * q + 0.05, y1, zz);
  }
  for (let f = 0; f <= rows; f++) for (const d of k.hi ? [0, 0.7, sill, head, 3.8] : [sill]) {
    const y = G + f * NW_H + d;
    if (y > y0 + 0.2 && y < y1 - 0.2) k.panel(mullion, u0, y - 0.04, u1, y + 0.04, zz + 0.02);
  }
}

function greenBay(k: Kit, s: Span) {
  const L = s.e.len, z = k.lo ? 0.15 : 0.05;
  k.panel(basePanel, 0, s.y0, L, NW_G, z);
  greenField(k, 0, L, NW_G, s.y1, z, NW_N, NW_G);
  if (k.hi) k.box(greyLight, 0, NW_G - 0.35, 0, L, NW_G, z + 0.3, 'n');
  if (s.y0 > 0) return;
  ribbonBase(k, s, z);
}

function ribbonBase(k: Kit, s: Span, z: number) {
  const L = s.e.len, e = Math.min(1.4, L / 5);
  glazing(k, e, L - e, 4.4, 7.0, 0x6f857f, z + 0.05, 1.4, 5.2, mullion);
  if (!k.hi) return;
  k.box(tint(basePanel, 1.08), e - 0.1, 4.25, 0, L - e + 0.1, 4.4, z + 0.28, 'n');
  k.box(tint(basePanel, 0.8), e, 7.0, 0, L - e, 7.12, z + 0.25, 'nt');
  for (let y = 1.4; y < Math.min(s.y1, NW_G) - 0.6; y += 1.4) if (y < 4.1 || y > 7.3) k.panel(tint(basePanel, 0.86), 0, y, L, y + 0.05, z + 0.03);
  k.box(tint(basePanel, 0.85), 0, s.y0, 0, L, 0.6, z + 0.1, 'nb');
}

function arrival(k: Kit, s: Span, left: number, right: number) {
  const L = s.e.len, z = k.lo ? 0.15 : 0.05, a = left, b = L - right;
  k.panel(greyPanel, a, s.y0, b, NW_G, z);
  k.panel(greyLight, a, NW_G - 2.6, b, NW_G, z + 0.04);
  if (k.hi) {
    for (let y = Math.max(0, s.y0) + 0.9; y < NW_G - 0.3; y += 0.9) k.panel(tint(greyPanel, 0.85), a, y, b, y + 0.05, z + 0.07);
    k.box(greyLight, a, NW_G - 0.3, 0, b, NW_G, z + 0.25, 'new');
  }
  greenField(k, a, b, NW_G, s.y1, z, NW_N, NW_G);
  if (k.hi) for (const [u0, u1] of [[0, a], [b, L]]) if (u1 - u0 > 0.5) k.box(s.p.wall, u0, s.y0, 0, u1, s.y1, 0.35, 'nb');
}

function northwest(k: Kit, s: Span) {
  const L = s.e.len, e = s.e, [mx, mz] = e.mid;
  const westBay = mx < 932 && mz < -1116.5 && mz > -1128, northBay = mz < -1186.9 && mx > 988 && mx < 1000;
  if (westBay || northBay) return greenBay(k, s);
  if (e.side === 'W' && mx > 981 && mx < 984 && s.y0 < 0) return arrival(k, s, 2.6, 0);
  if (mx < 984 && mz < -1130 && mz > -1187 && s.y0 > 5) {
    if (L < 10) return;
    if (mx > 960 && mx < 981 && mz > -1157 && mz < -1136) return arrival(k, s, 0, 0);
    return e.side === 'W' ? arrival(k, s, 0, 1.6) : arrival(k, s, 1.6, 3);
  }
  if (L < 7) return;
  const z = k.lo ? 0.15 : 0.04;
  const south = e.side === 'S' && L > 25;
  if (south) {
    const a = mx < 960 ? 3.2 : 0, b = L - (mx < 960 ? 0 : 2);
    k.panel(basePanel, a, s.y0, b, 9.4, z);
    k.panel(greyPanel, a, 9.4, b, 12.6, z);
    k.panel(greyLight, a, 12.6, b, 14.2, z);
    if (k.hi && s.y0 < 0) for (let u = a + 3; u < b - 2; u += 5) if (free(s, u, 3)) deepWin(k, u, 1.2, 3, 2.6, 2, glass, frame, tint(basePanel, 0.9), z + 0.05, 0.18, 0.8);
    if (k.hi) { k.box(greyLight, a, 12.5, 0, b, 12.7, 0.2, 'n'); k.box(tint(basePanel, 0.9), a, 9.3, 0, b, 9.5, 0.2, 'n'); }
  }
  const m = south && mx > 960 ? 0.6 : 3.2, span = L - m - (south && mx < 960 ? 0.6 : 3.2), f0 = Math.max(0, Math.ceil((s.y0 - NW_G - 0.5) / NW_H));
  if (span < 2.5 || f0 >= NW_N) return;
  const N = Math.max(1, Math.round(span / 8.4)), p = span / N;
  if (k.lo || (!k.hi && !south)) return farGrid(k, m, m + span, NW_G + f0 * NW_H, NW_G + NW_N * NW_H, N * 2, NW_N - f0);
  const w = Math.min(2.9, p / 2 - 0.7);
  for (let f = f0; f < NW_N; f++) for (let i = 0; i < N; i++) for (const d of [-1, 1]) {
    const u = m + p * (i + 0.5) + d * (w / 2 + 0.35), y = NW_G + f * NW_H + 1.1;
    win(k, u, y, w, 2.3, k.hi ? 2 : 0);
    if (k.hi && south) {
      k.box(conc, u - w / 2 - 0.05, y - 0.12, 0, u + w / 2 + 0.05, y, 0.2, 'new');
      k.panel(tint(s.p.wall, 0.6), u - w / 2, y + 2.3, u + w / 2, y + 2.45, 0.04);
      k.panel(frame, u - w / 2, y + 0.6, u + w / 2, y + 0.68, 0.1);
    }
  }
}

function midWing(k: Kit, s: Span) {
  const L = s.e.len, H = 3.9, n = 7, south = s.e.side === 'S' && L > 25;
  const f0 = Math.max(0, Math.ceil((Math.max(0, s.y0) - 0.3) / H));
  if (L < 8) return;
  const m = south ? 1.2 : 3, N = Math.max(1, Math.round((L - 2 * m) / 7.6)), p = (L - 2 * m) / N, w = Math.min(2.8, p / 2 - 0.7);
  if (k.lo || (!k.hi && !south)) farGrid(k, m, L - m, f0 * H, n * H, N * 2, n - f0);
  else for (let f = f0; f < n; f++) {
    const y = f * H + 1.2;
    if (south && f === 3) { k.panel(tint(greyPanel, 0.8), m + 3, y, L - m, y + 1.6, 0.05); continue; }
    for (let i = 0; i < N; i++) for (const d of [-1, 1]) {
      const u = m + p * (i + 0.5) + d * (w / 2 + 0.2);
      win(k, u, y, w, 1.7, k.hi ? 2 : 0, glass, frame);
      if (k.hi && south) {
        k.box(conc, u - w / 2 - 0.05, y - 0.12, 0, u + w / 2 + 0.05, y, 0.2, 'new');
        k.box(tint(s.p.wall, 0.75), u - w / 2, y + 1.7, 0, u + w / 2, y + 1.85, 0.16, 'ntew');
        k.panel(darkGlass, u - 0.3, y, u + 0.3, y + 1.7, 0.07);
      }
    }
  }
  if (south && k.mid) {
    k.panel(greyPanel, 0, s.y1 - 1.5, L, s.y1 - 0.9, 0.05);
    if (k.hi) for (let i = 1; i < N; i++) for (let y = s.y0 + 2; y < s.y1; y += H) k.box(darkFrame, m + p * i - 0.45, y, 0, m + p * i + 0.45, y + 0.12, 0.3, 'n');
    const pipe = mat('plain', 0x8c8a86, { r: 0.5, m: 0.4 });
    for (let i = 1; i < N; i++) for (const d of [-0.25, 0.25]) { const u = m + p * i + d; k.box(pipe, u - 0.13, s.y0, 0.25, u + 0.13, s.y1 + 0.6, 0.51, 'bt'); }
  }
}

function creamTower(k: Kit, s: Span) {
  const L = s.e.len, wall = s.p.wall, H = 3.9, T = 27.3, top = s.y1 - 1.3, g0 = Math.max(0, s.y0);
  if (L < 3.5) return;
  const f0 = Math.max(0, Math.ceil((g0 - 0.5) / H)), N = Math.max(1, Math.round(L / 6.6)), q = L / N, pier = 1.1;
  const upper = mat('plain', 0xa9b8bc, { r: 0.35, m: 0.2 }), teal = mat('glass', 0x5f807c, { r: 0.18, m: 0.4 });
  if (k.lo) {
    farGrid(k, 0.6, L - 0.6, f0 * H, T, N * 2, 7 - f0);
    k.panel(upper, 0.6, T + 0.8, L - 0.6, top, 0.15);
    return;
  }
  for (let f = f0; f < 7; f++) {
    const y = f * H + 1.3;
    if (!k.hi) { curtain(k, 0.5, L - 0.5, y, y + 2.1, 0x6f8f8a, 0.06, 1.6, 3); continue; }
    for (let i = 0; i < N; i++) {
      win(k, q * (i + 0.5), y, q - pier, 2.1, 4, teal, frame);
      k.panel(frame, q * i + pier / 2, y + 0.6, q * (i + 1) - pier / 2, y + 0.68, 0.1);
    }
    k.box(wall, 0, y - 0.25, 0, L, y, 0.25, 'new');
  }
  for (let i = 0; i < N; i++) k.panel(upper, q * i + pier / 2, T + 0.9, q * (i + 1) - pier / 2, top - 0.2, 0.06);
  for (let i = 0; i <= N; i++) {
    const u = Math.min(L - pier / 2, Math.max(pier / 2, q * i));
    k.box(wall, u - pier / 2, Math.max(g0, s.y0), 0, u + pier / 2, top, 0.4, 'nbt');
  }
  k.box(wall, 0, top, 0, L, s.y1, 0.7, 'n');
}

function facade(k: Kit, s: Span) {
  const { e, p } = s, L = e.len, [mx, mz] = e.mid, g0 = Math.max(0, s.y0);
  const st = p.st;
  switch (st) {
    case 'nw': northwest(k, s); break;
    case 'ne': {
      const { H, f0, n } = floors(s, 2.4);
      if (L > 8 && k.mid) k.panel(mat('plain', 0xcbb894), 0, s.y1 - 2.3, L, s.y1 - 0.4, 0.05);
      if (L > 6) {
        const m = 1.2, N = Math.max(1, Math.round((L - 2 * m) / 6)), q = (L - 2 * m) / N;
        if (!k.hi) { farGrid(k, m, L - m, f0 * H, n * H, N, n - f0); break; }
        for (let f = f0; f < n; f++) {
          for (let i = 0; i < N; i++) {
            const u = m + q * (i + 0.5);
            if (f === 0 && !free(s, u, q)) continue;
            k.panel(tint(p.wall, 0.7), u - q / 2 + 0.5, f * H + 1.0, u + q / 2 - 0.5, f * H + 3.2, 0.03);
            win(k, u, f * H + 1.15, (q - 1.2), 1.85, 2, darkGlass, darkFrame, 0.07);
          }
        }
        for (let i = 0; i <= N; i++) { const u = m + q * i; k.box(p.wall, u - 0.4, Math.max(f0 * H, 0), 0, u + 0.4, n * H, 0.35, 'nb'); }
        if (e.side === 'S' && mx > 1047) {
          k.box(conc, 0, 5 * H - 0.5, 0, L, 5 * H + 0.6, 0.4, 'n');
          k.at(0, 0, 0.1, 0, () => louvers(k, m + q * 2 + 0.6, m + q * 3 - 0.6, 3 * H + 1.15, 3 * H + 3, louver));
        }
      }
      break;
    }
    case 'podium': paired(k, s, { bay: 6.5, w: 2.6, h: 1.6, edge: p.i === 1 || p.i === 14 ? conc : null, m: 1.6 }); break;
    case 'paneled': {
      if (p.i === 4 && e.side === 'W' && L > 4) {
        if (s.y0 < 0) {
          const z = k.lo ? 0.15 : 0.05;
          k.panel(recess, 0, s.y0, L, 4.4, z);
          if (k.hi) {
            k.box(conc, L - 0.8, s.y0, 0, L, 4.4, 0.4, 'nbt');
            k.box(p.wall, 0, 4.4, 0, L, 4.8, 0.4, 'n');
            k.panel(conc, L * 0.55 - 1.6, 0, L * 0.55 + 1.6, 3.2, z + 0.04);
          } else k.panel(conc, L - 0.8, s.y0, L, 4.4, z + 0.06);
          if (k.mid) deepWin(k, L * 0.55, 0.1, 2.0, 2.6, 2, darkGlass, frame, darkFrame, z + 0.08, 0.1);
          break;
        }
        curtain(k, 0, L, 8.7, 11.4, 0x3c4448, 0.05, 3, 3);
        break;
      }
      paired(k, s, { bay: 5, w: 3.4, h: 1.7, cols: 3, g: darkGlass, fr: darkFrame, edge: tint(p.wall, 0.85) });
      break;
    }
    case 'lobby': {
      if (L < 3) break;
      if (s.y0 < 0 && mx > 1066) return eastLobby(k, s);
      const N = Math.max(1, Math.round(L / 6)), q = L / N, z = k.lo ? 0.15 : 0.05;
      if (!k.hi) {
        if (s.y0 < 0) curtain(k, 0.8, L - 0.8, 0.3, Math.min(3.3, s.y1 - 0.7), 0x46535a, z, 3, 3);
        if (s.y1 > 7) farGrid(k, 0.8, L - 0.8, 4.2, s.y1 - 0.6, N, 1);
        break;
      }
      for (let i = 0; i < N; i++) {
        const u = q * (i + 0.5), w = Math.min(q - 1.4, s.doors.length || L < 12 ? 4.8 : 3.4);
        if (s.y0 < 0 && free(s, u, w)) deepWin(k, u, 0.3, w, Math.min(3, s.y1 - 1), 2, darkGlass, frame, tint(p.wall, 0.95), z, 0.16, 2.3);
        if (s.y1 > 7 && g0 < 4.5) win(k, u, 4.7, Math.min(w, 3.2), 1.9, 2, darkGlass, frame, z);
      }
      break;
    }
    case 'cream': creamTower(k, s); break;
    case 'erblank':
      if (L > 6 && s.y0 < 0 && k.mid) {
        strip(k, tint(p.wall, 0.8), 0, L, s.y1 - 0.9, 0.1, 0.05);
        for (const [u0, u1] of runs(s, 1, L - 1)) glazing(k, u0, u1, 0.8, 3.2, 0x46535a, 0.05, 2.5);
      }
      break;
    case 'garden': {
      if (L < 4) break;
      curtain(k, 0.8, L - 0.8, s.y0 + 1.5, s.y0 + 4, 0x4c6068, k.lo ? 0.15 : 0.05, 1.8, 3);
      if (k.hi) for (let u = 2; u < L; u += 2.4) k.panel(tint(p.wall, 0.85), u, s.y0 + 4, u + 0.06, s.y1, 0.04);
      break;
    }
    case 'glass': {
      if (p.i === 10) {
        const z = k.lo ? 0.1 : 0.02, end = mx < 930;
        if (end) {
          k.panel(basePanel, 0, s.y0, L, s.y1, z);
          ribbonBase(k, s, z);
        } else {
          curtain(k, 0, L, 0, 7.4, 0x8aa39c, z, 1.6, 3.7);
          k.panel(darkFrame, 0, s.y0, L, 0, z);
          k.panel(greyLight, 0, 7.4, L, s.y1, z);
          k.panel(greyPanel, 0, 7.4, L, 8.2, z + 0.06);
          if (k.hi) {
            const n = Math.max(1, Math.round(L / 1.6));
            for (let i = 0; i < n; i++) { const u = (L * i) / n + 0.05; if (s.doors.every((d) => Math.abs(d - u) > 2)) k.box(mullion, u - 0.05, 0, z, u + 0.05, 7.4, z + 0.16, 'nbt'); }
            k.box(greyLight, 0, 3.6, z, L, 3.95, z + 0.2, 'new');
            k.box(greyPanel, 0, 7.3, z, L, 7.6, z + 0.3, 'new');
            k.box(greyLight, 0, s.y1 - 0.4, z, L, s.y1 + 0.05, z + 0.3, 'new');
            for (const [u0, u1] of runs(s, 0, L, 2)) k.box(darkFrame, u0, -0.3, z, u1, 0.3, z + 0.2, 'nbew');
          }
        }
        break;
      }
      const row = p.n ? p.y1 / p.n : 4;
      curtain(k, 0, L, s.y0 < 0 ? -0.4 * row : s.y0, s.y1, p.i === 24 ? 0x6f8c99 : 0x58727c, 0, 1.6, row);
      if (s.y0 < 0) k.panel(darkFrame, 0, -3, L, -0.4 * row, 0);
      if (k.mid && L > 2) {
        k.box(coping, 0, s.y1 - 0.35, 0, L, s.y1 + 0.1, 0.15, k.hi ? 'n' : 'nbew');
        if (k.hi) {
          for (let f = 1; f < p.n; f++) if (f * row > s.y0 + 0.5) k.panel(frame, 0, f * row - 0.07, L, f * row + 0.07, 0.08);
          const step = p.i === 23 ? 10.4 : 6;
          for (let u = step; u < L - 1; u += step) k.box(M.frame, u - 0.15, g0, 0, u + 0.15, s.y1 - 0.35, 0.2, 'nbt');
        }
      }
      break;
    }
    case 'mid': {
      if (e.side === 'W') { if (k.mid && L > 8) curtain(k, L * 0.72, L * 0.72 + 1.6, 6, s.y1 - 2, 0x4a5860, 0.05, 1.6, 4); break; }
      midWing(k, s);
      break;
    }
    case 'er': {
      if (e.side !== 'W' || L < 5) { if (s.y0 < 0 && L > 2.5 && k.mid) curtain(k, 0.4, L - 0.4, 0.3, 3.2, 0x46535a); break; }
      glazing(k, 0.4, L - 0.4, 0.1, 3.8, 0x5a7078, k.lo ? 0.15 : 0.04, 1.8, 2.9);
      if (L < 25) break;
      glazing(k, 0.8, L - 0.8, 4.9, 5.9, 0x39444a, k.lo ? 0.15 : 0.05, 2.4, 0, darkFrame);
      if (k.hi) {
        for (let u = 5.8; u < L - 2; u += 5.8) if (s.doors.every((d) => Math.abs(d - u) > 2.6)) k.box(p.wall, u - 0.3, s.y0, 0, u + 0.3, 3.9, 0.3, 'nbt');
        k.box(p.wall, 0, 3.8, 0, L, 4.1, 0.3, 'n');
        k.box(conc, 0.7, 4.78, 0, L - 0.7, 4.9, 0.25, 'n');
        for (let u = 2.4; u < L - 1; u += 2.4) k.panel(tint(p.wall, 0.85), u, 5.9, u + 0.04, s.y1 - 0.3, 0.03);
      }
      const c = e.u(992, -1051);
      logo(k, c - 3.6, 6.95, 1.6);
      if (k.mid) {
        k.sign({ text: 'EMERGENCY', fg: RED, font: 'bold', glow: 1.3 }, c + 3.4, 7.35, 7, 1.15, 0.12);
        k.sign({ text: 'LEVEL 1 TRAUMA CENTER', fg: RED, font: 'bold', glow: 1.3 }, c + 3.4, 6.45, 7.4, 0.6, 0.12);
      } else k.panel(red, c + 0.4, 6.2, c + 6.4, 7.6, 0.2);
      k.light([c, 3.6, 3], 0xfff4e6, 1.6, 20);
      break;
    }
    case 'slab': {
      if (e.side === 'S' && L > 20) break;
      if (e.side === 'W' || e.side === 'E') {
        if (L > 6 && (mx < 992 || mx > 1068)) northSign(k, L / 2, 15);
        else if (L > 3.5 && s.y0 < 0) {
          const u0 = e.side === 'W' ? 0.15 : L - 1.9;
          curtain(k, u0, u0 + 1.75, 1, s.y1 - 0.4, 0x3a3f44, k.lo ? 0.15 : 0.05, 0.9, 3.4);
          if (k.hi) {
            for (const u of [u0, u0 + 0.875, u0 + 1.75]) k.box(frame, u - 0.05, 1, 0, u + 0.05, s.y1 - 0.4, 0.16, 'nbt');
            for (let y = 1; y < s.y1 - 0.5; y += 1.7) k.box(frame, u0, y, 0, u0 + 1.75, y + 0.08, 0.14, 'new');
          }
        }
        break;
      }
      paired(k, s, { bay: 4.6, w: 4, h: 1.5, cols: 3, g: darkGlass, fr: frame, edge: null, m: 3 });
      break;
    }
    case 'slabcore':
      if (k.mid && e.side !== 'S' && L > 6) for (let f = 3; f < 7; f++) win(k, L / 2, f * 3.6 + 1, 1.4, 1.8, 1, darkGlass);
      if (k.mid && L > 2) strip(k, conc, 0, L, s.y1 - 0.35, 0.3);
      if (e.side === 'S' && L > 10 && s.y0 < 0) {
        const z = k.lo ? 0.15 : 0.05;
        k.panel(conc, 1.2, s.y0, L - 1.2, 11.5, z);
        if (k.mid) curtain(k, 2.2, 4.6, 0.2, 10.6, 0x3a3f44, z + 0.05, 1.2, 2.6);
        if (k.hi) {
          k.box(conc, 1.2, s.y0, 0, 2.2, 11.5, 0.3, 'nb');
          k.box(conc, 4.6, s.y0, 0, L - 1.2, 11.5, 0.3, 'nb');
          k.box(conc, 2.2, 10.6, 0, 4.6, 11.5, 0.3, 'new');
          for (let y = 2.6; y < 11; y += 2.6) k.panel(concDim, 4.6, y, L - 1.2, y + 0.05, 0.32);
        }
      }
      break;
    case 'core':
      if (k.hi && L > 8) {
        for (const y of [39.5, 44.5]) if (y > s.y0) k.panel(tint(p.wall, 0.75), 0, y, L, y + 0.12, 0.04);
        if (e.side === 'S' || e.side === 'N') for (const c of [0.3, 0.65]) louvers(k, L * c - 1.1, L * c + 1.1, s.y1 - 3.4, s.y1 - 2.2);
      }
      break;
    case 'signcore': break;
    case 'blank': break;
    case 'bay': break;
    case 'deck': break;
    case 'crown': louvers(k, 1.5, L - 1.5, s.y0 + 1.2, s.y1 - 1.2, mat('plain', 0x8f8c84, { r: 0.6 })); break;
    default: { const never: never = st; return never; }
  }
}

function eastLobby(k: Kit, s: Span) {
  const L = s.e.len, z = k.lo ? 0.15 : 0.05, tall = s.y1 > 7, top = tall ? 3.4 : 3.3;
  const N = Math.max(1, Math.round(L / 7)), q = L / N;
  k.panel(alu, 0, s.y0, L, s.y1, z);
  for (let i = 0; i < N; i++) {
    const u0 = q * i + 0.4, u1 = q * (i + 1) - 0.4;
    glazing(k, u0, u1, 0.1, top, 0x4f6664, z + 0.04, 1.5, 2.6);
    if (k.hi && i > 0 && s.doors.every((d) => Math.abs(d - q * i) > 2.4)) k.box(alu, q * i - 0.4, s.y0, 0, q * i + 0.4, top, 0.35, 'nbt');
  }
  if (k.hi) k.box(alu, 0, top, 0, L, Math.min(top + 0.7, s.y1 - 0.05), 0.4, 'n');
  if (!tall) return;
  glazing(k, 0.6, L - 0.6, 4.6, s.y1 - 1.3, 0x6d8a88, z + 0.04, 1.8);
  if (k.hi) {
    k.box(alu, 0, s.y1 - 1.3, 0, L, s.y1 + 0.1, 0.45, 'n');
    for (let u = 3; u < L - 1; u += 3) k.panel(rib, u, s.y1 - 1.3, u + 0.05, s.y1 + 0.1, 0.47);
  }
}

function entranceScreen(k: Kit) {
  const x0 = 1058.5, x1 = 1067, z0 = -1115.5, z1 = -1097.5, y0 = 8.4, y1 = 15.6;
  k.solid(x0, y0, z0, x1, y1, z1);
  k.box(rib, x0, y0, z0, x1, y1, z1, 'b', mat('concrete', 0xc8c6c0));
  for (const e of Object.values(sides(x0, z0, x1, z1))) {
    if (e.side === 'W') continue;
    k.on(e, () => {
      if (k.mid) for (let y = y0 + 0.4; y < y1 - 0.3; y += k.hi ? 0.4 : 1.2) k.panel(ribLow, 0, y, e.len, y + (k.hi ? 0.12 : 0.25), 0.04);
      if (k.hi) k.box(alu, -0.08, y1 - 0.25, 0, e.len + 0.08, y1 + 0.08, 0.1, 'n');
      if (e.side === 'E') logo(k, 5.6, y1 - 2.2, 2.4, 0.14);
    });
  }
}

function coreFace(k: Kit, p: Part) {
  for (const e of edgesOf(p.ring)) {
    if (e.len < 9 || (e.side !== 'S' && e.side !== 'N')) continue;
    const L = e.len, south = e.side === 'S', u = south ? L - 2.2 : 2.2, y1 = p.y1;
    const low = Math.max(...p.spans.filter((q) => q.e.side === e.side && q.e.len > 2).map((q) => q.y0));
    k.on(e, () => {
      logo(k, L / 2, y1 - 2.9, 2.8);
      if (k.lo) { k.panel(darkGlass, u - 1, low + 1, u + 1, y1 - 5.5, 0.15); return; }
      for (let y = y1 - 7.8; y > low + 0.8; y -= 6.5) {
        k.panel(tint(p.wall, 0.6), u - 1.3, y - 0.2, u + 1.3, y + 2.6, 0.04);
        k.panel(k.glassFor({ glass: darkGlass, lit: 0.3 }), u - 0.8, y, u + 1.1, y + 2.3, 0.08);
        if (k.hi) k.panel(tint(p.wall, 0.75), south ? 0 : u + 1.5, y + 1.4, south ? u - 1.5 : L, y + 1.52, 0.04);
      }
    });
  }
}

function northSign(k: Kit, u: number, y: number) {
  logo(k, u, y + 1.2, 1.4);
  if (k.mid) k.sign({ text: 'North', fg: RED, font: 'bold', glow: 1.2 }, u + 0.3, y - 1.2, 4, 2.2, 0.15);
  else k.panel(red, u - 1.1, y - 1.5, u + 1.7, y - 0.5, 0.2);
}


function flat(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number) { k.quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]); }
function ring(k: Kit, m: Mat, x: number, z: number, r0: number, r1: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, P = (r: number, t: number): V3 => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
    k.polyTo(m, [P(r0, a), P(r1, a), P(r1, b), P(r0, b)], [0, 1, 0]);
  }
}
function helipad(k: Kit, x: number, z: number, y: number, half: number) {
  const o = k.pick(0.05, 0.1, 0.2), deckM = mat('plain', 0x8e9194), paint = mat('plain', 0xc0262e), cross = mat('plain', 0xeeeeea);
  flat(k, deckM, x - half, z - half, x + half, z + half, y + o);
  const c = half * 0.62, t = half * 0.26;
  flat(k, cross, x - c, z - t, x + c, z + t, y + o * 2);
  flat(k, cross, x - t, z - c, x + t, z - t, y + o * 2);
  flat(k, cross, x - t, z + t, x + t, z + c, y + o * 2);
  const hh = half * 0.22, hw = half * 0.16, w = Math.max(0.4, half * 0.07), yh = y + o * 3;
  flat(k, paint, x - hw, z - hh, x - hw + w, z + hh, yh);
  flat(k, paint, x + hw - w, z - hh, x + hw, z + hh, yh);
  flat(k, paint, x - hw + w, z - w / 2, x + hw - w, z + w / 2, yh);
  if (k.lo) return;
  ring(k, cross, x, z, half * 0.8, half * 0.86, y + o * 2, k.pick(32, 16, 8));
  const lamp = mat('plain', 0x40ff70, { glow: 3 });
  const r = half - 0.25;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], ...(k.hi ? [[0, -1], [1, 0], [0, 1], [-1, 0]] : [])]) k.cbox(lamp, x + i * r, y, z + j * r, 0.35, 0.3, 0.35);
  if (k.hi) k.light([x, y + 1.5, z], 0x60ff90, 0.8, 18);
}

function garden(k: Kit, y: number) {
  const cx = 1040.5, cz = -1103, o = k.pick(0.05, 0.1, 0.2);
  const bed = mat('grass', 0x6f7f4c), path = mat('plain', 0xb08a68), rock = mat('rough', 0xc8c5be);
  flat(k, k.lo ? bed : rock, 1030.6, -1116.5, 1050.8, -1090.2, y + o);
  if (k.lo) return;
  const N = k.pick(28, 14, 8), P = (i: number, d: number, dy = 0): V3 => {
    const a = (i / N) * Math.PI * 2, r = 1 + 0.12 * Math.sin(a * 3 + 0.6) + 0.06 * Math.cos(a * 2);
    return [cx + Math.cos(a) * (7.2 * r + d), y + o * 2 + dy, cz + Math.sin(a) * (9.6 * r + d)];
  };
  const C: V3 = [cx, y + o * 2, cz];
  for (let i = 0; i < N; i++) {
    k.polyTo(path, [P(i, -0.9), P(i, 0.9), P(i + 1, 0.9), P(i + 1, -0.9)], [0, 1, 0]);
    k.polyTo(bed, [C, P(i, -0.9), P(i + 1, -0.9)], [0, 1, 0]);
  }
  flat(k, path, 1029.9, cz - 1, cx - 7, cz + 1, y + o * 3);
  k.cap(rock, Array.from({ length: 16 }, (_, i): XZ => [cx + Math.cos((i / 8) * Math.PI) * 3, cz + Math.sin((i / 8) * Math.PI) * 5]), y + o * 3);
  const railM = mat('glass', 0x9fb8bc, { r: 0.2, m: 0.4 });
  const rails: [XZ, XZ][] = [[[1051.4, -1116.5], [1051.5, -1089.6]], [[1051.5, -1089.6], [1044, -1089.5]], [[1044, -1089.5], [1044, -1086.6]]];
  for (const [a, b] of rails) {
    k.quad2(railM, [a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + 1.4, b[1]], [a[0], y + 1.4, a[1]]);
    if (k.hi) {
      k.beam(coping, [a[0], y + 1.42, a[1]], [b[0], y + 1.42, b[1]], 0.08);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 2.5);
      for (let i = 0; i <= n; i++) { const t = i / n; k.cbox(coping, a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, 0.1, 1.42, 0.1, 'bt'); }
    }
  }
  const wood = mat('wood', 0x8a6848), ph = 2.8;
  for (const sx of [-1.7, 1.7]) for (const sz of [-3.2, 3.2]) k.cbox(wood, cx + sx, y, cz + sz, 0.22, ph, 0.22, 'bt');
  if (k.hi) {
    for (const sx of [-1.7, 1.7]) k.box(wood, cx + sx - 0.1, y + ph, cz - 3.8, cx + sx + 0.1, y + ph + 0.25, cz + 3.8, '');
    for (let d = -3.6; d <= 3.61; d += 0.6) k.box(wood, cx - 2.3, y + ph + 0.25, cz + d - 0.06, cx + 2.3, y + ph + 0.42, cz + d + 0.06, '');
  } else k.box(wood, cx - 2.3, y + ph, cz - 3.8, cx + 2.3, y + ph + 0.3, cz + 3.8, '');
  const greens = [mat('foliage', 0x4d6b38), mat('foliage', 0x6d8440), mat('foliage', 0x7d5a3e)];
  const spots: XZ[] = [[1032.5, -1114.5], [1040, -1114.8], [1049, -1114.5], [1049.6, -1108], [1049.6, -1099], [1048.8, -1092], [1041, -1091.6], [1032.5, -1092.5], [1032, -1108.5], [1037, -1098.8], [1043.5, -1107.5], [1036.8, -1107.8], [1044, -1098.5]];
  spots.forEach(([x, z], i) => {
    if (!k.hi && i % 2) return;
    if (i % 4 === 0) {
      k.cbox(mat('wood', 0x5a4636), x, y, z, 0.2, 2.2, 0.2, 'bt');
      k.ball(greens[1], x, y + 3, z, 1.4, 1.5, 1.4, 6);
    } else if (k.hi) k.dome(greens[i % 3 === 2 ? 2 : 0], x, y, z, 0.9 + (i % 3) * 0.25, 0.9, 6);
    else k.cbox(greens[0], x, y, z, 1.6, 0.8, 1.6);
    if (k.hi && i % 3 === 1) k.dome(rock, x + 0.3, y, z + 1.6, 0.7, 0.45, 5, 1.0);
  });
}

function roofStuff(k: Kit) {
  helipad(k, 1060.75, -1137.25, 45.4, 8.6);
  helipad(k, 1000.5, -1078.4, 28.6, 6.8);
  garden(k, 17.5);
  entranceScreen(k);
  if (k.lo) return;
  k.cbox(M.steel, 1020, 52.4, -1125, 0.18, 4.5, 0.18, 'bt');
  k.box(red, 1020.1, 55.9, -1125.3, 1022.6, 56.6, -1124.7, '');
  for (const [x, y, z, w, d] of [[1010, 12.2, -1050, 5, 3], [1018, 12.2, -1052, 4, 3], [1045, 12.2, -1046.5, 4, 2.5], [1027, 17.4, -1160, 5, 3], [1027, 17.4, -1145, 4, 3], [970, 34.5, -1122, 4, 3], [994, 34.5, -1150, 3, 4], [1058, 34.3, -1074, 3, 4]]) k.hvac(x, y, z, w, d, 1.6);
  if (k.hi) {
    k.cbox(M.steel, 1030, 33.2, -1014, 0.25, 8, 0.25, 'bt');
  }
}


function seatDoors(k: Kit, s: Site, ps: Part[]) {
  const open: Span[] = [];
  for (const p of ps) for (const sp of p.spans) { sp.doors = []; if (sp.y0 < 0 && sp.e.len > 2.8) open.push(sp); }
  for (const d of s.doors) {
    const want = d.main || d.name ? 3.4 : 1.9;
    let best: Span | null = null, bu = 0, bd = 7, bw = want;
    for (const sp of open) {
      const w = Math.min(want, sp.e.len - 1);
      const u = Math.min(sp.e.len - w / 2 - 0.5, Math.max(w / 2 + 0.5, sp.e.u(d.at[0], d.at[1])));
      const q = sp.e.at(u), dist = Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) + (1 - (sp.e.nx * d.home.nx + sp.e.nz * d.home.nz)) * 2;
      if (dist < bd) { bd = dist; best = sp; bu = u; bw = w; }
    }
    if (!best) continue;
    d.done = true;
    if (best.doors.some((v) => Math.abs(v - bu) < 3)) continue;
    best.doors.push(bu);
    drawDoor(k, s, d, best, bu, bw);
  }
}

function drawDoor(k: Kit, s: Site, d: Door, sp: Span, u: number, w: number) {
  if (k.lo) return;
  const g = s.ground(...sp.e.at(u, 1.5)), y = Number.isFinite(g) ? Math.max(-1.5, Math.min(2.5, g)) : 0, h = Math.min(2.8, sp.y1 - y - 0.6);
  const service = d.kind === 'service' && !d.main;
  k.on(sp.e, () => {
    const x0 = u - w / 2, x1 = u + w / 2, fr = service ? darkFrame : frame;
    k.box(fr, x0 - 0.2, y - 0.5, 0, x1 + 0.2, y + h + 0.25, 0.2, 'bn');
    k.panel(service ? mat('plain', 0x5d6266, { r: 0.5, m: 0.3 }) : { ...glass, glow: 1.3 }, x0, y, x1, y + h, 0.24);
    if (k.hi) {
      k.box(fr, x0 - 0.2, y - 0.5, 0.2, x0, y + h, 0.42, 'nbt');
      k.box(fr, x1, y - 0.5, 0.2, x1 + 0.2, y + h, 0.42, 'nbt');
      k.box(fr, x0 - 0.2, y + h, 0.2, x1 + 0.2, y + h + 0.3, 0.45, 'n');
      k.box(fr, u - 0.05, y, 0.24, u + 0.05, y + h, 0.3, 'nbt');
      if (!service) {
        const lh = Math.min(2.3, h);
        k.box(fr, x0, y, 0.24, x1, y + 0.25, 0.3, 'nbew');
        k.box(fr, x0, y + lh - 0.12, 0.24, x1, y + lh + 0.08, 0.34, 'new');
        k.box(fr, x0, y, 0.24, x0 + 0.1, y + h, 0.3, 'nbtw');
        k.box(fr, x1 - 0.1, y, 0.24, x1, y + h, 0.3, 'nbte');
        if (w > 3) for (const d of [-0.25, 0.25]) k.box(fr, u + d * w - 0.05, y, 0.24, u + d * w + 0.05, y + lh, 0.3, 'nbt');
        k.box(M.steel, x0 + 0.1, y + 1, 0.3, x1 - 0.1, y + 1.07, 0.37, 'n');
        k.box(darkFrame, u - 0.2, y + lh + 0.08, 0.24, u + 0.2, y + lh + 0.18, 0.4, 'n');
      }
      if (d.main) {
        k.box(darkFrame, x0 - 0.6, y + h + 0.25, 0, x1 + 0.6, y + h + 0.45, 1.2, 'n');
        k.light([u, y + 3, 2]);
      }
    }
  });
}

function body(k: Kit, sp: Span) {
  const { e, p } = sp, L = e.len;
  const slab = p.st === 'slab' && e.side === 'S' && L > 20;
  if (p.st !== 'glass' && !slab) k.wall(p.wall, e, sp.y0, sp.y1);
  else if (p.st === 'glass' && k.hi) k.wall(p.wall, e, sp.y0, sp.y1);
  k.on(e, () => {
    if (slab) return slabFront(k, sp, 1.2, 1.2);
    if (p.st === 'glass' && k.hi) return k.at(0, 0, 0.05, 0, () => facade(k, sp));
    facade(k, sp);
    if (k.mid && L > 3 && p.st !== 'glass' && p.st !== 'slabcore' && p.st !== 'deck' && p.st !== 'cream') {
      const c = p.st === 'signcore' || p.st === 'core' ? tint(p.wall, 1.15) : coping;
      if (k.hi) k.box(c, 0, sp.y1 - 0.3, 0, L, sp.y1 + 0.05, 0.12, 'new');
      else k.panel(c, 0, sp.y1 - 0.35, L, sp.y1, 0.1);
    }
  });
}

export default {
  key: 'carle_north',
  name: 'Carle Foundation Hospital North Building',
  ref: [921.4, -1190.2, 1077.6, -1006.6],
  ids: ['osm:way/1374550510'],
  match: /(?!)/,
  height: 52.4,
  range: 1.3,
  ownCollision: true,
  view: [-0.7, 0.7],
  doors: [{ at: [1070.9, -1043.2], main: true }, { at: [991.5, -1052.9] }],
  noDoor: [[1075, -1129.4], [1026, -1006.1]],
  doorStyle: { trim: darkFrame, leaf: darkFrame, lamps: false },
  build(k, s) {
    if (!s.building || !s.surveyed) {
      const h = Math.min(60, Math.max(6, s.building?.height || 12));
      s.shell(k, brick, h);
      k.solidPrism(s.poly, -3, h);
      const rows = Math.floor((h - 4.5) / 4);
      if (!k.lo) for (const e of s.edges) if (e.len > 8) k.on(e, () => farGrid(k, 1.5, e.len - 1.5, 4.5, 4.5 + rows * 4, Math.round((e.len - 3) / 4.4), rows));
      return;
    }
    const ps = parts();
    seatDoors(k, s, ps);
    for (const p of ps) {
      k.solidPrism(p.ring, p.y0, p.y1);
      k.cap(p.roof, p.ring, p.y1);
      for (const sp of p.spans) body(k, sp);
      if (p.st === 'signcore') coreFace(k, p);
    }
    roofStuff(k);
  },
} satisfies Model;
