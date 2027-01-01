import type { PartMaker, Shell } from './walkin-api.ts';
import { Portal } from './walkin-portal.ts';

const none: Shell = { prepare: async () => false, open() {}, crossed() {}, update() {}, close() {} };

const make: PartMaker = (w) => {
  const p = Portal.of(w);
  if (!p) return { shell: none };
  return {
    shell: p,
    readying: (d, l) => p.gate(d, l),
    hold: (d, l, t) => p.holds(d, l, t),
    left: (d, l) => p.left(d, l),
    crossing: (c) => p.crossing(c),
    tick: (dt) => p.tick(dt),
    rest: () => p.rest(),
  };
};
export default make;
