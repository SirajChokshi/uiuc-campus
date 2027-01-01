
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Graph, Shared, TexSet } from '../../materials/shader.ts';
import type { Surface } from '../../materials/surface.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, smoothstep, texture, uv, materialReference, normalMap, luminance, floor, fract, sin, abs, step, max, min, clamp, dot } = T;

interface Source { t: TexSet; s: Surface; g: Shared }
const sources = new WeakMap<object, Source>();
let latest: Shared | undefined;
export function noteGraph(graph: Graph, t: TexSet, s: Surface, g: Shared): Graph { sources.set(graph.color, { t, s, g }); return graph; }
export const librarySource = (color: object): Readonly<Source> | undefined => sources.get(color);
export function noteShared(g: Shared): Shared { latest = g; return g; }

const JOINTS = 8;
type Shape = 'plain' | 'grid' | 'turn' | 'courses' | 'shuffle';
const MODE: Record<Shape, number> = { plain: 0, grid: 1, turn: 2, courses: 3, shuffle: 4 };

interface Values {
  surfMap: THREE.Texture; surfNormal: THREE.Texture; surfOrm: THREE.Texture;
  surfMean: THREE.Vector4;
  surfTile: THREE.Vector4;
  surfMisc: THREE.Vector4;
  surfCells: THREE.Vector4;
  surfJ0: THREE.Vector4; surfJ1: THREE.Vector4;
  live?: TexSet['live'];
}
type Worn = THREE.MeshStandardNodeMaterial & { surf?: Values };

function shapeOf({ t, s, g }: Source): Shape | null {
  if (s.kind || s.vary > 0 || s.grime > 0 || s.drift) return null;
  if (t.layout && g.shuffle) {
    if ('joints' in t.layout) return t.layout.joints.length <= JOINTS ? 'courses' : null;
    return t.layout.turn ? 'turn' : 'grid';
  }
  if (s.shuffle && g.shuffle && !t.layout) return 'shuffle';
  return 'plain';
}

const ref = (k: string, type = 'vec4'): N => materialReference(`surf.${k}`, type);

const rand = (c: N, o: number): N => {
  const q = fract(c.mul(vec2(0.1031, 0.1030)).add(o));
  const r = q.add(dot(q, q.yx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.x));
};
const rot = (p: N, c: N, d: N): N => { return vec2(p.x.mul(c).sub(p.y.mul(d)), p.x.mul(d).add(p.y.mul(c))); };

function recolor(alb: N, avg: N, base: N): N {
  const sum = avg.x.add(avg.y).add(avg.z).add(1e-4), ml = max(luminance(avg), 0.004);
  const chroma = base.div(base.x.add(base.y).add(base.z).add(1e-4));
  const dc = abs(chroma.sub(avg.div(sum)));
  const gain = luminance(base).div(ml);
  const rc = clamp(max(dc.x.add(dc.y).add(dc.z).mul(4).sub(0.01), gain.sub(1.5)), 0, 1);
  const l = luminance(alb).div(ml);
  const hue = alb.sub(avg.mul(l)).mul(float(1).sub(rc.mul(0.75))).mul(min(gain, 1));
  return max(base.mul(min(l, mix(float(16), float(2.5), rc))).add(hue), vec3(0));
}

function follow(f: N) {
  const v: Values | undefined = f.material?.surf;
  if (v?.live) v.live.map.update(f);
}

function build(g: Shared): Graph {
  const mean = ref('surfMean'), tile = ref('surfTile'), misc = ref('surfMisc'), cells = ref('surfCells');
  const at: N = uv(), m = at.mul(tile.xy).toVar(), mode = tile.z;
  const A = ref('surfMap', 'texture'), Nm = ref('surfNormal', 'texture'), O = ref('surfOrm', 'texture');
  const alb = vec3(0).toVar(), nrm = vec3(0).toVar(), orm = T.vec4(0).toVar();
  const read = T.Fn(() => {
    const dx = m.dFdx().toVar(), dy = m.dFdy().toVar(), ax = at.dFdx().toVar(), ay = at.dFdy().toVar();
    const ua = vec2(m).toVar(), ub = vec2(m).toVar(), gx = vec2(dx).toVar(), gy = vec2(dy).toVar();
    const flip = float(1).toVar(), swap = float(0).toVar(), seam = float(0).toVar();
    const into = (v: N): N => { const f = vec2(v.x.mul(flip), v.y); return mix(f, f.yx, swap); };
    if (g.shuffle) {
      T.If(mode.greaterThan(MODE.shuffle - 0.5), () => {
        const macro = texture(g.macro);
        const noise = (c: N, d: N): N => macro.sample(rot(at, c, d)).grad(rot(ax, c, d), rot(ay, c, d)).toVar();
        const big = noise(cells.x, cells.y), mid = noise(cells.z, cells.w);
        const q = mid.r.mul(9).add(big.g.mul(5)), i = floor(q).toVar();
        seam.assign(fract(q));
        ua.assign(m.add(sin(vec2(3.1, 7.3).mul(i)))); ub.assign(m.add(sin(vec2(3.1, 7.3).mul(i.add(1)))));
      }).ElseIf(mode.greaterThan(MODE.courses - 0.5), () => {
        const f = fract(m.y).toVar(), j0 = ref('surfJ0'), j1 = ref('surfJ1');
        let band: N = floor(m.y).mul(misc.z);
        for (const j of [j0, j1]) for (const c of 'xyzw') band = band.add(step(j[c], f));
        ua.assign(vec2(m.x.add(rand(vec2(band, 7), 0.11)), m.y));
      }).ElseIf(mode.greaterThan(MODE.grid - 0.5), () => {
        const count = cells.xy, phase = cells.zw;
        const c = m.sub(phase).mul(count).toVar(), id = floor(c).toVar();
        const src = floor(vec2(rand(id, 0.13), rand(id, 0.71)).mul(count)).toVar();
        T.If(mode.greaterThan(MODE.turn - 0.5), () => {
          const d = c.sub(id).sub(0.5).toVar();
          const inner = step(max(abs(d.x), abs(d.y)), misc.z).toVar();
          flip.assign(step(0.5, rand(id, 0.41)).mul(inner).mul(-2).add(1)); swap.assign(step(0.5, rand(id, 0.93)).mul(inner));
          ua.assign(src.add(into(d).add(0.5)).div(count).add(phase));
          gx.assign(into(dx)); gy.assign(into(dy));
        }).Else(() => { ua.assign(m.add(src.div(count))); });
      });
    }
    alb.assign(A.sample(ua).grad(gx, gy).rgb); nrm.assign(Nm.sample(ua).grad(gx, gy).rgb); orm.assign(O.sample(ua).grad(gx, gy));
    if (g.shuffle) {
      T.If(mode.greaterThan(MODE.shuffle - 0.5), () => {
        const ob = O.sample(ub).grad(dx, dy).toVar();
        const wgt = smoothstep(0.3, 0.7, seam.add(ob.a.sub(orm.a).mul(0.25))).toVar();
        alb.assign(mix(alb, A.sample(ub).grad(dx, dy).rgb, wgt));
        nrm.assign(mix(nrm, Nm.sample(ub).grad(dx, dy).rgb, wgt));
        orm.assign(mix(orm, ob, wgt));
      });
      const back = mix(nrm.xy.sub(0.5), nrm.yx.sub(0.5), swap);
      nrm.assign(T.select(mode.greaterThan(MODE.turn - 0.5).and(mode.lessThan(MODE.turn + 0.5)), vec3(vec2(back.x.mul(flip), back.y).add(0.5), nrm.z), nrm));
    }
    return alb;
  })();
  const after = (v: N): N => T.Fn(() => { read.toStack(); return v; })();
  const first = after(alb);
  const base: N = vec3(materialReference('color', 'color'));
  const col: N = recolor(first, mean.xyz, base);
  const rough: N = after(orm.g).mul(materialReference('roughness', 'float')).div(mean.w);
  const own = materialReference('metalness', 'float');
  const metal: N = mix(own, after(orm.b).mul(own).div(misc.x), misc.y);
  const color = clamp(col, vec3(0), vec3(step(0.95, min(base.x, min(base.y, base.z))).add(1)));
  const watched = T.Fn(() => { T.OnObjectUpdate(follow); return color; })();
  return { color: watched, rough: clamp(rough, 0.03, 1), metal: clamp(metal, 0, 1), normal: normalMap(after(nrm), materialReference('normalScale', 'vec2')), ao: after(orm.r) };
}

const graphs = new WeakMap<Shared, Graph>();
const values = new WeakMap<Source, Values>();

function valuesOf(src: Source): Values {
  let v = values.get(src);
  if (v) return v;
  const { t } = src, tile = Math.max(t.size[0], t.size[1]), l = t.layout, metal = t.meanMetal > 0.01, big = Math.max(23, tile * 9.3), mid = Math.max(7.1, tile * 2.9);
  v = {
    surfMap: t.map, surfNormal: t.normalMap, surfOrm: t.ormMap, live: t.live,
    surfMean: new THREE.Vector4(t.mean[0], t.mean[1], t.mean[2], Math.max(t.meanRough, 0.02)),
    surfTile: new THREE.Vector4(1 / t.size[0], 1 / t.size[1], MODE[shapeOf(src)!], 0),
    surfMisc: new THREE.Vector4(metal ? t.meanMetal : 1, metal ? 1 : 0, 0, 0),
    surfCells: new THREE.Vector4(Math.cos(0.5) / big, Math.sin(0.5) / big, Math.cos(-1.1) / mid, Math.sin(-1.1) / mid), surfJ0: new THREE.Vector4(2, 2, 2, 2), surfJ1: new THREE.Vector4(2, 2, 2, 2),
  };
  if (l && 'joints' in l) {
    const j = Array.from({ length: JOINTS }, (_, i) => l.joints[i] ?? 2);
    v.surfMisc.z = l.joints.length; v.surfJ0.fromArray(j); v.surfJ1.fromArray(j, 4);
  } else if (l) {
    v.surfCells.set(l.cols.count, l.rows.count, l.cols.phase, l.rows.phase);
    v.surfMisc.z = 0.5 - Math.max(0.008, (0.02 * l.cols.count) / tile);
  }
  if (t.live) {
    const L = t.live;
    Object.defineProperties(v, {
      surfMap: { get: () => L.map.value, enumerable: true }, surfNormal: { get: () => L.normalMap.value, enumerable: true }, surfOrm: { get: () => L.ormMap.value, enumerable: true },
    });
  }
  values.set(src, v);
  return v;
}

export function shareLibraryGraph(m: Worn): boolean {
  const src = m.colorNode ? sources.get(m.colorNode) : undefined, shape = src && shapeOf(src);
  if (!src || !shape || m.positionNode) return false;
  let g = graphs.get(src.g);
  if (!g) graphs.set(src.g, (g = build(src.g)));
  m.surf = valuesOf(src);
  m.colorNode = g.color; m.roughnessNode = g.rough; m.metalnessNode = g.metal; m.normalNode = g.normal; m.aoNode = g.ao;
  return true;
}

export function libraryStandIns(): THREE.MeshStandardNodeMaterial[] {
  if (!latest) return [];
  const px = (srgb: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  const map = px(true), orm = px(false);
  const flat: Surface = { space: 'wall', vary: 0, grime: 0, dry: true };
  const kinds: [TexSet['layout'], Surface][] = [[undefined, flat]];
  return kinds.map(([layout, s]) => {
    const t: TexSet = { map, normalMap: orm, ormMap: orm, size: [1, 1], mean: [0.5, 0.5, 0.5], meanRough: 0.5, meanMetal: 0, layout };
    const key = {}, m = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
    sources.set(key, { t, s, g: latest! });
    m.colorNode = key as N; m.normalMap = m.roughnessMap = orm;
    shareLibraryGraph(m);
    return m;
  });
}
