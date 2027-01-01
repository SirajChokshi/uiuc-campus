// Shape and flicker of a lightning strike, from the game's src/modules/render/bolt-shape.ts.

/** One channel of a bolt. `glow` and `width` run per point; `order` is 0 for the main channel, 1 for forks, 2 for twigs. */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];

/** A jagged path in three dimensions: broad wander, then ever finer kinks. */
function jag(r, a, b, rough, depth) {
  let pts = [a, b];
  for (let n = 0; n < depth; n++, rough *= 0.93) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], d = sub(q, p), l = len(d) * rough;
      const t = 0.42 + r() * 0.16, m = along(p, d, t);
      next.push([m[0] + (r() - 0.5) * l, m[1] + (r() - 0.5) * l * 0.25, m[2] + (r() - 0.5) * l], q);
    }
    pts = next;
  }
  return pts;
}

/** Grows the channels of a strike from `top` in the cloud down to `foot`. */
export function boltShape(r, top, foot) {
  const H = top[1] - foot[1], out = [];
  const main = jag(r, top, foot, 0.5, 7), N = main.length - 1;
  // The channel comes out of the cloud gradually and flickers a little along its length.
  let waver = 1;
  out.push({
    pts: main, order: 0,
    glow: main.map((_, i) => { waver += ((0.75 + r() * 0.5) - waver) * 0.3; return Math.min(1, (i / N) / 0.2) ** 1.5 * waver; }),
    width: main.map((_, i) => 1 - 0.25 * (i / N)),
  });
  const fork = (from, heading, length, power, order) => {
    const az = r() * Math.PI * 2, spread = 0.6 + r() * 0.8;
    const dir = unit([heading[0] + Math.cos(az) * spread, heading[1] - 0.1, heading[2] + Math.sin(az) * spread]);
    const reach = Math.min(length, Math.max(0, (from[1] - foot[1]) * 0.8) / Math.max(0.3, -dir[1]));
    if (reach < H * 0.03) return;
    const pts = jag(r, from, along(from, dir, reach), 0.5, order === 1 ? 5 : 3), M = pts.length - 1;
    out.push({ pts, order, glow: pts.map((_, i) => power * (1 - i / M) ** 1.3), width: pts.map((_, i) => (order === 1 ? 0.6 : 0.4) * (1 - 0.6 * (i / M))) });
    if (order === 1) for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) {
      const i = Math.floor((0.15 + r() * 0.6) * M);
      fork(pts[i], unit(sub(pts[Math.min(M, i + 4)], pts[i])), reach * (0.25 + r() * 0.3), power * 0.6 * (1 - i / M), 2);
    }
  };
  for (let k = 0, n = 5 + Math.floor(r() * 4); k < n; k++) {
    const i = Math.floor((0.08 + ((k + r()) / n) * 0.7) * N);
    fork(main[i], unit(sub(main[Math.min(N, i + 8)], main[i])), H * (0.12 + r() * 0.3) * (1 - 0.5 * (i / N)), 0.3 + r() * 0.35, 1);
  }
  return out;
}

/** Brightness of each return stroke. Later strokes are weaker and forks show mostly on the first. */
export function strokes(r) {
  const s = [{ at: 0, k: 1 }];
  let t = 0;
  for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) { t += 0.07 + r() * 0.13; s.push({ at: t, k: 0.45 + r() * 0.5 }); }
  return s;
}

export const LAST = 1.3;

/** Envelope 0..1 of the strokes at `age` seconds, with a faint continuing current between them. */
export function envelope(s, age) {
  if (age < 0 || age >= LAST) return 0;
  let f = 0;
  for (const p of s) if (age >= p.at) f = Math.max(f, p.k * Math.exp(-(age - p.at) * 11));
  const end = s[s.length - 1].at;
  return Math.max(f, 0.12 * Math.exp(-Math.max(0, age - end) * 6));
}
