
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { genderOf, readGender, roleGender, type Appearance, type Character, type Gender } from '../../characters/api.ts';
import { fetchDetail, veilBatched } from '../../characters/hillclimb/walkin-folk-stand.ts';
import { askedGender, carryPersona, keptPersona, personaAs, personaOn } from '../actors/persona.ts';
import type { Agent } from '../agent.ts';
import type { NpcOptions } from '../api.ts';
import { onlyDrawn, shownGender } from '../people-pdata9/persona.ts';
import type { Sim } from '../sim.ts';
import type { View } from '../view.ts';

interface Handle { crowd: number | null; full: Character | null; resolved?: Appearance | null }
type Drawn = { crowd: View['crowd'] } & Pick<View, 'handOver' | 'release' | 'refresh' | 'update'> & { assign?(sim: Sim): void };

export const simOf = (ctx: Ctx): Sim | null => (ctx.services.pedestrians?.brawls as unknown as { sim?: Sim } | undefined)?.sim ?? null;

const all = new WeakMap<object, Bodies>();
export function bodiesOf(ctx: Ctx): Bodies | null {
  let b = all.get(ctx);
  if (!b) { const sim = simOf(ctx); if (!sim?.npcs) return null; all.set(ctx, (b = new Bodies(ctx, sim))); }
  return b;
}

export class Bodies {
  readonly sim: Sim;
  private ctx: Ctx;
  private waiting = new Set<Agent>();
  private veiled = new Set<Agent>();
  private hooks = new Hooks();
  private caught: Agent[] | null = null;

  constructor(ctx: Ctx, sim: Sim) { this.ctx = ctx; this.sim = sim; }
  private get view() { return reach<Drawn>(this.ctx, 'pedview'); }

  catch(spawn: () => void): Agent[] {
    const sim = this.sim;
    if (!this.hooks.on) this.hook();
    const was = this.caught, got: Agent[] = (this.caught = []);
    try { spawn(); } finally { this.caught = was; was?.push(...got); }
    return got;
  }

  private hook() {
    const sim = this.sim, spawn = sim.spawnNpc.bind(sim), near = sim.near.bind(sim), W = this.waiting;
    this.hooks.put(sim, 'spawnNpc', (at: V3, yaw: number, opts?: NpcOptions) => { const a = spawn(at, yaw, opts); this.caught?.push(a); return a; });
    this.hooks.put(sim, 'near', (x, z, r) => {
      const out = near(x, z, r);
      if (!W.size) return out;
      let n = 0;
      for (let i = 0; i < out.length; i++) if (!W.has(out[i])) out[n++] = out[i];
      out.length = n;
      return out;
    });
    const v = this.view;
    if (v?.update) {
      const update = v.update.bind(v);
      this.hooks.put(v, 'update', (who, dt) => { update(who, dt); if (this.veiled.size) this.cover(); });
    }
  }

  private cover() {
    const crowd = this.view?.crowd;
    for (const a of this.veiled) {
      const h = a.view as Handle | null;
      if (!a.alive) { this.veiled.delete(a); continue; }
      if (h?.full) h.full.object.visible = false;
      else if (h && h.crowd !== null && crowd) veilBatched(crowd, h.crowd);
    }
  }

  veil(list: Iterable<Agent>, on: boolean) {
    const v = this.view;
    if (!v) return;
    if (!this.hooks.on) this.hook();
    let shown = false;
    for (const a of list) {
      if (on) { if (a.alive) this.veiled.add(a); continue; }
      if (!this.veiled.delete(a)) continue;
      shown = true;
      const h = a.view as Handle | null, p = a.position;
      if (h?.full) h.full.object.visible = true;
      else if (h && h.crowd !== null) v.crowd?.set(h.crowd, p.x, p.y, p.z, a.yaw, a.anim, a.speed);
    }
    if (on) this.cover();
    else if (shown) {
      for (const a of list) if (a.alive && !this.drawn(a)) { v.assign?.(this.sim); break; }
      for (const a of list) { const c = (a.view as Handle | null)?.full; if (c) { c.object.position.set(a.position.x, a.position.y, a.position.z); c.object.rotation.y = a.yaw; c.object.updateMatrixWorld(); } }
      this.cover();
    }
  }
  get hidden() { return this.veiled.size; }

  fetch(list: Iterable<Agent>, eye: V3) {
    let all = true;
    for (const a of list) {
      const c = (a.view as Handle | null)?.full;
      if (c && a.alive) { c.object.position.set(a.position.x, a.position.y, a.position.z); if (!fetchDetail(c, Math.hypot(a.position.x - eye.x, a.position.z - eye.z))) all = false; }
    }
    return all;
  }

  hold(list: Iterable<Agent>, on: boolean, building?: string) {
    if (!this.hooks.on) this.hook();
    for (const a of list) {
      if (on && a.alive) this.waiting.add(a); else this.waiting.delete(a);
      if (building && a.npc) a.npc.building = building;
    }
  }
  prune() { for (const a of this.waiting) if (!a.alive) this.waiting.delete(a); for (const a of this.veiled) if (!a.alive) this.veiled.delete(a); }
  rest() { this.prune(); if (!this.waiting.size && !this.veiled.size) this.hooks.off(); }
  get held() { return this.waiting.size; }

  refresh() { this.view?.refresh(); }
  drawn(a: Agent) { const h = a.view as Handle | null; return !!h && (!!h.full || h.crowd !== null); }
  settled(list: Iterable<Agent>, within = 40) {
    if (!this.view) return true;
    const f = this.sim.focus;
    for (const a of list) if (a.alive && !a.npc?.actor?.hidden && !this.drawn(a) && Math.hypot(a.position.x - f.x, a.position.z - f.z) < within) return false;
    return true;
  }
  bodies(list: Iterable<Agent>) {
    const out: Character[] = [];
    for (const a of list) { const c = (a.view as Handle | null)?.full; if (c) out.push(c); }
    return out;
  }

  pass(from: Agent | undefined, to: Agent | undefined) {
    const v = this.view;
    if (!v || !from?.view || !to || to.view || from === to) return false;
    const was = personaOn(from), asked = to.npc?.opts.role || to.look.role;
    const h = from.view as Handle, crowd = h.full || h.crowd === null ? null : v.crowd;
    const body = h.full ? h.full.appearance : h.crowd === null ? null : crowd?.appearance?.(h.crowd);
    const drawn: Gender = readGender(h.full ? h.full.drawnGenders?.()?.now : h.crowd === null ? null : crowd?.drawnGenders?.(h.crowd)?.now)
      ?? readGender(h.full ? h.full.gender : h.crowd === null ? null : crowd?.gender?.(h.crowd))
      ?? genderOf(body) ?? genderOf(h.resolved) ?? was.gender;
    const stated = !!roleGender(asked) || (onlyDrawn(to) ? !!askedGender({ name: to.name }) : !!keptPersona(to) || !!to.look.gender || !!to.npc?.opts.gender);
    const now = stated ? personaOn(to) : was;
    if (stated && drawn !== now.gender) return false;
    const role = [asked, now.role, was.role].find((r) => !!r && (roleGender(r) ?? drawn) === drawn) ?? 'visitor';
    const look = (shownGender(from.look) ?? drawn) === drawn ? from.look : body && shownGender(body) === drawn ? body : { ...from.look, model: undefined, identity: undefined };
    const who = personaAs(now, drawn, role);
    carryPersona(to, { ...who, name: (!stated && to.name) || who.name }, to.name, { ...look, gender: drawn, role });
    v.handOver(from, to);
    return true;
  }

  at(x: number, z: number, y: number, r = 0.05) {
    for (const a of this.sim.npcs) if (Math.abs(a.position.x - x) <= r && Math.abs(a.position.z - z) <= r && Math.abs(a.position.y - y) < 1) return a;
    return undefined;
  }
}
