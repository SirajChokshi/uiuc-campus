// Culling changes of gc-ileaf. Settings ride in the spare limits of the seventh culling view:
// y scale on the distance at which trees change level, z the same for grass blades.
// 0 or 1 leaves distances as they are.
import { CU_VIEW } from '../render-cull.js';

const VIEW = 6;
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`cull: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };

export function knobs(cu, at, tree, grass) {
  const o = at + VIEW * CU_VIEW;
  cu[o + 1] = tree; cu[o + 2] = grass;
}

const KIND = /* wgsl */`
// 1 tree, 2 grass blades, 0 anything else.
fn ilKind(mat: u32, info: u32) -> u32 {
  if ((info & 3u) > 1u) { return 0u; }
  let o = T_MAT + mat * 4u; let w = tab[o + 1u].w; let f = w & 255u; let fl = w >> 8u;
  if (f != 3u && !(f == 0u && (fl & 128u) != 0u)) { return 0u; }
  let p = tab[o + 3u].w; let mark = (p >> 20u) & 15u; let md = (p >> 8u) & 15u;
  if (f == 0u) { return select(0u, 1u, (fl & 16u) == 0u && (mark == 11u || (p == 0u && (fl & 32u) != 0u))); }
  if (mark == 10u) {
    if (md >= 1u && md <= 4u) { return select(0u, 1u, (fl & 144u) == 128u); }
    if (md == 6u && (p >> 24u) == 0u) { return 2u; }
    return 0u;
  }
  return select(0u, 2u, (p & 255u) == 3u);
}
fn ilScale(mat: u32, info: u32) -> f32 {
  let s = U.views[${VIEW}].lim;
  let k = ilKind(mat, info);
  return max(select(select(1.0, s.z, k == 2u), s.y, k == 1u), 1.0);
}
fn ilOn() -> bool { return any(U.views[${VIEW}].lim.yz > vec2f(1.0)); }
`;

export function cullWGSL(src) {
  let s = swap(src, 'fn uTiny(', `${KIND}fn uTiny(`);
  // After gc-wcrown's own scale, when that is built in.
  const own = /if \(wcM\.y != 0u && wcTree\(tab\[T_LEVEL \+ wcM\.x\]\.x\)\) \{ d \*= wcLod\(\); \}/.exec(s);
  const scale = `if (ilOn()) { let ilM = tab[T_MODEL + m.x * 2u + 1u]; if (ilM.y != 0u) { let ilC = cl[tab[T_LEVEL + ilM.x].x]; d *= ilScale(ilC.mat, ilC.info); } }`;
  if (own) s = s.replace(own[0], () => `${own[0]}\n  ${scale}`);
  else s = swap(s, 'let d = distance(U.eye.xz, vec2f(x.a.w, x.c.w)) * knob().x;', `var d = distance(U.eye.xz, vec2f(x.a.w, x.c.w)) * knob().x;\n  ${scale}`);
  // Blades baked into cells.
  return swap(s, 'let d = distance(U.eye.xz, c.band.zw) * knob().x;', 'var d = distance(U.eye.xz, c.band.zw) * knob().x;\n  if (ilOn() && c.band.y < 1e8) { d *= ilScale(c.mat, c.info); }');
}
