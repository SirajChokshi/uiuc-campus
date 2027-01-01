// Blends a handover in through the history the temporal resolve already keeps, for surfaces that have no fading
// pipeline. The new level is drawn whole from the first frame, so every pixel shows one level or a mix of both.
// A grid of 12 x 8 screen tiles says where, at what depths and how fast. It rides in the vehicle slots of the
// resolve's uniform block, which resolves with motion vectors never read. The resolve is patched at load.

import { Gpu } from './shade-gpu.js';
import { landmarkDepth } from './steady-exit-depth.js';

export const GW = 12, GH = 8;
const HEAD = 8, BYTES = (HEAD + GW * GH) * 16, NEAR = 0.2, C = new Float32Array(24);
const BODY = 'body: array<RtaaBody, 12>,';
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`latefade: anchor missing: ${a.slice(0, 50)}`); return s.replace(a, () => b); };

/** Weight of this frame's image for a linear blend, `t` seconds into `secs`. */
export const weight = (t, dt, secs) => Math.min(1, dt / Math.max(dt, secs - t + dt));

export function blendWGSL(src) {
  if (!src.includes(BODY) || !src.includes('rtaaMove') || src.includes('rtaaU.body[')) throw new Error('cover fade: resolve has another shape');
  let s = swap(src, BODY, 'body: array<vec4f, 96>,').replaceAll('rtaaU.opt.z', '(rtaaU.opt.z - 2.0 * floor(rtaaU.opt.z * 0.5))');
  s = swap(s, '@fragment fn fs(', `fn cfBlend(uv: vec2f, z: f32, speed: f32, paved: bool) -> f32 {
  if (rtaaU.opt.z < 1.5) { return 1.0; }
  let t = min(vec2u(uv * vec2f(${GW}.0, ${GH}.0)), vec2u(${GW - 1}u, ${GH - 1}u));
  let e = rtaaU.body[t.y * ${GW}u + t.x];
  if (e.z <= 0.0 || z < e.x || z > e.y) { return 1.0; }
  // Under fast motion the history drifts, so it is given up sooner. Paving stays in its plane and holds on longer.
  return mix(e.z, 1.0, smoothstep(select(12.0, 40.0, paved), select(40.0, 90.0, paved), speed));
}
@fragment fn fs(`);
  s = swap(s, '  let res = mix(hc, c, a);', `  var res = mix(hc, c, a);
  if (cls == RTAA_WORLD) {
    let cfW = cfBlend(i.uv, lin, length(px), rtaaPaved(fam));
    if (cfW < 1.0) {
      let cfOff = abs(h - hc);
      let cfK = smoothstep(0.0, 0.02, max(cfOff.x, max(cfOff.y, cfOff.z)));
      res = mix(res, mix(h, c, cfW), cfK);
    }
  }`);
  return s;
}

/** Called before the lighting is built. */
export function coverBlend(app) {
  const st = { on: false, why: '', patched: 0, frames: 0, tiles: 0 };
  const bufs = new Set(), grid = new Float32Array(GW * GH * 4), flag = new Float32Array(1);
  const P = Gpu.prototype, pass0 = P.pass, bind0 = P.bind;
  const patched = new WeakSet();
  P.pass = function (label, code, ...rest) {
    if (typeof label === 'string' && /^(rtaa-(resolve|lean)-mv|up2-(resolve|lean))$/.test(label) && typeof code === 'string') {
      if (code.includes('fn lfBlend(')) return pass0.call(this, label, code, ...rest);
      try {
        if (!code.includes('fn rtaaPaved(')) throw new Error('cover fade: resolve has another shape');
        const out = pass0.call(this, label, blendWGSL(code), ...rest);
        patched.add(out); st.patched++;
        return out;
      } catch (e) { st.why = String(e?.message ?? e); }
    }
    return pass0.call(this, label, code, ...rest);
  };
  P.bind = function (pipe, list, ...rest) {
    if (patched.has(pipe) && list?.[0]?.size === BYTES) { bufs.add(list[0]); st.on = true; }
    return bind0.call(this, pipe, list, ...rest);
  };
  let was = false;
  const q = app.device.queue;
  const regions = app.switch?.('c-r-taa-regions'), all = app.switch?.('c-r-taa-all'), motion = app.switch?.('g-motion');
  const api = {
    st, grid,
    ready: () => st.on && all?.on !== false && motion?.on !== false,
    clear() { for (let i = 0; i < grid.length; i += 4) { grid[i] = 1e9; grid[i + 1] = 0; grid[i + 2] = 1; grid[i + 3] = 0; } },
    /** Marks the tiles a box covers. */
    mark(m, v, lo, hi, w, open) {
      let x0 = 1, y0 = 1, x1 = -1, y1 = -1, z0 = 1e9, z1 = 0;
      for (let k = 0; k < 8; k++) {
        const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2];
        const d = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
        z0 = Math.min(z0, d); z1 = Math.max(z1, d);
        C[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        C[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        C[k * 3 + 2] = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (C[k * 3 + 2] < NEAR) continue;
        const sx = C[k * 3] / C[k * 3 + 2], sy = C[k * 3 + 1] / C[k * 3 + 2];
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      if (x1 < x0) return;
      // Edges that cross the near plane, as the ground under the eye does.
      for (let k = 0; k < 8; k++) for (let e = 1; e < 8; e <<= 1) {
        if (k & e) continue;
        const i = k * 3, j = (k | e) * 3, a = C[i + 2], b = C[j + 2];
        if ((a < NEAR) === (b < NEAR)) continue;
        const t = (NEAR - a) / (b - a), sx = (C[i] + (C[j] - C[i]) * t) / NEAR, sy = (C[i + 1] + (C[j + 1] - C[i + 1]) * t) / NEAR;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return;
      const a = Math.max(0, Math.floor((x0 + 1) * 0.5 * GW)), b = Math.min(GW - 1, Math.floor((x1 + 1) * 0.5 * GW));
      const c = Math.max(0, Math.floor((1 - y1) * 0.5 * GH)), d = Math.min(GH - 1, Math.floor((1 - y0) * 0.5 * GH));
      const near = Math.max(0, z0 - 1), far = open ? 1e9 : z1 + 1;
      for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
        const o = (y * GW + x) * 4;
        grid[o] = Math.min(grid[o], near); grid[o + 1] = Math.max(grid[o + 1], far); grid[o + 2] = Math.min(grid[o + 2], w);
      }
    },
    /** After the resolve's own uniforms are written. */
    send(on) {
      if (!st.on || (!on && !was)) return;
      if (on) {
        for (let i = 0; i < grid.length; i += 4) if (grid[i + 1] === 0) grid[i + 2] = 0; else st.tiles++;
        st.frames++;
      }
      flag[0] = (regions?.on === false ? 0 : 1) + (on ? 2 : 0);
      for (const b of bufs) {
        if (on) q.writeBuffer(b, HEAD * 16, grid);
        q.writeBuffer(b, 120, flag);
      }
      was = on;
    },
  };
  landmarkDepth(api, GW, GH);
  api.clear();
  return api;
}
