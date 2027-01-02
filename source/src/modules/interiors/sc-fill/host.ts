import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { fitBeside, readyRakes } from '../climb/beside.ts';
import { hostReturns } from '../climb/stack-back.ts';
import { alignBeside, hostStack, keepBasements } from '../climb/stack-host.ts';
import { holdLiftsOf, hostWells } from '../climb/stack-wells.ts';
import { hostRepeats } from '../climb/stair-repeats.ts';
import type { HeroHop, HeroSpec, Place } from '../hero-spec.ts';
import type { PLink, Plan } from '../plan.ts';
import { fittingOf } from '../hero-site.ts';
import { isShaped, joinMore } from './keep.ts';
import { clearFill, seatFill } from './seat.ts';
import { guard, shapedOf, shapeLayout } from './shape.ts';
import { holdDrawnWalks, walkDrawn } from './walks.ts';
import { fillOf } from './spec.ts';
import { aimFill, fillLayout, fillReturns, governsFill, renumbered, type Travel } from './travel.ts';

interface Hosted { spec: HeroSpec; broken: boolean }
type Ride = { kind: PLink['kind']; at: XZ };
interface Ready { b: Building; L: InteriorLayout; ents: Entrance[]; generated: boolean; units: unknown[] }
type Live = Parameters<typeof fillReturns>[0] & { R: Ready };
interface Service {
  heroes: { of(id: string): readonly Hosted[]; inward(k: HeroHop): unknown; values(): Iterable<Hosted> };
  homesIn: Map<string, unknown>;
  passageList(): { b: Building; host: Building; door: Entrance }[];
  live: Live | null;
  prepare(b: Building): Promise<Ready>;
  returns(l: Live, landed?: HeroHop): void;
  free(): boolean;
  go(fn: () => Promise<unknown>, sound?: string): void;
  serial<T>(fn: () => Promise<T>): Promise<T>;
  travel(level: number, o: { link?: Ride }): Promise<void>;
  stage?(R: Ready, f: InteriorFloor, ...rest: unknown[]): Promise<unknown>;
  enterHero(h: Hosted, o: object, via: Place): Promise<boolean>;
}

const wiring = new WeakMap<object, (l: Live) => boolean>();
export const wireFilled = (svc: object, l: object) => wiring.get(svc)?.(l as Live) ?? false;

export function hostFill(ctx: Ctx, svc: object, fit: (ctx: Ctx, svc: object) => void) {
  hostReturns(ctx, svc);
  const I = svc as Service, was = I.prepare.bind(I), returns = I.returns.bind(I);
  joinMore();
  const stage = I.stage?.bind(I);
  if (stage) I.stage = (R, f, ...rest) => {
    if (shapedOf(f)?.drawn) guard(f, true);
    return stage(R, f, ...rest).then((s) => { try { const P = (s as { plan?: Plan } | undefined)?.plan; if (P) aimFill(R.L, P); } catch (err) { console.warn(`[interiors] could not aim the stairs of ${R.b.id}`, err); } return s; });
  };
  hostStack(ctx, svc);
  hostWells(svc);
  hostRepeats(svc);
  fit(ctx, svc);
  const usual = I.prepare.bind(I);
  const fitted = (b: Building) => usual(b).then((R) => { keepBasements(svc, R); holdLiftsOf(svc, R); return R; });
  I.prepare = (b) => {
    const hosts = I.heroes.of(b.id);
    if (!hosts.some((h) => fillOf(h.spec))) return fitted(b);
    return was(b).then(async (R) => {
      await readyRakes(hosts);
      const own = hosts.find((h) => !h.broken && fillOf(h.spec));
      if (own && !I.homesIn.has(R.b.id) && !R.units.length) try { seatFill(R.L, R.b, own.spec, fillOf(own.spec)!, (x, z) => { const g = ctx.geo.height(x, z), w = ctx.services?.world?.groundY?.(x, z) ?? g; return w > g + 1.5 ? g : Math.max(g, w); }, !!fittingOf(own.spec)?.only, R.generated); } catch (err) { console.warn(`[interiors] could not seat the floors of ${R.b.id}`, err); }
      alignBeside(ctx, svc, R);
      const more = own && fillOf(own.spec)!.more;
      if (more) try { shapeLayout(R.L, R.b, own.spec, fillOf(own.spec)!); } catch (err) { console.warn(`[interiors] could not reshape ${R.b.id}`, err); }
      if (more && !I.homesIn.has(R.b.id) && !R.units.length) holdDrawnWalks(R.L, own.spec, fillOf(own.spec)!, (k) => I.heroes.inward?.(k));
      renumbered(hosts, () => fitBeside(R.L, R.b, R.ents, R.generated, I.heroes, I.homesIn.has(R.b.id) || R.units.length > 0, (x, z) => ctx.geo.height(x, z), () => I.passageList()));
      keepBasements(svc, R);
      if (more && !I.homesIn.has(R.b.id) && !R.units.length) walkDrawn(R.L, R.b, R.ents, R.generated, own.spec, fillOf(own.spec)!, (k) => I.heroes.inward?.(k));
      try { fillLayout(R.L, hosts); } catch (err) { console.warn(`[interiors] could not fill ${R.b.id}`, err); }
      return R;
    });
  };
  const travel = (l: Live): Travel<Hosted> => {
    const p = ctx.services.player.position, hud = ctx.services.hud;
    return {
      add: (q: Interaction) => ctx.interactions.add(q),
      on: () => I.live === l && I.free(),
      menu: hud?.menu ? (t, items) => hud.menu(t, items) : undefined,
      ride: (level, link) => I.go(() => I.serial(() => (I.live === l ? I.travel(level, { link }) : Promise.resolve())), link.kind === 'elevator' ? 'elevator_ding' : 'door_metal'),
      back: (h, to: Place, s) => I.go(() => I.serial(() => I.enterHero(h, {}, to)), s),
      here: [p.x, p.z],
      now: () => [p.x, p.z],
    };
  };
  wiring.set(svc, (l) => { clearFill(ctx, l); return governsFill(l); });
  I.returns = (l, landed) => {
    const h = I.heroes.of(l.R.b.id).find((q) => fillOf(q.spec));
    if (!h || !fillReturns(l, landed, travel(l), ctx.assets?.get(h.spec.id))) { returns(l, landed); return; }
    if (isShaped(l.plan)) for (const q of (ctx.interactions as unknown as { items?: Set<Interaction> }).items ?? []) if (q.at === null && q.label === 'Exit building') q.enabled = () => false;
  };
}
