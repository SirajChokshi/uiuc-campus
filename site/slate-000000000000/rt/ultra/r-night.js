// r-night: street and building lamps and lit windows after dark. Needs r-env; by day every part returns at once.
// Parts live in r-night-<part>.js and export `async function part(ctx, N)`, which returns null or:
//   { bindings, wgsl, hooks: { surface, ambient, reflect, final }, patch, setup, resize, begin, pre, mid, stats }
// Hooks run only while rnOn(). `gate` limits `final` to a list of families. `pre` and `mid` run only while N.on, or while the part's `awake()` holds at an
// active hour; `mid` draws in place into T.out.
// Cheaper than a pass of one's own, while the lamps part runs:
//   join(H)   once every part exists, if lamps run. H = { scale, half: [w, h], light, gain }; gain is what lamps multiply game units by.
//   fill(enc, H)  after lamp light is gathered at half resolution. Add irradiance / pi onto H.light (rgba16float view,
//             use ADD, keep alpha); the lamps upsample multiplies it by albedo. Texel (i, j) is full pixel (2i, 2j).
//   over(pass)    inside the lamps' full-resolution pass onto T.out, after lamp heads. Use ADD.
//   wants()   whether fill or over has anything to draw this frame (default true).
// Data: ultra/r-night/<part>/. ?rn=lamps keeps only those parts, ?rnoff=lamps drops some, ?rnk=gain:1.2 tunes.
import { cost } from './r-cost.js';
import * as windows from './r-night-windows.js';
import * as lamps from './r-night-lamps.js';
import * as spill from './r-night-spill.js';
import * as halo from './r-night-halo.js';
import * as open from './r-night-open.js';
import * as retro from './r-night-retro.js';

const MODS = { windows, lamps, spill, halo, open, retro }, PARTS = Object.keys(MODS);
const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);

const HOOKS = {
  surface: ['s: Surf', 'Surf', ''],
  ambient: ['s: Surf, n: vec3f, base: vec3f', 'vec3f', 's, n, '],
  reflect: ['s: Surf, R: vec3f, rough: f32, base: vec3f', 'vec3f', 's, R, rough, '],
  final: ['s: Surf, px: vec2f, base: vec3f', 'vec3f', 's, px, '],
};

/** State for any shader that declares `shU`. Row 0 is the core's, rows 1-2 belong to windows, row 3 to lamps. */
export const stateWGSL = (at) => /* wgsl */`
fn rnNight() -> f32 { return ${at(0)}.x; }
fn rnLamps() -> f32 { return ${at(0)}.y; }
fn rnHour() -> f32 { return ${at(0)}.z; }
fn rnGain() -> f32 { return ${at(0)}.w; }
fn rnOn() -> bool { return ${at(0)}.w > 0.0; }
/** 0..1 for one light that comes on at its own point seed (0..1) of the ramp level. */
fn rnStagger(level: f32, seed: f32) -> f32 { let a = seed * 0.7; return smoothstep(a, a + 0.3, level); }
`;

/** Helpers for screen passes that bind ctx.ubuf as shU. */
export const SCREEN = /* wgsl */`
fn rnDepth(d: f32) -> f32 { return shU.proj.w / (d + shU.proj.z); }
/** World position of the point at uv with linear depth z. */
fn rnWorld(uv: vec2f, z: f32) -> vec3f {
  let v = vec3f((uv.x * 2.0 - 1.0) / shU.proj.x * z, (1.0 - uv.y * 2.0) / shU.proj.y * z, -z);
  return (shU.toWorld * vec4f(v, 1.0)).xyz;
}
`;
/** Target state that adds onto the lit image and keeps its alpha. */
export const ADD = { format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } };

export default async (ctx) => {
  const { app, Q, shared } = ctx, E = shared.rEnv;
  if (!E) return null;
  const C = cost(ctx, PARTS), S = E.slot('night');
  const only = names(Q.get('rn')), skip = names(Q.get('rnoff'));
  const tune = { gain: 1 };
  for (const kv of (Q.get('rnk') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in tune) tune[k] = +v; }

  const N = (shared.rNight = app.rNight = {
    /** 0..1 darkness and lamp level, hour 0..24, gain on all artificial light, whether anything is lit. */
    night: 0, lamps: 0, hour: 15.75, gain: tune.gain, on: false, snap: true, low: C.low, tune, env: E,
    /** Spare rows of shU.env: `data` holds 16 floats, `at(i)` names row i in WGSL. */
    slot: S,
    /** WGSL for passes of a part's own. */
    wgsl: ctx.COMMON + E.wgsl + stateWGSL(S.at) + SCREEN,
    get: (f, init) => ctx.get(f, init),
    async json(f) { try { return await (await ctx.get(f)).json(); } catch { return null; } },
    async bytes(f, init) { return new Uint8Array(await (await ctx.get(f, init)).arrayBuffer()); },
    async inflate(b) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); },
  });

  // The game names its hour after boot. Tiles of lamps, spill and halos are read ahead of it, and those that still
  // come in view fade in. ?off=steady-lamps-ready leaves both as they were.
  const ready = app.switch?.('steady-lamps-ready') ?? { on: true }, ahead = [];
  N.ready = {
    get on() { return ready.on; },
    /** Set by the game until its loading screen lifts. */
    veiled: false,
    /** Whether a tile may appear at once. */
    get hidden() { return this.veiled || !!app.arrive?.covered; },
    /** Whether tiles may be read by day. */
    get spare() { return ready.on && E.live && (!app.staging || E.sunElev < 15); },
    /** Reads the tiles around (x, z) before the next frame needs them. */
    at(x, z) { return ready.on ? Promise.all(ahead.map((p) => p.ahead(x, z))).then(() => {}) : Promise.resolve(); },
    pending: () => (ready.on ? ahead.reduce((n, p) => n + (p.pending?.() ?? 0), 0) : 0),
  };

  const want = PARTS.filter((p) => (!only.length || only.includes(p)) && !skip.includes(p));
  const made = await Promise.all(want.map(async (name) => {
    try { const p = await MODS[name].part(ctx, N); return p && { ...p, name }; }
    catch (e) { console.warn(`r-night: ${name} off:`, e?.stack ?? e); return null; }
  }));
  const parts = made.filter(Boolean);
  if (!parts.length) return null;
  N.mqAhead = (x, z) => Promise.all((N.mqParts ?? []).map((f) => f(x, z)));

  const read = () => {
    const on = E.live && C.is('all') && (E.night > 0.001 || E.lamps > 0.001);
    N.on = on; N.night = on ? E.night : 0; N.lamps = on ? E.lamps : 0; N.hour = E.hour; N.gain = tune.gain; N.snap = E.snap;
    const d = S.data, g = on ? N.gain : 0;
    if (d[0] !== Math.fround(N.night) || d[1] !== Math.fround(N.lamps) || d[2] !== Math.fround(N.hour) || d[3] !== Math.fround(g)) {
      d[0] = N.night; d[1] = N.lamps; d[2] = N.hour; d[3] = g; S.flush();
    }
  };
  read();

  let wgsl = stateWGSL(S.at) + 'var<private> rnGlow: vec3f;\n/** Adds light the surface gives off, in scene radiance. Call from any hook. */\nfn rnEmit(c: vec3f) { rnGlow += c; }\n';
  wgsl += parts.map((p) => p.wgsl ?? '').join('\n') + '\n';
  const glows = parts.some((p) => p.emit);
  const hooks = {};
  for (const [h, [sig, ret, args]] of Object.entries(HOOKS)) {
    const mine = parts.filter((p) => p.hooks?.[h]);
    if (!mine.length && !(h === 'final' && glows)) continue;
    mine.forEach((p, i) => { wgsl += `fn rn_${h}_${i}(${sig}) -> ${ret} {\n${p.hooks[h]}\n}\n`; });
    const first = h === 'surface' ? 's' : 'base';
    const calls = mine.map((p, i) => {
      const c = `r = rn_${h}_${i}(${args}r);`;
      return h === 'final' && Array.isArray(p.gate) && p.gate.length ? `if (${p.gate.map((k) => `(s.family & 255u) == ${k}u`).join(' || ')}) { ${c} }` : c;
    }).join(' ');
    // The host calls `final` once, after shEval. Compilers inline every call, so it must not be repeated per exit.
    hooks[h] = `if (!rnOn()) { return ${first}; }\n  var r = ${first}; ${calls}\n  return ${h === 'final' && glows ? 'r + rnGlow * rnGain()' : 'r'};`;
  }

  ahead.push(...parts.filter((p) => p.ahead));
  const host = parts.find((p) => p.host)?.host;
  if (host) for (const p of parts) if (p.join || p.fill || p.over) { p.join?.(host); host.guests.push({ fill: p.fill && ((e, H) => p.fill(e, H)), over: p.over && ((q) => p.over(q)), wants: () => N.on && C.is(p.name) && (p.wants?.() ?? true) }); }
  const each = (k) => parts.filter((p) => p[k]);
  const pre = each('pre'), mid = each('mid'), begin = each('begin'), patches = each('patch');
  const plugin = {
    gbuffer: ['normal', 'albedo'], chain: true, scenery: true,
    bindings: parts.flatMap((p) => p.bindings ?? []), wgsl, hooks,
    setup(inner) { for (const p of parts) p.setup?.(inner); },
    resize(w, h, T) { for (const p of parts) p.resize?.(w, h, T); },
    begin(enc, f, v) { read(); for (const p of begin) if (C.is(p.name)) p.begin(enc, f, v); },
    stats: () => ({ night: N.night, level: N.lamps, hour: N.hour, ...Object.fromEntries(parts.map((p) => [p.name, p.stats?.() ?? 1])) }),
  };
  if (patches) plugin.patch = (w) => patches.reduce((c, p) => p.patch(c) ?? c, w);
  const awake = (p) => N.on || (E.live && !!(p.awake ?? (p.name === 'lamps' ? N.lampsAwake : null))?.());
  for (const [k, list] of [['pre', pre], ['mid', mid]]) if (list.length) plugin[k] = (enc, f, T) => {
    if (!N.on && !E.live) return;
    for (const p of list) if (awake(p) && C.is('all') && C.is(p.name)) p[k](enc, f, T);
  };
  return C.wrap(plugin);
};
