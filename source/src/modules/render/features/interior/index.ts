import * as THREE from 'three/webgpu';
import { loadWork, portalsFor } from '../../../../core/portals.ts';
import type { FloorInfo, InteriorFloor } from '../../../interiors/api.ts';
import { luminance, type RGB } from '../../atmosphere.ts';
import { defineFeature, ownLight, type LightState } from '../../features.ts';
import { generatedFloor } from '../../interior.ts';
import { T, If, float, vec2, vec3, mix, max, min, smoothstep, saturate, dot, abs, select, texture, u2, u3, type N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { replaceFill } from './adopt.ts';
import { Field, L } from './bake.ts';
import { balanced, grey } from './colour.ts';
import { adapt, authored, FIXED, metered } from './eye.ts';
import { mirrorChange } from './mirror.ts';
import { Baker, offerSettling, type Beam, type Port } from './oven.ts';
import { describe, exposePanes, type Frame } from './scene.ts';
import { RoomShadow } from './shade.ts';
import { Variants } from './variants.ts';
import { beamGain, beams } from '../roomslamps/shade.ts';
import { BY_DAY, dimmed, dusk } from '../roomlight/dusk.ts';
import { fixtures } from '../roomlight/mood.ts';

const u4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const set = (u: N, c: RGB, k = 1) => u.value.set(c[0] * k, c[1] * k, c[2] * k);

const K = { sky: 1.3, skyFill: 0.18, lamp: 0.5, lampFill: 0.07, sun: 4.0, bounce: 0.42, pool: 0.4, spec: 9, byDay: BY_DAY, ceiling: 0.93, ceilingDay: 0.32 };

const baked = (m: N, model: object = {}) => ownLight({ material: m }, model) || !!m.envNode;

const OUTDOORS = /^(buildings|world\..*)$/;
const STOCK_MODEL = THREE.MeshStandardNodeMaterial.prototype.setupLightingModel, PHYSICAL_MODEL = THREE.MeshPhysicalNodeMaterial.prototype.setupLightingModel;

export default defineFeature({
  name: 'interior',
  order: 28,
  on: ['medium', 'high', 'ultra'],
  create(host) {
    const { ctx, room } = host, fine = host.quality !== 'medium';
    const SIZE = fine ? 320 : 224;
    const data = new Uint16Array(SIZE * SIZE * L.count * 4);
    const tex = new THREE.DataArrayTexture(data, SIZE, SIZE, L.count);
    tex.type = THREE.HalfFloatType; tex.format = THREE.RGBAFormat;
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
    const node = texture(tex);
    const shadows = new RoomShadow(ctx.renderer, fine ? 1536 : 1024, fine ? 13 : 11);

    const U = {
      xf: u4(), grid: u4(), ext: u2(1, 1),
      sky: u3(), sun: u3(), sunDir: u3(0, 1, 0), toSun: u3(0, 1, 0), cool: u3(), warm: u3(), pane: u3(),
      mixv: u4(),
    };

    const inv = 1 / SIZE;
    const at = (st: N, l: number) => node.sample(st).depth(T.int(l)).level(0).toVar();
    const turn = (v: N) => vec2(v.x.mul(U.xf.z).sub(v.y.mul(U.xf.w)), v.x.mul(U.xf.w).add(v.y.mul(U.xf.z)));
    const flat3 = (v: N, y: N) => vec3(turn(v), 0).xzy.add(vec3(0, y, 0)).toVar();
    const cellAt = (q: N) => T.floor(T.clamp(q, vec2(0), U.ext).div(U.grid.z)).add(0.5).mul(inv).toVar();
    const smoothAt = (q: N) => T.clamp(q, vec2(0), U.ext).div(U.grid.z).mul(inv).toVar();
    const rec = (id: N, k: number) => {
      const i = T.floor(id.add(0.5)).mul(2).add(k), row = T.floor(i.add(0.5).mul(inv));
      return vec2(i.sub(row.mul(SIZE)), row).add(0.5).mul(inv);
    };
    const through = (id: N, p: N, d: N) => {
      const a = at(rec(id, 0), L.table), b = at(rec(id, 1), L.table), c = a.xy.add(a.zw);
      const n = vec2(T.cos(b.x), T.sin(b.x)).toVar(), t = vec2(n.y, n.x.negate()).toVar();
      const out = dot(d.xz, n).negate().toVar();
      const dist = dot(p.xz.sub(c), n).div(max(out, 0.02)).toVar();
      const hit = p.add(d.mul(dist)).toVar();
      return { u: dot(hit.xz.sub(c), t).toVar(), y: hit.y, t: select(out.greaterThan(0.03).and(dist.greaterThan(-0.4)), dist, float(1e4)).toVar(), hw: abs(b.y).toVar(), framed: T.step(0, b.y), y0: b.z, y1: b.w };
    };
    const aperture = (w: ReturnType<typeof through>, ex: N, ey: N) =>
      smoothstep(ex.negate(), ex, w.hw.sub(abs(w.u))).mul(smoothstep(ey.negate(), ey, min(w.y.sub(w.y0), w.y1.sub(w.y)))).mul(T.step(w.t, 200));

    const shade = (b: N, glow: N) => {
      const p0 = T.positionWorld, ng = T.normalWorldGeometry;
      const p = vec3(turn(p0.xz.sub(U.xf.xy)), 0).xzy.add(vec3(U.grid.x.negate(), p0.y.sub(U.grid.w), U.grid.y.negate())).toVar();
      const n = flat3(T.normalWorld.xz, T.normalWorld.y);
      const g = flat3(ng.xz, ng.y);
      const reach = max(U.grid.z.mul(1.1), 0.35);
      const q = p.xz.add(g.xz.mul(reach)).toVar(), st = cellAt(q);
      const B = at(st, L.box);
      const inset = min(vec2(U.grid.z.mul(0.5)), B.zw.sub(B.xy).mul(0.5)).toVar();
      const sm = smoothAt(T.clamp(q, B.xy.add(inset), B.zw.sub(inset)));
      const D = at(sm, L.day), A = at(sm, L.lamp), R = at(sm, L.room), M = at(sm, L.misc), I = at(st, L.pick);
      const H = max(R.x, 2).toVar(), y = T.clamp(p.y, 0, H).toVar(), hf = y.div(H).toVar();
      const up = saturate(n.y).toVar(), down = saturate(n.y.negate()).toVar(), wallf = abs(n.y).oneMinus().toVar();
      const overhead = down.mul(smoothstep(1.6, 2.1, p.y)).toVar();
      const head = smoothstep(1.4, H.max(2.4), p.y).mul(abs(g.y).oneMinus()).toVar();
      const open = mix(mix(R.w, R.z, abs(g.y)), float(1), max(saturate(g.y.negate()).mul(smoothstep(1.6, 2.1, p.y)).mul(0.75), head.mul(0.5))).toVar();

      const eve = dusk(D.w, U.mixv.x), tint = mix(U.cool, U.warm, R.y).mul(eve.tint).toVar();
      const floorTint = mix(vec3(1.04, 0.995, 0.93), vec3(1.14, 0.98, 0.82), M.y).toVar();
      const hemiTint = mix(vec3(1), floorTint, n.y.mul(-0.5).add(0.5)).toVar();
      const form = n.x.mul(0.12).add(n.z.mul(0.07)).add(1).toVar();

      const share = T.length(D.yz).min(1).toVar(), ahead = dot(n.xz, D.yz).toVar();
      const band = mix(float(1), 0.7, smoothstep(0.7, 1.1, y.div(min(H, 4))));
      const spread = share.oneMinus();
      const E = max(D.x, 0).toVar();
      const steep = E.mul(min(E, 1.2).mul(0.75).add(0.45)).mul(mix(float(1), M.z, smoothstep(0.05, 0.45, y).oneMinus()));
      const far = E.mul(0.8).add(T.sqrt(E).mul(0.2)).toVar();
      const wrap = saturate(ahead.div(max(share, 0.05)).mul(0.6).add(0.4)).toVar();
      const skyE = steep.mul(share.mul(up).mul(0.95).add(spread.mul(up.mul(0.7).add(wallf.mul(0.5)))).add(down.mul(0.15)))
        .add(far.mul(share).mul(wallf).mul(wrap.mul(wrap).mul(1.05).add(0.08)));
      const skyD = U.sky.mul(skyE.mul(band).mul(K.sky)).toVar();
      const gentle = mix(vec3(T.luminance(U.sky)), U.sky, 0.4).toVar();
      const skyF = gentle.mul(floorTint).mul(D.w.mul(K.skyFill)).mul(form).mul(down.mul(0.15).add(0.95).sub(up.mul(0.15))).toVar();

      const power = mix(float(1), U.mixv.x, dimmed(E, D.w)).toVar();
      const fside = dot(n.xz, A.yz).toVar();
      const wash = mix(float(0.84), 1.1, smoothstep(0, 0.6, hf));
      const flobe = up.mul(hf.mul(0.3).add(1)).add(wallf.mul(T.clamp(fside.mul(0.8).add(0.64), 0.3, 1.2)).mul(wash).mul(form));
      const lampD = tint.mul(A.x.mul(flobe).mul(power).mul(eve.pools).mul(K.lamp)).toVar();
      const lampF = tint.mul(hemiTint).mul(A.w.mul(power).mul(eve.fill).mul(K.lampFill)).mul(form).mul(up.mul(0.15).add(0.95)).toVar();
      if (beams.on) lampD.mulAssign(beamGain(at(sm, L.near), at(sm, L.beam), hf.oneMinus(), H, up, wallf));

      const lit = gentle.mul(min(E, 1).mul(K.sky * 0.7)).add(U.sun.mul(M.w.mul(0.55))).add(tint.mul(A.x.mul(power).mul(K.lamp)));
      const bounce = lit.mul(floorTint).mul(mix(float(1.2), 0.95, hf).mul(K.bounce)).toVar();
      const back = bounce.mul(down.mul(0.6).add(wallf.mul(0.25)));

      const feet = T.exp(y.mul(-2)).mul(0.15).mul(abs(g.y).oneMinus()).oneMinus();
      const ground = mix(float(1), M.x, smoothstep(0.04, 0.35, y).oneMinus().mul(smoothstep(0.5, 0.9, g.y))).toVar();
      const occ = open.mul(feet).mul(ground).toVar();
      const soft = skyF.add(lampF).add(back).mul(occ).toVar();

      const mild = mix(vec3(1), floorTint, 0.4).toVar();
      const over = gentle.add(U.sky).mul(0.5).mul(far.mul(K.ceilingDay).add(D.w.mul(K.skyFill)))
        .add(U.sun.mul(M.w.mul(0.12)))
        .add(mix(vec3(T.luminance(tint)), tint, 0.7).mul(mix(A.x, A.w, 0.55).mul(K.lamp * 0.76).add(A.w.mul(K.lampFill)).mul(power).mul(eve.fill.mul(0.6).add(0.4))))
        .mul(mild).mul(K.ceiling).toVar();
      const out = max(mix(skyD.add(lampD).mul(mix(float(1), occ, 0.75)).add(soft), over.mul(occ), overhead), 0).toVar();

      const c = b.context, RL = c.reflectedLight;
      RL.directDiffuse.assign(tint.mul(T.luminance(RL.directDiffuse)).mul(U.mixv.z)); RL.directSpecular.mulAssign(U.mixv.z);

      const alb = T.diffuseContribution;
      If(I.w.greaterThan(0.001).and(U.sun.y.greaterThan(0.001)), () => {
        const w = through(I.x, p.add(g.mul(0.02)), U.sunDir);
        const e = max(w.t, 0).mul(U.mixv.y).add(0.03).toVar();
        const cov = aperture(w, e, e).toVar();
        if (fine) {
          const W = w.hw.mul(2).toVar(), hh = w.y1.sub(w.y0).toVar(), cnt = max(T.round(W.div(1.3)), 1).toVar(), sp = W.div(cnt).toVar();
          const xm = w.u.add(w.hw).div(sp), bar = abs(T.fract(xm.add(0.5)).sub(0.5)).mul(sp);
          const inside = T.step(0.5, xm).mul(T.step(xm, cnt.sub(0.5)));
          const ym = w.y.sub(w.y0).toVar();
          const tall = T.step(3, hh);
          const tr = select(tall.greaterThan(0.5), abs(T.fract(ym.div(1.6).add(0.5)).sub(0.5)).mul(1.6).add(T.step(ym, 0.8).add(T.step(T.ceil(hh.sub(0.5).div(1.6)).mul(1.6).sub(0.8), ym)).mul(9)), select(W.lessThan(2), abs(ym.sub(hh.mul(0.55))), float(9)));
          const bars = min(bar.add(inside.oneMinus().mul(9)), tr);
          const dim = float(0.035).div(e.add(0.035)).mul(smoothstep(0, e.add(0.03), bars).oneMinus());
          cov.mulAssign(dim.mul(w.framed).mul(1.1).min(0.85).oneMinus());
        }
        const k = cov.mul(I.w).mul(saturate(dot(g, U.sunDir).mul(8))).toVar();
        If(k.greaterThan(0.001), () => {
          k.mulAssign(shadows.visible(p0, ng, U.toSun));
        });
        const d = U.sun.mul(k).mul(alb).mul(saturate(dot(n, U.sunDir))).toVar();
        RL.directDiffuse.addAssign(d);
        if (c.envKey) c.envKey.addAssign(d);
      });

      const rough = T.roughness.toVar();
      glow.assign(out.mul(0.75));
      If(rough.lessThan(0.75), () => {
        const vw = T.reflect(p0.sub(T.cameraPosition).normalize(), T.normalWorld).toVar();
        const r = flat3(vw.xz, vw.y);
        const o = vec3(p.x, y, p.z).toVar();
        const rs = vec3(abs(r.x).max(1e-3), abs(r.y).max(1e-3), abs(r.z).max(1e-3)).toVar();
        const tx = select(r.x.greaterThan(0), B.z.sub(o.x), o.x.sub(B.x)).max(0).div(rs.x);
        const ty = select(r.y.greaterThan(0), H.sub(o.y), o.y).max(0).div(rs.y).toVar();
        const tz = select(r.z.greaterThan(0), B.w.sub(o.z), o.z.sub(B.y)).max(0).div(rs.z);
        const th = min(tx, tz).toVar(), t = min(min(th, ty), 40).toVar();
        const hit = o.add(r.mul(t)).toVar();
        const flat = T.step(ty, th).toVar();
        const blurk = rough.mul(rough).mul(1.2).add(0.02).toVar(), blur = t.mul(blurk).add(0.03).toVar();
        const stretch = blur.div(max(abs(r.y), 0.15)).min(t.mul(0.8).add(0.3)).toVar();
        const hq = T.clamp(hit.xz, B.xy.add(0.25), max(B.zw.sub(0.25), B.xy.add(0.25))).toVar();
        const J = at(cellAt(hq), L.pick);
        const hs = smoothAt(hq), HD = at(hs, L.day), HA = at(hs, L.lamp).x.mul(power);

        const wall = U.sky.mul(HD.x.mul(saturate(dot(r.xz, HD.yz).negate()).mul(0.8).add(0.15)).mul(K.sky).add(HD.w.mul(K.skyFill))).add(tint.mul(HA.mul(K.lamp * 0.7).add(A.w.mul(K.lampFill).mul(power))));
        const slab = select(r.y.greaterThan(0), over.mul(0.7), U.sky.mul(HD.x).add(tint.mul(HA.mul(K.lamp + K.lampFill))).mul(floorTint).mul(0.35));
        const col = mix(wall.mul(0.55), slab, flat).toVar();

        If(J.y.greaterThan(0.5), () => {
          const w = through(J.y, o, r);
          const ex = t.mul(blurk).mul(1.2).add(0.08).min(w.hw.add(0.5)).toVar(), ey = ex.mul(2).min(2).toVar();
          const cov = aperture(w, ex, ey).toVar();
          const wh = w.y1.sub(w.y0), keepE = w.hw.mul(2).div(w.hw.mul(2).add(ex)).mul(wh.div(wh.add(ey)));
          const sky = U.pane.mul(mix(float(0.55), 1.15, smoothstep(w.y0, w.y1, w.y)));
          col.assign(mix(col, sky, saturate(cov.mul(keepE).mul(1.15))));
        });
        If(J.z.greaterThan(0.5).and(r.y.greaterThan(0.02)), () => {
          const f = at(rec(J.z, 0), L.table), f2 = at(rec(J.z, 1), L.table);
          const tf = max(f2.x.sub(o.y), 0).div(r.y).toVar();
          const fwd = r.xz.div(max(T.length(r.xz), 1e-3)).toVar(), rel = o.xz.add(r.xz.mul(tf)).sub(f.xy).toVar();
          const rad = f.z.add(f.w).mul(0.5).clamp(0.18, 0.6).toVar(), room4 = f2.z.div(1.8).toVar();
          const spreadW = tf.mul(blurk).mul(0.8).toVar();
          const ba = min(rad.add(spreadW), room4).max(0.1).toVar(), bl = min(rad.add(spreadW.div(max(r.y, 0.25))), room4).max(0.1).toVar();
          const dd = vec2(dot(rel, vec2(fwd.y, fwd.x.negate())).div(ba), dot(rel, fwd).div(bl));
          const d2 = dot(dd, dd).toVar();
          const m = T.exp(d2.mul(-1.8)).mul(smoothstep(1.5, 3.2, d2).oneMinus()).mul(rad.mul(rad).div(ba.mul(bl)));
          col.addAssign(tint.mul(m.mul(smoothstep(th.mul(0.85), th.add(0.5), tf).oneMinus()).mul(f2.y).mul(power).mul(K.spec)));
        });
        glow.assign(mix(col.mul(open.mul(0.5).add(0.5)).mul(ground), glow, smoothstep(0.4, 0.75, rough)));
      });
      if (b.context.lightingModel.clearcoat && b.context.lightingModel.clearcoatRadiance) b.context.lightingModel.clearcoatRadiance.assign(glow);
      return out;
    };

    const eligible = new WeakMap<object, boolean>();
    const adopted = new WeakSet<object>();
    const takes = (b: N, model: object) => !baked(b, model) && !OUTDOORS.test(b.name);

     
    const claim = (m: N, own: boolean): boolean => {
      let ok = eligible.get(m);
      if (ok !== undefined) return ok;
      ok = m.isMeshStandardMaterial === true && m.lights !== false && !m.lightsNode && !m.fragmentNode && !(m.transmission > 0) && !m.transmissionNode && !ownLight({ material: m }, {}) && takes(m, {});
      if (ok && m.isNodeMaterial && m.setupLightingModel !== STOCK_MODEL && m.setupLightingModel !== PHYSICAL_MODEL) {
        try { const model = m.setupLightingModel({}); ok = model instanceof THREE.PhysicalLightingModel && takes(m, model); } catch { ok = false; }
      }
      if (ok && own && map && m.isMeshStandardNodeMaterial && m.colorNode && replaceFill(m, map)) adopted.add(m);
      eligible.set(m, ok!);
      return ok!;
    };

    room.model = {
      takes,
      light: (b) => {
        const specular = vec3(0).toVar();
        for (const v of [T.normalWorldGeometry, T.normalWorld, T.positionWorld]) v.toVar();
        return { diffuse: shade(b, specular), specular };
      },
      lamps: host.lamps.soft,
    };
    const variants = new Variants(ctx.renderer, ctx.scene, ctx.camera, !host.capture, host.webgpu, claim);

    let floor: FloorInfo | null = null, field: Field | null = null, frame: Frame | null = null, scene: ReturnType<typeof describe> | null = null;
    let casters: THREE.Object3D[] = [], map: THREE.Texture | null = null;
    let group: THREE.Object3D | null = null, wait = 0, snap = true, sunOn = false, on = false, left = 0, held = false, drawn = 0, lit = false;
    let watchers: (() => void)[] = [];

    const adopt = (g: THREE.Object3D) => {
      map = g.userData.light as THREE.Texture;
      return g.children.some((o) => { const m = (o as THREE.Mesh).material; return (o as THREE.Mesh).isMesh && !Array.isArray(m) && claim(m, true) && adopted.has(m); });
    };

    const pooled: THREE.PointLight[] = ctx.scene.children.filter((o): o is THREE.PointLight => o.name === 'env.lamp');
    const pooledHere = () => {
      const c = ctx.camera.position;
      let e = 0;
      for (const l of pooled) {
        if (l.intensity <= 0) continue;
        const range = l.distance, I = l.intensity * (0.2126 * l.color.r + 0.7152 * l.color.g + 0.0722 * l.color.b);
        const d = Math.hypot(l.position.x - c.x, l.position.y - c.y, l.position.z - c.z);
        if (d >= range) continue;
        const w = 1 - (d / range) ** 4, ref2 = Math.max(1, range / 3) ** 2;
        e += (I * 1.2 * w * w) / (Math.max(d * d, 0.6) + ref2 * 0.7) / Math.PI;
      }
      return e;
    };

    const sunFor = (s: LightState) => smooth(0.03, 0.14, host.env.sunDirection.y) * smooth(0.15, 0.7, s.weather.sun);
    const lean = (f: Frame, kd: THREE.Vector3, out: THREE.Vector3) => {
      const el = THREE.MathUtils.clamp(kd.y, 0.2, 0.6), sc = Math.sqrt(1 - el * el) / (Math.hypot(kd.x, kd.z) || 1);
      return out.set((kd.x * f.c - kd.z * f.s) * sc, el, (kd.x * f.s + kd.z * f.c) * sc);
    };

    type Described = ReturnType<typeof describe>;
    type Inside = NonNullable<typeof ctx.services.interiors.inside>;
    let early: { fl: FloorInfo; g: THREE.Object3D; scene: Described; got: [Field, boolean] | null } | null = null;
    const describeFloor = (st: Inside, fl: FloorInfo, g: THREE.Object3D) =>
      describe(ctx, st.building, fl, st.interior?.floors?.find((f) => f.level === fl.level) as InteriorFloor | undefined, g);
    const begin = (g: THREE.Object3D) => {
      const I = ctx.services.interiors, st = I?.inside, fl = I?.floor;
      if (!baker?.active || !st || !fl?.rooms.length || authored(I) || fl === floor || generatedFloor(ctx.scene) !== g) return;
      try {
        const sc = describeFloor(st, fl, g);
        if (!sc.plan.rooms.length) return;
        const beam = beamAhead(sc, st.building, fl.floorY);
        early = { fl, g, scene: sc, got: null };
        baker.bake(sc.plan, SIZE, beam);
      } catch { early = null;   }
    };

    const foresee = (st: Inside, fl: FloorInfo, g: THREE.Object3D, seen: typeof ctx) => {
      if (host.capture || floor || !fl.rooms.length || !variants.attach(room.enclosed)) return null;
      try {
        if (!adopt(g)) return null;
        baker ??= typeof Worker === 'undefined' ? null : spawn();
        if (!baker?.active) return null;
        const sc = describe(seen, st.building, fl, st.interior?.floors?.find((f) => f.level === fl.level) as InteriorFloor | undefined, g);
        if (!sc.plan.rooms.length) return null;
        const mine = (early = { fl, g, scene: sc, got: null });
        baker.bake(sc.plan, SIZE, beamAhead(sc, st.building, fl.floorY));
        const L = room.enclosed!;
        return { ready: baker.ready(), lights: (m: N, was: N) => (was === L.outside && claim(m, true) ? L.inside : was), drop: () => { if (early === mine) { early = null; baker?.bake(null, SIZE); } } };
      } catch { early = null; return null; }
    };

    let coming: THREE.Object3D | null = null;
    const arrive = () => {
      if (!coming) return;
      const g = coming, fl = ctx.services.interiors?.floor;
      if (g.parent && fl === floor && loadWork() !== null) return;
      coming = null;
      begin(g);
    };

    const load = (fl: FloorInfo | null) => {
      const ahead = early;
      early = null;
      floor = fl; field = null; scene = null; group = null; casters = []; snap = true; wait = 0; held = false; drawn = 0; lit = false;
      sunOn = false;
      const st = ctx.services.interiors?.inside;
      const g = fl && st && fl.rooms.length ? generatedFloor(ctx.scene) : null;
      const ready = ahead && ahead.fl === fl && ahead.g === g ? ahead : null;
      if (!ready) { baker?.bake(null, SIZE); last.set(0, 0, 0); }
      variants.enter(null);
      if (!g || !fl || !st || !variants.attach(room.enclosed)) return;
      if (!adopt(g)) return;
      baker ??= host.capture || typeof Worker === 'undefined' ? null : spawn();
      scene = ready?.scene ?? describeFloor(st, fl, g);
      if (!scene.plan.rooms.length) return;
      frame = scene.frame; group = g;
      casters = g.children.filter((o) => !(o as THREE.Mesh).isMesh);
      if (fl.group) casters.push(fl.group);
      const y0 = fl.floorY - 1, y1 = fl.floorY + Math.max(fl.height || 3, ...scene.plan.rooms.map((r) => r.h)) + 0.5;
      variants.enter({
        roots: fl.group ? [g, fl.group] : [g],
        holds: (x, y, z) => {
          if (y < y0 || y > y1) return false;
          if (!field) return room.contains(x, y, z, y0, y1);
          const [a, b] = local(x, z), r = field.roomAt(a, b);
          return r >= 0 && !field.plan.rooms[r].neutral;
        },
      }, (left = !host.capture && loadWork() !== null ? 2 : 0) > 0);
      field = baker?.active ? null : new Field(scene.plan, SIZE, data);
      U.xf.value.set(frame.ox, frame.oz, frame.c, frame.s);
      if (ready?.got) { field = ready.got[0]; if (ready.got[1]) sunOn = redrew = true; }
      if (field) place(field); else if (!ready) baker!.bake(scene.plan, SIZE, beamAhead(scene, host.state.building!, fl.floorY));
    };
    const place = (field: Field) => {
      U.grid.value.set(field.x0, field.z0, field.cell, floor!.floorY);
      U.ext.value.set((field.w - 0.01) * field.cell, (field.h - 0.01) * field.cell);
      tex.needsUpdate = true;
    };

    const local = (x: number, z: number): [number, number] => { const dx = x - frame!.ox, dz = z - frame!.oz; return [dx * frame!.c - dz * frame!.s, dx * frame!.s + dz * frame!.c]; };
    const dir = new THREE.Vector3(), last = new THREE.Vector3(), ahead = new THREE.Vector3();
    let dayLevel = 0, sunK = 0;

    let gain = K.pool, gainTo = K.pool, eye = 1, eyeTo = 1, shift = 0, arrived = false;
    const KEYS = ['sky', 'sun', 'cool', 'warm', 'pane'] as const;
    const raw = { sky: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3() }, cool: { value: new THREE.Vector3() }, warm: { value: new THREE.Vector3() }, pane: { value: new THREE.Vector3() } };
    const apply = () => {
      const k = metered(host.shared) ? 1 : FIXED * eye * 2 ** shift;
      for (const n of KEYS) (U[n].value as THREE.Vector3).copy(raw[n].value).multiplyScalar(k);
      if (!sunOn) U.sun.value.set(0, 0, 0);
      U.mixv.value.z = gain * k;
    };
    let redrew = false;
    const follow = () => {
      if (!field || !scene || !host.state.building) return;
      const [cx, cz] = local(ctx.camera.position.x, ctx.camera.position.z);
      const r = field.roomAt(cx, cz);
      if (!metered(host.shared)) {
        ctx.camera.getWorldDirection(ahead);
        const fx = ahead.x * frame!.c - ahead.z * frame!.s, fz = ahead.x * frame!.s + ahead.z * frame!.c, l = Math.hypot(fx, fz) || 1;
        eyeTo = adapt(field, K, cx, cz, fx / l, fz / l, dayLevel) ?? eyeTo;
      }
      if (r >= 0) {
        const e = pooledHere(), dim = lerp(1, lerp(1, K.byDay, dayLevel), smooth(0.08, 0.5, field.read(L.day, 0, cx, cz) + 2 * Math.max(field.read(L.day, 3, cx, cz) - 0.15, 0)));
        gainTo = (K.pool * dim * 0.3) / (0.3 + Math.max(0, e * K.pool * dim - 0.12));
      }
      if (sunK <= 0.001 || dir.dot(last) > 0.99985) return;
      if (baker?.holds(field)) { if (baker.idle) { last.copy(dir); baker.relight(beamFor(scene, host.state.building, floor!.floorY, dir)); } return; }
      last.copy(dir);
      exposePanes(ctx, host.state.building, floor!.floorY, field.plan.panes, scene.toWorld, host.state.keyDir);
      if (field.sunlit(dir.x, dir.y, dir.z, true)) { tex.needsUpdate = true; sunOn = true; redrew = true; }
    };
    const beamFor = (sc: ReturnType<typeof describe>, b: NonNullable<LightState['building']>, y: number, d: THREE.Vector3): Beam => {
      exposePanes(ctx, b, y, sc.plan.panes, sc.toWorld, host.state.keyDir);
      return { dir: [d.x, d.y, d.z], panes: sc.plan.panes.map((q) => q.sun) };
    };
    const beamAhead = (sc: Described, b: NonNullable<LightState['building']>, y: number) => {
      last.set(0, 0, 0);
      if (sunFor(host.state) <= 0.001) return undefined;
      last.copy(lean(sc.frame, host.state.keyDir, dir));
      return beamFor(sc, b, y, dir);
    };
    let baker: Baker | null = null;
    const spawn = () => new Baker(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as Port, data, (f, lit) => {
      if (early) { early.got = [f, lit]; return; }
      const fresh = f !== field;
      field = f; place(f);
      if (lit) { sunOn = true; redrew = true; }
      if (fresh) { arrived = true; host.env.time = host.env.time; }
    }, (why) => { console.warn('[interior] worker failed, baking on the main thread', why); floor = null; early = null; variants.enter(null); host.env.time = host.env.time; });
    let watched = -1, stood = -1;
    const stands = (x: number, y: number, z: number) => {
      if (Math.abs(y - floor!.floorY) > 1) return 0;
      const [a, b] = local(x, z), r = field!.roomAt(a, b);
      if (r < 0 || !field!.nearBeam(a, b, 0.7)) return 0;
      return r === watched || r === stood ? 2 : 1;
    };
    const roomUnder = (x: number, z: number) => { const [a, b] = local(x, z); return field!.roomAt(a, b); };

    const settle = async (ms: number) => {
      const I = ctx.services.interiors;
      if (I?.inside && I.floor && I.floor !== floor && !authored(I) && generatedFloor(ctx.scene)) host.env.time = host.env.time;
      if (!group) return;

      if (portalsFor(ctx).state.crossing) { if (!field && baker?.active) await baker.ready(ms); return; }
      const mine = group;
      left = 0; held = true;
      let t: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((done) => {
        const look = () => { if (lit || group !== mine) done(); else watchers.push(look); };
        look();

        let again = !drawn;
        const expire = () => {
          if (again && drawn) { again = false; t = setTimeout(expire, ms / 3); } else t = setTimeout(done, 100);
        };
        t = setTimeout(expire, ms);
      });
      clearTimeout(t);
      watchers = [];
      if (group === mine) { held = false; drawn = 0; lit = false; left = drawn ? 1 : 2; }
    };

    host.shared.interior = {
      active: () => on,
      sky: U.sky, sun: U.sun,
      lampGain: () => (on ? gain : 1),
      mirror: mirrorChange,
      expose: (stops: number) => { shift = stops; apply(); },
      field: () => field,
      foresee,
      lights: (m: N, was: N, of?: THREE.Texture) => {
        const L = room.enclosed;
        if (!L || was !== L.outside) return was;
        if (!of) return claim(m, false) ? L.inside : was;
        const held = map; map = of;
        try { return claim(m, true) ? L.inside : was; } finally { map = held; }
      },
    };

    return {
      start() {
        if (host.capture) return;
        offerSettling(host.env, settle);
        if (typeof Worker !== 'undefined') setTimeout(() => { baker ??= spawn(); }, 8000);
        ctx.scene.addEventListener('childadded', ({ child }) => {
          if (loadWork() === null || generatedFloor(ctx.scene) !== child || !variants.attach(room.enclosed)) return;
          baker ??= typeof Worker === 'undefined' ? null : spawn();
          try { if (!adopt(child)) return; variants.withhold(child); } catch { return;   }
          coming = child;
          setTimeout(arrive, 0);
        });
      },
      solve(s) {
        const I = ctx.services.interiors, fl = s.indoors && !s.shell && I?.inside && !authored(I) ? I.floor : null;
        if (coming && fl === floor) arrive();
        if (fl !== floor) {
          try { load(fl); if (!group) variants.withhold(null); } catch (e) {
            console.warn('[interior] floor not lit', e);
            load(null); floor = fl; variants.withhold(null);
          }
        }
        on = !!field && !!group?.parent;
        variants.show(on);
        if (!on || !frame) return;

        const sd = host.env.sunDirection, w = s.weather;
        dayLevel = smooth(-0.16, 0.14, sd.y) * lerp(1, 0.7, w.gloom) * lerp(1, 0.85, smooth(0.004, 0.02, w.fog));
        const sunL = luminance(s.direct);
        sunK = sunFor(s);
        const sunC = grey([Math.max(s.direct[0], 1e-4), Math.max(s.direct[1], 1e-4), Math.max(s.direct[2], 1e-4)]);

        const skyC = mixc(balanced(7200, 5400, 0.55), grey(s.skyLight), 0.08);
        set(raw.sky, [skyC[0] * dayLevel + 0.04, skyC[1] * dayLevel + 0.045, skyC[2] * dayLevel + 0.06]);
        set(raw.pane, mixc(grey(s.fog), skyC, 0.7), lerp(0.1, 2.6, dayLevel));
        set(raw.sun, mixc(sunC, [1.12, 0.99, 0.8], 0.6), K.sun * sunK * Math.min(1.15, 0.6 + sunL / 8) * Math.min(1.5, 0.6 / Math.sqrt(THREE.MathUtils.clamp(s.keyDir.y, 0.2, 0.6)) + 0.15));

        const kd = s.keyDir, el = THREE.MathUtils.clamp(kd.y, 0.2, 0.6), hz = Math.hypot(kd.x, kd.z) || 1, sc = Math.sqrt(1 - el * el) / hz;
        lean(frame, kd, dir);
        U.sunDir.value.copy(dir); U.toSun.value.set(kd.x * sc, el, kd.z * sc);

        const [cool, warm] = fixtures(dayLevel);
        set(raw.cool, cool); set(raw.warm, warm);
        U.mixv.value.set(lerp(1, K.byDay, dayLevel), lerp(0.01, 0.07, smooth(1, 0.4, w.sun)), gain, 0);
        host.post.u.aoPower.value = 1.45;
        apply();
      },
      preRender(f) {
        variants.tick(loadWork() !== null);
        if (!group) return;
        if (!held && left > 0 && loadWork() === null && --left === 0) variants.uncover();
        variants.begin();
        drawn++;
        if (!field || !on) return;
        lit = true;
        if (arrived) { arrived = false; if (metered(host.shared)) f.snap = true; }
        const jump = snap || f.snap || host.capture;
        if ((wait -= f.dt) <= 0 || jump) { wait = 0.4; follow(); }
        const t = jump ? 1 : 1 - Math.exp(-f.dt * 1.5);
        snap = false;
        gain += (gainTo - gain) * t; eye += (eyeTo - eye) * t;
        apply();
        if (sunOn && sunK > 0.001) {
          const p = ctx.services.player?.position ?? ctx.camera.position;
          watched = roomUnder(ctx.camera.position.x, ctx.camera.position.z); stood = roomUnder(p.x, p.z);
          shadows.render(ctx.scene, ctx.camera, floor!.floorY, U.toSun.value, casters, stands, jump || redrew); redrew = false; }
      },
      postRender() { if (watchers.length) { const w = watchers; watchers = []; for (const f of w) f(); } },
    };
  },
});
