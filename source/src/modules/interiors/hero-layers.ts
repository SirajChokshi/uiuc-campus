
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { FloorLight, Plan2 } from './hero-daylight.ts';
import { gateShade } from './indoor-shade.ts';
import { Hourly, Placement, hour, inputs, shareable } from './seamless/share.ts';
import { replacesFill } from './indoor-variants.ts';
import { sharedAround, sharedOwn, type NightOwn, type NightRig } from './int-interiors/after-dark-light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, dot, smoothstep, normalize, If } = T;

export interface Layered {
  rig: Rig;
  from: 'map' | 'vertex' | 'around';
  day: 'map' | 'vertex' | 'around' | 'none';
  sun: boolean;
  channel: number;
  glass: boolean;
  even?: boolean;
  night?: NightOwn;
}

export function writeFloor(data: Uint16Array, G: Plan2, f: FloorLight, i: number, n: number) {
  const half = THREE.DataUtils.toHalfFloat, off = G.nx * G.nz * n * 4;
  for (let k = 0; k < G.n; k++) {
    const a = (i * G.n + k) * 4, b = a + off;
    for (let c = 0; c < 3; c++) { data[a + c] = half(f.lamps[k * 3 + c]); data[b + c] = half(f.day[k * 3 + c]); }
    data[a + 3] = half(f.flow[k * 2]); data[b + 3] = half(f.flow[k * 2 + 1]);
  }
}

let serial = 0;
export class Rig {
  readonly id = ++serial;
  readonly day: { value: THREE.Vector3 };
  readonly sun: { value: number };
  readonly depth: { value: number };
  private now = new Hourly();
  readonly place: Placement;
  get shared() { return this.fits; }
  private readonly fits: boolean;
  readonly fill: N;
  readonly field: THREE.DataTexture;
  night: NightRig | null = null;
  private tex: N;
  private G: Plan2;
  private floors: number[];

  constructor(G: Plan2, floors: FloorLight[], fill: number) {
    this.G = G; this.floors = floors.map((f) => f.base);
    ({ day: this.day, sun: this.sun, depth: this.depth } = this.now);
    this.fits = shareable(floors.length);
    this.fill = T.vec3(fill * 1.03, fill, fill * 0.95);
    const h = G.nz * floors.length, data = new Uint16Array(G.nx * h * 8);
    floors.forEach((f, i) => writeFloor(data, G, f, i, floors.length));
    this.field = new THREE.DataTexture(data, G.nx, h * 2, THREE.RGBAFormat, THREE.HalfFloatType);
    this.field.magFilter = this.field.minFilter = THREE.LinearFilter;
    this.field.needsUpdate = true;
    this.place = new Placement(G, this.floors, fill, this.field);
  }
  show() { this.now.show(); }
  dispose() { this.now.hide(); this.field.dispose(); }

  around(push: number) {
    const G = this.G, F = this.floors, p = T.positionWorld.add(T.normalWorldGeometry.mul(push)).toVar();
    const row: N = float(0).toVar();
    for (let i = 1; i < F.length; i++) If(p.y.greaterThan(F[i]), () => { row.assign(i); });
    const u = p.x.sub(G.x0).div(G.cell).clamp(0.5, G.nx - 0.5).div(G.nx);
    const v = p.z.sub(G.z0).div(G.cell).clamp(0.5, G.nz - 0.5).add(row.mul(G.nz)).div(G.nz * F.length * 2);
    this.tex ??= T.texture(this.field);
    const st = vec2(u, v).toVar(), A = this.tex.sample(st).level(0).toVar(), B = this.tex.sample(st.add(vec2(0, 0.5))).level(0).toVar();
    return { lamps: this.night ? this.night.around(A.rgb, st) : A.rgb, day: B.rgb, flow: vec3(A.a, 0, B.a).toVar() };
  }
}

export const layeredKey = (l: Layered) => {
  const via = l.rig.shared, mapped = l.day === 'map' || (via && l.night?.from === 'map');
  const night = !via ? (l.night ? `:${l.night.key}` : '') : l.rig.night ? `:dusk${l.from !== 'around' && l.night ? l.night.from : ''}` : '';
  return `layers${via ? '' : l.rig.id}:${l.from}:${l.day}:${+(l.sun && !l.glass)}:${mapped ? l.channel : 0}:${+l.glass}${night}`;
};

export function layered(base: N, l: Layered): N {
  const direct = base.direct, indirect = base.indirect, source = l.rig, via = source.shared ? inputs(source.night ? sharedAround : undefined) : null;
  const rig = { day: hour.day, sun: hour.sun, depth: hour.depth, fill: via ? via.fill : source.fill };
  const gain = T.materialReference('heroGain', 'vec2');
  if (l.sun && !l.glass) gateShade(base, direct, rig.sun);
  base.direct = (d: N, b: N) => {
    const light = d.lightNode?.light;
    if (!light?.isSunLight && !light?.isDirectionalLight) { direct.call(base, d, b); return; }
    if (!l.sun || l.glass || !d.lightNode.shadowNode) return;
    let color = vec3(d.lightColor);
    if (d.lightNode.baseColorNode) {
      const open = vec3(d.lightNode.baseColorNode).toVar();
      color = max(color.sub(open.mul(rig.depth.oneMinus())), 0).div(max(rig.depth, 0.3));
    }
    direct.call(base, { ...d, lightColor: color.mul(rig.sun) }, b);
  };
  base.indirect = (b: N) => {
    const c = b.context, n = T.normalWorld, up = n.y.mul(0.5).add(0.5), own = l.from !== 'around';
    const push = own ? 0.4 : 0.25;
    const f = via ? via.at(T.positionWorld.add(T.normalWorldGeometry.mul(push)).toVar()) : source.around(push);
    const relief = dot(n.sub(T.normalWorldGeometry), normalize(vec3(0.3, 1, 0.2).add(f.flow.mul(1.2)))).mul(1.0).add(1).clamp(0.6, 1.5);
    const usual = l.from === 'map' ? vec3(T.materialLightMap).mul(gain.x).mul(relief)
      : l.from === 'vertex' ? T.attribute('bakelight', 'vec3').mul(gain.x).mul(relief)
      : f.lamps.mul(mix(0.62, 1.3, up).mul(n.x.mul(0.1).add(n.z.mul(-0.07)).add(1)));
    const sky = l.day === 'map' ? T.materialReference('heroSky', 'texture').sample(T.uv(l.channel)).rgb.mul(gain.y).mul(relief)
      : l.day === 'vertex' ? T.attribute('skylight', 'vec3').mul(gain.y).mul(relief)
      : l.day === 'around' ? f.day.mul(max(float(0.25), float(0.92).add(dot(n, f.flow).mul(0.8)).add(n.y.mul(0.25))))
      : vec3(0);
    const lamps = !own || !source.night ? usual : via ? sharedOwn(usual, l.night?.from ?? null, l.channel, relief) : source.night.own(usual, l.night, l.channel, relief);
    const lit: N = lamps.add(sky.mul(rig.day)).toVar('heroLit');
    const base0 = rig.fill.mul(mix(0.6, 1.4, up));

    c.irradiance.assign((l.glass ? base0.add(lit.mul(0.25)) : lit.add(base0)).mul(Math.PI));
    const around = l.day === 'none' ? vec3(0) : l.even ? f.day.mul(rig.day).mul(T.materialReference('heroTint', 'vec2').y) : f.day.mul(rig.day);
    const near = own ? mix(lit, f.lamps.add(around), 0.6) : lit;
    const seen = near.mul(0.3).add(rig.fill).toVar();
    const mirror = (d: N, r: N): N => {
      const rise = d.y.mul(0.5).add(0.5), sharp = r.oneMinus();
      const shape = mix(float(1), mix(float(0.45), float(1.55), rise), mix(0.6, 1, sharp));
      const pane = smoothstep(0.5, 0.95, dot(d, f.flow)).mul(sharp).mul(0.8);
      return min(seen.mul(shape).add(f.day.mul(rig.day).mul(pane)), 6);
    };
    c.radiance.assign(vec3(0));
    if (base.clearcoat && base.clearcoatRadiance) base.clearcoatRadiance.assign(vec3(0));
    base.indirectRadiance(mirror, b);
    indirect.call(base, b);
  };
  replacesFill(base);
  return base;
}

export const CONTACT = 0.3;
export function contactMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.name = 'contact';
  (m as N).colorNode = patch ??= contactPatch();
  return m;
}
let patch: N = null;
function contactPatch(): N {
  const e = T.attribute('edge', 'vec3'), q = T.abs(T.uv()).sub(e.xy), d = T.length(max(q, 0)).add(min(max(q.x, q.y), 0));
  const fade = smoothstep(-0.15, CONTACT, d).oneMinus().toVar();
  return vec4(0, 0, 0, fade.mul(fade).mul(e.z));
}
