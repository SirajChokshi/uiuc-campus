import { upperShops } from './r-glass-upper.js';
// Joins the glass changes to the shops plugin from outside, so that shops.js itself stays as it is.
// host.js builds the plugin through glassShops. The frame table of r-glass-landmark.js is appended to shops' table
// as it is uploaded, greenhouse rows are marked in it, and the finished shader and hook are rewritten.

import { glassOn, glassQuery, linkGlass } from './r-glass-balance.js';
import { loadFrames, withFrames, landmarkShops, landmarkHook, landmarkMat } from './r-glass-landmark.js';
import { insideLight } from './r-glass-inside.js';
import { tintGlass } from './r-glass-tint.js';
import { filmGlass } from './r-glass-film.js';
import { rglassMark } from './r-glass-facade.js';

let made = null;
/** shops-wgsl.js reports what it built the shader with. */
export function shopsMade(Q, on, K) { made = { Q, on, K }; }

/** Rewrites one shops shader. The balance goes first; landmark's changes fit either form of the lines it touches. */
export function glassShader(ctx, code, frames, model) {
  return upperShops(ctx, filmGlass(ctx, tintGlass(ctx, insideLight(ctx, landmarkShops(ctx, linkGlass(code), frames), model))));
}

/** The table shops uploads, with the glass changes. `table` itself takes every edit inside its own rows. */
export function glassTable(Q, table, lines, V, F) {
  if (V.end !== undefined && table.length > V.end * 4) rglassMark(Q, table.subarray(V.end * 4, Math.floor(table.length / 4) * 4));
  if (!F?.count) return { table, lines, frames: null };
  // Rooms whose interior is streamed keep their own rows.
  const live = new Set((V.near?.rooms ?? []).flatMap((r) => (r.rows ?? []).map((x) => x[0])));
  let shared = F.shared;
  if (live.size && shared) { const keep = []; for (let i = 0; i < shared.length; i += 2) if (!live.has(shared[i]) && !live.has(shared[i + 1])) keep.push(shared[i], shared[i + 1]); shared = keep; }
  const t = withFrames({ table, lines }, { ...F, shared }, V);
  // Whoever still writes into the first table, as wrooms-stream.js does, sees the same rows.
  if (t.table !== table) table.set(t.table.subarray(0, Math.min(table.length, lines * 1024)));
  return t;
}

export async function glassShops(make, ctx) {
  glassQuery(ctx.Q);
  if (!glassOn()) return make(ctx);
  const frames = loadFrames(ctx), views = ctx.get('views.json').then((r) => r.json()).catch(() => null);
  const [F, V] = await Promise.all([frames, views]);
  if (!V) return make(ctx);
  let T = null;
  const G = Object.create(ctx.G);
  G.upload = (label, w, h, format, data, ...rest) => {
    if (label !== 'shops-rows') return ctx.G.upload(label, w, h, format, data, ...rest);
    const t = glassTable(ctx.Q, data, h, V, F);
    T = { frames: t.frames };
    return ctx.G.upload(label, w, t.lines, format, t.table, ...rest);
  };
  made = null;
  const p = await make(Object.assign(Object.create(ctx), { G }));
  if (!p?.wgsl || !made) return p;
  const { on, K } = made;
  made = null;
  const bare = p.wgsl.includes('shopsNo_');
  const back = (c) => c.replace(/\bshopsNo_(\w+)\b/g, '$1');
  let code = glassShader(ctx, bare ? back(p.wgsl) : p.wgsl, T?.frames ?? null, K.model);
  if (bare) code = code.replace(/\b(refl(?:On|Cover|Trace|Radiance|Fast|Either|Skip)|ReflHit)\b/g, 'shopsNo_$1');
  return { ...p, wgsl: code, hooks: { ...p.hooks, surface: landmarkHook(p.hooks.surface, code, on('glass')) } };
}

/** Builds the plugin `name`, with the glass changes laid over shops and r-mat. */
export function glassPlugin(name, make, ctx) {
  if (name === 'shops') return glassShops(make, ctx);
  if (name !== 'r-mat') return make(ctx);
  return Promise.resolve(make(ctx)).then((p) => (p?.wgsl ? { ...p, wgsl: landmarkMat(ctx, p.wgsl) } : p));
}
