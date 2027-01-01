
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { KINDS, Scenery, answer, type Held } from './probe.ts';

export const lane: Lane = {
  start(ctx: Ctx) {
    const D = (globalThis as Any).__dual;
    if (D && D.client !== 'new') return;
    let S: Scenery | null = null, of: Any = null;
    const scenery = () => {
      const E: Any = cut.engine;
      if (E !== of) {
        of = E; S = null;
        const held: Held | null = E?.app?.loader?.probe?.() ?? null;
        if (held) S = new Scenery({ layers: E.app.layers, held, services: ctx.services, hidden: (k) => !!E.hiding?.isHidden(k), views });
      }
      return S;
    };
    const views = () => (globalThis as Any).__peek;
    (cut as Any).probe = {
      version: 1,
      answers: (kind: string) => KINDS.includes(kind) && !(kind === 'peek' && !views() && (ctx.services as Any).interiors?.peek?.sites),
      check(kind: string, args: Any[], o: { strict?: boolean } = {}) {
        const s = scenery();
        if (!s) return cut.engine ? 'engine keeps no record of its scenery' : 'engine not running';
        return answer(s, kind, args, !!o.strict);
      },
      seen: (key: string) => scenery()?.seen(key) ?? null,
    };
  },
};
