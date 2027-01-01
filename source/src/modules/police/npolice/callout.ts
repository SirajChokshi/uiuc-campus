import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { crewFor, type Entry } from '../footcops/rules.ts';
import type { Host } from '../tactics/host.ts';

export interface Visit { eta: number; squad: readonly unknown[]; halls: { how: Entry; crew: number; search(level: number): void } }

const LINES = ['We have a call from inside that building. Send someone in.', 'Caller says it happened indoors. Nearest unit, take a look inside.'];

export const arrival = (level: number) => Math.max(6, 11 - level);

export class Callout<V extends Visit> {
  private ctx: Ctx;
  private h: Host;
  private send: (door: XZ) => V;
  private mine: V | null = null;

  constructor(ctx: Ctx, h: Host, send: (door: XZ) => V) { this.ctx = ctx; this.h = h; this.send = send; }

  report(now: V | null, door: XZ): V | null {
    const w = this.h.wanted, S = this.ctx.services;
    if (now || !w.level || !this.h.indoors || w.gaveUp || S.homes?.current) return now;
    const v = (this.mine = this.send(door));
    if (w.level <= 2) v.halls.search(w.level);
    else { v.halls.how = 'follow'; v.halls.crew = crewFor(w.level, 'follow'); }
    v.eta = arrival(w.level);
    this.h.say('Dispatch', LINES[Math.floor(this.ctx.time) % LINES.length], true);
    S.hud?.toast(w.level <= 2 ? 'Police are on their way in. Get away from here' : 'Police are coming into the building for you!', 4);
    return v;
  }

  left(v: V) {
    const early = v === this.mine && !v.squad.length && !this.h.everSeen;
    this.mine = null;
    if (!early || this.h.bust || !this.h.wanted.level) return false;
    const w = this.h.wanted, p = this.ctx.services.player.position;
    this.h.mark(p.x, p.z); this.h.lostTrail = false;
    w.grace = Math.max(w.grace, 8); w.unseen = 0; w.searching = false;
    return true;
  }
}
