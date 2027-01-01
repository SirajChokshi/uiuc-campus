import { outlook } from '../../core/outlook.ts';
import { keptLook, resolved } from './people-pdata9/persona.ts';
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import { downpour, inRain } from '../characters/animcrowd/rain.ts';
import { RAIN } from '../characters/animcrowd/rainpose.ts';
import type { Appearance, Character, Crowd } from '../characters/api.ts';
import { arrivals } from '../characters/popin/misc.ts';
import { bodiesHeld } from '../characters/crowds/thrift.ts';
import type { Agent } from './agent.ts';
import { brawling } from './melee/brawls.ts';
import { express } from './reactions/anims.ts';
import type { Sim } from './sim.ts';
import { segT } from './util.ts';
import { FarBodies } from './hillclimb/walkA-view.ts';
import { wet } from './people-prof1/cover.ts';
import { keepsBody } from './drive-firecrew/kept.ts';

interface Handle { crowd: number | null; full: Character | null; fought?: number; resolved?: Appearance | null }

export class View {
  private ctx: Ctx;
  private crowd: Crowd;
  private cap: number;
  private used = 0;
  private heroes: number;
  private spare: Character[] = [];
  private live = new Set<Agent>();
  private t = 0;
  hurried = 0;
  dressing = false;
  private thinned = false;
  private nearR: number;

  constructor(ctx: Ctx, cap: number, heroes: number, nearR: number) {
    this.ctx = ctx; this.cap = cap; this.heroes = heroes; this.nearR = nearR;
    this.crowd = ctx.services.characters.crowd(cap);
    if (this.crowd?.object) { this.crowd.object.userData.pedestrians = true; ctx.scene.add(this.crowd.object); }
  }

  private handle(a: Agent) {
    let h = a.view as Handle | null;
    if (!h) { h = a.view = { crowd: null, full: null } as Handle; this.live.add(a); }
    return h;
  }

  private toCrowd(a: Agent, h: Handle) {
    if (h.crowd !== null || !this.crowd || this.used >= this.cap) return;
    const id = this.crowd.add(keptLook(a));
    if (typeof id !== 'number' || id < 0) return;
    h.crowd = id; this.used++;
    resolved(a, this.crowd, id);
    if (a.npc) arrivals.pass(this.ctx, a, this.crowd, id);
    this.crowd.set(id, a.position.x, a.position.y, a.position.z, a.yaw, a.anim, a.speed);
  }
  private fromCrowd(h: Handle) {
    if (h.crowd === null) return;
    this.crowd.remove(h.crowd); h.crowd = null; this.used--;
  }
  private toFull(a: Agent, h: Handle) {
    let c = this.spare.pop();
    const look = keptLook(a);
    if (c) c.setAppearance(look); else c = this.ctx.services.characters.create(look);
    if (!c?.object) return;
    this.fromCrowd(h);
    h.full = c;
    resolved(a, c);
    if (a.npc) arrivals.pass(this.ctx, a, c);
    c.play(a.anim, a.speed);
    c.update(1.5);
    c.object.visible = true;
    this.ctx.scene.add(c.object);
  }
  private fromFull(h: Handle) {
    if (!h.full) return;
    h.full.object.removeFromParent();
    this.spare.push(h.full); h.full = null;
  }

  handOver(from: Agent, to: Agent) {
    if (!from.view) return;
    to.view = from.view; from.view = null; this.live.delete(from); this.live.add(to);
    const h = to.view as Handle;
    keptLook(to);
    if (h.full) resolved(to, h.full); else if (h.crowd !== null) resolved(to, this.crowd, h.crowd);
  }

  release(a: Agent) {
    const h = a.view as Handle | null;
    if (!h) return;
    this.fromCrowd(h); this.fromFull(h);
    a.view = null; this.live.delete(a);
  }

  private shown(a: Agent, sim: Sim) {
    const n = a.npc;
    if (!n) return !outlook.thin || !!outlook.life?.shows(a);
    if (n.actor) return !n.actor.hidden && a.dist <= 110;
    const inside = sim.focus.inside;
    if (a.dist > (inside ? 60 : 90)) return false;
    if (inside && (n.building === inside || n.indoor) && Math.abs(a.position.y - sim.focus.y) > 4 && !n.opts.anyFloor) return false;
    return true;
  }

  update(sim: Sim, dt: number) {
    this.t -= dt;
    if (sim.fill?.opening) this.t = 0;
    const back = this.thinned && !outlook.thin;
    if (this.thinned !== outlook.thin) { this.thinned = outlook.thin; this.t = 0; }
    if (this.t <= 0) { this.t = 0.2; this.assign(sim, back); }
    const cam = this.ctx.camera.position, f = sim.focus;
    for (const a of this.live) {
      const h = a.view as Handle, p = a.position;
      if (h.full) {
        const o: THREE.Object3D = h.full.object;
        const t = segT(p.x, p.z, cam.x, cam.z, f.x, f.z), gap = Math.hypot(cam.x + (f.x - cam.x) * t - p.x, cam.z + (f.z - cam.z) * t - p.z);
        o.visible = !!a.npc || brawling(a) || this.thinned || cam.y - p.y > 4 || t > 0.75 || gap > 1.6 - t * 1.2;
        o.position.set(p.x, p.y, p.z); o.rotation.y = a.yaw;
        h.full.play(a.anim, a.speed);
        if (!brawling(a)) express(h.full, a, sim);
        h.full.update(dt);
      } else if (h.crowd !== null) this.crowd.set(h.crowd, p.x, p.y, p.z, a.yaw, a.anim, a.speed);
    }
    this.bodies?.update();
    this.crowd?.update(dt);
    if (this.bodies && sim.far.n && wet(this.ctx.services?.env as { weather?: string; rain?: number } | undefined, !!downpour() && RAIN.count > 0)) this.bodies.everyone(this.live, (list) => inRain(this.ctx, list, this.crowd, dt));
    else inRain(this.ctx, this.live, this.crowd, dt);
  }

  refresh() { this.t = 0; }
  private bodies: FarBodies | null = null;
  follow(sim: Sim) {
    if (!FarBodies.fits(this.crowd)) return;
    this.bodies = new FarBodies(sim.far, this.crowd, { take: (a) => this.lend(a), give: (a, id) => { const h = this.handle(a); h.crowd = id; resolved(a, this.crowd, id); }, free: () => { this.used--; } });
    sim.far.open(Math.max(20, 28 * sim.crowd.budget), this.bodies);
  }
  private lend(a: Agent) {
    let h = a.view as Handle | null;
    if (h?.full) return -1;
    keptLook(a);
    if (!h || h.crowd === null) { h = this.handle(a); this.toCrowd(a, h); }
    if (h.crowd === null) return -1;
    const id = h.crowd; a.view = null; this.live.delete(a);
    return id;
  }
  drawnBy(a: Agent): [Character | Crowd, number] | null { const h = a.view as Handle | null; return h?.full ? [h.full, -1] : h && h.crowd !== null ? [this.crowd, h.crowd] : null; }

  private assign(sim: Sim, back = false) {
    const f = sim.focus, cands: { a: Agent; score: number }[] = [];
    const consider = (a: Agent) => {
      if (a.sheltered || !this.shown(a, sim)) { this.release(a); return; }
      const h = this.handle(a);
      const dx = a.position.x - f.x, dz = a.position.z - f.z, d = Math.hypot(dx, dz);
      a.dist = d;
      if (a.npc && keepsBody(a, d)) { cands.push({ a, score: d - 1000 }); return; }
      if ((a.npc || !outlook.life || outlook.life.bodies(a)) && d < this.nearR + 6 && Math.abs(a.position.y - f.y) < (a.npc?.opts.anyFloor ? 4 : 5)) {
        const front = d < 4 ? 0 : (dx * f.fx + dz * f.fz) / d;
        if (brawling(a) || a.state === 'down' || a.state === 'hit') h.fought = sim.time;
        const hold = h.full && h.fought !== undefined && sim.time - h.fought < 10 ? 20 : 0;
        const score = d - (brawling(a) ? 40 : hold) + (front < -0.2 ? 10 : 0) - (h.full ? 5 : 0) - (a.npc ? 4 : 0) - (!h.full && (a.state === 'down' || a.state === 'hit') ? -20 : 0);
        cands.push({ a, score });
      }
    };
    for (const a of sim.npcs) { a.dist = Math.hypot(a.position.x - f.x, a.position.z - f.z); consider(a); }
    for (const a of sim.agents) consider(a);
    if (this.bodies && sim.far.n && !outlook.thin) sim.far.offer(this.nearR, (a, score) => { if (score < this.nearR) cands.push({ a, score }); });
    cands.sort((u, v) => u.score - v.score);
    const want = new Set<Agent>();
    const heroes = Math.min(this.heroes, bodiesHeld());
    for (const c of cands) { if (want.size >= heroes) break; if (c.score < this.nearR && (!c.a.grounded || c.a.dist < this.nearR)) want.add(c.a); }
    for (const a of want) if (a.far >= 0) sim.far.promote(a, 4);
    for (const a of this.live) { const h = a.view as Handle; if (h.full && !want.has(a)) this.fromFull(h); }
    const t0 = performance.now(), all = !!sim.fill?.opening;
    let more = false;
    for (const a of want) {
      const h = this.handle(a);
      if (h.full) continue;
      if (performance.now() - t0 > Math.max(this.hurried, all ? sim.fill!.dress : 1.5)) { more = true; break; }
      this.toFull(a, h);
    }
    let made = 0;
    for (const a of this.live) {
      const h = a.view as Handle;
      if (h.full || h.crowd !== null) continue;
      if (want.has(a) && more && !all && !back) continue;
      if (++made > 40 && !all && !back && !(this.hurried && performance.now() - t0 < this.hurried)) { more = true; break; }
      this.toCrowd(a, h);
    }
    this.dressing = more;
    if (more || sim.populating) this.t = 0;
  }
}
