import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance, CharactersService } from '../../../characters/api.ts';
import { hostOf, regular } from '../../missions/regulars.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import type { Contract } from '../../missions/gigs.ts';
import type { Contact, Job } from '../../missions/jobs.ts';
import { gigPerson } from '../../play-real/jobs/gigs.ts';
import type { Plan, Step } from '../../plan.ts';
import type { Director } from '../../session.ts';
import { makeProp, type PropKind } from '../../missions/props.ts';
import { AHEAD, castFor, detain, doorNear, memberOf, sendOff, xz, type Bye, type Cast, type Door } from './cast.ts';
import { Goods } from './goods.ts';
import { castLook } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

interface Guest { a: Actor; home: XZ; mood: string; route?: XZ[]; pause: number }
interface Owner { who?: Guest; leaving: unknown[] }

const MOST = 4;

export function customerLook(C: CharactersService | undefined, look: Appearance, who?: string, place?: string): Stamped {
  if (hostOf(look)) return castLook(regular(C, look), { name: who, role: 'customer' }, C);
  return castLook(look, who ? { name: who, role: 'customer', places: [place], keepsName: true } : { role: 'staff' }, C);
}

export class Customers {
  private d: Director;
  private owner: Owner;
  private cast?: Cast;
  private job?: Job;
  private plan?: Plan;
  private clock = 0;
  private ids = new Map<Step, string>();
  private failed = new Set<Step>();
  private item: PropKind = 'bag';
  goods?: Goods;

  constructor(d: Director, owner: object) { this.d = d; this.owner = owner as Owner; }

  get on() { return !!this.cast; }
  private gone: Actor[] = [];
  get leaving() { this.gone = this.gone.filter((a) => { const m = memberOf(a); return !!m && a.state !== 'removed' && (m.phase === 'bye' || m.phase === 'walk' || m.phase === 'rest'); }); return this.gone.length; }
  private off(a: Actor, bye: Bye) { if (!sendOff(a, bye)) return false; if (!this.gone.includes(a)) this.gone.push(a); return true; }

  begin(job: Job, plan: Plan, item: PropKind = 'bag') {
    this.end();
    if (job.cab) return;
    this.item = item;
    this.cast = castFor(this.d.ctx, this.d.sites, plan);
    if (!this.cast) return;
    this.job = job; this.plan = plan; this.clock = 0;
    this.goods ??= new Goods(this.d.ctx);
    plan.steps.forEach((s, i) => { if (job.people.has(s)) this.ids.set(s, `stop${i}`); });
  }
  end() { this.cast = this.job = this.plan = undefined; this.ids.clear(); this.failed.clear(); }

  take(s: Step, now = true): Actor | null {
    const c = this.job?.people.get(s), id = this.ids.get(s);
    if (!c || !id || !this.cast) return null;
    const S = this.d.ctx.services, job = this.job!, plan = this.plan!, owner = this.owner;
    const deal = job.deals.get(s) as Contract | undefined, look = customerLook(S.characters, c.appearance, deal?.who, s.site?.name);
    c.appearance = look;
    const a = this.cast.get(id, {
      at: c.at, yaw: c.yaw, anim: c.anim, now, look,
      bye: { wait: 1.2, door: s.site?.buildingId ? doorNear(this.d.ctx, this.d.sites, c.at, 40, s.site.buildingId) : undefined },
      make: (unseen) => {
        try {
          const who = S.pedestrians?.spawnActor?.(c.at, c.yaw, { appearance: look, gender: look.gender, role: look.role, anim: c.anim, indoor: false, greet: false, invulnerable: true, crime: false, unseen });
          if (!who) return null;
          const view = { job, plan, step: s, deal: job.deals.get(s) as Contract | undefined, get who() { return owner.who; }, get leaving() { return owner.leaving; } };
          return gigPerson(view, this.d, who, c);
        } catch (e) { console.warn('[activities] person', e); return null; }
      },
    });
    if (!a) { this.failed.add(s); return a; }
    if (this.goods) {
      if (job.deals.has(s)) this.goods.free(a); else this.goods.hold(a, () => makeProp(this.item));
    }
    return a;
  }

  update(dt: number, s: Step | undefined) {
    const cast = this.cast, plan = this.plan, job = this.job;
    if (!cast || !plan || !job || !s || (this.clock -= dt) > 0) return;
    this.clock = 0.4;
    if (this.d.indoors()) return;
    const p = this.d.here();
    let n = 0;
    for (let i = plan.steps.indexOf(s) + 1; i > 0 && i < plan.steps.length && n < MOST; i++) {
      const q = plan.steps[i], id = this.ids.get(q);
      if (!id || this.failed.has(q)) continue;
      if (cast.has(id)) { n++; continue; }
      if (dist(p, job.people.get(q)!.at) > AHEAD) continue;
      this.take(q, false);
      return;
    }
  }

  release(a: Actor) { return this.off(a, { wait: 1.5 }); }

  detain(a: Actor) { detain(a); }

  pass(a: Actor, give: boolean, close: boolean) { if (memberOf(a)) this.goods?.meet(a, give, close); }

  served(a: Actor, s: Step, give: boolean, to: XZ, bye: Anim) {
    const door = this.door(a, s, give ? 60 : 30);
    const calm: Anim = give && bye === 'cheer' && this.goods ? (this.d.ctx.services.characters?.clipInfo?.('nod') ? 'nod' : 'idle') : bye;
    return this.off(a, { wait: give ? 2.4 : 1.6, anim: calm, to, door });
  }

  private door(a: Actor, s: Step, reach: number): Door | undefined {
    const b = s.site?.buildingId;
    return b ? doorNear(this.d.ctx, this.d.sites, xz(a), reach, b) : undefined;
  }
}
