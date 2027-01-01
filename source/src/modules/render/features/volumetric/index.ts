import * as THREE from 'three/webgpu';
import { luminance } from '../../atmosphere.ts';
import { defineFeature } from '../../features.ts';
import { T, vec3, mix, max, exp, length, u3, type N } from '../../tsl.ts';
import { cineStrength } from '../grade/cine.ts';
import { AirLight } from './airlight.ts';
import { clearAir } from './clear.ts';
import { LowSun, lowSunOn, lowSunShare } from './lowsun.ts';
import { medium, type Medium } from './medium.ts';
import { shaftOnset } from './onset.ts';
import { heightPath, makeVolume, makeVolumeU, type Budget } from './volume.ts';

const FULL: Budget = { div: 2, steps: 24, range: 110, mists: 4, lamps: 16 };
const ULTRA: Budget = { div: 2, steps: 24, range: 140, mists: 5, lamps: 24 };
const LITE: Budget = { div: 4, steps: 12, range: 80, mists: 3, lamps: 8 };

export default defineFeature({
  name: 'volumetric',
  order: 70,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const sky = h.sky.u, air = new AirLight(h), u = makeVolumeU();
    const budget = h.quality === 'ultra' ? ULTRA : h.quality === 'high' ? FULL : LITE;
    const ext = u3(0.0005, 0.0005, 0.0005);
    const shape: N = T.uniform(new THREE.Vector4(300, 20, 0, 20)).setGroup(T.renderGroup);
    const cine = cineStrength(h.quality, h.ctx.config.params.get('fx'));
    const low = lowSunOn(h.quality, h.ctx.config.params.get('fx')) ? new LowSun() : null;
    let m: Medium | null = null, vol: ReturnType<typeof makeVolume> | null = null, baked: number[] = [], jump = true;

    h.shared.airThrough = (p: N, eye: N): N => {
      const v = p.sub(eye).toVar(), dist = length(v).toVar();
      const x = max(dist.sub(sky.fogStart), 0).toVar(), len = x.mul(x).div(x.add(shape.y).add(1e-3)).toVar();
      const up = eye.y.sub(sky.fogBase).toVar();
      const tau = ext.mul(heightPath(up, v.y, len, shape.x)).add(heightPath(up, v.y, len, shape.w).mul(shape.z));
      return exp(air.reach.ease(tau, ext, dist).negate());
    };

    return {
      fog(b, _current, src, inside) {
        const eye = T.cameraPosition, v = T.positionWorld.sub(eye).toVar(), dist = length(v).toVar();
        const x = max(dist.sub(sky.fogStart), 0).toVar(), len = x.mul(x).div(x.add(shape.y).add(1e-3)).toVar();
        const up = eye.y.sub(sky.fogBase).toVar();
        const tau = ext.mul(heightPath(up, v.y, len, shape.x)).add(heightPath(up, v.y, len, shape.w).mul(shape.z));
        const room = b.context?.envInside ? max(inside, b.context.envInside) : inside;
        const through = mix(exp(air.reach.ease(tau, ext, dist).negate()), vec3(1), room).toVar();
        if (b.material?.blending === THREE.AdditiveBlending) return src.mul(through);
        return src.mul(through).add(air.sample(v.div(max(dist, 1e-4)), dist).mul(through.oneMinus()));
      },
      scene(color, g) {
        vol = makeVolume(h, g, color, air, u, budget, low);
        h.shared.halos = vol.lamps;
        return vol.node;
      },
      solve(s) {
        const sun = h.env.sunDirection, f: THREE.Vector3 = sky.fogColor.value, density: number = sky.fogDensity.value;
        const fog: [number, number, number] = [f.x, f.y, f.z];
        const c = { weather: s.weather, density, height: sky.fogHeight.value, sunY: sun.y, morning: s.hour < 12.5, direct: s.direct, fog };
        m = clearAir(medium(c), c, h.shared.daycine?.strength ?? cine);
        ext.value.fromArray(m.extinction);
        shape.value.set(m.height, m.onset, m.low, m.lowHeight);
        air.deck.value = s.deck;
        if (low) low.w.value = lowSunShare(s.weather, sun.y);
        const shafts = shaftOnset(m);
        u.beam.value.fromArray(m.beam).multiplyScalar(shafts);
        u.onset.value = shafts;
        u.shaft.value.set(m.shaft, 1 / m.shaftHeight, m.shade, m.g);
        u.bulk.value = luminance(m.extinction) + m.low * 0.5;
        u.knee.value = 0.1 + luminance(fog) * 0.8;
        u.key.value.copy(s.keyDir);
        u.mist.value.x = m.mist; u.mist.value.y = m.mistHeight;
        u.indoor.value = s.indoors ? (s.open ? 2 : 1) : 0;
        const now = [sun.x, sun.y, Math.log(density + 1e-5) * 0.2, s.deck, f.y * 2];
        if (!baked.length || now.some((v, i) => Math.abs(v - baked[i]) > 0.01)) { baked = now; jump = true; }
      },
      update(dt) {
        const w = h.env.wind, o: THREE.Vector2 = u.drift.value;
        if (w) o.set((o.x - (w.x * 0.5 + 0.2) * dt) % 6000, (o.y - w.z * 0.5 * dt) % 6000);
      },
      preRender(f) {
        if (!vol || !m) return;
        const { camera, renderer } = h.ctx, s = h.state;
        air.eye.value = camera.position.y - f.groundY;
        air.bake(renderer, jump || f.snap || s.fast);
        jump = false;
        u.far.value = camera.far * 0.95;
        u.mist.value.z = f.groundY;
        vol.resize(f.width, f.height);
        const glow = h.shared.walkinLight ? h.shared.walkinLight.air(u) : s.indoors && !s.open ? 0 : 1 - (s.adapted ?? (s.indoors ? 1 : 0));
        const lamps = vol.lamps.gather(h, glow < 0.01 || s.lampLevel < 0.01 ? 0 : m.glow * glow, Math.min(1, 0.17 / m.glow));
        vol.enable(!(s.indoors && !s.building) && (lamps > 0 || m.mist > 1e-5 || u.onset.value > 0), f.dt);
      },
    };
  },
});
