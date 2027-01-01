import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { GroundDressing } from '../../api.ts';
import type { MeshData } from '../../mesh.ts';
import { noiseTexture } from '../../realism/ground-noise.ts';
import type { Host, PartView } from '../view.ts';
import { works, type Works } from './index.ts';
import { COVER, FRINGE, MIX_SPAN, SCRUB } from './shared.ts';
import { Stack, atlasFrom, paintedAtlas, worldTone, type RGB, type Surface } from './textures.ts';

type N = any;
const T = TSL as N;
const { Fn, If, float, int, vec2, vec3, vec4, mix, max, fract, floor, step, smoothstep, saturate, clamp, sin, cos } = T;

const lin = (hex: number): RGB => new THREE.Color(hex).toArray() as RGB;
type Later = (() => Promise<void>)[];
type Dress = (f: (d: GroundDressing) => void) => void;

export const view: PartView = (h) => {
  const w = works.get(h.plan);
  if (!w || !(w.banks.length || w.verges.length) || h.plan.quality === 'low') return;
  const world = h.ctx.services.world, subs: ((d: GroundDressing) => void)[] = [], first = world?.dressGround;
  if (world && first) world.dressGround = (d) => { first(d); for (const f of subs) f(d); };
  const onDress: Dress = (f) => subs.push(f);
  const later: Later = [];
  ground(h, w, later, onDress);
  plants(h, later, onDress);
  let loading: Promise<unknown> | null = null;
  const infra = h.scene.userData.infra, shared = infra?.ready?.bind(infra);
  if (shared) infra.ready = () => Promise.all([shared(), loading]);
  h.onChunk((_, d) => {
    if (loading || !(d.own[COVER] || d.own[FRINGE] || d.own[SCRUB])) return;
    loading = Promise.all(later.splice(0).map((f) => f().catch((e) => console.warn('[infra] earthworks', e))));
  });
};

function ground(h: Host, wk: Works, later: Later, onDress: Dress) {
  const { ctx } = h, q = h.plan.quality, lib = ctx.services.materials;
  const aniso = Math.min(q === 'medium' ? 4 : 12, ctx.renderer.getMaxAnisotropy?.() ?? 4);
  const lawn = worldTone(lib, 'grass'), dirt = worldTone(lib, 'dirt');
  const each = (f: (i: number) => number): RGB => [f(0), f(1), f(2)];
  const wild = each((i) => lawn[i] * [0.93, 0.98, 0.95][i]);
  const bedOf = (lesser: boolean) => wk.banks.find((b) => b.bed.laid && b.bed.lesser === lesser)?.bed.tint;
  const main = bedOf(false), lesser = bedOf(true), laid = !!(main || lesser);
  const mainT = main ?? lesser ?? [1, 1, 1], lessT = lesser ?? mainT;
  const scanned = !!ctx.assets.get('infra_mat_ballast')?.maps?.basecolor;
  const list: Surface[] = [
    { ids: ['mat_grass_meadow'], ground: 'grass', key: 'grass', tone: wild, match: 1, tile: 2.6 },
    { ids: ['infra_mat_earth'], ground: 'dirt', key: 'dirt', tone: each((i) => mixN(dirt[i], lin(0x75665a)[i], 0.5)), match: 0.7 },
    laid
      ? { ids: ['infra_mat_ballast'], ground: 'gravel', key: 'gravel', tone: each((i) => worldTone(lib, 'gravel')[i]), match: 0, tile: scanned ? undefined : 1.6 }
      : { ids: [], ground: 'gravel', key: 'gravel', tone: each((i) => lin(0x8f887c)[i] * [0.58, 0.53, 0.5][i] * 0.85), match: 1 },
    { ids: ['infra_earthworks_riprap'], ground: 'gravel', key: 'gravel', tone: lin(0x7a756d), match: 0.8, tile: 4.5 },
  ];
  if (laid && scanned) list[2].tone = lin(0x75716e);
  const st = new Stack(ctx.renderer, q, aniso, ctx.assets, lib, list), noise = noiseTexture(128);
  const KEEP = [0.8, 0.6, 1, 0.7], BUMP = [1.1, 0.7, 1.3, 1.6];
  const gain = list.map((_, i) => new THREE.Vector4(1, 1, 1, BUMP[i])), shape = list.map((s, i) => new THREE.Vector4(1 / (s.tile ?? 3), s.tone[0] * 0.3 + s.tone[1] * 0.6 + s.tone[2] * 0.1, 1 - KEEP[i], 0));
  const tone = list.map((s) => new THREE.Vector4(...s.tone, 0));
  later.push(() => st.load((i, tile, m) => {
    const s = list[i], g = each((c) => Math.min(3, Math.max(0.3, (s.tone[c] / Math.max(m[c], 1e-3)) ** (s.match >= 1 ? 1 : s.match))));
    const back = i === 2 && laid ? 1.1 : i === 0 ? 1.0 : 1.05;
    gain[i].set(g[0] * back, g[1] * back, g[2] * back, BUMP[i]);
    const avg = each((c) => m[c] * g[c] * back);
    tone[i].set(...avg, 0);
    shape[i].x = 1 / tile; shape[i].y = avg[0] * 0.3 + avg[1] * 0.6 + avg[2] * 0.1;
  }));
  const G = T.uniformArray(gain, 'vec4'), S = T.uniformArray(shape, 'vec4'), A0 = T.uniformArray(tone, 'vec4');

  const rot = (v: N, r: N): N => vec2(v.x.mul(r.x).sub(v.y.mul(r.y)), v.x.mul(r.y).add(v.y.mul(r.x)));
  const unrot = (v: N, r: N): N => vec2(v.x.mul(r.x).add(v.y.mul(r.y)), v.y.mul(r.x).sub(v.x.mul(r.y)));
  const over = (t: N, lo: N, hi: N, soft: number): N => saturate(t.sub(0.5).mul(1.6 + 2 * soft).add(hi.sub(lo).mul(0.8)).div(soft).mul(0.5).add(0.5));

  const make = (rim: boolean) => {
    const oCol = vec3(0.5).toVar('ewCol'), oSurf = vec4(0, 0, 0.9, 1).toVar('ewSurf'), oMix = vec3(1, 1, 1).toVar('ewMix'), oNrm = vec3(0, 1, 0).toVar('ewNrm');
    const c = T.attribute('wcol', 'vec4'), raw = T.uv(), code = floor(raw.y.div(MIX_SPAN));
    const vc = T.varying(code), uv = T.varying(vec2(raw.x, raw.y.sub(code.mul(MIX_SPAN))));
    const shade = Fn(() => {
      const W = c.toVar(), U = uv.toVar(), P = T.positionWorld.toVar();
      const gx = T.dFdx(U).toVar(), gy = T.dFdy(U).toVar(), px = T.dFdx(P).toVar(), py = T.dFdy(P).toVar();
      const pw = P.xz.add(vec2(0.7, 0.4).mul(P.y)).toVar(), wx = px.xz.toVar(), wy = py.xz.toVar();
      const cd = floor(vc.add(0.5)).toVar(), rip = step(0.5, cd).mul(step(cd, 1.5)).toVar();
      const bedT = mix(vec3(...mainT), vec3(...lessT), step(1.5, cd)).toVar();
      const nz = (s: number): N => T.texture(noise, pw.div(s)).grad(wx.div(s), wy.div(s)).toVar();
      const n1 = nz(83), n2 = nz(19.3), n4 = nz(1.7);
      const sv = U.mul(vec2(1 / 5.1, 1 / 9)).toVar();
      const n3 = T.texture(noise, sv).grad(gx.mul(vec2(1 / 5.1, 1 / 9)), gy.mul(vec2(1 / 5.1, 1 / 9))).toVar();
      const jit = n2.g.sub(0.5).mul(0.35).add(n3.b.sub(0.5).mul(0.4)).add(n4.a.sub(0.5).mul(0.25)).toVar();

      const k = n3.r.mul(0.8).add(n2.r.mul(5)).toVar(), band = floor(k).toVar(), seam = smoothstep(0.72, 1.0, fract(k)).toVar();
      const place = (j: N) => { const a = fract(sin(j.mul(12.9898)).mul(4375.85)).mul(6.2832); return { r: vec2(cos(a), sin(a)).toVar(), o: fract(sin(vec2(3.1, 7.3).mul(j.add(1))).mul(93.7)).toVar() }; };
      const pA = place(band), pB = place(band.add(1));
      const tap = (i: N) => {
        const L = int(i), sh = S.element(L).toVar(), gn = G.element(L).toVar(), av = A0.element(L).xyz;
        const one = (p: typeof pA) => {
          const at = rot(U.mul(sh.x), p.r).add(p.o).toVar(), ax = rot(gx, p.r).mul(sh.x).toVar(), ay = rot(gy, p.r).mul(sh.x).toVar();
          const a = T.texture(st.A, at).depth(L).grad(ax, ay), b = T.texture(st.B, at).depth(L).grad(ax, ay).toVar();
          return { a: a.toVar(), s: vec4(unrot(vec2(b.a, b.g).mul(255 / 127.5).sub(1).mul(gn.w), p.r), b.r, b.b).toVar() };
        };
        const r = one(pA);
        If(seam.greaterThan(0.01), () => { const o = one(pB), t = over(seam, r.a.a, o.a.a, 0.2).toVar(); r.a.assign(mix(r.a, o.a, t)); r.s.assign(mix(r.s, o.s, t)); });
        const col = r.a.rgb.mul(gn.xyz).toVar(), lum = T.dot(col, vec3(0.3, 0.6, 0.1));
        return { c: vec3(mix(col, av.mul(lum.div(sh.y)), sh.z)).toVar(), h: r.a.a, s: r.s };
      };

      const col = vec3(0).toVar(), surf = vec4(0, 0, 0.9, 1).toVar(), hi = float(0.5).toVar(), green = float(1).toVar();
      const first = W.r.toVar(), second = W.g.toVar();
      const f1 = max(second, first).toVar();
      If(f1.lessThan(0.995), () => {
        const s = tap(float(0));

        const rich = smoothstep(0.3, 1, W.b).toVar();
        const hue = mix(vec3(0.8, 0.92, 0.98), vec3(1.17, 1.08, 0.98), n1.r.mul(0.45).add(n2.g.mul(0.35)).add(n3.g.mul(0.2)));
        const worn = mix(vec3(1), vec3(1.12, 1.0, 0.9), smoothstep(0.05, 0.5, first).mul(rip.oneMinus()));
        const swath = T.texture(st.A, rot(pw, vec2(0.6, -0.8)).mul(0.11)).depth(int(0)).grad(wx.mul(0.11), wy.mul(0.11)).g.div(A0.element(int(0)).y.div(G.element(int(0)).y));
        const vary = n3.r.sub(0.5).mul(0.3).add(clamp(swath.sub(1), -0.25, 0.25).mul(0.8)).add(1);
        const V = T.normalize(T.cameraPosition.sub(P));
        const sheen = T.pow(saturate(V.y).oneMinus(), 4).mul(0.15).add(1);
        col.assign(s.c.mul(mix(vec3(1), hue.mul(vary), rich)).mul(worn).mul(sheen)); surf.assign(s.s); hi.assign(s.h);
      });
      const lay = (i: N, wt: N, soft: number, t: N) => {
        If(wt.greaterThan(0.02), () => {
          const s = tap(i), f = max(over(saturate(wt.add(jit.mul(0.8))), hi, s.h, soft).mul(smoothstep(0.02, 0.25, wt)), smoothstep(0.9, 0.995, wt)).toVar();
          col.assign(mix(col, s.c.mul(t), f)); surf.assign(mix(surf, s.s, f)); hi.assign(mix(hi, s.h, f)); green.mulAssign(f.oneMinus());
        });
      };
      const broad = n2.b.sub(0.5).mul(0.25).add(1).toVar();
      lay(rip.add(1), first, 0.35, mix(vec3(broad), bedT, rip));
      lay(rip.add(2), second, 0.15, mix(bedT, vec3(broad), rip));

      const ao = surf.w.mul(0.3).add(0.7);
      oCol.assign(clamp(col.mul(W.a.mul(1.5)).mul(ao), 0, 1));
      const det = gx.x.mul(gy.y).sub(gy.x.mul(gx.y)), sg = T.select(det.lessThan(0), float(-1), float(1));
      const Tu = T.normalize(px.mul(gy.y).sub(py.mul(gx.y)).mul(sg).add(vec3(1e-14, 0, 0))), Tv = T.normalize(py.mul(gx.x).sub(px.mul(gy.x)).mul(sg).add(vec3(0, 0, 1e-14)));
      oNrm.assign(T.normalize(T.normalWorldGeometry.add(Tu.mul(surf.x)).add(Tv.mul(surf.y))));
      oSurf.assign(surf);
      let mask: N = float(1);
      if (rim) {
        const cv = W.b, edge = cv.add(n2.b.sub(0.5).mul(0.5)).add(n3.a.sub(0.5).mul(0.35)).add(n4.a.sub(0.5).mul(0.3)).add(hi.sub(0.5).mul(0.25));
        mask = max(step(0.5, edge).mul(step(0.1, cv)), step(0.97, cv));
      }
      oMix.assign(vec3(mask, green, mix(float(0.6), float(1), max(green, rip.oneMinus().mul(step(second, 0.5))))));
      return oCol;
    })();
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = 'grass';
    m.colorNode = shade;
    const done = shade.x.mul(0).toVar();
    if (rim) {
      m.maskNode = oMix.x.add(done).greaterThan(0.5);
      const mv = T.modelViewMatrix.mul(vec4(T.positionLocal, 1)).xyz, d = T.length(mv), pull = T.min(float(0.02).add(d.mul(0.0025)).add(max(d.sub(300), 0).mul(0.01)), d.mul(0.2));
      m.vertexNode = T.cameraProjectionMatrix.mul(vec4(mv.mul(float(1).sub(pull.div(max(d, 0.1)))), 1));
    }
    m.roughnessNode = clamp(oSurf.z.add(done), 0.6, 1);
    m.aoNode = oSurf.w.add(done);
    m.metalnessNode = float(0);
    m.normalNode = T.transformNormalToView(oNrm.add(done));
    onDress((d) => {
      m.colorNode = clamp(T.mix(vec3(shade), d({ color: vec3(shade), at: T.positionWorld.xz }), step(0.5, oMix.y)), 0, 1);
      m.needsUpdate = true;
    });
    return m;
  };
  h.material(COVER, make(false), true);
  h.material(FRINGE, make(true), false);
}
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

function cards(leafy: boolean) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = leafy ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const i0 = pos.length / 3;
    const a = (k / n) * Math.PI, cs = Math.cos(a), sn = Math.sin(a);
    const corners = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
    for (const [x, y] of corners) {
      let px = x * 0.5 * cs, py = y, pz = x * 0.5 * sn;
      const lean = leafy ? (y - 0.5) * 0.35 : (k ? 0.16 : -0.16) * y;
      px += -sn * lean; pz += cs * lean;
      pos.push(px, py, pz);
      uv.push((k % 2 ? -x : x) * 0.49 + 0.5, y * 0.98 + 0.01);
    }
    idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

class LeafLight extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight } = input;
    const nl = T.normalView.dot(lightDirection), wrap = T.max(nl.add(0.8).div(1.8).sub(T.max(nl, 0)), 0).mul(0.45 / Math.PI);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(T.diffuseColor.rgb).mul(wrap));
    super.direct(input, builder);
  }
}
class LeafMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new LeafLight(); }
  override setupSpecular() { T.specularColor.assign(T.vec3(0.012)); T.specularColorBlended.assign(T.vec3(0.012)); T.specularF90.assign(0.15); }
}

class Patch {
  reach: number; mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>; A: THREE.InstancedBufferAttribute; B: THREE.InstancedBufferAttribute; C: THREE.InstancedBufferAttribute; tris: number; n = 0;
  constructor(shape: ReturnType<typeof cards>, mat: THREE.Material, reach: number, cap: number, name: string) {
    this.reach = reach; this.tris = shape.idx.length / 3;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(shape.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2));
    g.setIndex(new THREE.BufferAttribute(shape.idx, 1));
    const inst = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.A = inst(); this.B = inst(); this.C = inst();
    g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.setAttribute('iC', this.C); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat);
    Object.assign(this.mesh, { name, frustumCulled: false, matrixAutoUpdate: false, receiveShadow: true, visible: false });
  }
  get full() { return this.n >= this.A.count; }
  push(d: MeshData, i: number) {
    const o = this.n++ * 4, A = this.A.array as Float32Array, B = this.B.array as Float32Array, C = this.C.array as Float32Array;
    A[o] = d.pos[i * 3]; A[o + 1] = d.pos[i * 3 + 1]; A[o + 2] = d.pos[i * 3 + 2]; A[o + 3] = d.uv[i * 2] % 6.2832;
    B[o] = d.uv[i * 2 + 1]; B[o + 1] = d.col[i * 4]; B[o + 2] = (d.col[i * 4 + 1] / 255) * 2.4; B[o + 3] = (d.col[i * 4 + 2] / 255) * 1.5;
    C[o] = d.nor[i * 3] / 127; C[o + 1] = d.nor[i * 3 + 2] / 127;
  }
  done() {
    const g = this.mesh.geometry;
    g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.mesh.userData.tris = this.n * this.tris;
    if (this.n) for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}

function plants(h: Host, later: Later, onDress: Dress) {
  const { ctx } = h, eye = T.uniform(new THREE.Vector3()), time = T.uniform(0);
  let tex: THREE.Texture | null = null;
  const holder = new THREE.DataTexture(new Uint8Array(8), 2, 1); holder.colorSpace = THREE.SRGBColorSpace; holder.needsUpdate = true; tex = holder;
  const nodes: N[] = [];
  const tint = T.vec3(1.02, 1.14, 1.12);
  const material = (reach: number, leafy: boolean) => {
    const A = T.attribute('iA', 'vec4'), B = T.attribute('iB', 'vec4'), C = T.attribute('iC', 'vec4'), q = T.positionGeometry;
    const cs = T.cos(A.w), sn = T.sin(A.w), dist = T.length(A.xyz.sub(eye));
    const luck = T.fract(A.w.mul(7.13)), far = T.float(reach).mul(luck.mul(0.3).add(0.7)), grow = T.smoothstep(far.mul(0.72), far, dist).oneMinus();
    const size = B.x.mul(grow), lx = q.x.mul(B.z), lz = q.z.mul(B.z);
    const rx = lx.mul(cs).add(lz.mul(sn)), rz = lz.mul(cs).sub(lx.mul(sn));
    const ph = A.x.mul(0.21).add(A.z.mul(0.17));
    const sway = T.sin(time.mul(1.7).add(ph)).mul(0.6).add(T.sin(time.mul(3.1).add(ph.mul(2.3))).mul(0.3)).mul(q.y.mul(q.y)).mul(leafy ? 0.02 : 0.05);
    const bend = leafy ? q.y.sub(0.5).mul(0.8) : q.y;
    const m = new LeafMaterial({ side: THREE.DoubleSide, alphaTest: 0.43 });
    m.name = 'grass'; m.shadowSide = THREE.DoubleSide;
    m.positionNode = A.xyz.add(T.vec3(rx.add(C.x.mul(bend)).add(sway), q.y, rz.add(C.y.mul(bend)).add(sway.mul(0.6))).mul(size));
    const col = T.mod(B.y, 4), row = T.float(1).sub(T.floor(B.y.add(0.5).div(4)));
    const st = T.varying(T.vec2(col.add(T.uv().x).div(4), row.add(T.uv().y).div(2)));
    const t = T.texture(tex, st); nodes.push(t);
    const light = T.varying(B.w.mul(leafy ? T.mix(0.75, 1.15, q.y) : T.mix(0.85, 1.2, q.y)));
    const hue = T.varying(T.mix(T.vec3(0.9, 1.02, 0.9), T.vec3(1.1, 1.0, 0.88), T.fract(A.w.mul(3.7))));
    const base = t.rgb.mul(light).mul(hue).mul(tint);
    m.colorNode = T.vec4(base, t.a);
    onDress((d) => { m.colorNode = T.vec4(T.vec3(d({ color: vec3(base), at: A.xz })), t.a); m.needsUpdate = true; });
    const nW = leafy ? T.vec3(rx.add(C.x.mul(0.6)), q.y.sub(0.25).mul(1.2), rz.add(C.y.mul(0.6))) : T.vec3(rx.mul(0.5).add(C.x), 1, rz.mul(0.5).add(C.y));
    m.normalNode = T.cameraViewMatrix.mul(T.vec4(T.varying(nW), 0)).xyz.normalize();
    m.roughness = 0.92; m.metalness = 0;
    return m;
  };
  const tufts = new Patch(cards(false), material(48 * h.scale, false), 48 * h.scale, 4500, 'world.infra.earthworks.tufts');
  const scrub = new Patch(cards(true), material(150 * h.scale, true), 150 * h.scale, 5000, 'world.infra.earthworks.scrub');
  scrub.mesh.castShadow = h.shadows > 0;
  h.scene.add(tufts.mesh, scrub.mesh);
  const sets = new Set<MeshData>();
  let dirty = true;
  const last = new THREE.Vector3(1e9, 0, 0);
  const use = (t: THREE.Texture) => { for (const n of nodes) n.value = t; tex?.dispose(); tex = t; dirty = true; };
  later.push(async () => {
    const e = ctx.assets.get('infra_earthworks_weeds');
    use((e?.maps?.basecolor && (await atlasFrom(ctx.assets, e, h.plan.quality === 'medium' ? 1024 : 2048))) || paintedAtlas());
  });
  h.onChunk((ch, d) => { const s = d.own[SCRUB]; if (s) { sets.add(s); dirty = true; ch.onDispose(() => { sets.delete(s); dirty = true; }); } });
  h.onUpdate((dt) => { time.value += dt; });
  h.onView((e) => {
    eye.value.copy(e);
    if (!dirty && e.distanceToSquared(last) < 9) return;
    dirty = false; last.copy(e); tufts.n = scrub.n = 0;
    const R1 = (tufts.reach + 3) ** 2, R2 = (scrub.reach + 3) ** 2;
    for (const d of sets) for (let i = 0, n = d.pos.length / 3; i < n; i++) {
      const dx = d.pos[i * 3] - e.x, dz = d.pos[i * 3 + 2] - e.z, r = dx * dx + dz * dz;
      if (r > R2) continue;
      const cell = d.col[i * 4];
      if (cell >= 5) { if (!scrub.full) scrub.push(d, i); } else if (r < R1 && !tufts.full) tufts.push(d, i);
    }
    tufts.done(); scrub.done();
  });
}
