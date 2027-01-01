
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Soup } from '../realism/planting-soil.ts';
import type { N } from '../shading.ts';
import { isWeathered } from './bed-soil.ts';

const { Fn, If, float, vec2, vec3, mix, max, min, sqrt, abs, fract, floor, sin, cos, dot, length, smoothstep, normalize, attribute, uv, dFdx, dFdy, cameraViewMatrix, vec4, materialColor, materialNormal, materialAO } = TSL as N;
const PITCH = 0.06, FLAKE = 0.4;

const h2 = (p: N): N => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))); const b = a.add(dot(a, a.yzx.add(33.33))); return fract(b.xx.add(b.yz).mul(b.zy)); };

export function markChips(g: THREE.BufferGeometry, placed: Soup[]) {
  const n = g.attributes.position.count, mark = new Float32Array(n);
  let at = n - placed.reduce((s, p) => s + p.pos.length / 3, 0);
  for (const p of placed) { const m = p.pos.length / 3; mark.fill(isWeathered(p) ? 2 : 1, at, at + m); at += m; }
  g.setAttribute('chips', new THREE.BufferAttribute(mark, 1));
  return g;
}

export function chipMulch<M extends THREE.Material>(mat: M): M {
  const m = mat as N, src: N = m.colorNode ?? materialColor, nrm: N = m.normalNode ?? materialNormal, occ: N = m.aoNode ?? materialAO;
  const tilt = vec2(0).toVar('chipTilt'), shade = float(1).toVar('chipShade');
  m.colorNode = Fn(() => {
    const mark = attribute('chips', 'float'), placed = min(mark, 1).toVar(), old = smoothstep(1.2, 1.8, mark).toVar();
    const raw = vec3(src).toVar(), grey = dot(raw, vec3(0.3, 0.59, 0.11));
    const base = mix(raw, vec3(grey).mul(vec3(1.08, 1, 0.88)), old.mul(0.65)).toVar(), p = uv().div(PITCH).toVar();
    const px = sqrt(length(dFdx(p)).mul(length(dFdy(p)))).toVar();
    const near = smoothstep(0.75, 0.3, px).mul(placed).toVar(), far = smoothstep(2.6, 1.2, px).mul(placed).toVar();
    const out = base.toVar();
    tilt.assign(vec2(0)); shade.assign(1);
    const layer = (layers: number[][], seen: N, fine: boolean) => {
      const top = float(0).toVar(), id = vec2(0.5).toVar(), at = vec2(0).toVar(), ax = vec2(1, 0).toVar(), edge = float(1).toVar();
      for (const [k0, lift, salt] of layers) {
        const g = p.mul(k0).toVar(), i = floor(g).toVar(), f = fract(g).toVar();
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
          const c = vec2(x, y), h = h2(i.add(c).add(salt)).toVar(), o = f.sub(c.add(h.mul(0.8)).add(0.1)).toVar();
          const an = h.x.mul(37), d = vec2(cos(an), sin(an)).toVar(), q = vec2(dot(o, d), dot(o, vec2(d.y.negate(), d.x))).toVar();
          const L = fract(h.y.mul(7.3)).mul(0.45).add(fine ? 0.5 : 0.6), W = fract(h.x.mul(5.9)).mul(0.24).add(fine ? 0.2 : 0.32);
          const e = vec2(q.x.div(L), q.y.div(W)).toVar();
          const taper = e.x.mul(fract(h.y.mul(3.1)).sub(0.5)).mul(0.8);
          const k = max(abs(e.x.add(e.y.mul(h.y.sub(0.5)))), abs(e.y).add(taper).add(e.x.mul(e.x).mul(0.3))).toVar();
          const z = fract(h.x.add(h.y).mul(11.7)).mul(0.6).add(0.15 + lift).add(e.x.mul(0.12)).toVar();
          If(k.lessThan(1).and(z.greaterThan(top)), () => { top.assign(z); id.assign(h); at.assign(e); ax.assign(d); edge.assign(k); });
        }
      }
      const on = smoothstep(0, 0.05, top).toVar(), rim = smoothstep(1, fine ? 0.8 : 0.6, edge);
      const grain = fine ? sin(at.y.mul(13).add(id.x.mul(40)).add(at.x.mul(1.5))).mul(0.1).add(1) : float(1);
      const hue = mix(mix(vec3(1.08, 0.97, 0.9), vec3(0.96, 1.02, 1.08), fract(id.x.mul(17.3))), mix(vec3(1.25, 0.95, 0.75), vec3(0.95, 1.02, 1.1), fract(id.x.mul(17.3))), old);
      const v = fract(id.y.mul(23.1)), tone = hue.mul(v.mul(fine ? 0.8 : 1.0).add(fine ? 0.65 : 0.6)).mul(top.mul(0.8).add(fine ? 0.6 : 0.75));
      const chip = mix(vec3(fine ? 0.45 : 0.55), tone.mul(grain).mul(rim.mul(0.3).add(0.7)), on);
      out.assign(out.mul(mix(vec3(1), chip, seen)));
      const lean = ax.mul(id.y.sub(0.5).mul(0.9)).add(vec2(ax.y.negate(), ax.x).mul(at.y.mul(0.35).add(id.x.sub(0.5).mul(0.6))));
      tilt.addAssign(lean.mul(on).mul(seen));
      shade.mulAssign(mix(float(1), mix(float(0.5), top.mul(0.4).add(fine ? 0.65 : 0.75), on), seen));
    };
    const mid = far.sub(near).max(0).toVar();
    If(mid.greaterThan(0.01), () => layer([[FLAKE, 0, 74000]], mid, false));
    If(near.greaterThan(0.01), () => layer([[1, 0.25, 65536], [1.7, 0, 70000]], near, true));
    return out;
  })();
  m.normalNode = normalize(vec3(nrm).add(cameraViewMatrix.mul(vec4(tilt.x, 0, tilt.y, 0)).xyz));
  m.aoNode = float(occ).mul(shade);
  m.needsUpdate = true;
  return mat;
}
