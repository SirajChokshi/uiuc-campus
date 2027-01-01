export class Collision { constructor(v: ArrayLike<number>, idx: ArrayLike<number>); rows?: (x: number, y: number, z: number) => boolean; }
export const ROW_GAP: number, ROW_ROOM: number;
export function tooNarrow(w: number): boolean;
export function walkView(C: Collision): Collision;
