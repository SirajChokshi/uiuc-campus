
export const VERT = 32;
export const RVERT = 24;
export const CLUSTER = 32;
export const MAT = 64;
export const VBITS = 20;
export const PAGE = 2048, UNIT = 128, MIPS = 7;
export const NONE = 0xffffffff;
export const BONES = 24;

export const PASS = { opaque: 0, cut: 1, glass: 2 };
export const KIND = { vehicle: 0, finished: 1, glass: 2, sign: 3, body: 4, hair: 5, crowd: 6, lens: 7 };
export const MF = { wrap: 16, tint: 32, authored: 256, twoSided: 512, cut: 1024, orm: 2048 };
export const TEX = { color: 0, cut: 1, data: 2, normal: 3, mask: 4 };
export const CF = { held: 1 };

export const strideOf = (g) => (g.rigid ? RVERT : VERT);
export const mipBytes = (w, h, l, bc) => (bc ? Math.ceil((w >> l) / 4) * Math.ceil((h >> l) / 4) * 16 : (w >> l) * (h >> l) * 4);
export const chainBytes = (w, h, bc) => { let n = 0; for (let l = 0; l < MIPS; l++) n += mipBytes(w, h, l, bc); return n; };
export function topMip(w, h) { let l = 0; while (l < MIPS - 1 && (w >> l) % 8 === 0 && (h >> l) % 8 === 0) l++; return l; }
