// Culling changes for trees, recognised in the culling shader by their materials.
//
// fade   Levels of a tree cross-fade over a fixed time once the eye crosses the switch, in place of a fade spread
//        over ±8% of the switch distance. The fade stays inside that same band: it starts early by half the
//        distance the eye covers during it, and distance bounds finish it before the band ends. Both levels of a
//        switch read one record, keyed by the trunk's place and the switch distance.
// order  The depth bins of the cutout buckets span 6 to 136 m, where foliage is drawn, in place of 0.5 m to 5.8 km.
// lod    Opt-in scale on the distance at which trees change level.
//
// Settings ride in the spare limits of the second and third culling views; see `knobs`.
import { CU_VIEW } from '../render-cull.js';

export const FADE = 1, ORDER = 2;
const SLOTS = 8192, WORDS = 4; // per slot, two halves of [tag, state]
export const STATE_WORDS = SLOTS * WORDS;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`cull: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };

/** Writes this frame's settings. `at` is where the main view's limits start. */
export function knobs(cu, at, flags, frame, step, lod, vx, vz, secs) {
  const a = at + CU_VIEW, b = a + CU_VIEW;
  cu[a + 1] = flags; cu[a + 2] = frame; cu[a + 3] = step;
  cu[b + 1] = lod; cu[b + 2] = vx; cu[b + 3] = vz;
  cu[b + CU_VIEW + 1] = secs;
}

function fadeWGSL(at) {
  return /* wgsl */`
fn wcHash(v: u32) -> u32 { var x = v; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
fn wcNear(d: f32, e: f32) -> bool { let h = uHalf(e); return h > 0.0 && abs(d - e) < h; }

/** Share of the far level at switch e, 0..1. Every caller in one frame gets the same answer. */
fn wcPhase(root: vec2f, d: f32, e: f32) -> f32 {
  let h = uHalf(e);
  let u = (d - e) / h;
  // hide.js keeps a flag in the lowest bit of an instance's far limit.
  let key = wcHash(bitcast<u32>(root.x) ^ wcHash(bitcast<u32>(root.y) ^ wcHash(bitcast<u32>(e) >> 1u)));
  let tag = wcHash(key ^ 0x9e3779b9u) | 1u;
  let frame = u32(U.views[1].lim.z); let last = (frame - 1u) & 0xffffu;
  let wn = (frame & 1u) * 2u; let ww = wn ^ 2u;
  // Two places per switch. The choice reads only last frame's records, so every caller agrees.
  let s0 = ${at}u + (key & ${SLOTS - 1}u) * ${WORDS}u; let s1 = ${at}u + ((key >> 16u) & ${SLOTS - 1}u) * ${WORDS}u;
  let t0 = atomicLoad(&ctr[s0 + ww]); let t1 = atomicLoad(&ctr[s1 + ww]);
  let v0 = atomicLoad(&ctr[s0 + ww + 1u]); let v1 = atomicLoad(&ctr[s1 + ww + 1u]);
  let l0 = (v0 >> 16u) == last && t0 != 0u; let l1 = (v1 >> 16u) == last && t1 != 0u;
  var slot = s0; var st = v0; var held = true;
  if (!(l0 && t0 == tag)) {
    if (l1 && t1 == tag) { slot = s1; st = v1; } else { held = false; if (l0) { slot = s1; } }
  }
  let now = slot + wn;
  var p: f32; var goal: bool;
  if (!held) {
    goal = u >= 0.0; p = select(0.0, 1.0, goal);
  } else {
    p = f32(st & 0x7fffu) / 32767.0; goal = (st & 0x8000u) != 0u;
    // Speed away from the trunk, in half bands a second.
    let away = -dot(normalize(root - U.eye.xz + vec2f(1e-4, 0.0)), U.views[2].lim.zw) * knob().x * wcLod() / h;
    let lead = clamp(away * U.views[3].lim.y * 0.5, -0.9, 0.9);
    // An early switch is undone only by moving back, or once the eye is well past the switch.
    if (!goal) { goal = u > 0.25 || (away > 0.1 && u > -max(lead, 0.0)); }
    else { goal = !(u < -0.25 || (away < -0.1 && u < -min(lead, 0.0))); }
    let step = U.views[1].lim.w;
    p = select(max(p - step, 0.0), min(p + step, 1.0), goal);
  }
  p = clamp(p, saturate(u), saturate(u + 1.0));
  atomicStore(&ctr[now], tag);
  atomicStore(&ctr[now + 1u], ((frame & 0xffffu) << 16u) | select(0u, 0x8000u, goal) | u32(round(p * 32767.0)));
  return p;
}
/** Fade code of a level with band b, in the form uFadeOf gives. */
fn wcCode(root: vec2f, d: f32, b: vec2f) -> u32 {
  if (wcNear(d, b.x)) { let q = u32(wcPhase(root, d, b.x) * 128.0); return select(select(q, 0u, q >= 128u), 255u, q == 0u); }
  if (wcNear(d, b.y)) { let q = u32(wcPhase(root, d, b.y) * 128.0); return select(select(128u + q, 255u, q >= 128u), 0u, q == 0u); }
  return select(255u, 0u, uHard(d, b));
}
/** Whether cluster ci of an instance takes the band of its level, so that the level's code holds for it. */
fn wcWhole(inst: u32, ci: u32, cb: vec2f, ib: vec2f) -> bool {
  if (cb.x <= ib.x && cb.y >= ib.y) { return true; }
  let h = tab[T_MODEL + tab[T_INST + inst * 4u + 3u].x * 2u + 1u];
  for (var k = 0u; k < h.y; k++) {
    let l = tab[T_LEVEL + h.x + k];
    if (ci >= l.x && ci < l.x + l.y) { let lb = bitcast<vec2f>(l.zw); return cb.x <= max(lb.x, ib.x) && cb.y >= min(lb.y, ib.y); }
  }
  return false;
}
`;
}

/** `at`: first counter word of the fade records, or -1 for none. */
export function cullWGSL(src, { at = -1, order = false, lod = false } = {}) {
  let s = src;
  const timed = at >= 0;
  s = swap(s, 'fn uTiny(', `fn wcOn(f: u32) -> bool { return (u32(U.views[1].lim.y) & f) != 0u; }
fn wcLod() -> f32 { return ${lod ? 'max(U.views[2].lim.y, 1.0)' : '1.0'}; }
/** Crowns, impostors and bark moved by the tree vertex hook. */
fn wcTree(ci: u32) -> bool {
  let c = cl[ci];
  if ((c.info & 32u) == 0u || (c.info & 3u) > 1u) { return false; }
  let o = T_MAT + c.mat * 4u; let w = tab[o + 1u].w; let p = tab[o + 3u].w;
  let f = w & 255u; let fl = w >> 8u; let mark = (p >> 20u) & 15u; let md = (p >> 8u) & 15u;
  if ((fl & 144u) != 128u) { return false; }
  if (f == 3u) { return mark == 10u && md >= 1u && md <= 4u; }
  return f == 0u && (mark == 11u || (p == 0u && (fl & 32u) != 0u));
}
${timed ? fadeWGSL(at) : ''}fn uTiny(`);

  if (lod) s = swap(s, 'let d = distance(U.eye.xz, vec2f(x.a.w, x.c.w)) * knob().x;', `var d = distance(U.eye.xz, vec2f(x.a.w, x.c.w)) * knob().x;
  let wcM = tab[T_MODEL + m.x * 2u + 1u];
  if (wcM.y != 0u && wcTree(tab[T_LEVEL + wcM.x].x)) { d *= wcLod(); }`);

  if (timed) {
    // Records advance whether or not the tree is in view, so that turning toward it finds them settled.
    s = swap(s, 'if (mask == 0u) { return; }', `let wcRoot = vec2f(x.a.w, x.c.w);
  var wcT = false;
  if (wcOn(${FADE}u) && knob().z > 0.0) {
    let wcB = vec2f(max(band.x, hb.x), min(band.y, hb.y));
    if (wcNear(d, wcB.x) || wcNear(d, wcB.y) || h.y > 1u) {
      let wcF = tab[T_LEVEL + h.x].x;
      wcT = (cl[wcF].info & 16u) != 0u && wcTree(wcF);
      if (wcT && mask == 0u) { for (var k = 0u; k < h.y; k++) { let lb = bitcast<vec2f>(tab[T_LEVEL + h.x + k].zw); _ = wcCode(wcRoot, d, vec2f(max(band.x, lb.x), min(band.y, lb.y))); } }
    }
  }
  if (mask == 0u) { return; }`);
    s = swap(s, '    if (!uIn(d, lb)) { continue; }\n', `    if (!uIn(d, lb)) { continue; }
    var wcC = 0u;
    if (wcT) {
      let code = wcCode(wcRoot, d, vec2f(max(band.x, lb.x), min(band.y, lb.y)));
      wcC = (1u << 28u) | (code << 20u);
      if (code == 255u && !uHard(d, vec2f(max(band.x, lb.x), min(band.y, lb.y)))) { continue; }
    }
`);
    s = swap(s, 'work[o + 2u] = min(CHUNK, l.y - j * CHUNK) | (mask << 8u);', 'work[o + 2u] = min(CHUNK, l.y - j * CHUNK) | (mask << 8u) | wcC;');
    s = swap(s, 'uFade = uFadeOf(d, b, (c.info & 16u) != 0u);', `uFade = uFadeOf(d, b, (c.info & 16u) != 0u);
    if ((w & (1u << 28u)) != 0u && (c.info & 16u) != 0u && wcWhole(inst, ci, c.band.xy, ib)) { uFade = (w >> 20u) & 255u; }`);
    s = swap(s, 'let mask = w >> 8u;', 'let mask = (w >> 8u) & 0xfffu;');
  }

  if (order) s = swap(s, 'let k = clamp(log2(max(dist, 0.5) * 2.0) / 13.5, 0.0, 0.9999);', `var k = clamp(log2(max(dist, 0.5) * 2.0) / 13.5, 0.0, 0.9999);
    if ((kind == 1u || kind == 4u) && wcOn(${ORDER}u)) { k = clamp(log2(max(dist, 6.0) / 6.0) / 4.5, 0.0, 0.9999); }`);
  return s;
}
