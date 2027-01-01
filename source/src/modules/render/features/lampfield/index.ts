import * as THREE from 'three/webgpu';
import { defineFeature, type Graph } from '../../features.ts';
import { recordPlainAlbedo } from '../../lamp-albedo.ts';
import { CELL, COVER, GRID, LampGrid, MOST, PER_CELL } from '../../lamp-grid.ts';
import { lampResponse } from '../../lamp-response.ts';
import { LampShapes } from '../../lamp-shape.ts';
import { T, Fn, If, Loop, float, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, floor, length, normalize, texture, uv, uf, type N } from '../../tsl.ts';
import { eased } from '../../nearfalloff.ts';
import { BLADES, LEAVES, readTag } from '../ao/tag.ts';
import { cineStrength } from '../grade/cine.ts';
import { GREEN, MOST as MOST_GAIN, muteAt } from '../nightgreen/mute.ts';
import { clearAir } from '../volumetric/clear.ts';
import { medium } from '../volumetric/medium.ts';
import { heightPath } from '../volumetric/volume.ts';

const table = (data: Float32Array | Uint8Array, w: number, h: number) => {
  const t = data instanceof Uint8Array ? new THREE.DataTexture(data, w, h, THREE.RedFormat) : new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
};

export default defineFeature({
  name: 'lampfield',
  order: 63,
  needs: ['normal', 'albedo', 'indirect'],
  create(h) {
    if (!h.preset.ao) return null;
    const src = h.lamps.source(), sky = h.sky.u;
    let grid: LampGrid | null = null, beams: LampShapes | null = null;
    let cells: THREE.DataTexture, lamps: THREE.DataTexture, open: THREE.DataTexture;
    const gain = uf(0), mute = uf(0);
    let shown = 0, was = 0, easing = false;
    const at: N = T.uniform(new THREE.Vector4());
    const air: N = T.uniform(new THREE.Vector4(0.001, 300, 0, 20));
    const cine = cineStrength(h.quality, h.ctx.config.params.get('fx'));

    return {
      scene(color: N, g: Graph) {
        const S = g.S, nb = g.buf.normal, ab = g.buf.albedo, ib = g.buf.indirect;
        if (!nb || !ab || !ib) return color;
        recordPlainAlbedo(g.pass);
        if (!grid) {
          const shaped = LampShapes.any(h.lamps, h.env);
          grid = new LampGrid(src, shaped ? (t) => (beams = new LampShapes(h.lamps, h.env, h.shared, () => h.env.sunDirection.y, t, MOST)) : undefined);
          cells = table(grid.cells, GRID, GRID); lamps = table(grid.lamps, MOST, shaped ? 4 : 2); open = table(grid.open, GRID, GRID);
        }
        const C = texture(cells), L = texture(lamps), O = texture(open), B = beams;
        const own = h.shared.fogTransmittance;
        const out = g.layer(Fn(() => {
          const res = g.here(color).rgb.toVar();
          If(gain.greaterThan(0), () => {
            const st = S.snap(uv()).toVar(), d = S.dist(st).toVar();
            If(d.lessThan(COVER * 1.5), () => {
              const p = S.pos(st, d).toVar(), v0 = S.dir(p).toVar(), away = length(v0.xz).toVar();
              If(away.greaterThan(at.z).and(away.lessThan(COVER)), () => {
                const w = S.world(p).toVar();
                const cell = T.ivec2(floor(w.xz.sub(at.xy).div(CELL))).toVar();
                const bits = T.int(O.load(cell).r.mul(255).add(0.5)).toVar();
                const a = vec4(0).toVar(), tag = float(0).toVar();
                If(bits.greaterThan(0), () => { a.assign(ab.sample(st)); tag.assign(ib.sample(st).a); });
                const baked = T.step(0.4, tag).mul(T.step(tag, 0.75));
                If(dot(a, a).greaterThan(0).and(baked.lessThan(0.5)), () => {
                  const gn = nb.sample(st).toVar(), n = vec3(gn.xyz).toVar(), rough = gn.w.toVar();
                  If(dot(n, n).lessThan(0.25), () => { n.assign(S.normal(st, p)); rough.assign(0.8); });
                  const N0 = S.dir(normalize(n)).toVar(), V = normalize(v0.negate()).toVar();
                  const kind = readTag(tag, 0).kind, leaf = T.step(T.abs(kind.sub(LEAVES)), 0.5).toVar();
                  const alb = a.rgb.mul(a.a.oneMinus()).div(Math.PI).toVar();
                  const green = max(a.g, 0.01).reciprocal(), turf = max(T.step(T.abs(kind.sub(BLADES)), 0.5), smoothstep(0.7, 0.9, N0.y));
                  const grey = smoothstep(GREEN.red[0], GREEN.red[1], a.g.sub(a.r).mul(green)).mul(smoothstep(GREEN.blue[0], GREEN.blue[1], a.g.sub(a.b).mul(green))).mul(max(leaf, turf)).mul(mute);
                  alb.mulAssign(min(mix(a.rgb, vec3(T.luminance(a.rgb)), grey).div(max(a.rgb, 1e-3)), MOST_GAIN));
                  const matte = max(T.step(T.abs(kind.sub(BLADES)), 0.5), T.step(0.999, rough)).toVar();
                  const R = lampResponse({ albedo: a.rgb, metal: a.a, rough, n: N0, v: V, leaf, matte });
                  const row = C.load(cell).toVar();
                  Loop(PER_CELL, ({ i }: N) => {
                    If(bits.shiftRight(i).equal(0), () => { T.Break(); });
                    If(bits.shiftRight(i).bitAnd(1).equal(1), () => {
                      const id = i.equal(0).select(row.x, i.equal(1).select(row.y, i.equal(2).select(row.z, row.w)));
                      const idx = T.int(id).toVar();
                      const s = L.load(T.ivec2(idx, 0)).toVar(), v = s.xyz.sub(w).toVar(), d2 = dot(v, v).toVar();
                      If(d2.lessThan(s.w.mul(s.w)), () => {
                        const dist = T.sqrt(max(d2, 1e-4)).toVar(), dir = v.div(dist).toVar();
                        const q = d2.div(s.w.mul(s.w)), f = q.mul(q).oneMinus();
                        const o = L.load(T.ivec2(idx, 1)).toVar();
                        let E: N;
                        if (B) {
                          const was = max(eased(d2, LampShapes.knee(o.w)), 0.6).toVar();
                          E = o.rgb.mul(f.mul(f).div(was).mul(B.gain(L, idx, dir, d2, was, o.w))).toVar();
                        } else E = o.rgb.mul(f.mul(f).div(max(eased(d2, o.w), 0.6))).toVar();
                        R.add(E, dir);
                      });
                    });
                  });
                  let clear: N;
                  if (typeof own === 'function') clear = vec3(own(w));
                  else {
                    const x = max(length(p).sub(sky.fogStart), 0).toVar(), len = x.mul(x).div(x.add(air.w).add(1e-3)).toVar();
                    const up = w.y.sub(v0.y).sub(sky.fogBase).toVar();
                    clear = vec3(exp(heightPath(up, v0.y, len, air.y).mul(air.x).add(heightPath(up, v0.y, len, 22).mul(air.z)).negate()));
                  }
                  const k = gain.mul(smoothstep(COVER * 0.75, COVER, away).oneMinus()).toVar();
                  If(h.room.on.greaterThan(0), () => { k.mulAssign(h.room.mask(w.add(N0.mul(0.4))).oneMinus()); });
                  res.addAssign(R.diff.mul(alb).add(R.spec()).mul(k).mul(clear));
                });
              });
            });
          });
          return res;
        })(), color);
        out.value.name = 'env.lampfield';
        return out;
      },
      solve(s) {
        mute.value = muteAt(s.night);
        const f: THREE.Vector3 = sky.fogColor.value;
        const c = { weather: s.weather, density: sky.fogDensity.value, height: sky.fogHeight.value, sunY: h.env.sunDirection.y, morning: s.hour < 12.5, direct: s.direct, fog: [f.x, f.y, f.z] as [number, number, number] };
        const m = clearAir(medium(c), c, h.shared.daycine?.strength ?? cine);
        air.value.set(m.extinction[1], m.height, m.low, m.onset);
      },
      preRender(f) {
        const level = Math.min(1, Math.max(0, src.level()));
        if (f.snap || h.capture) { shown = level; easing = false; }
        else {
          if ((level > 0.001) !== (was > 0.001)) easing = true;
          const step = f.dt * 2.5;
          if (!easing || Math.abs(level - shown) <= step) { shown = level; easing = false; }
          else shown += Math.sign(level - shown) * step;
        }
        was = level;
        const woke = !gain.value;
        gain.value = shown > 0.001 ? shown : 0;
        if (!gain.value || !grid) return;
        const c = h.ctx.camera.position, ch = grid.update(c.x, c.z, f.dt, woke || f.snap || h.capture);
        if (ch) { lamps.needsUpdate = true; open.needsUpdate = true; }
        if (ch > 1) cells.needsUpdate = true;
        at.value.set(grid.x0, grid.z0, grid.near, 0);
      },
    };
  },
});
