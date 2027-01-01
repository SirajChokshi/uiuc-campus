// Binary layout shared by the actors baker and runtime.

export const VERT = 32;      // people: u16x3 pos, u16 mat | oct normal | u16x2 uv | srgb rgb + a | surf u8x4 | bones u8x4 | weights u8x4
export const RVERT = 24;     // vehicles: the same without bones; the last surf byte holds paint | wheel << 1
export const CLUSTER = 32;   // one draw range: f32x3 centre, f32 radius, u32 first index, u32 base vertex, u32 count | pass << 28, u32 flags
export const MAT = 64;       // vec4 uv rect (u0, v0, su, sv) | u32x4 tex color, normal, orm, flags | vec4 color | vec4 pbr (rough, metal, cut, lum)
export const VBITS = 20;     // drawn index: entry << VBITS | vertex
export const PAGE = 2048, UNIT = 128, MIPS = 7;
export const NONE = 0xffffffff;
export const BONES = 24;

export const PASS = { opaque: 0, cut: 1, glass: 2 };
/** Material flags. Low 4 bits: kind. */
export const KIND = { vehicle: 0, finished: 1, glass: 2, sign: 3, body: 4, hair: 5, crowd: 6, lens: 7 };
export const MF = { wrap: 16, tint: 32, authored: 256, twoSided: 512, cut: 1024, orm: 2048 };
export const TEX = { color: 0, cut: 1, data: 2, normal: 3, mask: 4 };
/** Cluster flags. */
export const CF = { held: 1 };

export const strideOf = (g) => (g.rigid ? RVERT : VERT);
export const mipBytes = (w, h, l, bc) => (bc ? Math.ceil((w >> l) / 4) * Math.ceil((h >> l) / 4) * 16 : (w >> l) * (h >> l) * 4);
export const chainBytes = (w, h, bc) => { let n = 0; for (let l = 0; l < MIPS; l++) n += mipBytes(w, h, l, bc); return n; };
/** Coarsest mip level a tile of this size can hold in whole blocks of its own. */
export function topMip(w, h) { let l = 0; while (l < MIPS - 1 && (w >> l) % 8 === 0 && (h >> l) % 8 === 0) l++; return l; }
