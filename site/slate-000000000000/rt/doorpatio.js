// Exterior parts that stay drawn while their building is hidden, and outdoor things that give way to occupied rooms.
//
// Kept parts carry the key `o:<key of their building>`, such as `o:h:hero_legends`. Nothing hides that key. While
// the building is hidden its shadow stays, as the whole model goes on shading the parts left in view.

export const KEPT = 'o:';
export const keptKey = (key) => KEPT + key;
export const isKept = (key) => key.startsWith(KEPT);
const owned = (key) => key.startsWith('b:') || key.startsWith('h:') || isKept(key);

/** Names a cell independently of how its bytes are stored. */
export const sigOf = (c) => `${c.id ?? `${c.tier}@${Math.round(c.x)},${Math.round(c.cz ?? c.z)}`}|${c.clusters}|${c.tris}|${c.verts}`;

/** Rows of `objects` with the runs `keep` ([first, count, ...]) of `key` moved to its kept key. */
export function splitRows(rows, key, keep) {
  const out = [], moved = [];
  for (const r of rows) {
    if (r[0] !== key) { out.push(r); continue; }
    let at = r[1];
    const end = r[1] + r[2];
    for (let i = 0; i + 1 < keep.length; i += 2) {
      const a = Math.max(at, keep[i]), z = Math.min(end, keep[i] + keep[i + 1]);
      if (z <= a) continue;
      if (a > at) out.push([key, at, a - at]);
      moved.push([keptKey(key), a, z - a]);
      at = z;
    }
    if (end > at) out.push([key, at, end - at]);
  }
  return out.concat(moved);
}

const anyKept = (layers) => layers.some((L) => L.cells?.some((c) => c.objects?.some((r) => isKept(r[0])) || c.iobjects?.some((r) => isKept(r[0]))));

/**
 * Marks kept parts in layers baked before the baker keyed them. `load()` gives { v: 1, cells: [{ layer, sig, key, keep }] }.
 * Returns how many cells changed.
 */
export async function markKept(layers, load) {
  if (!load || anyKept(layers)) return 0;
  let T = null;
  try { T = await load(); } catch { return 0; }
  if (T?.v !== 1 || !Array.isArray(T.cells)) return 0;
  let n = 0;
  for (const L of layers) {
    const mine = T.cells.filter((e) => e.layer === L.name);
    if (!mine.length) continue;
    const by = new Map();
    for (const e of mine) (by.get(e.sig) ?? by.set(e.sig, []).get(e.sig)).push(e);
    for (const c of L.cells ?? []) {
      const list = c.objects && by.get(sigOf(c));
      if (!list) continue;
      for (const e of list) c.objects = splitRows(c.objects, e.key, e.keep);
      n++;
    }
  }
  return n;
}

const SHADE = { keepShadows: true };
/** How a hidden key is hidden: one with kept parts leaves its shadow, whoever hides it. */
export const shadeFor = (known, key, on) => (on && known.has(keptKey(key)) ? SHADE : on);

/**
 * What gives way to occupied rooms, for rt/hide.js. `Y` is
 *   { box: [x0, y0, z0, x1, y1, z1], takes(t) -> boolean, cuts(matBase, mat, keyed) -> class }
 * where t describes one instance: { x, y, z (its origin), cx, cz, foot, w, h, d, yaw, model, key }.
 */
export function yielding(model) {
  let Y = null;
  const t = { x: 0, y: 0, z: 0, cx: 0, cz: 0, foot: 0, w: 0, h: 0, d: 0, yaw: 0, model: 0, key: '' };
  const near = (P) => Y && !(Y.box[0] > P.hi[0] + 4 || Y.box[3] < P.lo[0] - 4 || Y.box[2] > P.hi[2] + 4 || Y.box[5] < P.lo[2] - 4 || Y.box[1] > P.hi[1] + 4 || Y.box[4] < P.lo[1] - 4);

  const keysOf = (P) => {
    if (P.iown) return P.iown;
    const own = (P.iown = new Array(P.ni).fill(''));
    for (const [key, e] of P.keys) for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k]; j < e.i[k] + e.i[k + 1]; j++) own[j] = key;
    return own;
  };

  /** Instances of P that give way now. */
  function list(P) {
    if (P.gaveFor === Y && !P.unsure) return P.gave;
    P.gaveFor = Y; P.gave = []; P.unsure = false;
    if (!P.ni || !near(P)) return P.gave;
    const b = Y.box, f = P.if_, ib = P.ib, own = keysOf(P);
    for (let k = 0; k < P.ni; k++) {
      const o = k * 6;
      if (ib[o] + ib[o + 3] < b[0] || ib[o] - ib[o + 3] > b[3] || ib[o + 2] + ib[o + 5] < b[2] || ib[o + 2] - ib[o + 5] > b[5] || ib[o + 1] + ib[o + 4] < b[1] || ib[o + 1] - ib[o + 4] > b[4]) continue;
      if (own[k] && owned(own[k])) continue;
      const q = k * 16, id = P.iu[q + 12], M = model(id);
      if (!M) { P.unsure = true; continue; }
      const sx = Math.hypot(f[q], f[q + 4], f[q + 8]), sz = Math.hypot(f[q + 2], f[q + 6], f[q + 10]);
      t.x = f[q + 3]; t.y = f[q + 7]; t.z = f[q + 11];
      t.cx = ib[o]; t.cz = ib[o + 2]; t.foot = ib[o + 1] - ib[o + 4]; t.h = ib[o + 4] * 2;
      t.w = (M.hi[0] - M.lo[0]) * sx; t.d = (M.hi[2] - M.lo[2]) * sz;
      t.yaw = Math.atan2(-f[q + 8], f[q]);
      t.model = id; t.key = own[k];
      if (Y.takes(t)) P.gave.push(k);
    }
    return P.gave;
  }

  return {
    get on() { return !!Y; },
    set(next) { Y = next; },
    near,
    list,
    /** [first index, class] of the static clusters near the box, sorted by first index. */
    classes(pieces) {
      const out = [];
      if (!Y?.cuts) return new Uint32Array(0);
      const b = Y.box;
      for (const P of pieces) {
        if (!P.nc || !near(P)) continue;
        let own = null;
        for (const [key, e] of P.keys) if (owned(key) && e.c.length) {
          own ??= new Uint8Array(P.nc);
          for (let k = 0; k < e.c.length; k += 2) own.fill(1, e.c[k], e.c[k] + e.c[k + 1]);
        }
        const f = P.cf, u = P.rec;
        for (let k = 0; k < P.nc; k++) {
          const q = k * 16, r = f[q + 3];
          if (f[q] + r < b[0] || f[q] - r > b[3] || f[q + 2] + r < b[2] || f[q + 2] - r > b[5] || f[q + 1] + r < b[1] || f[q + 1] - r > b[4]) continue;
          if ((P.info[k] & 3) === 3) continue;
          const c = Y.cuts(u[q + 12], u[q + 7], !!own?.[k]);
          if (c) out.push([u[q + 4], c]);
        }
      }
      out.sort((a, c) => a[0] - c[0]);
      const flat = new Uint32Array(out.length * 2);
      out.forEach((e, i) => { flat[i * 2] = e[0]; flat[i * 2 + 1] = e[1]; });
      return flat;
    },
    /** Boxes of resident kept clusters within `box` [x0, z0, x1, z1]: [x0, y0, z0, x1, y1, z1, ...]. */
    kept(live, box) {
      const out = [];
      for (const [key, set] of live) if (isKept(key)) for (const P of set) {
        if (P.hi[0] < box[0] || P.lo[0] > box[2] || P.hi[2] < box[1] || P.lo[2] > box[3]) continue;
        const e = P.keys.get(key), f = P.cf;
        for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k]; j < e.c[k] + e.c[k + 1]; j++) {
          const q = j * 16, r = f[q + 3] / 255, w = P.rec[q + 14], ex = (w & 255) * r, ey = ((w >> 8) & 255) * r, ez = ((w >> 16) & 255) * r;
          if (f[q + 8] > 0) continue;
          out.push(f[q] - ex, f[q + 1] - ey, f[q + 2] - ez, f[q] + ex, f[q + 1] + ey, f[q + 2] + ez);
        }
      }
      return out;
    },
  };
}

/** Joins this to rt/hide.js's `H`. Returns `H`. */
export function extend(H) {
  if (!H?.extend || H.give) return H;
  return H.extend(giving);
}

function giving(api, { known, pieces, live, G, apply, flush }) {
  const Y = yielding((id) => G.model(id));
  let stamp = 0;
  const { add, drop, hide } = api;
  return Object.assign(api, {
    hide(key, on = true) { return hide(key, shadeFor(known, key, on)); },
    add(id, a) {
      add(id, a);
      const P = Y.on && pieces.get(id);
      if (P && Y.near(P)) { stamp++; if (P.ni && Y.list(P).length) apply(P, true); }
    },
    drop(id) {
      const P = Y.on && pieces.get(id);
      if (P && Y.near(P)) stamp++;
      drop(id);
    },
    /** Outdoor things that give way to occupied rooms; null brings them back. Returns how many went. */
    give(next) {
      Y.set(next); stamp++;
      let n = 0;
      for (const P of pieces.values()) {
        const had = P.gave?.length > 0, now = next && Y.near(P) ? Y.list(P).length : 0;
        if (!now) { P.gave = null; P.gaveFor = null; }
        n += now;
        if (had || now) apply(P, false);
      }
      flush();
      return n;
    },
    /** Rises when scenery near what gives way arrives or leaves. */
    giveStamp: () => stamp,
    giveClasses: () => Y.classes(pieces.values()),
    keptBoxes: (box) => Y.kept(live, box),
  });
}
