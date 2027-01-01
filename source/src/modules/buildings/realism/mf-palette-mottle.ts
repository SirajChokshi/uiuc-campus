
const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const TONES = [[0.9, 0.875, 0.87], [0.955, 0.92, 0.915], [0.975, 0.975, 0.985], [1.03, 1.02, 1.0], [1.05, 1.06, 1.075], [1.09, 1.105, 1.12]];

function blot(x: number, y: number, s: number) {
  const i = Math.floor(x), j = Math.floor(y), u = sm(0, 1, x - i), v = sm(0, 1, y - j);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return 2 * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) - 1;
}

function deal(at: [number, number][]): number[] {
  const N = at.length, mid = (TONES.length - 1) / 2;
  const t = Array.from({ length: N }, (_, i) => i).sort((a, b) => hash(a, 0, 1) - hash(b, 0, 1)).map((k) => Math.floor((k * TONES.length) / N));
  const near: [number, number][][] = at.map(() => []);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    let dx = Math.abs(at[i][0] - at[j][0]), dy = Math.abs(at[i][1] - at[j][1]);
    dx = Math.min(dx, 1 - dx) * 0.6; dy = Math.min(dy, 1 - dy);
    const w = Math.exp(-(dx * dx + dy * dy) / 0.02);
    if (w > 0.05) { near[i].push([j, w]); near[j].push([i, w]); }
  }
  const cost = (i: number, v: number) => { let c = 0; for (const [j, w] of near[i]) c += w * (v - mid) * (t[j] - mid); return c; };
  for (let k = 0; k < N * 60; k++) {
    const i = Math.floor(hash(k, 1, 3) * N), j = Math.floor(hash(k, 2, 3) * N), a = t[i], b = t[j];
    if (a === b) continue;
    const was = cost(i, a) + cost(j, b);
    t[i] = b; t[j] = a;
    if (cost(i, b) + cost(j, a) >= was) { t[i] = a; t[j] = b; }
  }
  return t;
}

export function mottle(albedo: Uint8Array, orm: Uint8Array, n: number, rows: number, phase: number, cols: number): Uint8Array {
  if (orm.length !== n * n * 4 || albedo.length !== orm.length) return albedo;
  const out = albedo.slice(), per = n / rows, len = n / cols, prof = new Float32Array(n);
  const wrap = (v: number) => ((Math.floor(v) % n) + n) % n;
  const bricks: { a: number; b: number; y0: number }[] = [];
  for (let r = 0; r < rows; r++) {
    const y0 = phase * n + r * per;
    for (let x = 0; x < n; x++) {
      let top = 0;
      for (let k = 0; k < 9; k++) top = Math.max(top, orm[(wrap(y0 + per * (0.2 + k * 0.075)) * n + x) * 4 + 3]);
      prof[x] = top;
    }
    let off = 0, low = Infinity;
    for (let o = 0; o < len; o++) {
      let s = 0;
      for (let c = 0; c < cols; c++) s += prof[Math.round(o + c * len) % n];
      if (s < low) { low = s; off = o; }
    }
    const reach = Math.max(1, Math.round(len * 0.06)), joints: number[] = [];
    for (let c = 0; c < cols; c++) {
      const at = Math.round(off + c * len);
      let best = at;
      for (let d = -reach; d <= reach; d++) if (prof[wrap(at + d)] < prof[wrap(best)]) best = at + d;
      joints.push(best);
    }
    for (let c = 0; c < cols; c++) bricks.push({ a: joints[c], b: c + 1 < cols ? joints[c + 1] : joints[0] + n, y0 });
  }
  const dealt = deal(bricks.map(({ a, b, y0 }) => [wrap((a + b) / 2) / n, wrap(y0 + per / 2) / n]));
  bricks.forEach(({ a, b, y0 }, k) => {
    const t = TONES[dealt[k]], seed = 100 + k;
    for (let y = Math.ceil(y0); y < y0 + per; y++) {
      const fy = (y + 0.5 - y0) / per, ky = sm(0.06, 0.15, Math.min(fy, 1 - fy));
      for (let x = a; x < b; x++) {
        const fx = (x + 0.5 - a) / (b - a), m = ky * sm(0.015, 0.05, Math.min(fx, 1 - fx));
        const i = (wrap(y) * n + wrap(x)) * 4, drift = 1 + 0.06 * blot(fx * 3, fy, seed) + 0.035 * blot(fx * 9, fy * 3, seed + 5000);
        for (let ch = 0; ch < 3; ch++) out[i + ch] = Math.min(255, Math.round(albedo[i + ch] * (1 + (t[ch] * drift - 1) * m)));
      }
    }
  });
  return out;
}
