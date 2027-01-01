// Cascaded sun shadows: the game's Ultra layout (features/shadows/index.ts, sun.ts). Five 2048² maps; the nearest
// is redrawn every frame and the others on staggered cycles, or sooner when the view leaves their slack.

export const CSM = {
  splits: [10, 36, 120, 380, 1600], every: [1, 2, 4, 8, 16], slack: [0, 0.05, 0.06, 0.06, 0.1],
  cull: [0, 0.35, 1.5, 3.5, 10], reach: [220, 240, 300, 400, 700], fade: 0.2, soft: 3, search: 9, taps: 16, gate: 6,
  angle: 0.00465 * 1.4,
};
export const NC = CSM.splits.length;

function stagger(every) {
  const load = new Array(1680).fill(0);
  return every.map((e, i) => {
    if (e <= 1) return 0;
    let best = 0, least = Infinity;
    for (let p = 0; p < e; p++) { let c = 0; for (let t = p; t < load.length; t += e) c += load[t] * load[t]; if (c < least) { least = c; best = p; } }
    for (let t = best; t < load.length; t += e) load[t] += i + 1;
    return best;
  });
}

export class Cascades {
  /** rows: Float32Array receiving 16 floats per cascade at `at`. */
  constructor(G, size, sun, rows, at) {
    this.size = size; this.rows = rows; this.at = at; this.tick = 0; this.spread = 0; this.dirty = true; this.drawn = 0;
    this.phase = stagger(CSM.every);
    this.tex = G.tex('cascades', size, size, 'depth32float', { layers: NC, keep: true });
    const pad = (2 * CSM.taps * 0.75 + 4) / size; this.pad = pad;
    // Light basis: z toward the sun.
    const z = sun, up = Math.abs(z[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    this.X = nm(cr(up, z)); this.Y = cr(z, this.X); this.Z = z;
    let near = 0.1;
    this.slots = CSM.splits.map((far, i) => {
      const fade = far - (far - near) * (i === NC - 1 ? 0.3 : CSM.fade);
      const s = {
        near, far, fade, valid: false, r: 1, pos: [0, 0, 0], fwd: [0, 0, 0], k2: 0,
        // minCaster and far are hints a renderer or actor system may use to skip small or distant casters.
        out: { index: i, viewProj: new Float32Array(16), view: this.tex.t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }), size, near, far, minCaster: CSM.cull[i], texel: 0 },
      };
      near = fade;
      rows.set([-1e9, -2e9, 1, 1], at + i * 16 + 12);
      return s;
    });
    this.list = [];
  }

  update(f) {
    const list = this.list, e = f.proj, v = f.view, eye = f.eye;
    list.length = 0; this.tick++;
    const view = 1 / (e[0] * e[0]) + 1 / (e[5] * e[5]);
    if (view > this.spread + 1e-6 || view < this.spread * 0.6) this.spread = 1.1 ** Math.ceil(Math.log(view * 1.0005) / Math.log(1.1));
    const k2 = this.spread, fx = -v[2], fy = -v[6], fz = -v[10];
    for (let i = 0; i < NC; i++) {
      const s = this.slots[i], every = CSM.every[i];
      const moved = Math.hypot(s.pos[0] - eye[0], s.pos[1] - eye[1], s.pos[2] - eye[2]) + Math.sqrt(Math.max(0, 1 - (s.fwd[0] * fx + s.fwd[1] * fy + s.fwd[2] * fz))) * 1.4 * s.far;
      const due = !s.valid || this.dirty || every <= 1 || moved > s.r * CSM.slack[i] * 0.8 || s.k2 !== k2 || (this.tick + every - this.phase[i]) % every === 0;
      if (!due) continue;
      s.valid = true; s.k2 = k2;
      s.pos[0] = eye[0]; s.pos[1] = eye[1]; s.pos[2] = eye[2]; s.fwd[0] = fx; s.fwd[1] = fy; s.fwd[2] = fz;
      this.place(i, s, eye, k2);
      list.push(s.out);
    }
    this.dirty = false; this.drawn += list.length;
    return list;
  }

  place(i, s, eye, k2) {
    const { near, far } = s, X = this.X, Y = this.Y, Z = this.Z, size = this.size;
    const mid = Math.min(far, 0.5 * (far + near) * (1 + k2));
    const r = (s.r = Math.ceil(Math.sqrt(Math.max((far - mid) ** 2 + far * far * k2, (mid - near) ** 2 + near * near * k2)) * (1 + CSM.slack[i] + this.pad) * 4) / 4);
    const texel = (2 * r) / size, cx = eye[0] + s.fwd[0] * mid, cy = eye[1] + s.fwd[1] * mid, cz = eye[2] + s.fwd[2] * mid;
    const lx = Math.round((X[0] * cx + X[1] * cy + X[2] * cz) / texel) * texel, ly = Math.round((Y[0] * cx + Y[1] * cy + Y[2] * cz) / texel) * texel;
    const lz = Math.ceil(((Z[0] * cx + Z[1] * cy + Z[2] * cz) + r + CSM.reach[i]) / 8) * 8, range = 2 * r + CSM.reach[i] + 8;
    const m = s.out.viewProj;
    for (let a = 0; a < 3; a++) { m[a * 4] = X[a] / r; m[a * 4 + 1] = Y[a] / r; m[a * 4 + 2] = -Z[a] / range; m[a * 4 + 3] = 0; }
    m[12] = -lx / r; m[13] = -ly / r; m[14] = lz / range; m[15] = 1;
    s.out.texel = texel;
    const o = this.rows, k = this.at + i * 16, h = 0.5 / r;
    for (let a = 0; a < 3; a++) { o[k + a] = X[a] * h; o[k + 4 + a] = -Y[a] * h; o[k + 8 + a] = -Z[a]; }
    o[k + 3] = 0.5 - lx * h; o[k + 7] = 0.5 + ly * h; o[k + 11] = lz;
    o[k + 12] = far; o[k + 13] = s.fade; o[k + 14] = texel; o[k + 15] = range;
  }
}
