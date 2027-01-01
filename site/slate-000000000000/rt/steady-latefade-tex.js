// Sharpens a raised texture over a few tenths of a second. The raised texture already holds the coarser levels, so
// the lowest level the shaders may read is eased down from the old one. That floor rides in the texture's own row
// of the table, with eighths of a level in its spare word. No texture, binding or pipeline is added.

import { Textures } from './render-tex.js';

const STEPS = 8, MARK = '\n// latefade tex\n';
/** Seconds a raise of `levels` takes. */
export const secsFor = (levels) => Math.min(0.7, 0.35 + 0.1 * levels);

/** The floor `t` seconds into a raise from `from` to `to`, in eighths of a level. */
export const floorAt = (from, to, t) => {
  const k = Math.min(1, Math.max(0, t) / secsFor(from - to));
  const v = Math.round((from + (to - from) * k) * STEPS) / STEPS;
  // The lean fetch has room only for the eighths, so a whole level on the way is nudged off.
  return v > to && Number.isInteger(v) ? v - 1 / STEPS : v;
};

const PLAIN = 'let lo = f32(t.y & 255u);';
const CORE = 'let lo = t.y & 255u; let e2 = f32(t.z) * f32(t.z);';
const GC_PACK = '| (firstLeadingBit(max(t.z, 1u)) << 24u);';
const GC_ROW = '1u << ((w >> 24u) & 15u), 0u);';
const LN_PACK = '| select(0u, 1u << 28u, lim);';
const LN_TEX = 'let lo = f32((t >> 16u) & 15u);';
const K = 'dx = vec2f(k, 0.0); dy = vec2f(0.0, k);';
const PLAIN_K = `let k = exp2(clamp(select(big, lo, small < lo), lo, hi)) / f32(t.z);\n      ${K}`;
const CORE_K = `let k = exp2(clamp(select(log2(max(big, 1e-12)) * 0.5, f32(lo), small < l2), f32(lo), f32(hi))) / f32(t.z);\n      ${K}`;
const LN_K = `let k = exp2(clamp(select(big, lo, small < lo), lo, hi)) / e; ${K}`;

/** Lets every texture fetch read the eighths. Null when a fetch has another shape. */
export function texWGSL(src) {
  let s = src;
  s = s.replaceAll(PLAIN, 'let lo = f32(t.y & 255u) + f32(t.w & 7u) * 0.125;').replaceAll(CORE, 'let lo = f32(t.y & 255u) + f32(t.w & 7u) * 0.125; let e2 = f32(t.z) * f32(t.z);');
  // While easing, the footprint keeps its shape, so that slanted surfaces do not change when the easing ends.
  s = s.replaceAll(PLAIN_K, `${PLAIN_K}\n      if ((t.w & 8u) != 0u && small < lo) { let q = exp2(lo - max(small, f32(t.w >> 4u))); dx = dx0 * q; dy = dy0 * q; }`);
  s = s.replaceAll(CORE_K, `${CORE_K}\n      if ((t.w & 8u) != 0u && small < l2) { let q = exp2(lo - max(log2(max(small, 1e-12)) * 0.5, f32(t.w >> 4u))); dx = dx0 * q; dy = dy0 * q; }`);
  if (s.includes(GC_PACK) !== s.includes(GC_ROW)) return null;
  if (s.includes(GC_PACK)) s = s.replaceAll(GC_PACK, '| (firstLeadingBit(max(t.z, 1u)) << 24u) | ((t.w & 15u) << 28u);').replaceAll(GC_ROW, '1u << ((w >> 24u) & 15u), (w >> 28u) & 15u);');
  if (s.includes(LN_PACK) !== s.includes(LN_TEX)) return null;
  if (s.includes(LN_PACK)) s = s.replaceAll(LN_PACK, '| select(0u, 1u << 28u, lim) | ((t.w & 7u) << 29u);').replaceAll(LN_TEX, 'let lo = f32((t >> 16u) & 15u) + f32(t >> 29u) * 0.125;')
    .replaceAll(LN_K, `${LN_K} if ((t >> 29u) != 0u && small < lo) { let q = exp2(lo - max(small, 0.0)); dx = dx0 * q; dy = dy0 * q; }`);
  if (/t\.y & 255u\)?;|t\.y & 255u;|fn gcPack\(|fn lnPack\(/.test(src) && s === src) return null;
  return s;
}

/** Called before the scenery shaders are built. */
export function latefadeTex(app) {
  if (!app.embedded) return null;
  const st = { on: true, eased: 0, levels: 0, peak: 0, writes: 0, shaders: 0, odd: 0, ms: 0, frames: 0 };
  const live = new Map(), row = new Uint32Array(4);
  // Beneath every layer that rewrites the scenery shaders. Those above keep the function they found.
  const d = app.device, mk = d.createShaderModule;
  d.createShaderModule = function (desc) {
    if (typeof desc?.code === 'string' && desc.code.includes('fn slPick(') && !desc.code.includes(MARK)) {
      const code = texWGSL(desc.code);
      if (code === null) st.odd++;
      else if (code !== desc.code) { st.shaders++; return mk.call(this, { ...desc, code: code + MARK }); }
    }
    return mk.call(this, desc);
  };

  let tex = null;
  const pools = () => tex.pools ?? [tex];
  const each = (cls, slot, f) => {
    for (const T of pools()) {
      const c = T.cls[cls], s = c?.map[slot];
      if (s && s.a >= 0) f(T, c, s);
    }
  };
  const write = (T, c, slot, s, floor) => {
    const a = T.arrays[s.a], sh = Math.log2(a.edge / c.edge), lo = Math.min(floor, s.hi);
    row[0] = (s.a | (s.l << 8)) >>> 0;
    row[1] = (Math.floor(lo) + sh) | ((s.hi + sh) << 8);
    row[2] = a.edge;
    // A fetch that cannot read eighths would lag behind, so whole levels are used then.
    row[3] = st.odd || !st.shaders ? 0 : (Math.round((lo - Math.floor(lo)) * STEPS) | 8 | ((s.lo + sh) << 4));
    T.write(c.i * T.perClass + slot, row);
    st.writes++;
  };
  const key = (cls, slot) => cls * 65536 + slot;
  const mark0 = Textures.prototype.mark;
  const mark = function (c, l, s, lo, hi) {
    mark0.call(this, c, l, s, lo, hi);
    if (!live.size) return;
    const e = live.get(key(c.i, l));
    if (e && pools().includes(this)) write(this, c, l, s, Math.max(e.floor, lo));
  };

  /** Texels across that the texture shows now, or 0. */
  const shown = (cls, slot) => {
    let edge = 0;
    each(cls, slot, (T, c, s) => { edge = Math.max(edge, c.edge / 2 ** Math.max(s.lo, live.get(key(cls, slot))?.floor ?? 0)); });
    return edge;
  };
  const end = (k, e) => {
    live.delete(k);
    each(e.cls, e.slot, (T, c, s) => T.mark(c, e.slot, s, s.lo, s.hi));
  };

  const api = {
    stats: () => ({ ...st, active: live.size }),
    attach(t) { tex = t; Textures.prototype.mark = mark; },
    shown,
    /** `was`: texels across before the raise. */
    raise(cls, slot, was) {
      if (!tex || !(was > 0)) return;
      let from = 0, to = 0;
      each(cls, slot, (T, c, s) => { to = s.lo; from = Math.min(s.hi, Math.log2(c.edge / was)); });
      if (!(from - to >= 0.25)) return;
      const k = key(cls, slot), e = { cls, slot, from, to, floor: floorAt(from, to, 0), t: 0 };
      live.set(k, e);
      each(cls, slot, (T, c, s) => write(T, c, slot, s, e.floor));
      st.eased++; st.levels += from - to;
      st.peak = Math.max(st.peak, live.size);
    },
    forget(cls, slot) { live.delete(key(cls, slot)); },
    finish() { for (const [k, e] of live) end(k, e); },
    frame(f) {
      if (!live.size) return;
      const t0 = performance.now(), dt = Math.min(f.dt > 0 ? f.dt : 1 / 60, 1 / 20);
      for (const [k, e] of live) {
        e.t += dt;
        const v = floorAt(e.from, e.to, e.t);
        if (v <= e.to) { end(k, e); continue; }
        if (v === e.floor) continue;
        e.floor = v;
        let n = 0;
        each(e.cls, e.slot, (T, c, s) => { write(T, c, e.slot, s, v); n++; });
        if (!n) live.delete(k);
      }
      st.frames++; st.ms += performance.now() - t0;
    },
    wrap(apply, slots, playing) {
      if (apply.latefade) return apply;
      const run = (c) => {
        if (c.op !== 'tex' && c.op !== 'lower' && c.op !== 'untex') return apply(c);
        const s = slots.get(c.id);
        if (!s) return apply(c);
        const cls = s.cls, slot = s.slot, was = shown(cls, slot), low = !!s.low, bytes = s.bytes;
        apply(c);
        const now = slots.get(c.id);
        if (now && now.cls === cls && now.slot === slot && now.bytes === bytes && !!now.low === low) return;
        api.forget(cls, slot);
        if (now && c.op === 'tex' && playing()) api.raise(now.cls, now.slot, was);
      };
      run.failed = apply.failed;
      run.latefade = true;
      return run;
    },
  };
  app.latefadeTex = api;
  return api;
}
