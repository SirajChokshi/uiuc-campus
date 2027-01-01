import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';
import { FLAG, PASS, type GlCore, type GlCpuVertex, type GlDraw, type GlFragment, type GlLight, type GlMaterial, type GlShade, type GlSurface, type GlVertex, type N } from './gl-api.ts';
import { familyOf } from './gl-mat.ts';
import type { Groups } from './gl-pack.ts';

const T: N = TSL;
export const lin = (c: N): N => T.sRGBTransferEOTF(c);
const bit = (x: N, b: number): N => T.mod(T.floor(x.add(0.5).div(b)), 2).greaterThan(0.5);

export const ATTR = { pos: 'position', n: 'normal', uv: 'uv', tint: 'glTint', ids: 'glIds', i0: 'glI0', i1: 'glI1', i2: 'glI2', i3: 'glI3' };

export const groupsOf = new WeakMap<GlCore, Groups>();

export function inputsOf(gl: GlCore, draw: GlDraw): ReturnType<GlCore['inputs']> {
  const G = draw.packed && groupsOf.get(gl);
  if (G) return G.decode();
  const nrm = T.attribute(ATTR.n, 'vec4'), ids = T.attribute(ATTR.ids, 'vec2');
  return { pos: T.attribute(ATTR.pos, 'vec3'), n: nrm.xyz, uv: T.attribute(ATTR.uv, 'vec2'), tint: T.attribute(ATTR.tint, 'vec4'),
    id: T.floor(ids.x.add(0.5)).add(T.floor(nrm.w.mul(127).add(0.5)).mul(65536)), extra: T.floor(ids.y.add(0.5)) };
}

function vertexStage(gl: GlCore, draw: GlDraw, shadow: boolean, shade: GlShade, light: GlLight) {
  const P = { uv: T.varyingProperty('vec4', 'vScUv'), col: T.varyingProperty('vec4', 'vScCol'), ids: T.varyingProperty('ivec2', 'vScIds'), n: T.varyingProperty('vec3', 'vScN') };
  const v4 = (t: string, k: string, x: N) => { const v = T.property(t, `scv_${k}`); v.assign(x); return v; };
  const node = T.Fn(() => {
    const A = inputsOf(gl, draw);
    const vid = T.float(A.id).toVar(), extra = T.float(A.extra).toVar(), rows: N[] = [];
    const row = (k: number) => (rows[k] ??= gl.table.load(vid, k).toVar());
    const local = draw.packed ? A.pos.toVar() : A.pos, raw = draw.packed ? A.uv.toVar() : A.uv, t = A.tint;
    const nrm = draw.packed ? A.n.toVar() : A.n;
    const pos = v4('vec3', 'pos', local), n = v4('vec3', 'n', nrm), col = v4('vec4', 'col', T.vec4(lin(t.rgb), t.a));
    const uv = v4('vec2', 'uv', raw.mul(row(4).xy));
    let origin: N = local, height: N = T.float(0), tint: N = T.vec3(1);
    if (draw.instanced) {
      const a = T.attribute(ATTR.i0, 'vec4'), b = T.attribute(ATTR.i1, 'vec4'), c = T.attribute(ATTR.i2, 'vec4'), d = T.attribute(ATTR.i3, 'vec4');
      pos.assign(T.vec3(T.dot(a.xyz, local).add(a.w), T.dot(b.xyz, local).add(b.w), T.dot(c.xyz, local).add(c.w)));
      const ca = T.cross(b.xyz, c.xyz), cb = T.cross(c.xyz, a.xyz), cc = T.cross(a.xyz, b.xyz);
      const sg = T.select(T.dot(a.xyz, ca).lessThan(0), T.float(-1), T.float(1));
      n.assign(T.normalize(T.vec3(T.dot(ca, nrm), T.dot(cb, nrm), T.dot(cc, nrm)).mul(sg)));
      origin = T.vec3(a.w, b.w, c.w); height = d.w; tint = d.xyz;
      col.assign(T.vec4(col.rgb.mul(tint), col.a));
    }
    if (shade.vertex || light.vertex) for (let k = 0; k < gl.table.width; k++) row(k).toStack();
    const v: GlVertex = { draw, shadow, id: vid, extra, pos, n, uv, col, local, origin, height, tint, rawUv: raw, row };
    shade.vertex?.(v);
    light.vertex?.(v);
    P.n.assign(n);
    T.normalLocal.assign(P.n);
    P.uv.assign(T.vec4(uv, raw)); P.col.assign(col); P.ids.assign(T.ivec2(T.int(vid), T.int(extra)));
    return pos;
  })();
  return { node, uv: P.uv, col: P.col, ids: P.ids, n: P.n };
}

function fragment(gl: GlCore, draw: GlDraw, V: ReturnType<typeof vertexStage>): GlFragment {
  const rows: N[] = [], memo: Record<string, N> = {};
  const id = T.float(V.ids.x), uv = V.uv.xy;
  const row = (k: number) => (rows[k] ??= gl.table.load(id, k).toVar());
  const ref = (k: number) => row(2)['xyzw'[k]];
  const f: GlFragment = {
    draw, id, extra: T.float(V.ids.y), pos: T.positionWorld, n: T.normalize(V.n), uv, rawUv: V.uv.zw, col: V.col,
    get dx() { return (memo.dx ??= T.dFdx(uv).toVar()); }, get dy() { return (memo.dy ??= T.dFdy(uv).toVar()); },
    front: T.frontFacing, row,
    has: (k) => ref(k).greaterThanEqual(0),
    tex: (k, at) => {
      const clamp = bit(row(3).w, FLAG.clamp);
      if (at) return gl.textures.sample(ref(k), at, { clamp });
      return (memo['t' + k] ??= gl.textures.sample(ref(k), uv, { dx: f.dx, dy: f.dy, clamp }).toVar());
    },
  };
  return f;
}

function standard(f: GlFragment, s: GlSurface, slots: boolean[]) {
  const c = f.row(0), p = f.row(1), e = f.row(3);
  const t = f.tex(0);
  s.albedo.assign(c.rgb.mul(t.rgb).mul(f.col.rgb));
  s.alpha.assign(c.a.mul(t.a));
  s.rough.assign(p.x); s.metal.assign(p.y); s.cutoff.assign(p.z); s.ao.assign(f.col.a);
  if (slots[2]) { const o = f.tex(2); s.ao.mulAssign(o.r); s.rough.mulAssign(o.g); s.metal.mulAssign(o.b); }
  s.emissive.assign(slots[3] ? e.rgb.mul(f.tex(3).rgb) : e.rgb);
  const leaf = T.abs(p.w.sub(3)).lessThan(0.5);
  s.n.assign(f.draw.pass === PASS.opaque ? f.n : T.select(leaf, f.n, f.n.mul(T.faceDirection)));
  s.glass.assign(0); s.foliage.assign(T.select(leaf, T.float(1), T.float(0))); s.wet.assign(T.select(leaf, T.float(2), T.float(1))); s.sun.assign(1);
}

export function buildMaterial(gl: GlCore, draw: GlDraw, shade: GlShade, light: GlLight): THREE.Material {
  const make = () => compose(gl, draw, shade, light);
  return shade.material?.(draw, make) ?? make();
}

function compose(gl: GlCore, draw: GlDraw, shade: GlShade, light: GlLight): THREE.Material {
  const cut = draw.pass === PASS.cutout || draw.pass === PASS.shadowCut, blend = draw.pass === PASS.blend, caster = draw.pass >= PASS.shadow;
  const V = vertexStage(gl, draw, caster, shade, light);
  if (caster) {
    const m: Any = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.name = `gl.caster${draw.pass}`; m.positionNode = V.node; m.shadowSide = THREE.DoubleSide;
    if (cut) m.maskShadowNode = shadowMask(gl, draw, V, shade);
    return m;
  }
  const f = fragment(gl, draw, V);
  const prop = (t: string, k: string) => T.property(t, `sc_${k}`);
  const s: GlSurface = { albedo: prop('vec3', 'albedo'), alpha: prop('float', 'alpha'), rough: prop('float', 'rough'), metal: prop('float', 'metal'), ao: prop('float', 'ao'), emissive: prop('vec3', 'emissive'), n: prop('vec3', 'n'), cutoff: prop('float', 'cutoff'),
    glass: prop('float', 'glass'), foliage: prop('float', 'foliage'), wet: prop('float', 'wet'), sun: prop('float', 'sun'), more: {}, color: null };
  const run = T.Fn(() => {
    f.dx.toStack(); f.dy.toStack();
    for (let k = 0; k < gl.table.width; k++) f.row(k).toStack();
    standard(f, s, gl.config.slots);
    shade.surface?.(f, s);
    T.If(bit(f.row(3).w, FLAG.unlit), () => { s.emissive.addAssign(s.albedo); s.albedo.assign(T.vec3(0)); });
    if (cut && !light.material) s.n.assign(T.select(s.foliage.greaterThan(0.5).and(T.dot(s.n, T.cameraPosition.sub(f.pos)).lessThan(0)), s.n.negate(), s.n));
    light.surface?.(f, s);
    if (cut) T.Discard(s.alpha.lessThan(s.cutoff));
    if (blend) T.Discard(T.frontFacing.not().and(bit(f.row(3).w, FLAG.twoSided).not()));
    return T.vec4(s.albedo, blend ? T.saturate(s.alpha) : T.float(1));
  })();
  s.color = run;
  const base = () => {
    const m: Any = new THREE.MeshStandardNodeMaterial({ side: draw.pass === PASS.opaque ? THREE.FrontSide : THREE.DoubleSide });
    m.colorNode = run;
    m.roughnessNode = T.clamp(s.rough, 0.04, 1); m.metalnessNode = T.saturate(s.metal);
    m.aoNode = T.saturate(s.ao); m.emissiveNode = s.emissive;
    m.normalNode = T.transformNormalToView(s.n);
    return m as THREE.MeshStandardNodeMaterial;
  };
  const m: Any = light.material?.(draw, f, s, base) ?? base();
  m.name ||= `gl.${draw.pass}.${draw.variant}${draw.instanced ? 'i' : ''}`;
  m.positionNode ??= V.node;
  if (blend) { m.transparent = true; m.depthWrite = false; m.forceSinglePass = true; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; }
  else {
    m.shadowSide = THREE.DoubleSide;
    if (shade.vertex || light.vertex) m.castShadowPositionNode ??= vertexStage(gl, draw, true, shade, light).node;
    if (cut) m.maskShadowNode ??= shadowMask(gl, draw, V, shade);
  }
  return m;
}

function shadowMask(gl: GlCore, draw: GlDraw, V: ReturnType<typeof vertexStage>, shade: GlShade): N {
  return T.Fn(() => {
    const f = fragment(gl, draw, V);
    if (shade.shadowMask) { f.dx.toStack(); f.dy.toStack(); for (let k = 0; k < gl.table.width; k++) f.row(k).toStack(); return shade.shadowMask(f); }
    return f.row(0).a.mul(f.tex(0).a).greaterThanEqual(f.row(1).z);
  })();
}


const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const srgb = (x: number) => { x = Math.max(0, Math.min(1, x)); return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); };
const furnData = (f: number, p: number) => f >= 112 && f <= 119 && (p & 1) === 1;
const leaf = (m: GlMaterial) => m.family === 3 && ((m.param >>> 20) & 15) === 10;
const glass = (m: GlMaterial) => m.family === 33 || m.family === 34 || m.family === 97 || m.family === 98 || (m.family === 4 && m.metal > 0.5 && m.color[3] > 0.99);

function road(f: number, p: number): number[] | null {
  if (f === 16) return p === 1 ? [0.195, 0.18, 0.161] : [0.118, 0.113, 0.108];
  if (f === 17) return [0.275, 0.259, 0.236];
  if (f === 18) return p >= 2 ? [0.28, 0.13, 0.12] : p === 1 ? [0.23, 0.216, 0.196] : [0.31, 0.295, 0.272];
  return null;
}

export function plainShade(gl: GlCore): GlShade {
  return {
    layers(layers) {
      for (const L of layers) for (const m of (L.materials ?? []) as Any[]) {
        if (furnData(familyOf(m.family), m.param ?? 0) && m.tex?.emissive >= 0) m.tex = { ...m.tex, color: m.tex.emissive, emissive: -1 };
      }
    },
    classify(m, k) {
      if (leaf(m) && ((m.param >>> 8) & 15) <= 4) k.texEdge = 1024;
      if (leaf(m) && ((m.param >>> 8) & 15) === 4) { k.instanced = true; k.pad = 0.7; k.variant = 1; }
    },
    pack(m, o, a) {
      const f = m.family, p = m.param, set = (c: number[], al = 1) => { o[a] = c[0]; o[a + 1] = c[1]; o[a + 2] = c[2]; o[a + 3] = al; };
      o[a + 20] = o[a + 21] = o[a + 22] = o[a + 23] = 0;
      const r = road(f, p);
      if (r) { set(r); o[a + 4] = 0.9; }
      if (f === 19) set([1, 1, 1]);
      if (furnData(f, p)) { set(m.emissive.map((x) => x / 4)); o[a + 12] = o[a + 13] = o[a + 14] = 0; }
      if (m.wants[2] && !gl.config.slots[2]) { o[a + 5] = f === 113 ? 0.6 : 0; o[a + 4] = Math.max(0.6, Math.min(o[a + 4], 0.85)); }
      if (f === 3) { o[a + 4] = 0.8; o[a + 5] = 0; }
      if (f >= 16) o[a + 12] = o[a + 13] = o[a + 14] = 0;
      if (glass(m)) { set([0.03, 0.035, 0.04]); o[a + 4] = 0.12; o[a + 5] = 0; o[a + 8] = -1; }
      if (f === 99) { set([0.05, 0.06, 0.07], 0.35); o[a + 4] = 0.1; }
      if (f === 1 && p) {
        const cx = Math.max(0.5, (p & 255) * 0.1), cy = Math.max(0.5, ((p >>> 8) & 255) * 0.1), wk = (p >>> 24) & 7;
        o[a + 20] = cx; o[a + 21] = cy; o[a + 22] = wk === 3 || wk === 4 ? cx : Math.max(0.2, (((p >>> 16) & 15) / 15) * cx); o[a + 23] = Math.max(0.2, (((p >>> 20) & 15) / 15) * cy);
      }
    },
    convert(m: GlMaterial, v: GlCpuVertex) {
      const f = m.family;
      if (f >= 16 && f <= 18) { v.r = v.g = v.b = v.a = 255; }
      else if (f === 19) {
        let r = LIN[v.r], g = LIN[v.g], b = LIN[v.b];
        const k = Math.max(r, g, b, 1e-3); r /= k; g /= k; b /= k;
        const c = b < 0.45 && r > 0.9 && g > 0.3 ? [0.39, 0.25, 0.065] : g > 0.9 && r < 0.6 ? [0.09, 0.22, 0.09] : Math.min(r, g, b) < 0.7 ? [r * 0.3, g * 0.3, b * 0.3] : [0.4, 0.395, 0.385];
        v.r = srgb(c[0] * 0.75); v.g = srgb(c[1] * 0.75); v.b = srgb(c[2] * 0.75); v.a = 255; v.y += 0.01;
      } else if (furnData(f, m.param)) { v.r = v.g = v.b = v.a = 255; }
      else if (leaf(m) && m.param & 16) {
        const g = srgb(Math.min(1, LIN[v.r] * 1.6)); v.a = Math.round(255 * (0.5 + 0.5 * LIN[v.g])); v.r = v.g = v.b = g;
      }
    },
    vertex(v) {
      if (v.draw.variant !== 1 || !v.draw.instanced) return;
      const fw = T.normalize(gl.frame.u.eye.xz.sub(v.origin.xz).add(T.vec2(1e-4, 0)));
      const rt = T.vec2(fw.y, fw.x.negate());
      const baked = bit(v.row(4).z, 16);
      const gone = T.select(baked, T.select(T.abs(v.local.z).greaterThan(0), T.float(1), T.float(0)), T.select(v.extra.lessThan(0.5), T.float(1), T.float(0)));
      const z = T.normalize(v.n.xz.add(T.vec2(1e-5, 0))), x = T.vec2(z.y, z.x.negate());
      const view = T.floor(T.fract(T.atan(T.dot(fw, x), T.dot(fw, z)).div(6.2831853).add(1.0625)).mul(8));
      const sx = T.length(v.pos.xz.sub(v.origin.xz)).div(T.max(T.abs(v.local.x), 1e-3));
      const h = rt.mul(v.local.x.mul(sx));
      v.uv.assign(v.uv.add(T.vec2(view.mul(0.0625), 0)));
      v.pos.assign(T.mix(T.vec3(v.origin.x.add(h.x), v.pos.y, v.origin.z.add(h.y)), v.origin, gone));
      v.n.assign(T.normalize(T.vec3(fw.x, 0.6, fw.y)));
    },
    surface(f, s) {
      if (f.draw.pass !== PASS.opaque) return;
      const w = f.row(5);
      T.If(w.x.greaterThan(0), () => {
        const q = T.abs(f.rawUv.sub(T.floor(f.rawUv.div(w.xy)).add(0.5).mul(w.xy))).sub(w.zw.mul(0.5));
        T.If(T.max(q.x, q.y).lessThan(0), () => { s.albedo.assign(T.vec3(0.03, 0.035, 0.04)); s.rough.assign(0.15); s.glass.assign(1); });
      });
    },
  };
}
