// Runtime changes to instances the bake left without a key. `hiding.lively` offers:
//   gather(key, x, y, z, model) puts the furniture standing at that spot under `key`, also in cells loaded later
//   part(x, y, z, w)            leans the plants around a walker aside; w 0..1 is how far they give

/** Metres a recorded spot may lie from its instance. */
const NEAR = 0.03, TALL = 1.5;
/** Plants rooted further off than this stay as they are. */
const REACH = 2.6, CELL = 8;
const NONE = 0xffffffff;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const cellOf = (x, z) => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

/** Per model id: 1 furniture, 2 its contact shadow, 3 a plant that gives way. */
export function sorts(layers) {
  const of = [], names = [];
  for (const L of layers ?? []) {
    const trees = L.name === 'u-trees' || !!L.plants, furn = L.name === 'u-furn';
    for (const m of L.models ?? []) {
      const n = String(m?.name ?? '');
      names.push(n);
      of.push(furn ? (n.startsWith('contact') ? 2 : 1) : trees && n && !/^u_|^veg_|:impostor$|^urn|ivy|trail|crop|corn|soy/.test(n) ? 3 : 0);
    }
  }
  return { of: Uint8Array.from(of), names };
}

/** How far leaves `l` metres from the body give. */
const push = (l) => { const t = clamp(l, 0, 1); return 4 * t * (1 - t) * 0.18; };

/**
 * The transform, in three rows, that stands in for nature/nfence/parting.ts on one plant rooted at (rx, ry, rz),
 * `r` wide and `h` tall. The lean is the same shear; the push on the leaves nearest the body becomes a squeeze of
 * the near side toward the far one. Null where the plant is untouched.
 */
export function bend(out, rx, ry, rz, r, h, x, y, z, w) {
  const up = ry + Math.min(h, 1.6) * 0.6 - y, level = smooth(-0.3, 0.1, up) * (1 - smooth(1.8, 2.6, up)) * w;
  const ax = rx - x, az = rz - z, d = Math.hypot(ax, az);
  if (level <= 0.001 || d > Math.max(1.5, r + 1)) return null;
  const far = Math.max(d, 0.05), ux = d > 1e-4 ? ax / d : 1, uz = d > 1e-4 ? az / d : 0;
  const top = clamp(h, 0.2, 1.6), lean = (1 - smooth(0.2, 1.5, far)) * clamp(far * 3, 0, 1) * 0.22 * (top / Math.max(h, top)) * level;
  // Live's push at the near and far edges of the plant, at mid height. With the body inside, the far side rules.
  const R = clamp(r, 0.2, 1.2), mid = clamp(top * 0.75, 0, 1) * level;
  const near = d - R, a = Math.max(push(Math.max(near, 0.25 * R)), near < 0 ? 0.5 * push(0.5) : 0) * mid, b = push(d + R) * mid;
  const s = clamp(1 + (b - a) / (2 * R), 0.8, 1.1), shift = (a + b) / 2;
  const sink = 1 - (Math.max(a, b) * 0.44) / top;
  // Squeeze along u about the root and shear along u with height. Most of the shift is shear, so the foot stays near.
  const m00 = 1 + (s - 1) * ux * ux, m02 = (s - 1) * ux * uz, m22 = 1 + (s - 1) * uz * uz;
  const q = lean + (shift * 1.2) / top, t = shift * 0.4, sx = q * ux, sz = q * uz;
  out[0] = m00; out[1] = sx; out[2] = m02; out[3] = rx + t * ux - (m00 * rx + sx * ry + m02 * rz);
  out[4] = 0; out[5] = sink; out[6] = 0; out[7] = ry - sink * ry;
  out[8] = m02; out[9] = sz; out[10] = m22; out[11] = rz + t * uz - (m02 * rx + sz * ry + m22 * rz);
  return out;
}

/** `H` lends the tables of `createHide`. */
export function lively(layers, H) {
  const { pieces, known, index, G } = H;
  let S = null;
  const table = () => (S ??= sorts(layers));
  const stats = { spots: 0, taken: 0, bent: 0 };

  // ---- furniture gathered by spot
  const spots = new Map();
  const within = (P, x, z, r) => P.ni && x + r >= P.lo[0] - 4 && x - r <= P.hi[0] + 4 && z + r >= P.lo[2] - 4 && z - r <= P.hi[2] + 4;
  function take(P, o) {
    if (!within(P, o.x, o.z, NEAR)) return 0;
    const { of, names } = table(), f = P.if_;
    let n = 0;
    for (let k = 0, t = 0; k < P.ni; k++, t += 16) {
      if (Math.abs(f[t + 3] - o.x) > NEAR || Math.abs(f[t + 11] - o.z) > NEAR || Math.abs(f[t + 7] - o.y) > TALL) continue;
      const id = P.iu[t + 12], s = of[id];
      if (s !== 2 && !(s === 1 && (!o.model || names[id] === o.model))) continue;
      index(P, o.key, 'i', k, 1); n++;
    }
    stats.taken += n;
    return n;
  }

  // ---- parted plants
  const M = new Float64Array(12);
  let bent = [], at = null;
  const grid = (P) => {
    if (P.plants) return P.plants;
    const g = (P.plants = new Map()), { of } = table();
    for (let k = 0; k < P.ni; k++) {
      if (of[P.iu[k * 16 + 12]] !== 3) continue;
      const c = cellOf(P.if_[k * 16 + 3], P.if_[k * 16 + 11]), l = g.get(c);
      if (l) l.push(k); else g.set(c, [k]);
    }
    return g;
  };
  const free = (P, k) => !P.gone && !P.mvI[k] && !P.isI[k] && P.iu[k * 16 + 12] !== NONE;
  const write = (P, k, m) => {
    // The kept records stay as they were, so that whoever moves or hides the plant later starts from rest.
    const t = k * 16, s = P.if_, o = P.of;
    for (let r = 0; r < 12; r += 4) for (let q = 0; q < 4; q++) o[t + r + q] = m[r] * s[t + q] + m[r + 1] * s[t + 4 + q] + m[r + 2] * s[t + 8 + q] + (q === 3 ? m[r + 3] : 0);
    G.instances(P.ia, P.iout, k, 1);
    o.set(s.subarray(t, t + 12), t);
  };

  return {
    add(P) { for (const o of spots.values()) take(P, o); },
    remove(P) { P.gone = true; },
    api: {
      stats,
      /** Returns how many instances are resident. Call before hiding `key`. */
      gather(key, x, y, z, model) {
        if (spots.has(key) || known.has(key)) return 0;
        const o = { key, x, y, z, model };
        spots.set(key, o); known.set(key, 2); stats.spots++;
        let n = 0;
        for (const P of pieces.values()) n += take(P, o);
        return n;
      },
      part(x, y, z, w) {
        if (w <= 0.001 && !bent.length) return 0;
        if (at && at[0] === x && at[1] === y && at[2] === z && at[3] === w) return bent.length;
        at = w > 0.001 ? [x, y, z, w] : null;
        const next = [], now = new Map();
        if (at) for (const P of pieces.values()) {
          if (!within(P, x, z, REACH)) continue;
          const g = grid(P);
          if (!g.size) continue;
          for (let i = Math.floor((x - REACH) / CELL); i <= Math.floor((x + REACH) / CELL); i++) for (let j = Math.floor((z - REACH) / CELL); j <= Math.floor((z + REACH) / CELL); j++) {
            for (const k of g.get((i + 32768) * 65536 + j + 32768) ?? []) {
              const t = k * 16, f = P.if_, rx = f[t + 3], ry = f[t + 7], rz = f[t + 11];
              if (Math.abs(rx - x) > REACH || Math.abs(rz - z) > REACH || Math.abs(ry - y) > 2 || !free(P, k)) continue;
              const B = G.model(P.iu[t + 12]);
              if (!B) continue;
              const b = P.ib, o = k * 6;
              if (!bend(M, rx, ry, rz, (B.hi[0] - B.lo[0] + B.hi[2] - B.lo[2]) * 0.25 * Math.hypot(f[t], f[t + 8]), b[o + 1] + b[o + 4] - ry, x, y, z, w)) continue;
              write(P, k, M);
              next.push([P, k]);
              let s = now.get(P); if (!s) now.set(P, (s = new Set())); s.add(k);
            }
          }
        }
        for (const [P, k] of bent) if (free(P, k) && !now.get(P)?.has(k)) G.instances(P.ia, P.iout, k, 1);
        bent = next; stats.bent = bent.length;
        return bent.length;
      },
    },
  };
}
