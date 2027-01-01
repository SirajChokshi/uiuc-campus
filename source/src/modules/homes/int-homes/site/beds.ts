import type { P3 } from '../../meta.ts';

interface Box { c: P3; s: P3; yaw: number; kind: string }
interface Bed { x: number; z: number; w: number; d: number; given: number; top: number }

const BEDS: Record<string, Bed[]> = {
  home_john: [
    { x: -5.675, z: -20.55, w: 1.85, d: 1.5, given: -0.95, top: -1.232 },
    { x: 4.775, z: -20.475, w: 3.25, d: 1.45, given: -0.897, top: -1.225 },
    { x: -0.725, z: -19.8, w: 1.55, d: 3.6, given: -0.785, top: -1.25 },
  ],
};
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

export function trimBeds<B extends Box>(id: string, boxes: B[]): B[] {
  const beds = BEDS[id];
  if (!beds) return boxes;
  return boxes.map((b) => {
    const { c, s } = b, top = c[1] + s[1] / 2, foot = c[1] - s[1] / 2;
    const bed = b.kind === 'solid' && !b.yaw ? beds.find((q) => near(q.x, c[0]) && near(q.z, c[2]) && near(q.w, s[0]) && near(q.d, s[2]) && near(q.given, top)) : undefined;
    if (!bed || bed.top <= foot) return b;
    return { ...b, c: [c[0], (bed.top + foot) / 2, c[2]] as P3, s: [s[0], bed.top - foot, s[2]] as P3 };
  });
}
