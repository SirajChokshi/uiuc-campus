import { gigHidden } from '../../peaceful-gigs/index.ts';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Anim, Appearance, CharactersService } from '../../../characters/api.ts';
import { hostOf, regular } from '../../missions/regulars.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { arriving } from '../../free-roam/arrival.ts';
import { hostArrives, hostChosen, hostStays } from '../../free-roam/arrival-hosts.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Activity } from '../../plan.ts';
import { layer, noticed, xz, yawTo } from './cast.ts';
import { castLook, fitsRole } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

export const COME = 140, GO = 165, MOST = 6;
const CLEAR = 25;

interface Post { at: XZ; yaw: number; look: Appearance; role: { idle: Anim; run?: boolean } }
interface Live { a: Activity; post: Post; who: Actor }
interface Off { l: Live; mode: 'stay' | 'aside' | 'leave'; t: number; wait: number; run: boolean; legs: number; order: number; walking: boolean }

export class Keepers {
  private h: PackHost;
  readonly off = new Map<string, Off>();

  static of(h: PackHost) { return layer(h.ctx) ? new Keepers(h) : undefined; }
  private constructor(h: PackHost) { this.h = h; }

  far(d: number) { return d > GO; }

  recall(id: string, idle: Anim, look?: Stamped): Actor | undefined {
    const o = this.off.get(id);
    if (!o) return undefined;
    this.off.delete(id);
    o.order++;
    const { who, post } = o.l;
    if (who.state === 'removed') return undefined;
    if (look && !fitsRole(who, look)) { who.remove(); return undefined; }
    const gap = dist(xz(who), post.at), [fx, fz] = yawForward(post.yaw);
    const settle = () => { if (who.state !== 'removed' && !this.off.has(id)) { who.face([post.at[0] + fx * 3, post.at[1] + fz * 3]); who.play(idle); } };
    if (gap < 1) { who.stop(); settle(); }
    else if (who.teleport && !noticed(this.h.ctx, xz(who)) && !noticed(this.h.ctx, post.at)) { who.stop(); who.teleport(post.at, post.yaw); settle(); }
    else void who.walkTo(post.at, { speed: gap > 15 ? 2.6 : 1.7, within: 0.4 }).then((ok) => { if (ok) settle(); });
    return who;
  }

  shy(at: XZ, fresh: boolean) { return !fresh && noticed(this.h.ctx, at); }

  stand(l: Live, delay = 0, run = false, started?: string) {
    const id = l.a.id, begun = started ? this.h.activities.find((q) => q.id === started) : undefined;
    const chased = (this.h.ctx.services.police?.level ?? 0) > 0;
    const busy = !!this.h.active || started !== undefined;
    const clears = !busy || chased || id === started || (!!begun && !begun.dynamic && dist(begun.at, l.post.at) < CLEAR);
    const mode = !clears ? 'stay' : id === started && !run && !chased ? 'aside' : 'leave';
    const o: Off = { l, mode, t: 0, wait: delay, run: run || chased, legs: 0, order: 0, walking: false };
    if (!clears) l.who.play('idle');
    this.off.set(id, o);
  }

  update(dt: number) {
    if (!this.off.size) return;
    const here = this.h.here, ctx = this.h.ctx;
    for (const [id, o] of this.off) {
      const who = o.l.who;
      if (who.state === 'removed') { this.off.delete(id); continue; }
      const p = xz(who), d = dist(p, here);
      if (d > GO + 20 || dist(o.l.post.at, here) > GO + 20) { this.drop(id, who); continue; }
      if (o.mode === 'stay') continue;
      if (o.mode === 'aside') {
        if ((o.t += dt) < o.wait || o.legs) continue;
        o.legs = 1;
        const post = o.l.post.at, to = this.aside(post, here);
        if (to) void who.walkTo(to, { speed: 1.5 }).then((ok) => { if (ok && this.off.get(id) === o) { who.face(post); who.play('idle'); } });
        continue;
      }
      o.t += dt;
      if (o.t < o.wait) continue;
      if (o.t > o.wait + 3 && !noticed(ctx, p, 6)) { this.drop(id, who); continue; }
      if (o.walking || who.state === 'hurt' || who.state === 'down') continue;
      if (o.legs >= 3) { if (who.dismiss) { this.off.delete(id); void who.dismiss({ run: o.run }); continue; } }
      const n = ++o.order;
      o.walking = true;
      who.play('idle');
      const to = this.h.sites.nearby(p, 25, 45, yawTo(here, p) + (o.legs++ % 2 ? 0.8 : -0.6));
      void who.walkTo(to, { speed: o.run ? 3.8 : 1.6, run: o.run }).then(() => { if (o.order === n) { o.walking = false; o.wait = o.t + 1.5; } });
    }
  }

  private aside(post: XZ, here: XZ): XZ | null {
    const s = this.h.sites, y = yawTo(here, post);
    for (const k of [0.9, -0.9, 1.5, -1.5, 0.4, -0.4]) for (const r of [6, 9]) {
      const [fx, fz] = yawForward(y + k), q: XZ = [post[0] + fx * r, post[1] + fz * r];
      if (!s.blocked(q, 0.8) && !s.onRoadway(q) && s.clearLine(post, q) && !s.fenced(post, q)) return q;
    }
    return null;
  }

  private drop(id: string, who: Actor) { this.off.delete(id); who.remove(); }
}

interface Hosts<L extends Live> {
  live: Map<string, L>;
  fresh: number; wait: number; last?: XZ;
  post(a: Activity): Post | null;
  clip(anim: Anim, or: Anim): Anim;
  offered(a: Activity): boolean;
  tend(l: L, here: XZ, d: number, dt: number): void;
  leave(l: L, delay?: number, run?: boolean): void;
  started(id: string): void;
  update(dt: number): void;
}

export function hostLook(C: CharactersService | undefined, a: Pick<Activity, 'name' | 'kind'>, look: Appearance): Stamped {
  if (hostOf(look)) return castLook(regular(C, look), { role: 'host' }, C);
  if (look.gender && look.role) return castLook(look, { role: 'host' }, C);
  const team = a.kind === 'dash' || a.kind === 'bike_race' || look.outfit === 'athlete';
  return castLook(look, { role: 'host', places: team ? [a.name] : undefined }, C);
}

export function keepHosts<T extends object>(h: PackHost, owner: T): T {
  const k = Keepers.of(h);
  if (!k) return owner;
  const o = owner as unknown as Hosts<Live & { hailed: boolean; fidget: number; again: number }>;
  const S = h.ctx.services, begun = o.started.bind(o);
  let started: string | undefined;
  const none = new Set<string>();
  o.started = (id) => { started = id; try { begun(id); } finally { started = undefined; } };
  const offered = o.offered.bind(o);
  o.offered = (a) => !gigHidden(a) && offered(a);
  o.leave = (l, delay = 0, run = false) => { o.live.delete(l.a.id); k.stand(l, delay, run, started); };
  o.update = (dt) => {
    o.fresh -= dt;
    if ((o.wait -= dt) > 0) return;
    const step = 0.4, here = h.here;
    o.wait = step;
    if (o.last && dist(o.last, here) > 40) o.fresh = 2;
    o.last = here;
    k.update(step);
    if (h.indoors) return;
    const open = !h.active && (S.police?.level ?? 0) === 0;
    for (const l of [...o.live.values()]) {
      const d = dist(l.a.at, here);
      if (l.who.state === 'removed') { o.live.delete(l.a.id); continue; }
      if (k.far(d)) { o.live.delete(l.a.id); l.who.remove(); continue; }
      if (!open || !o.offered(l.a)) { o.leave(l); continue; }
      hostStays(h.ctx, l.a.id);
      o.tend(l, here, d, step);
    }
    if (!open || !S.pedestrians?.spawnActor) return;
    const near = h.activities.filter((a) => !o.live.has(a.id) && dist(a.at, here) < COME && o.offered(a)).sort((a, b) => dist(a.at, here) - dist(b.at, here));
    let made = 0;
    const paced = arriving(h.ctx);
    const arrives = (a: Activity, post: Post) => {
      const off = k.off.get(a.id);
      if (off && off.l.who.state !== 'removed') { hostStays(h.ctx, a.id); return true; }
      return hostArrives(h.ctx, a.id, a.at, post.at);
    };
    for (const a of near) {
      if (none.has(a.id)) continue;
      if (o.live.size >= MOST) {
        let far: Live | undefined, most = dist(a.at, here) + 30;
        const chosen = paced && hostChosen(h.ctx, a.at, o.post(a)?.at);
        if (chosen) most = -1;
        for (const l of o.live.values()) {
          const g = dist(l.a.at, here);
          if (g > most && !noticed(h.ctx, xz(l.who)) && !(paced && hostChosen(h.ctx, l.a.at, l.post.at))) { most = g; far = l; }
        }
        if (!far || !o.post(a)) {
          if (!chosen) { if (paced) continue; return; }
        } else {
          if (!arrives(a, o.post(a)!)) continue;
          o.live.delete(far.a.id); far.who.remove();
        }
      }
      const post = o.post(a);
      if (!post || !arrives(a, post)) continue;
      const idle = o.clip(post.role.idle, 'idle');
      const look = hostLook(S.characters, a, post.look);
      post.look = look;
      const who = k.recall(a.id, idle, look) ?? S.pedestrians.spawnActor(post.at, post.yaw, { appearance: look, gender: look.gender, role: look.role, anim: idle, indoor: false, greet: true, invulnerable: true, unseen: k.shy(post.at, o.fresh > 0) });
      if (!who) { none.add(a.id); continue; }
      o.live.set(a.id, { a, post, who, hailed: false, fidget: 3, again: 0 });
      if (o.fresh <= 0 || ++made >= 3) break;
    }
  };
  return owner;
}
