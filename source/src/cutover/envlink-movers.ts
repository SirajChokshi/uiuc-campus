import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { T, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';
import { lendOutdoors } from './inroom-lamps.ts';
import { shadeFactor } from '../modules/render/slim-shade.ts';



const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const ok = (c: Any) => !!c && Number.isFinite(c[0] + c[1] + c[2]);

export class MoverLight {
  private ctx: Ctx;
  private env: Any;
  private link: Any;
  private L: Any;
  private X: Any;
  private base: (s: Any) => void;
  private gain0: number;
  private gain: number;
  private on = false;
  private seen = new Float64Array(32).fill(NaN);
  private lamps: THREE.PointLight[] = [];
  private weight = 1;
  private fill = 1;
  private shadow = 1;
  private lift: N = T.uniform(0).setGroup(T.renderGroup);

  constructor(ctx: Ctx, env: Any, link: Any, C: Any, X: Any, gain: number, capture: (s: Any) => void) {
    const L = C.light;
    this.ctx = ctx; this.env = env; this.link = link; this.L = L; this.X = X; this.gain0 = L.gain; this.gain = gain;
    const O = env.movers.outside, base = (this.base = O.solve);
    O.solve = (s: Any) => { capture(s); if (this.on) this.solve(s); else base(s); };
    const vis = O.sun, lift = this.lift;
    if (vis && L.maps) O.sun = (p: N, n: N) => { const v = T.float(vis(p, n)).toVar(); return shadeFactor(v.add(v.oneMinus().mul(lift))); };
    const hdr = C.hdr.bind(C);
    C.hdr = (h: Any) => {
      hdr(h);
      if (!this.on || this.shadow === 1 || !C.on || C.indoors?.active || !C.U[67]) return;
      C.U[67] *= this.shadow;
      C.dev.queue.writeBuffer(C.buf, 256, C.U, 64, 4);
    };
    const follow = L.follow.bind(L);
    L.follow = (enc: GPUCommandEncoder, x: number, y: number, z: number) => {
      if (!this.on) { follow(enc, x, y, z); return; }
      const was = L.tune.fill;
      L.tune.fill = was * this.fill;
      try { follow(enc, x, y, z); } finally { L.tune.fill = was; }
      L.gridAt.value.w = this.weight;
    };
  }

  apply() {
    const link = this.link, M = link.movers, { U, AT } = this.X;
    if (!link.active) {
      if (!this.on) return;
      this.on = false; this.L.gain = this.gain0; link.gain = this.gain;
      this.seen.fill(NaN); this.L.age = 1e9; this.shadow = 1; this.lift.value = 0;
      for (const l of this.lamps) l.removeFromParent();
      this.env.relight();
      return;
    }
    this.on = true;
    const g = num(M.gain, this.gain);
    this.L.gain = link.gain = g > 0 ? g : this.gain;
    this.fill = Math.max(0, num(M.fill, 1));
    this.weight = Math.min(1, Math.max(0, num(M.grid, 1)));
    this.shadow = Math.min(1, Math.max(0, num(M.shadow, 1))); this.lift.value = 1 - this.shadow;
    this.i = 0; this.moved = false;
    const own = ok(M.ambient);
    this.see3(ok(M.dir) ? M.dir : this.X.L.sun, 0);
    if (ok(M.light)) this.see3(M.light, 0); else this.see3(U, AT.light);
    if (own) this.see3(M.ambient, 0); else this.see3(U, AT.amb);
    this.see3(ok(M.fog) ? M.fog : this.X.L.fog, 0);
    this.see(this.L.gain); this.see(num(M.shadow, 1)); this.see(num(M.fogDensity, 0.00015)); this.see(this.weight < 1 ? 1 : 0); this.see(own ? 1 : 0);
    if (this.moved) this.env.relight();
    this.shine(M.lamps);
  }

  private i = 0;
  private moved = false;
  private see(v: number) {
    const was = this.seen[this.i];
    if (!(Math.abs(was - v) <= 1e-3 * Math.max(1e-2, Math.abs(v)))) { this.seen[this.i] = v; this.moved = true; }
    this.i++;
  }
  private see3(c: ArrayLike<number>, at: number) { this.see(c[at]); this.see(c[at + 1]); this.see(c[at + 2]); }

  private solve(s: Any) {
    const M = this.link.movers, { U, AT } = this.X, env = this.env, E = env.uniforms, g = this.L.gain;
    const sun = env.host.sun, D: THREE.DirectionalLight = sun.light;
    const dir = ok(M.dir) ? M.dir : this.X.L.sun, light = ok(M.light) ? M.light : [U[AT.light], U[AT.light + 1], U[AT.light + 2]];
    const amb = ok(M.ambient) ? M.ambient : [U[AT.amb], U[AT.amb + 1], U[AT.amb + 2]];
    const k = this.L.tune.sun / g, c = [Math.max(0, light[0] * k), Math.max(0, light[1] * k), Math.max(0, light[2] * k)], top = Math.max(c[0], c[1], c[2]);
    if (top > 1e-6) D.color.setRGB(c[0] / top, c[1] / top, c[2] / top);
    D.intensity = top > 1e-6 ? top : 0;
    D.position.set(dir[0], dir[1], dir[2]).normalize();
    s.keyDir.copy(D.position); s.direct = c;
    sun.strength.value = this.shadow;
    E.lightColor.value.set(c[0], c[1], c[2]);
    E.sunDirection.value.copy(D.position);
    if (!this.L.grid || this.weight < 1 || ok(M.ambient)) {
      s.ambient = (lum(amb) / g) * 0.7 * this.L.tune.fill;
      const a = lum(amb) || 1;
      E.ambientColor.value.set(amb[0] / a, amb[1] / a, amb[2] / a).multiplyScalar(s.ambient);
    }
    const f = env.movers.fog, F = ok(M.fog) ? M.fog : this.X.L.fog;
    f.color.value.set(F[0] / g, F[1] / g, F[2] / g);
    f.density.value = Math.max(0, num(M.fogDensity, 0.00015));
  }

  private shine(list: Any[] | undefined) {
    const n = Math.min(4, list?.length ?? 0);
    for (let i = 0; i < Math.max(n, this.lamps.length); i++) {
      const a = i < n ? list![i] : null;
      let l = this.lamps[i];
      if (!a || !ok(a.pos) || !ok(a.color)) { l?.removeFromParent(); continue; }
      if (!l) lendOutdoors((l = this.lamps[i] = new THREE.PointLight(0xffffff, 0, 10, 2)));
      const top = Math.max(a.color[0], a.color[1], a.color[2], 1e-6);
      l.color.setRGB(a.color[0] / top, a.color[1] / top, a.color[2] / top);
      l.intensity = top / this.L.gain; l.distance = num(a.range, 10); l.decay = num(a.decay, 2);
      l.position.set(a.pos[0], a.pos[1], a.pos[2]);
      if (!l.parent) this.ctx.scene.add(l);
    }
  }
}
