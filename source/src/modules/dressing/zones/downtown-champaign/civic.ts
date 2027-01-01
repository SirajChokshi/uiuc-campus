import { inPolygon, yawFromDir } from '../../../../core/geo.ts';
import type { Kit } from '../../kit.ts';
import { BANNER, MAP_BOARD } from './art.ts';
import { curbedBed } from './common.ts';
import { basket, bench, BLOOMS, brickPlanter, bush, conifer, flowers, grass, LIME, SOIL, STONE, STONE_DARK, BRICK } from './pieces.ts';
import { Frame, type Planner } from './place.ts';
import { banner, monument, totem } from './works.ts';

type Pole = { kind: string; x: number; y: number; z: number };

function poles(P: Planner, x: number, z: number, r: number): Pole[] {
  if (P.s.services.world) return P.s.props(x, z, r, /^(post_)?lamp$/);
  return P.s.ctx.data.props.filter((p) => p.kind === 'lamp' && p.at && Math.hypot(p.at[0] - x, p.at[1] - z) < r && !p.tags?.signal_pole)
    .map((p) => ({ kind: p.tags?.lamp_mount === 'globe' ? 'post_lamp' : 'lamp', x: p.at[0], y: P.s.ground(...p.at), z: p.at[1] }));
}
const built = (P: Planner, x: number, z: number) => P.s.ctx.geo.buildingsNear(x, z, 0.5).some((b) => inPolygon(b.polygon, x, z));

export function lampDressing(P: Planner) {
  const used = new Set<string>();
  const hang = (x: number, z: number, kind: 'banner' | 'basket', n = 1, r = 16) => {
    const want = kind === 'banner' ? 'lamp' : 'post_lamp';
    const cands = poles(P, x, z, r).filter((p) => p.kind === want && !used.has(`${p.x},${p.z}`)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    let got = 0;
    for (const p of cands) {
      const hit = P.s.road(p.x, p.z, 14);
      let dx: number, dz: number;
      if (kind === 'banner') {
        if (!hit || hit.dist < 0.1) continue;
        dx = (hit.x - p.x) / hit.dist; dz = (hit.z - p.z) / hit.dist;
        if (P.s.trees(p.x, p.z, 3.5).length) continue;
      } else {
        const opts: [number, number][] = hit && hit.dist > 0.1 ? [[-(hit.z - p.z) / hit.dist, (hit.x - p.x) / hit.dist]] : [[1, 0], [0, 1]];
        const free = [...opts, ...opts.map(([a, b]): [number, number] => [-a, -b])].find(([a, b]) => !built(P, p.x + a * 1.2, p.z + b * 1.2));
        if (!free) continue;
        [dx, dz] = free;
      }
      used.add(`${p.x},${p.z}`);
      const hue = got % 2 ? 0xe0649a : 0xc8283a;
      const draw = kind === 'banner' ? (k: Kit) => banner(k, BANNER, 5.1, 0.85, 1.7) : (k: Kit) => basket(k, 2.3, hue);
      P.s.put({ kind, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-dz, dx), footing: 'overhead', r: 0.3, minor: kind === 'basket', draw });
      if (++got >= n) break;
    }
  };
  for (const [x, z, n] of [[-1388, -1212, 2], [-1394, -1160, 1], [-1394, -1090, 2], [-1390, -1040, 1], [-1270, -1100, 2], [-1230, -1022, 1], [-1287, -986, 1]]) hang(x, z, 'banner', n);
  for (const [x, z, n] of [[-1383, -1173, 1], [-1365, -1098, 3], [-1375, -1219, 2], [-1385, -1055, 1], [-1260, -1060, 1], [-1295, -1040, 1], [-1255, -995, 2], [-1268, -1010, 1]]) hang(x, z, 'basket', n);
}

export function roundabout(P: Planner) {
  const R = 4.6;
  P.put('roundabout-planter', new Frame(-1124.3, -1107.6, 0), R * 2, R * 2, (k) => {
    const T = Math.PI * 2, n = (c: number) => (k.near ? c : Math.ceil(c / 3));
    k.lathe(BRICK, 0, 0, 0, [[R, -0.6], [R, 0.45]], 48);
    k.lathe(STONE, 0, 0, 0, [[R + 0.06, 0.45], [R + 0.06, 0.56], [R + 0.03, 0.6], [R - 0.3, 0.6], [R - 0.3, 0.45]], 48);
    k.lathe(STONE_DARK, 0, 0, 0, [[R + 0.05, -0.6], [R + 0.05, 0.12], [R, 0.14]], 48);
    k.lathe(SOIL, 0, 0, 0, [[R - 0.28, 0.5], [2.2, 0.62]], 32);
    k.lathe(BRICK, 0, 0, 0, [[2.3, 0.55], [2.3, 1.0]], 32);
    k.lathe(STONE, 0, 0, 0, [[2.36, 1.0], [2.36, 1.12], [2.0, 1.12], [2.0, 1.0]], 32);
    k.lathe(SOIL, 0, 0, 0, [[2.02, 1.05], [0, 1.2]], 24);
    for (let i = 0, m = n(18); i < m; i++) { const a = (i / m) * T; flowers(k, Math.cos(a) * 3.85, 0.5, Math.sin(a) * 3.85, 0.42, BLOOMS[[0, 4, 2][Math.floor((i / m) * 6) % 3]]); }
    for (let i = 0, m = n(12); i < m; i++) { const a = (i / m) * T + 0.1; grass(k, Math.cos(a) * 3.0, 0.56, Math.sin(a) * 3.0, 1.0 + 0.2 * Math.sin(i * 1.7), i % 2 ? { spike: BLOOMS[3], spikes: 10 } : { color: 0x5a8a3c }); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * T, x = Math.cos(a) * 1.4, z = Math.sin(a) * 1.4; if (i % 2) grass(k, x, 1.08, z, 1.2, { spread: 0.35, color: 0x5f8c62 }); else bush(k, x, 1.08, z, 0.55, 0.5); }
    conifer(k, 0, 1.1, 0, 3.6, 0.95);
  }, { r: 1, collide: [{ w: R * 2, h: 0.8, round: true }], clear: { road: 0 } });
}

export function gateway(P: Planner) {
  const F = new Frame(-1158, -993, yawFromDir(0.55, 1));
  const sign = P.put('monument', F, 3.6, 0.9, (k) => monument(k, 'DOWNTOWN', 'CHAMPAIGN'), { seek: 4, h: 1.8, lane: 1.2 });
  if (sign) {
    const G = new Frame(sign.x, sign.z, sign.yaw);
    curbedBed(P, [G.at(4.2, 0.6), G.at(2.5, -0.9), G.at(0, -1.3), G.at(-2.5, -0.9), G.at(-4.2, 0.6)], 0.9, { h: 0.28, tone: 0, wall: LIME });
    for (const s of [-1, 1]) P.put('conifer', G.sub(s * 2.6, 1.3), 0.7, 0.7, (k) => conifer(k, 0, -0.05, 0, 2.6, 0.6), { seek: 1, h: 1.5 });
  }
}

export function parkAvenue(P: Planner) {
  for (const [x, mix] of [[-1415.5, 'bloom'], [-1425.5, 'cottage'], [-1430.5, 'bloom']] as const)
    P.put('planter', new Frame(x, -1079.7, Math.PI), 2.8, 1.1, (k) => brickPlanter(k, 2.8, 1.1, 0.6, mix, Math.round(-x) % 3), { seek: 2, h: 0.6 });
  P.put('bench', new Frame(-1420.5, -1075.5, 0), 1.8, 0.65, (k) => bench(k), { seek: 4, h: 0.6 });
  P.put('totem', Frame.facing(-1404.5, -1079.8, -1395, -1088), 1.15, 0.45, (k) => totem(k, MAP_BOARD), { seek: 3, h: 2.5, lane: 0.8 });
}
