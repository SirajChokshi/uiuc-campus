
import type { AssetEntry } from '../../../../core/assets.ts';
import type { Area, WorldData, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import { PATH_Y } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { carry } from '../../sitecampus.ts';
import { surf, type LayerId } from '../../surfaces.ts';
import { bbox, inRing } from '../../util.ts';

export interface Finish { layer: LayerId; tint: number; gain: number; scale: number;   turn: number }

const PLAZA = 'osm:way/826010757', STREAM = 'osm:way/1447049547';
const ID = 'upwells/';
export const AT: XZ = [-10.7, -766.4];
export const CHANNEL = { len: 7.2, width: 1.6, kerb: 0.32, height: 0.2, bed: 0.06, mouth: 3, start: 1.3, asset: 'prop_art_upwells_fountain' };
export const STONE: Finish = { layer: 'cast', tint: 0xf4f6fa, gain: 0.95, scale: 1, turn: 0 };
export const BED: Finish = { layer: 'pavers', tint: 0xcaf2ff, gain: 1.99, scale: 0.85, turn: 0 };

const PAVERS: Finish = { layer: 'pavers_grey', tint: 0xfff4e6, gain: 1.05, scale: 0.7, turn: 0 };
const SIDES = 64;
const onCircle = (r: number, k: number): XZ => { const a = (k / SIDES) * Math.PI * 2; return [AT[0] + r * Math.cos(a), AT[1] + r * Math.sin(a)]; };
const circle = (r: number) => Array.from({ length: SIDES }, (_, k) => onCircle(r, k));

const EDGE: XZ[] = [
  [-5.74, -760.73], [-4.86, -761.64], [-4.56, -761.86], [-4.27, -761.93], [-3.98, -761.89], [-3.66, -761.71], [-3.31, -761.3], [-3.11, -760.78],
  [-2.83, -760.56], [-2.48, -760.48], [-0.71, -760.48], [-0.41, -760.54], [-0.15, -760.72], [0.03, -760.98], [0.03, -767.39], [0.1, -767.78],
  [0.27, -768.03], [0.53, -768.2], [1.54, -768.41], [3.15, -769.56], [3.8, -772.3], [3.8, -775.41], [3.26, -777.66], [3.07, -778.01], [2.45, -778.7],
  [1.98, -778.95], [0.04, -779.3], [-0.32, -779.72], [-0.42, -786.33], [-3.92, -791.74], [-5.33, -795.58], [-5.55, -795.91], [-7.56, -797.67],
  [-7.8, -797.99], [-7.9, -798.38], [-7.98, -801.04], [-8.42, -803.06], [-8.76, -803.55], [-10.15, -804.48], [-10.63, -804.61], [-12.33, -804.53],
  [-12.71, -804.41], [-13.4, -804], [-13.69, -803.69], [-14.43, -802.31], [-14.52, -801.93], [-14.52, -798.22], [-14.61, -797.8], [-14.88, -797.46],
  [-16.35, -796.18], [-17.24, -794.86], [-18.09, -792.01], [-21.52, -785.92], [-21.62, -785.52], [-21.53, -779.75], [-21.6, -779.38], [-22, -778.95],
  [-23.22, -778.7], [-24.81, -777.67], [-25.05, -777.43], [-25.16, -777.12], [-25.47, -775.07], [-25.48, -771.94], [-25.24, -770.45],
  [-25.11, -770.1], [-24.21, -768.79], [-23.87, -768.51], [-22.58, -767.95], [-21.91, -767.81], [-21.48, -767.39], [-21.4, -767.02],
  [-21.31, -761.27], [-21.07, -760.71], [-20.81, -760.54], [-19.73, -760.48], [-19.58, -760.2], [-19.33, -760], [-19.01, -759.92], [-18.65, -759.98],
  [-18.36, -760.19], [-18.1, -760.94], [-17.75, -761.33], [-17.2, -761.6], [-16.86, -761.57], [-16.47, -761.35], [-15.75, -760.69],
];

const PIECES: { id: string; surface: string; finish: Finish; poly: () => XZ[][] }[] = [
  { id: 'plaza', surface: 'paving_stones', finish: PAVERS, poly: () => [[...Array.from({ length: 53 }, (_, i) => onCircle(7.5, 22 + i)), ...EDGE]] },
  { id: 'ring', surface: 'stone', finish: { ...STONE, tint: 0xffffff, gain: 1 }, poly: () => [circle(7.5), circle(7).reverse()] },
  { id: 'court', surface: 'paving_stones', finish: { ...PAVERS, tint: 0xf8eadc, gain: 0.95, turn: 0.785 }, poly: () => [circle(7)] },
];

export function prepareUpwells(data: WorldData, _entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  if (!data.manifest || data.manifest.fixture || !data.areas || params.has('raw') || (params.get('skip') ?? '').split(',').includes('world')) return;
  const plaza = data.areas.find((a) => a?.id === PLAZA);
  if (!plaza || plaza.kind !== 'plaza' || !(plaza.polygon?.[0]?.length >= 3) || !inRing(plaza.polygon[0], -10.7, -781) || data.areas.some((a) => a?.id === `${ID}court`)) return;
  const added: Area[] = PIECES.map((p) => carry(ID + p.id, p.poly(), p.surface, 0));
  data.areas = [...data.areas.filter((a) => a?.id !== STREAM), ...added];
}

export interface Laid { finish: Finish;   channel?: { y: number; start: number } }
const LAID = new WeakMap<Zone, Laid>();
export const upwellsOf = (z: Zone) => (z.patch?.id.startsWith(ID) ? LAID.get(z) : undefined);

export function layUpwells(M: Model) {
  const Z = M.zones, mine = Z.grid.at(...AT).filter((z) => z.patch?.id.startsWith(ID));
  if (!mine.length) return;
  const seated = M.F.items.filter((i) => Math.abs(i.x - AT[0]) < 20 && Math.abs(i.z - AT[1]) < 40 && mine.some((z) => z.index!.has(i.x, i.z))).map((i) => [i, M.ground(i.x, i.z, -1e9).y] as const);
  const old = Z.has(-10.7, -781, 'plaza');
  if (old?.a.id === PLAZA) {
    Z.list.splice(Z.list.indexOf(old), 1);
    const s = Z.grid.size, b = old.b;
    for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++) for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++) {
      const c = Z.grid.at((i + 0.5) * s, (j + 0.5) * s), k = c.indexOf(old);
      if (k >= 0) c.splice(k, 1);
    }
  }
  for (const z of mine) {
    const p = PIECES.find((q) => ID + q.id === z.patch!.id)!;
    z.s = surf(p.finish.layer, undefined, p.finish.tint); z.hard = true; z.lift = PATH_Y;
    LAID.set(z, { finish: p.finish });
  }
  for (const [i, y] of seated) i.y += M.ground(i.x, i.z, -1e9).y - y;
  const it = seated.map(([i]) => i).find((i) => Math.hypot(i.x - AT[0], i.z - AT[1]) < 0.5 && (i.kind === 'asset' || i.kind === 'fountain'));
  const court = mine.find((z) => z.patch!.id === `${ID}court`);
  if (court) LAID.get(court)!.channel = { y: it?.y ?? M.t.at(...AT) + PATH_Y, start: it?.asset === CHANNEL.asset ? CHANNEL.mouth : CHANNEL.start };
  bury(M, mine);
}

function bury(M: Model, zones: Zone[]) {
  const b = bbox(zones.flatMap((z) => z.poly[0]));
  const paved = ([x, z]: XZ) => zones.some((q) => q.index!.has(x, z));
  for (const st of M.L.streets) {
    const e = st.e, was = st.vis;
    if (e.cls !== 'walk' || e.hidden || st.prof || e.bridge || !was?.length) continue;
    if (!e.line.p.some(([x, z], i) => i > 0 && Math.max(x, e.line.p[i - 1][0]) >= b.minX && Math.min(x, e.line.p[i - 1][0]) <= b.maxX && Math.max(z, e.line.p[i - 1][1]) >= b.minZ && Math.min(z, e.line.p[i - 1][1]) <= b.maxZ)) continue;
    const o = e.hw * 0.6, under = (s: number) => paved(e.line.pt(s)) && (paved(e.line.pt(s, o)) || paved(e.line.pt(s, -o)));
    const now = was.flatMap(([a, c]) => clear(a, c, under));
    if (now.length === was.length && now.every((v, i) => v[0] === was[i][0] && v[1] === was[i][1])) continue;
    if (!M.fronts.hidden.has(st)) M.fronts.hidden.set(st, was);
    st.vis = now;
  }
}

function clear(a: number, b: number, under: (s: number) => boolean): [number, number][] {
  const out: [number, number][] = [], n = Math.max(1, Math.ceil((b - a) / 0.5));
  let from = a, prev = a, on = under(a);
  for (let i = 1; i <= n; i++) {
    const s = a + ((b - a) * i) / n, here = under(s);
    if (here !== on) {
      let lo = prev, hi = s;
      for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (under(m) === on) lo = m; else hi = m; }
      if (here) { if (hi - from > 0.4) out.push([from, hi]); } else from = lo;
      on = here;
    }
    prev = s;
  }
  if (!on && (b - from > 0.4 || from === a)) out.push([from, b]);
  return out;
}
