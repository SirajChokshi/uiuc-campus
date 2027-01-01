import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { GameEvents } from '../../../../core/types.ts';
import type { Sprite, SpritePort } from '../../../propfx/api.ts';
import { INSTANCE } from '../../batch.ts';
import { L, MeshBuilder, solid } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import type { Stage } from '../state.ts';
import type { Lamps } from './lamps.ts';

type RGB = [number, number, number];
const CLEAR: RGB = [0.7, 0.76, 0.8], RED: RGB = [1, 0.03, 0.02], AMBER: RGB = [0.9, 0.36, 0.02], HOT: RGB = [1, 0.6, 0.25];
export const MOST = 96;
const LIFE = 14, SEEN = 60, PER = 12;

function splinter(): Part[] {
  const b = new MeshBuilder(), m = { ...solid(0xffffff, 0.12, 0.2, 1), paint: 1 };
  const pts = [[-0.5, -0.3], [0.55, -0.15], [0.1, 0.4], [-0.3, 0.2]];
  for (const s of [1, -1]) {
    const i = pts.map(([x, z]) => b.vert(x, 0, z, 0.15 * s, s, 0.1, m));
    if (s > 0) { b.tri(i[0], i[2], i[1]); b.tri(i[0], i[3], i[2]); } else { b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]); }
  }
  return [{ geo: b.build(), skin: null }];
}

const m4 = new Matrix4(), at = new Vector3(), size = new Vector3(), turn = new Quaternion(), e = new Euler();

export class Bursts {
  private stage: Stage;
  private parts: Part[] | null = null;
  private d = new Float32Array(INSTANCE);
  private bits = new Float32Array(MOST * 13);
  private from: (Lamps | null)[] = new Array(MOST).fill(null);
  private next = 0;
  live = 0;
  private port: SpritePort | null = null;
  private spark: Sprite = { kind: 'spark', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.03, grow: 0.015, life: 0.5, color: HOT, alpha: 1, floor: 0 };
  private scale: number;
  private seed = 7;

  constructor(stage: Stage) {
    this.stage = stage; this.scale = stage.ctx.config?.quality === 'low' ? 0.6 : 1;
    this.d[5] = 2; this.d[15] = 1;
  }

  private r(a = 0, b = 1) { this.seed = (this.seed * 16807) % 2147483647; return a + ((b - a) * this.seed) / 2147483647; }

  add(l: Lamps, i: number, stage: number) {
    if (stage < 2) return;
    const front = i < 2, f = l.fit(front), sd = i & 1 ? 1 : -1, end = front ? -1 : 1;
    this.throw(l, stage, (sd * (f.x0 + f.x1)) / 2, (f.y0 + f.y1) / 2, f.z + end * 0.08, sd * 0.85, end * 0.5, front ? CLEAR : RED, front ? AMBER : CLEAR);
  }

  addAt(l: Lamps, stage: number, x: number, y: number, z: number, ch: number) {
    const { w, l: len } = l.w.car.spec, sd = x < 0 ? -1 : 1, end = z < 0 ? -1 : 1, flank = w / 2 - Math.abs(x) < len / 2 - Math.abs(z);
    const tint = ch === L.tail || ch === L.brake || ch === L.emA || ch === L.emB ? RED : ch === L.left || ch === L.right ? AMBER : CLEAR;
    if (flank) this.throw(l, stage, x + sd * 0.08, y, z, sd, 0, tint, CLEAR);
    else this.throw(l, stage, x, y, z + end * 0.08, sd * 0.85, end * 0.5, tint, CLEAR);
  }

  private throw(l: Lamps, stage: number, x: number, y: number, z: number, dx: number, dz: number, main: RGB, other: RGB) {
    const ctx = this.stage.ctx, v = l.w.car, eye = ctx.camera?.position;
    if (eye && Math.hypot(eye.x - v.position.x, eye.z - v.position.z) > SEEN) return;
    const c = Math.cos(v.yaw), sn = Math.sin(v.yaw), base = v.position.y;
    const wx = v.position.x + x * c + z * sn, wy = base + y, wz = v.position.z - x * sn + z * c;
    const ox = dx * c + dz * sn, oz = -dx * sn + dz * c;
    const sp = Math.max(-12, Math.min(12, v.speed || 0)) * 0.5, cx = -sn * sp, cz = -c * sp;
    const full = stage > 2;

    if (!this.port) { const link: GameEvents['propfx:link'] = {}; ctx.events?.emit('propfx:link', link); this.port = link.sprites ?? null; }
    const g = this.port?.floor?.(wx, wy, wz), floor = g !== undefined && Math.abs(g - base) < 1 ? g : base;
    if (this.port) {
      const s = this.spark, n = Math.round((full ? 16 : 8) * this.scale);
      s.x = wx; s.y = wy; s.z = wz; s.floor = floor;
      for (let k = 0; k < n; k++) {
        const u = this.r(1.5, 4.5);
        s.kind = 'spark'; s.size = 0.035; s.grow = 0.02; s.life = this.r(0.25, 0.7); s.delay = this.r(0, 0.15);
        s.vx = cx + (ox + this.r(-0.6, 0.6)) * u; s.vy = this.r(-0.5, 2.5); s.vz = cz + (oz + this.r(-0.6, 0.6)) * u;
        this.port.spawn(s);
      }
      s.kind = 'flash'; s.vx = s.vy = s.vz = 0; s.size = 0.5; s.grow = 0.7; s.life = 0.12; s.delay = 0;
      this.port.spawn(s);
      this.port.tally('sparks', n);
    }
    if (!full) return;
    const n = Math.round(PER * this.scale), B = this.bits;
    for (let k = 0; k < n; k++) {
      const j = this.next, o = j * 13, u = this.r(1, 3.2), tint = k % 5 === 4 ? other : main;
      this.next = (j + 1) % MOST;
      if (!this.from[j]) this.live++;
      this.from[j] = l;
      B[o] = wx + this.r(-0.08, 0.08); B[o + 1] = wy + this.r(-0.05, 0.05); B[o + 2] = wz + this.r(-0.08, 0.08);
      B[o + 3] = cx + (ox + this.r(-0.7, 0.7)) * u; B[o + 4] = this.r(0.5, 2.6); B[o + 5] = cz + (oz + this.r(-0.7, 0.7)) * u;
      B[o + 6] = floor + 0.05; B[o + 7] = this.r(0.03, 0.06); B[o + 8] = 0; B[o + 9] = this.r(-14, 14);
      B[o + 10] = tint[0]; B[o + 11] = tint[1]; B[o + 12] = tint[2];
    }
  }

  forget(l: Lamps) {
    if (!this.live) return;
    for (let j = 0; j < MOST; j++) if (this.from[j] === l) { this.from[j] = null; this.live--; }
  }

  frame(dt: number) {
    if (!this.live) return;
    const parts = (this.parts ??= splinter()), B = this.bits, D = this.d, h = Math.min(dt, 0.05);
    for (let j = 0; j < MOST; j++) {
      if (!this.from[j]) continue;
      const o = j * 13, age = (B[o + 8] += dt);
      if (age > LIFE) { this.from[j] = null; this.live--; continue; }
      const air = B[o + 1] > B[o + 6];
      if (air) {
        B[o + 4] -= 9.8 * h;
        B[o] += B[o + 3] * h; B[o + 1] += B[o + 4] * h; B[o + 2] += B[o + 5] * h;
        if (B[o + 1] <= B[o + 6]) {
          if (B[o + 4] < -2.5) { B[o + 1] = B[o + 6] + 0.001; B[o + 4] *= -0.25; B[o + 3] *= 0.5; B[o + 5] *= 0.5; } else B[o + 1] = B[o + 6];
        }
      }
      const a = B[o + 9] * age;
      turn.setFromEuler(e.set(air ? a : 0, B[o + 9], air ? a * 0.7 : 0));
      D[0] = B[o + 10]; D[1] = B[o + 11]; D[2] = B[o + 12];
      this.stage.put(parts, 1, m4.compose(at.set(B[o], B[o + 1], B[o + 2]), turn, size.setScalar(B[o + 7] * Math.min(1, LIFE - age))), D);
    }
  }
}
