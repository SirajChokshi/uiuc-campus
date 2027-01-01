import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalMap, positionViewDirection, normalView, step, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl';
import type { Ctx } from '../../core/types.ts';
import { PaintedSheet } from '../../core/hillclimb/mem/tlabel-canvas.ts';
import { foliageSheet } from './foliage.ts';
import { sharedAtlas } from '../world/climb/street/atlas-share.ts';
import { FLORA } from '../world/climb/street/flora.ts';
import { floraMaterial } from '../world/climb/street/flora-look.ts';
import { sharedPictures } from './hillclimb/stshade-pictures.ts';
import { Buf, seeded, type Kit, type Label, type Picture, type V3 } from './kit.ts';
import { spare } from '../../core/hillclimb/mem/spare.ts';

function noise() {
  const N = 256, d = new Uint8Array(N * N * 4), v = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)], R = seeded('dressing-noise');
  const layer = (out: Float32Array, cx: number, cy: number, amp: number) => {
    const g = Array.from({ length: cx * cy }, R), at = (i: number, j: number) => g[(j % cy) * cx + (i % cx)], e = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx, fy = (y / N) * cy, i = Math.floor(fx), j = Math.floor(fy), tx = e(fx - i), ty = e(fy - j);
      const a = at(i, j) + (at(i + 1, j) - at(i, j)) * tx, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx;
      out[y * N + x] += (a + (b - a) * ty) * amp;
    }
  };
  layer(v[0], 4, 4, 0.5); layer(v[0], 11, 11, 0.3); layer(v[0], 29, 29, 0.2);
  layer(v[1], 40, 3, 0.6); layer(v[1], 90, 7, 0.4);
  layer(v[2], 64, 64, 0.6); layer(v[2], 128, 128, 0.4);
  for (let i = 0; i < N * N; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = v[c][i] * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const FONT: Record<string, string> = {
  sans: '600 {s}px "Helvetica Neue", Arial, sans-serif', bold: '800 {s}px "Arial Black", Arial, sans-serif', serif: '600 {s}px Georgia, "Times New Roman", serif',
  condensed: '{s}px Impact, "Arial Narrow", sans-serif', italic: 'italic 700 {s}px Georgia, serif',
};
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

class Atlas {
  readonly S: number;
  readonly tex: THREE.Texture;
  private g!: CanvasRenderingContext2D;
  private sheet: PaintedSheet | null;
  private x = 0; private y = 0; private row = 0;
  private slots = new Map<string, number[] | null>();
  constructor(size: number) {
    this.S = size;
    if ((this.sheet = PaintedSheet.make(size, size, 8, { name: 'dressing.labels', covered: true }))) { this.tex = this.sheet.texture; return; }
    const c = document.createElement('canvas'); c.width = c.height = size;
    this.g = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
  }
  slot(l: Label, aspect: number) {
    const key = `${l.text}|${l.fg}|${l.bg}|${l.font}|${aspect}`;
    if (this.slots.has(key)) return this.slots.get(key)!;
    const lines = l.text.split('\n'), k = this.S / 2048, S = this.S;
    let h = Math.min(256, 72 * lines.length) * k, w = h * aspect;
    if (w > 768 * k) { w = 768 * k; h = Math.max(16, w / aspect); }
    w = Math.round(w); h = Math.round(h);
    if (this.x + w + 8 > S) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h + 8 > S) { this.slots.set(key, null); console.warn('[dressing] label atlas full'); return null; }
    const g = this.sheet?.scratch(w + 8, h + 8) ?? this.g, X = this.sheet ? 4 : this.x + 4, Y = this.sheet ? 4 : this.y + 4, lh = h / lines.length;
    g.fillStyle = css(l.bg ?? l.fg); g.globalAlpha = l.bg === undefined ? 0.01 : 1; g.fillRect(X - 3, Y - 3, w + 6, h + 6); g.globalAlpha = 1;
    g.fillStyle = css(l.fg); g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = lh * 0.74;
    const set = () => (g.font = FONT[l.font ?? 'sans'].replace('{s}', `${Math.floor(fs)}`));
    set();
    const widest = Math.max(...lines.map((t) => g.measureText(t).width));
    if (widest > w * 0.94) { fs *= (w * 0.94) / widest; set(); }
    lines.forEach((t, i) => g.fillText(t, X + w / 2, Y + lh * (i + 0.54)));
    const x = this.x + 4, y = this.y + 4, r = [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S];
    if (this.sheet) this.sheet.take(this.x, this.y, w + 8, h + 8, { gain: 1.3 * (l.glow ?? 0) }); else this.tex.needsUpdate = true;
    this.x += w + 8; this.row = Math.max(this.row, h + 8);
    this.slots.set(key, r);
    return r;
  }
}

interface Painted { mat: THREE.Material; tex: THREE.Texture; users: number }

function cards(list: { p: V3[]; uv: number[]; glow: number }[]) {
  const pos: number[] = [], uvs: number[] = [], glow: number[] = [], idx: number[] = [];
  for (const { p, uv: s, glow: gl } of list) {
    const o = pos.length / 3;
    for (const q of p) { pos.push(...q); glow.push(gl); }
    uvs.push(s[0], s[1], s[2], s[1], s[2], s[3], s[0], s[3]); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Look {
  readonly night = uniform(0);
  private mats = new Map<string, THREE.Material>();
  private natural = new Map<string, THREE.Color>();
  private atlas?: Atlas;
  private painted = new Map<string, Painted>();
  private tex?: THREE.Texture;
  private ctx: Ctx;
  private pictured = sharedPictures((t, cutout) => {
    const grain = texture((this.tex ??= noise()), uv().mul(3));
    return { color: cutout ? t : t.rgb.mul(grain.x.mul(0.2).add(grain.z.mul(0.1)).add(0.85)), glow: t.rgb.mul(attribute('glow', 'float')).mul(smoothstep(0.15, 0.75, this.night)) };
  });
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get low() { return this.ctx.config.quality === 'low'; }

  get(key: string): THREE.Material {
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = this.make(key)));
    return m;
  }
  private make(key: string): THREE.Material {
    const lib = this.ctx.services.materials;
    if (!key.startsWith('@')) {
      if (!lib) return new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8 });
      this.natural.set(key, lib.info(key).color.clone());
      return lib.get(key, { color: 0xffffff, vertexColors: true });
    }
    if (key === FLORA) { const f = floraMaterial(sharedAtlas(this.ctx.assets)!); f.name = `dressing${key}`; f.userData.shared = true; return f; }
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = `dressing${key}`; m.userData.shared = true;
    const lit = smoothstep(0.15, 0.75, this.night);
    if (key === '@label') {
      const t = texture((this.atlas ??= new Atlas(this.low ? 1024 : 2048)).tex, uv());
      m.roughness = 0.55; m.colorNode = t; m.alphaTest = 0.4;
      m.emissiveNode = t.rgb.mul(attribute('glow', 'float')).mul(lit.mul(1.2).add(0.1));
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
      return m;
    }
    const col = attribute('color', 'vec3'), srf = attribute('srf', 'vec3'), tex = (this.tex ??= noise());
    const broad = texture(tex, uv().mul(0.31)), fine = texture(tex, uv().mul(vec2(1.7, 1.7)));
    if (key === '@glass') {
      m.transparent = true; m.depthWrite = false; m.roughness = 0.06; m.metalness = 0.6; m.side = THREE.DoubleSide;
      const graze = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(4);
      m.colorNode = col; m.opacityNode = mix(float(0.3), float(0.8), graze);
      return m;
    }
    if (key === '@spray') {
      const t = texture(foliageSheet(this.low ? 256 : 512, seeded('foliage')), uv());
      m.colorNode = col.mul(t.x.mul(1.15)).clamp(0, 1); m.opacityNode = t.a; m.alphaTest = 0.4; m.roughness = 0.7;
      m.emissiveNode = col.mul(t.x).mul(float(1).sub(lit).mul(0.08));
      return m;
    }
    const worn = broad.x.sub(0.5).mul(0.2).add(fine.y.sub(0.5).mul(0.06)).add(fine.z.sub(0.5).mul(0.08)).add(1);
    m.colorNode = col.mul(worn).clamp(0, 1);
    m.roughnessNode = srf.x.add(broad.x.sub(0.5).mul(0.25)).add(fine.y.sub(0.5).mul(0.12)).clamp(0.05, 1);
    m.metalnessNode = srf.y;
    const always = step(9.99, srf.z);
    m.emissiveNode = col.mul(srf.z.sub(always.mul(10))).mul(mix(lit, float(1), always));
    if (key === '@decal') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
    if (key === '@solid' && !this.low) {
      const info = lib?.info('paint'), n = lib?.get('paint').normalMap;
      if (n && info) m.normalNode = normalMap(texture(n, uv().div(vec2(info.tileSize[0], info.tileSize[1]))), vec2(0.5, 0.5));
    }
    return m;
  }

  private geometry(key: string, b: Buf) {
    this.get(key);
    const nat = this.natural.get(key) ?? new THREE.Color(0.5, 0.5, 0.5), col = new Float32Array(b.col);
    for (let i = 0; i < col.length; i += 3) if (col[i] < 0) { const k = col[i + 1]; col[i] = Math.min(1, nat.r * k); col[i + 1] = Math.min(1, nat.g * k); col[i + 2] = Math.min(1, nat.b * k); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (key.startsWith('@') && key !== '@glass' && key !== '@spray') g.setAttribute('srf', new THREE.Float32BufferAttribute(b.srf, 3));
    g.setIndex(b.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }

  private paint(p: Picture): Painted {
    const have = this.painted.get(p.id);
    if (have) { have.users++; return have; }
    const cap = this.low ? 256 : this.ctx.config.quality === 'medium' ? 1024 : 2048, f = Math.min(1, cap / Math.max(p.w, p.h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(p.w * f)); c.height = Math.max(1, Math.round(p.h * f));
    const g = c.getContext('2d')!; g.scale(c.width / p.w, c.height / p.h);
    p.paint(g, p.w, p.h);
    const tex = spare(new THREE.CanvasTexture(c), this.ctx.renderer); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.low ? 2 : 8;
    const mat = this.pictured(tex, !!p.cutout, { roughness: p.rough ?? 0.7, side: THREE.DoubleSide });
    if (p.cutout) mat.alphaTest = 0.5;
    if (!p.cutout) { mat.side = THREE.FrontSide; mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; }
    const e = { mat, tex, users: 1 }; this.painted.set(p.id, e);
    return e;
  }

  private fold(k: Kit) {
    const lib = this.ctx.services.materials;
    for (const [key, b] of [...k.bufs]) {
      if (key.startsWith('@')) continue;
      k.bufs.delete(key);
      let to = k.bufs.get('@solid');
      if (!to) k.bufs.set('@solid', (to = new Buf()));
      const nat = lib?.info(key).color, o = to.pos.length / 3;
      for (let i = 0; i < b.pos.length; i++) { to.pos.push(b.pos[i]); to.nor.push(b.nor[i]); }
      for (const u of b.uv) to.uv.push(u);
      for (let i = 0; i < b.col.length; i += 3) {
        if (b.col[i] < 0) { const f = b.col[i + 1]; to.col.push(Math.min(1, (nat?.r ?? 0.5) * f), Math.min(1, (nat?.g ?? 0.5) * f), Math.min(1, (nat?.b ?? 0.5) * f)); }
        else to.col.push(b.col[i], b.col[i + 1], b.col[i + 2]);
        to.srf.push(0.85, 0, 0);
      }
      for (const i of b.idx) to.idx.push(o + i);
    }
  }

  meshes(k: Kit, into: THREE.Object3D): (() => void)[] {
    const drop: (() => void)[] = [];
    const card = (g: THREE.BufferGeometry, mat: THREE.Material, name: string) => { const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.name = name; into.add(m); };
    if (!k.near) this.fold(k);
    for (const [key, b] of k.bufs) {
      if (!b.idx.length) continue;
      const m = new THREE.Mesh(this.geometry(key, b), this.get(key));
      m.name = key; m.matrixAutoUpdate = false; m.receiveShadow = true;
      m.castShadow = key !== '@glass' && key !== '@decal' && key !== FLORA && k.near;
      into.add(m);
    }
    const by = new Map<string, Kit['pictures']>();
    for (const q of k.pictures) { const l = by.get(q.spec.id); if (l) l.push(q); else by.set(q.spec.id, [q]); }
    for (const [id, l] of by) {
      let e: Painted;
      try { e = this.paint(l[0].spec); } catch (err) { console.warn(`[dressing] picture ${id} failed`, err); continue; }
      card(cards(l.map((q) => ({ p: q.p, uv: q.crop ?? [0, 0, 1, 1], glow: q.spec.glow ?? 0 }))), e.mat, id);
      drop.push(() => { if (--e.users > 0) return; e.mat.dispose(); e.tex.dispose(); this.painted.delete(id); });
    }
    if (k.labels.length) {
      const mat = this.get('@label');
      const list = k.labels.flatMap((l) => { const s = this.atlas!.slot(l.spec, l.aspect); return s ? [{ p: l.p, uv: s, glow: l.spec.glow ?? 0 }] : []; });
      if (list.length) card(cards(list), mat, '@label');
    }
    return drop;
  }
}
