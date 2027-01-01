import { outlook, type StreetLife } from '../core/outlook.ts';
import type { Any } from './api.ts';



export const EASE = 1.2;
const FAR = 250;

interface Thing { position: { x: number; y: number; z: number }; alive?: boolean }

const NONE: StreetLife = { tick() {}, pace: (n, dt) => (n === 'streetlife' ? -1 : dt), draw: (r) => r(), watch() {}, walks: () => 0, shows: () => false, bodies: () => false, draws: () => false, coarse: true, stop() {} };

export class Easing implements StreetLife {
  share: number;
  readonly base: StreetLife;
  private cam: Any;
  private cars: () => readonly Thing[];
  private people: readonly Thing[] = [];
  private at = new Map<object, number>();
  private ranked = { cars: false, people: false };
  rising: boolean;

  constructor(base: StreetLife | null, cam: Any, cars: () => readonly Thing[], rising: boolean) {
    this.base = base ?? NONE; this.cam = cam; this.cars = cars; this.rising = rising; this.share = rising ? 0 : 1;
    this.rank();
  }

  private seen(t: Thing) {
    const e = this.cam.matrixWorld.elements, dx = t.position.x - e[12], dz = t.position.z - e[14], d = Math.hypot(dx, dz);
    if (d > FAR) return false;
    const m = Math.hypot(e[8], e[10]) || 1;
    if ((-(dx * e[8] + dz * e[10])) / m < -4) return false;
    const s = (this.base as Any).sight;
    return typeof s?.sees !== 'function' || !!s.sees(t.position.x, t.position.z, 4);
  }

  private order(list: readonly Thing[], had: (t: Thing) => boolean) {
    const e = this.cam.matrixWorld.elements, far = (t: Thing) => Math.hypot(t.position.x - e[12], t.position.z - e[14]);
    const l = list.filter((t) => t?.position && t.alive !== false && !had(t) && this.seen(t)).sort((a, b) => far(b) - far(a));
    l.forEach((t, i) => this.at.set(t, this.rising ? (i + 1) / (l.length + 1) : 1 - (i + 1) / (l.length + 1)));
  }
  private rank() {
    if (!this.ranked.cars) { this.ranked.cars = true; this.order(this.cars(), (t) => this.base.draws(t)); }
    if (!this.ranked.people && this.people.length) { this.ranked.people = true; this.order(this.people, (t) => this.base.shows(t)); }
  }
  private extra(t: object) { const k = this.at.get(t); return k === undefined ? this.rising : this.share >= k; }

  get trees() { return !!(this.base as Any).trees; }
  get coarse() { return this.share < 0.5 && this.base.coarse; }
  tick(dt: number, calm: boolean) { this.base.tick(dt, calm); }
  pace(name: string, dt: number, late: boolean) { return this.base.pace(name, dt, late); }
  draw(run: () => void) { this.base.draw(run); }
  watch(all: readonly object[]) { this.base.watch(all); this.people = all as readonly Thing[]; this.rank(); }
  walks(a: object) { return this.base.walks(a) || (this.extra(a) ? 2 : 0); }
  shows(a: object) { return this.base.shows(a) || this.extra(a); }
  bodies(a: object) { return this.base.bodies(a) || (this.share > 0.5 && this.extra(a)); }
  draws(v: object) { return this.base.draws(v) || this.extra(v); }
  stop() { this.base.stop(); }
  turn(rising: boolean) { this.rising = rising; }
}

export class Restorer {
  readonly stats = { lifted: 0, eased: 0 };
  private E: Easing | null = null;
  private cam: Any;
  private cars: () => readonly Thing[];
  private set: (whole: boolean) => void;

  constructor(cam: Any, cars: () => readonly Thing[], set: (whole: boolean) => void) { this.cam = cam; this.cars = cars; this.set = set; }

  get easing() { return !!this.E; }

  private begin(rising: boolean) {
    this.E = new Easing(outlook.life, this.cam, this.cars, rising);
    outlook.life = this.E; outlook.still = false;
    this.stats.eased++;
  }
  private end(keep: boolean) {
    const E = this.E!;
    this.E = null;
    if (outlook.life !== E) return;
    outlook.life = keep && E.base !== NONE ? E.base : null;
    if (!keep) E.base.stop();
  }

  around(f: () => void) {
    const E = this.E;
    if (!E || outlook.life !== E) { this.E = null; f(); return; }
    this.E = null;
    outlook.life = E.base === NONE ? null : E.base;
    f();
    if (!outlook.thin || outlook.parked) return;
    this.begin(E.rising); this.E!.share = E.share;
  }

  step(dt: number, whole: boolean, held: boolean, quick = Infinity) {
    if (this.E && outlook.life !== this.E) this.E = null;
    if (whole && !held && !this.E) {
      if (!outlook.thin || outlook.parked) return;
      this.begin(true);
    } else if (!whole && held) {
      this.set(false);
      if (outlook.thin && !outlook.parked) this.begin(false);
    }
    const E = this.E;
    if (!E) return;
    E.turn(whole);
    const rate = whole ? Math.max(1 / EASE, (1 - E.share) / Math.max(0.2, quick)) : -1 / EASE;
    E.share = Math.max(0, Math.min(1, E.share + rate * dt));
    if (whole && E.share >= 1) { this.end(false); this.set(true); this.stats.lifted++; }
    else if (!whole && E.share <= 0) this.end(true);
  }

  drop() { if (this.E) this.end(true); }
}
