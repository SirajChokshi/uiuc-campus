import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import type { Textures } from '../textures.ts';
import { lapCourses } from './mf-palette-lap.ts';
import { levelledSlice } from './mf-palette-level.ts';
import { fixesOf } from '../slim/blocks.ts';
import type { Pool } from './pack.ts';

const T: N = TSL;
const { If, float, int, vec3, vec4, mix, max, min, length, texture } = T;

export interface Binder { rows: THREE.Vector4[]; bind(tier: number, t: THREE.Texture | null): void }
interface Bound { base: number; rows: N; nodes: N[] }

const bound = new WeakMap<THREE.Texture, Bound>();

export function tileArray(size: number, layers: number, aniso: number) {
  const t = new THREE.DataArrayTexture(new Uint8Array(4), size, size, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.name = `buildings.near${size}`; t.needsUpdate = true;
  return t;
}

export function bindTiles(albedo: THREE.Texture, slices: number, base: number, tiers: number, pooled = -1, pool?: Pool): Binder {
  const idle = tileArray(1, 1, 1);
  idle.generateMipmaps = false; idle.minFilter = THREE.LinearFilter;
  const rows = Array.from({ length: slices }, () => new THREE.Vector4());
  const nodes = Array.from({ length: tiers }, (_, i) => { if (pool && i === pooled) return pool.node; const n = texture(idle); n.mergeable = false; return n; });
  bound.set(albedo, { base, rows: T.uniformArray(rows, 'vec4').setGroup(T.renderGroup), nodes });
  return { rows, bind: (i, t) => { if (nodes[i] !== pool?.node) nodes[i].value = t ?? idle; } };
}

export function wallSampler(tex: Textures, slice: N, g0: N, g1: N) {
  const at = tex.info && levelledSlice(tex.info.data), s = sampled(tex, slice, g0, g1);
  if (!at) return s;
  const laps = lapCourses(slice.equal(int(at.slice)));
  return { sharp: s.sharp, base: s.base, albedo: (uv: N): N => laps.albedo(s.albedo(uv)), detail: (uv: N): N => laps.detail(s.detail(uv)) };
}

function sampled(tex: Textures, slice: N, g0: N, g1: N) {
  const plain = (t: THREE.Texture, d: N) => (uv: N): N => texture(t, uv).depth(d).grad(g0, g1);
  const B = bound.get(tex.surfaces), mend = fixesOf(tex.surfaces)?.slice(slice, g0, g1);
  let A = plain(tex.surfaces, slice), D = plain(tex.detail, tex.shift ? slice.add(int(tex.shift)).toVar() : slice);
  if (mend) { const a = A, d = D; A = (uv) => mend.albedo(a(uv).toVar(), uv); D = (uv) => mend.detail(d(uv).toVar(), uv); }
  const base = mend ? A : undefined;
  if (!B) return { albedo: A, detail: D, base, sharp: undefined as N };

  const row = B.rows.element(slice).toVar();
  const foot = min(length(g0), length(g1)).mul(B.base);
  const k = row.z.mul(float(1).sub(T.smoothstep(1, 1.75, foot))).toVar();
  const layer = int(row.y.add(0.5)).toVar();
  const seen = new Map<N, N>();
  const fetch = (uv: N): N => {
    const had = seen.get(uv);
    if (had) return had;
    const v = vec4(0, 0.5, 0.5, 1).toVar(), read = (i: number) => { v.assign(B.nodes[i].sample(uv).depth(layer).grad(g0, g1)); };
    If(k.greaterThan(0.002), () => { if (B.nodes.length > 1) If(row.x.lessThan(0.5), () => read(0)).Else(() => read(1)); else read(0); });
    seen.set(uv, v);
    return v;
  };
  return {
    sharp: k as N,
    base,
    albedo(uv: N): N {
      const hi = fetch(uv), a = A(uv).toVar();
      If(k.greaterThan(0.002), () => {
        const tint = a.rgb.div(max(a.g, 0.08)).clamp(0.4, 2);
        a.assign(vec4(mix(a.rgb, max(a.rgb.add(tint.mul(hi.r.sub(a.g))), vec3(0)), k), mix(a.a, hi.a, k)));
      });
      return a;
    },
    detail(uv: N): N {
      const hi = fetch(uv), d = D(uv).toVar();
      If(k.greaterThan(0.002), () => { d.assign(vec4(mix(d.rg, hi.gb, k), d.ba)); });
      return d;
    },
  };
}
