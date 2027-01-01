import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import type { Person } from '../../packs/encounters/stage.ts';
import type { QuestSet } from '../../play-world/index.ts';
import { noticed } from '../../play-world/veo/keep.ts';
import { hubRole, riderName, riderNamer, type Demand } from './board.ts';
import type { CastOpts } from './api.ts';
import type { Cast } from './cast.ts';
import type { Campus } from './ground.ts';
import { CROWD, GRUMBLE, nth, THANKS } from './lines.ts';
import { castGender, nthNamed } from '../persona.ts';

export function crowdAt(d: Demand, t: number) {
  if (d.kind === 'order') return 1;
  if (d.kind === 'surge') return t >= d.from - 5 && t <= d.until + 15 ? 3 : 1;
  return t > d.due ? 5 : t > d.due - 20 ? 2 : 1;
}

export function gathering(c: Campus, d: Demand) {
  const spots: XZ[] = [], ways: XZ[] = [];
  const at = d.stop.at, w = c.path(at, 20), dx = w?.dx ?? 1, dz = w?.dz ?? 0, edge = Math.max(2.5, (w?.width ?? 3) / 2 + 1.2);
  const off = (f: number, o: number): XZ => [at[0] + dx * f - dz * o, at[1] + dz * f + dx * o];
  const free = (q: XZ) => c.clear(q, 0.6) && c.walkable(at, q);
  for (const [f, o] of [[5, 1], [-5, 1], [7, -1], [-7, -1], [9, 1.5], [-9, 1.5], [3, -1.6], [-2, 1.8], [11, -1.2], [-12, -1.4]]) {
    const q = off(f, o * edge);
    if (free(q)) spots.push(q);
    if (spots.length === 5) break;
  }
  const b = c.sites.geo.buildingsNear(at[0], at[1], 90).find((q) => q.name === d.stop.name), site = b && c.sites.building(b, 2, at);
  for (const q of [site?.at, off(28, 0), off(-28, 0), off(0, 22), off(0, -22), off(45, 0), off(-45, 0), off(20, 35), off(-20, -35)]) if (q && dist(q, at) > 10 && dist(q, at) < 60 && free(q)) ways.push(q);
  return { spots, ways };
}

export function waiter(d: Demand, i: number): { id: string; name: string; o: CastOpts } {
  const role = hubRole(d.stop), gender = castGender({ role, name: d.who, seed: d.who });
  const q = d.kind === 'order' ? { name: riderName(gender, d.who), gender } : nthNamed(riderNamer, i, d.stop.hub.id, { role }, [d.who]);
  return { id: `wait${i}@${d.stop.hub.id}`, name: q.name,
    o: { role: d.kind === 'order' ? 'client' : 'extra', pose: (['check_watch', 'phone', 'hands_on_hips', 'idle', 'phone'] as const)[i], look: { ...(d.stop.setting === 'sport' ? { outfit: 'athlete', backpack: false } : {}), gender: q.gender, role } } };
}

export const expected = (d: Demand, t: number, far: number, most: number) => Math.min(crowdAt(d, t + far / 10 + 6), most);

export class Scene {
  readonly d: Demand;
  readonly people: Person[] = [];
  private s: Session;
  private cast: Cast;
  private set: QuestSet;
  private spots: XZ[];
  private ways: XZ[];
  private greeted = false;
  private over = false;
  private look = 0;

  constructor(s: Session, c: Campus, cast: Cast, d: Demand, set: QuestSet) {
    this.s = s; this.cast = cast; this.d = d; this.set = set;
    ({ spots: this.spots, ways: this.ways } = gathering(c, d));
  }

  update(t: number, dt = 1) {
    if (this.over) return;
    const at = this.d.stop.at, far = dist(this.s.here, at);
    const want = expected(this.d, t, far, this.spots.length), i = this.people.length;
    if (i < want && (this.look -= dt) <= 0) {
      const spot = this.spots[i], who = waiter(this.d, i), hidden = (q: XZ) => !noticed(this.s, q);
      const back = this.cast.has(this.set, who.id);
      const from = back || hidden(spot) ? spot : this.ways.find((q) => hidden(q) && dist(q, this.s.here) > 25) ?? (i ? undefined : this.ways[this.ways.length - 1] ?? spot);
      if (from) {
        const p = this.cast.add(who.name, from, who.o, this.set, who.id);
        if (from !== spot) p.goTo(spot, 2.2);
        this.people.push(p);
      } else this.look = 0.5;
    }
    const lead = this.people[0];
    if (lead && !this.greeted && far < 40) {
      this.greeted = true;
      if (!this.cast.busy(lead) && !lead.moving) lead.play('idle').gesture('wave');
      if (this.d.kind !== 'order' && this.people.length > 1) lead.say(nth(CROWD, t));
    }
  }

  served(good: boolean, t: number) {
    this.over = true;
    const glad = good && !this.people.some((p) => this.cast.strain(p) >= 40);
    this.people.forEach((p, i) => {
      if (!this.cast.busy(p)) { p.stop(); p.play('idle').gesture(glad ? (i % 2 ? 'clap' : 'cheer') : i ? 'shrug' : 'nod'); }
      if (!i) p.say(good && !glad ? 'Just leave it there. Thanks, I guess.' : nth(glad ? THANKS : GRUMBLE, t), glad ? 'greet' : 'annoyed');
      this.cast.release(p);
    });
  }
}
