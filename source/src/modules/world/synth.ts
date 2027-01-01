import type { Area, Building, Prop, Road, RoadKind, WorldData, XZ } from '../../core/data.ts';
import { rng } from './util.ts';

export function synthWorld(nx = 24, nz = 30, gap = 130): WorldData {
  const R = rng(7), prov = { status: 'fixture' as const, sources: ['synthetic'] };
  const W = nx * gap, H = nz * gap, x0 = -W / 2, z0 = -H / 2;
  const height = (x: number, z: number) => 3 * Math.sin(x / 310) + 2.5 * Math.cos(z / 270) + 1.2 * Math.sin((x + z) / 140) - 3 * Math.exp(-(((z - (z0 + gap * 3.5)) / 18) ** 2));
  const cell = 8, cols = Math.ceil((W + 400) / cell) + 1, rows = Math.ceil((H + 400) / cell) + 1;
  const heights: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) heights.push(+height(x0 - 200 + c * cell, z0 - 200 + r * cell).toFixed(2));
  const roads: Road[] = [], areas: Area[] = [], props: Prop[] = [], buildings: Building[] = [];
  const P = (i: number, j: number): XZ => [x0 + i * gap + (i % 6 && j % 6 ? ((i * 7 + j * 3) % 9) - 4 : 0), z0 + j * gap];
  const id = (i: number, j: number) => `n${i}_${j}`;
  const names = ['Green Street', 'Wright Street', 'Goodwin Avenue', 'Lincoln Avenue', 'Kirby Avenue', 'Neil Street', 'Springfield Avenue', 'Matthews Avenue'];
  const kindOf = (k: number): RoadKind => (k % 6 === 0 ? 'primary' : k % 3 === 0 ? 'secondary' : k % 4 === 1 ? 'tertiary' : 'residential');
  const spec: Record<string, [number, number, number]> = { primary: [15, 4, 18], secondary: [13, 2, 15.6], tertiary: [11, 2, 13.4], residential: [8, 2, 11.2] };
  const road = (kind: RoadKind, points: XZ[], o: Partial<Road> = {}) => { const r: Road = { id: `r${roads.length}`, kind, points, width: 2, lanes: 0, oneway: false, speedLimit: 1.5, ...o }; roads.push(r); return r; };
  const street = (a: [number, number], b: [number, number], k: number, dir: string) => {
    const kind = kindOf(k), [width, lanes, speedLimit] = spec[kind];
    const A = P(...a), B = P(...b), name = `${dir} ${names[k % 8]}${k >= 8 ? ' ' + k : ''}`;
    const base = { name, width, lanes, speedLimit, sidewalk: 'both' as const, bikeLane: kind === 'secondary' };
    if (dir === 'N' && a[1] === 3) {
      const m = (t: number): XZ => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      road(kind, [A, m(0.3)], { ...base, from: id(...a), to: `${id(...a)}p` });
      road(kind, [m(0.3), m(0.7)], { ...base, from: `${id(...a)}p`, to: `${id(...a)}q`, bridge: true, layer: 1 });
      road(kind, [m(0.7), B], { ...base, from: `${id(...a)}q`, to: id(...b) });
      return;
    }
    road(kind, [A, B], { ...base, from: id(...a), to: id(...b), oneway: dir === 'E' && k % 8 === 5 && kind === 'residential' });
  };
  const ci = nx >> 1, cj = nz >> 1;
  const quad = (i: number, j: number) => i >= ci - 1 && i <= ci && j >= cj - 1 && j <= cj;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    if (i < nx && !(quad(i, j) && quad(i, j - 1))) street([i, j], [i + 1, j], j, 'E');
    if (j < nz && !(quad(i, j) && quad(i - 1, j))) street([i, j], [i, j + 1], i, 'N');
    const a = kindOf(i), b = kindOf(j);
    if ((a === 'primary' || a === 'secondary') && b !== 'residential' || (b === 'primary' && a !== 'residential')) props.push({ id: `s${i}_${j}`, kind: 'signal', at: P(i, j) });
  }
  const rect = (a: number, b: number, c: number, d: number): XZ[][] => [[[a, b], [c, b], [c, d], [a, d]]];
  const ar = (kind: Area['kind'], polygon: XZ[][], o: Partial<Area> = {}) => areas.push({ id: `a${areas.length}`, kind, polygon, ...o });
  const bld = (kind: string, a: number, b: number, c: number, d: number, h: number) => buildings.push({ id: `b${buildings.length}`, name: `Hall ${buildings.length}`, kind, polygon: rect(a, b, c, d), baseY: height((a + c) / 2, (b + d) / 2), height: h, levels: 3, roof: { shape: 'flat' }, facade: { material: 'brick_red' }, entrances: [{ at: [(a + c) / 2, d + 0.5], yaw: Math.PI, main: true }], provenance: prov });
  const cz = z0 + gap * 3.5;
  ar('water', rect(x0 - 100, cz - 7, x0 + W + 100, cz + 7), { tags: { water: 'river' } });
  const [qx, qz] = P(ci, cj);
  ar('grass', rect(qx - 110, qz - 110, qx + 110, qz + 110));
  road('footway', [[qx - gap, qz], [qx + gap, qz]], { width: 5 });
  road('footway', [[qx, qz - gap], [qx, qz + gap]], { width: 5 });
  road('footway', [[qx - 100, qz - 100], [qx, qz], [qx + 100, qz + 100]], { width: 3 });
  road('footway', [[qx + 100, qz - 100], [qx, qz], [qx - 100, qz + 100]], { width: 3, surface: 'brick' });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bld('academic', qx + sx * 75 - 15, qz + sz * 35 - 10, qx + sx * 75 + 15, qz + sz * 35 + 10, 14);
  props.push({ id: 'f1', kind: 'fountain', at: [qx + 30, qz - 60], radius: 5 });
  const sports = ['soccer', 'american_football', 'tennis', 'basketball', 'baseball', 'beachvolleyball'];
  let sp = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (quad(i, j) || j === 3) continue;
    const bx = x0 + i * gap, bz = z0 + j * gap, m = 18;
    const near = Math.abs(i - ci) + Math.abs(j - cj);
    const t = near <= 4 ? (i * 5 + j * 3) % 7 : Math.floor(R() * 10);
    if (t === 0) { ar('parking', rect(bx + m, bz + m, bx + gap - m, bz + gap - m)); road('service', [[bx + 60, bz], [bx + 60, bz + 40]], { width: 6, lanes: 2, speedLimit: 5, tags: { service: 'parking_aisle' } }); }
    else if (t === 1) {
      const s = sports[sp++ % sports.length];
      if (s === 'tennis') for (let k = 0; k < 3; k++) ar('pitch', rect(bx + 25 + k * 20, bz + 40, bx + 43 + k * 20, bz + 76), { sport: s });
      else if (s === 'basketball' || s === 'beachvolleyball') for (let k = 0; k < 2; k++) ar('pitch', rect(bx + 30, bz + 30 + k * 35, bx + 60, bz + 48 + k * 35), { sport: s });
      else if (s === 'baseball') ar('pitch', [[[bx + 25, bz + 105], [bx + 105, bz + 105], [bx + 100, bz + 65], [bx + 65, bz + 30], [bx + 25, bz + 25]]], { sport: s });
      else ar('pitch', rect(bx + 20, bz + 38, bx + 112, bz + 92), { sport: s });
    } else if (t === 2) {
      ar('park', rect(bx + m, bz + m, bx + gap - m, bz + gap - m));
      ar('water', [Array.from({ length: 20 }, (_, k): XZ => [bx + 65 + Math.cos(k / 3.183) * 28, bz + 65 + Math.sin(k / 3.183) * 20])]);
      road('path', [[bx + 10, bz + 20], [bx + 60, bz + 32], [bx + 120, bz + 20]], { width: 1.8, surface: 'gravel' });
      road('cycleway', [[bx, bz + 100], [bx + gap, bz + 100]], { width: 3 });
    } else if (t === 3) {
      ar('plaza', rect(bx + 12, bz + 12, bx + 118, bz + 60)); bld('library', bx + 30, bz + 65, bx + 100, bz + 110, 16);
      props.push({ id: `w${i}_${j}`, kind: 'fence', at: [bx + 20, bz + 115], points: [[bx + 20, bz + 60], [bx + 20, bz + 115], [bx + 110, bz + 115]] });
    } else if (t === 4 && near > 4) ar(R() < 0.5 ? 'field' : 'wood', rect(bx + m, bz + m, bx + gap - m, bz + gap - m));
    else {
      for (let k = 0; k < 3; k++) { bld(near < 6 ? 'commercial' : 'house', bx + 20 + k * 32, bz + 16, bx + 44 + k * 32, bz + 45, 6 + R() * 8); bld('house', bx + 20 + k * 32, bz + 85, bx + 44 + k * 32, bz + 112, 7); }
      road('service', [[bx, bz + 65], [bx + gap, bz + 65]], { width: 4, lanes: 1, speedLimit: 5, tags: { service: 'driveway' } });
    }
  }
  const rx = x0 + (ci + 3) * gap + 65;
  road('rail', [[rx, z0 - 150], [rx, z0 + H + 150]], { width: 4 });
  road('rail', [[rx + 5, z0 - 150], [rx + 5, z0 + H + 150]], { width: 4 });
  const oz = z0 + (cj + 2) * gap + 65;
  road('tertiary', [[rx - 200, oz + 0.5], [rx - 40, oz]], { name: 'Overpass Road', width: 10, lanes: 2, speedLimit: 13, sidewalk: 'both' });
  road('tertiary', [[rx - 40, oz], [rx + 45, oz]], { name: 'Overpass Road', width: 10, lanes: 2, speedLimit: 13, sidewalk: 'both', bridge: true, layer: 1 });
  road('tertiary', [[rx + 45, oz], [rx + 200, oz]], { name: 'Overpass Road', width: 10, lanes: 2, speedLimit: 13, sidewalk: 'both' });
  road('secondary', [[x0 + gap * 1.5, z0 + gap * 5], [x0 + gap * 4, z0 + gap * 7.2], [x0 + gap * 7, z0 + gap * 9]], { name: 'Diagonal Avenue', width: 12, lanes: 2, speedLimit: 15, sidewalk: 'both' });
  const bounds = { minX: x0 - 200, minZ: z0 - 200, maxX: x0 - 200 + (cols - 1) * cell, maxZ: z0 - 200 + (rows - 1) * cell };
  return {
    manifest: { version: 1, fixture: true, frame: { origin: { lat: 40.1075, lon: -88.2272, elevation_m: 220 }, projection: { meters_per_degree_lon: 85259.796, meters_per_degree_lat: 111036.699 } }, bounds, spawn: { at: [qx + 1, qz + 60], yaw: 0 }, attribution: [], files: { terrain: 'terrain.json', roads: 'roads.json', areas: 'areas.json', props: 'props.json', buildings: 'buildings.json', businesses: 'businesses.json', homes: 'homes.json', transit: 'transit.json', places: 'places.json' }, interiors: [] },
    terrain: { minX: x0 - 200, minZ: z0 - 200, cell, cols, rows, heights }, roads, areas, props, buildings, businesses: [], homes: [], transit: { stops: [], routes: [] }, places: [],
  };
}
