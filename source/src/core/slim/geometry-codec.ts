
const PIECE = 128 << 10;

export const perPiece = (stride: number) => Math.max(1, Math.floor(PIECE / stride));

export interface CodeJob { src: Uint8Array; stride: number }
