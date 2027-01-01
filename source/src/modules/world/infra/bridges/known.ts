export type Style =
  | 'through'
  | 'girder'
  | 'beams'
  | 'slab'
  | 'precast'
  | 'arch'
  | 'masonry'
  | 'truss'
  | 'stringer'
  | 'flat'
  | 'timber'
  | 'dock';

export type Guard = 'picket' | 'rails' | 'parapet' | 'baluster' | 'jersey' | 'beam' | 'pipe' | 'wood' | 'stone' | 'none';

export interface Known {
  style?: Style;
  guard?: Guard;
  paint?: number;
  rail?: number;
  reach?: [number, number];
  mains?: [number, number];
  banner?: { text: string; side: number };
}

const WAY = (id: number) => `osm:way/${id}`;

export const KNOWN: Record<string, Known> = {
  [WAY(1134107520)]: { style: 'slab', reach: [16.9, 19.6] },
  [WAY(1134107524)]: { style: 'slab', reach: [2.6, 2.6] },
  [WAY(117852392)]: { style: 'through', paint: 0x3d4743, reach: [19.6, 5.5] },
  [WAY(1134107526)]: { style: 'slab', reach: [20.1, 5.7] },
  [WAY(117852396)]: { style: 'slab', reach: [18, 6.6] },
  [WAY(117852386)]: { style: 'girder', paint: 0x4a4038, reach: [13.4, 3.5] },
  [WAY(237755393)]: { style: 'beams', paint: 0x2c3036, reach: [6.8, 6.5], banner: { text: 'CAMPUSTOWN', side: 1 } },
  [WAY(1092763250)]: { style: 'girder', paint: 0x45403b, reach: [5.6, 8.3] },
  [WAY(220544780)]: { style: 'precast', reach: [7.4, 3.8] },
  [WAY(220544782)]: { style: 'through', paint: 0x4b3b32, reach: [6.9, 2.8] },
  [WAY(220544783)]: { style: 'precast', reach: [7.6, 3.9] },
  [WAY(737691333)]: { style: 'beams', paint: 0x5a4a3e, reach: [2.6, 3.4] },
  [WAY(138484248)]: { style: 'arch', guard: 'baluster', rail: 0x26282a },
  [WAY(137624138)]: { style: 'arch', guard: 'stone' },
  [WAY(617339816)]: { style: 'beams', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  [WAY(620401444)]: { guard: 'picket', rail: 0x2b2d2c },
  [WAY(620401449)]: { guard: 'picket', rail: 0x2b2d2c },
  [WAY(238795358)]: { guard: 'beam' },
  [WAY(287901137)]: { guard: 'beam' },
  [WAY(512991575)]: { style: 'masonry', guard: 'picket', rail: 0x232323 },
  [WAY(137624117)]: { style: 'flat', guard: 'rails', rail: 0x8a8f92 },
  [WAY(192597621)]: { style: 'flat', guard: 'rails', rail: 0x8a8f92 },
  [WAY(164880243)]: { style: 'stringer', guard: 'picket', paint: 0x4c5257, rail: 0x3a3f43 },
  [WAY(164880245)]: { style: 'timber', guard: 'wood' },
  [WAY(284448744)]: { style: 'truss', mains: [2, 0.46] },
  [WAY(867820183)]: { style: 'arch', guard: 'baluster', rail: 0x26282a },
  [WAY(867820184)]: { style: 'arch', guard: 'baluster', rail: 0x26282a },
  [WAY(908093509)]: { style: 'precast', guard: 'picket', rail: 0x3a3430 },
  [WAY(617339815)]: { style: 'girder', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  [WAY(617339818)]: { style: 'stringer', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  [WAY(1352110777)]: { style: 'stringer', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  [WAY(1352267922)]: { style: 'stringer', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  [WAY(618106812)]: { style: 'timber', guard: 'wood' },
  [WAY(1314751503)]: { style: 'timber', guard: 'wood' },
  [WAY(615995641)]: { style: 'stringer', guard: 'picket', paint: 0x4a4f52, rail: 0x2a2c2e },
  ...Object.fromEntries([620401440, 620401443, 620401446, 620401448].map((id) => [WAY(id), { style: 'flat', guard: 'picket', rail: 0x2b2d2c } as Known])),
};

export const knownOf = (id: string): Known | undefined => KNOWN[id.split('#')[0]];
