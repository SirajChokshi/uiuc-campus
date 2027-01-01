// Projects scenery relative to the eye.
//
// `V.viewProj * vec4f(p, 1.0)` adds terms as large as the distance from the world's origin. Two kilometres out each
// rounds to a quarter of a millimetre, and with depth running from 0 at a near plane of 0.1 m that error grows with
// the square of the distance: surfaces a few millimetres apart then trade places when seen from above. Here the eye
// is subtracted first and the rest is projected by a matrix built in double precision. The depth that results means
// the same as before, so everything reading it is unchanged. ?reldepth=0 keeps the old transform.

const VIEW = 'struct View { viewProj: mat4x4f, eye: vec4f };';
const OLD = 'o.clip = V.viewProj * vec4f(p, 1.0);';
/** Float offset of the relative matrix inside a view's 256 bytes. */
export const AT = 20;

export const CLIP_WGSL = 'fn buClip(p: vec3f) -> vec4f { return V.rel * vec4f(p - V.origin.xyz, 1.0); }';

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`bringup-depth: anchor missing: ${a}`); return s.replace(a, b); };
/** The frame declarations with room for the relative matrix, and the draw code using it. */
export const relativeHead = (code) => swap(code, VIEW, `struct View { viewProj: mat4x4f, eye: vec4f, rel: mat4x4f, origin: vec4f };\n${CLIP_WGSL}`);
export const relativeDraw = (code) => swap(code, OLD, 'o.clip = buClip(p);');

/**
 * Writes into out[o..] the matrix taking offsets from `eye` to the clip space of `viewProj`.
 * False when `viewProj` is not `proj * view` seen from `eye`.
 */
export function relativeMatrix(proj, view, viewProj, eye, out, o = 0) {
  if (!proj || !view) return false;
  const t = [0, 0, 0];
  for (let r = 0; r < 3; r++) {
    const a = view[r] * eye[0], b = view[4 + r] * eye[1], c = view[8 + r] * eye[2];
    t[r] = a + b + c + view[12 + r];
    // Only rounding of the view's translation is forgiven.
    if (Math.abs(t[r]) > 1e-6 * (Math.abs(a) + Math.abs(b) + Math.abs(c) + 10)) return false;
  }
  if (view[3] || view[7] || view[11] || view[15] !== 1) return false;
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
    const v = proj[r] * view[c * 4] + proj[4 + r] * view[c * 4 + 1] + proj[8 + r] * view[c * 4 + 2];
    if (Math.abs(v - viewProj[c * 4 + r]) > 1e-4 * (1 + Math.abs(v))) return false;
    out[o + c * 4 + r] = v;
  }
  for (let r = 0; r < 4; r++) {
    const v = proj[12 + r] + proj[r] * t[0] + proj[4 + r] * t[1] + proj[8 + r] * t[2];
    const w = viewProj[r] * eye[0] + viewProj[4 + r] * eye[1] + viewProj[8 + r] * eye[2] + viewProj[12 + r];
    if (Math.abs(v - w) > 0.05 + 1e-3 * Math.abs(v)) return false;
    out[o + 12 + r] = v;
  }
  return true;
}

/**
 * Applied to the source every variant of the scenery shader derives from, so that all of them agree on depth.
 * `app.relDepth.on = false` returns to the world-space transform while running.
 */
export function steadyDepth(app) {
  const info = (app.relDepth = { on: app.Q?.get('reldepth') !== '0', missed: 0 });
  if (!info.on) return { info, head: String, draw: String, set() {} };
  return {
    info, head: relativeHead, draw: relativeDraw,
    set(f, out, o) {
      const k = o + AT + 16, e = f.eye;
      if (!info.on) { out.set(f.viewProj, o + AT); out[k] = out[k + 1] = out[k + 2] = 0; return; }
      out[k] = e[0]; out[k + 1] = e[1]; out[k + 2] = e[2];
      if (relativeMatrix(f.proj, f.view, f.viewProj, e, out, o + AT)) return;
      // A transform not made of `proj` and `view` is moved to the eye as it is.
      info.missed++;
      const M = f.viewProj;
      out.set(M, o + AT);
      for (let r = 0; r < 4; r++) out[o + AT + 12 + r] = M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2] + M[12 + r];
    },
  };
}
