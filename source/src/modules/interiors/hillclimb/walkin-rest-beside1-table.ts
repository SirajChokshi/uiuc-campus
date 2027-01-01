

export type Measured = readonly [x: number, z: number, y: number];
export interface Beside {
  floor: number;
  doors: readonly Measured[];
}

export const BESIDE: Readonly<Record<string, Beside>> = {
  'osm:way/207772317': { floor: 1.27, doors: [
    [-1177.2, -284.6, 1.195], [-1161.2, -259.5, 1.269], [-1171.9, -259.6, 1.39], [-1177.3, -270.3, 1.303],
    [-1134.4, -259.2, 1.242], [-1138.7, -259.3, 1.271], [-1152.8, -259.4, 1.27], [-1143.5, -259.3, 1.271],
  ] },
  'osm:way/225864307': { floor: 5.547, doors: [[-391.6, -9.4, 5.467], [-383.1, -9.4, 5.513], [-382.7, -30.6, 5.627], [-352.7, 0.8, 5.622]] },
  'osm:relation/10267841': { floor: -1.104, doors: [[-284.6, -405.9, -1.078], [-284.8, -428.1, -1.13], [-284.4, -386.3, -0.936]] },
  'osm:way/138520010': { floor: 2.744, doors: [[15.3, -752.1, 2.744], [52.1, -691.2, 2.3]] },
  'osm:way/137918168': { floor: 5.054, doors: [[414.1, 283.7, 5.054], [435.6, 252.9, 4.707]] },
  'osm:way/138520011': { floor: 1.469, doors: [[26.5, -653.5, 1.5], [42.6, -653.9, 1.438]] },
  'osm:way/742693635': { floor: -0.505, doors: [[-306.9, -319.3, -0.479], [-318.1, -368.4, -0.531]] },
  'osm:way/265508795': { floor: 0.312, doors: [[-212.4, -301.4, 0.312]] },
  'osm:way/556585160': { floor: -0.668, doors: [[-460.0, -317.9, -0.668]] },
  'osm:way/137367444': { floor: 8.982, doors: [[-51.7, 646.2, 8.982]] },
};

export function measuredAt(B: Beside | undefined, at: readonly [number, number]): number | undefined {
  return B?.doors.find(([x, z]) => Math.abs(x - at[0]) < 0.15 && Math.abs(z - at[1]) < 0.15)?.[2];
}
