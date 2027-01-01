import { DoubleSide, FrontSide, type MeshStandardMaterial } from 'three/webgpu';

export function lineCloth(pieces: { material: MeshStandardMaterial }[]): number {
  let lined = 0;
  for (const { material: m } of pieces) {
    if (m.side !== FrontSide || m.alphaTest > 0 || m.transparent || !/^(body|character|human|$)/i.test(m.name)) continue;
    m.side = DoubleSide;
    lined++;
  }
  return lined;
}
