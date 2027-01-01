// The loader's side of the mip plan: shares identical textures and raises reduced ones when the camera asks for more.
import { CLASSES } from './format.js';
import { pick } from './mips.js';

const alias = new Map();
/** Dedupe key of a texture entry. Entries of one source always stay together. */
export function keyOf(t, key, kind) {
  let k = alias.get(key);
  if (k === undefined) alias.set(key, (k = t.mips?.same ? `=${t.mips.same}:${kind}` : key));
  return k;
}

/** Records the plan of entry `t` on loader texture `g`. */
export function note(g, t) {
  if (g.cls < 0) return;
  const m = t.mips;
  if (!g.mp) g.mp = { need: 0, where: [], to: 0, base: 0, up: false };
  if (!m) { g.mp.need = Infinity; g.mp.to = g.mp.base = 3; return; }
  g.mp.need = Math.max(g.mp.need, m.need); g.mp.to = g.mp.base = Math.max(g.mp.to, m.cls);
  for (const v of m.where) g.mp.where.push(v);
}
/** Class to keep of a texture. */
export const kept = (g) => (g.mp && g.cls >= 0 ? Math.min(g.cls, g.mp.to) : g.cls);

/** Cuts `drop` top levels off an encoded chain. */
export function trim(c, drop) {
  if (!drop || !c) return c;
  const o = c.offs[drop];
  return { ...c, buf: c.buf.slice(o), offs: c.offs.slice(drop).map((v) => v - o), ...(c.spare && { spare: trim(c.spare, drop) }) };
}

/** Brings a decoded result down to class `to`. */
export async function fit(r, to) {
  if (!(to >= 0) || to >= r.cls) return r;
  const e = CLASSES[to];
  if (r.bitmap) {
    const b = await createImageBitmap(r.bitmap, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: e, resizeHeight: e, resizeQuality: 'high' });
    r.bitmap.close();
    return { ...r, cls: to, bitmap: b, size: e * e * 4 };
  }
  const c = trim(r, r.cls - to);
  return { ...c, cls: to, size: c.buf.byteLength };
}

/**
 * H: { texs, live(t), reload(t, done), changed() }.
 * While moving, textures only rise, so a camera at the edge of the route does not thrash.
 * A settling call (`reset`) also gives back what the new view does not need.
 */
export function promoter(H) {
  let flying = 0, raised = 0;
  const queue = [];
  const off = (t) => t.mp && !t.mp.owed && !t.mp.bheld && H.live(t) && t.had !== kept(t);
  const ask = (t) => { if (!t.mp.up) { t.mp.up = true; queue.push(t); } };
  const pump = () => {
    while (flying < 12 && queue.length) {
      const t = queue.shift(); t.mp.up = false;
      if (!off(t) || t.mp.busy) continue;
      flying++; raised++; t.mp.busy = true;
      H.reload(t, () => { flying--; t.mp.busy = false; if (off(t)) ask(t); pump(); H.changed(); });
    }
  };
  return {
    pending: () => flying + queue.length,
    raised: () => raised,
    /** After a load that began before the demand changed. */
    settle(t) { if (off(t)) { ask(t); pump(); } },
    raise({ scale, kept, zoom, at, dir, cone, focal, reset }) {
      for (const t of H.texs) {
        const p = t.mp;
        if (!p || p.need === Infinity) continue;
        p.base = Math.max(p.base, pick(p.need * (kept ?? scale), t.cls));
        let to = kept === undefined ? p.base : Math.max(p.base, pick(p.need * scale, t.cls));
        if (at) {
          const w = p.where;
          let want = p.need * zoom;
          for (let i = 0; i < w.length; i += 6) {
            const x = w[i] - at[0], y = w[i + 1] - at[1], z = w[i + 2] - at[2], c = Math.hypot(x, y, z), r = w[i + 3], d = Math.max(1, c - r);
            if (d > w[i + 5]) continue;
            if (c > r && Math.acos(Math.max(-1, Math.min(1, (x * dir[0] + y * dir[1] + z * dir[2]) / c))) > cone + Math.asin(r / c)) continue;
            want = Math.max(want, (w[i + 4] * focal) / d);
          }
          to = Math.max(to, pick(want, t.cls));
        }
        if (!reset) to = Math.max(to, p.to);
        if (to === p.to) continue;
        p.to = to;
        if (off(t)) ask(t);
      }
      pump(); H.changed();
    },
  };
}
