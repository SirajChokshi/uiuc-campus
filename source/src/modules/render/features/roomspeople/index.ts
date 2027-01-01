import { drawnLater } from '../../../../core/later-passes.ts';
import { readsLate } from '../../budget/targets/rest.ts';
import * as THREE from 'three/webgpu';
import { defineFeature } from '../../features.ts';
import type { RoomLight } from '../../api.ts';
import { T, If, float, vec2, vec3, vec4, mix, max, min, clamp, dot, pow, normalize, smoothstep, saturate, texture, uf, u2, u3, type N } from '../../tsl.ts';
import { HOME, homeFill, homeRim, setHome } from './home.ts';
import { Aside, DIR, RISE, TINT, LOOK, PATCH, PATCH_SIZE, Patch, SKY, follow, gather, lum, newProbe, shaped } from './model.ts';
import { Surround, u4 } from './meter.ts';

export function isPerson(b: N, model: N): boolean {
  const m = b.material, a = (b.geometry ?? b.object?.geometry)?.attributes;
  return !!a && !model.transmission && m.userData?.weather === 'moving' && !!m.positionNode && !!(a.aBones || a.aSkin || a.aCrowd);
}

export default defineFeature({
  name: 'roomspeople',
  order: 34,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    let owner: object | null = null, light: RoomLight | null = null, shown: RoomLight | null = null, shownBy: object | null = null;
    let stamp = NaN, age = 0, fresh = 0, redraw = false, filled = false, travelled = 10;
    h.ctx.events.on('player:teleport', () => { travelled = 10; });
    const want = newProbe(), now = newProbe(), patch = new Patch(), around = new Surround();
    const half = new Uint16Array(patch.data.length), tex = new THREE.DataTexture(half, PATCH, PATCH * 2, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.name = 'roomspeople.patch'; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const field: N = texture(tex);

    const on = uf(0), mine = u3(), mineDir = u3(), at = u3(), corner = u2();
    const K0 = u4(), K1 = u4(), K2 = u4(), K3 = u4();
    h.env.shareRoomLight = (o, l) => {
      if (l) { owner = o; light = l; } else if (o === owner) { owner = light = null; }
    };
    const aside = new Aside(), look = new THREE.Vector3();
    const key: { x: number; z: number; rise: number; contrast: number; tint?: number[] } = { x: 0, z: 1, rise: 0.5, contrast: 1 }, tint = [1, 1, 1];
    h.shared.roomspeople = { active: () => on.value > 0, probe: () => now, read: () => around.inspect(h.ctx.renderer), key: () => (on.value > 0 ? key : null) };

    const upload = () => {
      for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(patch.data[i]);
      tex.needsUpdate = true;
      corner.value.set(patch.x0, patch.z0);
    };

    const carried = () => {
      const p = T.positionWorld, q = p.xz.sub(corner).div(PATCH_SIZE);
      const st = vec2(clamp(q.x, 0.5 / PATCH, 1 - 0.5 / PATCH), clamp(q.y, 0.5 / PATCH, 1 - 0.5 / PATCH).mul(0.5));
      const A = field.sample(st).level(0), B = field.sample(st.add(vec2(0, 0.5))).level(0);
      const edge = min(min(q.x, q.y), min(q.x.oneMinus(), q.y.oneMinus()));
      const level = smoothstep(2.2, 3, T.abs(p.y.sub(at.y).sub(1)));
      const known = saturate(A.a.mul(2)).mul(smoothstep(0, 0.1, edge)).mul(level.oneMinus()).mul(K3.z);
      const near = smoothstep(0.7, 1.8, T.length(p.xz.sub(at.xz))).oneMinus();
      const take = max(near, known.oneMinus()), inv = float(1).div(max(A.a, 1e-3));
      const base = mix(A.rgb.mul(inv), mine, take), dir = mix(B.rgb.mul(inv), mineDir, take);
      const key = base.mul(around.read(0)), fill = base.mul(around.read(1));
      const v = max(T.luminance(key), 1e-4).mul(K0.x), over = max(v.sub(K0.z), 0);
      const goal = min(v, K0.z).add(over.div(over.add(1)));
      const k = goal.div(v).mul(K0.x), short = vec3(0.92, 1, 1.15).mul(max(K0.y.sub(goal), 0));
      return { key: key.mul(k).add(short), fill: fill.mul(k).add(short), dir, w: max(near, known) };
    };

    const tame = (c: N, light: N, sky: N, ao: N, w: N, more: N | null) => {
      const R = c.reflectedLight;
      const sunKey = c.envKey ? vec3(c.envKey).toVar() : vec3(0);
      const pooled = max(vec3(R.directDiffuse).sub(sunKey), 0).toVar();
      const sun = c.envKey ? saturate(T.luminance(sunKey).div(max(T.luminance(R.directDiffuse), 1e-5))) : float(0);
      const held = saturate(T.luminance(light).mul(2.5)).mul(sky.mul(0.6).oneMinus()).mul(mix(1, ao, 0.6)).toVar();
      const most = T.diffuseContribution.mul(light).mul(0.5).add(0.003);
      R.directSpecular.mulAssign(mix(float(1), mix(held.mul(0.4), float(1), sun), w));
      const kept = sunKey.add(min(pooled.mul(held.mul(K0.w)), most));
      R.directDiffuse.assign(mix(R.directDiffuse, more ? kept.add(more) : kept, w));
    };

    const handOver = (b: N) => {
      const c = b.context, inside = c.envInside, g = carried();
      const K = vec4(T.varying(vec4(mix(g.fill, g.key, K2.z).mul(K3.w).add(vec3(0.95, 1, 1.08).mul(max(K0.y.mul(LOOK.evenDark).sub(T.luminance(g.key).mul(K3.w)), 0))), g.w), 'vRoomEven')).toVar();
      const n = vec3(T.normalWorld).toVar(), p = vec3(T.positionWorld).toVar();
      const refl = T.reflect(normalize(p.sub(T.cameraPosition)), n).toVar();
      If(on.greaterThan(0).and(inside.greaterThan(0)), () => {
        const w = inside.mul(saturate(K.a)).toVar();
        c.irradiance.assign(mix(c.irradiance, K.rgb.mul(Math.PI), w));
        c.radiance.assign(mix(c.radiance, K.rgb.mul(mix(0.3, 0.8, refl.y.mul(0.5).add(0.5))), w));
        tame(c, K.rgb, mineDir.z, float(1), w, null);
      });
    };

    let measured = false, dt = 0;
    const measure = () => {
      const a = at.value;
      around.draw(h.ctx.renderer, a.x, a.y + 1.2, a.z, now, dt, fresh > 0 || h.capture);
      fresh -= dt;
    };

    return {
      pre(color, g) {
        around.build(g);
        drawnLater((r) => { around.draw(r, 0, 0, 0, now, 0, true); around.forget(); });
        readsLate(g, { due: () => !!on.value && around.ready, early: () => { measure(); measured = true; } });
        return color;
      },

      ambientFinal(b, model) {
        if (!isPerson(b, model)) return;
        if (shaped(b)) { handOver(b); return; }
        const c = b.context, inside = c.envInside, g = carried();
        const v0 = T.varying(vec4(g.key, g.w), 'vRoomKey'), v1 = T.varying(vec4(g.fill, g.dir.z), 'vRoomFill'), v2 = T.varying(g.dir.xy, 'vRoomDir');
        const n = vec3(T.normalWorld).toVar(), ng = vec3(T.normalWorldGeometry).toVar(), p = vec3(T.positionWorld).toVar();
        const V = normalize(T.cameraPosition.sub(p)).toVar(), refl = T.reflect(V.negate(), n).toVar();
        const K = vec4(v0).toVar(), F = vec4(v1).toVar(), D = vec2(v2).toVar();
        If(on.greaterThan(0).and(inside.greaterThan(0)), () => {
          const w = inside.mul(saturate(K.a)).toVar(), sky = saturate(F.a).toVar();
          const lead = saturate(T.length(D)).toVar();
          const flat = D.add(vec2(0.8, 0.6).mul(lead.oneMinus().mul(0.6))).toVar();
          const L = normalize(vec3(flat.x, mix(K3.x, K3.y, sky), flat.y)).toVar();
          const m = normalize(mix(n, ng, 0.25)).toVar(), nl = dot(m, L).toVar();
          const contrast = mix(K1.x, K1.y, lead).toVar();
          const vert = m.y.mul(mix(K1.w, K1.z, smoothstep(-0.3, 0.3, m.y))).add(1);
          const legs = mix(K2.x, float(1.06), smoothstep(0, 1.4, p.y.sub(at.y)));
          const turn = max(nl, nl.mul(0.6)).mul(contrast).add(1.02);
          const side = smoothstep(-0.4, 0.7, nl).mul(mix(0.5, 1, saturate(m.y.add(1)))).toVar();
          const shape = vec3(max(turn.mul(vert).mul(legs), 0.3)).toVar();
          homeFill(shape, vec3(0).toVar(), K.rgb, m, L, vec3(0, 1, 0), float(1), float(1), vec3(1));
          const lit = mix(F.rgb, K.rgb, side).mul(shape).toVar();
          c.irradiance.assign(mix(c.irradiance, lit.mul(Math.PI), w));

          const ao = saturate(c.ambientOcclusion).toVar(), alb = T.diffuseContribution;
          const graze = saturate(dot(ng, V)).oneMinus().toVar();
          const facing = smoothstep(0.1, 0.8, dot(ng, L)).mul(saturate(dot(V, L).mul(-1).add(0.6)));
          const fibre = mix(vec3(T.luminance(alb)), alb, 0.6);
          const fuzz = T.sqrt(max(fibre, 0)).mul(0.5).add(fibre.mul(0.5)).toVar();
          const edge = homeRim(K.rgb.mul(pow(graze, 3).mul(facing).mul(K2.y).mul(mix(0.5, 1, lead))), K.rgb.mul(0.3), ng, V, L, vec3(0, 1, 0), float(1), float(1), vec3(1));
          const rim = fuzz.mul(edge).add(F.rgb.mul(graze.mul(graze).mul(0.8).add(0.2)).mul(K2.w).mul(legs)).mul(ao);

          const seen = F.rgb.mul(mix(0.3, 0.8, refl.y.mul(0.5).add(0.5))).add(K.rgb.mul(pow(saturate(dot(refl, L)), 4).mul(0.8)));
          c.radiance.assign(mix(c.radiance, seen, w));

          tame(c, K.rgb, sky, ao, w, rim);
        });
      },

      preRender(f) {
        dt = f.dt; measured = false;
        const pl = h.ctx.services.player, walked = travelled <= 0 && !h.capture;
        if (travelled > 0 && f.dt > 0) travelled--;
        if (!light || !h.state.indoors || !pl) { on.value = 0; shown = shownBy = null; setHome(0); return; }
        const { x, y, z } = pl.position;
        if (!gather(light, x, z, want)) {
          if (shown !== light) { on.value = 0; setHome(0); }
          return;
        }
        const moved = Math.hypot(x - at.value.x, z - at.value.z) > 3, other = shown !== light;
        const jumped = !shown || moved || (other && shownBy !== owner) || (h.capture && other);
        const was = lum(now);
        follow(now, want, f.dt, h.capture || jumped);
        const is = lum(now), flipped = !jumped && Math.max(was, is) > 2 * Math.min(was, is);
        const s = light.stamp?.() ?? 0;
        age += f.dt;
        if (jumped && !shown && walked && light.home) {
          patch.begin(x, z); patch.work(light, 4); stamp = s; age = 0; filled = false; K3.value.z = 0;
        } else if (jumped || flipped || (h.capture && (s !== stamp || patch.strayed(x, z)))) {
          patch.begin(x, z); patch.work(light, PATCH); upload(); stamp = s; age = 0; filled = true; K3.value.z = 1;
        } else if (other) {
          patch.begin(x, z); stamp = s; age = 0; filled = false; K3.value.z = 0;
        } else if (patch.busy) {
          if (patch.work(light, filled ? 2 : 4)) { upload(); filled = true; }
        } else if (patch.strayed(x, z) || (Math.abs(s - stamp) > 0.01 && age > 0.5)) {
          patch.begin(x, z); stamp = s; age = 0;
        }
        if (filled) K3.value.z = Math.min(1, K3.value.z + f.dt * 3);
        if (jumped) { around.forget(); fresh = 0.25; redraw = h.capture; }
        shownBy = owner;
        shown = light;
        mine.value.set(now[0], now[1], now[2]);
        mineDir.value.set(now[DIR], now[DIR + 1], now[SKY]);
        at.value.set(x, Math.abs(y - light.floorY) < 1 ? light.floorY : y, z);
        K0.value.set(LOOK.gain, LOOK.least, LOOK.knee, LOOK.pooled);
        K1.value.set(LOOK.shapeLow, LOOK.shapeHigh, LOOK.up, LOOK.down);
        K2.value.set(LOOK.legs, LOOK.rim, LOOK.evenMix, LOOK.wrap);
        K3.value.x = LOOK.high; K3.value.y = LOOK.low; K3.value.w = light.home ? HOME.even : LOOK.even;
        const rest = (1 - Math.min(1, Math.hypot(now[DIR], now[DIR + 1]))) * 0.6;
        key.x = now[DIR] + 0.8 * rest; key.z = now[DIR + 1] + 0.6 * rest;
        key.rise = light.home ? now[RISE] : LOOK.evenRise * (1.3 - 0.6 * now[SKY]);
        const clear = Math.min(1, Math.max(0, (is - 0.05) / 0.15));
        key.contrast = LOOK.evenContrast * (0.55 + 0.45 * clear);
        setHome(light.home ? clear : 0);
        if (light.home) {
          const cam = h.ctx.camera;
          let vx = cam.position.x - x, vz = cam.position.z - z;
          if (Math.hypot(vx, vz) < 0.3) { cam.getWorldDirection(look); vx = -look.x; vz = -look.z; }
          K3.value.w *= aside.turn(key, vx, vz, clear, f.dt, h.capture || jumped);
          mineDir.value.x = key.x; mineDir.value.y = key.z;
        }
        for (let i = 0; i < 3; i++) tint[i] = now[TINT + i];
        key.tint = light.home ? tint : undefined;
        on.value = 1;
      },

      postRender() {
        if (!on.value || !around.ready) return;
        if (!measured) measure();
        measured = false;
        if (redraw) {
          redraw = false;
          (h.ctx.renderer as N).updateFrame?.(0);
          h.post.render();
        }
      },
    };
  },
});
