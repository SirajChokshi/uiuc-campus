// Cascade placement for r-shadow. Each cascade is fitted tightly, in light space, to the slice of the view it
// serves, where the baseline wraps that slice in a sphere. The uniform rows keep the layout `shVis` reads.
import { CSM, NC } from '../shade-csm.js';

export const LAYOUT = {
  /** The first cascade holds the whole car (about 4-9 m ahead) and the road around it. */
  splits: [12.5, 34, 100, 320, 1600],
  every: [1, 2, 4, 8, 16],
  /** Margin around cached cascades, as a share of their half width. */
  slack: [0, 0.04, 0.05, 0.06, 0.08],
  cull: [0, 0.3, 1.2, 3, 10],
  reach: [220, 240, 300, 400, 700],
  fade: 0.15,
  /** Widest ratio between the two sides of a cascade's box. */
  stretch: 1.4,
  /** Growth step of a cascade's size, so that turning rescales texels rarely. */
  step: 1.08,
  /** Texels kept clear at the border for the filter. */
  border: 16,
};

/** Call from `setup`, before the cascades are built. */
export function configure() {
  for (const k of ['splits', 'every', 'slack', 'cull', 'reach']) CSM[k].splice(0, NC, ...LAYOUT[k]);
  CSM.fade = LAYOUT.fade;
}

const LOG = Math.log(LAYOUT.step);
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const quant = (r) => LAYOUT.step ** Math.ceil(Math.log(r) / LOG);

/** Takes over placement of the baseline's `Cascades`. While `redraws()` is false, drawn cascades are kept. */
export function install(csm, redraws = () => true) {
  if (csm.rsh) return;
  const { X, Y, Z, size, rows, at } = csm;
  const S = csm.slots.map(() => ({ x: 0, y: 0, rx: 0, ry: 0, z0: 0, z1: 0 }));
  csm.rsh = S;
  const B = new Float64Array(6);

  csm.update = function (f) {
    const list = csm.list, e = f.proj, v = f.view, eye = f.eye;
    list.length = 0; csm.tick++;
    if (!csm.dirty && !redraws()) return list;
    const tx = 1 / e[0], ty = 1 / e[5];
    // Camera axes in light space.
    const rx = dot(X, v[0], v[4], v[8]) * tx, ry = dot(Y, v[0], v[4], v[8]) * tx, rz = dot(Z, v[0], v[4], v[8]) * tx;
    const ux = dot(X, v[1], v[5], v[9]) * ty, uy = dot(Y, v[1], v[5], v[9]) * ty, uz = dot(Z, v[1], v[5], v[9]) * ty;
    const fx = -dot(X, v[2], v[6], v[10]), fy = -dot(Y, v[2], v[6], v[10]), fz = -dot(Z, v[2], v[6], v[10]);
    const ex = Math.abs(rx) + Math.abs(ux), ey = Math.abs(ry) + Math.abs(uy), ez = Math.abs(rz) + Math.abs(uz);
    const ox = dot(X, eye[0], eye[1], eye[2]), oy = dot(Y, eye[0], eye[1], eye[2]), oz = dot(Z, eye[0], eye[1], eye[2]);

    for (let i = 0; i < NC; i++) {
      const s = csm.slots[i], q = S[i], every = LAYOUT.every[i];
      // The first cascade also covers what lies beside and just behind the eye.
      const n = i === 0 ? 0 : s.near, fr = s.far;
      B[0] = ox + Math.min(fx * n - ex * n, fx * fr - ex * fr); B[1] = ox + Math.max(fx * n + ex * n, fx * fr + ex * fr);
      B[2] = oy + Math.min(fy * n - ey * n, fy * fr - ey * fr); B[3] = oy + Math.max(fy * n + ey * n, fy * fr + ey * fr);
      B[4] = oz + Math.min(fz * n - ez * n, fz * fr - ez * fr); B[5] = oz + Math.max(fz * n + ez * n, fz * fr + ez * fr);
      const mx = (q.rx * 2 * LAYOUT.border) / size, my = (q.ry * 2 * LAYOUT.border) / size;
      const inside = B[0] >= q.x - q.rx + mx && B[1] <= q.x + q.rx - mx && B[2] >= q.y - q.ry + my && B[3] <= q.y + q.ry - my && B[4] >= q.z0 && B[5] <= q.z1;
      const due = !s.valid || csm.dirty || every <= 1 || !inside || (csm.tick + every - csm.phase[i]) % every === 0;
      if (!due) continue;
      s.valid = true;

      const grow = (1 + LAYOUT.slack[i]) / (1 - (4 * (LAYOUT.border + 2)) / size);
      let hx = ((B[1] - B[0]) / 2) * grow, hy = ((B[3] - B[2]) / 2) * grow;
      hx = Math.max(hx, hy / LAYOUT.stretch); hy = Math.max(hy, hx / LAYOUT.stretch);
      // Hold a size until it is clearly too large.
      if (hx > q.rx || hx < q.rx / (LAYOUT.step * LAYOUT.step)) q.rx = quant(hx);
      if (hy > q.ry || hy < q.ry / (LAYOUT.step * LAYOUT.step)) q.ry = quant(hy);
      const dx = (2 * q.rx) / size, dy = (2 * q.ry) / size;
      q.x = Math.round((B[0] + B[1]) / 2 / dx) * dx; q.y = Math.round((B[2] + B[3]) / 2 / dy) * dy;
      const R = Math.max(q.rx, q.ry), spare = R * 0.25 + 2;
      const top = Math.ceil((B[5] + spare + LAYOUT.reach[i]) / 8) * 8, range = Math.ceil((top - B[4] + spare) / 8) * 8;
      q.z0 = top - range + 0.5; q.z1 = top - LAYOUT.reach[i] * 0.5;
      s.r = R;

      const m = s.out.viewProj, texel = Math.max(dx, dy);
      for (let a = 0; a < 3; a++) { m[a * 4] = X[a] / q.rx; m[a * 4 + 1] = Y[a] / q.ry; m[a * 4 + 2] = -Z[a] / range; m[a * 4 + 3] = 0; }
      m[12] = -q.x / q.rx; m[13] = -q.y / q.ry; m[14] = top / range; m[15] = 1;
      s.out.texel = texel;
      const k = at + i * 16, sx = 0.5 / q.rx, sy = 0.5 / q.ry;
      for (let a = 0; a < 3; a++) { rows[k + a] = X[a] * sx; rows[k + 4 + a] = -Y[a] * sy; rows[k + 8 + a] = -Z[a]; }
      rows[k + 3] = 0.5 - q.x * sx; rows[k + 7] = 0.5 + q.y * sy; rows[k + 11] = top;
      rows[k + 12] = s.far; rows[k + 13] = s.fade; rows[k + 14] = texel; rows[k + 15] = range;
      list.push(s.out);
    }
    csm.dirty = false; csm.drawn += list.length;
    return list;
  };
  csm.dirty = true;
}
