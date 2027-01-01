import { gigHidden } from '../../peaceful-gigs/index.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance, CharactersService } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import { hostOf, regular } from '../../missions/regulars.ts';
import type { Person } from '../../play-real/api.ts';
import { greeter } from '../../play-real/story/index.ts';
import type { Activity, Plan, Step } from '../../plan.ts';
import type { Director } from '../../session.ts';
import { AHEAD, castFor, sendOff, type Cast } from './cast.ts';
import { castLook } from '../persona.ts';

type Npc = NonNullable<Step['npc']>;
interface Run { a: Activity; plan: Plan; i: number; session?: unknown }

const STILL = new Set<string>(['sit', 'sit_ground', 'drive', 'ride', 'ride_stand', 'down']);

interface Scene { d: Director; run: Run; cast: Cast; clock: number; left?: { a: Actor; seed?: number }; tried: Set<number> }
const scenes = new WeakMap<Ctx, Scene>();
const directors = new WeakMap<Ctx, Director>();

const same = (a: Appearance, b: Appearance) => a.seed !== undefined && a.seed === b.seed;

export function greeterLook(C: CharactersService | undefined, s: Step, kind: string) {
  const look = s.npc!.appearance, known = hostOf(look);
  if (known) return castLook(regular(C, look), { gender: known.gender, role: known.role, name: known.name }, C);
  const receives = kind === 'delivery' && look.outfit !== 'staff', name = receives && !s.lore ? s.done?.[0] : undefined;
  return castLook(look, { name, role: receives ? 'customer' : kind === 'delivery' ? 'staff' : 'greeter', places: receives ? [s.site?.name] : undefined, keepsName: true }, C);
}

function place(sc: Scene, i: number, now: boolean): Actor | null {
  const s = sc.run.plan.steps[i], n = s?.npc;
  if (!n || STILL.has(n.anim)) return null;
  const { ctx } = sc.d, S = ctx.services;
  if (sc.d.sites.solidAt?.(n.at[0], n.at[1])) return null;
  sc.tried.add(i);
  const appearance = greeterLook(S.characters, s, sc.run.a.kind);
  return sc.cast.get(`npc${i}`, {
    at: n.at, yaw: n.yaw, anim: n.anim, now, look: appearance,
    make: (unseen) => {
      try {
        const g = sc.d.ground(n.at);
        let a: Actor | null = null;
        if (!unseen && S.real && S.pedestrians.castRules) {
          const was = new Set(S.real.near(g.x, g.z, 1));
          const off = S.pedestrians.spawnNpc(g, n.yaw, { appearance: appearance, gender: appearance.gender, role: appearance.role, anim: n.anim, indoor: false, greet: true, invulnerable: true });
          a = S.real.near(g.x, g.z, 1).find((q) => q.actor && !q.released && !was.has(q))?.actor ?? null;
          if (!a) { off(); return null; }
        } else a = S.pedestrians.spawnActor?.({ x: g.x, y: g.y, z: g.z }, n.yaw, { appearance: appearance, gender: appearance.gender, role: appearance.role, anim: n.anim, indoor: false, greet: true, invulnerable: true, unseen }) ?? null;
        if (a) greeter(ctx, { ...a.position }, () => {}, n.appearance.seed);
        return a;
      } catch (e) { console.warn('[activities] npc', e); return null; }
    },
  });
}

export function expectGreeters(ctx: Ctx, run: Run) {
  const d = directors.get(ctx);
  if (gigHidden(run.a)) return;
  if (d && !run.session && !run.a.pack && run.a.kind !== 'taxi' && run.a.kind !== 'intro' && run.plan.steps.some((s) => s.npc)) open(d, run);
}

export function meetGreeter(ctx: Ctx, spot: readonly [number, number]): (() => void) | undefined {
  const sc = scenes.get(ctx);
  if (!sc || !sc.cast.set.held) return undefined;
  const { run } = sc, i = run.i, s = run.plan.steps[i];
  if (!s?.npc || s.npc.at !== spot) return undefined;
  const a = place(sc, i, true);
  if (!a) return undefined;
  return () => {
    const seed = s.npc?.appearance.seed;
    sc.left = { a, seed };
    sendOff(a, { wait: 1.2 });
  };
}

function open(d: Director, run: Run) {
  let sc = scenes.get(d.ctx);
  if (sc?.run === run) return sc;
  const cast = castFor(d.ctx, d.sites, run.plan);
  if (!cast) return undefined;
  sc = { d, run, cast, clock: 0, tried: new Set() };
  scenes.set(d.ctx, sc);
  return sc;
}

export function bidGreeter(ctx: Ctx, n: Npc, anim: Anim, hold: number) {
  const sc = scenes.get(ctx);
  if (!sc) return false;
  const seed = n.appearance.seed;
  const l = sc.left;
  if (!l || l.seed !== seed) return false;
  sc.left = undefined;
  const p = ctx.services.real?.find(l.a) as Person | null | undefined;
  if (p?.released || p?.hurt || p?.seized) return true;
  if (l.a.state === 'removed') return false;
  l.a.face(sc.d.here());
  return sendOff(l.a, { wait: hold, anim });
}

export const knowDirector = (d: Director) => { if (d.ctx) directors.set(d.ctx, d); };

export function tendGreeters(ctx: Ctx, dt: number) {
  const sc = scenes.get(ctx);
  if (!sc) return;
  const d = sc.d;
  if (!sc.cast.set.held) { scenes.delete(ctx); return; }
  if ((sc.clock -= dt) > 0 || d.indoors()) return;
  sc.clock = 0.5;
  const steps = sc.run.plan.steps, p = d.here();
  for (let i = sc.run.i + 1; i < steps.length; i++) {
    const n = steps[i].npc;
    if (!n || sc.tried.has(i) || dist(n.at, p) > AHEAD) continue;
    if (steps.slice(sc.run.i, i).some((q) => q.npc && same(q.npc.appearance, n.appearance))) continue;
    place(sc, i, false);
    return;
  }
}
