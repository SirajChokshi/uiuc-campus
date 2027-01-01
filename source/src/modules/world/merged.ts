import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Layers, layerPixels } from './realism/proprender-layers.ts';
import { BULBS, PAINTS, Soup, arrayTexture as baked, readPixels, type Inst, type Piece, type Shape } from './bake.ts';
import { sheetMerged } from './rendering/sheeting.ts';
import { KeptSoup } from './kept-soup.ts';
import { SharedLayers } from './popin/props-layers.ts';
import { glows, quenched } from './douse.ts';
import { Signals, type Controller } from './signals.ts';
import type { Beacon } from './props.ts';

type N = any;
const T = TSL as N;
type Mat = THREE.MeshStandardMaterial;
let opening: Layers[] | null = null;
const arrayTexture = (layers: Uint8ClampedArray[], w: number) => opening?.shift()?.tex ?? baked(layers, w);
const opener = <T,>() => Object.assign([{ mat: new THREE.MeshStandardMaterial(), aux: [0, 0, 0, 0] }], { map: () => [] }) as unknown as T[];

const layerOf = (v: N) => T.int(T.floor(T.varying(v).add(0.5)));

export class FarProps {
  private layers: { mat: Mat; aux: Piece['aux'] }[] = [];
  private of = new Map<Mat, Piece['aux']>();
  night: N = T.uniform(0);
  private soup: Soup | null = null;
  private group: THREE.Object3D;
  constructor(group: THREE.Object3D) { this.group = group; }

  piece(s: Shape, mat: Mat, glow: number): Piece | null {
    if (this.soup || mat.transparent || mat.vertexColors || !mat.color || (mat.map && (mat.map.channel || (mat.map.image as { data?: unknown }).data))) return null;
    let aux = this.of.get(mat);
    if (!aux) {
      if (this.layers.length >= 200) return null;
      aux = [this.layers.length, 0.7, 0, glow];
      this.layers.push({ mat, aux }); this.of.set(mat, aux);
    }
    return { ...s, aux };
  }
  seal(scale: number) {
    if (!this.layers.length) return;
    const n = scale > 1.1 ? 256 : 128, px = n * n * 4;
    const data = this.layers.map(({ mat, aux }) => {
      const d = readPixels(mat.map, n) ?? new Uint8ClampedArray(px).fill(255);
      const col = mat.color.clone().convertLinearToSRGB(), tint = mat.color.r * mat.color.g * mat.color.b < 0.98;
      const orm = readPixels(mat.roughnessMap, 32);
      let r = mat.roughness, m = mat.metalness;
      if (orm) {
        let sr = 0, sm = 0;
        for (let i = 0; i < orm.length; i += 4) { sr += orm[i + 1]; sm += orm[i + 2]; }
        r *= sr / (1024 * 255); m = mat.metalnessMap ? m * (sm / (1024 * 255)) : m;
      }
      aux[1] = r; aux[2] = m;
      const cut = mat.alphaTest > 0;
      for (let i = 0; i < px; i += 4) {
        if (tint) { d[i] *= col.r; d[i + 1] *= col.g; d[i + 2] *= col.b; }
        if (!cut) d[i + 3] = 255;
      }
      return d;
    });
    const aux = T.attribute('aux', 'vec4'), tex = T.texture(arrayTexture(data, n), T.uv()).depth(layerOf(aux.x));
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
    m.name = 'world.farprops';
    const code = T.floor(T.varying(aux.w).add(0.5)), bulb = T.floor(code.div(16)), rest = code.sub(bulb.mul(16)), paint = T.floor(rest.div(4)), g = rest.sub(paint.mul(4));
    const pick = (list: number[][], i: N) => list.slice(1).reduce((v: N, c, k) => T.mix(v, T.vec3(...c), T.step(k + 0.5, i)), T.vec3(...list[0]));
    m.colorNode = tex.rgb.mul(pick(PAINTS, paint)); m.opacityNode = tex.a; m.roughnessNode = aux.y; m.metalnessNode = aux.z;
    const lit = T.step(0.5, g).mul(T.mix(this.night, this.night.add(1), T.step(1.5, g)));
    m.emissiveNode = T.mix(tex.rgb, pick(BULBS, bulb), T.step(0.5, bulb)).mul(lit).mul(4);
    sheetMerged(m);
    this.layers = [];
    this.soup = new Soup('world.farprops', m);
    this.group.add(this.soup.mesh);
  }
  live?: Layers;
  private shared?: SharedLayers;
  private before: unknown[] = [];
  private steady?: KeptSoup;
  open(scale: number) {
    const big = scale > 1.1, live = (this.live = new Layers(big ? 128 : 200, big ? 256 : 128)), shared = (this.shared = new SharedLayers(live));
    opening = [live]; this.layers = opener();
    try { this.seal(scale); } finally { opening = null; }
    this.piece = (s, mat, glow) => {
      if (mat.transparent || mat.vertexColors || !mat.color || (mat.map && (mat.map.channel || (mat.map.image as { data?: unknown }).data))) return null;
      let aux = this.of.get(mat);
      if (!aux) {
        aux = [0, 0.7, 0, glow];
        aux[0] = shared.take(layerPixels(mat, aux, live.tex.image.width));
        if (aux[0] < 0) return null;
        this.of.set(mat, aux);
      }
      return { ...s, aux };
    };
  }
  drop(mat: Mat) {
    const a = this.of.get(mat);
    if (a && this.live) { this.shared!.give(a[0]); this.of.delete(mat); this.before = []; }
  }
  alone(pieces: Piece[], paint = 0): THREE.Mesh {
    const soup = new Soup('world.loose', this.soup!.mesh.material as THREE.Material), box = new THREE.Box3(), o: Inst = { x: 0, y: 0, z: 0, c: 1, s: 0, sx: 1, sy: 1, paint: paint || undefined };
    soup.reset(pieces.reduce((n, p) => n + p.pos.length / 3, 0), pieces.reduce((n, p) => n + p.idx.length, 0));
    for (const p of pieces) { soup.add(quenched(p), glows(p) ? { ...o, paint: 0 } : o); box.union(new THREE.Box3().setFromArray(p.pos)); }
    soup.commit();
    const g = soup.mesh.geometry;
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    soup.mesh.frustumCulled = true;
    return soup.mesh;
  }
  fill(list: { pieces: Piece[]; list: Inst[] }[]) {
    if (!this.soup) return;
    if (this.live) {
      const now = list.flatMap((b) => [b.pieces, ...b.list]);
      if (now.length === this.before.length && now.every((o, i) => o === this.before[i])) return;
      this.before = now;
    }
    (this.steady ??= new KeptSoup(this.soup)).fill(list);
  }
}

const STATES = ['red', 'yellow', 'green', 'walk', 'stop', 'rrfb_l', 'rrfb_r'];
export type Live = { c: Controller; phase: number } | Beacon | {   flash: string; hz: number };

export class Lamps {
  private layers: { a: Uint8ClampedArray; b: Uint8ClampedArray }[] = [];
  private soup: Soup | null = null;
  private spans: { from: number; to: number; state: number; of: Live }[] = [];
  private power = 4;
  private live?: [Layers, Layers];
  private glow: N = T.uniform(4);

  open(group: THREE.Object3D) {
    this.live = [new Layers(64), new Layers(64)];
    opening = [...this.live]; this.layers = opener();
    try { this.seal(group); } finally { opening = null; this.layers = []; }
  }
  drop(p: Piece) { for (const l of this.live ?? []) l.give(p.aux[0]); }

  piece(s: Shape, mat: Mat, power?: number): Piece | null {
    const state = STATES.indexOf(mat.name.replace('signal_', ''));
    if (state < 0) return null;
    if (power) this.power = power;
    const n = 128, a = readPixels(mat.map, n) ?? new Uint8ClampedArray(n * n * 4).fill(60);
    const b = readPixels(mat.emissiveMap, n) ?? Uint8ClampedArray.from(a);
    if (this.live) {
      const i = this.live[0].take(a); this.live[1].take(b);
      this.glow.value = this.power;
      return i < 0 ? null : { ...s, aux: [i, 0, state, 0] };
    }
    this.layers.push({ a, b });
    return { ...s, aux: [this.layers.length - 1, 0, state, 0] };
  }
  seal(group: THREE.Object3D) {
    if (!this.layers.length) return;
    const aux = T.attribute('aux', 'vec4'), l = layerOf(aux.x);
    const a = T.texture(arrayTexture(this.layers.map((q) => q.a), 128), T.uv()).depth(l), b = T.texture(arrayTexture(this.layers.map((q) => q.b), 128), T.uv()).depth(l);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
    m.name = 'world.signal_lamps'; m.userData.weather = false;
    m.colorNode = a.rgb; m.emissiveNode = b.rgb.mul(aux.y).mul(this.live ? this.glow : this.power);
    this.soup = new Soup('world.signal_lamps', m);
    group.add(this.soup.mesh);
  }
  fill(list: { pieces: Piece[]; o: Inst; of: Live }[], t: number) {
    if (!this.soup) return;
    let nv = 0, ni = 0;
    for (const q of list) for (const p of q.pieces) { nv += p.pos.length / 3; ni += p.idx.length; }
    this.soup.reset(nv, ni); this.spans = [];
    for (const q of list) for (const p of q.pieces) {
      const from = this.soup.nv;
      this.soup.add(p, q.o);
      this.spans.push({ from, to: this.soup.nv, state: p.aux[2], of: q.of });
    }
    for (const s of this.spans) this.soup.aux[s.from * 4 + 1] = -1;
    this.update(t, false);
    this.soup.commit();
  }
  update(t: number, flush = true) {
    if (!this.soup) return;
    const A = this.soup.aux, blink = Math.floor(t * 1.5) % 2 === 0;
    let dirty = false;
    for (const s of this.spans) {
      if (s.to === s.from) continue;
      let on: boolean;
      if ('flash' in s.of) on = STATES[s.state] === s.of.flash && Math.floor(t * 2 * s.of.hz) % 2 === 0;
      else if ('until' in s.of) on = t < s.of.until && (Math.floor(t * 2.5) + s.state) % 2 === 0;
      else if (s.state < 3) on = Signals.light(s.of.c, s.of.phase, t) === STATES[s.state];
      else { const w = Signals.walk(s.of.c, s.of.phase, t); on = s.state === 3 ? w === 'walk' : w === 'stop' || (w === 'flash' && blink); }
      const v = on ? 1 : 0;
      if (A[s.from * 4 + 1] === v) continue;
      for (let i = s.from; i < s.to; i++) A[i * 4 + 1] = v;
      dirty = true;
    }
    if (dirty && flush) this.soup.flushAux();
  }
}
