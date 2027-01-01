import type { V3 } from '../../../core/physics.ts';
import { genderOf, type Anim, type Appearance, type ModelInfo } from '../../characters/api.ts';
import { personOf, resolvedGender, type Person } from '../../vehicles/occupant.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Jet } from '../nchase/respond.ts';
import { crewModelGender, dress, offers, standIn, type Dressed, type Job } from './looks.ts';

export interface Scene { kind: 'firetruck' | 'ambulance'; v: Vehicle; wrecks: Vehicle[]; x: number; y: number; z: number }

export interface Outfit {
  tags?(id: string): readonly string[] | undefined;
  join(s: Scene, a: Actor, i: number, own: boolean): void;
  carry(a: Actor, on: boolean, to?: V3): void;
  aim(a: Actor, to: V3 | null, jet?: Jet | null): void;
  back(a: Actor, on: boolean): void;
  stow(): void;
  end(): void;
  readonly busy: boolean;
  update(dt: number): void;
}

export const jobOf = (kind: Scene['kind']): Job => (kind === 'firetruck' ? 'firefighter' : 'paramedic');

export class Wardrobe {
  private models: () => readonly ModelInfo[];
  private tags?: (id: string) => readonly string[] | undefined;
  private settle?: (a: Appearance) => Appearance;
  private of: object | null = null; private list: readonly ModelInfo[] = []; private ready: Dressed[] = [];
  constructor(models: () => readonly ModelInfo[], tags?: (id: string) => readonly string[] | undefined, settle?: (a: Appearance) => Appearance) { this.models = models; this.tags = tags; this.settle = settle; }
  prepare(s: Scene, seeds: number[], lead?: Appearance) {
    this.begin(s);
    seeds.forEach((seed, i) => { this.pick(s, seed, i, i ? undefined : lead); });
  }
  pick(s: Scene, seed: number, i: number, riding?: Appearance): Dressed {
    this.begin(s);
    const job = jobOf(s.kind), gender = riding ? resolvedGender({ models: () => [...this.list] }, riding) ?? undefined : undefined;
    const had = this.ready[i], kept = riding && gender ? this.worn(job, riding, gender) : null;
    if (kept) return (this.ready[i] = kept);
    if (had && (!gender || had.look.gender === gender)) return had;
    const taken = this.ready.filter((d, k) => k !== i && d?.look.model).map((d) => d.look.model!);
    const d = dress(job, seed, i, this.list, this.tags, gender, taken);
    return (this.ready[i] = this.settled(job, d, !!gender));
  }
  private begin(s: Scene) { if (this.of !== s) { this.of = s; this.list = this.models(); this.ready = []; } }
  private fits(job: Job, look: Person) {
    return !!look.model && offers(job, this.list, this.tags, look.gender).some((o) => o.m.id === look.model);
  }
  private worn(job: Job, riding: Appearance, gender: Person['gender']): Dressed | null {
    const look = personOf(undefined, riding, job, { ...riding, gender }, true);
    if (this.fits(job, look)) return { own: true, look };
    return !look.model && look.skin && look.occupation === job ? { own: false, look } : null;
  }
  private settled(job: Job, d: Dressed, hold: boolean): Dressed {
    if (!this.settle) return d;
    const got = this.settle(d.look), gender = hold ? d.look.gender : genderOf(got) ?? d.look.gender;
    const look = personOf(undefined, got, job, { ...d.look, gender }, true);
    if (!d.own) return { own: false, look };
    const m = look.model ? this.list.find((o) => o.id === look.model) : undefined;
    if (m && crewModelGender(m, this.tags) === gender && this.fits(job, look)) return { own: true, look };
    const again = dress(job, d.look.seed ?? 0, 0, m ? this.list.filter((o) => o.id !== m.id) : [], this.tags, gender);
    const back = again.own ? personOf(undefined, this.settle(again.look), job, again.look, true) : null;
    if (back && this.fits(job, back)) return { own: true, look: back };
    const plain = standIn(job, d.look.seed ?? 0, gender);
    const { model: _, ...made } = this.settle(plain.look);
    return { own: false, look: personOf(undefined, _ ? { ...plain.look } : made, job, plain.look, true) };
  }
}

interface Beat { dur: number; until?: () => boolean }
export interface Orders {
  walk(a: Actor, to: V3, speed: number, dur?: number, within?: number): Beat;
  hold(a: Actor, anim: Anim, dur: number, look?: V3): Beat;
  open(p: V3): boolean;
  fire(post: V3): V3;
  say(): void;
}
export interface Watch { post: V3 | null; nozzle: Actor | null; jet: Jet | null; crew: { a: Actor; seat: string }[] }

const far = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

export function behind(lead: V3, fire: V3, open: (p: V3) => boolean): V3 | null {
  const d = far(lead, fire) || 1, fx = (fire.x - lead.x) / d, fz = (fire.z - lead.z) / d, rx = -fz, rz = fx;
  for (const [b, r] of [[1.0, 0.3], [1.25, 0.45], [0.95, 0.65], [1.5, 0.2]]) {
    const p = { x: lead.x - fx * b + rx * r, y: lead.y, z: lead.z - fz * b + rz * r };
    if (open(p)) return p;
  }
  return null;
}

export function* second(c: Watch, a: Actor, w: V3, post: V3, o: Orders, kit?: Outfit): Generator<Beat> {
  const lead = c.crew.find((h) => h.seat === 'driver')?.a;
  const away = { x: post.x + (post.x - w.x) * 2, y: post.y, z: post.z + (post.z - w.z) * 2 };
  const able = () => !!lead && lead.state !== 'removed' && lead.state !== 'down' && lead.state !== 'hurt';
  const flowing = () => !!c.jet?.on && c.nozzle === lead && able();
  let helped: V3 | null = null, said = false;
  const call = () => { if (!said) { said = true; o.say(); } };
  const fresh = () => !!c.post && c.post !== helped && able();

  for (;;) {
    if (fresh()) {
      const mark = (helped = c.post!), fire = o.fire(mark);
      let spot = behind(mark, fire, o.open);
      if (spot) {
        yield o.walk(a, spot, 3.4, 20, 0.25);
        yield { dur: 6, until: () => flowing() || c.post !== mark || !able() };
        if (flowing()) {
          const now = behind(lead!.position, fire, o.open) ?? spot;
          if (far(now, a.position) > 0.45) { spot = now; yield o.walk(a, spot, 2, 3, 0.25); }
          call();
          const b = o.hold(a, 'idle', 12, fire);
          kit?.back(a, true);
          yield { dur: b.dur, until: () => !flowing() };
          kit?.back(a, false);
          yield { dur: 0.6 };
          continue;
        }
      }
      if (fresh()) continue;
    }
    if (far(a.position, post) > 1) yield o.walk(a, post, 2.2, 12);
    call();
    for (const [anim, dur, look] of [['calm_down', 4, away], ['point', 1.6, w], ['calm_down', 3.5, away], ['look_around', 2, w]] as [Anim, number, V3][]) {
      const b = o.hold(a, anim, dur, look);
      yield { dur: b.dur, until: fresh };
      if (fresh()) break;
    }
  }
}
