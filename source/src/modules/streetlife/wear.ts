import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Weathering } from '../materials/api.ts';
import type { Kind } from './catalog.ts';

const T = TSL as any;

export function wearOf(k: Kind) {
  switch (k) {
    case 'trashbags': case 'kegs': return 0;
    case 'sign': case 'fdc': case 'tree_grate': case 'boxes': return 0.45;
    case 'dumpster': case 'grease': case 'cart': return 1.1;
    default: return 0.85;
  }
}
export const rusts = (k: Kind) => k === 'dumpster' || k === 'grease' || k === 'gas_meter' || k === 'gas_bank' || k === 'bollard';

export const ageAt = (x: number, z: number) => { const f = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return f - Math.floor(f); };

export function weatherProp(mat: THREE.MeshStandardNodeMaterial, W: Weathering) {
  let g = propGraphs.get(W);
  if (!g) propGraphs.set(W, (g = propGraph(W)));
  mat.colorNode = g.color; mat.roughnessNode = g.rough; mat.metalnessNode = g.metal;
  return mat;
}

const propGraphs = new WeakMap<Weathering, { color: any; rough: any; metal: any }>();
function propGraph(W: Weathering) {
  const wear = T.attribute('wear', 'vec3'), inst = T.attribute('age', 'vec2');
  const rough = T.float(0.8).toVar('propRough'), metal = T.float(0).toVar('propMetal');
  const color = T.Fn(() => {
    const c = T.vec4(T.materialColor).toVar(), col = T.vec3(c.rgb).toVar();
    const age = inst.x.mul(wear.y).toVar(), up = wear.x;
    const g = T.positionGeometry, n = T.normalGeometry;
    const side = T.step(0.6, T.length(n.xz));
    const p = T.mix(g.xz, T.vec2(g.x.add(g.z), g.y), side).mul(3.2);
    const f = W.field(p, undefined, undefined, inst.y.mul(97).add(1));
    const l = T.luminance(col).toVar();

    const top = T.saturate(T.normalGeometry.y);
    col.assign(T.mix(col, T.vec3(l).mul(1.15).add(0.012), T.saturate(age.mul(top.mul(0.5).add(0.22)))));

    const low = T.smoothstep(0.5, 0.0, up.sub(age.mul(0.22)).add(f.blotch.sub(0.5).mul(0.7)).add(f.fleck.sub(0.5).mul(0.2)));
    const wash = T.smoothstep(0.5, 0.85, f.streak.mul(0.55).add(f.blotch.mul(0.45))).mul(side);
    const drip = W.level >= 2 ? W.drip(f, T.fract(inst.y.mul(7)).mul(0.6).add(1.5).sub(up), 0.9).mul(side) : T.float(0);
    const dirt = T.saturate(low.mul(0.75).add(wash.mul(0.5)).add(drip.mul(0.6)).mul(age.mul(1.3))).toVar();
    const soil = col.mul(0.45).mul(T.vec3(1.08, 0.97, 0.82)).add(T.vec3(0.022, 0.017, 0.011));
    col.assign(T.mix(col, soil, dirt));

    const spot = T.smoothstep(0.72, 0.9, f.blotch.mul(0.6).add(f.fleck.mul(0.4)).add(low.mul(0.18))).mul(T.smoothstep(0.45, 1, inst.x)).mul(wear.z);
    col.assign(T.mix(col, T.vec3(0.13, 0.052, 0.02).mul(f.pick.add(0.6)), spot.mul(0.8)));

    rough.assign(T.mix(T.materialRoughness, 0.92, T.max(dirt, spot).mul(0.8)).clamp(0.04, 1));
    metal.assign(T.float(T.materialMetalness).mul(T.max(dirt, spot).mul(0.8).oneMinus()));
    return T.vec4(col.clamp(0, 1), c.a);
  })();
  return { color, rough, metal };
}

export function weatherPad(mat: THREE.MeshStandardNodeMaterial, W: Weathering) {
  const pad = T.attribute('pad', 'vec4'), stain = T.attribute('stain', 'vec4');
  const src = (mat.colorNode as any) ?? T.materialColor, r0 = (mat.roughnessNode as any) ?? T.materialRoughness;
  const rough = T.float(0.9).toVar('padRough');
  mat.colorNode = T.Fn(() => {
    const c = T.vec4(src).toVar(), q = pad.xy, h = pad.zw;
    const w = T.positionWorld, f = W.field(T.vec2(w.x, w.z).mul(1.6));
    const g = T.vec2(q.x.add(h.x), q.y.add(h.y)), size = h.mul(2);
    const rim = T.min(h.x.sub(T.abs(q.x)), h.y.sub(T.abs(q.y)));

    const count = T.max(T.round(size.div(2.4)), T.vec2(1)), span = size.div(count), cell = g.div(span);
    const off = T.abs(T.fract(cell.add(0.5)).sub(0.5)).mul(span);
    const inner = T.step(span.mul(0.5), g).mul(T.step(g, size.sub(span.mul(0.5))));
    const px = f.px.mul(0.6);
    const j = T.smoothstep(T.vec2(px).add(0.01), T.vec2(0.006), off).mul(inner).mul(T.smoothstep(0.08, 0.01, px));
    const joint = T.max(j.x, j.y);
    const id = T.floor(cell).add(stain.w.mul(31));
    const panel = T.fract(T.sin(T.dot(id, T.vec2(12.9898, 78.233))).mul(4375.85)).sub(0.5);

    const d = T.length(q.sub(stain.xy).mul(T.vec2(0.75, 1)));
    const pool = T.smoothstep(1.3, 0.15, d.add(f.blotch.sub(0.5).mul(1.4))).mul(stain.z).mul(f.pick.mul(0.8).add(0.5));
    const edge = T.smoothstep(0.35, 0.0, rim.add(f.fleck.sub(0.5).mul(0.2))).mul(0.7);
    const out = W.ground(f, { color: c.rgb.mul(panel.mul(0.08).add(1)), rough: r0, kind: 'paving', age: stain.z.mul(0.6).add(stain.w.mul(0.2)), cavity: edge.mul(stain.z), edge: rim.max(0) });
    const col = T.mix(out.color, out.color.mul(T.vec3(0.42, 0.39, 0.35)), T.saturate(pool));
    rough.assign(out.rough.sub(T.saturate(pool).mul(0.25)).max(0.3));
    return T.vec4(col.mul(joint.mul(0.4).oneMinus()), c.a);
  })();
  mat.roughnessNode = rough;
  return mat;
}
