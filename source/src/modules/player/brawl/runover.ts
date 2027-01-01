import type { Ctx } from '../../../core/types.ts';
import { mayHarm, offeredWards } from '../../../core/peaceful-vehicles.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { harmAllowed } from '../peaceful-harm/block.ts';
import { carrying } from '../voice/fighter.ts';
import { carryTumble, grade, startTumble, tumbleAnim } from '../../pedestrians/tumble.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { MeleeBody, MeleeEnd } from '../melee/api.ts';
import type { Offered } from './lend.ts';
import type { Lending } from '../entry-lend/lending.ts';

interface Fall { o: Offered; b: MeleeBody; a: Agent; shown: Anim; knock: boolean }

export class RunOver {
  private ctx: Ctx;
  private falls: Fall[] = [];
  private rest = new WeakMap<object, number>();
  lending?: Lending;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  holds(b: object) { return this.falls.some((f) => f.b === b); }

  has(o: Offered) { return this.falls.some((f) => f.o === o); }

  update(dt: number, v: Vehicle | null | undefined, all: Set<Offered>) {
    for (let i = this.falls.length - 1; i >= 0; i--) this.step(i, dt);
    if (!mayHarm()) { offeredWards.all = all; return; }
    if (!v || v.driver !== 'player') return;
    const list = this.lending ? this.lending.exposed() : all;
    if (!this.lending && !all.size) return;
    const c = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    if (!harmAllowed()) return;
    let sp = Math.abs(v.speed || 0), mx = v.speed < 0 ? -fx : fx, mz = v.speed < 0 ? -fz : fz;
    const lv = v.body?.isValid?.() && v.body.isDynamic() ? v.body.linvel() : null;
    if (lv) { const l = Math.hypot(lv.x, lv.z); if (l > 1) { sp = l; mx = lv.x / l; mz = lv.z / l; } }
    const small = v.kind === 'bike' || v.kind === 'scooter';
    if (sp <= (small ? 3.5 : 2.2)) return;
    const hw = (v.size?.x || 1.9) / 2, hl = (v.size?.z || 4.5) / 2, reach = hl + sp * dt + 1;
    for (const o of list) {
      const p = o.who.position;
      if (!p) continue;
      const ox = p.x - c.x, oz = p.z - c.z;
      if (Math.abs(ox) > reach || Math.abs(oz) > reach || Math.abs(p.y - c.y) > 2.5 || o.opts.vehicles === false) continue;
      const back = Math.min(sp * dt, Math.max(0, -(ox * mx + oz * mz))), bx = ox + mx * back, bz = oz + mz * back;
      if (Math.abs(bz * fx - bx * fz) >= hw + 0.24 || Math.abs(bx * fx + bz * fz) >= hl + 0.24) continue;
      if (this.has(o) || (this.rest.get(o.who) ?? -1) > this.ctx.time) continue;
      const knock = grade(sp, small).knock, foe = this.lending?.foeOf(o);
      if (foe ? !knock || this.lending!.struckFoe(o) !== foe : this.lending ? !this.lending.open(o) : !o.who.open()) continue;
      this.rest.set(o.who, this.ctx.time + 1);
      const s = Math.sign(oz * mx - ox * mz) || 1, vx = mx * sp * 0.75 - mz * s * sp * 0.3, vz = mz * sp * 0.75 + mx * s * sp * 0.3;
      const n = Math.hypot(vx, vz) || 1;
      if (o.who.runOver?.({ vehicle: v, speed: sp, dirX: vx / n, dirZ: vz / n, knock, crime: o.opts.crime ?? o.opts.civilian !== false })) continue;
      const got = foe ? { b: this.lending!.unseat(o, foe, v) } : this.lending ? this.lending.lend(o) : { b: o.who.lend() };
      if (!got || !('b' in got) || !got.b) continue;
      const b = got.b;
      o.lent = b; this.lending?.grab(b, null, v);
      const a = { id: b.id, position: b.position, velocity: { x: 0, y: 0, z: 0 }, yaw: b.yaw, face: b.yaw, anim: 'idle', airborne: true } as unknown as Agent;
      startTumble(a, b.yaw, vx, vz, 'vehicle', sp, v);
      this.falls.push({ o, b, a, shown: a.anim, knock });
      b.play(a.anim, 0); b.changed?.(knock ? 'down' : 'stagger');
      if (o.opts.crime ?? o.opts.civilian !== false) {
        const ped: Ped = carrying({ id: b.id, position: b.position, state: 'hit', yaw: b.yaw }, () => b, this.ctx.services.characters);
        this.ctx.events.emit('ped:hit', { ped, byPlayer: true, x: p.x, y: p.y, z: p.z, cause: 'vehicle', speed: sp, vehicle: v });
        this.ctx.services.pedestrians?.alarm?.(p.x, p.z, 24);
      }
    }
  }

  private step(i: number, dt: number) {
    const f = this.falls[i], { a, b } = f;
    if (b.alive && !b.alive()) { this.end(i, 'gone'); return; }
    const more = carryTumble(a, dt) ?? 0;
    b.move(a.velocity.x, a.velocity.z, dt);
    b.yaw = a.yaw;
    if (more <= 0) { b.play('idle', 0); this.end(i, f.knock ? 'ko' : 'gave_up'); return; }
    const now = tumbleAnim(a, a.anim);
    if (now !== f.shown) { f.shown = now; b.play(now, 0); b.changed?.('rising'); }
  }
  private end(i: number, why: MeleeEnd) { const [f] = this.falls.splice(i, 1); f.b.back?.(why); }
  stop(b?: object) { for (let i = this.falls.length - 1; i >= 0; i--) { const f = this.falls[i]; if (!b || f.b === b || f.o.who === b || f.o.of === b) this.end(i, 'released'); } }
}
