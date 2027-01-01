// Night emission of the district reflection grid (r-refl-src-world.js). Its tiles are fetched only once it gets
// dark and share the grid's atlas, four chunks to a layer, so no binding is added.
//
// Hooks for other plugins come from `reflHook(ctx, { emit })` of r-night-refl-hook.js, where that module exists.
// It gives { wgsl, emit, lamps, wake, tile }: helper code, the bodies of reflEmit and reflLamps, () => 0..1 to wake
// loading, and (x0, z0) => Promise<Uint32Array | null> filling SPARE words of reflB per resident tile after dark.

import { plugOf, work, rangeOf } from './plug.js';
import { GRID, EMIT_DIV } from './r-refl-src-grid.js';

const f = (v) => { const s = String(+(+v).toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
// Held in a constant, which the bundler follows where the file exists.
const HOOK = './r-night-refl-hook.js';
/** Words of reflB a hook may fill per resident tile. */
export const SPARE = 768;
const SLOTS = 16;
/** Words reflB needs past the grid's own. */
export const spareWords = (X) => (X?.hook.tile ? SLOTS * (SPARE + 1) : 0);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Finds the emission index and the hooks. Null when there is neither. */
export async function openEmit(ctx, M) {
  if (ctx.Q.get('reflemit') === '0') return null;
  const [E, mod] = await Promise.all([
    M.emit ? ctx.get(M.emit).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
    // Looked for only where something can darken the sky.
    M.emit || ctx.shared?.rEnv ? import(HOOK).catch(() => null) : null,
  ]);
  const index = E && E.version === 1 && E.div === EMIT_DIV && E.tiles?.x0 === M.tiles.x0 && E.tiles?.z0 === M.tiles.z0 ? E : null;
  let hook = null;
  try { hook = (await mod?.reflHook?.(ctx, { emit: index })) ?? null; } catch (e) { console.warn('refl hook:', e?.message ?? e); }
  return index || hook ? { E: index, hook: hook ?? {} } : null;
}

/** Atlas layers the emission of one tile takes. */
export const emitLayers = (X, key) => Math.ceil((X?.E?.pages[key] ?? 0) / 4);

/** Shader code ahead of reflRelight. `map` is where reflB holds, per atlas layer, 1 + layer | quarter << 8. */
export function emitWGSL(X, { map, skip, mips, night }) {
  // After the map of emission layers: one flag per slot, then the words of every slot.
  const flags = map + 256, spare = flags + SLOTS;
  const { E, hook } = X, CH = GRID.chunk, A = CH / EMIT_DIV;
  const line = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, ' ').trim();
  return /* wgsl */`
struct ReflTap { q: vec3f, n: vec3f, c: vec4f, cover: f32, glass: f32, night: f32, foot: f32, kind: i32, fast: bool };
${E ? `fn reflEmitAt(layer: i32, at: vec2f, foot: f32) -> vec3f {
  let mp = reflB[${map} + layer];
  if (mp == 0u) { return vec3f(0.0); }
  let j = mp >> 8u;
  let l = clamp(log2(max(foot, 1.0)) - ${f(1 + skip)}, 0.0, ${f(mips - 1)});
  let e = exp2(ceil(l) + ${f(skip)}) * 0.5;
  let o = vec2f(f32(j & 1u), f32(j >> 1u)) * ${f(A)} + clamp(at * ${f(1 / EMIT_DIV)}, vec2f(e), vec2f(${f(A)} - e));
  return textureSampleLevel(reflT, shLin, o * ${f(1 / CH)}, i32(mp & 255u) - 1, l).rgb * (${f(E.range / GRID.range)} * reflU.k.rgb);
}` : `fn reflEmitAt(layer: i32, at: vec2f, foot: f32) -> vec3f { return vec3f(0.0); }`}
fn reflDark() -> f32 { return ${night}; }
${hook.tile ? `const REFL_SPARE = ${SPARE};
/** Where the ${SPARE} words the hook filled for window slot s start in reflB, or -1. */
fn reflTileWords(s: i32) -> i32 {
  if (s < 0) { return -1; }
  return select(-1, ${spare} + s * ${SPARE}, reflB[${flags} + s] != 0u);
}
/** The same for the tile holding world point p. */
fn reflTileWordsAt(p: vec3f) -> i32 {
  let s = reflSlot(vec2i(floor(p.xz / ${f(GRID.tile)})));
  if (s < 0) { return -1; }
  if (reflGroundAt(s) < 0.5) { return -1; }
  return reflTileWords(s);
}\n` : ''}${hook.wgsl ?? ''}
// refl-hook emit
fn reflEmit(h: ReflTap, e: vec3f, lit: vec3f) -> vec3f { ${line(hook.emit ?? 'return e * (h.night * h.cover);')} }
// refl-hook lamps
fn reflLamps(p: vec3f, R: vec3f, dist: f32, blur: f32, night: f32, fast: bool) -> vec3f { ${line(hook.lamps ?? 'return vec3f(0.0);')} }
// refl-hook end
`;
}

/** The statements that stand in for the random windows of reflRelight. */
export function emitCall(X, windows) {
  const tap = 'let tap = ReflTap(q, n, c, c.a, glass, night, foot, kind, fast);';
  if (X.E) return `  if (night > 0.0) {\n    ${tap}\n    r += reflEmit(tap, reflEmitAt(layer, at, foot), r);\n  }`;
  // Without stored emission the hook receives the old pattern, before night and coverage scale it.
  const old = windows.replace('if (night > 0.0 && glass > 0.1) {', 'var was = vec3f(0.0);\n    if (glass > 0.1) {').replace('r += ', 'was = ').replace(' * (lit * glass * night * c.a * 0.12);', ' * (lit * glass * 0.12);');
  return `  if (night > 0.0) {\n    ${tap}\n    ${old.trim()}\n    r += reflEmit(tap, was, r);\n  }`;
}

/** Statements in reflLook that add what the ray meets in the air before its first solid hit. */
export const lampsCall = (X) => (X ? `    if (moved) {\n      let dark = reflDark();\n      if (dark > 0.0) { acc = vec4f(acc.rgb + reflLamps(p, R, select(max(t0, 100.0), dist, dist < 999.0), blur, dark, fast), acc.a); }\n    }\n` : '');

/**
 * Loads emission for resident tiles while it is dark.
 * o: { dir, keys, at: world tile of each key, table, map, first, count, skip, mips, bc, upload(layer, levels) }
 */
export function emitStream(ctx, X, o) {
  const { E, hook } = X, d = ctx.device, app = ctx.app;
  const free = Array.from({ length: o.count }, (_, i) => o.first + o.count - 1 - i), held = new Map();
  let awake = false, flying = 0, loaded = 0, waiters = [];
  const one = new Uint32Array(1);
  const mark = (layer, v) => { one[0] = v; d.queue.writeBuffer(o.table, (o.map + layer) * 4, one); };
  const T = GRID.tile, flags = o.map + 256, flag = (s, v) => { one[0] = v; d.queue.writeBuffer(o.table, (flags + s) * 4, one); };
  const fill = (k, h) => {
    h.filled = 'load'; flying++;
    const [i, j] = o.at[k];
    Promise.resolve().then(() => hook.tile(i * T, j * T)).then((w) => {
      if (held.get(k) !== h) return;
      h.filled = 'in';
      if (!w?.length) return;
      if (w.length > SPARE) throw new Error(`${w.length} words for a tile, ${SPARE} at most`);
      const all = w.length === SPARE ? w : new Uint32Array(SPARE);
      if (all !== w) all.set(w);
      d.queue.writeBuffer(o.table, (flags + SLOTS + h.s * SPARE) * 4, all);
      flag(h.s, 1); h.set = true;
    }).catch((e) => { h.filled = 'failed'; console.warn('refl tile words:', e?.message ?? e); }).finally(() => { flying--; pump(); });
  };
  const pump = () => {
    if (awake && hook.tile) for (const [k, h] of held) { if (flying >= 4) break; if (!h.filled) fill(k, h); }
    if (awake) for (const [k, h] of held) {
      if (flying >= 2) break;
      if (h.state) continue;
      h.state = 'load'; flying++;
      work(app, 'refl', { emit: true, r: rangeOf(app, o.dir, E.tiles, o.keys[k]), skip: o.skip, mips: o.mips, bc: o.bc }).then(({ which, chunks }) => {
        if (held.get(k) !== h) return;
        if (free.length < chunks.length) { h.state = 'full'; return; }
        h.state = 'in'; loaded++;
        h.mine = chunks.map((levels) => { const l = free.pop(); o.upload(l, levels); return l; });
        h.marks = which.map((c, n) => { const l = h.layers[c]; mark(l, (h.mine[n >> 2] + 1) | ((n & 3) << 8)); return l; });
      }).catch((e) => { h.state = 'failed'; console.warn('refl emission:', e?.message ?? e); }).finally(() => { flying--; pump(); });
    }
    if (!flying) for (const w of waiters.splice(0)) w();
  };
  const words = () => (hook.tile ? { wordTiles: [...held.values()].filter((h) => h.set).length } : {});
  const release = (h) => { for (const l of h.marks ?? []) mark(l, 0); if (h.mine) free.push(...h.mine); h.mine = h.marks = null; h.state = ''; };
  const level = (night) => {
    const R = ctx.shared?.rEnv;
    let v = Math.max(night, hook.wake?.() ?? 0);
    if (R?.live) v = Math.max(v, R.night ?? 0, R.lamps ?? 0);
    else if (night < 0 && ctx.U && ctx.AT?.amb !== undefined) v = Math.max(v, lum(ctx.U.subarray(ctx.AT.amb, ctx.AT.amb + 3)) < 0.25 * lum(o.amb) ? 1 : 0);
    return v;
  };
  const wake = (night) => {
    const on = level(night) > 0;
    if (on === awake) return;
    awake = on;
    if (on) pump();
  };
  if (E || hook.tile) plugOf(app).add({
    name: 'reflemit',
    update(x, z, y, now) {
      const idle = () => { wake(o.night()); pump(); return flying ? new Promise((w) => waiters.push(w)) : Promise.resolve(); };
      // A capture waits for the grid's own tiles first.
      return now ? o.stream.update(x, z, y, false).then(idle) : idle();
    },
    pending: () => flying,
    stats: () => ({ live: [...held.values()].filter((h) => h.mine).length, loaded, ...words() }),
  });
  return {
    wake,
    put(k, layers, s) {
      const lit = !!E?.tiles.at[o.keys[k]];
      if (lit || hook.tile) { held.set(k, { layers, s, state: lit ? '' : 'none' }); pump(); }
    },
    drop(k) {
      const h = held.get(k); if (!h) return;
      if (h.set) flag(h.s, 0);
      release(h); held.delete(k);
      for (const g of held.values()) if (g.state === 'full') g.state = '';
      pump();
    },
    stats: () => ({ emitTiles: [...held.values()].filter((h) => h.mine).length, emitLoaded: loaded, ...words() }),
  };
}
