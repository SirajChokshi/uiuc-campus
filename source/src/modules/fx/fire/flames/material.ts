import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { dropEmpty } from '../../drive-fx/shade.ts';
import { PREMULTIPLIED } from '../batch.ts';
import type { FireWorld } from '../layer.ts';
import { RAMP_MAX } from './ramp.ts';

type N = any;
const {
  Fn, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraWorldMatrix, cos, depthToViewZ, float, length, max, mix,
  positionGeometry, positionView, positionWorld, select, sin, smoothstep, step, texture, varying, vec2, vec3, vec4, viewportDepthTexture,
}: N = TSL;

export const SHEET = 0, LICK = 1, BALL = 2, JET = 3, ROLL = 5;
export const WICK = 6, WICKS = 7;
export const WALL = 8;
export const BROAD = 9, BROAD_ROLL = 10;
export const FLAME_VECS = 8, BED_VECS = 6;

export const ROOT = 0.12;

class FlameMaterial extends THREE.MeshBasicNodeMaterial {
  additive: N = float(0.3);
  constructor() { super(); this.userData.weather = false; Object.assign(this, PREMULTIPLIED); }
  override setupDiffuseColor(builder: THREE.NodeBuilder) { super.setupDiffuseColor(builder); dropEmpty(); }
  override setupOutput(_builder: THREE.NodeBuilder, out: N) {
    const o = vec4(out).toVar() as N, cover = o.a.mul(this.additive.oneMinus());
    let lit: N = o.rgb.mul(o.a);
    if ((_builder as N).fogNode) {
      const fogged = (v: number) => { (TSL as N).output.assign(vec4(v, v, v, 1)); return vec4((TSL as N).isolate((_builder as N).fogNode)).rgb.toVar(); };
      const haze = fogged(0), through = fogged(1).g.sub(haze.g).saturate();
      lit = lit.mul(through).add(haze.mul(cover));
    }
    return vec4(lit, cover);
  }
}

const heat0 = (d: N): N => d.mul(1.5).saturate();
const attr = (n: number): N => attribute(`fx${n}`, 'vec4');

function rampOf(ramp: THREE.Texture, t: N, tint: N, night: N) {
  const c: N = (texture(ramp, vec2(t.clamp(0.01, 0.99), night.mul(0.5).add(0.25))) as N).level(0).rgb;
  const fire = c.mul(c).mul(RAMP_MAX);
  const k = t.saturate();
  const dyed = mix(tint.rgb, vec3(1), k.mul(k).mul(k).mul(0.5)).mul(k.mul(k).mul(2).add(0.3));
  return mix(fire, dyed, tint.a);
}

function softEdge(w: FireWorld, reach: N, floor: N) {
  if (!w.softDepth) return positionWorld.y.sub(floor).div(reach).add(0.5).saturate();
  const sceneZ = Fn(({ camera }: N) => depthToViewZ(viewportDepthTexture(), cameraNear, cameraFar, camera))();
  return positionView.z.sub(sceneZ).div(reach).saturate();
}

const fitOf = (kind: N, t: N, taper: N): N => {
  const sheet = step(kind, 0.5).add(step(4.5, kind).mul(step(kind, 5.5)));
  const lick = step(0.5, kind).mul(step(kind, 1.5)), ball = step(1.5, kind).mul(step(kind, 2.5));
  const wick = step(5.5, kind).mul(step(kind, 6.5)), wall = step(7.5, kind).mul(step(kind, 8.5)), broad = step(8.5, kind);
  const e = t.mul(2).sub(1), oval = e.mul(e).oneMinus().max(0).sqrt().mul(0.6).add(0.4);
  const cone = float(0.88).sub(t.mul(taper.mul(0.25).add(0.3)));
  return float(1).sub(cone.oneMinus().mul(sheet)).sub(float(0.2).add(t.mul(0.4)).mul(broad)).sub(oval.oneMinus().mul(ball))
    .sub(oval.mul(0.8).oneMinus().mul(lick)).sub(float(0.15).mul(wick)).sub(float(0.1).mul(wall));
};

export function flameMaterial(w: FireWorld, ramp: THREE.Texture) {
  const A = attr(0), B = attr(1), C = attr(2), D = attr(3), E = attr(4), F = attr(5), G = attr(6), H = attr(7);
  const q: N = (positionGeometry as N).xy, kind = B.w;
  const isBall = step(1.5, kind).mul(step(kind, 2.5));
  const isJet = step(2.5, kind).mul(step(kind, 3.5)), isRoll = step(4.5, kind).mul(step(kind, 5.5)).add(step(9.5, kind)), isBroad = step(8.5, kind).mul(step(kind, 9.5));
  const right: N = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, up: N = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const toCam = cameraPosition.sub(A.xyz), dist = max(length(toCam), 1e-3), view = toCam.div(dist);
  const len = max(length(B.xyz), 1e-4);
  const t = q.y.add(0.5);
  const base = A.xyz.sub(B.xyz.mul(0.5));
  const edge = H.w.clamp(0.08, 0.8);
  const rollAt = (k: N): N => {
    const over = smoothstep(edge, 1, k).mul(0.7).add(smoothstep(edge, edge.add(0.4).min(1), k).mul(0.3));
    const out = smoothstep(0, edge.mul(0.8), k).mul(smoothstep(edge, edge.add(0.3).min(1), k).oneMinus());
    return base.add(vec3(B.x.mul(over), B.y.mul(k), B.z.mul(over))).add(C.xyz.mul(out));
  };
  const bendAt = (k: N): N => {
    const j = k.mul(1 + ROOT).sub(ROOT), c = k.max(0);
    return mix(base.add(B.xyz.mul(j)).add(C.xyz.mul(c.mul(c))), rollAt(k.mul(1 + ROOT * 0.4).sub(ROOT * 0.4)), isRoll);
  };
  const spine = bendAt(t).toVar(), tangent = bendAt(t.add(0.04)).sub(spine).toVar();
  const way = tangent.div(max(length(tangent), 1e-4));
  const along = way.sub(view.mul(way.dot(view))), facing = length(along);
  const flat = mix(up, along.div(max(facing, 1e-3)), smoothstep(0.05, 0.45, facing));
  const lift = flat.div(max(length(flat), 1e-3));
  const side0 = lift.cross(view), side = select(length(side0).greaterThan(1e-3), side0.div(max(length(side0), 1e-3)), right);
  const fit = fitOf(kind, t, E.w);
  const wide = A.w.mul(mix(float(1), mix(0.45, 1.2, t), isJet)).mul(fit);
  const endOn = facing.oneMinus().mul(H.x).mul(0.7).mul(isRoll.mul(0.7).oneMinus()).mul(isBroad.mul(0.6).oneMinus());
  const sheet = spine.add(side.mul(q.x.mul(wide))).add(lift.mul(q.y.add(isRoll.add(isBroad).mul(0.45)).mul(endOn))).add(view.mul(H.x.mul(0.08)));
  const cr = cos(H.w), sr = sin(H.w);
  const ball = A.xyz.add(right.mul(q.x.mul(cr).sub(q.y.mul(sr))).add(up.mul(q.x.mul(sr).add(q.y.mul(cr)))).mul(A.w)).add(view.mul(A.w.mul(0.15)));

  const m = new FlameMaterial();
  m.positionNode = mix(sheet, ball, isBall);
  const near = smoothstep(0.15, max(A.w.mul(0.6), 0.5), dist).mul(smoothstep(0.3, 3, dist).mul(H.z).add(H.z.oneMinus()));
  const v0: N = varying(vec4(q.x.mul(2), t, kind, C.w));
  const v1: N = varying(vec4(D.x, D.y.mul(near), D.z, D.w));
  const v2: N = varying(vec4(E.xy, E.z, fit));
  const v3: N = varying(F);
  const v4: N = varying(G);
  const v5: N = varying(vec4(A.w, len.add(length(C.xyz).mul(0.6)), E.w, mix(H.w, float(1.4), isRoll)));
  const uv0 = vec2(q.x.mul(fit).mul(A.w), t.mul(v5.y)).mul(E.z).add(E.xy);
  const broad0 = step(8.5, kind);
  const w0: N = (texture(w.noise, vec2(uv0.x.mul(0.6), uv0.y.mul(0.45).mul(broad0.mul(0.3).add(1)).sub(D.z.mul(0.6))).add(C.w.mul(0.3))) as N).level(0);
  const w1: N = varying(w0);
  const v6: N = varying(vec2(G.w, w.uniforms.shade.mul(w.uniforms.glow)));

  const x = v0.x.mul(v2.w), y = v0.y, seed = v0.w, flow = v1.z, puff = v1.w, tear = v6.x, gain = v6.y;
  const ball2 = step(1.5, v0.z).mul(step(v0.z, 2.5)), lick2 = step(0.5, v0.z).mul(step(v0.z, 1.5));
  const jet2 = step(2.5, v0.z).mul(step(v0.z, 3.5)), point2 = step(5.5, v0.z).mul(step(v0.z, 6.5)), candle2 = step(5.5, v0.z).mul(step(v0.z, 7.5)), wall2 = step(7.5, v0.z).mul(step(v0.z, 8.5)), broad2 = step(8.5, v0.z);
  const noise = (uv: N): N => texture(w.noise, uv);

  const uv = vec2(x.mul(v5.x).mul(0.5), y.mul(v5.y)).mul(v2.z).add(v2.xy).toVar();
  const stretch = broad2.mul(0.3).add(1);
  const warp = vec2(w1.a.sub(0.41).mul(0.9), w1.b.sub(0.5).mul(0.3).add(w1.r.sub(0.47).mul(0.5))).mul(broad2.mul(0.3).add(1)).mul(mix(float(0.4), float(1), y)).mul(mix(float(1), float(0.2), point2)).toVar();
  const w2: N = noise(vec2(uv.x.mul(1).mul(broad2.mul(0.25).oneMinus()).add(seed), uv.y.mul(0.7).mul(stretch).sub(flow.mul(1.1))).add(warp)).toVar();
  const fine = w2.b.sub(0.5).mul(1.2).add(w1.g.sub(0.62).mul(0.5)).add(w1.b.sub(0.5).mul(0.45)).mul(broad2.mul(0.2).oneMinus()).add(w2.r.sub(0.47).mul(0.6)).add(w1.r.sub(0.47).mul(0.2).mul(broad2)).toVar();
  const turb = w2.g.sub(0.62).mul(1.3).add(w2.a.sub(0.41).mul(1.5)).add(fine).toVar();

  const swell = sin(puff.sub(y.mul(5))).mul(0.05).mul(smoothstep(0.05, 0.5, y));
  const lobes = sin(y.mul(9).sub(puff.mul(1.5)).add(seed.mul(20))).mul(0.09).add(w1.r.sub(0.47).mul(0.35));
  const taper = float(0.7).mul(y.mul(v5.z.mul(0.45).add(0.4)).oneMinus().max(0.05)).add(lobes.mul(0.35).mul(y));
  const bulge = smoothstep(0, 0.3, y).mul(0.28).add(0.38).sub(y.mul(y).mul(0.2)).add(lobes.mul(1.3));
  const broad = float(0.65).sub(y.mul(0.5)).add(lobes.mul(0.4).mul(y));
  const width = mix(mix(taper.add(swell), bulge, wall2), broad, broad2).max(0.08);
  const lean = w1.a.sub(0.41).mul(wall2.mul(0.4).add(0.5)).mul(y).add(w2.a.sub(0.41).mul(0.3).mul(y)).add(sin(y.mul(seed.mul(6).add(3)).sub(puff).add(seed.mul(20))).mul(0.1).mul(y)).add(seed.sub(0.5).mul(0.2).mul(y.mul(y)));
  const across = abs(x.add(lean)).div(width);
  const body = across.mul(across).oneMinus().max(-1).mul(0.8).add(0.15).add(broad2.mul(0.15));
  const split = smoothstep(seed.mul(0.15).add(0.1), seed.mul(0.2).add(0.35), y);
  const ridge = sin(x.add(lean).mul(v5.w.mul(seed.mul(1.5).add(2.5))).add(w1.a.mul(11)).add(w2.r.mul(3)).add(seed.mul(15)).add(y.mul(seed.mul(6).sub(3)))).mul(0.5).add(0.5);
  const ridge2 = sin(x.add(lean).mul(v5.w.mul(5)).add(w2.a.mul(10)).add(seed.mul(5)).sub(y.mul(3)).add(sin(puff).mul(0.4))).mul(0.5).add(0.5);
  const licks = max(ridge.mul(sin(seed.mul(31)).mul(0.2).add(0.85)), ridge2.mul(sin(seed.mul(47)).mul(0.2).add(0.75))).sub(0.55);
  const rooted = body.add(turb.mul(split.mul(0.5).add(0.2).add(wall2.mul(0.25)).sub(broad2.mul(0.08))).mul(tear)).add(licks.mul(split).mul(broad2.mul(0.3).oneMinus()).mul(wall2.mul(0.4).oneMinus()).mul(0.85)).sub(y.mul(broad2.mul(0.05).add(0.65)).mul(y.mul(0.6).add(0.4)));
  const lick = x.mul(x).mul(2.2).add(y.sub(0.45).mul(2).mul(y.sub(0.45).mul(2))).oneMinus().mul(0.8).add(turb.mul(0.5)).sub(0.1);
  const jet = x.mul(x).mul(1.3).oneMinus().mul(0.85).add(0.1).add(turb.mul(y.mul(0.6).add(0.15))).sub(y.mul(0.8));
  const point = x.mul(x).div(max(sin(y.mul(3.14).mul(0.85).add(0.25)).mul(0.6), 0.1)).oneMinus().mul(0.8).add(turb.mul(0.1)).sub(y.mul(0.4));
  const r = length(vec2(x, y.mul(2).sub(1)));
  const roll = w2.r.sub(0.47).mul(0.8).add(w2.g.sub(0.62).mul(0.8)).add(w2.b.sub(0.5).mul(0.5)).add(w1.a.sub(0.41).mul(0.6));
  const blob = r.mul(r).oneMinus().mul(0.95).add(roll.mul(0.75)).sub(tear);
  const bite = w2.b.sub(0.5).mul(0.12);
  const rim = smoothstep(0.96, 0.66, abs(v0.x).add(bite)).mul(smoothstep(0.96, 0.78, y.add(bite))).mul(smoothstep(0.03, ROOT * 1.8, y.add(bite.mul(0.5)).sub(wall2.add(broad2).mul(x.mul(x).mul(0.2).add(0.03))).sub(broad2.mul(w2.a.sub(0.41).mul(0.3)))));
  const ring = smoothstep(0.96, 0.65, r.add(bite));
  const bound = mix(rim, ring, ball2).toVar();
  let d: N = mix(rooted, lick, lick2);
  d = mix(d, jet, jet2);
  d = mix(d, point, point2);
  d = mix(d, blob, ball2).sub(bound.oneMinus().mul(0.7)).toVar();

  const streaks = w2.g.sub(0.62).mul(0.75).add(fine.mul(0.85)).add(w2.a.sub(0.41).mul(0.6)).add(licks.mul(0.12));
  const heart = smoothstep(0.1, 0.9, d).mul(smoothstep(0.7, 0.1, y.mul(ball2.oneMinus())).mul(0.5).add(0.5));
  const raw = heart.mul(0.75).add(heart.mul(heart).mul(0.18)).add(0.05).add(w.uniforms.night.mul(0.03)).add(streaks.mul(broad2.mul(0.1).oneMinus()).mul(0.85)).mul(v1.x.min(1.3)).max(0);
  const over = raw.sub(0.78).max(0);
  const heat = raw.min(0.78).add(over.mul(0.22).div(over.add(0.2))).toVar();
  let col: N = rampOf(ramp, heat, v3, w.uniforms.night);
  const gold = mix(vec3(1.3, 0.55, 0.05), vec3(2.2, 1.4, 0.3), smoothstep(0.1, 0.6, d));
  col = mix(col, mix(gold, vec3(2.8, 2.2, 0.9), smoothstep(0.5, 0.8, d)), candle2.mul(v3.a.oneMinus()));
  const blue = v4.x.mul(smoothstep(mix(float(0.35), float(0.2), candle2), 0.02, y)).mul(ball2.oneMinus()).mul(lick2.oneMinus());
  col = mix(col, vec3(0.12, 0.35, 1.8).mul(heat.add(0.4)), blue);
  const top = smoothstep(broad2.mul(0.1).add(0.75), 1, y.add(w2.a.sub(0.41).mul(0.4))).mul(ball2.oneMinus()).mul(jet2.oneMinus()).mul(candle2.oneMinus());
  const soot = v4.y.mul(top.mul(0.8).add(smoothstep(0.3, 0.05, heat).mul(split).mul(0.15).mul(ball2.oneMinus())).add(ball2.mul(0.6).mul(smoothstep(0.6, 0.1, heat)))).saturate();
  const edgeFade = smoothstep(0, mix(float(0.42), float(0.35), candle2), d);
  const cover = edgeFade.mul(smoothstep(0, 1, bound)).mul(top.mul(v4.y).mul(0.75).oneMinus()).toVar();
  m.colorNode = col.mul(soot.mul(0.9).oneMinus()).mul(gain).add(vec3(0.03, 0.027, 0.025).mul(soot).mul(w.uniforms.night.mul(0.8).oneMinus()));
  const soft = smoothstep(0, 1, softEdge(w, max(v4.z.mul(mix(float(1.5), float(1), candle2)), 0.01), w.softDepth ? 0 : varying(H.y)));
  m.opacityNode = cover.mul(v1.y).mul(soft).saturate();
  m.additive = mix(float(0.03), float(0.1), w.uniforms.night).mul(heat).mul(max(max(candle2, v3.a), float(0.5))).mul(soot.oneMinus());
  return m;
}

export function bedMaterial(w: FireWorld, ramp: THREE.Texture) {
  const A = attr(0), B = attr(1), C = attr(2), D = attr(3), E = attr(4), F = attr(5);
  const q: N = (positionGeometry as N).xy;
  const m = new FlameMaterial();
  m.positionNode = A.xyz.add(B.xyz.mul(q.x.mul(A.w))).add(C.xyz.mul(q.y.mul(B.w)));
  const dist = length(cameraPosition.sub(A.xyz));
  const v0: N = varying(vec4(q.x.mul(2), q.y.mul(2), C.w, smoothstep(0.1, 0.6, dist)));
  const v1: N = varying(D), v2: N = varying(E), v3: N = varying(vec4(F.x, F.y.mul(A.w), F.y.mul(B.w), F.w));
  const noise = (uv: N): N => texture(w.noise, uv);
  const uv = vec2(v0.x.mul(v3.y), v0.y.mul(v3.z)).mul(0.5).add(v0.z.mul(3.7));
  const a: N = noise(uv.mul(0.6)).toVar();
  const b: N = noise(uv.mul(1.3).add(vec2(a.a, a.r).mul(0.25)).add(vec2(v1.z.mul(0.03), v1.z.mul(-0.02)))).toVar();
    const r = length(vec2(v0.x, v0.y));
  const inside = v1.w.sub(r).add(a.a.sub(0.41).mul(0.5)).add(a.r.sub(0.47).mul(0.3)).min(float(0.95).sub(r).mul(1.5).add(b.b.sub(0.5).mul(0.4)));
  const mask = smoothstep(0, 0.25, inside).mul(smoothstep(1, 0.85, r)).toVar();
  const cracks = smoothstep(0.66, 0.8, b.g).add(smoothstep(0.6, 0.8, b.r).mul(0.6)).add(smoothstep(0.62, 0.75, a.r).mul(0.3));
  const breathe = sin(v1.z.mul(2.5).add(a.a.mul(9))).mul(0.08).add(b.b.sub(0.5).mul(0.2));
  const heat = cracks.mul(0.65).add(breathe).mul(v1.x).mul(smoothstep(0, 0.4, inside).mul(0.5).add(0.5)).clamp(0, 1).toVar();
  const col = mix(rampOf(ramp, heat, v2, w.uniforms.night), vec3(0.1, 0.3, 1.4), v3.x);
  m.colorNode = col.mul(smoothstep(0.08, 0.3, heat)).mul(w.uniforms.shade).mul(w.uniforms.glow).add(vec3(0.03, 0.025, 0.02).mul(w.uniforms.night.mul(0.8).oneMinus()));
  m.opacityNode = mask.mul(v1.y).mul(v0.w).mul(max(v3.w, smoothstep(0.1, 0.4, heat))).mul(softEdge(w, float(0.04), float(-1e4))).saturate();
  m.additive = v3.y.mul(0.08);
  return m;
}
