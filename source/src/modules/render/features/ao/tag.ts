import { T, float, floor, max, saturate, type N } from '../../tsl.ts';
import { shaderTrait } from '../../../../core/seamless/uber.ts';


export const SOLID = 0, BLADES = 1, LEAVES = 2, HAIR = 3;

export const MOVER = 256;
const GRASS = /(^|[:_\s-])(grass|blades?)($|[:_\s-])/i;
shaderTrait((m, o) => (!m.userData?.ownLight && GRASS.test(o.name ?? '') ? 'blades' : ''));

export function writeTag(b: N) {
  tagOf(b);
  if (b.context.envMover) b.context.envWritten = float(b.context.envWritten ?? 1).sub(MOVER / 2048);
}

function tagOf(b: N) {
  const m = b.material, R = b.context.reflectedLight;
  const leaf: N = m.leaf?.isNode ? m.leaf : null, hair: N = m.surfHair?.isNode ? m.surfHair : null;
  const blades = !leaf && !hair && GRASS.test(b.object?.name ?? '');
  const key: N = b.context.envKey;
  if (!key && !leaf && !hair && !blades) return;
  let code: N = float(blades ? BLADES * 64 : 0);
  if (key) {
    const total = T.luminance(R.directDiffuse.add(R.directSpecular).add(R.indirectDiffuse).add(R.indirectSpecular).add(T.emissive));
    code = code.add(floor(saturate(T.luminance(max(key, 0)).div(max(total, 1e-4))).mul(63).add(0.5)));
  }
  if (leaf) code = code.add(T.step(0.5, float(leaf)).mul(LEAVES * 64));
  else if (hair) code = code.add(T.step(0.5, float(hair)).mul(HAIR * 64));
  b.context.envWritten = float(1).sub(code.div(2048));
}

export function readTag(a: N, spare: N): { sun: N; kind: N; own: N } {
  return tagAt(a.add(T.step(a, 1 - (MOVER - 0.5) / 2048).mul(T.step(1 - (2 * MOVER - 0.5) / 2048, a)).mul(MOVER / 2048)), spare);
}

function tagAt(a: N, spare: N): { sun: N; kind: N; own: N } {
  const own = T.step(a, 0.75).toVar();
  const code = floor(a.oneMinus().mul(2048).add(0.5)).clamp(0, 255).mul(own.oneMinus()).toVar();
  const kind = floor(code.add(0.5).div(64)).toVar();
  return { sun: code.sub(kind.mul(64)).div(63).add(saturate(spare).mul(own)).toVar(), kind, own };
}
