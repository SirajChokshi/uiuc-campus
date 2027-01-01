import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { LateAtlas } from '../../../hillclimb/mem-home.ts';
import { texelDir, type Soft } from './bake.ts';

export type N = any;
const T: N = TSL;
const { If, Loop, float, int, vec2, vec3, ivec2, mix, max, min, abs, floor, fract, saturate, smoothstep, dot, step, select } = T;

export const MAPS = 12, LAMPS = 20;
const ROWS = 2;
const DEEPEST = 0.85;
const PRESENCE = 2.6;

export interface Lit { x: number; y: number; z: number; range: number; power: number; knee: number; map: number; weight: number }

export class ShadowLayer {
  readonly n: number;
  private data: Uint16Array;
  private late: LateAtlas | null = null;
  private tex: THREE.DataTexture;
  private rows = Array.from({ length: LAMPS * ROWS }, () => new THREE.Vector4());
  private table: N = T.uniformArray(this.rows, 'vec4');
  private count: N = T.uniform(0, 'int');
  private lo: N = T.uniform(new THREE.Vector3());
  private hi: N = T.uniform(new THREE.Vector3());
  readonly moon: N = T.uniform(new THREE.Vector4());
  readonly fill: N = T.uniform(new THREE.Vector4());

  constructor(n: number, renderer?: unknown) {
    this.n = n;
    const late = LateAtlas.can(renderer), w = late ? 1 : n * 6, h = late ? 1 : n * MAPS;
    this.data = new Uint16Array(w * h * 4);
    this.tex = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false; this.tex.name = 'homes.lampShadows'; this.tex.needsUpdate = true;
    if (late) this.late = LateAtlas.over(renderer, this.tex, n * 6, n * MAPS, n);
  }

  store(s: number, soft: Soft, range: number, gain?: (x: number, y: number, z: number) => number) {
    const n = this.n, W = n * 6, h = THREE.DataUtils.toHalfFloat, d = [0, 0, 0], at = this.late ? 0 : s * n * W * 4;
    const data = !this.late ? this.data : gain ? soft.texels.slice() : soft.texels;
    if (!this.late) data.set(soft.texels, at);
    if (gain) {
      const G = 16, grid = new Float32Array(G * G), r = Math.min(range * 0.6, 2.5);
      for (let f = 0; f < 6; f++) {
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
          texelDir(f, i, j, G, d);
          const v = gain(d[0] * r, d[1] * r, d[2] * r);
          grid[j * G + i] = Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : 1;
        }
        for (let j = 0; j < n; j++) {
          const gy = Math.min(G - 1, Math.max(0, ((j + 0.5) / n) * G - 0.5)), y0 = Math.floor(gy), y1 = Math.min(G - 1, y0 + 1), ty = gy - y0;
          for (let i = 0; i < n; i++) {
            const gx = Math.min(G - 1, Math.max(0, ((i + 0.5) / n) * G - 0.5)), x0 = Math.floor(gx), x1 = Math.min(G - 1, x0 + 1), tx = gx - x0;
            const top = grid[y0 * G + x0] * (1 - tx) + grid[y0 * G + x1] * tx, bot = grid[y1 * G + x0] * (1 - tx) + grid[y1 * G + x1] * tx, k = top * (1 - ty) + bot * ty;
            const o = at + (j * W + f * n + i) * 4 + 3;
            data[o] = h(data[o] & 0x8000 ? -1 - k : k);
          }
        }
      }
    }
    if (this.late) this.late.put(s * n, data);
    else this.tex.needsUpdate = true;
  }

  show(list: Lit[], m: number) {
    this.count.value = m;
    if (!m) return;
    const lo = this.lo.value as THREE.Vector3, hi = this.hi.value as THREE.Vector3;
    lo.setScalar(Infinity); hi.setScalar(-Infinity);
    for (let i = 0; i < m; i++) {
      const l = list[i];
      this.rows[i * ROWS].set(l.x, l.y, l.z, l.range);
      this.rows[i * ROWS + 1].set(l.power, l.map, l.weight, l.knee);
      if (l.map < 0) continue;
      lo.x = Math.min(lo.x, l.x - l.range); lo.y = Math.min(lo.y, l.y - l.range); lo.z = Math.min(lo.z, l.z - l.range);
      hi.x = Math.max(hi.x, l.x + l.range); hi.y = Math.max(hi.y, l.y + l.range); hi.z = Math.max(hi.z, l.z + l.range);
    }
  }

  private locate(v: N): { f: N; st: N } {
    const a = abs(v).toVar();
    const onX = a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)).toVar(), onY = a.y.greaterThanEqual(a.z).toVar();
    const sx = select(v.x.greaterThan(0), float(1), float(-1)), sy = select(v.y.greaterThan(0), float(1), float(-1)), sz = select(v.z.greaterThan(0), float(1), float(-1));
    const fx = vec3(select(v.x.greaterThan(0), float(0), float(1)), v.z.negate().mul(sx).div(max(a.x, 1e-5)), v.y.div(max(a.x, 1e-5)));
    const fy = vec3(select(v.y.greaterThan(0), float(2), float(3)), v.x.div(max(a.y, 1e-5)), v.z.mul(sy).div(max(a.y, 1e-5)));
    const fz = vec3(select(v.z.greaterThan(0), float(4), float(5)), v.x.mul(sz).div(max(a.z, 1e-5)), v.y.div(max(a.z, 1e-5)));
    const r = select(onX, fx, select(onY, fy, fz)).toVar();
    return { f: r.x, st: r.yz.mul(0.5).add(0.5).mul(this.n).toVar() };
  }

  private tap(base: N, c: N): N { return T.textureLoad(this.tex, ivec2(base.add(c.clamp(0, this.n - 1)))); }

  shade(res: N, g: N) {
    const S = g.S, nb = g.buf.normal, ib = g.buf.indirect;
    If(this.count.greaterThan(int(0)), () => {
      const st = S.snap(T.uv()).toVar(), dist = S.dist(st).toVar();
      If(dist.lessThan(70), () => {
        const vp = S.pos(st, dist).toVar(), P = S.world(vp).toVar();
        If(P.x.greaterThan(this.lo.x).and(P.x.lessThan(this.hi.x)).and(P.z.greaterThan(this.lo.z)).and(P.z.lessThan(this.hi.z)).and(P.y.greaterThan(this.lo.y)).and(P.y.lessThan(this.hi.y)), () => {
          const ind = ib ? ib.sample(st).toVar() : T.vec4(0);
          If(ind.a.lessThan(0.25).or(ind.a.greaterThan(0.75)), () => {
            const known = step(0.75, ind.a).toVar();
            const nrm = vec3(0, 1, 0).toVar();
            if (nb) If(known.greaterThan(0.5), () => { nrm.assign(S.dir(nb.sample(st).xyz)); }).Else(() => { nrm.assign(S.dir(S.normal(st, vp))); });
            else nrm.assign(S.dir(S.normal(st, vp)));
            const total = float(0).toVar(), lost = float(0).toVar(), glow = float(0).toVar();
            Loop({ start: int(0), end: this.count, type: 'int', condition: '<', name: 'hl' }, ({ hl }: N) => {
              const at = hl.mul(int(ROWS)).toVar(), A = this.table.element(at).toVar();
              const v = P.sub(A.xyz).toVar(), d2 = dot(v, v).toVar();
              If(d2.lessThan(A.w.mul(A.w)), () => {
                const B = this.table.element(at.add(int(1))).toVar();
                const d = T.sqrt(max(d2, 1e-4)).toVar(), L = v.div(d).toVar();
                const facing = dot(nrm, L).negate().toVar();
                const q = d.div(A.w), w = saturate(q.mul(q).mul(q).mul(q).oneMinus()).toVar();
                const under = max(B.w.sub(d2), 0).toVar();
                const e = w.mul(w).div(max(d2.add(under.mul(under).div(max(B.w.mul(2), 0.01))), 0.6)).mul(B.x).mul(saturate(facing)).toVar();
                If(B.y.greaterThanEqual(0).and(e.greaterThan(0.002)), () => {
                  const off = d.mul(2.5 / this.n).add(0.025).toVar();
                  const u = v.add(nrm.mul(off)).toVar(), du = T.length(u).sub(0.02).toVar();
                  const { f, st: c } = this.locate(u);
                  const base = vec2(f.mul(this.n), B.y.mul(this.n)).toVar();
                  const c0 = c.sub(0.5).toVar(), i0 = floor(c0).toVar(), t = fract(c0).toVar();
                  const a00 = this.tap(base, i0).toVar(), a10 = this.tap(base, i0.add(vec2(1, 0))).toVar(), a01 = this.tap(base, i0.add(vec2(0, 1))).toVar(), a11 = this.tap(base, i0.add(vec2(1, 1))).toVar();
                  const hid = (s: N): N => mix(step(s.y, du), step(s.x, du), s.z);
                  const occ = mix(mix(hid(a00), hid(a10), t.x), mix(hid(a01), hid(a11), t.x), t.y);
                  const lit = step(a00.w, -0.5).toVar();
                  e.mulAssign(mix(a00.w, a00.w.negate().sub(1), lit).mul(PRESENCE));
                  lost.addAssign(e.mul(occ).mul(B.z));
                  glow.assign(max(glow, lit.mul(step(abs(a00.y.sub(d)), 0.4))));
                });
                total.addAssign(e);
              });
            });
            If(lost.greaterThan(0.001), () => {
              const rest = this.fill.x.add(this.moon.w.mul(saturate(dot(nrm, this.moon.xyz))));
              const lum = T.luminance(res).toVar(), most = total.mul(1 / PRESENCE).add(rest).mul(1 / Math.PI).toVar();
              const spare = max(glow, known.oneMinus().mul(smoothstep(most.mul(1.5), most.mul(3), lum)));
              const take = min(lost.div(total.add(rest)), DEEPEST).mul(this.fill.y).mul(spare.oneMinus()).mul(smoothstep(50, 70, dist).oneMinus()).toVar();
              res.mulAssign(vec3(1, 0.97, 0.9).mul(take).oneMinus());
            });
          });
        });
      });
    });
  }
}
