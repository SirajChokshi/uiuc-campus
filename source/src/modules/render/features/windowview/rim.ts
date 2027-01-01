import * as THREE from 'three/webgpu';
import type { WindowView } from '../../api.ts';
import type { Graph } from '../../features.ts';
import { T, If, clamp, max, smoothstep, texture, vec2, vec3, type N } from '../../tsl.ts';
import { DEPTH, paintingSigned, RIM } from './edge.ts';
import { frameOf, REACH, SIZE } from './model.ts';

const TILE = SIZE * SIZE * 4;
const INSET = 0.5 / SIZE;

export function rim() {
  const both = new Uint8Array(TILE * 2), tex = new THREE.DataTexture(both, SIZE, SIZE * 2);
  const node: N = texture(tex), cache = new WeakMap<WindowView, Uint8Array>();
  const half = (at: N, k: number): N => node.sample(vec2(at.x, clamp(at.y, INSET, 1 - INSET).add(k).mul(0.5)));
  const u = (x: number, y: number, z: number, w: number): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
  const frame = u(0, 0, 1, 1), low = u(1e5, 1e5, 1e5, 0), high = u(-1e5, -1e5, -1e5, 0);

  const begun = new WeakMap<WindowView, Generator<void, Uint8Array>>();
  function* painting(v: WindowView) {
    const spans = [v, ...(v.near ?? [])].slice(0, 3), b = frameOf(spans.flatMap((s) => s.rooms)), made = new Uint8Array(TILE);
    for (let i = 0; i < spans.length; i++) yield* paintingSigned(made, b, spans[i].rooms, i);
    if (!cache.has(v)) cache.set(v, made);
    return cache.get(v)!;
  }

  return {
    ahead(v: WindowView) {
      if (cache.has(v)) return false;
      let it = begun.get(v);
      if (!it) begun.set(v, (it = painting(v)));
      const end = performance.now() + 3;
      do if (it.next().done) { begun.delete(v); break; } while (performance.now() < end);
      return true;
    },
    tex,
    data: both.subarray(0, TILE),
    mask: { sample: (at: N) => half(at, 0) },
    load(v: WindowView) {
      const spans = [v, ...(v.near ?? [])].slice(0, 3), b = frameOf(spans.flatMap((s) => s.rooms));
      let d = cache.get(v);
      if (!d) { const it = begun.get(v) ?? painting(v); for (;;) { const r = it.next(); if (r.done) { d = r.value; break; } } }
      both.set(d, TILE); tex.needsUpdate = true;
      frame.value.set(b.minX, b.minZ, 1 / (b.maxX - b.minX), 1 / (b.maxZ - b.minZ));
      const y = (i: number, k: 'bottom' | 'top') => (spans[i] ? spans[i][k] + (k === 'bottom' ? -0.3 : 0.3) : k === 'bottom' ? 1e5 : -1e5);
      low.value.set(y(0, 'bottom'), y(1, 'bottom'), y(2, 'bottom'), 0); high.value.set(y(0, 'top'), y(1, 'top'), y(2, 'top'), 0);
    },
    widen(g: Graph, st: N, out: N) {
      const G = g.buf.indirect;
      if (!G) return out;
      If(out.lessThan(1), () => {
        const a = G.sample(st).a.toVar();
        If(a.greaterThan(0.75).or(a.greaterThan(0.02).and(a.lessThan(0.25))), () => {
          const p = g.S.world(g.S.pos(st, g.S.dist(st))).toVar();
          const band = T.step(low.xyz, vec3(p.y)).mul(T.step(vec3(p.y), high.xyz));
          const m = half(p.xz.sub(frame.xy).mul(frame.zw), 1).level(0).rgb.mul(band).toVar();
          out.assign(max(out, smoothstep(RIM[0], RIM[1], max(m.x, max(m.y, m.z)).mul(-(REACH + DEPTH)).add(REACH))));
        });
      });
      return out;
    },
  };
}
