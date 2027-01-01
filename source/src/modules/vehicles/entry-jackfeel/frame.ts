import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { JackView } from '../carin/api.ts';
import { OUT } from '../carin/state.ts';
import { frame, spot } from '../roadlife/state.ts';

const ANGLES = [0.8, 0.6, 1.0, 0.42];
const ACROSS = [0.55, 0.42, 0.75];
const WIDEN = 0.3, WIDEST = 0.4;
const CROSS = 2.7;
const NEAR_TAIL = 2.3, FAR_TAIL = 0.6;
const AHEAD = 6;
const ROOM = 0.95;
const LONGEST = 7;
const BACK = 0.55;
const GRACE = 0.5;

type Rig = PlayerService & { climbAt?: number; cam?: { zoom?: { drive?: number }; key?: { looking?: boolean }; blend?: number; lookYaw?: number; lookPitch?: number } };

export class JackFrame {
  private ctx: Ctx;
  private j: JackView | null = null;
  private waiting: JackView | null = null;
  private turn = 0;
  private drop = 0;
  private asked = false;
  private idle = 0;
  private back = -1;
  private pace = 1;
  private cross = 0;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private aim = () => {
    this.asked = true;
    const v = this.j!.v, u = this.back < 0 ? 0 : Math.min(1, this.back / BACK), k = 1 - u * u * (3 - 2 * u), yaw = v.yaw + this.turn * k;
    this.at.x = v.position.x - Math.sin(yaw) * AHEAD;
    this.at.z = v.position.z - Math.cos(yaw) * AHEAD;
    this.at.y = v.position.y + Math.max(1.2, v.size.y * 0.95) - this.drop * k;
    return this.at;
  };

  constructor(ctx: Ctx) { this.ctx = ctx; }

  get on() { return !!this.j; }

  begin(j: JackView) {
    this.end();
    if (j.plan.style === 'scramble') return;
    const [x, z] = this.ctx.camera?.position ? frame(j.v, this.ctx.camera.position.x, this.ctx.camera.position.z) : [0, 0];
    const now = Math.atan2(x * j.side, z);
    const least = j.plan.style === 'pushed' ? this.angles(j)[0] - CROSS : -FAR_TAIL;
    if (now > NEAR_TAIL || now < least) { if (j.haul) this.waiting = j; return; }
    this.take(j, now);
    if (this.j && !j.haul && now < -FAR_TAIL) this.cross = Math.abs(this.turn) - now;
  }

  private wider(j: JackView) { return Math.min(WIDEST, Math.max(0, -0.3 - (j.v.seat?.z ?? 0)) * WIDEN); }
  private angles(j: JackView) {
    const list = j.haul ? ANGLES : ACROSS, more = this.wider(j);
    return more > 0 ? [...list.map((a) => Math.min(1.25, a + more)), ...list] : list;
  }

  private take(j: JackView, now: number) {
    const P = this.ctx.services.player as Rig | undefined, v = j.v;
    if (!P?.focusCamera || P.cameraFocused || P.cameraShotActive || P.mode !== 'drive' || P.vehicle !== v) return;
    if (P.cam?.zoom?.drive === 3 || P.cam?.key?.looking) return;
    const own = j.haul, more = this.wider(j), len = v.size.z, usual = 2.3 + 0.7 * len + 0.35 * v.size.y;
    const dist = own ? Math.max(len * 0.5 + 2.4, usual * (0.88 + more * 0.2)) : usual;
    const list = own && now > 1.1 && now < 2.4 ? [Math.min(1.25, 1.0 + more), ...this.angles(j)] : this.angles(j);
    for (const a of list) {
      const turn = j.side * a;
      if (!this.clear(j, turn, dist)) continue;
      this.j = j; this.turn = turn; this.asked = true; this.idle = 0; this.back = -1; this.pace = 1; this.cross = 0;
      const top = Math.max(1.2, v.size.y * 0.95);
      this.drop = Math.min(Math.max(own ? 0.6 : 0.9, top - 1.1), top - 0.5);
      P.focusCamera(this.aim, { seconds: LONGEST, distance: dist });
      return;
    }
  }

  private clear(j: JackView, turn: number, dist: number) {
    const v = j.v, o = spot(v, 0, Math.max(1.2, v.size.y * 0.95), 0), body = v.body?.isValid() ? v.body : undefined;
    for (const k of [1, 0.5]) {
      const a = turn * k, up = 0.2, c = Math.cos(up);
      const d = spot({ position: { x: 0, y: 0, z: 0 }, yaw: v.yaw }, Math.sin(a) * c, Math.sin(up), Math.cos(a) * c);
      const hit = this.ctx.physics.raycast(o, d, dist + 0.3, GROUP.static | GROUP.vehicle, body);
      if (hit && hit.dist < dist * ROOM) return false;
    }
    return true;
  }

  update(dt: number) {
    const w = this.waiting;
    if (w) {
      const P = this.ctx.services.player as Rig;
      if (w.t > 0.7 || !(w.plan.struggle - w.held > 0.6) || P.vehicle !== w.v) this.waiting = null;
      else if ((P.cam?.blend ?? 1) >= 1) { this.waiting = null; this.take(w, 0); }
    }
    if (!this.j) return;
    const P = this.ctx.services.player as Rig;
    this.idle = this.asked ? 0 : this.idle + 1;
    this.asked = false;
    if (!P.cameraFocused || this.idle > 2 || P.cameraShotActive) { this.j = null; return; }
    if (this.cross && this.tooLate(P)) return;
    if (this.back >= 0 && (this.back += dt * this.pace) > BACK * 0.85) this.end();
  }

  private tooLate(P: Rig) {
    const j = this.j!, cam = P.cam;
    if (cam?.blend !== 0 || this.back >= 0) { this.cross = 0; return false; }
    const at = P.climbAt ?? 1, held = j.t <= 0.7 ? Math.max(0, Math.min(1.5, j.plan.struggle) - j.held) : 0;
    const wait = Math.max(0, 0.1 - at) * 1.4 + (at < 0.1 && j.t >= 0.5 ? held : 0);
    if (wait + 0.7 + this.cross * 0.3 <= Math.max(0, OUT - j.t) / 1.12 + held + GRACE) return false;
    if (typeof cam.lookYaw === 'number') cam.lookYaw = 0;
    if (typeof cam.lookPitch === 'number') cam.lookPitch = 0;
    this.cross = 0;
    this.end();
    return true;
  }

  release(quick = false) {
    this.waiting = null;
    if (!this.j) return;
    if (this.back < 0) this.back = 0;
    if (quick) this.pace = 1.4;
  }

  end() {
    this.waiting = null;
    if (!this.j) return;
    const P = this.ctx.services.player;
    if (P?.cameraFocused) P.focusCamera?.(null);
    this.j = null;
  }
}
