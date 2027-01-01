// Several street proxies of r-refl (src.json version 4), one resident at a time: the one nearest the eye.
import { plugOf } from './plug.js';

/** Floats ahead of the column table: gain, placement, end heights and whether a street is shown. */
export const HEAD = 12;

/** The single-street shader with its placement read from uniforms and its axis free to run along z. */
export function moving(code) {
  const turn = (name, R) => {
    const re = new RegExp(`fn ${name}\\(p: vec3f, ${R}: vec3f, ([^)]*)\\) -> ReflHit \\{\\n  let cover = reflCover\\(p\\);`);
    if (!re.test(code)) throw new Error(`r-refl: ${name} not found`);
    code = code.replace(re, `fn ${name}(pW: vec3f, RW: vec3f, $1) -> ReflHit {\n  let p = reflIn(pW); let ${R} = reflIn(RW);\n  let cover = reflCover(pW);`);
  };
  turn('reflLite', 'R');
  if (code.includes('fn reflLook(')) turn('reflLook', 'R0');
  return code
    .replace(/const REFL_X0 = [^;]*; (const REFL_LEN = [^;]*;)[^\n]*\n(const REFL_FLOOR[^\n]*\n)/, '$1\n$2fn reflIn(v: vec3f) -> vec3f { return select(v, v.zyx, reflU.a.w > 0.5); }\n')
    .replace('struct ReflU { k: vec4f, ', 'struct ReflU { k: vec4f, a: vec4f, e: vec4f, ')
    .replace(/\bREFL_X0\b/g, 'reflU.a.x').replace(/\bREFL_ZC\b/g, 'reflU.a.y').replace(/\bREFL_SL\b/g, 'reflU.a.z')
    .replace('fn reflCover(p: vec3f) -> f32 {\n', 'fn reflCover(p: vec3f) -> f32 { return reflCoverIn(reflIn(p)) * reflU.e.z; }\nfn reflCoverIn(p: vec3f) -> f32 {\n')
    .replace(/let ge = select\([^;]*;/, 'let ge = select(reflU.e.x, reflU.e.y, east);')
    // The sky and the eye stay in world space.
    .replace('fn reflSky(R: vec3f, rough: f32) -> vec3f { return', 'fn reflSky(R0: vec3f, rough: f32) -> vec3f { let R = reflIn(R0); return')
    .replaceAll('distance(p, shU.eye.xyz)', 'distance(p, reflIn(shU.eye.xyz))');
}

/** Reads the list of streets. Sets whose layout differs from the first are left out. */
export async function listStreets(ctx, J) {
  const all = await Promise.all((J.streets ?? []).map(async (s) => ({ ...s, M: await (await ctx.get(`${s.dir}src.json`)).json() })));
  const shape = ({ size, tiles, ncol, stride, col, len, bands, near, back, merged, ground, tops, deep, atlas, cross: c, end: e }) =>
    JSON.stringify([size, tiles, ncol, stride, col, len, bands, near, back, merged, ground, tops, deep, atlas, { ...c, g: 0, d: 0 }, { ...e, g: 0 }]);
  return all.filter((s) => { const ok = shape(s.M) === shape(all[0].M); if (!ok) console.warn(`r-refl: ${s.dir} has another layout`); return ok; });
}

/** Follows the eye. `load(street)` puts a street in place. */
export function follow(app, list, load) {
  const P = plugOf(app);
  let cur = -1, want = -1, busy = null, loads = 0;
  const cover = ({ M, axis }, x, z) => {
    const [a, b] = axis === 'z' ? [z, x] : [x, z], t = a - M.x0, off = Math.abs(b - (M.zc + M.slope * t));
    return Math.min(1, Math.max(0, Math.min(t, M.len - t) / 60)) * Math.min(1, Math.max(0, (70 - off) / 25));
  };
  const run = async () => {
    while (want !== cur) {
      const k = want;
      try { await load(list[k]); cur = k; loads++; } catch (e) { P.st.failed++; console.warn('r-refl:', e.message); want = cur; }
    }
  };
  return P.add({
    name: 'refl',
    update(x, z) {
      let best = -1, top = 0;
      list.forEach((s, k) => { let c = cover(s, x, z); if (c > 0 && k === want) c += 0.25; if (c > top) { top = c; best = k; } });
      if (best >= 0) want = best;
      if (!busy && want !== cur) busy = run().finally(() => { busy = null; });
      return busy ?? Promise.resolve();
    },
    pending: () => (busy ? 1 : 0),
    stats: () => ({ street: cur, loads }),
  });
}
