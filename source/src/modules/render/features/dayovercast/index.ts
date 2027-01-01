import * as THREE from 'three/webgpu';
import { luminance, type RGB } from '../../atmosphere.ts';
import { defineFeature } from '../../features.ts';
import { T, If, clamp, dot, float, max, mix as blendN, saturate, smoothstep, u2, uf, vec2, vec3, type N } from '../../tsl.ts';
import { calmGreens, type OvercastShare } from '../grade/overcast.ts';
import { CLOUDY, DAYOVERCAST_STRENGTH, FOOT_HEIGHT, MOVER, OVERCAST, PALE, TONE, TURN, blend, cover, mix, unit, type Cover } from './light.ts';

const MOVERS = new Set(['character', 'crowd', 'vehicles']);
const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);

type Kind = 'solid' | 'ground' | 'mover' | 'blades' | 'leaf';
function kindOf(b: N): Kind {
  const o = b.object, m = b.material;
  if (m.userData?.grass === true || String(o?.name ?? '').startsWith('nature:grass')) return 'blades';
  if (m.leaf?.isNode) return 'leaf';
  if (m.name === 'world.ground' || m.name === 'world.far') return 'ground';
  if (o?.isSkinnedMesh || m.userData?.weather === 'moving') return 'mover';
  for (let p = o; p; p = p.parent) if (MOVERS.has(p.name)) return 'mover';
  return 'solid';
}

export default defineFeature({
  name: 'dayovercast',
  order: 45,
  on: ['high', 'ultra'],
  create(h) {
    if (DAYOVERCAST_STRENGTH <= 0) return null;
    const maps: { look: { shape?: N } } | undefined = h.shared.giMaps;
    const shared: OvercastShare = (h.shared.dayovercast = { cover: { overcast: 0, cloudy: 0 }, green: uf(0) });
    const tone = unit(TONE);
    const on = uf(0);
    const shape = u4(1, 0, 0, 0), axis = u2(1, 0);
    const place = u4();
    const more = u4(1, 1, 1, 1);
    const people = u2(1, 0);
    let c: Cover = shared.cover;
    let found: N = null;
    let mixed = false;
    const now = (h.shared.overcastPale = {
      w: 0, cover: 0,
      regain(b: N, n: N, street: () => N): { scale: N; sheen: (r: N) => N } | null {
        if (b.material.transparent) return null;
        const kind = kindOf(b);
        if (kind !== 'ground' && kind !== 'blades') return null;
        const leaf = kind === 'blades' && (!!b.material.leaf?.isNode || b.object?.name === 'nature:grass');
        const want = kind === 'blades' ? more.w
          : max(blendN(shape.x.add(shape.y.mul(max(n.y, 0))).add(shape.z.mul(max(n.y.negate(), 0))).add(dot(n.xz, axis).mul(shape.w)).add(place.x.mul(max(n.y, 0))), more.w, saturate(float(0.037).sub(T.specularColor.g).mul(1 / 0.007))), 0.2);
        const sheen = (r: N): N => {
          const matte = smoothstep(0.35, 0.7, T.roughness).mul(saturate(T.metalness).oneMinus());
          return r.mul(T.step(1e-6, on).select(blendN(more.y, more.x, matte).div(max(want, 0.2)), float(1)));
        };
        const scale = T.Fn(() => {
          const out = float(1).toVar();
          If(on.greaterThan(0), () => {
            const w = n.mul(n).toVar();
            const floor = maps?.look.shape && !leaf ? float(street()) : float(0);
            const top = shape.x.add(shape.y).add(place.x.mul(floor)), under = shape.x.add(shape.z);
            const way = vec2(T.step(n.x, 0), T.step(n.z, 0)).mul(-2).add(1);
            const sides = shape.x.mul(w.x.add(w.z)).add(dot(axis, way.mul(w.xz)).mul(shape.w));
            const solid = top.mul(T.step(0, n.y)).add(under.mul(T.step(0, n.y).oneMinus())).mul(w.y).add(sides);
            const had = max(leaf ? more.z : solid, 0.2);
            out.assign(max(want, 0.2).div(had));
          });
          return out;
        })();
        return { scale, sheen };
      },
    });

    const k = (key: keyof typeof OVERCAST, plain = 1) => blend(plain, CLOUDY[key], OVERCAST[key], c);

    return {
      start() {
        const q = maps?.look, was = q?.shape;
        if (!q || !was) return;
        q.shape = {
          bounce: (f: N) => was.bounce(f),
          finish(n: N, sky: N, add: N, f: N, leaf: N, hide: N) {
            if (found && (!leaf || mixed)) {
              if (!f) found.assign(vec2(1, 0));
              else {
                const open = clamp(dot(f.s.zw, n.xz).mul(f.ks).mul(place.y).negate(), -0.3, 0.3);
                const foot = smoothstep(0, FOOT_HEIGHT, f.climb).oneMinus().mul(f.flat).mul(place.z);
                found.assign(vec2(0, open.sub(foot).mul(f.fade)));
              }
            }
            return was.finish(n, sky, add, f, leaf, hide);
          },
        };
      },
      solve(s) {
        const w = cover(h.env.sunDirection.y, s.weather);
        shared.cover = { overcast: w.overcast * DAYOVERCAST_STRENGTH, cloudy: w.cloudy * DAYOVERCAST_STRENGTH };
        c = s.indoors ? { overcast: 0, cloudy: 0 } : shared.cover;
        if (h.shared.walkinLight) c = h.shared.walkinLight.cover(shared.cover);
        if (c.overcast + c.cloudy <= 0) return;
        const U = h.env.uniforms as Record<string, N>;
        h.post.u.aoPower.value *= k('occlusion');
        const ks = k('sun');
        s.direct = [s.direct[0] * ks, s.direct[1] * ks, s.direct[2] * ks];
        h.sun.light.intensity *= ks;
        U.lightColor.value.multiplyScalar(ks);
        const A = U.ambientColor.value as THREE.Vector3, was: RGB = [A.x, A.y, A.z], a = unit(was);
        const f = Math.min(1, k('calm', 0)), g = luminance(was) * k('ground');
        A.set(mix(a[0], tone[0], f) * g, mix(a[1], tone[1], f) * g, mix(a[2], tone[2], f) * g);
      },
      preRender() {
        const total = c.overcast + c.cloudy;
        on.value = total;
        now.w = total > 0 ? k('pale', 0) : 0; now.cover = total;
        if (total <= 0) return;
        const side = k('side'), top = k('top'), K = h.state.keyDir, hl = Math.hypot(K.x, K.z) || 1;
        const x = K.x / hl, z = K.z / hl, cs = Math.cos(TURN), sn = Math.sin(TURN);
        axis.value.set(x * cs - z * sn, x * sn + z * cs);
        shape.value.set(side, top - side, k('under') - side, k('lean', 0) * side);
        place.value.set(k('ground') - top, k('open', 0), k('foot', 0), Math.min(1, k('calm', 0)));
        more.value.set(k('sheen'), k('gloss'), k('crown'), k('turf'));
        people.value.set(k('people'), k('pale', 0));
      },
      expose(lit) { calmGreens(lit, shared.green); },
      surface(b) {
        const m = b.material, ctx = b.context;
        found = ctx.dayovercast = null;
        if (m.transparent || m.name === 'water') return;
        const kind = kindOf(b);
        if (kind === 'solid' && maps?.look.shape) found = vec2(0).toVar();
        ctx.dayovercast = { kind, found };
        mixed = !!ctx.lcProbe?.any;
      },
      ambient(b) {
        const ctx = b.context, at = ctx.dayovercast;
        found = null;
        if (!at) return;
        const kind: Kind = at.kind, m = b.material, crown = !!ctx.crown;
        const n = vec3(ctx.lcProbe?.n ?? T.normalWorld).toVar(), T3 = vec3(...tone);
        If(on.greaterThan(0), () => {
          const irr = max(ctx.irradiance, 0).toVar();
          const light = blendN(irr, T3.mul(T.luminance(irr)), place.w);
          const lean = dot(n.xz, axis).mul(shape.w), up = max(n.y, 0);
          let gain: N;
          const any = ctx.lcProbe?.any;
          if (any) {
            gain = shape.x.add(shape.y.mul(up)).add(shape.z.mul(max(n.y.negate(), 0))).add(lean);
            let solid: N = gain;
            if (at.found) { solid = gain.add(place.x.mul(at.found.x)).mul(at.found.y.add(1)); any.street?.assign(at.found.x); }
            solid = float(solid).toVar();
            any.pale.mulAssign(max(solid.sub(max(solid.sub(1), 0).mul(people.y)), 0.2).div(max(solid, 0.2)));
            gain = blendN(blendN(solid, blendN(shape.x, gain, MOVER).mul(people.x), any.mover), more.z, any.leaf);
          } else if (kind === 'blades') gain = more.w;
          else if (crown) gain = more.z.mul(lean.div(shape.x).mul(0.5).add(1));
          else {
            gain = shape.x.add(shape.y.mul(up)).add(shape.z.mul(max(n.y.negate(), 0))).add(lean);
            if (kind === 'mover') gain = blendN(shape.x, gain, MOVER).mul(people.x);
            else if (kind === 'leaf') gain = blendN(gain, more.z, saturate(float(m.leaf)));
            else if (kind === 'ground') {
              gain = blendN(gain.add(place.x.mul(up)), more.w, saturate(float(0.037).sub(T.specularColor.g).mul(1 / 0.007)));
            } else {
              if (at.found) gain = gain.add(place.x.mul(at.found.x)).mul(at.found.y.add(1));
              const pale = smoothstep(PALE[0], PALE[1], T.luminance(T.diffuseContribution)).mul(people.y);
              gain = float(gain).toVar();
              gain = gain.sub(max(gain.sub(1), 0).mul(pale));
            }
          }
          ctx.irradiance.assign(light.mul(max(gain, 0.2)));
          if (!crown) {
            const matte = smoothstep(0.35, 0.7, T.roughness).mul(saturate(T.metalness).oneMinus()).toVar();
            const r = max(ctx.radiance, 0).toVar();
            ctx.radiance.assign(blendN(r, T3.mul(T.luminance(r)), place.w.mul(matte.mul(0.5).add(0.5))).mul(blendN(more.y, more.x, matte)));
          }
        });
      },
    };
  },
});
