


import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { FLAG, PASS, type GlCore, type GlDraw, type GlFragment, type GlMaterial, type GlShade, type GlSurface, type GlVertex } from './gl-api.ts';
import { BIT, KIND, TABLE, familyOf, lookOf, settle, type Look } from './glshade-families.ts';
import { REC, loadTables, overlay } from './glshade-tables.ts';
import { T, If, float, int, vec2, vec3, vec4, ivec2, mix, max, min, clamp, smoothstep, saturate, dot, exp, abs, fract, floor, sin, length, normalize, texture, select, lum, grey, fade, peak, low, uf, u3, hash3, noiseTexture, streetTexture, NOISE, type Env, type Frag, type N } from './glshade-tsl.ts';
import { road, walk, curb, paint, turf, water } from './glshade-ground.ts';
import { crown, plant } from './glshade-leaf.ts';
import { windows, clear, inside } from './glshade-glass.ts';

const PER_ROW = 256;
const chans: Record<string, N> = {};
const chan = (t: string, k: string): N => (chans[k] ??= T.property(t, `gs_${k}`));
const SHIFT: Record<number, number> = { [TABLE.style]: 1, [TABLE.street]: 2 };
const IN_PASS: number[][] = [
  [KIND.packed, KIND.road, KIND.walk, KIND.curb, KIND.paint, KIND.facade, KIND.pane, KIND.inside, KIND.crown, KIND.plant, KIND.turf, KIND.water, KIND.wall],
  [KIND.packed, KIND.crown, KIND.plant, KIND.turf, KIND.wall],
  [KIND.clear, KIND.contact, KIND.pane, KIND.packed],
];

async function streetImage(get: (p: string) => Promise<ArrayBuffer>, file: string): Promise<Uint8ClampedArray | null> {
  try {
    const meta = JSON.parse(new TextDecoder().decode(await get(file)));
    if (!meta.street) return null;
    const b = await createImageBitmap(new Blob([await get(file.slice(0, file.lastIndexOf('/') + 1) + meta.street.file)]));
    const g = new OffscreenCanvas(1536, 768).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(b, 0, 0, 1536, 768); b.close();
    return g.getImageData(0, 0, 1536, 768).data;
  } catch { return null; }
}

export async function make(gl: GlCore): Promise<GlShade> {
  const get = async (p: string) => (await gl.get(p)).arrayBuffer();
  const Q = gl.query, orm = gl.config.slots[2];

  for (const p of (Q.get('glshade.over') ?? '').split(/[+,\s]/).filter(Boolean)) {
    try { overlay(gl.layers, await (await gl.get(`ultra/r-mat/${p}/overlay.json`)).json(), `../ultra/r-mat/${p}/`); } catch (e) { console.warn('glshade: overlay', p, e); }
  }

  const needs = new Set<number | 'wall' | 'hero'>();
  for (const L of gl.layers) for (const m of (L.materials ?? []) as Any[]) {
    const f = familyOf(m);
    if ((f >= 145 && f <= 149) || (f === 1 && (m.cutoff ?? 0) >= 100)) needs.add('wall');
    if (f >= 160 && f <= 165) needs.add('hero');
    if (f === 1 || f === 4) needs.add(TABLE.style); else if (f === 33) needs.add(TABLE.glass); else if (f === 34) needs.add(TABLE.front);
    else if (f === 97 || f === 98) needs.add(TABLE.room); else if (f === 16) needs.add(TABLE.street);
  }
  const [tables, img] = await Promise.all([loadTables(get, gl.layers, needs), streetImage(get, gl.world.shade ?? 'shade/shade.json')]);

  const looks = new WeakMap<object, Look>(), kinds = new Set<number>();
  for (const L of gl.layers) L.materials = ((L.materials ?? []) as Any[]).map((m) => {
    const k = lookOf(m, L, tables.mat);
    kinds.add(k.kind);
    const tex: Any = {};
    if (k.tex.color >= 0) tex.color = k.tex.color;
    if (k.tex.emissive >= 0) tex.emissive = k.tex.emissive;
    else if (m.tex?.emissive >= 0 && !m.emissive?.some((v: number) => v > 0)) tex.emissive = m.tex.emissive;
    if (orm && k.mapped) tex.orm = k.tex.orm;
    const out = { ...m, tex };
    looks.set(out, k);
    return out;
  });
  const look = (m: GlMaterial) => looks.get(m.src) ?? lookOf(m.src);

  let rec: (row: N, k: number) => N;
  let sideT: THREE.DataTexture | null = null;
  const open = () => {
    const S = gl.table.side?.('shade');
    if (S) {
      S.data.set(tables.data); S.touch();
      rec = (row, k) => S.load(row.mul(int(REC)).add(int(k)));
      return;
    }
    const lines = Math.ceil(tables.count / PER_ROW), side = new Float32Array(lines * PER_ROW * REC * 4);
    side.set(tables.data);
    const t = (sideT = new THREE.DataTexture(side, PER_ROW * REC, lines, THREE.RGBAFormat, THREE.FloatType));
    t.name = 'glshade.tables'; t.needsUpdate = true;
    rec = (row, k) => { const y = row.div(int(PER_ROW)); return T.textureLoad(t, ivec2(row.sub(y.mul(int(PER_ROW))).mul(int(REC)).add(int(k)), y)); };
  };
  const noiseT = noiseTexture(), street = streetTexture(img);

  const s0 = gl.world.sun ?? [-0.7, 0.5, 0.5], l0 = gl.world.env?.light ?? [6.5, 5.8, 4.6], a0 = gl.world.env?.ambient ?? [0.23, 0.29, 0.42];
  const env: Env = { sun: u3(s0[0], s0[1], s0[2]), light: u3(l0[0], l0[1], l0[2]), amb: u3(a0[0], a0[1], a0[2]), time: gl.frame.u.time, ground: uf(gl.frame.car[1]) };
  const knob = (k: string, d = 1) => +(Q.get(`glshade.${k}`) ?? d);
  const tune = { leaf: knob('leaf'), leafFill: knob('leaffill'), glass: knob('glass'), turf: knob('turf') };

  const follow = () => {
    const E: Any = (gl.ctx.services as Any).env, U = E?.uniforms;
    if (U) {
      const L: THREE.Light | undefined = E.sun?.light;
      if (L && L.position.lengthSq() > 0) env.sun.value.copy(L.position).normalize(); else env.sun.value.copy(U.sunDirection.value);
      env.light.value.copy(U.lightColor.value); env.amb.value.copy(U.ambientColor.value);
    }
    const e = gl.frame.eye, g = (gl.ctx as Any).geo?.height?.(e[0], e[2]);
    if (Number.isFinite(g)) env.ground.value = g;
  };
  const shared = gl.shared.glshade = {
    env, follow, tables, look,
    honoured: false,
    dispose() { sideT?.dispose(); noiseT.dispose(); street.dispose(); },
  };

  const head = (r: N) => {
    const code = int(r.x.add(0.5)).toVar(), bits = int(r.y.add(0.5)).toVar();
    return { kind: code.bitAnd(int(31)).toVar(), wet: code.shiftRight(int(5)).bitAnd(int(3)), tab: code.shiftRight(int(7)).toVar(), has: (b: number): N => bits.bitAnd(int(b)).notEqual(int(0)) };
  };

  function vertex(v: GlVertex) {
    const H = head(v.row(5)), is = (k: number): N => H.kind.equal(int(k)), ex = int(v.extra).toVar();
    if (v.draw.instanced && kinds.has(KIND.crown)) If(is(KIND.crown), () => {
      const rad = v.row(5).w, O = vec3(v.origin).toVar(), local = vec3(v.local).toVar(), c = v.col.toVar();
      const baked = H.has(BIT.baked), sun = float(0).toVar();
      If(H.has(BIT.impostor), () => {
        const fw = normalize(gl.frame.u.eye.xz.sub(O.xz).add(vec2(1e-4, 0))).toVar(), rt = vec2(fw.y, fw.x.negate()).toVar();
        const z = normalize(v.n.xz.add(vec2(1e-5, 0))).toVar();
        const view = floor(fract(T.atan(dot(fw, vec2(z.y, z.x.negate())), dot(fw, z)).div(6.2831853).add(1.0625)).mul(8));
        const h = rt.mul(local.x.mul(length(v.pos.xz.sub(O.xz)).div(max(abs(local.x), 1e-3)))).toVar();
        const gone = select(baked, abs(local.z).greaterThan(0), ex.equal(int(0)));
        v.pos.assign(select(gone, O, vec3(O.x.add(h.x), v.pos.y, O.z.add(h.y))));
        v.uv.assign(v.uv.add(vec2(view.mul(0.0625), 0)));
        v.n.assign(normalize(vec3(fw.x, 0.25, fw.y)));
        If(baked, () => {
          const e = vec3(clamp(local.x.div(rad), -1.2, 1.2), clamp(local.y.sub(v.height.mul(0.95).sub(rad.mul(0.8))).div(rad), -1.2, 1.2), c.a.sub(0.25).mul(2)).toVar();
          const w = vec3(rt.x.mul(e.x).add(fw.x.mul(e.z)), e.y, rt.y.mul(e.x).add(fw.y.mul(e.z))).toVar();
          v.n.assign(normalize(w.add(vec3(fw.x, 0.3, fw.y).mul(0.5))));
          const q = w.mul(0.85).toVar(), b = dot(q, env.sun).toVar();
          const path = max(max(b.mul(b).sub(dot(q, q)).add(1), 0).sqrt().sub(b), 0);
          sun.assign(saturate(c.b.mul(c.b).mul(exp(float(0.75).sub(path).mul(1.8)))).sqrt());
        });
      }).ElseIf(baked, () => {
        const w = v.pos.xz.sub(O.xz).toVar(), l = local.xz;
        const az = fract(T.atan(env.sun.z, env.sun.x).sub(T.atan(l.x.mul(w.y).sub(l.y.mul(w.x)), dot(l, w))).div(6.2831853).add(1)).mul(6).toVar();
        const i = min(int(az), int(5)).toVar();
        const pick = (j: N): N => select(j.equal(int(0)), c.b, select(j.equal(int(1)), c.a, float(ex.shiftRight(max(j.sub(int(2)), int(0)).mul(int(4))).bitAnd(int(15))).div(15)));
        sun.assign(mix(pick(i), pick(select(i.equal(int(5)), int(0), i.add(int(1)))), az.sub(float(i))));
      });
      If(baked, () => {
        const h = hash3(floor(O.xz.mul(2)).add(17)).toVar(), q = local.mul(0.8).add(h.x.mul(20)).toVar();
        const limb = sin(q.x.add(sin(q.y.mul(1.3)).mul(1.5))).mul(sin(q.z.mul(0.8).add(q.y.mul(0.6))));
        const hue = clamp(h.x.sub(0.5).mul(1.5).add(limb.mul(0.5)).add(c.g.sub(0.4).mul(0.8)), -0.95, 0.95);
        v.col.assign(vec4(max(c.r.mul(h.y.sub(0.5).mul(0.35).add(1)), 0.05), hue.mul(0.5).add(0.5), max(sun, 0.03), max(c.g, 0.06)));
      });
    });
    if (!v.shadow && v.draw.pass !== PASS.blend) {
      const pull = select(H.has(BIT.pull), float(ex.bitAnd(int(255))).div(8), select(is(KIND.paint), float(4), select(is(KIND.walk), float(3), select(is(KIND.road), float(2), float(0))))).toVar();
      If(pull.greaterThan(0), () => {
        const to = T.cameraPosition.sub(v.pos).toVar(), d = max(length(to), 1e-3).toVar();
        v.pos.addAssign(to.div(d).mul(min(pull.mul(d.mul(0.0003).add(0.001)), d.mul(0.05))));
      });
    }
  }

  function surface(f: GlFragment, s: GlSurface) {
    const pass = f.draw.pass, M = s.more;
    const more = (k: string, t: string, init: N): N => { const p = (M[k] = chan(t, k)); p.assign(init); return p; };
    const wrap = more('wrap', 'float', 0), fill = more('fill', 'float', 1), spec = more('spec', 'float', 1), lift = more('lift', 'float', 0), cell = more('cell', 'vec2', vec2(0));
    const r5 = f.row(5), r6 = f.row(6), r7 = f.row(7), H = head(r5), is = (k: number): N => H.kind.equal(int(k));
    more('kind', 'float', float(H.kind));
    s.wet.assign(float(H.wet)); s.foliage.assign(0); s.ao.mulAssign(r5.z);
    If(H.has(BIT.emisMap).and(f.has(3).not()), () => { s.emissive.assign(vec3(0)); });

    const here = (IN_PASS[pass] ?? []).filter((k) => kinds.has(k));
    const P = vec3(f.pos).toVar(), px3 = P.dFdx().toVar(), py3 = P.dFdy().toVar();
    const uv = vec2(f.rawUv).toVar(), dx = uv.dFdx().toVar(), dy = uv.dFdy().toVar();
    const rel = T.cameraPosition.sub(P).toVar(), dist = max(length(rel), 1e-3).toVar(), V = rel.div(dist).toVar();
    const foot = dist.mul(2).div(T.cameraProjectionMatrix.element(1).y.mul(T.screenSize.y)).toVar();
    const lx = length(px3).toVar(), ly = length(py3).toVar(), mean = max(lx.mul(ly).sqrt(), 1e-5).toVar();
    const N0 = vec3(s.n).toVar(), col = vec4(f.col).toVar(), aux = vec4(0).toVar();
    const row = int(0).toVar();
    const F: Frag = {
      P, N: N0, V, dist, foot, px: max(max(lx, ly), 1e-4).toVar(), uv, dx, dy, px3, py3, col, aux, tint: f.row(0).rgb, row, extra: f.extra,
      k: [r5.w, r6.x, r6.y, r6.z, r6.w, r7.x], tex: f.tex(0), has: H.has,
      rec: (k) => rec(row, k).toVar(),
      noise: (p, sc) => texture(noiseT, p.mul(sc)).level(max(mean.mul(sc * NOISE), 1).log2()),
      env, street, albedo: s.albedo, alpha: s.alpha, normal: s.n, ao: s.ao, rough: s.rough, metal: s.metal, emissive: s.emissive,
      glass: s.glass, foliage: s.foliage, sun: s.sun, fill, wrap, spec, cell,
    };
    const find = () => {
      for (const [k, r] of Object.entries(tables.ranges)) {
        if (!r.n) continue;
        const i = int(f.extra).sub(int(SHIFT[+k] ?? 0));
        If(H.tab.equal(int(+k)).and(i.greaterThanEqual(int(0))).and(i.lessThan(int(r.n))), () => { row.assign(i.add(int(r.at))); });
      }
    };
    const calm = (wk: N) => calmWall(F, wk);
    const leaf = () => { s.sun.mulAssign(tune.leaf); fill.mulAssign(tune.leafFill); };
    const glassK = () => { if (tune.glass !== 1) s.emissive.mulAssign(mix(1, tune.glass, s.glass)); };
    const run: Record<number, () => void> = {
      [KIND.packed]: () => furniture(F),
      [KIND.road]: () => { find(); road(F); },
      [KIND.walk]: () => walk(F),
      [KIND.curb]: () => curb(F),
      [KIND.paint]: () => paint(F),
      [KIND.facade]: () => { find(); windows(F, true, calm); glassK(); },
      [KIND.pane]: () => { find(); windows(F, false, calm); glassK(); },
      [KIND.clear]: () => { clear(F); glassK(); },
      [KIND.inside]: () => inside(F),
      [KIND.crown]: () => {
        if (f.draw.instanced) If(H.has(BIT.baked), () => {
          const hue = col.g.sub(0.5).mul(2).toVar();
          aux.assign(vec4(col.b.mul(col.b), col.a, 0, 0));
          s.albedo.assign(F.tint.mul(F.tex.rgb).mul(col.r.mul(2)).mul(max(vec3(hue.mul(0.32).add(max(hue.negate(), 0).mul(0.1)), hue.mul(0.05), hue.mul(-0.2)).add(1), vec3(0.2))));
        });
        crown(F, f.draw.instanced ? H.has(BIT.baked) : T.bool(false));
        lift.assign(r5.w.mul(1.6).add(2)); leaf();
      },
      [KIND.plant]: () => { aux.z.assign(float(int(f.extra).bitAnd(int(255))).div(255)); plant(F); lift.assign(r5.w.add(0.3)); leaf(); },
      [KIND.turf]: () => { turf(F); s.sun.mulAssign(tune.turf); If(H.has(BIT.blade), () => { lift.assign(0.25); }); },
      [KIND.water]: () => water(F),
      [KIND.contact]: () => { s.alpha.mulAssign(fade(30, 55, dist)); s.albedo.assign(vec3(0)); spec.assign(0); s.rough.assign(1); },
      [KIND.wall]: () => { If(H.has(BIT.plainTrim), () => muteTrim(F)).Else(() => calm(r5.w)); },
    };
    If(H.kind.greaterThan(int(0)), () => {
      let chain: N = null;
      for (const k of here) chain = chain ? chain.ElseIf(is(k), run[k]) : If(is(k), run[k]);
    });
    if (pass !== PASS.blend) If(H.has(BIT.cloth), () => {
      const back = saturate(dot(N0, env.sun).negate());
      s.emissive.addAssign(s.albedo.mul(s.albedo).div(max(lum(s.albedo), 0.05)).mul(env.light).mul(back.mul(0.1 / Math.PI)));
    });
    s.albedo.assign(max(s.albedo, vec3(0)));
    T.Fn((b: N) => { if (b.material?.userData?.glshadeFold && !shared.honoured) fold(F); }, 'void')();
    if (show) { s.emissive.assign(show(s)); s.albedo.assign(vec3(0)); spec.assign(0); }
    chan('float', 'sun').assign(s.sun); chan('float', 'wet').assign(s.wet);
  }
  const show = ({
    albedo: (s: GlSurface) => s.albedo, kind: (s: GlSurface) => fract(vec3(0.37, 0.61, 0.83).mul(s.more.kind).add(0.2)),
    mask: (s: GlSurface) => vec3(s.glass, s.foliage, s.wet.mul(0.5)), metal: (s: GlSurface) => vec3(s.metal, s.rough, s.ao), sun: (s: GlSurface) => vec3(s.sun, s.more.fill, s.more.wrap), normal: (s: GlSurface) => s.n.mul(0.5).add(0.5),
  } as Record<string, (s: GlSurface) => N>)[Q.get('glshade.show') ?? ''];

  const SUN = chan('float', 'sun'), WETN = chan('float', 'wet'), WRAP = chan('float', 'wrap'), FILL = chan('float', 'fill'), SPEC = chan('float', 'spec');
  const LIFT = chan('float', 'lift');
  class Balance extends (THREE.PhysicalLightingModel as Any) {
    start(b: N) {
      b.context.shadowPositionWorld = T.positionWorld.add(env.sun.mul(LIFT));
      super.start(b);
    }
    direct(input: N, b: N) {
      const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
      const key = smoothstep(0.99, 0.999, dot(L, env.sun.transformDirection(T.cameraViewMatrix))).toVar();
      const w = WRAP.mul(key).toVar();
      super.direct({ ...input, lightColor: C.mul(mix(1, SUN, key).mul(w.oneMinus())) }, b);
      R.directDiffuse.addAssign(C.mul(T.diffuseContribution).mul(SUN.mul(w).mul(1 / Math.PI)));
    }
    indirectDiffuse(b: N) {
      const c = b.context, was = vec3(c.irradiance).toVar();
      c.irradiance.assign(was.mul(FILL));
      super.indirectDiffuse(b);
      c.irradiance.assign(was);
    }
  }
  function material(d: GlDraw, build: () => THREE.Material) {
    const m: Any = build();
    if (d.pass >= PASS.shadow) return m;
    m.softGround = T.step(1.5, WETN);
    if (Object.hasOwn(m, 'setupLightingModel') || !m.isMeshStandardNodeMaterial) {
      m.userData.glshadeFold = true;
    } else {
      const sp = SPEC;
      m.setupLightingModel = () => new Balance();
      m.setupSpecular = () => {
        T.specularColor.assign(vec3(0.04).mul(sp));
        T.specularColorBlended.assign(mix(vec3(0.04), T.diffuseColor.rgb, T.metalness).mul(sp));
        T.specularF90.assign(sp);
      };
    }
    return m;
  }

  return {
    extraTexels: 2,
    side: Math.max(tables.count * REC, tables.data.length / 4),
    open,
    packed: true,
    wants: (_m, k) => gl.config.slots[k],
    classify(m, k) {
      const L = look(m);
      k.casts = L.casts;
      if (L.least) k.texEdge = L.least;
      if (L.kind === KIND.crown && L.bits & (BIT.baked | BIT.impostor)) { k.instanced = true; if (L.bits & BIT.impostor) k.pad = 0.7; }
    },
    pack(m, o, a) {
      const L = look(m), live = orm && L.mapped && m.tex[2] >= 0, S = settle(L, live), k = L.k;
      o[a] = L.color[0]; o[a + 1] = L.color[1]; o[a + 2] = L.color[2]; o[a + 3] = L.alpha;
      o[a + 4] = S.rough; o[a + 5] = S.metal; o[a + 6] = L.cutoff;
      o[a + 9] = -1; if (!live) o[a + 10] = -1;
      o[a + 12] = L.emissive[0]; o[a + 13] = L.emissive[1]; o[a + 14] = L.emissive[2];
      if (L.bits & BIT.twoSided) o[a + 15] = (m.flags & 0xffffff) | FLAG.twoSided;
      o[a + 16] = L.uv[0]; o[a + 17] = L.uv[1];
      o[a + 20] = L.kind + 32 * L.wet + 128 * L.table; o[a + 21] = L.bits; o[a + 22] = S.ao; o[a + 23] = k[0];
      o[a + 24] = k[1]; o[a + 25] = k[2]; o[a + 26] = k[3]; o[a + 27] = k[4]; o[a + 28] = k[5];
    },
    vertex,
    surface,
    material,
  };
}

function furniture(F: Frag) {
  const up = F.col.g.mul(2), age = F.col.b, wear = F.k[0].mul(age.mul(0.9).add(0.45)).toVar();
  const foot = fade(0, age.mul(0.25).add(0.4), up);
  const dirt = saturate(foot.mul(0.7).add(smoothstep(0.7, 0.95, F.N.y).mul(0.05)).add(0.02).mul(wear).mul(1.2)).toVar();
  const c = F.tint.mul(F.tex.rgb).toVar();
  const alb = grey(c, saturate(wear.mul(saturate(F.N.y).mul(0.16).add(0.04))).oneMinus()).toVar();
  F.albedo.assign(min(mix(alb, mix(alb.mul(vec3(0.6, 0.57, 0.52)), vec3(0.09, 0.08, 0.066), 0.45), dirt.mul(0.75)), vec3(1)));
  F.rough.assign(mix(F.rough, 0.85, dirt.mul(0.8))); F.metal.mulAssign(dirt.mul(0.8).oneMinus());
}

const chroma = (c: N): N => peak(c).sub(low(c)).div(max(peak(c), 0.005));
const warmth = (c: N): N => saturate(c.r.sub(max(c.g, c.b)).div(max(peak(c).sub(low(c)), 1e-3))).mul(T.step(c.b, c.g));
const kept = (ch: N, knee: N, k: number): N => select(ch.greaterThan(knee), knee.add(ch.sub(knee).mul(k)), ch).div(max(ch, 1e-3));

function calmWall(F: Frag, wk: N) {
  const t = F.col.rgb, tl = max(lum(t), 0.005).toVar(), ch = chroma(t).toVar();
  const brick = wk.lessThan(0.5), g = fade(0.25, 0.6, ch).toVar();
  const floorL = mix(0.05, 0.1, g).toVar();
  const lift = select(wk.lessThan(1.5), clamp(floorL.div(tl), 1, 3), float(1)).toVar();
  const red = select(brick, g.oneMinus().mul(fade(0.06, 0.14, tl)), float(0));
  const gain = lift.mul(max(mix(tl, 0.1, red.mul(0.5)).div(max(tl, floorL)), 1)).toVar();
  const w = warmth(t).toVar(), knee = select(brick, mix(0.2, 0.45, w), mix(0.3, 0.4, w)).toVar();
  const c = mix(F.albedo, t, select(wk.lessThan(3.5), float(0.2), float(0))).mul(gain);
  F.albedo.assign(grey(c, kept(ch, knee, 0.6)));
}
function muteTrim(F: Frag) {
  const c = vec3(F.albedo).toVar(), ch = chroma(c).toVar(), knee = mix(0.4, 0.5, warmth(c)).toVar();
  F.albedo.assign(grey(c, kept(ch, knee, 0.6)));
}

function fold(F: Frag) {
  const g = clamp(F.fill, 0.05, 4).toVar();
  If(F.wrap.greaterThan(0.5), () => {
    const L = F.env.sun, back = saturate(dot(F.V, L).negate()).toVar();
    const theirs = saturate(dot(F.normal, L).add(0.6).div(1.6)).mul(0.9).add(0.25).add(back.mul(back).mul(back).mul(0.6));
    const k = g.div(1.7).toVar();
    F.albedo.mulAssign(k); F.sun.assign(min(F.sun.div(theirs.mul(k)), 4));
  }).Else(() => {
    F.albedo.mulAssign(g); F.sun.assign(F.sun.div(g));
    F.foliage.assign(0);
  });
}
