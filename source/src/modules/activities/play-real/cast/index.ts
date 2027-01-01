import type { Appearance } from '../../../characters/api.ts';
import { actorOpts, ahead } from './gender.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Actor, ActorOptions, CastHold, NpcOptions } from '../../../pedestrians/api.ts';
import type {} from '../../../player/api.ts';
import type { Install } from '../contract.ts';
import { may } from '../../peaceful-people/rules.ts';
import { seen } from '../stray.ts';
import type { Enrolled, Registry } from '../registry.ts';
import { enrolBodies } from './bodies.ts';
import { claim } from './origin.ts';
import { fairHit } from './road.ts';
import { Roster } from './roster.ts';
import { roleOf, sourceOf, stagedFoe, standIn } from './roles.ts';

interface Member { p: Enrolled; h: CastHold; calm: number; ran: boolean }

const PAUSE = 1.2;

export const install: Install = (ctx, real) => {
  const reg = real as Registry, roster = new Roster(ctx, reg), bodies = enrolBodies(ctx, reg, (p, from) => roster.add(p, from));
  let later: { p: Enrolled; at: number }[] = [];
  const settle = (dt: number) => { bodies(); roster.update(dt); if (later.length) later = later.filter((l) => { if (reg.now < l.at) return true; l.p.staged = false; return false; }); };
  ctx.events.on('melee:engage', ({ ped, fighter }) => {
    if (!fighter?.scripted) return;
    const p = (reg.find(fighter.actor ?? ped) ?? reg.find(fighter.body?.character?.())) as Enrolled | null;
    if (p && !p.seized && !p.released && !p.staged) {
      p.staged = true;
      void fighter.done?.then((why) => { later.push({ p, at: reg.now + (why === 'ko' ? 10 : 2) }); });
    }
  });
  const peds = ctx.services.pedestrians, bridge = peds?.castRules, spawnActor = peds?.spawnActor?.bind(peds), spawnNpc = peds?.spawnNpc?.bind(peds);
  if (!peds || !bridge || !spawnActor || !spawnNpc) return { update: settle };
  const members: Member[] = [];
  let fixed = false, given: ActorOptions | null = null, from = '';

  const adopt = (p: Enrolled) => {
    const actor = p.actor!;
    let m: Member | null = null;
    const h = bridge.hold(actor, {
      off: () => p.role === 'exempt' && !p.released,
      own: () => p.ownFight,
      open: () => p.touchable(),
      crime: () => p.role !== 'foe' && p.role !== 'exempt',
      road: (v, speed) => may('run-over') && !!m && !ctx.services.transit?.riding && fairHit({ at: actor.position, doing: m.h.doing, goal: m.h.goal, sinceRide: m.h.sinceRide }, v, speed),
      struck: (hit) => { if (!may('actor-hit')) return; p.struckAt = reg.now; if (m) { m.calm = 0; m.ran = hit.byPlayer; } },
      keep: () => p.alive && p.role !== 'exempt' && (p.seized || p.fresh || !!m?.h.hurt) && (p.seized || !!m?.h.hurt || seen(ctx, actor.position)),
    });
    if (!h) return;
    m = { p, h, calm: 0, ran: false };
    members.push(m);
    p.keeper = { open: () => !h.hidden, hurt: () => h.hurt, keep: () => h.keep(), drop: () => h.drop() };
    if (given) {
      const a = reg.activity();
      p.role = roleOf(given, a, fixed, from); p.source = sourceOf(a) || 'hosts';
      p.staged = !fixed && stagedFoe(given);
      roster.add(p, from, () => h.doing === 'go');
    }
    (p as { adoptLook?(l: Appearance | undefined): void }).adoptLook?.(h.look);
  };
  reg.adopt = adopt;

  const enrol = (actor: Actor | null, o: ActorOptions, still: boolean, src: string) => {
    if (!actor) return;
    given = o; fixed = still; from = src;
    try { reg.person(actor); } catch (e) { console.warn('[real] cast', e); } finally { given = null; fixed = false; }
  };
  const ours = (o: ActorOptions | undefined) => { const src = claim() || (o?.invulnerable ? 'missions' : ''); return standIn(o?.appearance) ? '' : src; };

  peds.spawnActor = (at, yaw, o) => {
    const mine = ours(o), look = mine && o?.appearance ? ahead(o.appearance, o.name, o.role || 'host', ctx.services.characters, mine === 'encounters', o.gender) : undefined;
    const actor = spawnActor(at, yaw, look ? actorOpts(o, look) : o);
    if (mine) enrol(actor, o ?? {}, false, mine);
    return actor;
  };
  peds.spawnNpc = (at: V3, yaw: number, o?: NpcOptions) => {
    const mine = ours(o);
    if (!mine) return spawnNpc(at, yaw, o);
    const look = ahead(o?.appearance, o?.name, o?.role || 'host', ctx.services.characters, mine === 'encounters', o?.gender);
    const opts = look ? actorOpts(o, look) : o ?? {};
    let actor: Actor | null = null;
    try { actor = bridge.stand(at, yaw, opts, spawnActor) ?? bridge.post?.(at, yaw, opts, spawnNpc, spawnActor) ?? null; } catch (e) { console.warn('[real] cast', e); }
    if (!actor) return spawnNpc(at, yaw, opts);
    enrol(actor, opts, true, mine);
    const a = actor;
    return () => a.remove();
  };

  return {
    update(dt) {
      settle(dt);
      for (let i = members.length - 1; i >= 0; i--) {
        const m = members[i], { p, h } = m;
        if (!p.alive || p.actor!.state === 'removed') { members.splice(i, 1); if (p.alive) p.end(); continue; }
        h.tick(dt);
        if (!h.kept) continue;
        p.released = true;
        if (h.hurt || p.seized) { m.calm = 0; continue; }
        if ((m.calm += dt) > PAUSE) h.leave(m.ran && p.fresh);
      }
    },
  };
};
