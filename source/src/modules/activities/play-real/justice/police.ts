import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type { Ped } from '../../../pedestrians/api.ts';
import type { Fighter } from '../../../player/api.ts';
import { spares } from '../../peaceful-people/rules.ts';
import type { Offence, Person, RealService } from '../api.ts';

type Hit = GameEvents['ped:hit'];

declare module '../../../../core/types.ts' {
  interface GameEvents {
    'police:struck': Hit & {   again?: boolean };
  }
}

const SAME = 0.3;
const LULL = 20;

interface Heard { ped: Ped; x: number; z: number; t: number; cause: string; taken: boolean; hit: Hit }
interface Bout { told: number; last: number; own: boolean }
interface Blow { ped: Ped; f?: Fighter; t: number; heavy: boolean }

export class Desk {
  private ctx: Ctx;
  private real: RealService;
  private heard: Heard[] = [];
  private stand = new WeakMap<Person, Ped>();
  private bouts = new WeakMap<Person, Bout>();
  private blow: Blow | null = null;
  constructor(ctx: Ctx, real: RealService) {
    this.ctx = ctx; this.real = real;
    ctx.events.on('ped:hit', (e) => {
      if (!e.byPlayer) return;
      const t = ctx.time;
      while (this.heard.length && t - this.heard[0].t > SAME) this.heard.shift();
      this.heard.push({ ped: e.ped, x: e.x, z: e.z, t, cause: e.cause ?? (ctx.services.player.mode === 'drive' ? 'vehicle' : 'punch'), taken: this.open(), hit: e });
    });
    ctx.events.on('melee:hit', (e) => { if (e.by === 'player' && e.ped) this.blow = { ped: e.ped, f: e.fighter, t: ctx.time, heavy: e.heavy }; });
  }

  private open() { const S = this.ctx.services; return !!S.police && !S.police.suspended && S.player.mode !== 'locked'; }

  static cares(o: Offence) {
    const p = o.person;
    return !!p && o.byPlayer && (o.cause === 'punch' || o.cause === 'vehicle') && p.role !== 'foe' && p.role !== 'exempt';
  }

  cast(f: Fighter): Person | null {
    return ((f.actor ? this.real.find(f.actor) : null) ?? this.real.find(f.ped) ?? this.real.find(f.body?.character?.()) ?? null) as Person | null;
  }

  landed(o: Offence, at: number): Blow | null {
    const b = this.blow, p = o.person;
    if (o.cause !== 'punch' || !p || !b || Math.abs(b.t - at) > SAME) return null;
    const who = b.f ? this.cast(b.f) : (this.real.find(b.ped) as Person | null);
    if (who) return who === p ? b : null;
    const q = b.ped.position;
    return !p.ped && !b.f?.actor && !!q && Math.hypot(q.x - o.at.x, q.z - o.at.z) < 2 ? b : null;
  }

  private claim(o: Offence, p: Person, at: number, b: Blow | null) {
    const same = (h: Heard) => {
      const id = h.ped?.id, other = this.real.find(h.ped);
      if (other === p) return true;
      if (b && (h.ped === b.ped || id === b.ped.id)) return true;
      if (p.ped && (h.ped === p.ped || id === p.ped.id)) return true;
      if (p.ped || other || Math.hypot(h.x - o.at.x, h.z - o.at.z) >= 3) return false;
      return !this.ctx.services.pedestrians?.near?.(h.x, h.z, 4).includes(h.ped);
    };
    let i = -1, best = Infinity;
    this.heard.forEach((h, k) => {
      const late = Math.abs(h.t - at), cost = late * 20 + Math.hypot(h.x - o.at.x, h.z - o.at.z);
      if (h.cause === o.cause && late <= SAME && cost < best && same(h)) { best = cost; i = k; }
    });
    return i < 0 ? undefined : this.heard.splice(i, 1)[0];
  }

  report(o: Offence, at: number, cares = Desk.cares(o)) {
    const p = o.person;
    if (!p || spares('offence')) return false;
    const f = this.landed(o, at), was = this.claim(o, p, at, f);
    let bout = o.cause === 'punch' ? this.bouts.get(p) : undefined;
    if (bout && at - bout.last > LULL) { this.bouts.delete(p); bout = undefined; }
    if (bout) bout.last = at;
    if (was?.taken) {
      if (o.cause === 'punch' && !p.ped) this.bouts.set(p, { told: at, last: at, own: true });
      return cares;
    }
    if (!cares || !this.open()) return false;
    if (!was && bout && (f?.f || bout.own) && (bout.own || !(o.ko || (o.down && at - bout.told > 12)))) return false;
    const { x, y, z } = o.at;
    const e: GameEvents['police:struck'] = was ? { ...was.hit, again: true } : { ped: p.ped ?? f?.ped ?? this.standIn(p), byPlayer: true, x, y, z, cause: o.cause === 'vehicle' ? 'vehicle' : 'punch', speed: o.cause === 'vehicle' ? o.speed : 3.2, vehicle: o.vehicle };
    if (o.cause === 'punch' && (f?.f || (!p.ped && (was || bout)))) this.bouts.set(p, { told: at, last: at, own: !p.ped && (!!was || !!bout?.own) });
    this.ctx.events.emit('police:struck', e);
    return true;
  }

  private standIn(p: Person): Ped {
    let s = this.stand.get(p);
    if (!s) this.stand.set(p, (s = { id: -1000 - p.id, position: { ...p.position }, state: 'hit', name: p.name || undefined }));
    return s;
  }
}
