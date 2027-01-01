// Tells gc-sun where scenery arrives and leaves, so that only the held cascades it falls in are redrawn.
import { readPiece } from '../format.js';

const box = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const grow = (b, x, y, z, r) => {
  if (x - r < b[0]) b[0] = x - r; if (y - r < b[1]) b[1] = y - r; if (z - r < b[2]) b[2] = z - r;
  if (x + r > b[3]) b[3] = x + r; if (y + r > b[4]) b[4] = y + r; if (z + r > b[5]) b[5] = z + r;
};
const join = (b, a, r = 0) => {
  if (a[0] > a[3]) return;
  for (let i = 0; i < 3; i++) { if (a[i] - r < b[i]) b[i] = a[i] - r; if (a[i + 3] + r > b[i + 3]) b[i + 3] = a[i + 3] + r; }
};
const clusters = (p) => (p.cluster?.count ? [new Float32Array(p.buf, p.cluster.off, p.cluster.count * 12), new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12)] : null);

/** Metres from a model's origin that its casters reach. */
function reach(p) {
  let r = 0;
  const K = clusters(p);
  if (K) for (let i = 0; i < K[0].length; i += 12) if ((K[1][i + 7] & 3) !== 2) r = Math.max(r, Math.hypot(K[0][i], K[0][i + 1], K[0][i + 2]) + K[0][i + 3]);
  const w = p.wcBox;
  if (w && r > 0) r = Math.max(r, Math.hypot(Math.max(Math.abs(w[0]), Math.abs(w[3])), Math.max(Math.abs(w[1]), Math.abs(w[4])), Math.max(Math.abs(w[2]), Math.abs(w[5]))));
  return r;
}

/**
 * Calls `arrive(box | null)` for every piece or model added to or dropped from the renderer; null when its place is
 * unknown. Returns a function that says whether the renderer's last change came through here. `took.follow()` hooks
 * the renderer should another setter have replaced the one waiting for it.
 */
export function watch(app, arrive) {
  let seen = false, late = false;
  const where = new Map(); // model -> pieces whose instances use it
  const pieces = new Map(); // piece handle -> { b: fixed casters, uses: model -> { b: positions, s: largest scale } }
  const models = new Map(); // model -> Map of level handle -> reach
  const levels = new Map(); // level handle -> model
  const reachOf = (id) => { let r = 0; for (const v of models.get(id)?.values() ?? []) r = Math.max(r, v); return r; };
  const tell = (b) => { if (b[0] <= b[3]) arrive(b); };
  const whole = (p) => {
    const b = box();
    join(b, p.b);
    for (const [id, u] of p.uses) { const r = reachOf(id); if (r > 0) join(b, u.b, r * u.s); }
    return b;
  };
  const placed = (id, r) => {
    const w = where.get(id);
    if (!w || !(r > 0)) return;
    const b = box();
    for (const p of w) { const u = p.uses.get(id); join(b, u.b, r * u.s); }
    tell(b);
  };
  const hook = (R) => {
    if (!R?.addPiece || R.gcSun) return R;
    R.gcSun = true;
    const { addPiece, addModel, dropPiece } = R;
    R.addPiece = function (piece, o) {
      const h = addPiece.call(this, piece, o);
      if (h == null) return h;
      seen = true;
      const p = piece instanceof ArrayBuffer ? readPiece(piece) : piece, base = o?.modelBase ?? 0;
      const K = clusters(p), I = p.inst, rec = { b: box(), uses: new Map() };
      if (K) for (let i = 0; i < K[0].length; i += 12) if ((K[1][i + 7] & 3) !== 2) grow(rec.b, K[0][i], K[0][i + 1], K[0][i + 2], K[0][i + 3]);
      if (I?.count) {
        const f = new Float32Array(p.buf, I.off, I.count * 16), u = new Uint32Array(p.buf, I.off, I.count * 16);
        for (let i = 0; i < f.length; i += 16) {
          const id = u[i + 12] + base;
          let e = rec.uses.get(id);
          if (!e) rec.uses.set(id, (e = { b: box(), s: 0 }));
          grow(e.b, f[i + 3], f[i + 7], f[i + 11], 0);
          e.s = Math.max(e.s, Math.hypot(f[i], f[i + 4], f[i + 8]), Math.hypot(f[i + 1], f[i + 5], f[i + 9]), Math.hypot(f[i + 2], f[i + 6], f[i + 10]));
        }
      }
      for (const id of rec.uses.keys()) { let w = where.get(id); if (!w) where.set(id, (w = new Set())); w.add(rec); }
      pieces.set(h, rec);
      tell(whole(rec));
      return h;
    };
    R.addModel = function (piece, o) {
      const h = addModel.call(this, piece, o);
      if (h == null) return h;
      seen = true;
      const id = o?.model ?? 0, r = reach(piece instanceof ArrayBuffer ? readPiece(piece) : piece);
      let m = models.get(id);
      if (!m) models.set(id, (m = new Map()));
      m.set(h, r); levels.set(h, id);
      // Pieces still to come are reported as they arrive.
      if (late && !where.has(id)) arrive(null);
      placed(id, r);
      return h;
    };
    R.dropPiece = function (h) {
      const p = pieces.get(h), id = levels.get(h);
      if (p) {
        tell(whole(p));
        pieces.delete(h);
        for (const k of p.uses.keys()) { const w = where.get(k); w.delete(p); if (!w.size) where.delete(k); }
        seen = true;
      } else if (id !== undefined) {
        const m = models.get(id), r = m.get(h);
        m.delete(h); levels.delete(h);
        if (!m.size) models.delete(id);
        if (late && !where.has(id)) arrive(null);
        placed(id, r);
        seen = true;
      } else if (late) arrive(null);
      return dropPiece.call(this, h);
    };
    return R;
  };
  const took = () => { const s = seen; seen = false; return s; };
  took.follow = () => {
    const R = app.renderer;
    if (!R?.addPiece || R.gcSun) return;
    late = true;
    hook(R);
    arrive(null);
  };
  if (app.renderer) { hook(app.renderer); return took; }
  const was = Object.getOwnPropertyDescriptor(app, 'renderer');
  let R = was?.value;
  Object.defineProperty(app, 'renderer', { configurable: true, enumerable: true, get: () => (was?.get ? was.get.call(app) : R),
    set(v) { if (was?.set) was.set.call(this, hook(v)); else R = hook(v); } });
  return took;
}

/** Says whether the renderer changed in a way `watch` does not follow. The renderer forgets that before it reports,
 * so it is read after the extras of `shade` ran and around the distance bands, which move last. */
export function others(app, shade) {
  let other = false;
  const look = () => { if (shade.gcSunOther?.() === true) other = true; };
  const after = (f, g) => (...a) => { const r = f.apply(g, a); look(); return r; };
  const follow = () => {
    const X = shade.engine;
    if (X?.run && !X.gcSun) { X.gcSun = true; X.run = after(X.run, X); }
    for (const g of [app.latefadeGap, app.coverInner]) {
      if (!g || g.gcSun) continue;
      g.gcSun = true;
      for (const k of ['flush', 'frame']) {
        const was = g[k];
        if (typeof was === 'function') g[k] = (...a) => { const r = was.apply(g, a); if (r) other = true; look(); return r; };
      }
      if (typeof g.tell === 'function') {
        let tell = after(g.tell, g);
        Object.defineProperty(g, 'tell', { configurable: true, enumerable: true, get: () => tell, set(f) { tell = after(f, g); } });
      }
    }
  };
  follow();
  return () => {
    const o = other || typeof shade.gcSunOther !== 'function';
    other = false;
    follow();
    return o;
  };
}
