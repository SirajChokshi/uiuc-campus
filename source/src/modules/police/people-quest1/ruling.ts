
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';

type Hit = GameEvents['ped:hit'];
interface Person { readonly id: number; readonly role: string; readonly position: V3; readonly ped?: unknown; readonly body?: unknown }
interface Cast { readonly people?: readonly Person[]; find?(who: unknown): Person | { kind: string } | null }
interface Offence { cause: string; person?: Person; byPlayer: boolean; at: V3 }
interface Ruling { offence: Offence; verdict: { police?: boolean } }

export const SAME = 0.3, WAIT = 0.4;

interface Heard { o: Offence; t: number; police?: boolean; ruled: boolean; used: boolean }
interface Held { e: Hit; who: Person; cause: string; t: number }

export class Rulings {
  private ctx: Ctx;
  private pass: (e: Hit) => void;
  private heard: Heard[] = [];
  private held: Held[] = [];
  readonly tally = { held: 0, passed: 0, spared: 0 };

  constructor(ctx: Ctx, pass: (e: Hit) => void) {
    this.ctx = ctx; this.pass = pass;
    const ev = ctx.events as unknown as { on(name: string, f: (e: never) => void): unknown } | undefined;
    if (!ev?.on) return;
    ev.on('real:offence', (o: Offence) => {
      if (!o?.person || !o.byPlayer || (o.cause !== 'punch' && o.cause !== 'vehicle')) return;
      this.prune();
      this.heard.push({ o, t: ctx.time, ruled: false, used: false });
    });
    ev.on('real:verdict', (r: Ruling) => {
      const h = r?.offence?.person ? this.heard.find((q) => q.o === r.offence) : undefined;
      if (!h) return;
      h.ruled = true; h.police = !!r.verdict?.police;
      if (this.held.length) this.settle();
    });
    ev.on('police:struck', (e: Hit & { again?: boolean }) => {
      if (!this.held.length || !e || e.again) return;
      const who = this.who(e);
      const i = this.held.findIndex((q) => q.who === who || (!who && Math.hypot(q.e.x - e.x, q.e.z - e.z) < 3));
      if (i >= 0) { const [q] = this.held.splice(i, 1), h = this.match(q); if (h) h.used = true; }
    });
  }

  private get cast() { return (this.ctx.services as unknown as { real?: Cast }).real; }

  private who(e: Hit): Person | null {
    const cast = this.cast;
    if (!e.ped || !cast?.find || !cast.people?.length) return null;
    const p = cast.find(e.ped);
    if (p) return 'role' in p ? p : null;
    if (e.ped.id < -1000) return cast.people.find((q) => q.id === -1000 - e.ped.id) ?? null;
    return null;
  }

  private prune() { const now = this.ctx.time; if (this.heard.length) this.heard = this.heard.filter((h) => now - h.t < 1.5); }

  private match(q: Held) {
    let best: Heard | undefined;
    for (const h of this.heard) if (!h.used && h.o.person === q.who && h.o.cause === q.cause && Math.abs(h.t - q.t) <= SAME && (!best || Math.abs(h.t - q.t) < Math.abs(best.t - q.t))) best = h;
    return best;
  }

  hold(e: Hit): boolean {
    const who = this.who(e);
    if (!who) return false;
    this.prune();
    const cause = e.cause ?? (this.ctx.services.player.mode === 'drive' ? 'vehicle' : 'punch');
    this.held.push({ e, who, cause, t: this.ctx.time });
    this.tally.held++;
    this.settle();
    return true;
  }

  update() { if (this.held.length) this.settle(); }

  private settle() {
    const now = this.ctx.time;
    for (let i = 0; i < this.held.length;) {
      const q = this.held[i], h = this.match(q), late = now - q.t >= WAIT;
      if (!(h?.ruled) && !late) { i++; continue; }
      this.held.splice(i, 1);
      if (h) h.used = true;
      if (!h || h.police) { this.tally.passed++; this.pass(q.e); } else this.tally.spared++;
    }
  }
}
