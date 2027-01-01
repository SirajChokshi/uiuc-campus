import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';
import { keepBody } from '../play-uniforms/gender.ts';

type Cabin = NonNullable<Vehicle['cabin']>;
type CabinSeat = Cabin['seats'][number];

const IN = 1.3, OUT = 1.4;
const PATIENCE = 4;
const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

interface Way { seconds: number; flip: number; reach: number; at: XZ }

export class RideAlong {
  private sh: Shift<unknown>;
  private f: Figure;
  private cabin: Cabin;
  private seat: CabinSeat;
  private home: THREE.Object3D;
  private state: 'walk' | 'in' | 'sit' | 'brake' | 'out' | 'gone' = 'walk';
  private t = 0;
  private len = 0;
  private rate = 1;
  private way?: Way;
  private tell?: (t: number) => void;
  private then?: () => void;
  private base = { x: 0, y: 0 };
  private lift = 0;
  private laid?: readonly CabinSeat[];
  private hold: (sec: number) => void;

  static board(sh: Shift<unknown>, f: Figure, hold: (sec: number) => void, seated: () => void): RideAlong | null {
    const cabin = sh.ride.cabin, C = sh.S.characters;
    if (!cabin || !C?.seatOffset?.('drive') || !f.ch.object.parent) return null;
    const seat = cabin.pick('companion');
    if (!seat) return null;
    keepBody(f.ch, 'passenger', C);
    const r = new RideAlong(sh, f, cabin, seat, hold);
    const way = r.wayTo('car_enter');
    if (!way) { cabin.release(f); return null; }
    const far = Math.hypot(way.at[0] - f.p[0], way.at[1] - f.p[1]);
    f.walk(() => way.at, Math.max(3.2, far / 2), () => r.climb(false, seated));
    f.around(sh.ride);
    return r;
  }

  private constructor(sh: Shift<unknown>, f: Figure, cabin: Cabin, seat: CabinSeat, hold: (sec: number) => void) {
    this.sh = sh; this.f = f; this.cabin = cabin; this.seat = seat; this.hold = hold; this.home = f.ch.object.parent!;
    cabin.claim(f, 'companion');
    sh.s.cleanup(() => cabin.release(f));
    f.each = (dt) => this.tick(dt);
  }

  private wayTo(anim: Anim): Way | null {
    const v = this.sh.ride, s = this.seat, C = this.sh.S.characters, clip = C?.clipInfo?.(anim), off = C?.seatOffset?.('drive');
    if (!clip?.door || !(clip.duration > 0) || !off || s.yaw || Math.abs(s.at.x) < 0.2 || v.size.z >= 7) return null;
    if (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) > 0.5 : !s.door.own || s.door.x * s.at.x <= 0) return null;
    const flip = s.at.x > 0 ? -1 : 1, dx = clip.door.x * flip, short = v.size.x / 2 + 0.22 - Math.abs(s.at.x + dx);
    if (short > 0.7) return null;
    const reach = short > 0 ? Math.sign(dx) * (short + 0.15) : 0, x = s.at.x + dx + reach, z = s.at.z + clip.door.z, c = Math.cos(v.yaw), n = Math.sin(v.yaw);
    const at: XZ = [v.position.x + x * c + z * n, v.position.z - x * n + z * c];
    if (this.sh.s.sites.blocked(at) || Math.abs(this.sh.s.ground(at).y - v.position.y) > 0.45) return null;
    return { seconds: clip.duration, flip, reach, at };
  }

  private place() {
    const o = this.f.ch.object;
    this.seat = this.cabin.claim(this.f, 'companion') ?? this.seat;
    this.laid = this.cabin.seats;
    this.cabin.sit(o, this.seat, { who: this.f, mirror: this.way ? this.way.flip < 0 : false });
    this.base.x = o.position.x; this.base.y = o.position.y;
  }

  private climb(out: boolean, then: () => void) {
    const v = this.sh.ride, ch = this.f.ch;
    this.then = then; this.t = 0;
    this.way = Math.abs(v.speed) < 2.5 ? this.wayTo(out ? 'car_exit' : 'car_enter') ?? undefined : undefined;
    this.f.carried = true; ch.object.userData.actor = true;
    this.state = out ? 'out' : 'in';
    if (!this.way) { this.cabin.board(this.seat, out, 0.8); this.end(); return; }
    this.len = Math.min(this.way.seconds, out ? OUT : IN); this.rate = this.way.seconds / this.len;
    this.place();
    this.lift = Math.max(-1.9, Math.min(0.4, this.sh.s.ground(this.way.at).y - v.position.y - this.base.y));
    this.tell = this.cabin.board(this.seat, out, this.len, { body: ch.object });
    this.sh.sound('car_door_open', 0.7, v.position);
    ch.play(out ? 'car_exit' : 'car_enter', 0); ch.update(0);
    this.pose();
  }

  private pose() {
    const o = this.f.ch.object, k = Math.min(1, this.t / this.len), inside = this.state === 'out' ? 1 - k : k;
    this.tell?.(this.t);
    o.position.y = this.base.y + this.lift * (1 - (this.base.y > 0.45 ? smooth(0.35, 0.7, inside) : smooth(0.2, 0.6, inside)));
    o.position.x = this.base.x + this.way!.reach * (1 - smooth(0.15, 0.65, inside));
  }

  private end() {
    const f = this.f, v = this.sh.ride, then = this.then;
    this.tell?.(this.len); this.tell = this.then = undefined;
    const way = this.way; this.way = undefined;
    if (this.state === 'in') {
      this.state = 'sit'; this.place();
      f.anim = 'drive'; f.ch.play('drive', 0); f.ch.update(way ? 0.3 : 1.5);
    } else {
      const d = this.cabin.doorAt(this.seat);
      this.state = 'gone'; this.cabin.release(f); f.each = undefined;
      this.home.add(f.ch.object); f.ch.object.userData.actor = false;
      f.carried = false; f.p = way ? way.at : [d.x, d.z]; f.yaw = v.yaw; f.place(); f.play('idle'); f.ch.update(0);
      this.sh.sound('car_door', 0.7, v.position);
    }
    then?.();
  }

  private tick(dt: number) {
    const v = this.sh.ride, f = this.f;
    if (this.state === 'gone') return;
    if (this.state !== 'walk') f.p = [v.position.x, v.position.z];
    switch (this.state) {
      case 'walk':
        if ((this.t += dt) < PATIENCE) this.hold(0.3);
        else if (f.arrive) { const go = f.arrive; f.goal = f.arrive = undefined; go(); }
        return;
      case 'sit':
        if (this.laid !== this.cabin.seats) this.place();
        return;
      case 'brake':
        if (Math.abs(v.speed) < 0.8 || (this.t += dt) > 0.4) this.climb(true, this.then!);
        return;
      case 'in': case 'out':
        if (this.state === 'in') this.hold(0.2);
        this.t += dt;
        if (this.rate > 1) f.ch.update(dt * (this.rate - 1));
        this.pose();
        if (this.t >= this.len || Math.abs(v.speed) > 3) this.end();
        return;
      default: { const never: never = this.state; void never; }
    }
  }

  leave(done: (f: Figure) => void) {
    if (this.state === 'walk') { this.f.goal = this.f.arrive = undefined; this.climb(false, () => {}); }
    if (this.state === 'in') this.end();
    if (this.state !== 'sit') return;
    this.state = 'brake'; this.t = 0; this.then = () => done(this.f);
  }
}
