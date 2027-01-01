import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';

export interface DoorClimb { readonly seconds: number;   update(dt: number): boolean;   end(): void }
export interface CarDoor { readonly at: V3; climb(body: Character, leaving: boolean): DoorClimb | null }

const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export function carDoor(ctx: Ctx, v: Vehicle,   seat?: CabinSeat): CarDoor | null {
  const S = ctx.services, C = S.characters, cabin = v.cabin, s = seat ?? cabin?.seats[0], off = C?.seatOffset?.('drive');
  if (!cabin || !s || !off || (v.driver === 'player' && !s.index) || v.kind === 'bus' || v.size.z >= 7 || !v.doors?.list.length || S.vehicles?.status?.(v)?.flipped) return null;
  if (s.yaw || Math.abs(s.at.x) < 0.2 || (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) > 0.5 : !s.door.own || s.door.x * s.at.x <= 0)) return null;
  const fit = (anim: Anim) => {
    const clip = C!.clipInfo?.(anim), y = s.at.y - off.y;
    if (!clip?.door || !(clip.duration > 0) || y > 1.6 || y < -0.2) return null;
    const flip = s.at.x > 0 ? -1 : 1, dx = clip.door.x * flip, short = v.size.x / 2 + 0.22 - Math.abs(s.at.x + dx);
    if (short > 0.7) return null;
    const reach = short > 0 ? Math.sign(dx) * (short + 0.15) : 0;
    return { seconds: clip.duration, flip, reach, x: s.at.x + dx + reach, z: s.at.z + clip.door.z };
  };
  const w = fit('car_enter');
  if (!w) return null;
  const c = Math.cos(v.yaw), n = Math.sin(v.yaw), x = v.position.x + w.x * c + w.z * n, z = v.position.z - w.x * n + w.z * c;
  const y = S.world?.groundY(x, z, v.position.y) ?? v.position.y;
  if (!(Math.abs(y - v.position.y) < 0.45)) return null;
  const at: V3 = { x, y, z };
  return {
    at,
    climb(body, leaving) {
      const anim: Anim = leaving ? 'car_exit' : 'car_enter', f = fit(anim);
      if (!f) return null;
      const o = body.object, home = o.parent, len = Math.min(f.seconds, leaving ? 1.5 : 1.7), rate = f.seconds / len;
      body.lookAt?.(null); body.oneShot?.(null);
      cabin.sit(o, s, { mirror: f.flip < 0 });
      o.userData.actor = true;
      const bx = o.position.x, by = o.position.y, high = by > 0.45, lift = Math.min(0.4, Math.max(high ? -1.9 : -0.6, y - v.position.y - by));
      const tell = cabin.board(s, leaving, len, { body: o });
      let t = 0, over = false;
      const pose = () => {
        tell(t);
        const k = Math.min(1, t / len), inside = leaving ? 1 - k : k;
        o.position.y = by + lift * (1 - (high ? smooth(0.35, 0.7, inside) : smooth(0.2, 0.6, inside)));
        o.position.x = bx + f.reach * (1 - smooth(0.15, 0.65, inside));
      };
      body.play(anim, 0); body.update(0); pose();
      return {
        seconds: len,
        update(dt) {
          if (over) return true;
          t = Math.min(len, t + dt); body.update(dt * rate); pose();
          return t >= len || Math.abs(v.speed) > 2.5;
        },
        end() {
          if (over) return;
          over = true; tell(len);
          delete o.userData.actor;
          o.removeFromParent(); home?.add(o);
          o.rotation.set(0, v.yaw, 0); o.position.set(at.x, at.y, at.z);
        },
      };
    },
  };
}
