





import { AT } from '../shade-common.js';
const SLOT = { gi: 0, road: 1, facade: 2, trees: 3, shops: 4, furn: 5, cars: 6, detail: 7 };
const MORE = 32, given = new Map();
function place(name) {
  if (name in SLOT) return [AT.sh + SLOT[name] * 4 + 3, `shU.sh[${SLOT[name]}].w`];
  if (!given.has(name)) {
    if (given.size >= MORE) throw new Error(`cost: no slot left for ${name}`);
    given.set(name, given.size);
  }
  const i = given.get(name);
  return [AT.cost + i, `shU.cost[${i >> 2}][${i & 3}]`];
}

export const tierOf = (Q, name) => Q.get(`tier.${name}`) ?? Q.get(`q.${name}`) ?? Q.get('tier') ?? Q.get('q');

export function cost(ctx, parts = []) {
  const name = ctx.name, [at, word] = place(ctx.name), Q = ctx.Q;
  const list = ['all', 'high', ...parts.filter((p) => p !== 'all' && p !== 'high')];
  if (list.length > 24) throw new Error(`cost: too many parts in ${name}`);
  const low = tierOf(Q, name) === 'low';
  const group = ['all', 'high'].map((g) => ctx.app.switch?.(`c-${g}`, () => sync()) ?? { on: true });
  let sw = [];
  const sync = () => {
    if (!ctx.U) return;
    const m = mask();
    if (ctx.U[at] === m) return;
    ctx.U[at] = m;
    ctx.device.queue.writeBuffer(ctx.ubuf, at * 4, ctx.U, at, 1);
  };
  const bit = (p) => { const i = list.indexOf(p); if (i < 0) throw new Error(`cost: no part ${p} in ${name}`); return 1 << i; };
  const mask = () => {
    if (!sw[0].on || !group[0].on) return (1 << list.length) - 1;
    let m = low || !group[1].on ? 2 : 0;
    for (let i = 1; i < list.length; i++) if (!sw[i].on) m |= 1 << i;
    return m;
  };
  sw = list.map((p) => ctx.app.switch?.(`c-${name}-${p}`, sync) ?? { on: true });
  return {
    on: (p) => `((u32(${word}) & ${bit(p)}u) == 0u)`,
    is: (p) => (mask() & bit(p)) === 0,
    wrap(plugin) {
      const { setup, begin } = plugin;
      return {
        ...plugin,
        setup(inner) { inner.U[at] = mask(); return setup?.call(plugin, inner); },
        begin(...a) { sync(); return begin?.apply(plugin, a); },
      };
    },
  };
}
