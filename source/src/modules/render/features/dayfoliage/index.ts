import * as THREE from 'three/webgpu';
import { defineFeature } from '../../features.ts';
import { T, If, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, fract, sin, type N } from '../../tsl.ts';
import { DAYFOLIAGE, LOOK, daylight, warmth, type Kind, type Tone } from './look.ts';




const lum = (c: N): N => T.luminance(c);
const u4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
const OPEN_GROUND = new Set(['world.trails.ground', 'world.horizon', 'grass']);

export function greenery(b: N, model: N): { kind: Kind; marked: boolean } | null {
  const m = b.material, g = b.geometry;
  if (m.transparent || !g) return null;
  if (m.userData?.grass === true || String(b.object?.name ?? '').startsWith('nature:grass')) return { kind: 'lawn', marked: false };
  if (model?.crownLight) return { kind: 'crown', marked: false };
  if (m.leaf?.isNode) return { kind: g.attributes.iD ? 'crown' : 'plant', marked: false };
  if ((m.name === 'world.ground' || m.name === 'world.far') && g.attributes.wcol) return { kind: 'lawn', marked: true };
  if (OPEN_GROUND.has(m.name)) return { kind: 'lawn', marked: false };
  return null;
}

function greenOf(c: N): N {
  const g = max(c.g, 0.004).reciprocal();
  return smoothstep(-0.1, 0.12, c.g.sub(c.r).mul(g)).mul(smoothstep(0.12, 0.4, c.g.sub(c.b).mul(g)));
}

function drift(p: N, f: number): N {
  const q = p.mul(f);
  const a = sin(q.x.add(sin(q.y.mul(0.71).add(1.3)).mul(1.6)));
  const c = sin(q.y.mul(1.23).sub(q.x.mul(0.37)).add(sin(q.x.mul(0.53).add(4.1)).mul(1.4)));
  return a.mul(0.55).add(c.mul(0.45));
}

function own(at: N): N {
  const p = fract(vec3(at.x, at.y, at.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p.add(dot(p, p.yxz.add(33.33)));
  return fract(q.xxy.add(q.yzz).mul(q.zyx)).mul(2).sub(1);
}

function masses(p: N): N {
  const a = sin(dot(p, vec3(1.3, 0.9, 0.7)).add(sin(p.y.mul(1.1).add(p.z.mul(0.8))).mul(1.5)));
  const c = sin(dot(p, vec3(-0.8, 1.2, 1.5)).add(sin(p.x.mul(0.9)).mul(1.5)));
  return a.mul(0.6).add(c.mul(0.6));
}

function recolour(c: N, warm: N, keep: N, gain: N, calm: N, w: N): N {
  const y = max(lum(c), 1e-5).toVar();
  const q = c.div(y).toVar();
  const gap = max(q.g.sub(q.r), 0).toVar(), span = max(q.g.sub(q.b), 0);
  const even = min(span.mul(0.55), gap.mul(1.6));
  const o0 = vec3(max(q.r.add(mix(gap, even, 0.5).mul(warm)), 0), q.g, q.b).toVar();
  const o = o0.div(lum(o0)).toVar();
  const vivid = smoothstep(0.55, 0.95, o.g.sub(o.b).div(max(o.g, 1e-3)));
  const out = max(mix(vec3(1), o, max(keep.sub(vivid.mul(calm)), 0)), 0).mul(y.mul(gain));
  return mix(c, out, w);
}

export default defineFeature({
  name: 'dayfoliage',
  order: 39.5,
  on: ['high', 'ultra'],
  create(h) {
    if (DAYFOLIAGE <= 0) return null;
    const day = u4();
    const U = {} as Record<Kind, { sun: N; shade: N; spread: N; hold: N; dim: N }>;
    const put = (u: N, t: Tone, w: number) => u.value.set(t.warm, t.keep, t.gain, w);
    const load = () => {
      for (const k of Object.keys(LOOK) as Kind[]) {
        const g = LOOK[k], u = (U[k] ??= { sun: u4(), shade: u4(), spread: u4(), hold: u4(), dim: u4() });
        put(u.sun, g.sun, g.calm); put(u.shade, g.shade, g.conifer);
        u.spread.value.set(g.vary, g.mottle, g.rich, g.clump); u.hold.value.set(g.far, 1 / g.knee, g.ease, 0);
        u.dim.value.set(g.low, g.lift, 0, 0);
      }
    };
    load();

    return {
      solve(s) {
        const y = h.env.sunDirection.y, D = s.direct;
        const white = (0.2126 * D[0] + 0.7152 * D[1] + 0.0722 * D[2]) * Math.max(y, 0.25) / Math.PI;
        const clear = 1 - Math.min(1, Math.max(0, s.deck));
        day.value.set(daylight(y, DAYFOLIAGE, s.deck), warmth(y), 1 / Math.max(white, 1e-3), (1 + 20 * (1 - clear)) / Math.max(s.ambient, 0.01));
      },
      lit(b, model) {
        const f = greenery(b, model);
        if (!f) return;
        const c = b.context, R = c.reflectedLight, u = U[f.kind], m = b.material;
        const alb = vec3(T.diffuseColor.rgb).toVar();
        let w: N = greenOf(alb).mul(day.x).mul(float(c.envInside).oneMinus());
        if (f.marked) w = w.mul(saturate(float(0.037).sub(T.specularColor.g).mul(1 / 0.007)));
        else if (m.leaf?.isNode) w = w.mul(saturate(float(m.leaf)));
        w = w.toVar();

        const dist = T.length(T.positionWorld.sub(T.cameraPosition)).toVar();
        const far = smoothstep(f.kind === 'lawn' ? 8 : 40, f.kind === 'lawn' ? 60 : 160, dist).toVar();
        let v: N;
        if (f.kind !== 'lawn' && b.geometry.attributes.iA?.itemSize === 4) {
          const at = T.attribute('iA', 'vec4');
          const inner = m.mass ? masses(vec3(T.positionWorld)).mul(smoothstep(50, 110, T.length(at.xyz.sub(T.cameraPosition))).oneMinus()) : float(0);
          v = vec4(T.varying(vec4(own(at.xz), inner))).toVar();
        } else if (f.kind === 'lawn') {
          const p = vec2(T.positionWorld.xz).toVar(), fine = drift(p.yx.add(17), 0.55).toVar();
          const broad = drift(p, 0.16).toVar(), other = drift(p.add(40), 0.23).toVar();
          v = vec4(broad.mul(0.7).add(fine.mul(0.5)), other.mul(0.6).add(fine.mul(0.6)).sub(broad.mul(0.3)), other.negate(), 0).toVar();
        } else v = vec4(drift(T.positionWorld.xz, 0.3).xxx, 0).toVar();

        If(w.greaterThan(0.001), () => {
          const D = max(R.directDiffuse, 0).toVar(), I = max(R.indirectDiffuse, 0).toVar();
          const key = c.envKey ? min(max(c.envKey, 0), D).toVar() : null;
          const total = D.add(I).toVar();
          const all = max(lum(total), 1e-5).toVar();
          const share = (key ? saturate(lum(key).div(all).mul(1.25)) : float(0.5)).toVar();
          const t = mix(u.shade.xyz, u.sun.xyz, share).toVar();
          const inner = v.w.mul(u.spread.w).toVar();
          const cool = smoothstep(0.4, 0.55, alb.b.div(max(alb.g, 0.004))).mul(u.shade.w);
          const warm = t.x.add(v.x.mul(u.spread.x)).add(inner).mul(day.y).mul(cool.oneMinus());
          const keep = t.y.add(v.z.mul(u.spread.z));
          const depth = v.y.mul(u.spread.y).add(inner.mul(0.5)).mul(share.mul(0.6).add(0.4));

          const reach = all.mul(day.w).div(max(lum(alb), 0.03).mul(10).sqrt());
          const lift = min(T.pow(max(u.dim.x.div(max(reach, 1e-4)), 1), u.dim.y), 2.2);
          let gain: N = t.z.mul(depth.add(1)).mul(far.mul(u.hold.x).mul(share).oneMinus()).mul(lift);
          if (key) {
            const over = max(lum(key).mul(day.z).mul(u.hold.y), 1);
            gain = gain.mul(T.pow(over, u.hold.z.negate()));
          }
          const out = recolour(total, warm, keep, gain, u.sun.w, w);
          const g = out.div(max(total, 1e-6)).toVar();
          R.directDiffuse.assign(D.mul(g));
          R.indirectDiffuse.assign(I.mul(g));
          if (key) c.envKey.assign(key.mul(g));
          T.diffuseColor.assign(vec4(alb.mul(clamp(g, 0.5, 2)), T.diffuseColor.a));
        });
      },
    };
  },
});
