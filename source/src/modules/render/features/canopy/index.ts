import * as THREE from 'three/webgpu';
import { defineFeature } from '../../features.ts';
import { smooth } from '../../weather.ts';
import { T, float, vec3, mix, max, smoothstep, saturate, dot, u3, type N } from '../../tsl.ts';
import { KEEP, leafColour, levelLeaf, measure } from './crowns.ts';
import { LOOK } from './look.ts';



const { positionWorld, diffuseColor, specularColor } = T;
const u4 = (): N => T.uniform(new THREE.Vector4(1, 1, 1, 1)).setGroup(T.renderGroup);

const CAP = 1.6, TINT = 0.35;
const LEAFY = [0.98, 1.01, 0.84], SUNNY = [0.935, 1.01, 0.434];

const isTree = (o: N) => { const g = o?.geometry, a = g?.attributes; return g?.isInstancedBufferGeometry === true && !!a.iA && !!a.iB && !!a.iD; };
const isBlades = (o: N, m: N) => m.userData?.grass === true || String(o?.name ?? '').startsWith('nature:grass');
const isGround = (b: N) => (b.material.name === 'world.ground' || b.material.name === 'world.far') && !!b.geometry.attributes.wcol;

function greenOf(c: N): N {
  const g = max(c.g, 0.01).reciprocal();
  return smoothstep(-0.05, 0.15, c.g.sub(c.r).mul(g)).mul(smoothstep(0.1, 0.35, c.g.sub(c.b).mul(g)));
}

export default defineFeature({
  name: 'canopy',
  order: 39,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const U = h.env.uniforms as N, toSun = u3(0, 1, 0), air = u4(), sky = u4(), leafy = u3(1, 1, 1), sunny = u3(1, 1, 1);
    const ahead = u3(0, 0, 1), turfGain = u3();

    const fits = new WeakMap<object, THREE.Vector4>(), plain = new THREE.Vector4(0, 1, 0.75, 1);
    const models = new Map<string, THREE.Vector3>();
    const tints = new WeakMap<object, number>();
    const fit: N = T.uniform(plain).onObjectUpdate(({ object }: N) => fits.get(object) ?? plain);
    const sat: N = T.uniform(KEEP).onObjectUpdate(({ object }: N) => tints.get(object) ?? KEEP);
    const crownAir = { toSun, air, sky, leafy, sunny, fit, sat };

    const adopt = (o: N) => {
      if (!isTree(o) || o.castShadow) return;
      const m = o.material, a = o.geometry.attributes;
      if (!a.crown || !m.leaf?.isNode) return;
      const key = String(o.name).replace(/:[^:]*$/, '');
      let span = models.get(key);
      if (!span) {
        span = measure(o.geometry) ?? undefined;
        if (span) models.set(key, span);
      }
      if (span) {
        const leaf = leafColour(o.geometry, o.userData.dress?.map ?? m.map ?? undefined), lv = leaf && levelLeaf(leaf);
        fits.set(o, new THREE.Vector4(span.x, span.y, span.z, lv ? lv.gain : 1));
        if (lv) tints.set(o, lv.chroma);
      }
    };

    const lawn = (b: N, blades: boolean) => {
      const w: N = blades ? 1 : saturate(float(0.037).sub(specularColor.g).mul(1 / 0.007)).mul(0.8);
      const c = b.context, key = c.envKey;
      const d = positionWorld.xz.sub(T.cameraPosition.xz), flat = d.div(max(d.length(), 2));
      const az = dot(flat, ahead.xz), fwd = saturate(az), f2 = fwd.mul(fwd).mul(fwd);
      const glow = f2.mul(turfGain.y).mul(blades && b.material.glow?.isNode ? 0.4 : 1);
      const gain = max(key, 0).mul(vec3(1.25, 1.1, 0.55).mul(glow).add(saturate(az.negate()).mul(turfGain.x).add(turfGain.z))).mul(w);
      key.addAssign(gain);
      c.reflectedLight.directDiffuse.addAssign(gain);
    };

    return {
      start() {
        const g = h.ctx.scene.getObjectByName('nature');
        if (!g) return;
        g.children.forEach(adopt);
        g.addEventListener('childadded', (e) => adopt(e.child));
      },
      solve(s) {
        const day = 1 - s.night, D = s.direct;
        toSun.value.copy(s.keyDir).normalize();
        const clear = smooth(0.1, 0.7, s.weather.sun) * smooth(0.9, 0.4, s.deck) * day;
        const form = 0.6 + 0.4 * day + 0.25 * smooth(0.3, 0.9, s.deck) * day;
        const fill = Math.max(s.ambient, 0.01) * Math.PI;
        const L = toSun.value as THREE.Vector3;
        air.value.set(fill * clear * (0.9 + 0.1 * smooth(0.15, 0.4, L.y)), day, form, 1.6 / Math.max(D[1], 1e-3));
        sky.value.set(1 / (fill * CAP), 1 + (TINT - 1) * day, 0, 0);
        leafy.value.set(1 + (LEAFY[0] - 1) * day, 1 + (LEAFY[1] - 1) * day, 1 + (LEAFY[2] - 1) * day);
        const dl = Math.max(0.2126 * D[0] + 0.7152 * D[1] + 0.0722 * D[2], 1e-3);
        const hue = (i: number) => SUNNY[i] * (0.6 + 0.4 * Math.min(1.6, Math.max(0.5, D[i] / dl)));
        sunny.value.set(hue(0), hue(1), hue(2));

        const hl = Math.hypot(L.x, L.z) || 1, up = Math.min(1, Math.max(0, L.y));
        ahead.value.set(L.x / hl, 0, L.z / hl);
        const on = (0.4 + 0.6 * day) * (1 - Math.min(1, Math.max(0, U.snow.value))), low = Math.max(0, 1 - 1.5 * up);
        turfGain.value.set(LOOK.hot * on, LOOK.fwd * 0.85 * (low + 0.3) * on, (LOOK.low * low - 0.4 * LOOK.hot) * on);
      },
      surface(b, model) {
        const c = b.context, m = b.material;
        c.canopy = c.crownAir = null;
        if (m.transparent || !b.geometry) return;
        if (model?.crownLight) c.crownAir = crownAir;
        else if (m.leaf?.isNode && m.glow?.isNode) { if (isTree(b.object)) c.canopy = { tree: true, w: saturate(float(m.leaf)).mul(air.y).toVar() }; }
        else if (!c.envKey) return;
        else if (isBlades(b.object, m)) c.canopy = { blades: true };
        else if (isGround(b)) c.canopy = { blades: false };
      },
      sunlight(b, color) {
        const s = b.context.canopy;
        return s?.tree ? color.mul(mix(float(1), LOOK.plainSun, s.w)) : color;
      },
      ambientFinal(b) {
        const s = b.context.canopy;
        if (!s) return;
        if (s.tree) b.context.irradiance.assign(b.context.irradiance.mul(mix(float(1), LOOK.plainFill, s.w)));
        else lawn(b, s.blades);
      },
    };
  },
});
