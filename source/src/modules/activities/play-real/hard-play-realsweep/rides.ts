import type { Ctx } from '../../../../core/types.ts';
import type { Character } from '../../../characters/api.ts';
import type { Person, RealService } from '../api.ts';
import type { Part } from '../contract.ts';
import { runOf } from '../justice/settle.ts';
import type { Registry } from '../registry.ts';
import { letLeave, postBeside } from './rules.ts';

interface Figure { ch?: Character | null; name?: string }
interface Moment { fans?: Figure[]; marks?: { who?: Figure | null }[] }
interface Course { list?: Moment[]; crowd?: Figure[] | null }
interface Stranded { who?: string; phase?: string; person?: Figure | null }
interface Rescue { now?: Stranded | null; gone?: Stranded[] }
interface Leg { who?: string; guest?: Figure | null }

const list = <T>(l: T[] | null | undefined): T[] => (Array.isArray(l) ? l : []);

export function watchRides(ctx: Ctx, real: RealService): Part {
  const known = new WeakSet<object>();
  const of = (f: Figure | null | undefined) => {
    const p = f?.ch ? (real.find(f.ch) as Person | null) : null;
    return p?.alive && !p.released && p.role !== 'exempt' ? p : null;
  };

  const bystander = (f: Figure, posted: boolean) => {
    const p = of(f);
    if (!p || known.has(p)) return;
    known.add(p);
    real.person(f.ch!, { role: 'extra' });
    if (posted) postBeside(p);
  };

  const client = (f: Figure | null | undefined, name: string | undefined, boarding?: () => boolean) => {
    const p = of(f);
    if (!p) return;
    if (!known.has(p)) {
      known.add(p);
      if (boarding) letLeave(p, boarding);
      const was = p.opts.touchable;
      real.person(f!.ch!, { role: 'client', ...(name ? { name } : {}), ...(boarding ? { touchable: () => !boarding() && (!was || was()) } : {}) });
    }
    if (p.seized && boarding?.()) { (real as Registry).part?.(p); p.resume(); }
  };

  const rider = (r: Stranded | null | undefined) => { if (r?.person) client(r.person, r.who ?? r.person.name, () => !!r.phase && r.phase !== 'wait'); };

  return {
    update() {
      const data = runOf(ctx)?.session?.data;
      if (!data || !(data.thrills || data.rescue || data.round) || !real.activity()?.id.startsWith('veo')) return;
      const course = data.thrills as Course | undefined, rescue = data.rescue as Rescue | undefined, leg = data.round as Leg | undefined;
      if (course) {
        for (const m of list(course.list)) {
          for (const k of list(m?.marks)) if (k?.who) bystander(k.who, true);
          for (const f of list(m?.fans)) bystander(f, false);
        }
        for (const f of list(course.crowd)) bystander(f, false);
      }
      if (rescue) { rider(rescue.now); for (const r of list(rescue.gone)) rider(r); }
      if (leg?.guest) client(leg.guest, leg.who ?? leg.guest.name);
    },
  };
}
