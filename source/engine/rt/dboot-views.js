
const cz = (c) => c.cz ?? c.z;
const weight = (c) => (c.tris ?? 0) + (c.insts ?? 0) * 300;

export function area(world, layers, box) {
  if (box) return box;
  const D = world?.district;
  if (D?.play ?? D?.detail) return D.play ?? D.detail;
  const all = layers.flatMap((L) => (L.cells ?? []).filter((c) => c?.len > 0 && weight(c) > 0));
  if (!all.length) return [-50, -50, 50, 50];
  let near = all.filter((c) => (c.reach ?? 400) <= 400 && (c.size ?? 128) <= 256);
  if (!near.length) near = all;
  const span = (f) => {
    const l = near.map((c) => [f(c), weight(c)]).sort((a, b) => a[0] - b[0]), tot = l.reduce((s, x) => s + x[1], 0);
    let s = 0, lo = l[0][0], hi = l.at(-1)[0], got = false;
    for (const [v, w] of l) { s += w; if (!got && s >= tot * 0.03) { lo = v; got = true; } if (s >= tot * 0.97) { hi = v; break; } }
    return hi - lo < 40 ? [(lo + hi) / 2 - 20, (lo + hi) / 2 + 20] : [lo, hi];
  };
  const [x0, x1] = span((c) => c.x), [z0, z1] = span(cz);
  return [x0, z0, x1, z1];
}

const hash = (i, j, k) => { let h = Math.imul(i * 73856093 ^ j * 19349663 ^ k * 83492791, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

export function spots(world, layers, { box, most = 48, step = 60 } = {}) {
  const [x0, z0, x1, z1] = area(world, layers, box), w = x1 - x0, h = z1 - z0;
  const s = Math.max(step, Math.sqrt((w * h) / most));
  const nx = Math.max(1, Math.round(w / s)), nz = Math.max(1, Math.round(h / s)), out = [];
  const cells = layers.flatMap((L) => (L.cells ?? []).filter((c) => c?.len > 0 && weight(c) > 0 && (c.size ?? 128) <= 512));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + ((i + 0.2 + 0.6 * hash(i, j, 1)) * w) / nx, z = z0 + ((j + 0.2 + 0.6 * hash(i, j, 2)) * h) / nz;
    if (cells.length && !cells.some((c) => Math.abs(c.x - x) < (c.size ?? 128) / 2 + s / 2 && Math.abs(cz(c) - z) < (c.size ?? 128) / 2 + s / 2)) continue;
    out.push([x, z, hash(i, j, 3) * Math.PI * 0.5]);
  }
  return out;
}

export function facing(yaw, pitch = 0.05) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cx = Math.cos(-pitch / 2), sx = Math.sin(-pitch / 2);
  return [cy * sx, sy * cx, -sy * sx, cy * cx];
}
