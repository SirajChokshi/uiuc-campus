// Additions to the culling shader for frames drawn from indoors. With their knobs at zero culling is unchanged.
//   carve   clusters whose bounds reach the volume cleared of scenery are listed, so that only those are searched.
// Knobs ride in spare limits of culling views 8 to 10. View 11's belongs to wtrunk.
import { CU_VIEW, G } from './render-cull.js';
import { swap } from './instreet-pass.js';

/** Entries listed per phase, and the spare counter words that count them. */
export const LIST = 8192, COUNT = [10, 11];
/** First of the three culling views whose spare limits carry the bounds. */
export const VIEW = 8;

/** Writes the bounds of the volume, or clears them. `at` is where the main view's limits start. */
export function knobs(cu, at, box) {
  const b = at + VIEW * CU_VIEW, c = b + CU_VIEW, e = c + CU_VIEW;
  cu[e + 1] = box ? 1 : 0;
  if (!box) return;
  cu[b + 1] = box[0]; cu[b + 2] = box[1]; cu[b + 3] = box[2];
  cu[c + 1] = box[3]; cu[c + 2] = box[4]; cu[c + 3] = box[5];
}

/** `list`: first counter word of the two lists. */
export function carveWGSL(s, list) {
  const put = /ent\[i\] = E\([^;]*\);/;
  if (!put.test(s)) throw new Error('culling has another shape');
  s = swap(s, 'fn emit(', `fn isList(i: u32, kind: u32, c: Cl, inst: u32, p: vec3f) {
  if (U.views[${VIEW + 2}].lim.y <= 0.0 || kind >= 8u) { return; }
  let lo = U.views[${VIEW}].lim.yzw; let hi = U.views[${VIEW + 1}].lim.yzw;
  // The sphere holds every vertex of the cluster.
  var r = c.s.w;
  if (inst != NONE) { r *= scaleOf(xf(inst)); }
  r = r * 1.01 + 0.05;
  if (any(p + r < lo) || any(p - r > hi)) { return; }
  let late = select(0u, 1u, kind == 3u || kind == 4u || kind == 6u || (kind == 2u && mode(2u)));
  let j = atomicAdd(&ctr[CG + ${COUNT[0]}u + late], 1u);
  if (j < ${LIST}u) { atomicStore(&ctr[${list}u + late * ${LIST}u + j], i); }
}
fn emit(`);
  return s.replace(put, (m) => `${m}\n  isList(i, kind, c, inst, p);`);
}

/** inlight's carving shader, walking only the listed entries. */
export function listedWGSL(code, list) {
  let s = swap(code, 'fn run(g: u32, groups: u32, from_: u32) {\n  let total = min(ctr[CG], M0.size.z);', `fn run(g: u32, groups: u32, from_: u32, late: u32) {
  let listed = ctr[CG + ${COUNT[0]}u + late];
  let all = listed > ${LIST}u;
  let total = select(listed, min(ctr[CG], M0.size.z), all);`);
  s = swap(s, 'for (var i = from_ + (g >> 4u); i < total; i += groups * 4u) {\n    let e = ent[i];',
    `for (var j = select(0u, from_, all) + (g >> 4u); j < total; j += groups * 4u) {
    var i = j;
    if (!all) { i = ctr[${list}u + late * ${LIST}u + j]; }
    let e = ent[i];`);
  s = swap(s, 'run(g.x, 1024u, 0u)', `run(g.x, ${GROUPS}u, 0u, 0u)`);
  return swap(s, /run\(g\.x, 1024u, (ctr\[[^\]]*\])\)/, `run(g.x, ${GROUPS}u, ctr[CG + ${G.early}u], 1u)`);
}
export const GROUPS = 256;
