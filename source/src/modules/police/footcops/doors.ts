import type { XZ } from '../../../core/data.ts';
import { loadWork } from '../../../core/portals.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist } from '../nav.ts';
import type { Cruiser, Host, Officer } from '../tactics/host.ts';
import type { Indoors } from '../tactics/indoors.ts';
import { delayFor, entryFor, gripFor, type Entry } from './rules.ts';

const CHECK_LINES = ['Check the building by the scene. {She} may have ducked in.', 'One officer, take a look inside that entrance. Just in case.'];
const TURN_LINES = ['Nothing inside. Must have kept going.', 'Lobby is clear. I will leave it at that.'];
const ONE_LINE = ['Suspect went inside. One officer is following {him} in.', '{She} ducked indoors. Going in after {him}, and mind the revolving door.'];

export class Doors {
  private ctx: Ctx;
  private h: Host;
  private say: (who: string, text: string) => void;
  private seenAt = -999;
  private now: Step | null = null;
  private step: Step | null = null;
  private left: { t: number; I: Indoors } | null = null;
  private crossing = -1;
  private offered: Interaction | null = null;

  constructor(ctx: Ctx, h: Host, say: (who: string, text: string) => void) { this.ctx = ctx; this.h = h; this.say = say; }

  start() {
    this.ctx.events.on('player:teleport', () => { if (!this.step) this.keep(); });
  }

  private keep() {
    const n = this.now, t = this.ctx.time;
    if (n && this.h.wanted.level) this.step = { ...n, t, since: this.h.seen ? 0 : n.since + (t - n.t), ever: n.ever || this.h.seen, gap: this.gapTo(n.at[0], n.at[1]) };
  }

  get waiting() {
    const s = this.step;
    if (!s || this.h.seen) return false;
    return (this.crossing >= 0 || this.h.indoors) && this.ctx.time - s.t < 60;
  }

  reset() { this.offered = null; this.seenAt = -999; this.crossing = -1; this.now = this.step = null; this.left = null; }

  track() {
    const h = this.h, p = this.ctx.services.player.position, t = this.ctx.time;
    if (h.indoors) {
      if (!this.step) this.keep();
      return;
    }
    const going = this.going();
    if (going && this.now && h.wanted.level) {
      if (this.crossing < 0) { this.keep(); this.crossing = t; }
      if (t - this.crossing < 60) return;
    } else if (this.crossing >= 0) { this.crossing = -1; this.step = null; }
    if (this.step && (h.seen || t - this.step.t > 12)) this.step = null;
    if (this.left && (t - this.left.t > 20 || !h.obs.inBuilding(p.x, p.z))) this.left = null;
    if (h.seen) this.seenAt = t;
    this.now = { at: [p.x, p.z], t, since: t - this.seenAt, ever: h.everSeen || h.seen, grace: h.wanted.grace > 0, scene: [h.known[0], h.known[1]] };
  }

  private going() {
    if (loadWork()) return true;
    const { input, interactions } = this.ctx;
    if (this.crossing >= 0 && this.offered?.enabled?.() === false) return true;
    if (input.pressed('interact')) {
      for (const a of interactions.active) if (a.action === 'interact' && a.item.at && a.item.enabled?.() === false && /^(Enter|Go straight home)/.test(a.label)) { this.offered = a.item; return true; }
    }
    this.offered = null;
    return false;
  }

  private gapTo(x: number, z: number) {
    let gap = Infinity;
    for (const c of this.h.cops) if (c.state === 'chase') gap = Math.min(gap, dist(c.position.x, c.position.z, x, z));
    for (const c of this.h.cars) if (active(c)) gap = Math.min(gap, dist(c.d.x, c.d.z, x, z));
    return gap;
  }

  judge(door: XZ, sinceSeen: number): Entry {
    const h = this.h, w = h.wanted, t = this.ctx.time;
    if (this.step && !h.seen) w.tick(0, false, 1, true, false);
    const o = this.step && t - this.step.t <= 90 ? this.step : this.now ?? null;
    this.step = this.now = this.offered = null; this.crossing = -1;
    if (w.gaveUp) return 'hide';
    if (this.left && t - this.left.t < 20) return 'follow';
    this.left = null;
    const since = o ? Math.min(sinceSeen, o.since) : sinceSeen;
    const at = o?.at ?? door;
    return entryFor({ level: w.level, everSeen: h.everSeen || !!o?.ever, sinceSeen: since, responding: o?.grace ?? w.grace > 0, gap: o?.gap ?? this.gapTo(at[0], at[1]), off: o ? dist(at[0], at[1], o.scene[0], o.scene[1]) : 0 });
  }

  begin(I: Indoors, how: Entry, gap: number) {
    const L = this.h.wanted.level, carried = this.left?.I;
    this.left = null; this.now = null;
    I.eta = delayFor(gap, L, how);
    if (how === 'check' || carried?.halls.how === 'check') I.halls.search(L);
    if (carried) { I.faces = carried.faces; I.door = carried.door; I.total = carried.total; I.eta = 3; return true; }
    if (how === 'check') {
      this.say('Dispatch', this.pick(CHECK_LINES));
      this.ctx.services.hud?.toast('An officer is coming to check this building. Get deeper inside', 4);
      return true;
    }
    if (I.halls.crew === 1) {
      this.say('Dispatch', this.pick(ONE_LINE));
      this.ctx.services.hud?.toast('They saw you go in! An officer is following you inside', 4);
      return true;
    }
    return false;
  }

  leave(I: Indoors) {
    const p = this.ctx.services.player.position, h = this.h;
    if (h.bust || !h.wanted.level || !h.obs.inBuilding(p.x, p.z)) return;
    const [fx, fz] = h.obs.nearestFree(p.x, p.z, 0.3, 4);
    if (!h.obs.free(fx, fz, 0.3)) this.left = { t: this.ctx.time, I };
  }

  over(I: Indoors) {
    const why = I.halls.over, w = this.h.wanted;
    if (!why) return false;
    this.say('Officer', why === 'turned' ? this.pick(TURN_LINES) : 'Lost {him} in here. Pulling out.');
    this.ctx.services.hud?.toast(why === 'turned' ? 'The officer missed you. Lay low' : 'Lay low inside until the heat dies down', 3);
    this.h.known = I.door; this.h.knownVel = [0, 0]; this.h.lostTrail = true;
    w.grace = 0; w.unseen = w.memory; w.searching = true;
    return true;
  }

  fill(I: Indoors, speed: number) { return gripFor(this.h.wanted.level, I.near(2.3), speed); }

  private pick(a: string[]) { return a[Math.floor(this.ctx.time * 10) % a.length]; }
}

interface Step { at: XZ; t: number; since: number; ever: boolean; grace: boolean; scene: XZ; gap?: number }

const active = (c: Cruiser) => c.mode === 'chase' || c.mode === 'parked';
