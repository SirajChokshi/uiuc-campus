import * as THREE from 'three/webgpu';
import { abs, attribute, cos, float, floor, max, mix, mod, normalLocal, normalize, positionGeometry, positionLocal, reference, sin, smoothstep, step, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import type { Instances } from './batch.ts';
import { HELM_MID, HELM_SPREAD } from './cabinfit/helm.ts';
import { lacquer } from './climb/bold/lacquer.ts';
import { batter, channelOf, finished, glassNode, reflectAround, roadFilm } from './coating.ts';
import { bandCode } from './bugdrive/stripped.ts';
import { bentMarks, dentBent } from './wreck/bendy/shading.ts';
import { crushHurt } from './drive-shader/gate.ts';
import { crush, fracture, mar, traces, wounds, type Traces } from './crumple.ts';
import { atlas } from './decals.ts';
import { L, RIG, SECTION } from './mesh.ts';
import { sheen } from './popin/parked-sheen.ts';
import { lensEase } from './rendering/emergency.ts';
import { unpack } from './popin/cars-dither.ts';
import { cabinLit, cabinOn, fillOf } from './climb/research/cabinglow.ts';
import { LEAD_BLOCK, LEAD_STEPS } from './nheavy/burnout.ts';

export const BIT = { head: 1, tail: 2, brake: 4, reverse: 8, left: 16, right: 32, emA: 64, emB: 128, on: 256 } as const;

export const nightU = uniform(0);
export const wetU = uniform(0);

type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;
const bit = (mask: F, b: number) => mod(floor(mask.add(0.5).div(b)), 2);
const is = (ch: F, k: number) => step(abs(ch.sub(k)), 0.5);



const col = attribute('vcol', 'vec3'), surf = attribute('surf', 'vec4'), rig = attribute('rig', 'vec4');

function glowOf(ch: F, mask: F, cabin = false) {
  const ease = lensEase(mask, nightU);
  return is(ch, L.head).mul(bit(mask, BIT.head).mul(6).mul(ease.head))
      .add(is(ch, L.drl).mul(bit(mask, BIT.on).mul(2.5)))
      .add(is(ch, L.tail).mul(max(bit(mask, BIT.tail).mul(3), bit(mask, BIT.brake).mul(12))))
      .add(is(ch, L.brake).mul(bit(mask, BIT.brake).mul(10)))
      .add(is(ch, L.reverse).mul(bit(mask, BIT.reverse).mul(4)))
      .add(is(ch, L.left).mul(bit(mask, BIT.left).mul(8)))
      .add(is(ch, L.right).mul(bit(mask, BIT.right).mul(8)))
      .add(is(ch, L.emA).mul(bit(mask, BIT.emA).mul(16).mul(ease.strobe)))
      .add(is(ch, L.emB).mul(bit(mask, BIT.emB).mul(16).mul(ease.strobe)))
      .add(is(ch, L.always).mul(1.5))
      .add(is(ch, L.cabin).mul(bit(mask, BIT.on).mul(nightU.mul(1.6).add(0.3))))
      .sub(cabin ? fillOf(ch).mul(cabinOn(bit(mask, BIT.on), nightU)) : float(0));
}

const rotX = (v: V, c: F, s: F) => vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c)));
function rotAbout(v: V, c: F, s: F, ky: F, kz: F) {
  const k = ky.mul(v.y).add(kz.mul(v.z)).mul(c.oneMinus());
  return vec3(v.x.mul(c).add(ky.mul(v.z).sub(kz.mul(v.y)).mul(s)), v.y.mul(c).add(kz.mul(v.x).mul(s)).add(ky.mul(k)), v.z.mul(c).sub(ky.mul(v.x).mul(s)).add(kz.mul(k)));
}

export const LEAN_PIVOT = 0.4;

function motion(inp: Instances, bending: boolean, rides = true) {
  const { lamp: lampA, move, lean } = inp;
  const section = floor(rig.w.add(0.5).div(SECTION)), code = bending ? rig.w.sub(section.mul(SECTION)) : rig.w,
    p = positionGeometry, door = is(code, RIG.door), c = vec3(rig.x, rig.y.mul(door.oneMinus()), rig.z);

  const block = floor(max(lampA.w, 0).add(4).div(LEAD_BLOCK)), lead = max(block.sub(1), 0).mul((Math.PI * 2) / LEAD_STEPS);
  const spin = lampA.w.sub(block.mul(LEAD_BLOCK)).mul(is(code, RIG.roll).add(is(code, RIG.steerRoll))).add(lead.mul(is(code, RIG.steerRoll))).add(move.z.mul(is(code, RIG.crank))).negate();
  const helm = is(code, RIG.helm);
  const turn = lampA.z.mul(is(code, RIG.steerRoll).add(is(code, RIG.steer).mul(code.sub(RIG.steer).mul(2.5).oneMinus()))).add((bending ? inp.ends.x : move.y).mul(helm)).add(rig.y.mul(door).mul(move.z));
  const sc = cos(spin), ss = sin(spin), tc = cos(turn), ts = sin(turn);
  const o = c.add(vec3(0, 0, (bending ? float(0) : move.y).mul(is(code, RIG.steerRoll))));
  const rake = mix(bending ? float(0) : move.w, code.sub(RIG.helm).mul(1 / HELM_SPREAD).add(HELM_MID), helm), ky = cos(rake), kz = sin(rake);
  const moved = rotAbout(rotX(p.sub(c), sc, ss).add(c).sub(o), tc, ts, ky, kz).add(o);
  const nrm = rotAbout(rotX(attribute('normal', 'vec3'), sc, ss), tc, ts, ky, kz);
  const sprung = is(code, RIG.roll).add(is(code, RIG.steerRoll)).oneMinus();
  const pitch = lean.x.mul(sprung), roll = lean.y.mul(sprung), ry = moved.y.sub(LEAN_PIVOT);
  const leanBy = vec3(ry.mul(roll).negate(), moved.x.mul(roll).sub(moved.z.mul(pitch)).add(lean.z.mul(sprung)), ry.mul(pitch));
  const arm = vec3(0, rig.x, rig.y), pedal = rotX(arm, cos(move.z), sin(move.z).negate()).sub(arm).mul(is(code, RIG.pedal));
  const out: V = moved.add(leanBy).add(pedal);
  const bend = () => {
    const folds = is(rig.w, SECTION).mul(step(0.01, rig.z)), fan = max(p.z.sub(rig.x).mul(rig.z), 0).min(1);
    const share = mix(section.mul(0.5), fan, folds), a = move.y.mul(share), b = lean.w.mul(share), hinge = vec3(0, 0, move.w);
    const turnBy = (q: V) => rotAbout(rotX(q, cos(b), sin(b)), cos(a), sin(a), float(1), float(0));
    const d = dentBent(inp, nrm, out);
    return [turnBy(d.at.sub(hinge)).add(hinge), turnBy(d.n)];
  };
  return (m: THREE.NodeMaterial) => {
    if (bending) {
      const key = m.customProgramCacheKey.bind(m);
      m.customProgramCacheKey = () => `${key()}:bend`;
      m.userData.noOcclude = true;
    }
    const setup = m.setupPosition.bind(m);
    m.setupPosition = (b) => {
      if (bending) { const [o, n] = bend(); positionLocal.assign(o); normalLocal.assign(n); return setup(b); }
      const c = crushHurt(crush, inp, nrm, out, rides);
      positionLocal.assign(out.add(c.move)); normalLocal.assign(normalize(nrm.add(c.tilt)));
      return setup(b);
    };
  };
}

export interface Skin { map: THREE.Texture; orm: THREE.Texture | null; normal: THREE.Texture | null; ao: boolean; alphaTest: number; double: boolean;   finish?: boolean;   cabin?: boolean }

const own = (k: 'map' | 'roughnessMap') => (reference(`material.${k}`, 'texture', null) as unknown as THREE.TextureNode).sample(uv());

type Look = THREE.Node<'vec3'>;
type Harm = ReturnType<typeof wounds> | null;
type Graph = Pick<THREE.MeshPhysicalNodeMaterial, 'colorNode' | 'roughnessNode' | 'metalnessNode' | 'emissiveNode'> & Partial<Pick<THREE.MeshPhysicalNodeMaterial, 'aoNode' | 'clearcoatNode' | 'clearcoatRoughnessNode'>> & { traces?: Traces };

function opaque(physical: boolean, skin: Skin | null, inp: Instances, look: Look, w: Harm, glossy = false, bent = false): Graph {
  const cut = skin?.alphaTest ? unpack(look) : null;
  if (cut) look = cut.look;
  const done = !!(skin?.finish && w);
  const carried = varying(vec4(inp.tint.xyz, glowOf(done ? channelOf(surf.w) : surf.w, inp.lamp.x, !done && !!skin?.cabin)));
  const tint = carried.xyz, glow = carried.w;
  const paint = step(1.5, surf.z), coat = surf.z.sub(paint.mul(2)), p = positionGeometry;
  const t = skin ? own('map') : texture(atlas(), uv());
  const albedo = col.mul(t.rgb);
  const burnt = smoothstep(0.9, 1.0, look.x);
  if (done && w) {
    const o = skin.orm ? own('roughnessMap') : null;
    return lacquer(finished({ t, tint, rough: o ? surf.x.mul(o.g) : surf.x, metal: o ? surf.y.mul(o.b) : surf.y, ao: o && skin.ao ? o.r : float(1), coat, paint, glow: glow.mul(w.alive), dirt: look.z, wet: wetU, w, burnt, detail: physical, sheen: glossy }), physical);
  }
  const wheel = step(0.5, rig.w).mul(step(rig.w, 2.5));
  const grime: F = physical ? (roadFilm(look.z.mul(1.6), wheel).film as F).mul(0.5) : smoothstep(0.7, 0.15, p.y).mul(look.z).mul(0.4);
  const base = mix(albedo, albedo.mul(tint), paint);
  let rough: F = surf.x, metal: F = surf.y, ao: F | null = null;
  if (skin?.orm) {
    const o = own('roughnessMap');
    rough = rough.mul(o.g); metal = metal.mul(o.b);
    if (skin.ao) ao = o.r;
  }
  const wear = max(burnt, grime);
  let s = { color: mix(base, vec3(0.17, 0.15, 0.13), grime) as V, rough: mix(mix(rough, rough.mul(0.6), wetU), float(0.8), wear), metal: metal.mul(wear.oneMinus()), coat: coat.mul(wear.oneMinus()), gloss: float(0.04), ao: ao ?? float(1) };
  let d: Traces | undefined;
  if (w) {
    d = traces(w, physical);
    const ch: F = channelOf(surf.w);
    const sheet = skin ? max(paint, smoothstep(0.75, 0.5, rough).mul(step(0.5, ch).oneMinus())) : paint;
    s = batter(d, s, sheet, undefined, { ao: physical || !!ao, coat: physical, gloss: physical }, true) as typeof s;
    if (physical) ao = s.ao;
  }
  const bus = bent ? bentMarks(inp, look.y, physical) : null;
  if (bus) { d = bus.traces; s = bus.lay(s, skin ? max(paint, smoothstep(0.75, 0.5, rough)) : paint) as typeof s; if (physical) ao = s.ao; }
  return {
    ...(ao && { aoNode: s.ao }), ...(d && { traces: d }),
    colorNode: vec4(mix(s.color, vec3(0.03), burnt.mul(0.8)), (cut ? cut.keep.mul(t.a) : float(1)) as F),
    roughnessNode: s.rough,
    metalnessNode: s.metal,
    emissiveNode: skin?.cabin ? cabinLit(w ? (glow as F).mul(w.alive) : bus ? (glow as F).mul(bus.alive) : glow, albedo.max(col.mul(0.6)), albedo, surf.w) : (skin ? albedo.max(col.mul(0.6)) : albedo).mul(w ? (glow as F).mul(w.alive) : bus ? (glow as F).mul(bus.alive) : glow),
    ...(physical && { clearcoatNode: s.coat, clearcoatRoughnessNode: s.gloss }),
  };
}

export class VehicleMaterials {
  private inp: Instances;
  private look: Look;
  private harm: Harm;
  private panes: ReturnType<typeof fracture>;
  private motion: Record<'rigid' | 'bend' | 'car', (m: THREE.NodeMaterial) => void>;
  private graphs = new Map<string, Graph>();
  glossy = false;

  constructor(inp: Instances) {
    this.inp = inp;
    this.panes = fracture(inp);
    const look = varying(vec4(inp.tint.w, ((inp.extra?.raw ?? inp.extra?.slot) as F | undefined) ?? inp.lamp.x, inp.move.x, bandCode(inp)));
    this.look = look.xyz;
    this.harm = wounds(inp, look.w, look.y);
    this.motion = { rigid: motion(inp, false), bend: motion(inp, true), car: motion(inp, false, false) };
  }

  solid(physical: boolean, skin?: Skin | null, bending = false) {
    const move = this.motion[bending ? 'bend' : skin?.finish ? 'car' : 'rigid'];
    const m = physical ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    const key = [physical, bending, skin && [skin.map.colorSpace, skin.orm?.colorSpace ?? '-', skin.ao && !!skin.orm, !!skin.alphaTest, !!skin.finish, !!skin.cabin]].join();
    let g = this.graphs.get(key);
    if (!g) this.graphs.set(key, (g = opaque(physical, skin ?? null, this.inp, this.look, bending ? null : this.harm, this.glossy && !physical, bending)));
    const { traces: d, ...nodes } = g, layer = physical ? null : nodes.clearcoatNode;
    if (layer) delete nodes.clearcoatNode;
    Object.assign(m, nodes);
    if (skin) {
      m.map = skin.map; m.roughnessMap = skin.orm;
      if (skin.normal) m.normalMap = skin.normal;
      if (skin.finish) {
        if (physical && skin.normal) (m as THREE.MeshPhysicalNodeMaterial).clearcoatNormalMap = skin.normal;
        for (const t of [skin.map, skin.orm, skin.normal]) if (t) t.anisotropy = 8;
      }
      if (skin.alphaTest) m.alphaTest = skin.alphaTest;
      if (skin.double) m.side = THREE.DoubleSide;
    }
    if (d) mar(m, d.fill, physical ? d.bend : null);
    if (physical) reflectAround(m);
    else if (layer) sheen(m, layer);
    move(m);
    return m;
  }

  clearGlass(share: number, bending = false) {
    const m = this.glass(bending);
    m.opacityNode = (m.opacityNode as F).mul(share);
    return m;
  }

  glass(bending = false) {
    const m = glassNode(this.look, bending ? null : this.panes, wetU, nightU);
    this.motion[bending ? 'bend' : 'rigid'](m);
    return m;
  }
}
