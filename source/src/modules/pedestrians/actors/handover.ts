import { actorHeld, asksNone, noteDrawn } from '../people-pdata9/persona.ts';
import type { Agent } from '../agent.ts';
import type { NpcOptions, PedestriansService } from '../api.ts';
import type { Sim } from '../sim.ts';
import { askedGender, carryPersona, keepPersona, keptPersona, labelRole, personaOn, settled, spoken, suits } from './persona.ts';

const fitted = new WeakMap<object, Set<string>>();

export function fitHandover(svc: PedestriansService, sim: Sim) {
  let done = fitted.get(svc);
  if (!done) fitted.set(svc, (done = new Set()));
  const adopt = svc.adopt, borrow = svc.borrow, spawnNpc = svc.spawnNpc;
  if (adopt && !done.has('adopt')) {
    const next: typeof adopt = (actor) => {
      const a = actor?.ped as Agent | undefined;
      if (!a?.look) return adopt.call(svc, actor);
      const p = personaOn(a), name = a.name;
      const got = adopt.call(svc, actor);
      if (!got) return got;
      const b = got.ped as Agent;
      carryPersona(b, p, undefined);
      const release = got.release.bind(got);
      return {
        ped: b,
        release() {
          keepPersona(b);
          const now = keptPersona(b) ?? p, again = release(), c = again?.ped as Agent | undefined;
          if (c) carryPersona(c, now, name && now.role !== p.role ? now.name : name);
          return again;
        },
      };
    };
    done.add('adopt');
    svc.adopt = next;
  }
  if (borrow && !done.has('borrow')) {
    const next: typeof borrow = (ped, opts = {}) => {
      const a = ped as Agent;
      if (!a?.look) return borrow.call(svc, ped, opts);
      if (!suits(a, opts ?? {})) return null;
      const p = personaOn(a);
      const got = borrow.call(svc, ped, { ...opts, gender: p.gender, role: opts?.role || (opts?.name && labelRole(opts.name)) || p.role });
      const b = got?.actor.ped as Agent | undefined;
      if (!got || !b) return got;
      keepPersona(b);
      return { ...got, look: keepPersona(b) };
    };
    done.add('borrow');
    svc.borrow = next;
  }
  if (spawnNpc && !done.has('spawnNpc')) {
    const next: typeof spawnNpc = (at, yaw, opts = {}) => {
      const drawn = asksNone(opts ?? {}) && !askedGender(opts ?? {});
      const o: NpcOptions = opts?.appearance ? actorHeld(settled(opts)) : actorHeld({ ...opts });
      const last = sim.npcs[sim.npcs.length - 1], remove = spawnNpc.call(svc, at, yaw, o);
      const a = sim.npcs[sim.npcs.length - 1];
      if (a && a !== last && !a.npc?.actor) {
        const p = personaOn(a, o);
        if (drawn) noteDrawn(a);
        if (a.npc && a.npc.opts.lines?.some((l) => l.includes('{'))) a.npc.opts.lines = a.npc.opts.lines.map((l) => spoken(l, p));
      }
      return remove;
    };
    done.add('spawnNpc');
    svc.spawnNpc = next;
  }
}
