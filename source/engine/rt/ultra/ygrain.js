

import { fl } from '../shade-gpu.js';

const TUNE = {
  grain: 1.0,
  wide: 0.9,
  mottle: 0.8, scale: 0.27, blur: 0.4, own: 0.76,
  relief: 1.0,
  bias: 0.5,
  was: 0.3,
};

export function install(ctx, S, M) {
  if (!M || !S.ygrain?.tile) return;
  const on = (ctx.app.switch?.('ygrain') ?? { on: true }).on !== false, w = M.wgsl;
  M.wgsl = (c, C, X) => (on ? grain(w(c, C, X), S, !!ctx.shared.rTemporal) : earlier(w(c, C, X)));
}

export function earlier(code) {
  const k = (v) => (+v * TUNE.was).toFixed(3);
  return code.replace(/a = roadG\(\(t\.xy \* 2\.0 - 1\.0\) \* near, 1\.0 \+ \(\(t\.z \* t\.z \* 2\.0 - 1\.0\) \* ([\d.]+) \+ \(b \* b \* 2\.0 - 1\.0\) \* ([\d.]+)\)/,
    (_, x, y) => `a = roadG((t.xy * 2.0 - 1.0) * near, 1.0 + ((t.z * t.z * 2.0 - 1.0) * ${k(x)} + (b * b * 2.0 - 1.0) * ${k(y)})`);
}

export function grain(code, S, temporal) {
  const at = /      let k = [\d.e-]+;\n      let t = roadT\(roadL_ASPH, [^\n]*\n      let kb = k \* 0\.4;\n      let b = roadT\(roadL_ASPH, [^\n]*\n      a = roadG\([^\n]*\n/;
  const lay = '  droadHalf = H.x; droadLeft = A.x;\n';
  if (!at.test(code) || !code.includes(lay)) { console.warn('ygrain: unfamiliar road shader'); return earlier(code); }
  const k = 1 / S.ygrain.tile, g = k * (temporal ? 2 ** -TUNE.bias : 1);
  return code
    .replace('fn matRoadGround(', 'var<private> ygrainK: f32 = 1.0;\nfn matRoadGround(')
    .replace(lay, () => `${lay}  ygrainK = select(1.0, ${fl(TUNE.wide)}, A.z > 2.5);\n`)
    .replace(at, () => `      let k = ${fl(k)};
      let gx = F.c.dx * ${fl(g)}; let gy = F.c.dy * ${fl(g)};
      let t = roadT(roadL_ASPH, F.c.p * k, gx, gy);
      let turn = mat2x2f(0.6, -0.8, 0.8, 0.6);
      let b = roadT(roadL_ASPH, (turn * F.c.p) * (k * ${fl(TUNE.scale)}) + 0.31, turn * F.c.dx * (k * ${fl(TUNE.blur)}), turn * F.c.dy * (k * ${fl(TUNE.blur)})).z;
      let fine = (t.z * t.z * 2.0 - 1.0) * ${fl(TUNE.grain)} * ygrainK;
      let broad = clamp((b * b * 2.0 - 1.0) * ${fl(TUNE.mottle)}, -0.15, 0.18) * ${fl(TUNE.own)} * ygrainK;
      a = roadG((t.xy * 2.0 - 1.0) * (near * ${fl(TUNE.relief)}), max(1.0 + fine * near, 0.3) * (1.0 + broad * near), mix(0.5, t.w, near));
`);
}
