import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import type { Cannon, Mark } from './api.ts';
import { FIRE_CODE, fireAction, fireLabel } from './controls.ts';
import type { Looks, Sounds } from './looks.ts';
import { paradeFights } from '../../peaceful-missions/jobs/parade.ts';

export class Gun implements Cannon {
  ammo: number; max: number; range = 38; cool = 0; aim: Mark | null = null;
  marks = new Set<Mark>();
  constructor(max: number) { this.max = this.ammo = max; }
  target(m: Mark) { this.marks.add(m); return () => { this.marks.delete(m); if (this.aim === m) this.aim = null; }; }
  refill(n = this.max) { this.ammo = Math.min(this.max, this.ammo + n); }
  keys(m?: Mark) { return paradeFights() && this.aim && (!m || m === this.aim) && this.ammo > 0 && this.cool <= 0 ? [FIRE_CODE] : []; }
  seek(from: XZ, yaw: number) {
    let best: Mark | null = null, top = -Infinity;
    for (const m of this.marks) {
      if (m.live && !m.live()) continue;
      const p = m.at(), d = dist(p, from);
      if (d > this.range + (m.r ?? 3)) continue;
      const off = Math.abs(wrapAngle(yawFromDir(p[0] - from[0], p[1] - from[1]) - yaw));
      const v = (m.weight ?? 0) * 10 - d - off * 4 + (m === this.aim ? 4 : 0);
      if (v > top) { top = v; best = m; }
    }
    return (this.aim = best);
  }
  spend() { if (this.cool > 0 || this.ammo <= 0) return false; this.ammo--; this.cool = 0.45; return true; }
  puff() { if (this.cool > 0) return false; this.cool = 0.6; return true; }
}

export class RoofGun extends Gun {
  private sh: Shift<unknown>; private mount: ReturnType<Looks['mount']>; private turn = 0; private dry = 0;
  onDry?: () => void; onFire?: (m: Mark | null) => void;
  private snd: Sounds;
  constructor(sh: Shift<unknown>, max: number, looks: Looks, snd: Sounds) {
    super(max); this.sh = sh; this.snd = snd;
    const v = sh.ride;
    this.mount = paradeFights() ? looks.mount('roofCannon', v) : null;
    const trim = [looks.mount('pennant', v), looks.mount('sash', v), looks.mount('sash', v, 'right')];
    sh.s.cleanup(() => { this.mount?.remove(); for (const t of trim) t?.remove(); });
  }
  get label() { return fireLabel(this.sh.s.ctx.input); }
  get onHorn() { return paradeFights() && fireAction(this.sh.s.ctx.input) === 'horn'; }
  say(t: string) { return t.includes('[Fire]') ? t.replace(/\[Fire\]/g, this.label) : t; }

  tick(dt: number) {
    if (!paradeFights()) return;
    const sh = this.sh, v = sh.ride, input = sh.s.ctx.input;
    this.cool -= dt; this.dry -= dt;
    const m = this.seek(sh.here, v.yaw);
    if (this.mount) {
      const p = m?.at(), want = p ? wrapAngle(yawFromDir(p[0] - v.position.x, p[1] - v.position.z) - v.yaw) : 0;
      this.turn += wrapAngle(want - this.turn) * Math.min(1, dt * 10); this.mount.turn(wrapAngle(this.turn), m ? 0.15 : 0);
    }
    const a = fireAction(input), held = input.held(a), fresh = input.pressed(a);
    if (!sh.driving || !(fresh || (held && m))) return;
    if (!m) { if (this.puff()) this.fire(null); return; }
    if (this.ammo <= 0) { if (fresh && this.dry <= 0) { this.dry = 1.5; this.snd.play('empty'); sh.refuse('Out of confetti! Grab a crate'); this.onDry?.(); } return; }
    if (this.spend()) this.fire(m);
  }

  private fire(m: Mark | null) {
    const sh = this.sh, v = sh.ride, from = this.mount?.muzzle() ?? { x: v.position.x, y: v.position.y + v.size.y + 0.3, z: v.position.z };
    const to = m ? sh.s.ground(m.at(), m.up ?? 1.5) : { x: from.x - Math.sin(v.yaw) * 20, y: from.y + 2, z: from.z - Math.cos(v.yaw) * 20 };
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1;
    const dir = { x: dx / d, y: dy / d + 0.15, z: dz / d }, vel = { x: -Math.sin(v.yaw) * v.speed, y: 0, z: -Math.cos(v.yaw) * v.speed };
    const at = (k: number, up = 0) => ({ x: from.x + dx * k, y: from.y + dy * k + up, z: from.z + dz * k });
    sh.burst('confetti', at(Math.min(0.4, 3.5 / d)), { count: m ? 22 : 14, scale: 0.7, dir, velocity: vel });
    this.snd.play('fire', m ? 1 : 0.5); sh.feel(m ? 0.3 : 0.1, 90);
    if (m) {
      const t = Math.min(0.35, d / 70);
      for (const k of [0.45, 0.72]) sh.later(t * k, () => sh.burst('confetti', at(k, Math.sin(k * Math.PI) * 0.9), { count: 14, scale: 0.8, dir }));
      sh.later(t, () => {
        if (!this.marks.has(m)) return;
        sh.burst('confetti', sh.s.ground(m.at(), m.up ?? 1.5), { count: 90, scale: 1.7 });
        this.snd.play('hit', 1, sh.s.ground(m.at())); m.hit();
      });
    }
    this.onFire?.(m);
  }
}
