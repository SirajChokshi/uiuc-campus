import { allows } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Figure, HeroCrowd } from '../../interiors/hero-crowd.ts';
import { roomIn, type HeroLevel, type HeroSpec } from '../../interiors/hero-spec.ts';
import { normKind } from '../../interiors/kinds.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { Lodger, Lodging } from '../../pedestrians/entry-lend/api.ts';
import { authoredLook } from '../people-hours9/gender-authored.ts';
import { atStand, isHost } from '../people-hours9/wcs-stand.ts';
import { isBar, temperIn, walks } from './temper.ts';

interface Walker { f: Figure; actor: Actor }
export interface Tender<W> { walkers(): readonly W[]; taken(w: W): void; back(w: W): void }

const SHUT = /^(pool|swimming_pool|ice_rink|stage|climbing_wall|servery)$/;
const CLOSED = new Set<string>(['stairs', 'elevator', 'kitchen_pro', 'mechanical', 'storage', 'reserved']);

export function fair(f: Figure, host: string) {
  if (isHost(f.p)) return false;
  if (f.p.outfit === 'staff' || f.opts?.appearance?.outfit === 'staff' || f.opts?.appearance?.outfit === 'police' || f.p.occupation) return false;
  if (/^work_/.test(f.opts?.anim ?? f.p.anim)) return false;
  const raw = (f.room?.room.kind ?? '').toLowerCase();
  return !SHUT.test(raw) && !(raw && CLOSED.has(normKind(raw, host)));
}

export class CrowdScuffles<W extends Walker> implements Lodging {
  private ctx: Ctx; private crowd: HeroCrowd; private spec: HeroSpec; private tend: Tender<W>;
  private level: HeroLevel | null = null;
  private here: Figure[] = [];
  private bar: boolean;
  private known = new WeakMap<object, Lodger>();
  private end: (() => void) | null = null;

  constructor(ctx: Ctx, crowd: HeroCrowd, spec: HeroSpec, tend: Tender<W>) {
    this.ctx = ctx; this.crowd = crowd; this.spec = spec; this.tend = tend;
    const rooms = spec.levels.flatMap((l) => l.rooms), bars = rooms.filter((r) => normKind(r.room.kind, spec.layout.kind) === 'bar').length;
    this.bar = isBar(spec.layout.kind) || isBar(spec.layout.name) || (bars > 0 && bars >= rooms.length / 4);
  }

  shown(l: HeroLevel) {
    if (!allows('fight')) return;
    this.level = l;
    this.here = this.crowd.all.filter((f) => f.off && f.p.level === l.level && fair(f, this.spec.layout.kind));
    this.end ??= this.ctx.services.pedestrians?.lodgers?.house(this) ?? null;
  }
  gone() {
    this.level = null; this.here = [];
    if (this.end && this.crowd.all.some((f) => f.off)) return;
    this.end?.(); this.end = null;
  }
  has(a: Actor) { return !!a.ped && !!this.ctx.services.pedestrians?.lodgers?.roused(a.ped); }

  lodger(ped: Ped): Lodger | null {
    if (!allows('fight')) return null;
    const w = this.tend.walkers().find((o) => o.actor.ped === ped);
    const { x, y, z } = ped.position;
    const f = w?.f ?? (walks(ped) ? undefined : this.here.find((o) => o.off && !o.now && Math.abs(o.p.at[0] - x) < 0.02 && Math.abs(o.p.at[1] - z) < 0.02 && Math.abs(o.p.y - y) < 0.8));
    if (!f || (w && !fair(f, this.spec.layout.kind))) return null;
    const id = w?.actor ?? f.off!;
    let l = this.known.get(id);
    if (!l) {
      const room = f.room?.room, kind = room ? normKind(room.kind, this.spec.layout.kind) : '';
      const { gender, role } = authoredLook(this.spec, f, f.opts?.appearance ?? { seed: f.seed }, this.ctx.services.characters);
      l = { temper: temperIn(kind, this.bar || isBar(room?.kind, room?.name)), gender, role, floor: f.p.y, ...(w && { taken: () => this.tend.taken(w), back: () => this.tend.back(w) }) };
      this.known.set(id, l);
    }
    return l;
  }
  open(x: number, z: number, y?: number) {
    if (atStand(x, z, y ?? this.level?.y ?? 0)) return false;
    let l = this.level;
    if (l && y !== undefined && Math.abs(l.y - y) > 1.5) l = this.spec.levels.reduce((b, q) => (Math.abs(q.y - y!) < Math.abs(b.y - y!) ? q : b), l);
    const r = l && roomIn(l, x, z, y);
    if (!r) return true;
    const raw = (r.room.kind ?? '').toLowerCase();
    return !SHUT.test(raw) && !CLOSED.has(normKind(raw, this.spec.layout.kind));
  }
}
