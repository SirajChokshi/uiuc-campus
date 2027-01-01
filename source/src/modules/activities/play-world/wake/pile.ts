import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { xz, type Held, type Patch } from './ground.ts';

const PIECES: [PropKind, number, number, number, number][] = [['crate', -0.6, 0.4, 1, 0.42], ['crate', 0.6, 0.4, 1, 0.42], ['cutout', 0, 2.2, 1.55, 0.08]];
const QUARTER = Math.PI / 2;

interface Piece { o: THREE.Object3D; v: [number, number, number]; spin: [number, number, number]; floor: number; rest: number; flat: boolean; down: boolean }

export class Pile implements Held {
  id: string;
  used = true;
  move?: (dt: number) => boolean | void;
  flown = false;
  readonly at: XZ;
  private y: number;
  private yaw: number;
  private pieces: Piece[];
  private t = 0;
  private patch: Patch;

  constructor(patch: Patch, id: string, at: XZ, y: number, yaw: number) {
    this.patch = patch; this.id = id; this.at = [at[0], at[1]]; this.y = y; this.yaw = yaw;
    this.pieces = PIECES.map(([kind, , , size, rest]) => {
      const o = patch.make(kind, at, yaw, true);
      o.scale.setScalar(size);
      return { o, v: [0, 0, 0], spin: [0, 0, 0], floor: y, rest, flat: kind === 'cutout', down: false };
    });
    this.stand();
  }

  get where(): XZ { return this.flown ? xz(this.pieces[2].o) : this.at; }
  get standing() { return this.pieces.every((p) => !!p.o.parent); }

  stand() {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.flown = false; this.t = 0; this.move = undefined;
    this.pieces.forEach((p, i) => {
      const [, x, h] = PIECES[i];
      p.o.position.set(this.at[0] + c * x, this.y + h, this.at[1] - s * x);
      p.o.rotation.set(0, this.yaw + (i === 2 ? 0 : i % 2 ? 0.15 : -0.1), 0);
      p.floor = this.y; p.down = false;
    });
  }

  sway(t: number) { if (!this.flown) this.pieces[2].o.rotation.z = Math.sin(t * 3) * 0.05; }

  smash(st: Stage) {
    if (this.flown) return;
    const u = st.P.velocity, car = st.car!, sp = Math.max(8, Math.hypot(u.x, u.z));
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    this.flown = true;
    this.pieces.forEach((p, i) => {
      const out = PIECES[i][1] * 4 + (i % 2 ? 1.5 : -1.5), push = Math.min(30, sp) * (1.1 + (i % 3) * 0.1);
      p.v = [fx * push - fz * out, 5 + ((i * 7) % 4) * 1.6 + (i === 2 ? 3 : 0), fz * push + fx * out];
      p.spin = [6 + i * 1.7, 3 - i * 1.9, 4 - i * 2.3];
    });
    const where = st.s.ground(this.at, 1), vel = { x: fx * sp * 0.6, y: 2, z: fz * sp * 0.6 };
    st.ctx.services.fx?.burst('debris', where, { count: 14, color: '#3d82e8', velocity: vel, scale: 1.3 });
    st.ctx.services.fx?.burst('confetti', where, { count: 30 });
    st.sound(st.ctx.services.audio?.has?.('prop_box') ? 'prop_box' : 'impact_wood', 1, undefined, 1.1);
    st.sound('wood_break', 0.6, undefined, 1.2);
    st.feel(0.5); st.accent(1);
    this.patch.free(this, 'leave');
    this.patch.animate(this, (dt) => this.tumble(dt));
  }

  private tumble(dt: number) {
    this.t += dt;
    let moving = false;
    for (const p of this.pieces) {
      if (p.down) continue;
      const o = p.o, r = o.rotation;
      p.v[1] -= 16 * dt;
      const drag = Math.max(0, 1 - dt * 1.2); p.v[0] *= drag; p.v[2] *= drag;
      o.position.x += p.v[0] * dt; o.position.y += p.v[1] * dt; o.position.z += p.v[2] * dt;
      if (o.position.y < p.floor + p.rest + 0.3) p.floor = this.patch.height([o.position.x, o.position.z], p.floor);
      const low = p.floor + p.rest;
      if (o.position.y <= low) {
        o.position.y = low;
        p.v[1] = p.v[1] < -3 ? p.v[1] * -0.35 : 0;
        const rub = Math.max(0, 1 - dt * 6); p.v[0] *= rub; p.v[2] *= rub;
        p.spin = [p.spin[0] * rub, p.spin[1] * rub, p.spin[2] * rub];
      }
      r.x += p.spin[0] * dt; r.y += p.spin[1] * dt; r.z += p.spin[2] * dt;
      if (this.t > 1.2 && o.position.y <= low + 0.05) {
        const tx = p.flat ? (Math.round((r.x - QUARTER) / Math.PI) * Math.PI + QUARTER) : Math.round(r.x / QUARTER) * QUARTER;
        const tz = p.flat ? Math.round(r.z / (Math.PI * 2)) * Math.PI * 2 : Math.round(r.z / QUARTER) * QUARTER;
        const k = Math.min(1, dt * 8);
        p.spin = [0, p.spin[1], 0];
        r.x += (tx - r.x) * k; r.z += (tz - r.z) * k;
        if (this.t > 3.5 || (Math.hypot(p.v[0], p.v[2]) < 0.3 && Math.abs(tx - r.x) + Math.abs(tz - r.z) < 0.03)) { r.x = tx; r.z = tz; p.down = true; continue; }
      }
      if (this.t > 6) { o.position.y = low; p.down = true; continue; }
      moving = true;
    }
    return moving;
  }

  remove() { for (const p of this.pieces) p.o.removeFromParent(); }
}

export function pileLater(patch: Patch, name: string, at: XZ, y: number, yaw: number, due?: () => boolean) {
  const slots: Record<string, number> = (patch.set.data.slots ??= {});
  let id = `${name}#${slots[name] ?? 0}`;
  const old = patch.set.get<Pile>(id);
  if (old && (old.flown || dist(old.at, at) > 1) && (patch.seen(old.where, 3) || patch.seen(at, 3))) { slots[name] = (slots[name] ?? 0) + 1; id = `${name}#${slots[name]}`; }
  return patch.later(id, at, 3, patch.spec<Pile>(id, {
    at: (p) => p.where, size: 4, after: 'leave', blocks: true,
    build: () => new Pile(patch, id, at, y, yaw),
    alive: (p) => p.standing,
    reuse: (p) => { if (dist(p.at, at) > 1) return false; p.stand(); return true; },
    drop: (p) => p.remove(),
  }), due);
}
