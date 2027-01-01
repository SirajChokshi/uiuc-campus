import type { Context } from '../../../core/keys/scheme.ts';
import type { Slice } from '../../../core/keys/wheel.ts';
import { borrowLabel } from '../../../core/peaceful-borrow/borrow.ts';
import { borrowNear, borrowOffer, borrowRefused } from '../../../core/peaceful-keys/borrow.ts';
import { borrowBlame } from '../../../core/peaceful-theft/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Judge } from './filter.ts';
import { CALL_ICON } from './own.ts';

const ID = 'borrow';
type Prompt = { action: string; label: string; item?: { run(): void; enabled?(): boolean; theft?: unknown; rough?: unknown } };
const read = (m: unknown) => (typeof m === 'function' ? (m as () => unknown)() : m);
const marked = (p: Prompt) => read(p.item?.theft) === true || !!read(p.item?.rough);
const promptOf = (ctx: Ctx) => (ctx.interactions?.active as Prompt[] | undefined)?.find((p) => p.action === 'vehicle');

function offered(ctx: Ctx) {
  const p = promptOf(ctx);
  if (!p?.item || marked(p) || borrowRefused(p.item as never, p.label) || borrowOffer(p.label, p.action) !== true) return null;
  return p;
}

export function borrowSlices(ctx: Ctx, c: Context): Slice[] {
  if (c !== 'foot') return [];
  const p = offered(ctx), v = (ctx.services.vehicles as { offered?: { kind?: string; name?: string; spec?: { two?: boolean } } | null } | undefined)?.offered;
  if (!p || !v) return [];
  const label = p.label, short = borrowLabel(v, '').trim();
  return [{
    id: ID, label, short, icon: CALL_ICON, color: '#7fb8ff', detail: 'Empty vehicles are free to borrow', order: 12, rough: false, theft: false,
    run: () => {
      const now = offered(ctx);
      if (!now || now.item !== p.item || now.label !== label || now.item?.enabled?.() === false) return;
      now.item!.run();
    },
  }];
}

export function borrowJudge<J extends Judge>(j: J, ctx: Ctx): J {
  return {
    ...j,
    verdict(s, c, page) {
      if (s.id === ID) return !offered(ctx);
      if (s.act === 'vehicle' && c === 'foot') {
        const p = promptOf(ctx);
        if (p && !marked(p)) {
          const b = borrowOffer(p.label, p.action);
          if (b !== null) return !b;
        }
      }
      if (!j.playing() && s.activity === undefined && [s.label, s.detail, s.off].some((t) => borrowBlame(t, borrowNear()))) return true;
      return j.verdict(s, c, page);
    },
  };
}
