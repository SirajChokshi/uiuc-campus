
export type P3 = readonly [number, number, number];

export const TAIL = 7;
export const B = {
  pelvis: 0, mid: 1, chest: 2, neck: 3, head: 4, jaw: 5,
  earL: 6, earR: 7,
  tail: 8,
  armL: 15, armR: 18, legL: 21, legR: 24,
  food: 27,
} as const;
export const BONES = 28;
export const LEGS = [B.armL, B.armR, B.legL, B.legR] as const;
export const SIDE = [-1, 1, -1, 1] as const;

const mm = (x: number, y: number, z: number): P3 => [x / 1000, y / 1000, z / 1000];
const mirror = (p: P3): P3 => [-p[0], p[1], p[2]];

export const TAIL_ROOT = mm(0, 70, 82);
export const TAIL_LEN = 0.238;
export const TAIL_SEG = TAIL_LEN / TAIL;

export const FORE: P3[] = [mm(19, 70, -44), mm(23, 40, -31), mm(21, 8, -52), mm(21, 3, -74)];
export const HIND: P3[] = [mm(22, 70, 54), mm(31, 44, 24), mm(29, 11, 58), mm(30, 3, 4)];

export const FOOD_AT = mm(0, 60, -150);

export const JOINTS: P3[] = [
  mm(0, 76, 54), mm(0, 82, 14), mm(0, 78, -26), mm(0, 84, -60), mm(0, 96, -80), mm(0, 89, -104),
  mm(-14, 118, -88), mm(14, 118, -88),
  ...Array.from({ length: TAIL }, (_, i) => [0, TAIL_ROOT[1], TAIL_ROOT[2] + i * TAIL_SEG] as P3),
  ...FORE.slice(0, 3).map(mirror), ...FORE.slice(0, 3),
  ...HIND.slice(0, 3).map(mirror), ...HIND.slice(0, 3),
  FOOD_AT,
];

export const PARENT: number[] = [
  -1, B.pelvis, B.mid, B.chest, B.neck, B.head, B.head, B.head,
  ...Array.from({ length: TAIL }, (_, i) => (i ? B.tail + i - 1 : B.pelvis)),
  B.chest, 15, 16, B.chest, 18, 19, B.pelvis, 21, 22, B.pelvis, 24, 25,
  -1,
];

export const restLeg = (i: number): P3[] => { const l = i < 2 ? FORE : HIND; return SIDE[i] < 0 ? l.map(mirror) : l; };

export const EYE = mm(17.8, 107, -112);
export const EYE_R = 0.0063;
export const NOSE = mm(0, 96, -146);
export const MOUTH = mm(0, 87, -138);
