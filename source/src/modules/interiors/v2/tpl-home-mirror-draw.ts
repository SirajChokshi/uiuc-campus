import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Grid } from '../geom.ts';
import { LIGHT_RANGE } from '../lightmap.ts';
import type { Redress } from '../instances.ts';
import type { Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { ownerOf } from './claimed.ts';
import { schemeOf } from './tpl-home.ts';
import { DOOR, FEATURES, HEAD, MIRRORED, OPENING, TEXELS, WINDOW, isPane, packViews, viewsOf, wallsOf } from './tpl-home-mirror.ts';
import { reflected } from './wide-wash-mirrors.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, int, ivec2, vec2, vec3, mix, step, min, max, abs, fract, floor, smoothstep, select } = T;

function table(data: Float32Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const MOST = 200, EDGE = 400;
interface Shared { mat: THREE.Material; rows: THREE.DataTexture; cells: THREE.DataTexture; grid: N; size: N }
const shared = new WeakMap<Surfaces, Shared>();

function make(surf: Surfaces): Shared {
  const rows = table(new Float32Array(TEXELS * (MOST + 1) * 4), TEXELS, MOST + 1), cells = table(new Float32Array(EDGE * EDGE * 4), EDGE, EDGE);
  const grid: N = T.uniform(new THREE.Vector4(0, 0, 1, 0)), size: N = T.uniform(new THREE.Vector2(1, 1));
  const m = new THREE.MeshStandardNodeMaterial({ name: 'mirror', roughness: 0.9, metalness: 0 });
  m.userData.weather = false;

  const p: N = T.positionWorld, xf = surf.xf;
  const turn = (q: N): N => vec2(q.x.mul(xf.z).sub(q.y.mul(xf.w)), q.x.mul(xf.w).add(q.y.mul(xf.z)));
  const seen: N = Fn(() => {
    const at = turn(p.xz.sub(xf.xy)).toVar(), y = p.y.sub(surf.floorY).toVar();
    const eye = turn(p.xz.sub(T.cameraPosition.xz)).toVar(), fall = p.y.sub(T.cameraPosition.y);
    const cell = floor(at.sub(grid.xy).mul(grid.z)).clamp(vec2(0), size.sub(1)).add(0.5).toVar();
    const row = int(T.textureLoad(cells, ivec2(cell)).x.add(0.5)).toVar();
    const get = (i: number): N => T.textureLoad(rows, ivec2(int(i), row)).toVar();
    const A = get(0), B = get(1), wall = get(2), dado = get(3), ground = get(4), lid = get(5), cap = get(6), trim = get(7);
    const known = step(0.5, A.zw.dot(A.zw)).toVar();
    const n = mix(turn(T.normalWorldGeometry.xz).normalize(), A.zw, known).toVar(), u = vec2(n.y.negate(), n.x).toVar();
    const rel = at.sub(A.xy).mul(known);
    const o = vec3(rel.dot(u).clamp(B.x.add(0.01), B.y.sub(0.01)), y.clamp(0.05, B.w.sub(0.05)), 0.02).toVar();
    const d = vec3(eye.dot(u), fall, abs(eye.dot(n))).normalize().add(vec3(1.3e-4, 1.1e-4, 1.7e-4)).toVar();
    const inv = vec3(1).div(d).toVar();

    const far = vec3(select(d.x.greaterThan(0), B.y, B.x), select(d.y.greaterThan(0), B.w, float(0)), B.z);
    const tt = far.sub(o).mul(inv).toVar();
    const t = min(min(tt.x, tt.y), tt.z).toVar();
    const h = o.add(d.mul(t)).toVar();
    const line = (q: N, pitch: number): N => { const f = abs(fract(q.div(pitch)).sub(0.5)); return smoothstep(0.44, 0.49, max(f.x, f.y)); };
    const col = vec3(0).toVar(), glow = float(0).toVar();
    If(tt.y.lessThan(min(tt.x, tt.z)), () => {
      If(d.y.lessThan(0), () => {
        const edge = min(min(h.x.sub(B.x), B.y.sub(h.x)), B.z.sub(h.z));
        col.assign(ground.rgb.mul(mix(1, 0.72, line(h.xz, 0.3).mul(dado.w))).mul(mix(0.7, 1.1, smoothstep(0, 0.8, edge))));
      }).Else(() => {
        const lamp = vec2(B.x.add(B.y).mul(0.5), B.z.mul(0.5)), r = h.xz.sub(lamp).length();
        col.assign(lid.rgb.mul(mix(1, 0.8, line(h.xz, 0.6).mul(ground.w))).mul(0.8));
        glow.assign(smoothstep(0.24, 0.2, r).mul(1.6).add(smoothstep(1.4, 0.2, r).mul(0.25)));
      });
    }).Else(() => {
      const side = step(tt.x, tt.z), s = mix(h.x, h.z, side).toVar();
      const low = step(h.y, wall.w);
      const c = mix(wall.rgb, dado.rgb.mul(mix(1, 0.8, line(vec2(s, h.y), 0.2))), low).toVar();
      c.assign(mix(c, cap.rgb, step(abs(h.y.sub(wall.w)), 0.035).mul(step(0.1, wall.w))));
      c.assign(mix(c, trim.rgb, step(h.y, 0.12)));
      const corner = mix(min(h.x.sub(B.x), B.y.sub(h.x)), B.z.sub(h.z), side);
      col.assign(c.mul(mix(1, 0.8, side)).mul(mix(0.72, 1.05, smoothstep(0, B.w, h.y))).mul(mix(0.78, 1, smoothstep(0, 0.5, min(corner, B.w.sub(h.y))))));
    });

    for (let i = 0; i < FEATURES; i++) {
      const lo = get(HEAD + i * 3), hi = get(HEAD + i * 3 + 1), tint = get(HEAD + i * 3 + 2);
      const a = lo.xyz.sub(o).mul(inv).toVar(), b = hi.xyz.sub(o).mul(inv).toVar();
      const near = min(a, b).toVar(), out = max(a, b).toVar();
      const t0 = max(max(near.x, near.y), near.z).toVar(), t1 = min(min(out.x, out.y), out.z);
      If(t0.lessThan(t1).and(t0.lessThan(t)).and(t0.greaterThan(0)), () => {
        t.assign(t0);
        const q = o.add(d.mul(t0)).sub(lo.xyz).toVar(), ext = hi.xyz.sub(lo.xyz).toVar();
        const onX = step(max(near.y, near.z), near.x), onY = step(max(near.x, near.z), near.y);
        const s = mix(q.x, q.z, onX).toVar(), w = mix(ext.x, ext.z, onX).toVar(), v = q.y;
        const rim = min(min(s, w.sub(s)), ext.y.sub(v)).toVar(), is = (k: number): N => step(abs(lo.w.sub(k)), 0.5);
        const c = tint.rgb.mul(mix(mix(0.95, 0.75, onX), 1.2, onY)).mul(mix(0.75, 1.05, v.div(ext.y))).toVar();
        const frame = step(rim, 0.07).mul(onY.oneMinus());
        c.assign(mix(c, mix(c.mul(mix(0.78, 1, max(step(abs(v.sub(1.0)), 0.08), step(rim, 0.2)))), trim.rgb.mul(0.8), frame), is(DOOR)));
        c.assign(mix(c, mix(c, vec3(0.3, 0.38, 0.3), step(v, ext.y.mul(0.35))), is(WINDOW)));
        c.assign(mix(c, vec3(0.8), max(frame, step(abs(s.sub(w.mul(0.5))), 0.03)).mul(is(WINDOW))));
        c.assign(mix(c, mix(c.mul(mix(0.6, 1.1, v.div(ext.y))), trim.rgb.mul(0.8), frame), is(OPENING)));
        col.assign(c);
        glow.assign(is(WINDOW).mul(frame.oneMinus()).mul(0.5));
      });
    }
    return T.vec4(col, glow);
  })().toVar();

  const n: N = T.normalWorld, L: N = surf.light.sample(turn(p.xz.add(n.xz.mul(0.35)).sub(xf.xy)).sub(surf.ext.xy).mul(surf.ext.zw)).rgb.mul(LIGHT_RANGE);
  const col = seen.rgb.mul(vec3(0.9, 0.95, 0.95)).min(1);
  m.colorNode = col.mul(0.55);
  m.aoNode = T.saturate(T.dot(L, vec3(0.36)));
  m.emissiveNode = col.mul(L).mul(0.34).add(col.mul(seen.a).mul(L).mul(0.6));
  const s = { mat: m, rows, cells, grid, size };
  shared.set(surf, s);
  return s;
}

export function mirrors(plan: Plan, surf: Surfaces): Redress | undefined {
  const own = (i: number) => (ownerOf(plan, i) ? schemeOf(plan, i) : undefined);
  const has = (it: { model?: string; room: number }) => !!it.model && MIRRORED.test(it.model) && !!(own(it.room) ?? (/mirror/.test(it.model) && reflected(plan, it.room)));
  if (!plan.items.some(has)) return undefined;
  const views = viewsOf(plan, (r) => { const sc = own(r.i); return sc ? wallsOf(sc) : reflected(plan, r.i); }, MOST);
  const b = plan.bounds, G = new Grid(b, Math.max(0.3, Math.max(b.x1 - b.x0, b.z1 - b.z0) / (EDGE - 8)), 2), gap = new Float32Array(G.n).fill(Infinity);
  const s = shared.get(surf) ?? make(surf), cells = s.cells.image.data as Float32Array;
  cells.fill(0);
  views.forEach(({ view: v, it }, i) => {
    const R = it.w / 2 + G.cell + 0.2;
    G.forRect({ x0: v.o[0] - R, x1: v.o[0] + R, z0: v.o[1] - R, z1: v.o[1] + R }, (k) => {
      const dx = G.cx(k) - v.o[0], dz = G.cz(k) - v.o[1], across = Math.max(0, Math.abs(-dx * v.n[1] + dz * v.n[0]) - it.w / 2), d = Math.hypot(across, dx * v.n[0] + dz * v.n[1]);
      if (d < gap[k]) { gap[k] = d; cells[(Math.floor(k / G.w) * EDGE + (k % G.w)) * 4] = i + 1; }
    });
  });
  (s.rows.image.data as Float32Array).set(packViews(views.map((v) => v.view)));
  s.rows.needsUpdate = s.cells.needsUpdate = true;
  s.grid.value.set(G.x0, G.z0, 1 / G.cell, 0); s.size.value.set(G.w, G.h);
  return { has, look: (m, key) => (isPane(key, m.name) ? s.mat : m) };
}
