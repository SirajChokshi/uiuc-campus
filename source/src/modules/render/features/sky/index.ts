import * as THREE from 'three/webgpu';
import { CHAMPAIGN, DAY_OF_YEAR, equatorial } from '../../astro.ts';
import { luminance, type RGB } from '../../atmosphere.ts';
import { defineFeature, type LightState } from '../../features.ts';
import type { N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { HazeClock } from './haze.ts';
import { SEEN, SKY_SAT, add, chroma, daylight, fillLevel, golden, gradeSky, lerp, mixc, pressAt, rolled, satc, scale, seenAt, seenSky, skyFade, skyGain, sunChroma, sunLevel, warmLowSun } from './light.ts';
import { H_VIEW, SkyModel, VIEW_H, VIEW_W, fitHorizon, measure } from './model.ts';
import { MoonMap } from './moon.ts';
import { makeShading } from './shading.ts';
import { starAtlas } from './stars.ts';

const set = (u: N, c: ArrayLike<number>, k = 1) => u.value.set(c[0] * k, c[1] * k, c[2] * k);
const get = (u: N): RGB => [u.value.x, u.value.y, u.value.z];

const MOONLIGHT: RGB = [0.7, 0.82, 1.0];
const NIGHT_ZENITH: RGB = [0.007, 0.0105, 0.02];
const NIGHT_HORIZON: RGB = [0.022, 0.027, 0.04];
const CITY_GLOW: RGB = [0.046, 0.035, 0.028];

export default defineFeature({
  name: 'sky',
  order: 12,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const { sky, atmo, ctx } = h, U = sky.u, F = h.env.uniforms;
    const model = new SkyModel();
    const origin = ctx.data.manifest.frame?.origin ?? CHAMPAIGN;
    const fine = h.quality !== 'medium';
    const moonSize = fine ? 128 : 96, moon = new MoonMap(moonSize);
    const view = makeShading(sky, moon.data, moonSize, starAtlas(DAY_OF_YEAR, ctx.rng('env.stars')), fine);
    const V = view.u;
    sky.shading = view.shading;
    const dome = (h.shared.domeTone = { strength: 0, mirror: view.mirror(h.shared) });
    const R = new Float32Array(VIEW_W * VIEW_H * 3), M = new Float32Array(VIEW_W * VIEW_H * 3), table = { rayleigh: R, mie: M, sunY: 1 };
    let gain = 1, clear = measure(table), rim = fitHorizon(table), shown = rim, seen = seenAt(-1), opened = 1, press = pressAt(1), lastY = NaN, dt = 0;
    const hazeClock = new HazeClock(Math.floor(ctx.rng('env.haze')() * 2 ** 31));

    const refresh = (rows: number, y: number, haze: number) => {
      if (!model.update(y, rows, haze)) return;
      const raw = measure(model), rawL = Math.max(luminance(raw.env), 1e-12);
      const full = skyGain(model.sunY, raw.env) * lerp(0.95, 1.25, model.haze);
      press = pressAt(model.sunY);
      gain = Math.min(full, 40);
      const k = full / gain, dusk = smooth(0.4, 0.05, model.sunY), sat = lerp(SKY_SAT, SKY_SAT * 0.85, smooth(0, -0.12, model.sunY)) * lerp(1.08, 0.82, model.haze);
      const cap = smooth(-0.04, -0.14, model.sunY) / (rawL * 5);
      for (let i = 0; i < R.length; i += 3) {
        gradeSky(model.rayleigh, i, R, i, k / (1 + luminance(model.rayleigh, i) * cap), sat, dusk);
        gradeSky(model.mie, i, M, i, k * lerp(0.85, 1.5, model.haze), 1.4, dusk);
      }
      table.sunY = model.sunY;
      const yd = (Math.asin(model.sunY) * 180) / Math.PI;
      warmLowSun(table, rawL * k, daylight(model.transmittance(H_VIEW, Math.max(model.sunY, 0.03)), yd));
      view.upload(R, M);
      clear = measure(table);
      rim = fitHorizon(table, (c) => scale(rolled(scale(c, gain), press), 1 / Math.max(gain, 1e-9)));
      seen = seenAt(model.sunY, !!h.shared.exposure);
      shown = seen.lift > 0 ? fitHorizon(table, (c) => scale(seenSky(rolled(scale(c, gain), press), seen), 1 / Math.max(gain, 1e-9))) : rim;
      V.seen.value.set(seen.top, seen.lift, seen.hue); set(V.azure, seen.azure.map((c) => c - 1));
      const probe = rolled(scale(mixc(clear.env, clear.zenith, 0.5), gain), press);
      opened = luminance(seenSky(probe, seen)) / Math.max(luminance(probe), 1e-6);
      atmo.adopt(R, M, VIEW_W, VIEW_H, { mean: clear.env, horizon: clear.horizon, zenith: clear.zenith });
      atmo.sunY = model.sunY;
    };
    atmo.model = { transmittance: (a, mu, out) => model.transmittance(a, mu, out), update: () => false };

    const pole = new THREE.Vector3(...equatorial(0, Math.PI / 2, origin.lat));
    const north = new THREE.Vector3(), light = new THREE.Vector3(), axis = new THREE.Vector3();
    const tr: RGB = [0, 0, 0];

    const fillMoon = (rows: number) => { if (!moon.done && moon.fill(rows)) view.moonTex.needsUpdate = true; };

    return {
      update(step) { dt += step; fillMoon(U.moonDir.value.y > -0.05 ? 24 : 6); },
      solve(s: LightState) {
        const p = s.weather, sd = h.env.sunDirection, md: THREE.Vector3 = U.moonDir.value, y = sd.y, deg = (Math.asin(y) * 180) / Math.PI;
        const first = Number.isNaN(lastY), jump = h.capture || s.fast || !(Math.abs(y - lastY) < 0.04);
        lastY = y;
        const murk = hazeClock.step(s.hour, p, h.env.wetness, dt, jump);
        dt = 0;
        const now = jump && (h.capture || !first);
        refresh(now ? VIEW_H : 8, y, murk);
        if (now && md.y > -0.05) fillMoon(moonSize);
        const { night, deck } = s, g = gain * skyFade(y);
        const legacyL = Math.max(luminance(s.skyLight), 1e-4);
        const flash = get(U.flash)[2] / 0.8;

        const haze = lerp(0.85, 1.6, murk);
        U.skySat.value = 1;
        set(U.skyGain, [g, g, g]);
        const clearMean = scale(clear.env, g);

        model.transmittance(H_VIEW, Math.max(y, 0.012), tr);
        const sunC = satc(daylight(tr, deg), lerp(1, 0.3, deck)), gold = golden(deg) * (1 - deck) * p.sun;
        const sunI = sunLevel(deg) * lerp(1.04, 0.9, murk);
        model.transmittance(H_VIEW, Math.max(y, 0.003), tr);
        const tl = luminance(tr);
        const discC = sunChroma(tr, 0.9, 0.38);
        const open = 1 - deck;
        const discI = (10 + 50 * Math.min(1, tl * 2.5) ** 0.8) * smooth(-0.02, 0.0, y) * open;
        set(U.sunDisc, discC, discI);
        set(V.aureole, discC, discI * 0.12);

        const up = smooth(-0.02, 0.2, md.y), dark = smooth(-0.08, -0.25, y);
        const moonI = 0.42 * up * dark;
        model.transmittance(H_VIEW, Math.max(md.y, 0.02), tr);
        const moonC = mixc([1, 0.97, 0.92], sunChroma(tr), 0.8);
        set(V.moonTint, moonC);
        north.copy(pole).addScaledVector(md, -pole.dot(md)).normalize();
        V.moonNorth.value.copy(north);
        axis.copy(sd).addScaledVector(md, -sd.dot(md));
        if (axis.lengthSq() < 1e-6) axis.copy(north);
        axis.normalize();
        const elong = Math.min(Math.acos(THREE.MathUtils.clamp(sd.dot(md), -1, 1)), 2.45);
        light.copy(md).multiplyScalar(Math.cos(elong)).addScaledVector(axis, Math.sin(elong)).normalize();
        V.moonLight.value.copy(light);
        const lit = (1 - Math.cos(elong)) / 2;
        U.moonGlow.value = lerp(0.5, 1.3, smooth(0.25, -0.12, y)) * open * lerp(0.6, 1, smooth(0, 0.3, md.y));
        set(V.earthshine, [0.5, 0.6, 0.8], 0.012 * dark * (1 - lit) * open);

        const late = smooth(0.02, -0.2, y), city = 1 - 0.25 * (s.hour < 12 ? smooth(0, 4, s.hour) : 0);
        const moonAir = scale(MOONLIGHT, 0.012 * up * dark * haze);
        set(V.moonAir, moonAir, open);
        const nz = scale(NIGHT_ZENITH, late), nh = scale(NIGHT_HORIZON, late), glow = scale(CITY_GLOW, late * city * (1 + (haze - 1) * 1.5));
        set(U.nightZenith, nz); set(U.nightHorizon, nh); set(V.glow, glow);
        const nightH = add(nh, scale(glow, 0.85));
        V.starLimit.value = open > 0.02 && y < -0.05 ? lerp(-1, 4.8, smooth(-0.06, -0.24, y)) - 0.8 * up * dark - deck * 4 : -9;

        const deckC = add(get(U.veil), scale([0.014, 0.009, 0.005], deck * late * city));
        set(U.veil, deckC);

        model.transmittance(4, y + 0.02, tr);
        const cl = luminance(tr);
        const useMoon = y < -0.1;
        const cloudC = mixc(chroma(mixc(sunChroma(tr, 1, 0.42), sunC, 0.6 * smooth(-0.01, 0.03, y))), [1.6, 0.84, 0.72], 0.45 * smooth(0.06, -0.05, y));
        const cloudSun = useMoon ? scale(MOONLIGHT, moonI * 0.028)
          : cl > 1e-5 ? scale(cloudC, lerp(1.15, 1.0, smooth(0.3, 0.1, y)) * smooth(0, 0.02, cl) * Math.min(1, (cl / 0.75) ** 0.4) * (1 - p.gloom * 0.85) * lerp(1, 0.35, deck)) : [0, 0, 0] as RGB;
        U.cloudLightDir.value.copy(useMoon ? md : sd);
        set(U.cloudSun, cloudSun);
        const cloudNight = add(scale(mixc(glow, nh, 0.8), 0.95), scale(moonAir, 1));
        const twi = smooth(0.15, -0.08, y);
        const cloudAmb = mixc(add(scale(satc(clearMean, lerp(0.4, 0.35, twi)), lerp(1.1, 0.9, twi)), cloudNight), scale(deckC, 1.05), deck);
        set(U.cloudAmbient, cloudAmb, lerp(1, Math.min(opened, 2), 0.65 * open));
        const direct = y > -0.1 ? scale(sunC, sunI * p.sun) : scale(MOONLIGHT, moonI * lerp(0.25, 1, p.sun));


        U.fogDensity.value = p.fog * lerp(lerp(0.75, 1.6, murk), 1, smooth(0.0006, 0.0015, p.fog));
        const thick = smooth(0.002, 0.015, p.fog), veiled = Math.max(deck, thick * 0.8);
        const fogOf = (base: RGB) => add(mixc(mixc(add(scale(base, g), nightH), deckC, veiled), scale(deckC, 1.05), thick * 0.5), scale([0.6, 0.7, 1], flash * 0.25));
        const fogC = fogOf(shown.base), litFog = fogOf(rim.base);
        set(U.fogColor, fogC); set(V.envFogColor, litFog);
        set(U.fogSun, shown.glow, g * (1 - veiled) * (1 - thick * 0.5));
        dome.strength = seen.lift / SEEN.lift;
        V.mirrored.value = 0.7 * dome.strength * (1 - veiled) * (1 - smooth(0.4, 0.8, p.cover));
        V.seam.value = 0.6 * (1 - thick);
        set(V.below, [fogC[0] * 0.62, fogC[1] * 0.62, fogC[2] * 0.6]);
        V.press.value.set(press[0], press[1]);

        const L = h.sun.light, k = y > -0.1 ? sd : md;
        L.position.set(k.x, Math.max(k.y, 0.12), k.z).normalize();
        const keyI = Math.max(direct[0], direct[1], direct[2], 1e-5);
        L.color.setRGB(direct[0] / keyI, direct[1] / keyI, direct[2] / keyI);
        L.intensity = keyI;
        s.direct = direct; s.keyDir.copy(L.position);
        h.post.occ.light.value.copy(L.position);
        const wet = !!h.preset.ssr && h.env.wetness > 0.05 && (h.env.snow ?? 0) < 0.5;
        h.post.occ.contact.value = wet || s.indoors || !L.castShadow ? 0 : smooth(0.2, 0.8, luminance(direct));

        const envSat = lerp(0.55, 0.38, smooth(0.35, 0.1, y)) + 0.19 * smooth(0, -0.08, y);
        const airPart = mixc(add(add(rolled(clearMean, press), mixc(nh, nz, 0.8)), scale(glow, 0.15)), scale(deckC, 1.1), U.veilAmount.value);
        const cover = lerp(smooth(0.15, 1, p.cover) * 0.7, 1, deck);
        const clouds = add(scale(cloudAmb, lerp(0.8, 1, deck)), scale(cloudSun, lerp(0.3, 0.35, deck)));
        set(V.envCloud, clouds); V.envCover.value = cover;
        V.envRef.value = Math.max(luminance(clouds), 1e-5);
        const hazeF = 1 - Math.exp((-Math.min(p.fogHeight, 120) * p.fog) / 0.65);
        V.envFog.value = hazeF;
        const baked = mixc(satc(mixc(airPart, clouds, cover), envSat), litFog, hazeF), bakedL = Math.max(luminance(baked), 1e-5);
        const fillC = chroma(baked);
        const occl = h.shared.skyVis ? 1 : 0;
        const fill = lerp(fillLevel(deg) * lerp(0.96, 1.1, murk) * lerp(1 + 0.08 * occl, 1, night) * (1 + 0.3 * smooth(0.4, 0.85, p.cover) * (1 - night)),
          s.ambient * lerp(lerp(1.3, 0.85, smooth(0, 0.6, p.gloom)) * (1 + 0.12 * occl), 0.85, night), deck);


        const target = THREE.MathUtils.clamp(fill * 1.02, legacyL * 0.4, legacyL * 6), stored = (legacyL * fill * 1.02) / target;
        const cast = chroma(mixc(mixc([1, 1, 1], chroma(MOONLIGHT), 0.6 * dark * (0.4 + 0.6 * up) * (1 - 0.7 * deck)), sunC, 0.1 * gold));
        const tone = (c: RGB): RGB => [(c[0] * cast[0] * stored) / bakedL, (c[1] * cast[1] * stored) / bakedL, (c[2] * cast[2] * stored) / bakedL];
        set(V.envGain, tone([1, 1, 1]));
        U.envSat.value = envSat;
        const irr = add(satc(fillC, 0.5), scale(direct, (Math.max(0.12, k.y) / Math.PI) * 0.5 / fill));
        const alb = mixc([0.19, 0.18, 0.14], [0.3, 0.3, 0.3], night);
        const bounce: RGB = [irr[0] * alb[0] * 1.5 * bakedL, irr[1] * alb[1] * 1.5 * bakedL, irr[2] * alb[2] * 1.5 * bakedL];
        set(V.ground, bounce);
        const skyline = mixc(bounce, scale(baked, 0.5), 0.5);
        set(V.skyline, skyline);
        s.ambient = target;
        s.skyLight = tone(baked); s.fog = fogC;

        const land = tone(mixc(bounce, skyline, 0.22));
        set(U.ground, land);
        s.ground = scale(land, fill / stored);

        set(F.lightColor, direct);
        const amb = scale(s.skyLight, fill / stored);
        set(F.ambientColor, amb);
        set(F.fogColor, fogC);
        set(h.post.refl.sky, mixc(fogC, amb, 0.4), 0.8);
      },
    };
  },
});
