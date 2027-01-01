
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anchor, AnchorPlace } from '../../indoorlife/api.ts';
import type { Activities } from '../director.ts';
import type { Markers } from '../fx.ts';
import { CATALOGS } from '../goods.ts';
import type { Icon } from '../icons.ts';
import { anchorOf, gather, type Counters } from '../packs/indoors/counters.ts';
import type { Shop } from '../sites.ts';

type Desk = { placed: Activities['placed']; sites: Activities['sites']; fx: Activities['fx']; step: Activities['step']; } & { draw(dt: number): void };
type Board = { left: Counters['left']; within: Counters['within']; lead: Counters['lead']; link: Counters['link']; rites: Counters['rites'] } & { reset(): void };

const deskOf = (ctx: Ctx) => { const d = ctx.services.activities as unknown as Desk | undefined; return d && typeof d.draw === 'function' ? d : null; };

export interface Asked { anchors: Anchor[]; icons: (Icon | null)[] }

export function countersIn(ctx: Ctx, building: string): Asked {
  const d = deskOf(ctx), c = d?.placed as unknown as Board | undefined, out: Asked = { anchors: [], icons: [] };
  if (!d || !c || !d.sites?.shops) return out;
  for (const s of (d.sites.shops as Shop[]).filter((q) => q.building?.id === building)) { out.anchors.push(anchorOf(s)); out.icons.push(CATALOGS[s.kind]?.icon ?? null); }
  for (const r of c.rites ?? []) if (r.lore.site?.buildingId === building) { out.anchors.push({ type: 'rite', id: r.lore.id, name: r.lore.name, act: r.act, text: r.lore.text, at: r.lore.site?.at }); out.icons.push(null); }
  return out;
}

export interface Sign { icon: Icon; x: number; y: number; z: number }

export function signsOf(asked: Asked, find: (a: Anchor) => AnchorPlace | null | undefined, height: number): Sign[] {
  const low = Math.max(1.6, Math.min(2.3, (height || 3) - 0.35)), here: { at: [number, number]; s: NonNullable<AnchorPlace['spot']>; icon: Icon }[] = [];
  asked.anchors.forEach((a, i) => { const icon = asked.icons[i], s = icon && find(a)?.spot; if (s) here.push({ at: s.at, s, icon: icon! }); });
  return gather(here).map(([{ s, icon }]) => ({ icon, x: s.look[0], y: s.y + Math.min(2.25, low), z: s.look[1] }));
}

export function drawEarly(ctx: Ctx, signs: () => readonly Sign[], H = new Hooks()) {
  const d = deskOf(ctx);
  if (!d) return;
  const draw = d.draw.bind(d);
  H.put(d, 'draw', (dt) => {
    const list = ctx.services.interiors?.inside ? [] : signs(), fx = d.fx as Markers | undefined;
    if (!list.length || !fx || d.step?.type === 'buy') { draw(dt); return; }
    const end = fx.end;
    fx.end = function () {
      delete (fx as Partial<Markers>).end;
      const p = ctx.services.player.position, t = ctx.time;
      let n = 0;
      for (const s of list) {
        const r = Math.hypot(s.x - p.x, s.z - p.z);
        if (r > 22 || r < 2 || n > 3) continue;
        n++;
        const k = Math.min(1, (22 - r) / 6) * Math.min(1, (r - 2) / 2);
        fx.icon(s.icon, s.x, s.y + Math.sin(t * 1.6 + s.x) * 0.04, s.z, Math.min(0.26, 0.15 + r * 0.006) * k);
      }
      end.call(fx);
    };
    try { draw(dt); } finally { if (Object.prototype.hasOwnProperty.call(fx, 'end')) delete (fx as Partial<Markers>).end; }
  });
}

export function keepGuidance(ctx: Ctx, walking: () => boolean) {
  const c = deskOf(ctx)?.placed as unknown as Board | undefined;
  if (!c || typeof c.reset !== 'function') return;
  const reset = c.reset.bind(c);
  c.reset = () => {
    const was = c.within, lead = c.lead;
    reset();
    if (!c.within && was && lead && !c.left && walking()) c.left = { id: was, t: ctx.time };
  };
}

export function countersNow(ctx: Ctx): (() => void) | undefined {
  const d = deskOf(ctx) as (Desk & { enterInterior?(id: string): void }) | null;
  if (!d || !Object.prototype.hasOwnProperty.call(d, 'enterInterior')) return undefined;
  const later = d.enterInterior!, now = Object.getPrototypeOf(d).enterInterior as ((id: string) => void) | undefined;
  if (typeof now !== 'function') return undefined;
  d.enterInterior = (id) => now.call(d, id);
  return () => { d.enterInterior = later; };
}
