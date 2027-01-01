import * as THREE from 'three/webgpu';
import { T, float, vec3, type N } from '../modules/render/tsl.ts';
import { chrome, chromeAsked, chromeTune, followSun } from '../modules/vehicles/r-carchrome.ts';
import { paint2, tune } from '../modules/vehicles/r-daycar-paint2.ts';
import { cut, type Any } from './api.ts';
import { CELLS } from './compose-wgsl.ts';



const shared = (v: Any): N => T.uniform(v).setGroup(T.renderGroup);

export function lightCars(grid: THREE.Texture, at: N, X: Any, gain: number) {
  const ctx = cut.ctx;
  if (!ctx || ctx.config.params.get('daycar-paint2') === '0') return;
  const q = ctx.config.params, eq = new URLSearchParams(q.get('eng') ?? '');
  paint2.low = q.get('tier') === 'low' || q.get('daycar-paint2') === 'low' || eq?.get('tier') === 'low';
  paint2.ab = q.get('daycar-paint2') === 'ab';
  if (paint2.ab) for (const k of ['dd', 'ds', 'id', 'is', 'cd', 'ci']) paint2.probe[k] = shared(1);
  const sky: number[] = X.shared?.gi?.openSky ?? Array.from(X.U.slice(X.AT.amb, X.AT.amb + 3)).map((v: Any) => v * Math.PI);
  const open = shared(new THREE.Vector3(sky[0], sky[1], sky[2]).multiplyScalar(1 / (Math.PI * gain)));
  const tex = T.texture(grid);
  paint2.around = {
    open, weight: at.w,
    read(p, d) {
      const st = p.xz.sub(at.xy).mul(at.z).clamp(0.5 / CELLS, 1 - 0.5 / CELLS).toVar();
      const face = (k: N): N => tex.sample(T.vec2(st.x.add(k).div(6), st.y)).level(float(0));
      const side = (v: N, k: number): N => v.greaterThanEqual(0).select(float(k), float(k + 1));
      const w = d.mul(d).toVar();
      if (d.isConstNode) return face(float(d.value.y > 0 ? 2 : 3));
      return face(side(d.x, 0)).mul(w.x).add(face(side(d.z, 4)).mul(w.z));
    },
  };
  chrome.on.value = chromeAsked(q) ? 1 : 0;
  chrome.sky.onRenderUpdate(() => { const env = ctx.services.env; followSun(env?.sunDirection, env?.sunThrough); });
  (globalThis as Any).__carchrome = {
    get on() { return chrome.on.value > 0; },
    get sky() { return chrome.sky.value.toArray(); },
    set on(v: boolean) { chrome.on.value = v ? 1 : 0; },
    tune: (o: Record<string, number>) => { for (const k in o) chromeTune[k].value = o[k]; },
    get: () => Object.fromEntries(Object.entries(chromeTune).map(([k, u]) => [k, u.value])),
  };
  (globalThis as Any).__paint2 = {
    set on(v: boolean) { paint2.on.value = v ? 1 : 0; },
    tune: (o: Record<string, number>) => { for (const k in o) (tune[k] ?? paint2.probe[k]).value = o[k]; },
    get: () => Object.fromEntries(Object.entries(tune).map(([k, u]) => [k, u.value])),
  };
}
