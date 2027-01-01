// Live cost switches for r-* plugins. Same API as cost.js and one slot per plugin. Where the engine offers its 32
// extra slots (shU.cost) these are used; on older trees the bits live in a uniform buffer of their own.
// A set bit means that part is OFF, so 0 is the full look.
//
//   import { cost } from './r-cost.js';
//   const C = cost(ctx, ['parallax', 'wear']);          // switches c-<plugin>-parallax, c-<plugin>-wear,
//                                                       // c-<plugin>-high and c-<plugin>-all
//   wgsl: `... if (${C.on('parallax')}) { ... } if (${C.on('high')}) { ... } ...`
//   return C.wrap({ wgsl, hooks, ... });                // binds the bits when the lighting code reads them
//
// `all` off turns every part off. `high` off selects the cheaper tier; `?tier=low` or `?tier.<plugin>=low` does too.
// `c-all` and `c-high` switch every plugin at once, as in cost.js.
// C.is(part) answers the same on the CPU. C.low says whether the low tier was asked for at load.
// In a pass of your own, add C.bind(group, binding) to its WGSL and bind C.buffer there as a uniform.
// C.watch(fn) calls fn() whenever a switch changes, for plugins that keep the state in their own uniforms.

import * as Base from './cost.js';
import { AT } from '../shade-common.js';

const ROWS = 8, SLOTS = ROWS * 4;
const TYPE = `array<vec4f, ${ROWS}>`;
const NAME = 'rCostU';
const SCENERY = new Set(['furn', 'road', 'facade', 'trees', 'shops']);
const stores = new WeakMap();

/** Tier asked for at load: 'low' or whatever else was given. */
export const tierOf = (Q, name) => Q.get(`tier.${name}`) ?? Q.get(`q.${name}`) ?? Q.get('tier') ?? (Q.get('q') === 'low' ? 'low' : null);

function store(shared, device) {
  let S = stores.get(shared);
  if (!S) {
    S = { bits: new Float32Array(SLOTS), buffer: device.createBuffer({ label: 'r-cost', size: SLOTS * 4, usage: 0x48 }), slots: new Map(), owner: null };
    stores.set(shared, S);
  }
  return S;
}

/**
 * The engine's own slots for the lighting shader. Passes of their own read a copy in `C.buffer`, so `C.bind` works
 * whether or not the pass declares `shU`.
 */
function shared(ctx, parts) {
  const C = Base.cost(ctx, parts), watchers = [], { device } = ctx;
  const S = store(ctx.shared ?? ctx, device);
  const [, row, col] = /shU\.cost\[(\d+)\]\[(\d)\]/.exec(C.on('all')) ?? [];
  if (row === undefined) return { ...C, low: Base.tierOf(ctx.Q, ctx.name) === 'low', get buffer() { return ctx.ubuf; }, bind: () => '', watch(fn) { watchers.push(fn); } };
  const slot = row * 4 + +col, word = `shU.cost[${row}][${col}]`, fn = `rCostW${slot}`;
  const list = ['all', 'high', ...parts.filter((p) => p !== 'all' && p !== 'high')];
  const sync = () => {
    let m = 0;
    for (let i = 0; i < list.length; i++) if (!C.is(list[i])) m |= 1 << i;
    if (S.bits[slot] === m) return;
    S.bits[slot] = m;
    device.queue.writeBuffer(S.buffer, slot * 4, S.bits, slot, 1);
    for (const f of watchers) f();
  };
  for (const k of ['c-all', 'c-high', ...list.map((p) => `c-${ctx.name}-${p}`)]) ctx.app.switch?.(k, sync);
  sync();
  return {
    on: (p) => C.on(p).replace(`u32(${word})`, `${fn}()`),
    is: C.is,
    low: Base.tierOf(ctx.Q, ctx.name) === 'low',
    buffer: S.buffer,
    bind: (group = 0, binding = 0) => `@group(${group}) @binding(${binding}) var<uniform> ${NAME}: ${TYPE};\nfn ${fn}() -> u32 { return u32(${NAME}[${row}][${col}]); }\n`,
    watch(fn) { watchers.push(fn); },
    wrap(plugin) {
      const out = C.wrap(plugin);
      const reads = !!plugin.patch || [plugin.wgsl ?? '', ...Object.values(plugin.hooks ?? {})].some((c) => String(c).includes(fn + '('));
      if (reads) out.wgsl = `fn ${fn}() -> u32 { return u32(${word}); }\n${plugin.wgsl ?? ''}`;
      return out;
    },
  };
}

export function cost(ctx, parts = []) {
  if (AT.cost !== undefined && Base.tierOf) return shared(ctx, parts);
  const { name, Q, device } = ctx;
  const S = store(ctx.shared ?? ctx, device);
  if (!S.slots.has(name)) {
    if (S.slots.size >= SLOTS) throw new Error(`r-cost: no slot left for ${name}`);
    S.slots.set(name, S.slots.size);
  }
  const slot = S.slots.get(name), word = `${NAME}[${slot >> 2}][${slot & 3}]`;
  const list = ['all', 'high', ...parts.filter((p) => p !== 'all' && p !== 'high')];
  if (list.length > 24) throw new Error(`r-cost: too many parts in ${name}`);
  const low = tierOf(Q, name) === 'low';
  const watchers = [];
  let sw = [];
  const bit = (p) => { const i = list.indexOf(p); if (i < 0) throw new Error(`r-cost: no part ${p} in ${name}`); return 1 << i; };
  const mask = () => {
    if (!sw[0].on || !group[0].on) return (1 << list.length) - 1;
    let m = low || !group[1].on ? 2 : 0;
    for (let i = 1; i < list.length; i++) if (!sw[i].on) m |= 1 << i;
    return m;
  };
  const sync = () => {
    const m = mask();
    if (S.bits[slot] === m) return;
    S.bits[slot] = m;
    device.queue.writeBuffer(S.buffer, slot * 4, S.bits, slot, 1);
    for (const f of watchers) f();
  };
  const declare = (k) => ctx.app.switch?.(k, sync) ?? { on: true };
  const group = ['all', 'high'].map((g) => declare(`c-${g}`));
  sw = list.map((p) => declare(`c-${name}-${p}`));
  sync();

  return {
    /** WGSL bool: true while `part` is on. */
    on: (p) => `((u32(${word}) & ${bit(p)}u) == 0u)`,
    is: (p) => (mask() & bit(p)) === 0,
    low,
    buffer: S.buffer,
    bind: (group = 0, binding = 0) => `@group(${group}) @binding(${binding}) var<uniform> ${NAME}: ${TYPE};\n`,
    watch(fn) { watchers.push(fn); },
    wrap(plugin) {
      const reads = !!plugin.patch || [plugin.wgsl ?? '', ...Object.values(plugin.hooks ?? {})].some((c) => String(c).includes(NAME));
      if (!reads) return plugin;
      // One binding serves every plugin. The host reads `bindings` after all are created, so a plugin that the
      // actors' shader keeps can take it over from a scenery-only one.
      const me = { local: plugin.scenery ?? SCENERY.has(name), list: [...(plugin.bindings ?? [])] };
      if (!S.owner || (S.owner.local && !me.local)) {
        S.owner?.list.pop();
        me.list.push([`var<uniform> ${NAME}: ${TYPE}`, { buffer: {} }, S.buffer]);
        S.owner = me;
      }
      return { ...plugin, bindings: me.list };
    },
  };
}
