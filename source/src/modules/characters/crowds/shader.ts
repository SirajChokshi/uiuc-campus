import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { crowdLook } from '../climb/shade/body.ts';
import { FACE_CH, PLAIN_LOOK, batchLook } from '../kit/batch-look.ts';
import { SLOTS, type Slot } from '../kit/format.ts';
import { PARTS_AT, PART_TEXELS, SHAPE_AT } from './poses.ts';

type N = any;
const T: N = TSL;
const { Fn, attribute, float, int, ivec2, vec3, vec4, mix, max, min, abs, floor, step, select, cross, dot, normalize, texture, textureLoad, varyingProperty, positionGeometry, normalLocal } = T;

export const GEO_W = 2048;
const KIT_LAYER = 1024;

export function foldNormal(x: number, y: number, z: number): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l, v = y / l;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; }
  return [u, v];
}
export const packBind = (b0: number, b1: number, w: number, look = 0) => b0 + b1 * 32 + Math.round(w * 255) * 1024 + look * 262144;
export const packLook = (skin: number, fuzz: number) => Math.round(Math.min(1, Math.max(0, skin)) * 4) + 8 * Math.round(Math.min(1, Math.max(0, fuzz)) * 7);

export const packMore = (n: number, bone: number, w: number) => {
  const q = Math.min(127, Math.round(w * 254));
  return Math.round((Math.min(1, Math.max(-1, n)) * 0.5 + 0.5) * 4095) + (q ? bone * 4096 + q * 131072 : 0);
};
export function unpackMore(v: N): [N, N, N] {
  const i = int(v).toVar(), bits = (at: number, mask: number): N => float((at ? i.shiftRight(int(at)) : i).bitAnd(int(mask)));
  return [bits(0, 4095).div(4095).mul(2).sub(1), bits(12, 31).toVar(), bits(17, 127).div(254).toVar()];
}

const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const divmod = (v: N, k: number): [N, N] => { const q = floor(v.add(0.5).div(k)).toVar(); return [q, v.sub(q.mul(k)).toVar()]; };

export interface CrowdTables { geo: THREE.Texture; poses: THREE.Texture; color: THREE.Texture; small?: { tex: THREE.Texture; from: number }; surface: THREE.Texture | null; lift?: N;   matched?: boolean;   kits?: boolean }

export const liftUniform = () => T.uniform(new THREE.Vector3());

const OUTWARD: Record<Slot, number> = { body: 0, head: 0, hair: 1, top: 1, bottom: 0, shoes: 0, outer: 2, acc: 2 };
const LAYERS = SLOTS.map((s) => OUTWARD[s]);
const LAYER_NEAR = 0.02;

export function kitCorner(rows: THREE.Texture, first: N | number, row: N, c: N): [N, N, N] {
  const base = float(first).toVar();
  const list = Array.from({ length: PART_TEXELS }, (_, i) => textureLoad(rows, ivec2(int(base.add(i)), row)).toVar());
  const parts = list.flatMap((v: N) => [[v.x, v.y], [v.z, v.w]]);
  const start = float(parts[0][0]).toVar(), from = float(0).toVar(), layer = float(LAYERS[0]).toVar();
  for (let i = 1; i < parts.length; i++) {
    const past = c.greaterThanEqual(parts[i - 1][1]).toVar();
    start.assign(select(past, parts[i][0], start)); from.assign(select(past, parts[i - 1][1], from));
    layer.assign(select(past, float(LAYERS[i]), layer));
  }
  const local = select(c.greaterThanEqual(parts[parts.length - 1][1]), float(0), c.sub(from)).toVar();
  const [q, lane] = divmod(local, 4);
  return [start.add(q), lane, layer];
}

function pull(t: CrowdTables, inset = 0) {
  const inst = attribute('aCrowd', 'vec4'), row = int(inst.y.add(0.5)).toVar();
  const at = (i: N): N => { const [r, c] = divmod(i, GEO_W); return textureLoad(t.geo, ivec2(int(c), int(r))); };
  const c = floor(positionGeometry.x.add(0.5)).toVar(), [q, lane] = divmod(c, 4);
  let texel = inst.x.add(q), kit: N = null, near: N = null;
  if (t.kits) {
    texel = texel.toVar(); kit = inst.x.lessThan(0).toVar(); near = float(0).toVar();
    T.If(kit, () => {
      const [s, l, layer] = kitCorner(t.poses, float(PARTS_AT - PART_TEXELS).sub(inst.x.mul(PART_TEXELS)), row, c);
      texel.assign(s); lane.assign(l);
      near.assign(select(inst.x.lessThan(-2.5), layer.mul(LAYER_NEAR * 1.5), select(inst.x.lessThan(-1.5), layer.mul(LAYER_NEAR), float(0))));
    });
  }
  const lanes = at(texel).toVar();
  const corner = select(lane.lessThan(1.5), select(lane.lessThan(0.5), lanes.x, lanes.y), select(lane.lessThan(2.5), lanes.z, lanes.w)).toVar();
  const a = at(corner).toVar();
  let b = at(corner.add(1)).toVar(), more: N = null;
  if (kit) {
    more = vec4(0).toVar();
    const plain = vec4(b).toVar();
    T.If(kit, () => {
      const [u, b2, w2] = unpackMore(b.z), [v, b3, w3] = unpackMore(b.w);
      plain.assign(vec4(b.x, b.y, u, v)); more.assign(vec4(b2, w2, b3, w3));
    });
    b = plain;
  }
  const [look, r1] = t.matched ? divmod(a.w, 262144) : [null, a.w];
  const [w8, r0] = divmod(r1, 1024), [b1, b0] = divmod(r0, 32);
  const bone = (i: N) => { const x = int(i.mul(2)); return [textureLoad(t.poses, ivec2(x, row)).toVar(), textureLoad(t.poses, ivec2(int(i.mul(2).add(1)), row)).toVar()]; };
  const [q0, t0] = bone(b0), [q1, t1] = bone(b1), w = w8.div(255).toVar();
  let shaped = a.xyz;
  if (kit) {
    shaped = a.xyz.toVar();
    T.If(kit, () => {
      const shape = textureLoad(t.poses, ivec2(int(SHAPE_AT), row)).toVar();
      shaped.assign(batchLook().shape({ pos: a.xyz, normal: unfold(b.z, b.w).toVar(), bone0: b0, bone1: b1, weight: w }, shape));
    });
  }
  const at0 = inset ? shaped.sub(unfold(b.z, b.w).mul(inset)).toVar() : shaped;
  const p0 = qrot(q0, at0.mul(t0.w)).add(t0.xyz), p1 = qrot(q1, at0.mul(t1.w)).add(t1.xyz);
  if (!more) return { inst, row, b, look, q0, q1, w, kit, near, p: mix(p1, p0, w), turn: null };
  const p = mix(p1, p0, w).toVar();
  let n: N = null;
  if (!inset) { const f = unfold(b.z, b.w).toVar(); n = mix(qrot(q1, f), qrot(q0, f), w).toVar(); }
  T.If(more.y.greaterThan(0), () => {
    const rest = float(1).sub(more.y).sub(more.w).toVar(), f = n ? unfold(b.z, b.w).toVar() : null;
    p.assign(p.mul(rest));
    if (n) n.assign(n.mul(rest));
    for (const [i, k] of [[more.x, more.y], [more.z, more.w]]) {
      const [q, t] = bone(i);
      p.addAssign(qrot(q, at0.mul(t.w)).add(t.xyz).mul(k));
      if (n) n.addAssign(qrot(q, f).mul(k));
    }
  });
  return { inst, row, b, look, q0, q1, w, kit, near, p, turn: n };
}

export function unfold(u: N, v: N) {
  const z = float(1).sub(abs(u)).sub(abs(v)).toVar(), f = max(z.negate(), 0).toVar();
  return normalize(vec3(u.sub(select(u.lessThan(0), f.negate(), f)), v.sub(select(v.lessThan(0), f.negate(), f)), z));
}

export function casterMaterial(t: CrowdTables) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.positionNode = Fn(() => pull(t, 0.025).p)();
  return mat;
}

export function crowdMaterial(t: CrowdTables, tintAt: number, detail: boolean) {
  const rich = t.matched ? crowdLook() : null, mat = rich ? rich.mat : new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  if (rich) { mat.roughness = 0.75; mat.metalness = 0; }
  mat.userData.weather = 'moving';
  if (t.lift) (mat as N).receivedShadowPositionNode = T.positionWorld.add(t.lift);
  const paint = !t.kits || batchLook().paint === PLAIN_LOOK.paint ? null : batchLook().paint, own = !!(paint && batchLook().face);
  const vAt = varyingProperty('vec3', 'vCrowdAt'), vTint = varyingProperty('vec4', 'vCrowdTint'), vLook: N = rich && varyingProperty('vec2', 'vCrowdLook');
  mat.positionNode = Fn(() => {
    const { inst, row, b, look, q0, q1, w, kit, near, p, turn } = pull(t), ch = floor(b.x.div(2)).toVar();
    if (turn) normalLocal.assign(normalize(turn));
    else { const n = unfold(b.z, b.w).toVar(); normalLocal.assign(normalize(mix(qrot(q1, n), qrot(q0, n), w))); }
    vAt.assign(vec3(b.x.sub(ch.mul(2)), b.y, kit ? inst.z.add(select(kit, float(KIT_LAYER), float(0))) : inst.z));
    if (vLook) { const [fuzz, skin] = divmod(look, 8); vLook.assign(T.vec2(skin.div(4), fuzz.div(7))); }
    const tint = textureLoad(t.poses, ivec2(int(ch.add(tintAt)), row));
    vTint.assign(own ? select(kit, vec4(inst.y, 0, 0, -1), tint) : tint);
    if (!near) return p;
    const at = p.toVar();
    return at.add(normalize(T.cameraPosition.sub(at)).mul(near));
  })();
  const tagged = floor(vAt.z.add(0.5)).toVar(), kit = t.kits && tagged.greaterThanEqual(KIT_LAYER).toVar();
  const at = kit ? select(kit, tagged.sub(KIT_LAYER), tagged).toVar() : tagged, layer = int(at).toVar();
  let c: N = t.small ? null : texture(t.color, vAt.xy).depth(layer).toVar();
  if (t.small) {
    const { tex, from } = t.small;
    c = Fn(() => {
      const uv = vAt.xy, gx = uv.dFdx().toVar(), gy = uv.dFdy().toVar(), out = vec4(0).toVar();
      T.If(at.lessThan(from - 0.5), () => { out.assign(texture(t.color, uv).depth(layer).grad(gx, gy)); })
        .Else(() => { out.assign(texture(tex, uv).depth(int(at.sub(from).max(0))).grad(gx, gy)); });
      return out;
    })().toVar();
  }
  const lum = dot(c.xyz, vec3(0.2126, 0.7152, 0.0722));
  const k = c.w.mul(step(0, vTint.w));
  const plain = mix(c.xyz, vTint.xyz.mul(min(lum, max(vTint.w, 0))), k);
  let alb: N = plain;
  if (own) {
    alb = Fn(() => {
      const out = vec3(plain).toVar();
      T.If(kit, () => {
        const load = (tex: THREE.Texture, l: N) => { const n = (tex.image as { width: number }).width; return textureLoad(tex, ivec2(T.clamp(floor(vAt.xy.mul(n)), 0, n - 1))).depth(l).w; };
        const code = float(0).toVar();
        if (!t.small) code.assign(load(t.color, layer));
        else {
          const { tex, from } = t.small;
          T.If(at.lessThan(from - 0.5), () => { code.assign(load(t.color, layer)); }).Else(() => { code.assign(load(tex, int(at.sub(from).max(0)))); });
        }
        out.assign(kitPaint(t.poses, tintAt, c.xyz, vTint.x, code));
      });
      return out;
    })();
  } else if (paint) alb = select(kit, paint(c.xyz, vTint, c.w), plain);
  const seen: N = rich && t.surface ? texture(t.surface, vAt.xy).depth(layer).toVar() : null;
  if (kit) {
    mat.side = THREE.DoubleSide;
    mat.maskNode = T.frontFacing.or(kit);
  }
  mat.colorNode = rich ? rich.paint(alb, vLook.x, vLook.y, seen ? seen.w : float(1)) : vec4(alb, 1);
  if (t.surface) {
    const s = seen ?? texture(t.surface, vAt.xy).depth(layer).toVar();
    mat.roughnessNode = s.z; mat.aoNode = s.w;
    if (detail) mat.normalNode = bump(kit ? s.xy.mul(2).sub(1).mul(T.faceDirection) : s.xy.mul(2).sub(1), vAt.xy);
  }
  return mat;
}

export function kitPaint(rows: THREE.Texture, tintAt: number, albedo: N, row: N, code: N): N {
  const look = batchLook();
  return Fn(() => {
    const b = floor(code.mul(255).add(0.5)).toVar(), [ch, s] = divmod(b, 32), w = s.div(31).toVar(), y = int(row.add(0.5)).toVar();
    const tint = (c: N | number) => textureLoad(rows, ivec2(int(float(tintAt).add(c)), y));
    const out = vec3(albedo).toVar();
    T.If(ch.greaterThan(FACE_CH - 0.5), () => { out.assign(look.face!(albedo, tint(4), tint(5), w, tint(6).w)); })
      .ElseIf(ch.greaterThan(0.5), () => { out.assign(look.paint(albedo, tint(ch), w)); });
    return out;
  })();
}

function bump(xy: N, uv: N) {
  return Fn(() => {
    const n = T.normalView, q0 = T.positionView.dFdx().toVar(), q1 = T.positionView.dFdy().toVar(), s0 = uv.dFdx().toVar(), s1 = uv.dFdy().toVar();
    const p1 = cross(q1, n).toVar(), p0 = cross(n, q0).toVar();
    const tg = p1.mul(s0.x).add(p0.mul(s1.x)).toVar(), bt = p1.mul(s0.y).add(p0.mul(s1.y)).toVar();
    const k = T.inverseSqrt(max(max(dot(tg, tg), dot(bt, bt)), 1e-30));
    const z = T.sqrt(max(float(1).sub(dot(xy, xy)), 0.05));
    return normalize(tg.mul(k.mul(xy.x)).add(bt.mul(k.mul(xy.y))).add(n.mul(z)));
  })();
}
