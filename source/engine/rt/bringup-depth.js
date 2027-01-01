



const VIEW = 'struct View { viewProj: mat4x4f, eye: vec4f };';
const OLD = 'o.clip = V.viewProj * vec4f(p, 1.0);';
export const AT = 20;

export const CLIP_WGSL = 'fn buClip(p: vec3f) -> vec4f { return V.rel * vec4f(p - V.origin.xyz, 1.0); }';

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`bringup-depth: anchor missing: ${a}`); return s.replace(a, b); };
export const relativeHead = (code) => swap(code, VIEW, `struct View { viewProj: mat4x4f, eye: vec4f, rel: mat4x4f, origin: vec4f };\n${CLIP_WGSL}`);
export const relativeDraw = (code) => swap(code, OLD, 'o.clip = buClip(p);');

export function relativeMatrix(proj, view, viewProj, eye, out, o = 0) {
  if (!proj || !view) return false;
  const t = [0, 0, 0];
  for (let r = 0; r < 3; r++) {
    const a = view[r] * eye[0], b = view[4 + r] * eye[1], c = view[8 + r] * eye[2];
    t[r] = a + b + c + view[12 + r];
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
      info.missed++;
      const M = f.viewProj;
      out.set(M, o + AT);
      for (let r = 0; r < 4; r++) out[o + AT + 12 + r] = M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2] + M[12 + r];
    },
  };
}
