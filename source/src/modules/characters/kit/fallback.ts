import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { markRows } from '../../../core/gpu-upload.ts';
import type { Model } from '../authored.ts';
import { merge } from '../crowds/pack.ts';
import { PARTS_AT, PART_TEXELS, SHAPE_AT, TINT_AT } from '../crowds/poses.ts';
import { GEO_W, foldNormal, kitCorner, kitPaint, packBind, packMore, unfold, unpackMore } from '../crowds/shader.ts';
import { jobFor } from '../crowds/source.ts';
import { floatTex, skinPulled, type Tables } from '../material.ts';
import type { Drawable, Member } from '../roster.ts';
import { kitLevel } from './assemble.ts';
import { KitBatch } from './batch.ts';
import { batchLook } from './batch-look.ts';

type N = any;
const T: N = TSL;
const { Fn, float, int, ivec2, vec2, vec4, floor, select, texture, textureLoad, varyingProperty, positionGeometry } = T;

const FROM = TINT_AT + 1, WIDE = PARTS_AT + PART_TEXELS - FROM;
const divmod = (v: N, k: number): [N, N] => { const q = floor(v.add(0.5).div(k)).toVar(); return [q, v.sub(q.mul(k)).toVar()]; };

export class KitFallback {
  readonly drawable: Drawable;
  private batch: KitBatch;
  private data: Float32Array; private tex: THREE.DataTexture;
  private held: unknown[] = [];
  private lo = Infinity; private hi = -1;

  static of(m: Model, t: Tables, slot: N, people: number): KitFallback | null {
    const pieces = m.lods.get(m.far), L = kitLevel(pieces);
    if (!L || !m.kit) return null;
    const edge = Math.min(512, Math.max(64, 2 ** Math.round(Math.log2((L.shared[0].piece.material.map?.image as { width?: number } | undefined)?.width || 256))));
    const job = jobFor(m, pieces!, [1e9], edge, 0), g = job && merge(job);
    if (!g?.kit) return null;
    const list = g.lods[0], ends = g.kit[0], starts: number[] = [];
    let at = 0;
    ends.forEach((e, i) => { starts.push(at); at += Math.ceil((e - (i ? ends[i - 1] : 0)) / 4); });
    const count = g.pos.length / 3, h = Math.ceil((at + count * 2) / GEO_W), d = new Float32Array(GEO_W * h * 4);
    ends.forEach((e, i) => {
      const from = i ? ends[i - 1] : 0, s = starts[i] * 4;
      for (let c = from; c < e; c++) d[s + c - from] = at + list[c] * 2;
    });
    for (let v = 0; v < count; v++) {
      const o = (at + v * 2) * 4, i = v * 3, b = v * 4, [nx, ny] = foldNormal(g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]);
      d.set([g.pos[i], g.pos[i + 1], g.pos[i + 2], packBind(g.bind[b], g.bind[b + 1], g.bind[b + 2]), g.uv[v * 2] + 2 * g.bind[b + 3], g.uv[v * 2 + 1], packMore(nx, g.more![b], g.more![b + 1]), packMore(ny, g.more![b + 2], g.more![b + 3])], o);
    }
    const color = new THREE.DataTexture(g.color, edge, edge);
    color.colorSpace = THREE.SRGBColorSpace; color.generateMipmaps = true; color.minFilter = THREE.LinearMipmapLinearFilter; color.magFilter = THREE.LinearFilter; color.needsUpdate = true;
    return new KitFallback(new KitBatch(m.kit, g, [starts]), floatTex(d, GEO_W, h), color, t, slot, people, L.shared[0].piece.material.side);
  }

  private constructor(batch: KitBatch, geo: THREE.Texture, color: THREE.Texture, t: Tables, slot: N, people: number, side: THREE.Side) {
    this.batch = batch;
    this.data = new Float32Array(people * WIDE * 4); this.tex = floatTex(this.data, WIDE, people);
    const most = batch.most[0], corners = new Float32Array(most * 3);
    for (let i = 0; i < most; i++) corners[i * 3] = i;
    const g = new THREE.BufferGeometry(), c = new THREE.BufferAttribute(corners, 3);
    g.setAttribute('position', c); g.setAttribute('normal', c);

    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0, side });
    mat.userData.weather = 'moving';
    const vAt = varyingProperty('vec2', 'vKitAt'), vTint = varyingProperty('vec4', 'vKitTint'), look = batchLook();
    mat.positionNode = Fn(() => {
      const row = int(slot.add(0.5)).toVar(), at = (i: N): N => { const [r, k] = divmod(i, GEO_W); return textureLoad(geo, ivec2(int(k), int(r))); };
      const [texel, lane] = kitCorner(this.tex, PARTS_AT - FROM, row, floor(positionGeometry.x.add(0.5)).toVar());
      const lanes = at(texel.toVar()).toVar();
      const corner = select(lane.lessThan(1.5), select(lane.lessThan(0.5), lanes.x, lanes.y), select(lane.lessThan(2.5), lanes.z, lanes.w)).toVar();
      const a = at(corner).toVar(), b = at(corner.add(1)).toVar();
      const [w8, r0] = divmod(a.w, 1024), [b1, b0] = divmod(r0, 32), w = w8.div(255).toVar(), [u, b2, w2] = unpackMore(b.z), [v, b3, w3] = unpackMore(b.w), n = unfold(u, v).toVar();
      const ch = floor(b.x.div(2)).toVar();
      vAt.assign(vec2(b.x.sub(ch.mul(2)), b.y));
      const tint = textureLoad(this.tex, ivec2(int(ch.sub(1).max(0)), row));
      vTint.assign(look.face ? vec4(slot, 0, 0, -1) : select(ch.lessThan(0.5), vec4(0, 0, 0, -1), tint));
      const shape = textureLoad(this.tex, ivec2(int(SHAPE_AT - FROM), row)).toVar();
      const p = look.shape({ pos: a.xyz, normal: n, bone0: b0, bone1: b1, weight: w }, shape).toVar();
      return skinPulled(t, slot, p, n, b0, b1, w, vec4(b2, w2, b3, w3).toVar());
    })();
    const px = texture(color, vAt).toVar();
    const edge = (color.image as { width: number }).width;
    mat.colorNode = vec4(look.face ? kitPaint(this.tex, -1, px.xyz, vTint.x, textureLoad(color, ivec2(T.clamp(floor(vAt.mul(edge)), 0, edge - 1))).w) : look.paint(px.xyz, vTint, px.w), 1);
    this.drawable = { geometry: g, material: mat };
  }

  put(m: Member) {
    const key = m.kit ?? this.batch;
    if (this.held[m.slot] === key) return;
    this.held[m.slot] = key;
    this.data.set(this.batch.dress(m.kit).row, m.slot * WIDE * 4);
    this.lo = Math.min(this.lo, m.slot); this.hi = Math.max(this.hi, m.slot);
  }
  flush() {
    if (this.hi < 0) return;
    markRows(this.tex, this.lo, this.hi + 1);
    this.lo = Infinity; this.hi = -1;
  }
}
