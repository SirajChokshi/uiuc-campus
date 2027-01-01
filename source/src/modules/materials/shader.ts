import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { noteGraph, noteShared } from '../interiors/seamless/library-graphs.ts';
import type { RGB } from './gen.ts';
import type { Layout } from './layout.ts';
import type { Surface } from './surface.ts';

type N = any;
const { float, vec2, vec3, mix, smoothstep, texture, uv, uniform, renderGroup, materialReference, normalMap, positionWorld, normalWorldGeometry, luminance, floor, fract, sin, abs, step, max, min, clamp, dot } = TSL as N;

export interface TexSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  ormMap: THREE.Texture;
  size: [number, number];
  mean: RGB;
  meanRough: number;
  meanMetal: number;
  layout?: Layout;
  live?: { map: N; normalMap: N; ormMap: N };
}

export interface GraphOpts { uv?: N; raw?: boolean;   tinted?: boolean;   shifted?: N }

export interface Shared { macro: THREE.Texture; time: N; shuffle: boolean }

export const makeShared = (macro: THREE.Texture, shuffle: boolean): Shared => noteShared({ macro, time: uniform(0).setGroup(renderGroup), shuffle });

export interface Graph { color: N; rough: N; metal: N; normal: N; ao: N }

const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const rot = (p: N, s: number, a: number) => { const c = Math.cos(a) / s, d = Math.sin(a) / s; return vec2(p.x.mul(c).sub(p.y.mul(d)), p.x.mul(d).add(p.y.mul(c))); };

const rand = (c: N, o: number): N => {
  const q = fract(c.mul(vec2(0.1031, 0.1030)).add(o));
  const r = q.add(dot(q, q.yx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.x));
};

function rearrange(m: N, l: Layout, dx: N, dy: N, span: number): { uv: N; dx: N; dy: N; back?: (n: N) => N } {
  if ('joints' in l) {
    const f = fract(m.y).toVar();
    let band: N = floor(m.y).mul(l.joints.length);
    for (const j of l.joints) band = band.add(step(j, f));
    return { uv: vec2(m.x.add(rand(vec2(band, 7), 0.11)), m.y).toVar(), dx, dy };
  }
  const count = vec2(l.cols.count, l.rows.count), phase = vec2(l.cols.phase, l.rows.phase);
  const c = m.sub(phase).mul(count).toVar(), id = floor(c).toVar();
  const src = floor(vec2(rand(id, 0.13), rand(id, 0.71)).mul(count)).toVar();
  if (!l.turn) return { uv: m.add(src.div(count)).toVar(), dx, dy };
  const d = c.sub(id).sub(0.5).toVar();
  const inner = step(max(abs(d.x), abs(d.y)), 0.5 - Math.max(0.008, (0.02 * l.cols.count) / span)).toVar();
  const flip = step(0.5, rand(id, 0.41)).mul(inner).mul(-2).add(1).toVar(), swap = step(0.5, rand(id, 0.93)).mul(inner).toVar();
  const into = (v: N): N => { const f = vec2(v.x.mul(flip), v.y); return mix(f, f.yx, swap); };
  const back = (v: N): N => { const f = mix(v, v.yx, swap); return vec2(f.x.mul(flip), f.y); };
  return { uv: src.add(into(d).add(0.5)).div(count).add(phase).toVar(), dx: into(dx).toVar(), dy: into(dy).toVar(), back };
}

export function recolor(alb: N, avg: RGB, base: N): N {
  const sum = avg[0] + avg[1] + avg[2] + 1e-4, ml = Math.max(lum(avg), 0.004);
  const mean = vec3(...avg);
  const chroma = base.div(base.x.add(base.y).add(base.z).add(1e-4));
  const dc = abs(chroma.sub(vec3(avg[0] / sum, avg[1] / sum, avg[2] / sum)));
  const gain = luminance(base).div(ml);
  const rc = clamp(max(dc.x.add(dc.y).add(dc.z).mul(4).sub(0.01), gain.sub(1.5)), 0, 1);
  const l = luminance(alb).div(ml);
  const hue = alb.sub(mean.mul(l)).mul(float(1).sub(rc.mul(0.75))).mul(min(gain, 1));
  return max(base.mul(min(l, mix(float(16), float(2.5), rc))).add(hue), vec3(0));
}

export function buildGraph(t: TexSet, s: Surface, g: Shared, o: GraphOpts = {}): Graph {
  const k = vec2(1 / t.size[0], 1 / t.size[1]), at: N = o.uv ?? uv(), m = (o.shifted ? o.shifted : at).mul(k).toVar();
  const straight = o.shifted ? at.mul(k) : m, plain = !!o.raw;
  const macro = texture(g.macro);
  const varied = !plain && (s.vary > 0 || s.grime > 0 || !!s.drift), shuffle = !plain && !!s.shuffle && g.shuffle && !t.layout;

  let p: N = at, wallness: N = float(0);
  if (s.space !== 'object' && varied) {
    const w = positionWorld, n = normalWorldGeometry;
    wallness = float(1).sub(smoothstep(0.6, 0.8, abs(n.y)));
    const along = mix(w.x.add(w.z.mul(0.25)), w.z.add(w.x.mul(0.25)), step(abs(n.z), abs(n.x)));
    p = mix(vec2(w.x, w.z.add(w.y.mul(0.5))), vec2(along, w.y), step(0.5, wallness)).toVar();
  }
  const tile = Math.max(t.size[0], t.size[1]);
  const big = varied || shuffle ? macro.sample(rot(p, Math.max(23, tile * 9.3), 0.5)).toVar() : null;
  const mid = varied || shuffle ? macro.sample(rot(p, Math.max(7.1, tile * 2.9), -1.1)).toVar() : null;

  let alb: N, nrm: N, orm: N;
  const A = t.live?.map ?? texture(t.map), Nm = t.live?.normalMap ?? texture(t.normalMap), O = t.live?.ormMap ?? texture(t.ormMap);
  if (s.kind === 'water' && !plain) {
    const a = m.add(vec2(g.time.mul(0.012), g.time.mul(0.007))), b = rot(m, 1.37, 1.2).add(vec2(g.time.mul(-0.009), g.time.mul(0.011)));
    alb = A.sample(m).rgb; orm = O.sample(m);
    nrm = Nm.sample(a).rgb.add(Nm.sample(b).rgb).mul(0.5);
  } else if (t.layout && g.shuffle && !plain) {
    const r = rearrange(m, t.layout, straight.dFdx().toVar(), straight.dFdy().toVar(), tile);
    alb = A.sample(r.uv).grad(r.dx, r.dy).rgb; orm = O.sample(r.uv).grad(r.dx, r.dy).toVar();
    nrm = Nm.sample(r.uv).grad(r.dx, r.dy).rgb.toVar();
    if (r.back) nrm = vec3(r.back(nrm.xy.sub(0.5)).add(0.5), nrm.z);
  } else if (shuffle) {
    const k = mid.r.mul(9).add(big.g.mul(5)), i = floor(k), f = fract(k);
    const dx = straight.dFdx(), dy = straight.dFdy();
    const ua = m.add(sin(vec2(3.1, 7.3).mul(i))), ub = m.add(sin(vec2(3.1, 7.3).mul(i.add(1))));
    const oa = O.sample(ua).grad(dx, dy), ob = O.sample(ub).grad(dx, dy);
    const wgt = smoothstep(0.3, 0.7, f.add(ob.a.sub(oa.a).mul(0.25))).toVar();
    alb = mix(A.sample(ua).grad(dx, dy).rgb, A.sample(ub).grad(dx, dy).rgb, wgt);
    nrm = mix(Nm.sample(ua).grad(dx, dy).rgb, Nm.sample(ub).grad(dx, dy).rgb, wgt);
    orm = mix(oa, ob, wgt).toVar();
  } else if (o.shifted) {
    const dx = straight.dFdx().toVar(), dy = straight.dFdy().toVar();
    alb = A.sample(m).grad(dx, dy).rgb; nrm = Nm.sample(m).grad(dx, dy).rgb; orm = O.sample(m).grad(dx, dy).toVar();
  } else {
    alb = A.sample(m).rgb; nrm = Nm.sample(m).rgb; orm = O.sample(m).toVar();
  }
  alb = alb.toVar();
  const height = orm.a;
  if (plain) return { color: o.tinted ? recolor(alb, t.mean, vec3(materialReference('color', 'color'))) : alb, rough: orm.g, metal: orm.b, normal: normalMap(nrm, materialReference('normalScale', 'vec2')), ao: orm.r };

  const base: N = vec3(materialReference('color', 'color'));
  let col: N = recolor(alb, t.mean, base);

  let rough: N = orm.g.mul(materialReference('roughness', 'float')).div(Math.max(t.meanRough, 0.02));
  const v1 = varied ? big.r.sub(0.5).mul(2) : null, v2 = varied ? mid.g.sub(0.5).mul(2) : null;
  if (varied) {
    col = col.mul(v1.mul(s.vary).add(v2.mul(s.vary * 0.6)).add(1));
    if (s.drift) col = col.mul(mix(vec3(1), vec3(...s.drift), smoothstep(0.45, 0.85, big.g.add(v2.mul(0.15)))));
    rough = rough.add(v2.mul(0.04));
  }
  if (s.grime > 0) {
    let gr: N = smoothstep(0.55, 0.9, mid.r.mul(0.6).add(big.a.mul(0.4)));
    if (s.space === 'wall') {
      const streak = macro.sample(vec2(p.x.div(9.7), p.y.div(17.3))).b;
      gr = mix(gr, max(gr.mul(0.7), smoothstep(0.55, 0.95, streak.add(v1.mul(0.2)))), wallness);
    }
    gr = gr.mul(s.grime).mul(float(1.3).sub(height.mul(0.6)));
    col = col.mul(mix(vec3(1), vec3(0.42, 0.39, 0.35), gr));
    rough = rough.add(gr.mul(0.3));
  }
  const metal: N = t.meanMetal > 0.01 ? orm.b.mul(materialReference('metalness', 'float')).div(t.meanMetal) : materialReference('metalness', 'float');
  const out = { color: clamp(col, vec3(0), vec3(step(0.95, min(base.x, min(base.y, base.z))).add(1))), rough: clamp(rough, 0.03, 1), metal: clamp(metal, 0, 1), normal: normalMap(nrm, materialReference('normalScale', 'vec2')), ao: orm.r };
  return o.uv || o.shifted ? out : noteGraph(out, t, s, g);
}
