import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Cabin, CabinSeat, Vehicle } from '../../../../vehicles/api.ts';
import { local } from '../../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../../packs/jobs/shift.ts';
import { openDoor, roomAround, stepOut } from './hard-fire-rescue/wayout.ts';

const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
interface Way { seat: CabinSeat; seconds: number; flip: number; reach: number; at: XZ }

export class Seated {
  readonly v: Vehicle;
  private sh: Shift<unknown>; private f: Figure; private cabin: Cabin; private seat: CabinSeat; private home: THREE.Object3D;
  private laid?: readonly CabinSeat[];
  private climb?: { way: Way; t: number; len: number; bx: number; over: number; by: number; lift: number; tell: (t: number) => void; done: () => void };
  out = false;

  static take(sh: Shift<unknown>, f: Figure, v: Vehicle): Seated | null {
    const cabin = v.cabin, seat = cabin?.seats[0];
    if (!cabin || !seat || !sh.S.characters?.seatOffset?.('drive') || !f.ch.object.parent || v.size.z >= 7.5) return null;
    return new Seated(sh, f, v, cabin, seat);
  }

  private constructor(sh: Shift<unknown>, f: Figure, v: Vehicle, cabin: Cabin, seat: CabinSeat) {
    this.sh = sh; this.f = f; this.v = v; this.cabin = cabin; this.seat = seat; this.home = f.ch.object.parent!;
    f.carried = true; f.ch.object.userData.actor = true;
    f.anim = 'drive'; f.ch.play('drive', 0);
    this.place(); f.ch.update(1);
  }

  private place() {
    this.seat = this.cabin.seats[0] ?? this.seat; this.laid = this.cabin.seats;
    this.cabin.sit(this.f.ch.object, this.seat, { mirror: this.seat.at.x > 0 });
  }

  outside(): XZ {
    const room = roomAround(this.sh, this.v), w = this.door(room);
    if (w) return w.at;
    const d = this.cabin.doorAt(this.seat, 0.2);
    return stepOut(this.sh, this.v, [d.x, d.z], room);
  }

  private door(room: (p: XZ) => number) { return openDoor(this.cabin.seats, this.seat, (s) => this.way(s), room); }

  private way(s: CabinSeat): Way | null {
    const v = this.v, C = this.sh.S.characters, clip = C?.clipInfo?.('car_exit'), off = C?.seatOffset?.('drive');
    if (!clip?.door || !(clip.duration > 0) || !off || s.yaw || Math.abs(s.at.x) < 0.2 || v.size.z >= 7) return null;
    if (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) > 0.5 : !s.door.own || s.door.x * s.at.x <= 0) return null;
    const flip = s.at.x > 0 ? -1 : 1, dx = clip.door.x * flip, short = v.size.x / 2 + 0.22 - Math.abs(s.at.x + dx);
    if (short > 0.7) return null;
    const reach = short > 0 ? Math.sign(dx) * (short + 0.15) : 0;
    const at = local([v.position.x, v.position.z], v.yaw, -(s.at.z + clip.door.z), s.at.x + dx + reach);
    if (this.sh.s.sites.blocked(at) || Math.abs(this.sh.s.ground(at).y - v.position.y) > 0.45) return null;
    return { seat: s, seconds: clip.duration, flip, reach, at };
  }

  leave(hurry: boolean, done: () => void) {
    if (this.out || this.climb) return;
    const f = this.f, ch = f.ch, way = this.door(roomAround(this.sh, this.v));
    ch.lookAt?.(null);
    if (!way) {
      const at = this.outside();
      this.stand(at);
      f.leave(this.v, done);
      return;
    }
    const s = way.seat, o = ch.object, x0 = o.position.x;
    this.cabin.sit(o, s, { mirror: way.flip < 0 });
    const len = Math.min(way.seconds, hurry ? 1.1 : 1.4);
    this.climb = { way, t: 0, len, bx: o.position.x, over: s === this.seat ? 0 : x0 - o.position.x, by: o.position.y, lift: Math.max(-1.9, Math.min(0.4, this.sh.s.ground(way.at).y - this.v.position.y - o.position.y)), tell: this.cabin.board(s, true, len, { body: o }), done };
    this.sh.sound('car_door_open', 0.7, this.v.position);
    f.anim = 'car_exit'; ch.play('car_exit', 0); ch.update(0);
    this.pose();
  }

  private pose() {
    const k = this.climb!, o = this.f.ch.object, inside = 1 - Math.min(1, k.t / k.len);
    k.tell(k.t);
    o.position.y = k.by + k.lift * (1 - (k.by > 0.45 ? smooth(0.35, 0.7, inside) : smooth(0.2, 0.6, inside)));
    o.position.x = k.bx + k.over * (1 - smooth(0, 0.25, 1 - inside)) + k.way.reach * (1 - smooth(0.15, 0.65, inside));
  }

  private stand(at: XZ) {
    const f = this.f, o = f.ch.object;
    this.out = true;
    this.home.add(o); o.userData.actor = false; o.rotation.set(0, this.v.yaw, 0);
    f.carried = false; f.lift = 0; f.p = [at[0], at[1]]; f.yaw = this.v.yaw; f.place();
  }

  tick(dt: number) {
    if (this.out) return;
    this.f.p = [this.v.position.x, this.v.position.z];
    const k = this.climb;
    if (!k) { if (this.laid !== this.cabin.seats) this.place(); return; }
    k.t += dt;
    this.f.ch.update((dt * k.way.seconds) / k.len - dt);
    this.pose();
    if (k.t < k.len && Math.abs(this.v.speed) < 3) return;
    k.tell(k.len); this.climb = undefined;
    this.stand(k.way.at); this.f.play('idle'); this.f.ch.update(0);
    this.sh.sound('car_door', 0.7, this.v.position);
    k.done();
  }
}
