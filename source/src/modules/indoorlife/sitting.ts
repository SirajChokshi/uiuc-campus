import type { XZ } from '../../core/data.ts';
import { GROUP } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { wrapAngle } from '../../core/geo.ts';
import type { SeatWalk } from '../player/seating/approach.ts';
import { beside, dist, yawTo } from './grid.ts';
import type { Hall, Seat } from './rooms.ts';

const REACH = 1.7, SEAT = { own: 0.6 };

export class Sitting {
  private ctx: Ctx;
  private hall: (() => Hall | null);
  private pick: Seat | null = null;
  private at = { x: 0, y: 0, z: 0 };
  private sat: { seat: Seat; floor: number; from: XZ; t: number; off: () => void; armed: boolean } | null = null;
  private t = 0;
  private blend = 0; private pose: { x: number; y: number; z: number; yaw: number } | null = null;
  private lean = 0;
  private walk: SeatWalk | null = null;

  constructor(ctx: Ctx, hall: () => Hall | null) {
    this.ctx = ctx; this.hall = hall;
    ctx.interactions.add({ label: () => this.pick?.label ?? 'Sit down', at: this.at, radius: REACH + 0.3, reach: SEAT, priority: -1, enabled: () => !!this.pick && !this.sat && this.free(), run: () => this.sit() });
  }
  get seated() { return !!this.sat; }
  private free() { const S = this.ctx.services; return S.player?.mode === 'foot' && !S.homes?.current && !S.homes?.busy && S.player.grounded !== false; }

  update(dt: number) {
    const S = this.ctx.services, P = S.player, H = this.hall();
    if (this.sat) {
      const s = this.sat, i = this.ctx.input;
      s.t += dt;
      if (this.walk?.walking && H && !P.dead && P.mode === 'locked' && Math.hypot(P.position.x - s.from[0], P.position.z - s.from[1]) < 0.6) {
        const there = this.walk.step(dt);
        s.from[0] = P.position.x; s.from[1] = P.position.z;
        if (there) this.settle(s.seat);
      }
      if (!H || P.dead || P.mode !== 'locked' || S.homes?.current || S.homes?.busy || Math.hypot(P.position.x - s.from[0], P.position.z - s.from[1]) > 0.6) { this.stand(); return; }
      const move = Math.abs(i.axis('left', 'right')) + Math.abs(i.axis('back', 'forward'));
      if (move < 0.2) s.armed = true;
      else if (s.armed && s.t > 0.6 && move > 0.5) this.stand(false);
      return;
    }
    if (!H) { this.pick = null; return; }
    if ((this.t -= dt) > 0) return;
    this.t = 0.15;
    const me: XZ = [P.position.x, P.position.z], [fx, fz] = beside([0, 0], P.cameraYaw ?? P.yaw, 1);
    let best: Seat | null = null, score = Infinity;
    const room = H.W.roomAt(me);
    for (const p of H.places) {
      if (p.i !== room && H.W.far(p.i, me) > REACH) continue;
      for (const s of H.seats(p)) {
        const dx = s.at[0] - me[0], dz = s.at[1] - me[1];
        if (Math.abs(dx) > REACH || Math.abs(dz) > REACH || s.taken) continue;
        const d = Math.hypot(dx, dz);
        if (d > REACH) continue;
        const c = d - (0.5 * (dx * fx + dz * fz)) / (d || 1);
        if (c < score && (p.i === room || H.W.sight(me, s.at)) && (this.ctx.interactions.reaches?.(P.position, { x: s.at[0], y: H.places[s.room].info.floorY, z: s.at[1] }, SEAT, s) ?? true)) { score = c; best = s; }
      }
    }
    this.pick = best;
    if (best) { this.at.x = best.at[0]; this.at.y = H.places[best.room].info.floorY; this.at.z = best.at[1]; }
  }

  private sit() {
    const s = this.pick, H = this.hall(), S = this.ctx.services, P = S.player;
    if (!s || s.taken || !H || this.sat || !this.free()) return;
    const from: XZ = [P.position.x, P.position.z];
    if (dist(from, s.at) > REACH + 0.5) return;
    s.taken = true; this.pick = null;
    P.setLocked(true);
    this.walk = P.toSeat?.({ x: s.at[0], y: H.places[s.room].info.floorY, z: s.at[1] }, s.yaw) ?? null;
    if (this.walk?.walking) this.blend = this.lean = 0; else this.settle(s);
    this.sat = { seat: s, floor: H.places[s.room].info.floorY, from, t: 0, armed: false, off: this.ctx.interactions.add({ label: 'Stand up', at: null, priority: 5, run: () => this.stand(false) }) };
    const floor = this.sat.floor, hip = S.characters?.seatOffset?.('sit')?.y ?? 0.45;
    this.pose = { x: s.at[0], y: floor + s.lift + 0.45 - hip, z: s.at[1], yaw: s.yaw };
    if (P.firstPerson) { const to = beside(from, s.yaw, 6); P.focusCamera?.({ x: to[0], y: floor + 1.5, z: to[1] }, { seconds: 1.2 }); return; }
    const ph = this.ctx.physics, gap = dist(from, s.at), toward = gap > 0.3 ? yawTo(from, s.at) : s.yaw;
    let view = toward, best = -Infinity;
    for (let i = 0; i < 12; i++) {
      const yaw = (gap > 0.3 ? toward : s.yaw) + (i / 12) * Math.PI * 2;
      const room = ph?.raycast({ x: from[0], y: floor + 1.5, z: from[1] }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 3.2, GROUP.static)?.dist ?? 3.2;
      const off = Math.abs(wrapAngle(yaw - s.yaw)), turn = Math.abs(wrapAngle(yaw - (P.cameraYaw ?? toward)));
      const score = Math.min(room, 2.4) * 2 - off * 0.5 - turn * 0.6;
      if (score > best) { best = score; view = yaw; }
    }
    const to = beside(from, view, 6);
    P.focusCamera?.({ x: to[0], y: floor + 0.9, z: to[1] }, { seconds: 1.2 });
  }

  private settle(s: Seat) {
    this.ctx.services.player.character.play('sit');
    this.ctx.services.audio?.play('sit', { volume: 0.8, pitch: 0.94 + (Math.abs(s.at[0] * 7.3) % 0.12) });
    this.ctx.input.rumble(0.12, 80);
  }

  stand(cut = true) {
    const s = this.sat;
    if (!s) return;
    this.sat = null; this.t = 0;
    s.off(); s.seat.taken = false;
    const P = this.ctx.services.player, walk = this.walk;
    this.walk = null;
    if (walk && !cut && !P.dead && !walk.rise()) { this.pose = null; cut = true; }
    P.setLocked(false);
    if (cut || P.dead) { this.pose = null; this.blend = 0; this.lean = 0; }
    if (!P.dead) { P.character.play('idle'); P.focusCamera?.(null); }
    if (!cut) this.ctx.services.audio?.play('cloth', { volume: 0.6 });
  }

  late(dt: number) {
    const q = this.pose;
    if (!q || this.walk?.walking) return;
    this.blend = this.sat ? Math.min(1, this.blend + dt / 0.28) : Math.max(0, this.blend - dt / 0.22);
    this.lean = this.sat ? Math.min(1, this.lean + dt / 0.7) : Math.max(0, this.lean - dt / 0.45);
    if (!this.sat && this.blend <= 0 && this.lean <= 0) { this.pose = null; return; }
    const k = this.blend * this.blend * (3 - 2 * this.blend), P = this.ctx.services.player, o = P.character.object;
    this.follow(o.position.x, o.position.z, q, o.visible);
    o.position.set(o.position.x + (q.x - o.position.x) * k, o.position.y + (q.y - o.position.y) * k, o.position.z + (q.z - o.position.z) * k);
    o.rotation.set(0, o.rotation.y + wrapAngle(q.yaw - o.rotation.y) * k, 0);
  }
  private follow(x: number, z: number, q: { x: number; z: number }, outside: boolean) {
    const cam = this.ctx.camera, k = this.lean * this.lean * (3 - 2 * this.lean) * (outside ? 0.8 : 1);
    let dx = q.x - x, dz = q.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 0.01 || k <= 0 || !cam) return;
    dx /= d; dz /= d;
    const hit = this.ctx.physics?.raycast(cam.position, { x: dx, y: 0, z: dz }, d + 0.3, GROUP.static);
    const m = Math.min(d * k, hit ? Math.max(0, hit.dist - 0.3) : d);
    cam.position.x += dx * m; cam.position.z += dz * m;
    if (!outside) cam.position.y -= 0.4 * k;
    cam.updateMatrixWorld();
  }
}
