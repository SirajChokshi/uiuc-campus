import { partAllowed } from '../../peaceful-story/gate.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Line } from './cast.ts';
import { attempt, drifting } from './hooks.ts';
import type { PropKind } from './props.ts';
import { clamp } from './rules.ts';
import type { Stage } from './stage.ts';

const STACK: [PropKind, number, number, number][] = [['crate', -0.6, 0.4, 1], ['crate', 0.6, 0.4, 1], ['cutout', 0, 2.2, 1.55]];

interface Piece { o: THREE.Object3D; size: number; v: [number, number, number]; spin: [number, number, number]; floor: number }

export class Stack {
  private pieces: Piece[];
  private t = 0;
  private flown = false;
  private st: Stage;
  private at: XZ;
  private y: number;
  private yaw: number;
  constructor(st: Stage, at: XZ, y: number, yaw: number) {
    this.st = st; this.at = at; this.y = y; this.yaw = yaw;
    this.pieces = (partAllowed('mayhem:stack') ? STACK : []).map(([kind, , , size]) => ({ o: st.set.add(kind), size, v: [0, 0, 0], spin: [0, 0, 0], floor: y }));
    this.show(st.world ? 1 : 0);
  }
  show(k: number) {
    if (this.flown) return;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.pieces.forEach((p, i) => {
      const [, x, h] = STACK[i];
      p.o.visible = k > 0.02;
      p.o.position.set(this.at[0] + c * x, this.y + h, this.at[1] - s * x);
      p.o.rotation.set(0, this.yaw + (i % 2 ? 0.15 : -0.1) * (i === 2 ? 0 : 1), i === 2 ? Math.sin(this.st.s.elapsed * 3) * 0.05 : 0);
      p.o.scale.setScalar(Math.max(0.01, p.size * k));
    });
  }
  smash() {
    if (!partAllowed('mayhem:stack')) { this.flown = true; return; }
    const st = this.st, u = st.P.velocity, car = st.car!, sp = Math.max(8, Math.hypot(u.x, u.z));
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    this.flown = true;
    this.pieces.forEach((p, i) => {
      const out = STACK[i][1] * 4 + (i % 2 ? 1.5 : -1.5), push = sp * (1.35 + (i % 3) * 0.12);
      p.v = [fx * push - fz * out, 5 + ((i * 7) % 4) * 1.6 + (i === 2 ? 3 : 0), fz * push + fx * out];
      p.spin = [6 + i * 1.7, 3 - i * 1.9, 4 - i * 2.3];
    });
    const where = st.s.ground(this.at, 1), vel = { x: fx * sp * 0.6, y: 2, z: fz * sp * 0.6 };
    st.ctx.services.fx?.burst('debris', where, { count: 14, color: '#3d82e8', velocity: vel, scale: 1.3 });
    st.ctx.services.fx?.burst('confetti', where, { count: 30 });
    st.sound(st.ctx.services.audio?.has?.('prop_box') ? 'prop_box' : 'impact_wood', 1, undefined, 1.1);
    st.sound('wood_break', 0.6, undefined, 1.2);
    st.feel(0.5); st.accent(1);
    st.set.movers.add((dt) => this.tumble(dt));
  }
  private tumble(dt: number) {
    this.t += dt;
    for (const p of this.pieces) {
      const o = p.o;
      p.v[1] -= 16 * dt;
      const drag = Math.max(0, 1 - dt * 0.9); p.v[0] *= drag; p.v[2] *= drag;
      o.position.x += p.v[0] * dt; o.position.y += p.v[1] * dt; o.position.z += p.v[2] * dt;
      if (o.position.y < p.floor + 0.25) p.floor = this.st.set.crowd.height([o.position.x, o.position.z], p.floor);
      if (o.position.y < p.floor + 0.25) { o.position.y = p.floor + 0.25; p.v[1] *= -0.4; p.v[0] *= 0.6; p.v[2] *= 0.6; p.spin = [p.spin[0] * 0.5, p.spin[1] * 0.5, p.spin[2] * 0.5]; }
      o.rotation.x += p.spin[0] * dt; o.rotation.y += p.spin[1] * dt; o.rotation.z += p.spin[2] * dt;
      if (!this.st.world) o.scale.setScalar(Math.max(0.01, p.size * clamp((3 - this.t) / 0.6, 0, 1)));
    }
    if (this.t < 3) return;
    this.remove();
    return false;
  }
  release() { this.flown = true; return this.pieces.map((p) => p.o); }
  clear() { if (!this.flown) this.remove(); }
  private remove() { if (this.st.world) this.leave(); else for (const p of this.pieces) p.o.removeFromParent(); }
  leave() {
    const w = this.st.world;
    if (!w) return;
    this.pieces.forEach((p, i) => { if (p.o.parent === this.st.set.root) w.litter(p.o, p.floor, this.flown ? (i === 2 ? 0.05 : 0.4) : STACK[i][2], this.flown && i === 2); });
    this.flown = true;
  }
}

export type Stunt = 'close' | 'curb' | 'slide' | 'air';
export type Mischief = Partial<Record<Stunt, Line[]>>;

const CHEERS: Record<Stunt, string> = { close: 'Close one!', curb: 'Shortcut!', slide: 'Sideways!', air: 'Gerald flew!' };

export class Stunts {
  private st: Stage;
  private lines: Mischief;
  private live = true;
  private cool = 6;
  private paid = 0;
  private off = 0;
  private slide = 0;
  private poll = 0;
  private crashed = -9;
  private cutting = false;
  private passed = new Set<unknown>();
  constructor(st: Stage, m: Mischief) {
    this.st = st; this.lines = Object.fromEntries(Object.entries(m).map(([k, l]) => [k, [...l]]));
    if (!partAllowed('mayhem:stunts')) { this.live = false; return; }
    st.s.cleanupStep(() => { this.live = false; });
    st.s.on('vehicle:crash', (e) => { if (st.car && (e.vehicle === st.car || e.other === st.car) && e.force > 3) this.crashed = st.s.elapsed; });
    st.s.on('vehicle:land', (e) => { if (e.vehicle === st.car && e.airTime > 0.45) this.cheer('air'); });
    st.s.on('traffic:react', (e) => { if (e.kind === 'nearMiss') this.cheer('close'); });
  }
  cheer(k: Stunt) {
    const st = this.st, l = this.lines[k];
    if (!l || !this.live || !st.driving || this.cool > 0 || st.s.elapsed - this.crashed < 2.5 || st.car!.speed < 7) return;
    this.cool = 12;
    if (this.paid++ < 4) {
      const timed = st.s.time !== undefined && !!st.clock;
      if (timed) st.grant(1); else st.s.bonus += 5;
      st.s.hud.toast(`${CHEERS[k]} ${timed ? '+1 s' : '+$5'}`, 1.8);
      attempt(() => st.ctx.services.feedback?.cue?.('trick', { strength: 0.4 }));
      st.sound('coin', 0.5);
    }
    if (l.length && !st.busy) st.chat([l.shift()!]);
  }
  tick(dt: number) {
    if (!partAllowed('mayhem:stunts')) return;
    const st = this.st, v = st.car!;
    this.cool -= dt;
    this.slide = drifting(v) > 0.6 ? this.slide + dt : 0;
    if (this.slide > 0.7) this.cheer('slide');
    if ((this.poll -= dt) > 0) return;
    this.poll = 0.25;
    const ground = !st.s.sites.onRoadway(st.here) && (attempt(() => st.ctx.services.world?.surfaceAt(st.here[0], st.here[1], v.position.y)) ?? '');
    this.off = ground && !/asphalt|road|park|lot/.test(ground) && v.speed > 7 ? this.off + 0.25 : 0;
    if (!this.off) this.cutting = false; else if (this.off >= 1.5 && !this.cutting) { this.cutting = true; this.cheer('curb'); }
    if (v.speed < 14 || this.cool > 0) return;
    for (const o of st.ctx.services.vehicles.near(st.here[0], st.here[1], 7)) {
      if (o === v || o.owner === 'activities' || this.passed.has(o) || Math.abs(o.position.y - v.position.y) > 2 || v.speed - Math.abs(o.speed) < 9) continue;
      const gap = dist(st.here, [o.position.x, o.position.z]) - (v.size.x + o.size.x) / 2;
      if (gap < 1.6 && gap > 0) { this.passed.add(o); st.after(0.5, () => this.cheer('close')); }
    }
  }
}

export function flit(st: Stage, o: THREE.Object3D, from: XZ, me: XZ, toward?: XZ): { to: XZ; stop(): void } | null {
  const S = st.s.sites, y0 = st.set.crowd.height(from);
  const aim = toward && dist(from, toward) > 6 ? toward : [2 * from[0] - me[0], 2 * from[1] - me[1]] as XZ;
  const l = dist(from, aim) || 1, ux = (aim[0] - from[0]) / l, uz = (aim[1] - from[1]) / l;
  const to = [0.5, -0.5, 0.9, -0.9, 0, 1.4, -1.4].map((a): XZ => {
    const c = Math.cos(a) * 6.5, s = Math.sin(a) * 6.5;
    return [from[0] + ux * c - uz * s, from[1] + ux * s + uz * c];
  }).find((q) => dist(q, me) > dist(from, me) && !S.blocked(q, 1.2) && !S.blocked([(from[0] + q[0]) / 2, (from[1] + q[1]) / 2], 0.5)
    && !S.onRoadway(q) && S.clearLine(from, q) && !S.fenced(from, q) && Math.abs(st.set.crowd.height(q) - y0) < 1);
  if (!to) return null;
  const y1 = st.set.crowd.height(to);
  let t = 0, flying = true;
  st.sound('gust', 0.8, from);
  st.ctx.services.fx?.burst('leaves', st.s.ground(from, 0.5), { count: 12 });
  st.set.movers.add((dt) => {
    if (!flying) return false;
    const k = clamp((t += dt / 1.2), 0, 1), e = 1 - (1 - k) ** 2;
    o.position.set(from[0] + (to[0] - from[0]) * e, y0 + (y1 - y0) * e + Math.sin(k * Math.PI) * 1.5, from[1] + (to[1] - from[1]) * e);
    o.rotation.y += dt * 8;
    return (flying = k < 1);
  });
  return { to, stop: () => { flying = false; } };
}
