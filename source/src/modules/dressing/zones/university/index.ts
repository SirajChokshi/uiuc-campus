import type { XZ } from '../../../../core/data.ts';
import type { Kit, Picture } from '../../kit.ts';
import type { Content, Site } from '../../site.ts';
import { campusBanner, crestMural, rockMural, townBanner } from './art.ts';
import { BRICK_WARM, CAMPUS, DOWNTOWN, PRAIRIE, URBANA, bed, chainRun, festoon, grass, lightPost, perennial, trough, type BedStyle, type Palette } from './parts.ts';
import { arbor, benchPad, bikeRow, fins, gardenFence, gateway, lounge, marker, monument, nook, outcrop, poleBanner, promenade, rings, screenBay, standard, treeSeat, wallBed, wayfinder, type Piece } from './pieces.ts';
import { Plan, facing } from './place.ts';

const N = 0, E = -Math.PI / 2, S = Math.PI, W = Math.PI / 2;

const block = (w: number, d: number, h: number, draw: (k: Kit) => void): Piece => ({ w, d, collide: [{ w, d, h }], draw });
const patch = (w: number, d: number, pal: Palette, style: BedStyle, tree?: number): Piece =>
  ({ w, d, collide: tree ? [{ w: 0.4, d: 0.4, x: -w * 0.2, h: 2 }] : [], draw: (k) => bed(k, w, d, pal, style, { rock: style === 'prairie', tree }) });
const tub = (w: number, pal: Palette, d = 0.9) => block(w, d, 0.8, (k) => trough(k, w, d, 0.55, pal, 'mixed'));
const chain = (len: number) => block(len + 0.3, 0.4, 0.9, (k) => chainRun(k, len, Math.round(len / 1.8) + 1));

function banners(P: Plan, x: number, z: number, r: number, art: Picture, max: number, tallOnly = false) {
  const list = P.lamps(x, z, r).filter((l) => !tallOnly || l.tall).slice(0, P.low ? Math.ceil(max / 2) : max);
  for (const { p, yaw, tall } of list) P.s.put({ kind: 'banner', x: p.x, y: p.y, z: p.z, yaw, r: 0.3, footing: 'overhead', minor: true, draw: (k) => poleBanner(k, art, tall ? 3.3 : 2.3, tall ? 1.8 : 1.25) });
}

function canopy(P: Plan, x: number, z: number, w: number, d: number) {
  const h = 3.5, pts: XZ[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  for (const [a, b] of pts) {
    const why = P.s.blocked(x + a, z + b, 0.2, 'solid', { prop: 0.1 });
    if (why) { P.s.refused.push({ kind: 'canopy', x: x + a, z: z + b, why }); return; }
  }
  const y = P.s.ground(x, z), lift = pts.map(([a, b]) => P.s.ground(x + a, z + b) - y);
  P.s.put({
    kind: 'canopy', x, y, z, r: 0.5, footing: 'free', lamps: [{ at: [0, h - 0.5, 0], power: 6, range: 10 }],
    collide: pts.map(([a, b]) => ({ x: a, z: b, w: 0.25, d: 0.25, h: 2 })),
    draw(k) {
      const top = pts.map(([a, b]): [number, number, number] => [a, h, b]);
      pts.forEach(([a, b], i) => { lightPost(k, a, b, h - lift[i], lift[i]); festoon(k, top[i], top[(i + 1) % 4], 0.35); });
      festoon(k, top[0], top[2], 0.55); festoon(k, top[1], top[3], 0.55);
    },
  });
}

function wright(P: Plan) {
  P.put(gateway(7, CAMPUS), -135, -946.3, W, { kind: 'gateway', reach: 5 });
  P.put(wayfinder('WRIGHT STREET', 'Beckman Institute\nGrainger Library\nBardeen Quad\nIllini Union'), -138.3, -935, N, { kind: 'wayfinder', minor: true, reach: 4, slide: 'z' });
  P.verge([-139.5, -940.5], [-139.5, -908], 1.6, CAMPUS, 'formal', { every: 4 });

  P.put(nook(3.2, CAMPUS, BRICK_WARM), -101, -930.5, S, { kind: 'nook', reach: 6 });
  P.put(wallBed(5, CAMPUS, BRICK_WARM), -112, -913, N, { kind: 'wallbed', reach: 6, extra: true, minor: true });

  for (const x of [-106, -60, 37]) P.put(wallBed(4, CAMPUS, BRICK_WARM), x, -972.4, S, { kind: 'wallbed', reach: 6, slide: 'x', minor: true });
  for (const x of [-84, -24, 56]) P.put(benchPad(CAMPUS), x, -964.6, N, { kind: 'bench', reach: 8, extra: x === 56, minor: true });
  P.put(monument('Beckman Institute', 'ADVANCED SCIENCE AND TECHNOLOGY', CAMPUS, { mark: true }), -2, -963, N, { kind: 'monument', reach: 10 });
  banners(P, -60, -960, 90, campusBanner, 8);

  P.put(patch(7, 3, URBANA, 'mixed', 0x4a7030), -127, -1003.5, S, { kind: 'patch', reach: 5, minor: true });
  P.put(bikeRow(4, false, 0xe84a27), -128, -1011, facing(-1, 0.3), { kind: 'bikes', minor: true, reach: 6, extra: true });
  P.run([-165, -905], [-165, -891], 2.8, (l) => gardenFence(l, DOWNTOWN, 1.25), { kind: 'fence', door: 0.9 });
}

function mathews(P: Plan) {
  [[45, -1006.5], [76, -1004], [102, -1004.8]].forEach(([x, z], i) => P.put({ w: 5, d: 1.4, draw(k) {
    for (let j = 0; j < 7; j++) grass(k, -2.2 + j * 0.73, 0, 0.1 + (j % 2) * 0.4, 0.9 + ((j + i) % 3) * 0.2, PRAIRIE.grass);
    for (let j = 0; j < 5; j++) perennial(k, -2 + j, 0, -0.5, 0.55, PRAIRIE.bloom[(i + (j >> 1)) % 3]);
  } }, x, z, S, { kind: 'grasses', reach: 3, on: /mulch/, extra: true, minor: true }));
  P.put(nook(3.2, CAMPUS), 112, -961.5, N, { kind: 'nook', reach: 10 });
  P.put(wayfinder('MATHEWS AVENUE', 'Beckman Institute\nNorth Campus Garage\nBardeen Quad\nMain Quad'), 109, -964.5, N, { kind: 'wayfinder', minor: true, reach: 8 });
  P.put(bikeRow(5, true), 114.5, -952, E, { kind: 'bikes', minor: true, reach: 8 });
  P.verge([119.5, -958], [119.5, -940], 1.6, CAMPUS, 'formal', { every: 3 });
}

function goodwin(P: Plan) {
  P.put(marker(CAMPUS), 287.6, -971, N, { kind: 'marker', reach: 4, path: 0 });
  P.put(marker(CAMPUS), 252.6, -968.5, N, { kind: 'marker', reach: 6, door: 1.5 });
  P.put(wayfinder('GOODWIN AVENUE', 'North Campus Garage\nDigital Computer Lab\nSpringfield Avenue\nKrannert Center'), 258.8, -969, facing(0.5, -1), { kind: 'wayfinder', minor: true, reach: 5 });
  P.verge([255.5, -969], [255.7, -932], 2, CAMPUS, 'formal');
  P.verge([244, -971], [180, -970.3], 1.6, CAMPUS, 'mixed', { every: 4, inset: 0.4 });
  P.run([287.3, -941], [287.6, -969.5], 4.75, (l, i, end) => screenBay(l, CAMPUS, end, i), { kind: 'screen' });
  P.put(patch(3.5, 1.6, URBANA, 'mixed', 0x56803a), 253, -1007, facing(1, 0.8), { kind: 'patch', reach: 6, path: 0 });
  P.put(patch(3, 1.4, URBANA, 'mixed'), 283, -1004.5, facing(-0.6, 1), { kind: 'patch', reach: 4, path: 0 });
  banners(P, 260, -970, 130, campusBanner, 6);
}

function lincoln(P: Plan) {
  P.put(lounge(7.5, 4.2, URBANA, 0xc8324a), 699, -975, N, { kind: 'lounge', reach: 8 });
  P.put(rings(0xd8452a), 690, -974, facing(-1, -1), { kind: 'art', reach: 14 });
  P.put(bikeRow(3, false), 684.3, -963, W, { kind: 'bikes', minor: true, reach: 4 });
  P.put(patch(4.5, 2, URBANA, 'mixed', 0x44702e), 707, -974, N, { kind: 'patch', reach: 6 });
  P.verge([613, -980], [640, -976], 1.3, CAMPUS, 'hedge', { tall: 0.8, seg: 2.5 });
  P.put(standard(campusBanner, CAMPUS), 628, -981.5, E, { kind: 'standard', reach: 8, road: 0.25, path: 0 });
  banners(P, 660, -975, 70, campusBanner, 4);
}

function fourth(P: Plan) {
  const [tree] = P.s.trees(-538.8, -997.4, 1.5);
  P.put(treeSeat(1.4, DOWNTOWN), tree?.x ?? -538.8, tree?.z ?? -997.4, N, { kind: 'treeseat', around: true, path: 0 });
  P.put(promenade(7, DOWNTOWN), -532.6, -997.6, S, { kind: 'promenade', reach: 3, path: 0 });
  P.put(bikeRow(3, true), -542.5, -1004, facing(-1, 0.45), { kind: 'bikes', minor: true, reach: 5, path: 0 });
  P.verge([-541, -994.8], [-522, -994.8], 1.4, DOWNTOWN, 'mixed', { seg: 2.5, every: 2 });
  P.verge([-519, -994.8], [-504, -994.8], 1, { ...DOWNTOWN, bloom: [0xc23b4a, 0xe07a8a, 0xf0d8c8] }, 'mixed', { tall: 0.8 });
  P.put(tub(3, DOWNTOWN), -524, -968.8, N, { kind: 'tub', reach: 6, slide: 'x', minor: true });
  P.put(tub(3, DOWNTOWN), -498, -968.8, N, { kind: 'tub', reach: 6, slide: 'x', extra: true, minor: true });
  P.verge([-527, -972], [-490, -972.2], 1.8, DOWNTOWN, 'mixed', { edge: true });
  P.verge([-602, -971.8], [-572, -971.8], 1.5, DOWNTOWN, 'hedge');
  banners(P, -540, -980, 130, townBanner, 6, true);
}

function mural(P: Plan) {
  const s = P.s, gym = s.building('osm:way/615234452'), wing = s.building('osm:way/615234453');
  if (!gym || !wing?.parts?.length) return;
  const low = wing.parts.reduce((a, b) => (b.height < a.height ? b : a)), wall = s.walls(gym, 10).find((w) => w.nx > 0.9);
  const front = s.walls({ ...wing, polygon: low.polygon }, 10).find((w) => w.nx > 0.9);
  if (!wall || !front || low.height > gym.height - 3) return;
  const lo = wing.baseY + low.height - gym.baseY - 0.4, H1 = Math.min(5.5, gym.height - lo), L1 = H1 * 2.56, zc = Math.max(...low.polygon[0].map((q) => q[1])) - L1 / 2 - 0.5;
  const [x, z] = wall.at((zc - wall.a[1]) / ((wall.b[1] - wall.a[1]) / wall.len), 0.06);
  s.put({ kind: 'mural', x, z, y: gym.baseY, yaw: wall.yaw, r: 1, footing: 'wall', host: gym.id, draw: (k) => k.picture(crestMural, 0, lo + H1 / 2, 0, L1, H1) });
  const L = front.len - 0.4, y0 = 0.35, H = low.height - y0 - 0.25, bay = (front.len - 1.2) / 5;
  const holes = Array.from({ length: 5 }, (_, i): [number, number, number, number] => [0.4 + (i + 0.5) * bay, 0.8 - y0, 3.0 - y0, 1.15]);
  const main = rockMural('mural-lower', L, H, holes), [fx, fz] = front.at(front.len / 2, 0.05);
  s.put({ kind: 'mural', x: fx, z: fz, y: wing.baseY, yaw: front.yaw, r: 1, footing: 'wall', host: wing.id, draw: (k) => k.picture(main, 0, y0 + H / 2, 0, L, H) });
}

function westEnd(P: Plan) {
  P.put(monument('Boneyard Greenway', 'CITY OF CHAMPAIGN', PRAIRIE, { panel: 0x24504a, w: 3.2 }), -821, -966.5, N, { kind: 'monument', reach: 5 });
  P.put(outcrop(7, PRAIRIE), -818, -941, S, { kind: 'outcrop', reach: 5 });
  P.put(arbor(PRAIRIE), -809, -948, facing(-0.3, -1), { kind: 'arbor', reach: 6 });
  P.put(outcrop(6, PRAIRIE), -828.5, -951, W, { kind: 'outcrop', reach: 5, extra: true });
  P.put(fins(), -808, -960, facing(0.3, -1), { kind: 'art', reach: 5 });
  P.put(patch(5, 2.4, PRAIRIE, 'prairie'), -819, -954, facing(0, -1), { kind: 'patch', reach: 4, extra: true });
  mural(P);
  for (const x of [-878, -860]) P.put(chain(10), x, -968, N, { kind: 'chain', reach: 3, extra: x === -860, minor: true });
  banners(P, -900, -981, 110, townBanner, 10);
  const fence = (l: number) => gardenFence(l, DOWNTOWN);
  P.run([-720.5, -995.2], [-713.4, -995.2], 3.5, fence, { kind: 'fence', path: 0.05 });
  P.run([-713.3, -996], [-713.3, -1024], 3.5, fence, { kind: 'fence', path: 0.05 });
}

export default {
  views: [
    { name: 'wright', eye: [-143.2, 1.7, -949.5], at: [-134.5, 1.1, -946] },
    { name: 'lincoln', eye: [706, 1.8, -979.6], at: [694, 1.5, -973.5], time: 21 },
    { name: 'goodwin', eye: [291, 1.7, -976.5], at: [287.6, 1.6, -965] },
    { name: 'fourth', eye: [-525.5, 1.7, -995.2], at: [-537, 1.1, -998.6] },
    { name: 'mural', eye: [-859, 1.8, -954], at: [-886, 3.8, -945], time: 10 },
  ],
  plan(s: Site) {
    const P = new Plan(s);
    wright(P); mathews(P); goodwin(P); lincoln(P); fourth(P); westEnd(P);
    canopy(P, 878.5, -952.3, 7, 6);
  },
} satisfies Content;
