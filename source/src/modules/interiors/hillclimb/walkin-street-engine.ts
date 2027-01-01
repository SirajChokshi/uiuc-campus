
import type * as THREE from 'three/webgpu';
import { clearHost, streetHost, type StreetWorld } from '../../../core/hillclimb/walkin-street-host.ts';
import type { Phase } from '../../../core/hillclimb/walkin-street-policy.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';
import { sealedNow } from '../hero-open.ts';
import type { HeroLevel } from '../hero-spec.ts';
import type { Glimpse, Seen } from './walkin-street-life.ts';
import { composed } from './walkin-exit-cut-street.ts';
import { Openings, type Loaded } from './walkin-street-openings.ts';
import type { Sight } from './walkin-street-sight.ts';
import { Trim } from './walkin-street-trim.ts';

const SETTLE = 0.3;

interface Beside { host?: { inside: boolean; hidden: boolean } | null }

export class EngineStreet {
  readonly openings = new Openings();
  readonly trim = new Trim();
  private w: WalkIn;
  private world: StreetWorld;
  private life: Glimpse | null = null;
  private age = 0;
  private leaving = false;
  private by: Doorway | null = null;
  private last = NaN;
  private closing = 0;

  static of(w: WalkIn) { return streetHost.now ? new EngineStreet(w, streetHost.now) : null; }
  private constructor(w: WalkIn, world: StreetWorld) { this.w = w; this.world = world; }

  begin(life: Glimpse, d: Doorway) {
    this.life = life; this.age = 0; this.leaving = false; this.by = null;
    this.trim.clear(); this.trim.through = this.openings;
    life.trim = this.trim; life.most = Infinity; this.last = NaN; this.closing = 0;
    streetHost.phase = 'whole'; streetHost.seen = 1; streetHost.shows = this.openings.shows;
    this.aim(d);
    this.world.begin(life.counts);
  }

  leave() { this.leaving = true; this.trim.on = false; streetHost.traffic = true; this.life?.refresh(); }

  end() {
    if (!this.life) return;
    this.world.end();
    this.life.trim = null; this.life.most = Infinity; this.life = null;
    this.trim.clear(); this.openings.clear(); this.by = null;
    clearHost();
  }

  outside() {
    if (streetHost.eyeOutside) return streetHost.eyeOutside();
    const eye = this.world.eye();
    if (eye) return eye === 'outside';
    const H = (this.w as WalkIn & Beside).host;
    if (H) return H.inside && !H.hidden;
    return !!this.w.now?.inside && !!this.w.shell?.trailing;
  }

  private aim(d: Doorway) {
    if (d === this.by) return;
    this.by = d;
    streetHost.way = { x: d.out.x, y: d.out.y, z: d.out.z, nx: d.nx, nz: d.nz };
  }

  step(dt: number, hero: Open, d: number, by: Doorway, phase: Phase) {
    const L = this.life;
    if (!L) return;
    this.age += dt;
    if (dt > 0 && this.last === this.last) this.closing += (Math.max(-10, Math.min(10, (this.last - d) / dt)) - this.closing) * Math.min(1, dt * 6);
    this.last = d;
    const cam = this.w.ctx.camera;
    if (this.age > SETTLE / 2) this.openings.follow(hero.got as unknown as Loaded, cam, this.world.walls());
    this.trim.far = composed();
    if (this.trim.step(dt, cam.matrixWorld.elements, d, this.leaving || this.age < SETTLE || this.outside(), this.closing > 0.7)) L.refresh();
    streetHost.phase = phase; streetHost.traffic = L.counts(0, 0, 0);
    this.aim(by);
  }

  share(sight: Sight, cam: THREE.PerspectiveCamera, l: HeroLevel) {
    return (streetHost.seen = sealedNow(l) ? 0 : this.openings.share(cam) ?? sight.share(cam, l, null));
  }

  aimAt(l: HeroLevel) {
    if (!this.life || !this.openings.ready) return false;
    this.floor = l.y;
    this.life.level = l; this.life.seen = this.seen;
    return true;
  }
  private floor = 0;
  private seen: Seen = { sees: (x, z, r) => this.openings.shows(x, this.floor - 0.5, z, Math.min(r, 4), 3) };
}
