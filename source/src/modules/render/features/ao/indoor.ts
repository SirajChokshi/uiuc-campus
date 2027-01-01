import * as THREE from 'three/webgpu';
import type { FloorInfo } from '../../../interiors/api.ts';
import type { Host } from '../../features.ts';
import { generatedFloor } from '../../interior.ts';
import { T, If, float, vec2, mix, max, min, smoothstep, pow, texture, uf, u2, type N } from '../../tsl.ts';
import { layMap, ROOM, SIDE, TOP, WALL } from './indoor-map.ts';

export const INDOOR = {
  joint: 0.6, high: 0.45,
  broad: 0.3,
  most: 0.3,
  behind: 0.6,
  bounce: 0.7,
};
const PEOPLE = 6;

const v4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

export function generatedHere(h: Pick<Host, 'state' | 'ctx'>): FloorInfo | null {
  const s = h.state, I = h.ctx.services.interiors;
  if (!s.indoors || s.shell || s.open || !I?.inside || I.heroGrade) return null;
  const f = I.floor;
  return f?.survey && generatedFloor(h.ctx.scene) ? f : null;
}

export class IndoorAO {
  readonly on: N = uf(0);
  private tex = new THREE.DataTexture(new Uint8Array(SIDE * SIDE * 4), SIDE, SIDE);
  private map: N;
  private xf = v4();
  private at: N = u2(1, 0);
  private ext: N = u2(1, 1);
  private bodies = Array.from({ length: PEOPLE }, () => new THREE.Vector4(1e6, 0, 1e6, 0));
  private body: N = T.uniformArray(this.bodies, 'vec4').setGroup(T.renderGroup);
  private near: { d: number; p: THREE.Vector3 }[] = [];
  private h: Host;
  private floor: FloorInfo | null = null;
  private items: unknown[] = [];
  private was = false;

  constructor(h: Host) {
    this.h = h;
    this.tex.name = 'ao.indoor';
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.map = texture(this.tex);
  }

  update(k: number) {
    if (this.h.state.indoors) {
      const f = generatedHere(this.h);
      this.was = !!f;
      if (f) {
        if (f !== this.floor || this.moved(f)) this.lay(f);
        this.follow(f.floorY);
      }
    } else if (k <= 0 && this.floor) { this.floor = null; this.items = []; }
    this.on.value = this.was ? k : 0;
  }

  pick(usual: number, mine: number) { return usual + (mine - usual) * this.on.value; }

  private moved(f: FloorInfo) {
    for (let i = 0; i < f.rooms.length; i++) if (f.rooms[i].furniture !== this.items[i]) return true;
    return false;
  }

  private lay(f: FloorInfo) {
    const M = layMap(f.survey!, f.rooms.map((r) => r.height), f.height || 3, this.tex.image.data as Uint8Array);
    this.tex.needsUpdate = true;
    this.xf.value.set(M.ox, M.oz, M.c, M.s);
    this.at.value.set(1 / (M.cell * SIDE), f.floorY);
    this.ext.value.set((M.w - 0.5) / SIDE, (M.h - 0.5) / SIDE);
    this.floor = f; this.items = f.rooms.map((r) => r.furniture);
  }

  private follow(y: number) {
    const cam = this.h.ctx.camera.position, near = this.near;
    near.length = 0;
    for (const o of this.h.ctx.scene.children) {
      if (o.name !== 'character' || !o.visible) continue;
      const p = o.position, d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2;
      if (d < 400 && Math.abs(p.y - y) < 1.5) near.push({ d, p });
    }
    if (near.length > PEOPLE) near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < PEOPLE; i++) { const p = near[i]?.p; if (p) this.bodies[i].set(p.x, p.y, p.z, 1); else this.bodies[i].set(1e6, 0, 1e6, 0); }
  }

  shape(vis: N, o1: N, o2: N, power: N, where: () => [N, N]) {
    If(this.on.greaterThan(0).and(max(o1, o2).greaterThan(0.002)), () => {
      const [w, n] = where();
      const y = w.y.sub(this.at.y).toVar();
      const q = w.xz.add(n.xz.mul(0.3)).sub(this.xf.xy).toVar();
      const l = vec2(q.x.mul(this.xf.z).sub(q.y.mul(this.xf.w)), q.x.mul(this.xf.w).add(q.y.mul(this.xf.z)));
      const M = this.map.sample(l.mul(this.at.x).clamp(vec2(0.5 / SIDE), this.ext)).level(0).toVar();
      const wall = M.x.mul(WALL).toVar(), top = min(M.z.mul(TOP), 2.2).toVar(), H = max(M.w.mul(ROOM), 2.4).toVar();

      const low = smoothstep(1.6, 2.2, y).oneMinus().toVar();
      const face = smoothstep(0.45, 0.75, wall).oneMinus().mul(smoothstep(0.3, 0.6, T.abs(n.y)).oneMinus());
      const held = smoothstep(0.15, 0.7, M.y).mul(smoothstep(top, top.add(0.4), y).oneMinus()).toVar();
      held.assign(max(held, smoothstep(1.0, 1.7, wall).mul(low)));
      If(held.lessThan(0.99).and(low.greaterThan(0)), () => {
        const d2 = float(100).toVar();
        for (let i = 0; i < PEOPLE; i++) { const e = w.xz.sub(this.body.element(i).xz).toVar(); d2.assign(min(d2, T.dot(e, e))); }
        held.assign(max(held, smoothstep(0.2, 0.8, d2).oneMinus().mul(low)));
      });
      held.mulAssign(mix(float(1), INDOOR.behind, face));

      const overhead = max(smoothstep(1.4, min(H, 3.2).sub(0.3), y), smoothstep(0.5, 0.85, n.y.negate()).mul(smoothstep(1.6, 2.1, y)));
      const b = o2.mul(INDOOR.broad).toVar();
      const e = max(o1, b).add(min(o1, b).mul(0.6)).mul(mix(float(INDOOR.joint), INDOOR.high, overhead)).toVar();
      const soft = e.div(e.mul(1 / INDOOR.most).add(1)).mul(1.25);
      const full = min(max(o1, o2).add(min(o1, o2).mul(0.6)), 0.95);
      vis.assign(mix(vis, pow(mix(soft, full, held).oneMinus(), power), this.on));
    });
  }
}
