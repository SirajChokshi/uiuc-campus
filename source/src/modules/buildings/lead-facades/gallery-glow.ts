
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { pt2 } from '../mesh.ts';
import type { Model } from '../model.ts';
import { sconcesOf, type Sconce } from './gallery-lights.ts';

const T: N = TSL;
const { If, float, vec2, vec3, dot, max, saturate, smoothstep }: N = TSL;

const DECKS = 4, LAMPS = 8, ROWS = 5;
const NEAR = 90, FAR = 120;
const NONE = 1e4;

const table = Array.from({ length: DECKS * ROWS }, () => new THREE.Vector4());
const lit: N = T.uniform(0).setGroup(T.renderGroup);
const rows: N = T.uniformArray(table, 'vec4').setGroup(T.renderGroup);

export function glowGalleries(P: N, Ng: N, col: N, emis: N, on: N) {
  If(lit.greaterThan(0.5).and(on.greaterThan(0.01)), () => {
    const sum = float(0).toVar();
    for (let i = 0; i < DECKS; i++) {
      const R = (k: number) => rows.element(i * ROWS + k);
      const A = R(0), B = R(1), C = R(2);
      const rel = P.xz.sub(A.xy).toVar(), t = A.zw, n = vec2(t.y.negate(), t.x).mul(C.z);
      const s = dot(rel, t).toVar(), o = dot(rel, n).toVar(), h = P.y.sub(B.z).toVar();
      If(s.greaterThan(-0.05).and(s.lessThan(B.x.add(0.05))).and(o.greaterThan(-0.3)).and(o.lessThan(B.y)).and(h.greaterThan(-0.02)).and(h.lessThan(B.w)), () => {
        const face = vec3(dot(Ng.xz, t), Ng.y, dot(Ng.xz, n)).toVar(), up = C.x.sub(h).toVar(), out = float(0.7).sub(o).toVar(), rest = up.mul(up).add(out.mul(out)).toVar();
        const here = float(0).toVar();
        for (let k = 0; k < LAMPS; k++) {
          const x = R(3 + (k >> 2))['xyzw'[k & 3]].sub(s).toVar(), r = x.mul(x).add(rest).sqrt().toVar();
          const wrap = saturate(dot(face, vec3(x, up, out)).div(max(r, 0.01)).mul(0.6).add(0.4)), fall = saturate(r.div(3.8).oneMinus());
          here.addAssign(fall.mul(fall).mul(wrap));
        }
        sum.assign(max(sum, here.min(1).mul(C.y).mul(smoothstep(B.y, B.y.sub(0.8), o))));
      });
    }
    emis.addAssign(max(col, vec3(0.05)).mul(vec3(1, 0.62, 0.3)).mul(sum).mul(on).mul(1.1));
  });
}

interface Lit { x: number; z: number; data: number[] }
const known = new Set<Lit>();
let wait = 0;

export function lightGalleries(m: Model): (() => void) | undefined {
  const all = sconcesOf(m);
  if (!all.length) return;
  const by = new Map<Sconce['b'], Sconce[]>();
  for (const k of all) (by.get(k.b) ?? by.set(k.b, []).get(k.b)!).push(k);
  const mine: Lit[] = [];
  for (const [b, list] of by) {
    const e = list[0].e, [ox, oz] = pt2(e, b.s0), [x, z] = pt2(e, (b.s0 + b.s1) / 2, 1), floor = b.y + 0.06;
    const roof = b.access?.kind === 'gallery' ? b.access.roof : undefined, ceil = roof ? roof.y + 0.02 : b.y + b.h - 0.12;
    const at = list.map((k) => k.s - b.s0).sort((p, q) => p - q), step = Math.max(1, at.length / LAMPS);
    const lamps = Array.from({ length: LAMPS }, (_, i) => at[Math.floor(i * step)] ?? NONE);
    const high = list.reduce((t, k) => t + k.y, 0) / list.length + 0.15 - floor;
    mine.push({ x, z, data: [ox, oz, e.tx, e.tz, b.s1 - b.s0, b.depth + 1.4, floor, ceil - floor, high, 0, e.tx * e.nz - e.tz * e.nx < 0 ? -1 : 1, 0, ...lamps] });
  }
  for (const l of mine) known.add(l);
  wait = 0;
  return () => { for (const l of mine) known.delete(l); wait = 0; };
}

export function wakeGalleries(dt: number, x: number, z: number, night: number) {
  if (!known.size || night < 0.1) { lit.value = 0; return; }
  if ((wait -= dt) > 0) return;
  wait = 0.25;
  const near = [...known].map((l) => ({ l, d: Math.hypot(l.x - x, l.z - z) })).filter((k) => k.d < FAR).sort((p, q) => p.d - q.d).slice(0, DECKS);
  for (let i = 0; i < DECKS; i++) {
    const k = near[i], o = i * ROWS;
    if (!k) { table[o + 1].set(-1, -1, 0, -1); continue; }
    const D = k.l.data;
    for (let r = 0; r < ROWS; r++) table[o + r].fromArray(D, r * 4);
    table[o + 2].y = Math.min(1, (FAR - k.d) / (FAR - NEAR));
  }
  lit.value = near.length ? 1 : 0;
}
