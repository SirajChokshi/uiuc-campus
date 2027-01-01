import type { V3 } from '../../../core/physics.ts';
import type { Anim, Appearance, ModelInfo } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Jet } from '../nchase/respond.ts';
import { dress, type Dressed, type Job } from './looks.ts';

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
  private of: object | null = null; private turn = 0; private list: readonly ModelInfo[] = []; private ready: Dressed[] = [];
  constructor(models: () => readonly ModelInfo[], tags?: (id: string) => readonly string[] | undefined, settle?: (a: Appearance) => Appearance) { this.models = models; this.tags = tags; this.settle = settle; }
  prepare(s: Scene, seeds: number[]) {
    const ready = seeds.map((seed, i) => {
      const d = this.pick(s, seed, i);
      return d.own && this.settle ? { own: true, look: this.settle(d.look) } : d;
    });
    this.ready = ready;
  }
  pick(s: Scene, seed: number, i: number): Dressed {
    if (this.of !== s) { this.of = s; this.turn = seed; this.list = this.models(); this.ready = []; }
    return this.ready[i] ?? dress(jobOf(s.kind), seed, i, this.list, this.tags, this.turn);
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
