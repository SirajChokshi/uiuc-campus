
type Any = any;

const LEFT_ALONE = /siebel[_-]design|(?:way[/-]900185291|relation[/-]19645296)(?!\d)|kung-fu-tea-2(?!\d)/;
const FOOTPRINTS = [-500, 507, -399, 554, 495, 66, 535, 158];
const MARGIN = 8, APPROACH = 40;

export const reuse = { on: true, wrappers: 0, reused: 0, shells: 0, seats: 0 };

export const leftAlone = (id: unknown): boolean => typeof id === 'string' && LEFT_ALONE.test(id);

export function leftAloneAt(x: number, z: number, margin = MARGIN): boolean {
  for (let i = 0; i < FOOTPRINTS.length; i += 4) {
    if (x > FOOTPRINTS[i] - margin && x < FOOTPRINTS[i + 2] + margin && z > FOOTPRINTS[i + 1] - margin && z < FOOTPRINTS[i + 3] + margin) return true;
  }
  return false;
}

export const leftAloneBox = (b: ArrayLike<number>): boolean => leftAloneAt((b[0] + b[3]) / 2, (b[2] + b[5]) / 2);

export function leftAloneRoot(o: Any, parts?: readonly Any[]): boolean {
  for (let n = o; n; n = n.parent) {
    if (leftAlone(n.name) || leftAlone(n.userData?.buildingId) || leftAlone(n.userData?.building)) return true;
  }
  const e = o?.matrixWorld?.elements;
  if (e && (e[12] !== 0 || e[14] !== 0) && leftAloneAt(e[12], e[14])) return true;
  const part = parts?.[0], p = part?.matrixWorld?.elements;
  if (!p) return false;
  const b = part.geometry?.boundingBox ?? part.geometry?.boundingSphere;
  let x = 0, y = 0, z = 0;
  if (b?.center) { x = b.center.x; y = b.center.y; z = b.center.z; }
  else if (b?.min) { x = (b.min.x + b.max.x) / 2; y = (b.min.y + b.max.y) / 2; z = (b.min.z + b.max.z) / 2; }
  const wx = p[0] * x + p[4] * y + p[8] * z + p[12], wz = p[2] * x + p[6] * y + p[10] * z + p[14];
  return (wx !== 0 || wz !== 0) && leftAloneAt(wx, wz);
}

export const leftAloneSpec = (spec: Any): boolean =>
  leftAlone(spec?.id) || leftAlone(spec?.b?.id) || (!!spec?.origin && leftAloneAt(spec.origin[0], spec.origin[2]));

export const reuseFor = (o: Any, parts?: readonly Any[]): boolean => reuse.on && !leftAloneRoot(o, parts);
export const reuseForSpec = (spec: Any): boolean => reuse.on && !leftAloneSpec(spec);

export function follow(ctx: Any): void {
  const I = ctx.services?.interiors, s = I?.inside, hero = I?.hero;
  let off = leftAlone(s?.building?.id) || leftAlone(s?.building?.interiorId) || leftAlone(s?.interior?.id)
    || leftAlone(s?.interior?.buildingId) || leftAlone(hero?.e?.id) || leftAlone(hero?.spec?.id);
  const p = ctx.services?.player?.position, c = ctx.camera?.matrixWorld?.elements;
  if (!off) off = (!!p && leftAloneAt(p.x, p.z, APPROACH)) || (!!c && leftAloneAt(c[12], c[14], APPROACH));
  reuse.on = !off;
}
