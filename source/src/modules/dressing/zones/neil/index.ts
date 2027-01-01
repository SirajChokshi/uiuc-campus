import { boundsOf, centroid } from '../../../../core/geo.ts';
import type { Kit, P2, Surf, V3 } from '../../kit.ts';
import type { Collider, Content, Lamp } from '../../site.ts';
import { Ground, ROCK, face, hash, turns, type Drift } from './ground.ts';
import { BRICK, TAN_BRICK, mast, parkSign, pier, urn } from './pieces.ts';
import { RED_MULCH, boulder, plant, type Plant, type Trim } from './plants.ts';
import { blades, gateway, mound, ring, seatGarden, sow, totem } from './sets.ts';

type Q = [Plant, number];
const row = (p: Plant, h: number, every: number, at = 0, phase = 0): Drift => ({ p, h, every, at, phase });
const clumps = (a: Q, b: Q, c: Q, len = 3, every = 0.85, at = -0.45): Drift[] => [a, b, c].map(([p, h], i) => ({ p, h, every, at, group: [len, len * 2, len * i] }));
const FLOSS: Q = ['floss', 0.52], CONE: Q = ['cone', 0.66], BLUE: Q = ['blue', 0.68], REED: Q = ['reed', 1.45], FOUNTAIN: Q = ['fountain', 0.9];
const LOT: Drift[] = [...turns(FOUNTAIN, ['blue', 0.85], 0.25, 4, 0.85, 1.6), row('yew', 0.85, 11.2, 0.2, 4.8), row('spirea', 0.85, 11.2, 0.15, 10.4), { ...row('floss', 0.5, 0.7, -0.55), group: [2.8, 8.4, 9] }];
const RED: Drift[] = [...turns(FOUNTAIN, BLUE, 0.15, 3.2, 0.85, 1.8), row('box', 0.7, 5, 0.1, 4.1), row('floss', 0.5, 5, -0.3, 4.9)];
const COLOR: Drift[] = [...turns(REED, ['fountain', 1.05], 0.45, 3.5, 0.62), row('spirea', 0.85, 7, 0.4, 3.5), ...clumps(FLOSS, CONE, BLUE, 3.5)];
const GRASS: Drift[] = [...turns(['reed', 1.55], ['fountain', 1.0], 0.25, 5, 0.7), row('blue', 0.7, 1.0, -0.5)];
const ROUND: Drift[] = [row('box', 0.8, 1.8, 0.25), ...turns(FLOSS, BLUE, -0.55, 3.6, 0.7)];
const BORDER = clumps(FLOSS, BLUE, CONE, 3, 0.7, 0);
const hedge = (h: number): Drift[] => [row('hedge', h, h * 1.5, 0.15), ...turns(FLOSS, BLUE, -0.65, 3, 0.7, 1.5)];
const FLOWERS: Drift[] = [...turns(REED, ['box', 0.6], 0.5, 3, 1.0), row('spirea', 0.9, 6, 0.5, 3), ...turns(CONE, FLOSS, 0, 3, 0.65), ...turns(FLOSS, BLUE, -0.55, 4, 0.62)];

const SIDE: Trim = { cone: 'floss' }, OPEN: Trim = { cone: 'floss', spirea: 'fountain', box: 'fountain', yew: 'fountain' }, CLIPPED: Trim = { cone: 'floss', spirea: 'box', reed: 'fountain' };

const glow = (...at: V3[]): Lamp[] => at.map((p) => ({ at: p, color: 0xffc887, power: 2.2, range: 9 }));
const box = (w: number, h: number, d: number, x = 0, z = 0): Collider => ({ w, h, d, x, z });
const disc = (r: number, h: number): Collider => ({ w: r * 2, h, round: true });
const capPier = (body: Surf, up = 0.3) => (k: Kit, x: number, h: number) => pier(k, x, 0, 0, 0.6, h + up, body);

function garden(g: Ground, [x, z]: P2, to: P2, r: number, body: Surf, reach = 5) {
  const collide = Array.from({ length: 11 }, (_, i): Collider => { const a = Math.PI * (0.15 + 0.07 * i); return box(r * 0.24, 0.7, 0.6, Math.cos(a) * r, r * 0.55 - Math.sin(a) * r * 0.75 + 0.1); });
  collide.push(box(1.1, 1.5, 1.1, 0, r * 0.32 - 0.45));
  return g.piece({ kind: 'garden', x, z, yaw: face(...to), size: [r * 1.02, r * 0.45 + 0.9], off: 0.75 + r * 0.1, collide, lamps: glow([0, 2, -0.5]) }, (k, G) => seatGarden(k, G, r, body), reach);
}
function gate(g: Ground, [x, z]: P2, to: P2, text: string, body: Surf = BRICK) {
  return g.piece({ kind: 'gateway', x, z, yaw: face(...to), size: [4.2, 2.3], off: -0.5, collide: [box(5.2, 2.5, 0.9, 0, 0.3), box(1.5, 1, 1.2, 3.3, -0.15), box(1.5, 1, 1.2, -3.3, -0.15)], lamps: glow([0, 2.6, -1.6]) }, (k, G) => gateway(k, G, text, body), 6);
}
function wayfind(g: Ground, [x, z]: P2, to: P2, head: string, bands: string[], rear: string[]) {
  return g.piece({ kind: 'wayfinding', x, z, yaw: face(...to), size: [1.7, 1.3], collide: [box(1.6, 3.5, 0.7)], lamps: [{ at: [0, 2.8, -1.2], power: 1.2, range: 5 }] }, (k, G) => totem(k, G, head, bands, rear), 5);
}
function island(g: Ground, [x, z]: P2, r = 2, tree = 4.6) {
  return g.piece({ kind: 'island', x, z, r: r * 0.95, collide: tree ? [disc(0.2, 2.5)] : [disc(0.6, 0.6)] }, (k, G) => {
    const S = mound(k, r, r, G, { h: 0.14, wobble: 0.12 });
    if (tree) plant(k, 'tree', 0, S(0, 0), 0, tree);
    else for (const [bx, bz, f] of [[-0.1, 0.05, 0.36], [0.36, 0.28, 0.17], [-0.35, -0.32, 0.12]]) boulder(k, ROCK, bx * r, S(bx * r, bz * r) - 0.08, bz * r, r * f, 0.62);
    const a0 = k.rng() * 6, sweep: Q[] = [['fountain', 0.75], ['reed', 1.2], ['fountain', 0.8], ['reed', 1.3], ['reed', 1.1], ['yew', 0.7], ['blue', 0.7]];
    sweep.forEach(([p, h], i) => { const a = a0 + i * 0.48, d = r * (0.4 + (i % 2) * 0.13); sow(k, S, p, Math.cos(a) * d, Math.sin(a) * d, h); });
    ring(k, S, r * 0.5, r * 0.5, [CONE, FLOSS], { gap: 0.55, run: 3, arc: [a0 + 3.4, a0 + 6] });
    ring(k, S, r * 0.77, r * 0.77, [BLUE, FLOSS, BLUE, FLOSS], { gap: 0.58, run: 4, arc: [a0, a0 + 6.28] });
  }, 5);
}
function sign(g: Ground, [x, z]: P2, to: P2, text: string) {
  return g.piece({ kind: 'park-sign', x, z, yaw: face(...to), size: [1.8, 0.85], collide: [box(2.45, 2.1, 0.25)] }, (k, G) => {
    const S = mound(k, 2, 1, G);
    parkSign(k, text);
    ring(k, S, 1.65, 0.7, [FLOSS, BLUE], { run: 3, gap: 0.6 });
  }, 8);
}
const arc = (c: P2, rx: number, rz: number, a0: number, a1: number, n = 8): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c[0] + Math.cos(a) * rx, c[1] + Math.sin(a) * rz]; });

function greenCorner(g: Ground) {
  wayfind(g, [-1373.3, -279], [-1, 0], 'CHAMPAIGN', ['← Downtown', '↑ Campus', 'Kirby Ave →'], ['← Kirby Ave', '↑ Neil St', 'Downtown →']);
  g.bed([[-1376, -265], [-1372, -265.5], [-1369.2, -269], [-1368.4, -276], [-1368.2, -285.5]], { w: 2.6, min: 1.4, seek: 1.2, edge: 'brick', raise: 0.5, mix: COLOR });
  island(g, [-1373.2, -271], 2, 0);
  g.bed([[-1346, -287], [-1346.2, -270]], { w: 1.8, min: 0.8, seek: 1.8, mix: LOT });

  g.palette(CLIPPED);
  const red = { cover: RED_MULCH, edge: 'concrete' as const, w: 1.8, min: 0.9, seek: 1.2, mix: RED };
  island(g, [-1371.8, -312.8], 1.6, 0);
  g.bed([[-1368, -308.6], [-1322, -308.6]], red);
  g.bed([[-1376.3, -340], [-1376.3, -314]], red);

  g.bed([[-1416, -308.6], [-1405, -309.6], [-1401, -312.5], [-1399.4, -318], [-1399.4, -342]], { w: 1.6, min: 0.75, seek: 1.6, mix: [...turns(['box', 0.6], FOUNTAIN, 0.15, 3, 1), ...BORDER.map((d) => ({ ...d, at: -0.55 }))] });

  island(g, [-1403.5, -279.5], 1.5, 0);
  g.bed([[-1462, -283.6], [-1406, -283.6]], { w: 2.4, seek: 1.5, mix: LOT });
  g.barrier([[-1516.5, -263], [-1516.5, -277.5], [-1511.5, -282.4], [-1474, -282.4]], { h: 1.25, style: 'fence' });
  g.bed([[-1509, -284], [-1474, -284]], { w: 1.8, seek: 1.5, mix: LOT });
  for (const x of [-1414.1, -1460.8, -1471.2, -1503.2]) g.bed([[x, -273.5], [x, -263]], { w: 1.8, min: 1, seek: 1.5, mix: [row('fountain', 0.8, 0.9, -0.3), row('blue', 0.7, 0.9, 0.4, 0.45)] });

  g.palette(OPEN);
  g.bed([[-1399.6, -387.5], [-1399.6, -410], [-1402, -413], [-1410, -414.5]], { w: 1.2, min: 0.6, seek: 1.2, mix: GRASS });
}

function springfield(g: Ground) {
  g.palette(null); g.walk = 7;
  gate(g, [-1407.1, -549.3], [1, -1], 'DOWNTOWN\nCHAMPAIGN');
  g.barrier([[-1401.8, -548], [-1401.8, -518]], { h: 1.2, style: 'screen', pier: capPier(BRICK) });
  g.barrier([[-1408, -553], [-1430, -553]], { h: 1.2, style: 'screen', pier: capPier(BRICK) });
  g.bed([[-1400.6, -550], [-1400.6, -518]], { w: 1.1, min: 0.55, seek: 2.5, mix: BORDER });
  g.bed([[-1430, -554], [-1408, -554]], { w: 1.1, min: 0.55, seek: 2.5, mix: BORDER });
  g.bed([[-1363.3, -538], [-1363.3, -544.9], [-1351.8, -544.9], [-1351.8, -524.3], [-1363.3, -524.3], [-1363.3, -531]], { w: 1.4, min: 0.8, seek: 0.8, mix: hedge(0.8) });
  g.palette(CLIPPED);
  g.bed([[-1401.6, -578], [-1401.6, -595]], { w: 1.5, min: 0.7, seek: 1.4, mix: ROUND });
  g.bed([[-1358.5, -577], [-1358.5, -594]], { w: 2.4, seek: 2.5, mix: COLOR });
  g.barrier([[-1591, -553], [-1591, -524]], { h: 1.3, style: 'fence' });
  g.bed([[-1589.3, -553], [-1589.3, -524]], { w: 1.6, mix: hedge(0.9) });
  g.walk = 5.5; g.palette(SIDE);
  g.bed(arc([-1564.5, -537.5], 17.8, 16.8, Math.PI * 0.95, Math.PI * 2.05, 14), { w: 2.2, seek: 1.5, mix: COLOR });
  island(g, [-1546, -553], 1.7, 0); island(g, [-1583, -553], 1.7, 0);
  g.walk = 12;
}

function eastGreen(g: Ground) {
  g.palette({ spirea: 'fountain', box: 'fountain', yew: 'fountain' });
  const mixes: Q[][] = [[FLOSS, CONE], [BLUE, FLOSS], [CONE, FOUNTAIN], [BLUE, ['fountain', 0.9]]];
  for (const a of g.s.ctx.data.areas) {
    if (a.kind !== 'garden' || !a.polygon?.[0] || !g.s.inside(a.polygon[0][0][0], a.polygon[0][0][1])) continue;
    const b = boundsOf(a.polygon[0]), [cx, cz] = centroid(a.polygon[0]);
    if (cz > -285 || cz < -315 || cx < -1260) continue;
    const trunks = g.s.trees(cx, cz, 6).map((t) => [t.x, t.z]);
    const L = b.maxX - b.minX, mix = mixes[Math.floor(hash(cx) * mixes.length)], n = Math.max(4, Math.floor((L - 0.5) / 0.6));
    g.put({ kind: 'planter', x: cx, z: cz, r: 0.8, footing: 'free', draw: (k) => {
      const cl = hash(cx * 1.7) * L * 0.5 - L * 0.25;
      for (let i = 0; i < n * 2; i += k.pick(1, 3)) {
        const x = (((i >> 1) + 0.5 + (i % 2) * 0.4) / n - 0.5) * (L - 0.9), z = (i % 2 ? 0.3 : -0.3) + (hash(i + cx) - 0.5) * 0.2, j = hash(i * 3 + cz);
        if (trunks.some(([tx, tz]) => Math.hypot(cx + x - tx, cz + z - tz) < 0.8)) continue;
        if (Math.abs(x - cl) < 0.8) { plant(k, 'reed', x, 0, z * 0.6, 1.3 + j * 0.35); continue; }
        const [p, h] = mix[(Math.floor(((i >> 1) / n) * 3) + (i % 2)) % 2];
        plant(k, p, x + (j - 0.5) * 0.15, 0, z, h * (0.95 + j * 0.25));
      }
    } });
  }
  g.barrier([[-1159, -289.2], [-1128, -289.6]], { h: 1.2, style: 'screen', body: TAN_BRICK, pier: capPier(TAN_BRICK), every: 3 });
  g.bed([[-1160, -290], [-1128, -290.2]], { w: 1, min: 0.5, seek: 1.5, mix: [...BORDER, row('fountain', 0.8, 3.5, 0.5)] });
  wayfind(g, [-1260, -311], [-1, 0], 'CAMPUSTOWN', ['↑ Main Quad', '↑ Sixth St'], ['↑ Downtown', '↑ Public Library']);
  g.bed([[-1257.4, -318], [-1257.6, -312.4]], { w: 2.6, min: 1.6, seek: 0.4, shortest: 4, mix: COLOR });
}

function stadium(g: Ground) {
  g.palette(SIDE);
  g.bed([[-1424, 460.5], [-1426, 476], [-1427, 485]], { w: 1.8, min: 0.7, seek: 1.6, mix: [...turns(REED, ['box', 0.65], 0.3, 3, 1), ...turns(FOUNTAIN, FLOSS, -0.5, 3, 0.75)] });
  g.bed([[-1472, 455.6], [-1424, 456]], { w: 1.4, min: 0.6, seek: 1, mix: turns(FOUNTAIN, FLOSS, 0, 4, 0.75) });
  island(g, [-1431, 482.5], 2, 4.4);
  g.bed([[-1433, 488.3], [-1470, 488.5]], { w: 2, seek: 1.5, mix: COLOR });
  g.bed([[-1432, 501], [-1433.5, 512], [-1435, 522], [-1438, 532], [-1464, 552]], { w: 2, seek: 2.5, mix: ROUND });
  g.bed([[-1437.5, 501], [-1437.5, 515]], { w: 1.6, mix: BORDER });
  sign(g, [-1407, 551], [-1, -0.7], 'MEMORIAL GARDEN');
  g.bed([[-1411, 557], [-1405, 555.5], [-1398, 554], [-1392, 551], [-1388, 547]], { w: 3.2, seek: 2, rocks: 5, mix: [...turns(['fountain', 1.25], ['reed', 1.6], 0.35, 4, 0.65), row('spirea', 1.0, 8, 0.2, 4), row('fountain', 1.0, 1.1, -0.05, 0.3), ...clumps(BLUE, FLOSS, CONE, 2.5, 0.65)] });
  g.bed([[-1414, 588], [-1415.5, 568], [-1412, 559]], { w: 2.2, seek: 2, mix: [...turns(['fountain', 1.1], REED, 0.4, 4, 0.7), ...turns(FLOSS, BLUE, -0.45, 3, 0.7)] });
  g.palette(OPEN);
  island(g, [-1446, 580], 2.2, 0);
  g.bed([[-1442.5, 584], [-1442, 596]], { w: 2.4, seek: 2, mix: LOT });
  g.bed([[-1470, 590], [-1450, 580]], { w: 2.2, seek: 2.5, mix: LOT });
}

function southEnd(g: Ground) {
  g.palette(null); g.walk = 4;
  g.piece({ kind: 'mast', x: -1468.8, z: 756.5, yaw: 0.3, r: 0.8, collide: [box(0.8, 4, 0.8)], lamps: [{ at: [0, 1.5, -1.2], power: 2, range: 14 }] }, (k) => mast(k), 5);
  for (const z of [756.8, 764.4]) g.piece({ kind: 'urn', x: -1465, z, r: 1.0, collide: [disc(0.45, 1.3)] }, (k, G) => {
    const S = mound(k, 1.15, 1.15, G);
    urn(k, 0, 0, 0, 1.2); ring(k, S, 0.82, 0.82, [FLOSS, BLUE], { gap: 0.5, run: 3 });
  }, 2);
  g.bed([[-1466.5, 744], [-1466.5, 758.5]], { w: 3.2, seek: 2.5, mix: FLOWERS, rocks: 6 });
  g.bed([[-1467, 763], [-1466, 775]], { w: 3.2, seek: 2.5, mix: FLOWERS, rocks: 6 });
  g.walk = 12;
  gate(g, [-1507, 1023], [0.8, 0.6], 'CHAMPAIGN', TAN_BRICK);
  g.piece({ kind: 'sculpture', x: -1499, z: 1009, r: 2.4, collide: [disc(2.2, 0.4), disc(1.1, 4)], lamps: [{ at: [0, 1.3, -1.8], power: 2.2, range: 8 }] }, (k, G) => blades(k, G), 6);
  garden(g, [-1498.75, 996], [1, 0.15], 3.4, TAN_BRICK, 5);
  g.bed([[-1497, 984], [-1497.3, 992]], { w: 2.4, seek: 2.5, mix: COLOR });
  g.bed([[-1497.5, 1000], [-1497.8, 1005]], { w: 2.4, seek: 2.5, mix: COLOR });
  g.bed([[-1503, 1010], [-1504, 1015], [-1509, 1019]], { w: 2.6, seek: 3, mix: [...turns(REED, FOUNTAIN, 0.3, 4, 0.7), ...clumps(BLUE, CONE, FLOSS)] });
  g.bed([[-1512, 1027.5], [-1540, 1028.5]], { w: 2.2, seek: 2.5, mix: COLOR });
  g.palette(CLIPPED);
  g.bed([[-1484, 925], [-1484.5, 934.5], [-1518, 935]], { w: 1.8, seek: 1.8, mix: ROUND });
  g.bed([[-1465, 1012], [-1465, 1028], [-1458, 1032]], { w: 2, seek: 2.5, mix: LOT });
}

export default {
  views: [
    { name: 'neil-green', eye: [-1380, 1.7, -285], at: [-1371, 1.4, -277] },
    { name: 'springfield', eye: [-1398, 1.7, -556.5], at: [-1408, 1.6, -548] },
    { name: 'east-green', eye: [-1168, 1.7, -293], at: [-1145, 1.4, -289] },
    { name: 'stadium', eye: [-1418, 1.7, 494], at: [-1425, 1.6, 476] },
    { name: 'kirby-night', eye: [-1501, 1.7, 1029], at: [-1507, 1.6, 1023], time: 21 },
  ],
  plan(s) {
    const g = new Ground(s);
    greenCorner(g); springfield(g); eastGreen(g); stadium(g); southEnd(g);
    sign(g, [-1371, 292], [-1, 0.25], 'McCOLLUM PARK');
  },
} satisfies Content;
