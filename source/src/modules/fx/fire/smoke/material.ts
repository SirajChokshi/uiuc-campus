import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { PREMULTIPLIED } from '../batch.ts';
import type { FireWorld } from '../layer.ts';
import { GRID, RIM, WISPS } from './atlas.ts';

type N = any;
const {
  Fn, attribute, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cos, depthToViewZ, diffuseColor, float, floor, int,
  length, max, mix, step, positionGeometry, positionView, positionViewDirection, positionWorld, sin, smoothstep, sqrt,
  texture, uniformArray, varying, vec2, vec3, vec4, viewportDepthTexture,
}: N = TSL;

const INV_PI = 1 / Math.PI;

interface Direct { lightDirection: N; lightColor: N; lightNode?: N; reflectedLight: { directDiffuse: N } }
interface Puff { lamp: N; n: N; thick: N; steam: N; ao: N; sun: N; sky: N; sunView: N; up: N }

function reachOf(p: Puff, l: N): N {
  const face = p.n.dot(l);
  const through = p.ao.mul(0.7).add(face.mul(0.3)).sub(p.thick.mul(0.1)).saturate();
  return through.mul(0.5).add(0.45).mul(face.add(0.2).saturate().mul(1.2).add(0.15));
}

export class SmokeLight extends THREE.LightingModel {
  readonly mistBeam = true;
  p: Puff;
  skip: unknown;
  constructor(p: Puff, skip: unknown) { super(); this.p = p; this.skip = skip; }
  override direct({ lightDirection: l, lightColor, lightNode, reflectedLight }: Direct) {
    if (this.skip && lightNode?.light === this.skip) return;
    const p = this.p, albedo: N = (diffuseColor as N).rgb;
    const mu = (positionViewDirection as N).negate().dot(l).saturate(), mu2 = mu.mul(mu), mu4 = mu2.mul(mu2);
    const through = mu4.mul(mu2).mul(p.thick.mul(0.9).oneMinus()).mul(p.steam.mul(0.9).add(0.3));
    const scatter = p.steam.mul(0.12).add(0.02);
    let shine: N = lightColor, body: N;
    if (lightNode?.light?.isDirectionalLight) {
      body = reachOf(p, l).mul(1.5).add(scatter).add(through).mul(mix(float(1), p.sun, smoothstep(0.8, 0.97, l.dot(p.sunView))));
    } else {
      const warm = smoothstep(1.25, 1.5, lightColor.x.div(max(lightColor.y, 1e-4))).mul(smoothstep(1.3, 1.6, lightColor.y.div(max(lightColor.z, 1e-4))));
      const twice = max(smoothstep(-0.1, 0.3, l.dot(p.up).negate()), smoothstep(0, 0.5, l.dot(p.lamp.xyz))).mul(warm).mul(p.lamp.w);
      shine = lightColor.div(max(lightColor.x, lightColor.y).mul(0.4).add(1)).mul(twice.oneMinus());
      body = p.n.dot(l).mul(0.6).add(0.5).saturate().mul(p.ao).add(scatter).add(through);
    }
    reflectedLight.directDiffuse.addAssign(shine.mul(body).mul(albedo).mul(INV_PI));
  }
  override indirect(builder: THREE.NodeBuilder) {
    const { irradiance, reflectedLight } = builder.context as N, p = this.p;
    const sky = p.n.dot(p.up).mul(0.45).add(0.8).mul(p.ao.mul(0.6).add(0.4)).mul(p.sky);
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul((diffuseColor as N).rgb).mul(sky).mul(INV_PI));
  }
}

class SmokeMaterial extends THREE.MeshStandardNodeMaterial {
  light: SmokeLight;
  constructor(light: SmokeLight) { super({ roughness: 1, metalness: 0 }); this.light = light; }
  override setupLightingModel() { return this.light as unknown as THREE.PhysicalLightingModel; }
  override setupDiffuseColor(builder: THREE.NodeBuilder) { super.setupDiffuseColor(builder); (diffuseColor as N).a.lessThan(0.012).discard(); }
  override setupOutput(builder: THREE.NodeBuilder, out: N) {
    const o = vec4(out).toVar() as N;
    const lit = (builder as N).fogNode ? (vec4(this.setupFog(builder, o)).toVar() as N).rgb : o.rgb;
    return vec4(lit.mul(o.a), o.a);
  }
}

export const VECS = 9;

export function trim(g: THREE.BufferGeometry, outline: Float32Array) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (let i = 0; i < 8; i++) { const x = outline[i * 2], y = outline[i * 2 + 1]; pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(i, 0); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
}

export function smokeMaterial(w: FireWorld, atlas: { shape: THREE.Texture; outline: Float32Array }) {
  const u = w.uniforms;
  const A: N = attribute('fx0', 'vec4'), C: N = attribute('fx1', 'vec4'), P: N = attribute('fx2', 'vec4');
  const L: N = attribute('fx3', 'vec4'), B: N = attribute('fx4', 'vec4'), E: N = attribute('fx5', 'vec4'), O: N = attribute('fx6', 'vec4'), G: N = attribute('fx7', 'vec4'), K: N = attribute('fx8', 'vec4');
  const corners: N = uniformArray(Array.from({ length: atlas.outline.length / 2 }, (_, i) => new THREE.Vector4(atlas.outline[i * 2], atlas.outline[i * 2 + 1], 0, 0)), 'vec4');
  const corner: N = corners.element(int(floor(P.y.add(0.5)).mul(8).add(attribute('uv', 'vec2').x).add(0.5)));
  const centre = A.xyz, size = A.w;
  const cam = cameraWorldMatrix as N;
  const right = cam.mul(vec4(1, 0, 0, 0)).xyz, up = cam.mul(vec4(0, 1, 0, 0)).xyz;
  const c = cos(P.x), s = sin(P.x);
  const flat = E.w;
  const lowest = max(B.x, max(O.w.sub(G.z.mul(0.4)), G.w).sub(size.mul(0.3).min(0.45)));
  const rise = up.y.mul(size).mul(flat.mul(0.45).oneMinus()).max(0.001);
  const cut = lowest.sub(centre.y).div(rise).min(0.45).mul(step(0.3, up.y)).sub(step(up.y, 0.3));
  const rx = corner.x.mul(c).sub(corner.y.mul(s)), ry = max(corner.x.mul(s).add(corner.y.mul(c)), cut);
  const q: N = vec2(rx.mul(c).add(ry.mul(s)), ry.mul(c).sub(rx.mul(s)));
  const off = right.mul(rx.mul(ry.min(0).mul(G.x).add(1))).add(up.mul(ry)).mul(size);
  const raw = centre.add(vec3(off.x.mul(flat.mul(0.5).add(1)), off.y.mul(flat.mul(0.45).oneMinus()), off.z.mul(flat.mul(0.5).add(1))));
  const pos = vec3(raw.x, raw.y.min(B.y.add(size.mul(0.05))).max(B.x.sub(0.05)), raw.z);

  const dist = length((cameraPosition as N).sub(centre));
  const near = smoothstep(size.mul(0.15).add(0.2), size.mul(0.35).add(size.mul(0.8).min(0.9).max(0.35)), dist);
  const reachOut = size.mul(0.5).add(0.1).min(1);
  const clear = smoothstep(B.z.mul(3).mul(reachOut).add(size.mul(0.2)), B.z.mul(7).mul(reachOut).add(size.mul(0.5)).add(reachOut), dist);
  const keep = near.mul(mix(float(1), clear, B.z.min(1)));

  let fire: N = vec3(0), close: N = float(0);
  for (const l of u.lights) {
    const to = l.at.xyz.sub(pos), d = length(to).max(0.05), dir = to.div(d);
    const fall = d.div(max(l.at.w, 0.1).mul(mix(float(0.2), float(0.9), u.night))).oneMinus().saturate();
    const k = l.color.w.div(l.color.w.mul(0.5).add(0.8)).mul(fall.mul(fall)).mul(smoothstep(0.1, 0.6, dir.y.negate()));
    fire = fire.add(l.color.rgb.mul(k));
    close = max(close, l.color.w.mul(10).saturate().mul(smoothstep(8, 18, d).oneMinus()));
  }
  const lit = rx.mul(u.sun.dot(right)).add(ry.mul(u.sun.dot(up))).mul(0.35).add(1);
  const rising = pos.y.sub(O.w).max(0).div(max(G.y, 0.01)).oneMinus().saturate();
  const fades = step(0.01, G.y).mul(u.night);
  fire = max(fire.mul(mix(float(1), rising.mul(rising), fades)), vec3(1, 0.42, 0.1).mul(rising.mul(rising).mul(fades).mul(0.9)));
  const vF0: N = varying(vec4(fire.mul(L.w).mul(vec3(1, 0.7, 0.45)).mul(mix(float(0.08), float(4), u.night)), L.x.mul(lit).min(1.1)));
  const vF: N = vF0.xyz, upView = (cameraViewMatrix as N).mul(vec4(0, 1, 0, 0)).xyz;

  const grain = max(float(0.22), float(0.5).div(size.max(0.05)));
  const shared = vec2(pos.x.mul(0.8).add(pos.z.mul(0.6)).mul(grain), pos.y.sub(u.time.mul(2)).mul(grain.mul(0.8)).add(pos.z.mul(0.8).sub(pos.x.mul(0.6)).mul(grain.mul(0.3))));
  const own = vec2(q.x.mul(1.1), q.y.mul(1.1)).add(vec2(P.y.mul(0.137).add(P.w.mul(0.02)), P.y.mul(0.23).sub(P.w.mul(0.06))));
  const field = mix(own, shared, smoothstep(0.5, 1.5, size));
  const teeth = sin(pos.x.mul(2.3).add(pos.z.mul(1.9)).add(u.time.mul(1.3))).mul(0.6).add(sin(pos.x.mul(4.1).sub(pos.z.mul(3.7)).sub(u.time.mul(2.1))).mul(0.4));
  const away = length(pos.xz.sub(K.xy)).sub(0.4).max(0);
  const foot = max(O.w.add(teeth.add(0.6).mul(G.z)).add(away.mul(K.z)), G.w);
  const vO0: N = varying(vec4((cameraViewMatrix as N).mul(vec4(O.xyz, 0)).xyz, foot));
  const vB0: N = varying(vec4(B.x, B.w, size, field.x));
  const vQ0: N = varying(vec4(q, P.x, P.y)), vQ: N = vec4(vQ0.xy, cos(vQ0.z), sin(vQ0.z)), vC: N = varying(vec4(C.rgb, C.a.mul(keep)));
  const vQ1: N = varying(vec4(L.y, L.z, close, field.y)), vW: N = vec4(upView.negate().add(vec3(0, 0, 0.3)).normalize(), vQ1.z);
  const moon = vec3(0.03, 0.036, 0.05).mul(u.night).mul(u.glow).mul(u.shade).mul(K.w);
  const vP0: N = varying(vec4(E.xyz.div(E.x.add(1)).mul(max(C.rgb, vec3(0.08))).add(moon), P.z)), vP: N = vec4(vQ0.w, vP0.w, 0, vB0.z.mul(0.5).clamp(0.04, 2));
  const vL: N = vec3(vF0.w, vQ1.x, vQ1.y), vB: N = vec4(vB0.xyz, vO0.w);
  const vE: N = vP0.xyz, vO: N = vO0.xyz;
  const tile = floor(vP.x.add(0.5)), wisp = step(WISPS - 0.5, tile);
  const steam = vL.z;

  const n1: N = texture(w.noise, vec2(vB0.w, vQ1.w)).level(0.5).toVar();
  const warp = vec2(n1.r.sub(0.5), n1.a.sub(0.5)).mul(0.1);
  const uv = vQ.xy.add(warp).add(0.5).clamp(0.02, 0.98);
  const at = vec2(tile.sub(floor(tile.div(GRID)).mul(GRID)), floor(tile.div(GRID))).add(uv).div(GRID);
  const shape: N = texture(atlas.shape, at).toVar();

  const loose = max(wisp, steam);
  const body = shape.a.mul(mix(float(2.1), float(1.2), loose)).add(n1.r.sub(0.5).mul(0.4)).add(n1.a.sub(0.5).mul(0.35)).add(n1.b.sub(0.5).mul(0.1)).sub(vP.y).toVar();
  const rim = smoothstep(0.18, RIM, length(vQ.xy)).oneMinus();
  const core = smoothstep(0.02, mix(float(0.6), float(0.95), loose), body);
  const veil = smoothstep(-0.12, 0.5, body).mul(smoothstep(0.2, 0.85, n1.a.add(n1.r.mul(0.3)))).mul(0.5);
  const cover = max(core, veil).mul(rim).mul(smoothstep(0, 0.3, shape.a));

  const root = smoothstep(vB.w, vB.w.add(size.mul(0.2).add(size.mul(0.5).min(0.3))), (positionWorld as N).y.add(n1.g.sub(0.5).mul(size.mul(0.6).min(0.9))));
  let fade: N = cover.mul(vC.a).mul(root);
  fade = fade.mul(smoothstep(0, 0.6, (positionWorld as N).y.sub(vB.x).div(vP.w)));
  if (w.softDepth) {
    const sceneZ = Fn(({ camera }: N) => depthToViewZ(viewportDepthTexture(), cameraNear, cameraFar, camera))();
    fade = fade.mul(smoothstep(0, 1, (positionView as N).z.sub(sceneZ).div(vP.w)));
  }

  const bump = vec2(n1.r.sub(0.5), n1.b.sub(0.5)).mul(0.6);
  const tn = shape.xy.mul(2).sub(1).add(bump).mul(wisp.mul(0.5).oneMinus());
  const nxy = vec2(tn.x.mul(vQ.z).sub(tn.y.mul(vQ.w)), tn.x.mul(vQ.w).add(tn.y.mul(vQ.z)));
  const nz = sqrt(max(nxy.dot(nxy).oneMinus(), 0.06));
  const normal = vec3(nxy, nz).add(vO.mul(0.9)).normalize().toVar();
  const ao = mix(shape.z, float(0.8), wisp.mul(0.6)).mul(n1.r.mul(1.1).add(0.5)).saturate().toVar();
  const thick = smoothstep(0.1, 0.8, body).mul(loose.mul(0.4).oneMinus()).toVar();
  const sunView = (cameraViewMatrix as N).mul(vec4(u.sun, 0)).xyz.normalize();
  const puff: Puff = { lamp: vW, n: normal, thick, steam, ao, sun: vL.x, sky: vL.y, sunView, up: upView };
  const light = new SmokeLight(puff, w.lamp);
  const m = new SmokeMaterial(light);
  w.plumes?.attach(light, centre);

  m.positionNode = pos;
  m.normalNode = normal;
  m.colorNode = vec4(vC.rgb.mul(n1.b.mul(0.2).add(0.9)).mul(mix(vec3(1), vec3(1.6, 1.7, 1.9), u.night.mul(steam.oneMinus()))), 1);
  m.opacityNode = fade.saturate();

  const under = smoothstep(0, 0.8, normal.dot(vW.xyz).mul(0.6).add(vO.dot(vW.xyz).mul(0.2)).add(0.4));
  const caught = max(vC.rgb, vec3(mix(float(0.08), float(0.11), u.night)));
  const inner = vec3(1, 0.28, 0.04).mul(vB.y).mul(ao.oneMinus().mul(0.6).add(0.2)).mul(n1.g.add(0.3));
  const warmLit = vF.mul(under).mul(ao.mul(0.7).add(0.4)).mul(0.9).mul(caught).add(inner);
  const glow = warmLit.div(warmLit.x.mul(mix(float(4), float(1.2), u.night)).add(1));
  m.emissiveNode = glow.mul(u.glow).mul(u.shade).add(vE.mul(ao.mul(1.1).add(0.15)).mul(normal.dot(upView).mul(0.4).add(0.9)));
  Object.assign(m, PREMULTIPLIED);
  return m;
}
