import type { XZ } from '../../../../core/data.ts';
import type { SiteBuilding } from '../types.ts';
import { cowls, roundOf } from './geo.ts';
import { along, toWorld, toward, type Kind, type Layout, type Opts } from './layout.ts';
import { coolingTower, towerDress } from './plant.ts';
import { C, fin } from './rig.ts';
import { duct } from './yard.ts';

type Near = Opts & { reach?: number };
const EAST = toward(1, 0), WEST = toward(-1, 0), SOUTH = toward(0, 1), NORTH = toward(0, -1);
const O: Near = { reach: 4, clear: true, gap: 0.6 };
const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const RED = 0x86433d, GALV = fin('steel', 0x8e9396, 0.28), ASPHALT = 0xd6d4d0;

type Spot = [kind: Kind, x: number, z: number, yaw: number, n?: number, tint?: number];
const all = (L: Layout, list: Spot[], o: Near = O) => { for (const [k, x, z, yaw, n, tint] of list) L.add(k, x, z, yaw, n, { ...o, tint }); };

const SITES: [string, (L: Layout, b: SiteBuilding) => void][] = [
  ['osm:way/143926573', abbott],
  ['osm:way/332345530', tankFarm],
  ['osm:way/559791917', oakChiller],
  ['osm:way/138260115', vetChiller],
  ['osm:way/138520022', northChiller],
  ['osm:way/332088964', plantShops],
  ['osm:way/563118942', wasteTransfer],
  ['osm:way/738041599', housingShops],
  ['osm:way/1355896485', railYard],
];
export const KNOWN = SITES.map(([id]) => id);

export function known(L: Layout) {
  for (const [id, f] of SITES) { const b = L.p.buildings.get(id); if (b) { L.site = id; f(L, b); } }
}

function ladderAt(L: Layout, x: number, z: number, yaw: number, top: number) {
  const g = L.p.ground(x + Math.sin(yaw), z + Math.cos(yaw));
  L.put('ladder', x, g, z, yaw, 1, 1, (R) => R.ladder(top - g), { roof: true });
}
function stairAt(L: Layout, x: number, z: number, yaw: number, top: number) {
  const g = L.p.ground(x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2), H = top - g, n = Math.max(2, Math.round(H / 2.6 / 2) * 2), rise = H / n, run = rise * 1.35, len = run + 2.4;
  const cx = x + Math.sin(yaw) * 1.6, cz = z + Math.cos(yaw) * 1.6;
  if (L.nearDoor(cx, cz, 2, true) || L.p.M.L.onRoad(cx, cz, 1.5)) return false;
  L.put('stairs', x, g, z, yaw, len, 2.6, (R) => {
    if (!R.lv) { R.box(R.big(GALV), 0, 0, 1.5, 0.3, H, 0.3); for (let i = 2; i <= n; i += 2) R.box(R.big(GALV), 0, i * rise - 0.2, 1.5, len, 0.2, 2.4, true); return; }
    for (const a of [-1, 1]) for (const c of [0.3, 2.7]) R.column((a * len) / 2, c, H, 0.2, GALV, 0.2);
    for (let i = 0; i < n; i++) {
      const back = i % 2 === 1, s = back ? -1 : 1, y = (i + 1) * rise;
      R.at((-s * run) / 2, i * rise, back ? 2.1 : 0.9, back ? Math.PI : 0).stair(run, rise, 1.05, GALV, C.yellow);
      R.deck((s * (run + 1.2)) / 2, y, i === n - 1 ? 1.3 : 1.5, 1.2, i === n - 1 ? 2.9 : 2.4, back ? 'wns' : 'ens', C.yellow, false);
    }
  }, { roof: true });
  L.p.box(cx, g - 0.5, cz, len, 3.5, 2.6, yaw);
  L.take(cx, cz, len, 2.8, yaw);
  return true;
}

function abbott(L: Layout) {
  L.rect(-1320, 282, -1288, 294); L.rect(-1316.5, 315, -1309.5, 360); L.rect(-1316, 358.5, -1265, 367); L.rect(-1333, 358, -1315, 367.5);
  L.rect(-1370, 445, -1290, 520);
  L.pave([[-1332, 240], [-1305, 240], [-1280, 290], [-1280, 354], [-1296, 378], [-1290, 444], [-1356, 446]], 'asphalt', ASPHALT);

  const gy = L.p.ground(-1292, 298);
  L.put('duct', -1287.6, gy, 298, 0, 9, 5, (R) => {
    duct(R, [[0.4, 6.2, 0], [-5.4, 6.2, 0], [-5.4, 2.2, 0]], 2.2, 2.2, fin('steel', 0x9da2a4, 0.28));
    R.revolve(R.big(C.grey), [-5.4, 1.9, 0], [0, 0, 1], [[0, -1.3], [1.8, -1.3], [1.8, 1.3], [0, 1.3]], 22);
    R.vessel(R.mid(C.blue), -5.4, 1.3, 2.9, 2.2, 0.75, 14, 0.1, false);
    R.box(R.mid(C.dark), -5.4, 0, 2.9, 1.4, 0.7, 2.2);
    R.box(R.mid(C.concrete), -5.4, -0.6, 1.2, 4.2, 0.9, 5.8);
    for (const s of [-1, 1]) R.column(-3.2, s * 1.3, 5.1, 0.22);
    R.box(R.mid(C.frame), -3.2, 4.9, 0, 0.24, 0.22, 2.8, true);
  }, { roof: true });
  L.p.box(-1293, gy - 0.5, 299.2, 4, 4, 5.6);
  L.take(-1293, 299.2, 4.2, 5.8, 0);

  const RK = { ...O, frame: GALV, h: 5.6 };
  L.rack([[-1283.2, 345], [-1294.5, 345], [-1294.5, 308], [-1321, 307.5]], { ...RK, w: 3.6, tiers: 2, loop: [1, 16], seed: 12 });
  all(L, [['baghouse', -1328, 344, along(0.1, -1)], ['silo', -1323, 331.5, 0, 1.9, RED], ['silo', -1331, 331.5, 0, 1.9, 0xb8b6ae]], { ...O, reach: 2 });
  L.add('guard', -1318.6, 340, WEST, 10, { reach: 2 });
  all(L, [['switchgear', -1328, 304, SOUTH, 5]], { ...O, reach: 0 });
  all(L, [['cage', -1290.4, 316, WEST, 4], ['pallets', -1290.4, 321.5, WEST, 3], ['spools', -1291, 336, WEST, 2], ['cage', -1290.6, 352, WEST, 2]], { ...O, reach: 2, gap: 0.2 });

  L.battery(-1324, 401, along(0, -1), 3, [[-1319.1, 377.5]], 'open', 0xb8b6ac);
  all(L, [['steam', -1310.5, 424, along(0, 1), 28]], { ...O, reach: 2 });
  all(L, [['pumps', -1330.5, 420, EAST, 3], ['bareTank', -1330.5, 429, 2, 2], ['bullet', -1326, 439.5, 0, 8]], { ...O, reach: 2 });
  all(L, [['container', -1336, 386, 0, 12.2, 0x8a8780], ['container', -1336, 389.6, 0, 12.2, 0x35526b], ['container', -1334, 398, WEST, 6.1, 0xb4b0a6], ['generator', -1298.5, 416, WEST, 7, 0xa8a392], ['rolloff', -1298.5, 425, WEST], ['pipestack', -1299.5, 433, WEST, 6], ['pallets', -1312, 386, EAST, 4]], { ...O, reach: 4 });
  all(L, [['mast', -1300, 407, WEST, 14], ['mast', -1304, 441, NORTH, 14], ['mast', -1336, 356, NORTH, 14], ['mast', -1330, 262, EAST, 14]], { ...O, reach: 6 });
  L.fence([[-1331, 238], [-1357, 444]]);
  L.fence([[-1291, 404], [-1297, 444]]);

  L.site = 'osm:way/293232407';
  for (const [id, z0, z1] of [['osm:way/293232407', 256.8, 269], ['osm:way/905834567', 279.5, 291.8]] as const) {
    const b = find(L, id);
    if (!b) continue;
    const fans = [-1197.3, -1185], south = z1 > 280;
    for (const x of fans) L.plumes.push({ x, y: b.baseY + 13.3, z: (z0 + z1) / 2, r: 3.6 });
    dress(L, b.baseY, -1193.2, (z0 + z1) / 2, z1 - z0, 10, south ? NORTH : SOUTH, fans, -1203.5, 13.5, true);
    ladderAt(L, -1179.6, (z0 + z1) / 2 + (south ? -3 : 3), EAST, b.baseY + 10.1);
  }
  L.pave(rect(-1212, 254, -1177.5, 296), 'concrete', 0xc8c6c0);
}

const find = (L: Layout, id: string) => L.p.buildings.get(id) ?? L.p.M.input.buildings.find((b) => b.id === id);

function dress(L: Layout, base: number, x: number, z: number, d: number, h: number, yaw: number, fans: number[], end: number, half: number, sink = false) {
  const c = Math.round(Math.cos(yaw)), far = end < x ? Math.max(...fans) + 1.5 : Math.min(...fans) - 1.5, span = Math.abs(end - far) + 2, cx = (end + far) / 2;
  L.put('tower', x, base, z, yaw, span, d, (R) => towerDress(R, d, h, fans.map((f) => (f - x) * c), (far - x) * c, (end - x) * c, half, sink), { roof: true });
  const cz = z + c * (d / 2 + 1.8);
  L.p.box(cx, base - 1, cz, span, 2.6, 1.4);
  L.take(cx, cz, span, 2.4, 0);
}

function tankFarm(L: Layout, b: SiteBuilding) {
  const fuels = ['osm:way/332345531', 'osm:way/332345529'].map((id) => L.p.buildings.get(id)).filter((q): q is SiteBuilding => !!q);
  for (const q of [b, ...fuels]) L.ignore(q.entrances);
  L.pave([[-1432, 1240], [-1412, 1240], [-1400, 1262], [-1384, 1266], [-1346, 1270], [-1346, 1322], [-1444, 1324], [-1436, 1262]], 'asphalt', ASPHALT);
  const pi = Math.PI;
  const out = pi - 0.2;
  const T = roundOf(b.polygon[0]) && L.shellTank(b, { f: fin('industry_tank', 0xc6c8c5, 0.28), stair: 0.25, outlet: out, gauge: out - 0.25, risers: [out + 0.3, out + 0.45] });
  if (T) {
    for (const [k, a] of [out, out + 0.075].entries()) {
      const e = L.nozzle(T, a, 3.5, 0.5, C.jacket, 1.2), x = -1436.5 + k * 1.6, z = 1257 + k * 1.8;
      L.pipeRun([e, [x, e[1]], [x, z], [-1428, z]], 0.5, 1.2, 1, C.jacket);
    }
    all(L, [['switchgear', -1408, 1252, EAST, 6], ['pumps', -1402, 1250, EAST, 3]], { ...O, reach: 4 });
  }
  if (fuels.length) {
    const B = rect(-1434, 1323.5, -1351.8, 1356.6), shells: { x: number; z: number; r: number }[] = [], stains: XZ[] = [];
    L.bund(B, 1.4, [[-1386, 1323.5], [-1351.8, 1341]]);
    L.stand('pumps', -1396, L.p.ground(-1396, 1314), 1314, SOUTH, 3);
    for (const f of fuels) {
      const c = roundOf(f.polygon[0]);
      if (!c) continue;
      const west = c.x < -1392, a = west ? -0.45 : pi + 0.45, hx = west ? -1398.5 : -1393.5;
      const t = L.shellTank(f, { f: fin('industry_tank', west ? 0xbdb4a0 : 0xb4bab8, west ? 0.55 : 0.4), stair: west ? pi - 1.3 : 2.3, dir: west ? -1 : 1, outlet: a, gauge: west ? a - 0.35 : a + 0.35, deluge: true })!;
      const e = L.nozzle(t, a, 3, 0.2), run = Math.abs(hx - e[0]) + (e[1] - 1323.5);
      shells.push(t); stains.push(e, [hx, e[1]], [hx, 1325.5]);
      L.pipeRun([e, [hx, e[1]], [hx, 1315.9]], 0.2, 0.9, 1, C.grey, ['open', 'open'], [run - 1.2, run + 1.4, 1.6]);
    }
    L.bed(B, shells, stains, [[-1391, 1344], [-1354.6, 1353.8], [-1431.3, 1326.2]]);
  }
  all(L, [['loadrack', -1380, 1296, 0], ['cage', -1404, 1313, SOUTH, 3]], { ...O, reach: 4 });
  L.fence([[-1432, 1241], [-1436, 1262], [-1446, 1322], [-1446, 1362], [-1392, 1362]]);
}

function oakChiller(L: Layout) {
  const banks: [string, number, number, number, number, number, number, number[], number][] = [
    ['osm:way/559791919', -1316.4, 640.3, 60, 12.8, 11.25, 15.6, [-1335.6, -1321, -1306.2, -1291.8], SOUTH],
    ['osm:way/559791918', -1314.5, 664.7, 58.2, 12.3, 11, 15.4, [-1334.6, -1320, -1305.6, -1291.4], NORTH],
  ];
  L.door({ at: [-1302.9, 671.3], yaw: Math.PI });
  L.door({ at: [-1316.5, 633.3], yaw: 0 });
  L.pave([[-1356, 628], [-1276, 628], [-1272, 640], [-1272, 688], [-1300, 688], [-1304, 684], [-1344, 684], [-1345, 676], [-1356, 676]], 'asphalt', ASPHALT);
  for (const [id, x, z, len, d, h, top, fans, yaw] of banks) {
    const b = find(L, id);
    if (!b) continue;
    for (const f of fans) L.plumes.push({ x: f, y: b.baseY + top, z, r: 4 });
    dress(L, b.baseY, x, z, d, h, yaw, fans, -1272.3, len / 2);
    if (!stairAt(L, x - len / 2, z, WEST, b.baseY + h)) ladderAt(L, x - len / 2, z - 3, WEST, b.baseY + h);
  }
  all(L, [['bareTank', -1282, 680, 0, 1.8], ['pumps', -1314, 678.5, SOUTH, 4], ['switchgear', -1325, 678, SOUTH, 5], ['cage', -1322, 628.5, NORTH, 3]], { ...O, reach: 2 });
  L.fence([[-1278, 629], [-1354, 629], [-1354, 674]]);
}

function vetChiller(L: Layout, b: SiteBuilding) {
  cowls(L, b);
  const size = 8, lift = 2.6, x0 = 448, z0 = 1641.5;
  if (b.roof?.shape === 'flat' && !b.parts?.length) {
    const y = b.baseY + b.height;
    L.put('roofcooling', x0, y, z0, 0, 16, 8, (R) => coolingTower(R, 2, size, lift), { roof: true, ao: 0 });
    for (const i of [-1, 1]) { const [x, z] = toWorld(x0, z0, 0, (i * size) / 2, 0); L.plumes.push({ x, y: y + lift + 0.9 + size * 1.27, z, r: 2.4 }); }
  }
  ladderAt(L, 425.7, 1636, WEST, b.baseY + b.height + 0.7);
}

function northChiller(L: Layout, b: SiteBuilding) {
  cowls(L, b);
  const bank = b.parts?.find((q) => q.minHeight > 5 && q.polygon[0].length === 4);
  if (bank?.roof?.shape === 'flat' && b.parts!.every((q) => q.minHeight > 5 || q.height === bank.minHeight)) {
    const y = b.baseY + bank.minHeight, top = bank.height - bank.minHeight;
    L.put('roofpipes', 65.6, y, -845, 0, 2, 8, (R) => {
      for (let i = -1; i <= 1; i++) {
        const z = i * 2.2, h = 1.6;
        R.pipe(R.big(C.jacket), [[-0.7, 3.2 - bank.minHeight, z], [-0.7, h, z], [5.2, h, z]], 0.38, 14, 0.7);
        R.bands([[0.2, h, z], [4.5, h, z]], 0.38);
        R.bands([[-0.7, 3.8 - bank.minHeight, z], [-0.7, 0.6, z]], 0.38);
        R.valve([2.6, h, z], [1, 0, 0], 0.36);
        R.box(R.mid(C.frame), -0.5, -2, z, 1, 0.14, 1, true);
      }
      const m = 3.2 - bank.minHeight;
      R.pipe(R.big(C.jacket), [[0.3, m, -2.6], [-0.7, m, -2.6], [-0.7, m, 2.6], [0.3, m, 2.6]], 0.45, 14, 0.4);
      for (const x of [1.2, 4]) R.box(R.mid(C.frame), x, 0, 0, 0.2, 1.25, 5.6, true);
      duct(R, [[5.2, top * 0.5, 4], [3.2, top * 0.5, 4], [3.2, -0.2, 4]], 1.4, 1.2);
      R.at(4.9, 0, -4, WEST).ladder(top);
    }, { roof: true, ao: 0 });
  }
}

function plantShops(L: Layout) {
  L.reserve(-1374, 839, -1340, 853);
  const o: Opts = { parking: true, clear: true, gap: 0.2 }, side = toward(1, 0.127);
  L.cluster([
    ['lumber', -1360.6, 841.7, 0.02, 7],
    ['cage', -1367.4, 841.3, SOUTH, 3.5],
    ['pallets', -1369.0, 843.6, 0.12, 2],
    ['empties', -1365.1, 844.3, -0.35, 2],
    ['pipestack', -1360.2, 845.0, 0.07, 4.6],
    ['cage', -1361.4, 849.0, side, 2.6],
    ['spools', -1358.6, 849.0, side + 0.5, 2],
    ['pallets', -1355.0, 847.8, 0.55, 2],
    ['empties', -1355.0, 844.4, 1.2, 1],
    ['rolloff', -1350.8, 842.6, 0.08],
    ['pallets', -1346.2, 841.6, -0.08, 2],
    ['spools', -1346.6, 844.4, -0.45, 1],
    ['empties', -1343.2, 842.0, 0.4, 1],
    ['pallets', -1350.4, 845.6, 0.3, 2],
  ], o);
  L.reserve(-1350, 884, -1340, 899);
  L.add('bays', -1344.3, 891.5, WEST, 2, { ...o, reach: 2 });
}

function wasteTransfer(L: Layout) {
  L.pave([[-1438, 1400], [-1430, 1386], [-1414, 1386], [-1414, 1412], [-1430, 1412]], 'concrete', 0xd2d0ca);
  all(L, [1391.5, 1395.5, 1399.5, 1403.5].map((z): Spot => ['rolloff', -1421, z, SOUTH]).concat([['cage', -1430, 1396, EAST, 3], ['empties', -1430, 1402, WEST, 3]]), { ...O, reach: 0, gap: 0.3 });
}

function housingShops(L: Layout) {
  L.reserve(1155, 1871, 1170, 1903);
  all(L, [['container', 1165, 1879, WEST, 12.2, 0x7d3d32], ['pipestack', 1160.5, 1876, WEST, 6], ['spools', 1161, 1884, WEST, 2], ['rolloff', 1165.5, 1890, WEST], ['rolloff', 1161, 1890.5, WEST], ['pallets', 1166, 1898, WEST, 4], ['empties', 1163, 1898, WEST, 4], ['cage', 1160.5, 1897, WEST, 3],
    ['bays', 1160, 1957, NORTH, 2]], { parking: true, clear: true, reach: 2, gap: 0.4 });
}

function railYard(L: Layout) {
  L.site = 'osm:way/238267991';
  all(L, [['container', -89.5, -1299.5, SOUTH, 6.1], ['conveyor', -110, -1295.5, along(1, 0.25), 12], ['bays', -91, -1289, WEST, 2]], { ...O, reach: 4, gap: 0.3 });
  L.fence([[-126, -1291.5], [-84, -1278]]);
  L.site = 'osm:way/238267992';
  all(L, [['pipestack', -203.5, -1352, along(0.6, -0.8), 6], ['spools', -204, -1342, EAST, 2], ['pallets', -204, -1335, EAST, 3], ['empties', -204, -1329, EAST, 2]], { ...O, reach: 2, gap: 0.2 });
}
