

export const SHOWCASE_AREAS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  green: [-1280, -380, -120, -220],
  pantry: [-275, -410, -235, -380],
  campus: [-125, -425, 280, -230],
  quad: [-130, -270, 130, 225],
  wright: [-215, -165, -130, 225],
  healey: [-595, -565, -270, -340],
  john: [-830, -255, -550, 5],
  weston: [-870, 385, -545, 630],
};
const AREAS = Object.values(SHOWCASE_AREAS);

export function inShowcase(x: number, z: number, r = 0): boolean {
  for (let i = 0; i < AREAS.length; i++) {
    const a = AREAS[i];
    if (x >= a[0] - r && x <= a[2] + r && z >= a[1] - r && z <= a[3] + r) return true;
  }
  return false;
}
