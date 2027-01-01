import * as THREE from 'three/webgpu';
import type { Stance, StanceWatch } from '../../api.ts';
import type { Model } from '../../authored.ts';
import { between } from '../../crowds/poses.ts';
import { unmirrored } from '../../identity/cabin.ts';
import { kitLevel, type Assembly } from '../../kit/assemble.ts';
import { alone } from '../../kit/outline.ts';
import { ROW } from '../../material.ts';
import { CHEST, HEAD, HIPS, NB, foot, mixRow, shin, toe } from '../../rig.ts';
import type { Member, Roster } from '../../roster.ts';

export interface Sole { x: number; y: number; heel: number; tip: number; half: number }

const POINTS = 11;
const MOST = 12;

export function plainSole(J: ArrayLike<number>): Sole {
  const f = foot(0) * 3, t = toe(0) * 3, len = Math.abs(J[f + 2] - J[t + 2]);
  return { x: (J[f] + J[t]) / 2, y: 0, heel: J[f + 2] + len * 0.5, tip: J[t + 2] - len * 0.55, half: 0.05 };
}

export function fitSole(base: Sole, each: (visit: (x: number, y: number, z: number, bone: number) => void) => void): Sole {
  const pts: number[] = [];
  let low = Infinity;
  each((x, y, z, b) => {
    if (b < 18 || (b - 16) % 4 < 2 || y > 0.12) return;
    pts.push(-Math.abs(x), y, z); if (y < low) low = y;
  });
  if (pts.length < 36) return base;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 1] > low + 0.025) continue;
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 2]); z1 = Math.max(z1, pts[i + 2]);
  }
  const len = z1 - z0, half = (x1 - x0) / 2;
  if (!(len > 0.16 && len < 0.4 && half > 0.025 && half < 0.1)) return base;
  return { x: (x0 + x1) / 2, y: Math.max(-0.02, Math.min(0.03, low)), heel: z1, tip: z0, half };
}

const v = new THREE.Vector3(), q = new THREE.Quaternion(), plain = new THREE.Matrix4(), mixed = new Float32Array(NB * 8);

export interface Body { object: THREE.Object3D; member: Member; hero: boolean; dist: number }
export interface Group { object: THREE.Object3D; each(f: (who: object, m: Member, x: number, y: number, z: number, yaw: number) => void): void }

export class Stances {
  watch: StanceWatch | null = null;
  private R: Roster; private base: Sole; private soles = new WeakMap<Model | Assembly, Sole>();
  private pool: Stance[] = Array.from({ length: MOST }, () => ({ who: {}, hero: false, anim: 'idle', x: 0, y: 0, z: 0, size: 1, half: 0.05, points: new Float32Array(POINTS * 3) }));
  private out: Stance[] = [];
  private pose: Float32Array = mixed; private row = 0; private s = this.pool[0]; private n = 0;
  private M = new THREE.Matrix4(); private c = 1; private k = 0; private size = 1; private ox = 0; private oy = 0; private oz = 0;

  constructor(R: Roster) { this.R = R; this.base = plainSole(R.joints); }

  private sole(m: Model | null, who: Member): Sole {
    if (!m) return this.base;
    const level = m.lods.get(m.far) ?? m.lods.values().next().value, kit = m.kit && level ? kitLevel(level)?.wear(who.kit?.parts) : null, key = kit ?? m;
    let s = this.soles.get(key);
    if (s) return s;
    const pieces = kit ? alone(kit) : level;
    if (!pieces) return this.base;
    s = fitSole(this.base, (visit) => {
      for (const { geometry: g } of pieces) {
        const P = g.attributes.position, B = g.attributes.aBones;
        if (!P?.array || !B?.array) continue;
        for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0.12) visit(P.getX(i), y, P.getZ(i), B.getX(i)); }
      }
    });
    this.soles.set(key, s);
    return s;
  }

  report(bodies: readonly Body[], groups: Iterable<Group>) {
    const W = this.watch!, R = this.R, d = R.data, out = this.out;
    out.length = 0;
    for (const b of bodies) {
      if (out.length >= MOST) break;
      const holder = b.object.children[0], m = b.member, o = m.slot * ROW * 4, e = b.object.matrixWorld.elements;
      if (!holder?.visible || !W.takes(e[12], e[13], e[14])) continue;
      const M = unmirrored(holder.matrixWorld, plain) ?? holder.matrixWorld;
      this.put(b, m, b.hero, R.livePoses, d[o + 4], M, d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 7], e[12], e[13], e[14]);
    }
    for (const g of groups) {
      if (out.length >= MOST || !g.object.parent || !g.object.visible) continue;
      const M = g.object.matrixWorld;
      g.each((who, m, x, y, z, yaw) => {
        if (out.length >= MOST) return;
        v.set(x, y, z).applyMatrix4(M);
        if (!W.takes(v.x, v.y, v.z)) return;
        const a = between(m.anim), an = m.anim;
        mixRow(R.poses, a.rowA, a.rowB, a.mix, mixed, 0);
        this.put(who, m, false, mixed, 0, M, x, y + an.pivot * (1 - an.size), z, yaw, an.size, v.x, v.y, v.z);
      });
    }
    W.posed(out);
  }

  private put(who: object, m: Member, hero: boolean, pose: Float32Array, row: number, M: THREE.Matrix4, x: number, y: number, z: number, yaw: number, size: number, wx: number, wy: number, wz: number) {
    const s = (this.s = this.pool[this.out.length]), J = this.R.joints, S = this.sole(m.model, m), e = M.elements;
    this.out.push(s);
    this.pose = pose; this.row = row * NB * 8; this.M = M; this.c = Math.cos(yaw); this.k = Math.sin(yaw); this.size = size; this.ox = x; this.oy = y; this.oz = z; this.n = 0;
    s.who = who; s.hero = hero; s.anim = m.anim.shown; s.x = wx; s.y = wy; s.z = wz;
    s.size = size * Math.hypot(e[4], e[5], e[6]); s.half = S.half * s.size;
    for (let i = 0; i < 2; i++) {
      const f = foot(i), t = toe(i), sx = i ? -S.x : S.x;
      this.at(f, sx, S.y, S.heel); this.at(f, sx, S.y, J[t * 3 + 2]); this.at(t, sx, S.y, S.tip); this.joint(shin(i));
    }
    this.joint(HIPS); this.joint(CHEST); this.joint(HEAD);
  }
  private joint(b: number) { const J = this.R.joints; this.at(b, J[b * 3], J[b * 3 + 1], J[b * 3 + 2]); }
  private at(b: number, x: number, y: number, z: number) {
    const P = this.pose, o = this.row + b * 8;
    v.set(x, y, z).applyQuaternion(q.fromArray(P, o));
    const px = (v.x + P[o + 4]) * this.size, py = (v.y + P[o + 5]) * this.size, pz = (v.z + P[o + 6]) * this.size;
    v.set(px * this.c + pz * this.k + this.ox, py + this.oy, pz * this.c - px * this.k + this.oz).applyMatrix4(this.M);
    v.toArray(this.s.points, this.n); this.n += 3;
  }
}
