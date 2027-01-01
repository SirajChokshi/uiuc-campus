import type * as THREE from 'three/webgpu';
import { luminance, type RGB } from '../../atmosphere.ts';
import { defineFeature } from '../../features.ts';
import { makeCirrusMap, makeCloudMap, makeCloudNoise } from '../../noise.ts';
import { T, smoothstep, texture, u2, u3 } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { BASE, CloudVolume, TILE } from './volume.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const grey = (a: RGB, t: number): RGB => { const l = luminance(a); return mixc(a, [l, l, l], t); };
const rgb = (v: THREE.Vector3): RGB => [v.x, v.y, v.z];
const put = (u: { value: unknown }, c: RGB) => (u.value as THREE.Vector3).set(c[0], c[1], c[2]);
const DRIFT = 10;
const GOLD: RGB = [1.8, 0.86, 0.45], ROSE: RGB = [1.75, 0.82, 0.8];

export default defineFeature({
  name: 'clouds',
  order: 14,
  on: [],
  create(host) {
    const { sky, atmo, ctx } = host, U = sky.u;
    const map = makeCloudMap(ctx.rng('clouds.map'));
    const V = new CloudVolume(U, (d) => sky.air(d, false), map, makeCloudNoise(ctx.rng('clouds.volume'), 128, true), makeCirrusMap(ctx.rng('clouds.cirrus')), host.quality === 'ultra');
    const u = V.u;
    sky.clouds.use(V);


    const shift = u2(), slope = u3(), field = texture(map);
    const tr: RGB = [0, 0, 0];

    const sunlight = (h: number, y: number, lag: number, gain: number): RGB => {
      const vis = smooth(-lag, 0.01, y);
      if (vis <= 0) return [0, 0, 0];
      atmo.transmittance(h, Math.max(y + 0.03, 0.03), tr);
      const l = Math.max(luminance(tr), 1e-4), c = grey(scale(tr, 1 / l), 0.1);
      const k = c[0] > 1.9 ? 0.9 / (c[0] - 1) : 1;
      let tint = grey(c, 1 - k);
      tint = mixc(tint, GOLD, 0.55 * smooth(0.32, 0.08, y));
      tint = mixc(tint, ROSE, 0.7 * smooth(0.02, -0.08, y));
      tint[2] = Math.max(tint[2], 0.28);
      return scale(tint, gain * l ** 0.6 * vis);
    };

    return {
      solve(s) {
        const p = s.weather, sd = U.sunDir.value as THREE.Vector3, y = sd.y;
        const deck = smooth(0.74, 0.96, p.cover);
        const amount = lerp(p.cover * 0.88, p.cover * 1.0, smooth(0.4, 0.7, p.cover));
        const night = s.night, dusk = smooth(0.32, 0.0, y);

        const cloudy = smooth(0.45, 0.65, p.cover) * (1 - deck) * smooth(0.08, 0.3, y);
        if (cloudy > 0.001) {
          const lift = lerp(1, Math.min(1.35, 1 / Math.max(p.sun, 0.5)), cloudy);
          host.sun.light.intensity *= lift;
          (host.env.uniforms.lightColor.value as THREE.Vector3).multiplyScalar(lift);
        }

        u.amount.value = amount;
        u.deck.value = deck;
        u.gloom.value = p.gloom;
        u.storm.value = p.storm;
        u.night.value = night;
        u.rain.value = smooth(0.1, 0.6, p.rain);
        u.tall.value = lerp(1.0, 1.35, smooth(0.3, 0.75, p.cover)) * lerp(0.8, 1.1, smooth(9, 14, s.hour) * smooth(22, 19, s.hour));
        u.base.value = lerp(BASE, lerp(1.2, 0.8, p.gloom), deck);
        u.haze.value = 0.015 + p.fog * 8 + p.gloom * 0.008;
        u.dusk.value = dusk * smooth(-0.16, -0.08, y);
        u.glowDir.value.copy(U.sunAz.value);

        const off = U.cloudOffset.value as THREE.Vector2, ox = off.x * DRIFT, oz = off.y * DRIFT;
        V.wind.set(ox, oz);

        const envSun = rgb(U.cloudSun.value), envAmb = rgb(U.cloudAmbient.value);
        const moon = scale(envSun, 1.2);
        const sun = y < -0.12 ? moon : sunlight(3, y, 0.12, lerp(1.25, 1.6, dusk) * (1 - p.gloom * 0.6) * lerp(1, 0.4, deck));
        put(u.sun, sun);

        const gain = (U.skyGain.value as THREE.Vector3).x;
        const hor: RGB = [atmo.horizon[0] * gain, atmo.horizon[1] * gain, atmo.horizon[2] * gain];
        let amb = mixc(scale(envAmb, 1.08), grey(mixc(envAmb, hor, 0.35), 0.2), dusk * 0.6);
        amb = mixc(amb, [envAmb[0] * 1.0, envAmb[1] * 0.95, envAmb[2] * 1.0], night);
        amb = mixc(amb, envAmb, deck);
        put(u.sky, amb);
        u.deckGlow.value = 0.8 / Math.max(luminance(amb), 0.01);
        put(u.bounce, scale(mixc(scale(s.ground, 0.9), grey(hor, 0.2), 0.7 * dusk), 1 - 0.8 * night));

        u.cirrus.value = U.cirrus.value * smooth(0.85, 0.5, p.cover) * 0.9;
        const high = y > -0.16;
        put(u.cirrusSun, high ? sunlight(8, y, 0.15, lerp(1.1, 1.3, dusk) * lerp(1, 0.6, smooth(0, -0.08, y))) : moon);
        u.cirrusDir.value.copy(high ? sd : U.cloudLightDir.value);
        put(u.cirrusAmb, scale(amb, 1.3));
        u.cirrusOff.value.set(ox * 1.6, oz * 1.6);

        const L = s.keyDir, ly = Math.max(L.y, 0.2), sx = L.x / ly, sz = L.z / ly, h = BASE + 0.25;
        shift.value.set((sx * h + ox) / TILE, (sz * h + oz) / TILE);
        slope.value.set(sx, sz, cloudy * 0.82);
      },
      sunlight: (_b, color) => {
        const P = T.positionWorld;
        const st = P.xz.sub(slope.xy.mul(P.y)).mul(1 / (TILE * 1000)).add(shift);
        return color.mul(smoothstep(0.55, 0.75, field.sample(st).level(1).b).mul(slope.z).oneMinus());
      },
    };
  },
});
