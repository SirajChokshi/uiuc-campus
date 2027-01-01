// What can be seen out of a home's windows. Pure: the loader's coordinator asks it which cells and textures an
// arrival indoors waits for.
//
// view: {
//   at: [x, y, z]                                   the eye where the player lands
//   ground                                          height of the ground there
//   eyes: [[x, y, z, dx, dz, half], ...]            points just outside the windows, looking out; half >= PI sees all round
//   walls: Float32Array [x0, z0, x1, z1, top, ...]  walls of the buildings around, lower than they are
//   roofs: Float32Array [x0, z0, x1, z1, top, ...]  bounds and full height of those buildings
//   sun?: [x, y, z]
// }

const INF = 1e9;
/** Rays per full turn, and the metres at which a ray's horizon is kept. */
const RAYS = 128, STEPS = [0, 8, 16, 24, 32, 48, 64, 80, 100, 125, 150, 180, 220, 260, 320, 400, 500, 650, 800, 1000, 1400, 2000];
const TURN = (2 * Math.PI) / RAYS;
/** Everything this close to the landing counts. */
export const AROUND = 24;
/** Side of the tiles large cells are judged in, and of the grid roofs are kept in. */
const TILE = 40, GRID = 64;
/** Longest shadow followed from a caster out of sight. */
const SHADE = 50;

/**
 * How tall the content of a cell stands above the ground, how far off it is worth waiting for, and how far it may
 * reach past the cell's square. `tall` content stands as high as the buildings there, and `one` marks a cell that
 * holds a single building.
 */
export function kindOf(layer = '', tier = '', half = 64) {
  const L = String(layer), T = String(tier);
  if (/road|ground|terrain|pave/.test(L)) return { h: 3, far: T === 'near' || T === 'detail' ? 300 : INF, pad: 4 };
  if (/flora|plant|mulch|growth|clutter|grass/.test(T) || /detail/.test(L)) return { h: 2, far: 60, pad: 0 };
  if (/tree|veg/.test(L)) return { h: 18, far: INF, pad: 6, casts: true };
  if (/sign/.test(L)) return { h: 8, far: 100, pad: 4 };
  if (/furn|prop/.test(L)) return { h: T === 'distant' ? 12 : 6, far: T === 'distant' ? 400 : 140, pad: 4 };
  if (/hero|landmark|shop/.test(L)) return half < 32 ? { h: 25, far: INF, pad: 20, tall: true, one: true, casts: true } : { h: 25, far: INF, pad: 8, tall: true, casts: true };
  if (/facade|build|house/.test(L)) return { h: 12, far: INF, pad: 6, tall: true, casts: true };
  return { h: 12, far: 250, pad: 12, casts: true };
}

/** For each ray, the steepest slope hidden at each step. */
function horizon(e, walls) {
  const n = STEPS.length, H = new Float32Array(RAYS * n).fill(-INF), open = new Uint8Array(RAYS), step = TURN;
  const mid = Math.atan2(e.dz, e.dx);
  for (let r = 0; r < RAYS; r++) {
    const a = (r + 0.5) * step - Math.PI;
    let d = Math.abs(a - mid) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d;
    open[r] = e.half >= Math.PI || d <= e.half + step ? 1 : 0;
  }
  for (let w = 0; w < walls.length; w += 5) {
    const ax = walls[w] - e.x, az = walls[w + 1] - e.z, bx = walls[w + 2] - e.x, bz = walls[w + 3] - e.z, top = walls[w + 4] - e.y;
    const a0 = Math.atan2(az, ax); let da = Math.atan2(bz, bx) - a0;
    if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
    const lo = da < 0 ? a0 + da : a0, span = Math.abs(da);
    const ex = bx - ax, ez = bz - az;
    for (let k = Math.ceil((lo + Math.PI) / step - 0.5); (k + 0.5) * step - Math.PI <= lo + span; k++) {
      const r = ((k % RAYS) + RAYS) % RAYS;
      if (!open[r]) continue;
      const a = (k + 0.5) * step - Math.PI, cx = Math.cos(a), cz = Math.sin(a), den = cx * ez - cz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ez - az * ex) / den;
      if (t <= 0.5) continue;
      // A wall hides from the first step beyond it.
      const s = stepAt(t) + 1, v = top / t;
      if (s < n && v > H[r * n + s]) H[r * n + s] = v;
    }
  }
  for (let r = 0; r < RAYS; r++) {
    if (!open[r]) continue;
    for (let s = 1; s < n; s++) if (H[r * n + s - 1] > H[r * n + s]) H[r * n + s] = H[r * n + s - 1];
  }
  return { ...e, H, open };
}

const stepAt = (d) => { let s = 0; while (s < STEPS.length - 1 && STEPS[s + 1] <= d) s++; return s; };

/** Whether any of the box shows from eye `e`. */
function shows(e, x0, z0, x1, z1, top) {
  const n = STEPS.length, step = TURN;
  const near = Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(z0 - e.z, 0, e.z - z1));
  if (near < 2) return true;
  const far = Math.hypot(Math.max(Math.abs(x0 - e.x), Math.abs(x1 - e.x)), Math.max(Math.abs(z0 - e.z), Math.abs(z1 - e.z)));
  const mid = Math.atan2((z0 + z1) / 2 - e.z, (x0 + x1) / 2 - e.x);
  let lo = 0, hi = 0;
  for (let i = 0; i < 4; i++) {
    let d = Math.atan2((i & 2 ? z1 : z0) - e.z, (i & 1 ? x1 : x0) - e.x) - mid;
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    if (d < lo) lo = d; if (d > hi) hi = d;
  }
  const up = top - e.y, slope = up / (up > 0 ? near : Math.max(far, 1)), s = stepAt(near);
  const k0 = Math.floor((mid + lo + Math.PI) / step), k1 = Math.min(k0 + RAYS - 1, Math.floor((mid + hi + Math.PI) / step));
  for (let k = k0; k <= k1; k++) {
    const r = ((k % RAYS) + RAYS) % RAYS;
    if (e.open[r] && slope > e.H[r * n + s]) return true;
  }
  return false;
}

/** The highest roof over a rectangle. */
function roofsOf(R) {
  const grid = new Map(), key = (i, j) => i * 65536 + j;
  for (let o = 0; o < R.length; o += 5) for (let i = Math.floor(R[o] / GRID); i <= Math.floor(R[o + 2] / GRID); i++) for (let j = Math.floor(R[o + 1] / GRID); j <= Math.floor(R[o + 3] / GRID); j++) {
    const k = key(i, j), l = grid.get(k);
    if (l) l.push(o); else grid.set(k, [o]);
  }
  /** The smallest building around (x, z). */
  const under = (x, z) => {
    let best = -1, area = INF;
    for (const o of grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? []) {
      const a = (R[o + 2] - R[o]) * (R[o + 3] - R[o + 1]);
      if (a < area && R[o] - 2 <= x && R[o + 2] + 2 >= x && R[o + 1] - 2 <= z && R[o + 3] + 2 >= z) { best = o; area = a; }
    }
    return best < 0 ? null : [R[best] - 4, R[best + 1] - 4, R[best + 2] + 4, R[best + 3] + 4, R[best + 4] + 4];
  };
  const over = (x0, z0, x1, z1) => {
    let top = -INF;
    for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) {
      const l = grid.get(key(i, j));
      if (l) for (const o of l) if (R[o + 4] > top && R[o] < x1 && R[o + 2] > x0 && R[o + 1] < z1 && R[o + 3] > z0) top = R[o + 4];
    }
    return top;
  };
  return { under, over };
}

export function sight(view) {
  const walls = view.walls ?? [], [ax, ay, az] = view.at, ground = view.ground ?? ay - 2.5, { under, over } = roofsOf(view.roofs ?? []);
  const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => horizon({ x, y, z, dx, dz, half }, walls));
  const s = view.sun ?? [0, 1, 0], sh = Math.hypot(s[0], s[2]);
  const lean = sh > 1e-3 && s[1] > 0.05 ? Math.min(3, sh / s[1]) : 0, sx = sh > 1e-3 ? -s[0] / sh : 0, sz = sh > 1e-3 ? -s[2] / sh : 0;
  const gap = (x0, z0, x1, z1) => Math.hypot(Math.max(x0 - ax, 0, ax - x1), Math.max(z0 - az, 0, az - z1));
  const seen = (x0, z0, x1, z1, top) => { for (const e of eyes) if (shows(e, x0, z0, x1, z1, top)) return true; return false; };
  return {
    /** Whether something around (x, y, z) within `r` may show. */
    spot: (x, y, z, r) => gap(x - r, z - r, x + r, z + r) < AROUND || seen(x - r, z - r, x + r, z + r, y + r),
    /** Distance to the nearest part of cell `c` that may show, or -1. `kind` comes from `kindOf`. */
    cell(c, kind) {
      const pad = kind.pad, B = kind.one ? under(c.x, c.z0) : null;
      const [x0, z0, x1, z1] = B ?? [c.x - c.half - pad, c.z0 - c.half - pad, c.x + c.half + pad, c.z0 + c.half + pad], d = gap(x0, z0, x1, z1);
      if (d < AROUND) return d;
      if (d > kind.far) return -1;
      const n = B ? 1 : Math.max(1, Math.min(10, Math.round((x1 - x0) / TILE))), w = (x1 - x0) / n, h = (z1 - z0) / n;
      let best = INF;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const u = x0 + i * w, v = z0 + j * h, q = gap(u, v, u + w, v + h);
        if (q > kind.far || q >= best) continue;
        const top = B ? B[4] : kind.tall ? Math.max(ground + kind.h, over(u, v, u + w, v + h)) : ground + kind.h;
        if (seen(u, v, u + w, v + h, top)) { best = q; continue; }
        if (kind.casts && lean && q < 120 && q + 100 < best) {
          const len = Math.min(SHADE, (top - ground) * lean), ox = sx * len, oz = sz * len;
          if (seen(u + Math.min(0, ox), v + Math.min(0, oz), u + w + Math.max(0, ox), v + h + Math.max(0, oz), ground + 1)) best = q + 100;
        }
      }
      return best < INF ? best : -1;
    },
  };
}
