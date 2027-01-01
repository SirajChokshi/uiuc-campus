import * as THREE from 'three/webgpu';
import { labelSlot } from './blur/props-labels.ts';
import { CanvasAtlas, type AtlasSlot } from '../../core/canvas-atlas.ts';
import type { SignQuad } from './build-props.ts';
import type { MeshData } from './mesh.ts';
import { civicFaceSize, drawCivicFace } from './realism/civic-signs.ts';
import { sheetAtlas, sheetQuads } from './rendering/sheeting.ts';
import { push } from './util.ts';
import type { Free } from '../../core/vacancy.ts';
import type { LabelHosts } from './popin/label-hosts.ts';

const SIZE = 2048;
const held = new WeakMap<object, AtlasSlot[]>();

const ABBR: [RegExp, string][] = [[/^North /, 'N '], [/^South /, 'S '], [/^East /, 'E '], [/^West /, 'W '], [/ Street\b/, ' St'], [/ Avenue\b/, ' Ave'], [/ Drive\b/, ' Dr'], [/ Road\b/, ' Rd'], [/ Boulevard\b/, ' Blvd'], [/ Court\b/, ' Ct'], [/ Lane\b/, ' Ln'], [/ Parkway\b/, ' Pkwy'], [/ Place\b/, ' Pl']];
export const shortName = (s: string) => ABBR.reduce((a, [r, b]) => a.replace(r, b), s);

export class SignAtlas {
  readonly faces: CanvasAtlas;
  readonly tex: THREE.Texture;
  mat: THREE.MeshStandardNodeMaterial;
  private g!: CanvasRenderingContext2D;

  constructor(renderer?: THREE.WebGPURenderer) {
    this.faces = new CanvasAtlas(renderer, { width: SIZE, height: SIZE, anisotropy: 4, name: 'world.signs', pack: { covered: true } });
    this.tex = this.faces.texture;
    this.mat = new THREE.MeshStandardNodeMaterial({ map: this.tex, alphaTest: 0.5, roughness: 0.5 });
    this.mat.userData.atlasStats = this.faces.stats;
    sheetAtlas(this.mat);
  }

  private slot(key: string): AtlasSlot | null {
    const [tag, arg = ''] = [key.split(':')[0], key.slice(key.indexOf(':') + 1)];
    const tall = /^plate(\d+)$/.exec(tag), kind = tall ? 'plate' : tag;
    const [w, h] = civicFaceSize(kind) ?? (kind === 'name' || kind === 'blade' ? [384, kind === 'blade' ? 96 : 64] : kind === 'plate' ? [344, tall ? Number(tall[1]) : 200] : kind === 'oneway' ? [192, 64] : kind === 'speed' ? [96, 128] : kind === 'emergency' ? [48, 160] : [128, 128]);
    return labelSlot(this.faces, key, kind, w, h, (g) => { this.g = g; this.draw(kind, arg, w, h); });
  }

  release(used: MeshData | THREE.BufferGeometry) {
    for (const s of held.get(used) ?? []) this.faces.release(s);
    held.delete(used);
  }

  private text(t: string, x: number, y: number, size: number, maxW: number, color = '#fff') {
    const g = this.g;
    g.font = `bold ${size}px "Arial Narrow", Arial, Helvetica, sans-serif`;
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, x, y, maxW);
  }
  private poly(pts: number[][], fill: string) { const g = this.g; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); }

  private draw(kind: string, arg: string, w: number, h: number) {
    if (drawCivicFace(this.g, kind, arg, w, h, shortName)) return;
    const g = this.g, c = w / 2, m = h / 2;
    const oct = (r: number) => Array.from({ length: 8 }, (_, i) => [c + Math.cos((i + 0.5) * 0.7854) * r, m + Math.sin((i + 0.5) * 0.7854) * r]);
    switch (kind) {
      case 'blade': {
        const ink = arg.slice(7, 14);
        g.fillStyle = arg.slice(0, 7); g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 8); g.stroke();
        this.text(shortName(arg.slice(14)), c, m + 3, 62, w - 36, ink); break;
      }
      case 'plate': {
        const ink = arg.slice(7, 14), words = arg.slice(14).replace(/^University of Illinois /, '').split(' ');
        const k = h / 200;
        g.fillStyle = arg.slice(0, 7); g.fillRect(0, 0, w, h); g.fillStyle = '#e84a27'; g.fillRect(20, 22 * k, w - 40, 10 * k);
        const lines = [''];
        for (const q of words) { const l = lines[lines.length - 1]; if (l && (l + q).length > Math.max(16, 16 / k)) lines.push(q); else lines[lines.length - 1] = l ? `${l} ${q}` : q; }
        const step = Math.min(48 * k, (140 * k) / lines.length);
        lines.forEach((l, i) => this.text(l, c, 112 * k + (i - (lines.length - 1) / 2) * step, Math.min(40 * k, step), w - 40, ink));
        break;
      }
      case 'name':
        g.fillStyle = '#0b6b3f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
        this.text(shortName(arg), c, m + 2, 42, w - 24); break;
      case 'stop': this.poly(oct(68), '#fff'); this.poly(oct(63), '#c0141c'); this.text('STOP', c, m + 2, 42, 100); break;
      case 'yield': this.poly([[0, 0], [w, 0], [c, h]], '#c0141c'); this.poly([[28, 16], [w - 28, 16], [c, h - 34]], '#fff'); this.text('YIELD', c, 36, 16, 50, '#c0141c'); break;
      case 'speed':
        g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
        this.text('SPEED', c, 26, 20, 78, '#111'); this.text('LIMIT', c, 48, 20, 78, '#111'); this.text(arg, c, 90, 50, 78, '#111'); break;
      case 'oneway':
        g.fillStyle = '#111'; g.fillRect(0, 0, w, h);
        this.poly([[12, 16], [140, 16], [140, 4], [184, 32], [140, 60], [140, 48], [12, 48]], '#fff'); this.text('ONE WAY', 80, 33, 24, 120, '#111'); break;
      case 'ped':
        this.poly([[c, 0], [w, m], [c, h], [0, m]], '#111'); this.poly([[c, 5], [w - 5, m], [c, h - 5], [5, m]], '#c8e020');
        g.fillStyle = g.strokeStyle = '#111'; g.lineWidth = 8; g.lineCap = 'round';
        g.beginPath(); g.arc(c + 2, 40, 7, 0, 7); g.fill();
        g.beginPath(); g.moveTo(c, 52); g.lineTo(c - 2, 70); g.lineTo(c - 14, 90); g.moveTo(c - 2, 70); g.lineTo(c + 12, 90); g.moveTo(c - 14, 66); g.lineTo(c, 56); g.lineTo(c + 14, 64); g.stroke(); break;
      case 'emergency':
        g.fillStyle = '#1d3f8a'; g.fillRect(0, 0, w, h); g.translate(c, m); g.rotate(-Math.PI / 2); this.text('EMERGENCY', 0, 0, 26, h - 10); break;
    }
  }

  data(quads: SignQuad[]): MeshData | null {
    const m = this.mesh(quads);
    if (!m) return null;
    const g = m.geometry, f = (k: string) => g.attributes[k].array as Float32Array, pos = f('position'), n = f('normal');
    const d: MeshData = { pos, nor: Int8Array.from(n, (v) => Math.round(v * 127)), uv: f('uv'), col: g.attributes.wcol.array as Uint8Array, idx: Uint32Array.from(g.index!.array) };
    held.set(d, held.get(g)!);
    return d;
  }

  mesh(quads: SignQuad[]): THREE.Mesh | null {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], slots: AtlasSlot[] = [], keys: string[] = [];
    for (const q of quads) {
      const s = this.slot(q.key);
      if (!s) continue;
      slots.push(s); keys.push(q.key);
      const i = pos.length / 3, [u0, v0, u1, v1] = s.uv(1);
      pos.push(...q.c); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    this.faces.flush();
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sheetQuads(g, keys);
    g.setIndex(idx); g.computeVertexNormals();
    held.set(g, slots);
    return new THREE.Mesh(g, this.mat);
  }
}

export class Labels {
  private cells = new Map<number, SignQuad[]>();
  private obj: THREE.Mesh | null = null;
  private last = { x: 1e9, z: 1e9 };
  private atlas: SignAtlas; private scene: THREE.Scene;
  private hosts?: LabelHosts;
  constructor(atlas: SignAtlas, scene: THREE.Scene, quads: SignQuad[], hosts?: LabelHosts) {
    this.atlas = atlas; this.scene = scene; this.hosts = hosts;
    for (const q of quads) push(this.cells, this.key(Math.floor(q.c[0] / 64), Math.floor(q.c[2] / 64)), q);
  }
  private gone = new Set<SignQuad>();
  hide(quads: SignQuad[], gone: boolean) {
    for (const q of quads) if (gone) this.gone.add(q); else this.gone.delete(q);
    if (quads.length) this.last = { x: 1e9, z: 1e9 };
  }
  add(quads: SignQuad[]) { for (const q of quads) push(this.cells, this.key(Math.floor(q.c[0] / 64), Math.floor(q.c[2] / 64)), q); this.last.x = 1e9; }
  private free: Free | null = null;
  vacate(v: Free | null) { this.free = v; this.last.x = 1e9; }
  private key(i: number, j: number) { return i * 4096 + j; }
  update(x: number, z: number, r = 130) {
    if (!this.cells.size || (Math.hypot(x - this.last.x, z - this.last.z) < 20 && !this.hosts?.changed(x, z))) return;
    this.last = { x, z }; this.hosts?.begin(x, z);
    const near: SignQuad[] = [];
    for (let i = Math.floor((x - r) / 64); i <= Math.floor((x + r) / 64); i++) for (let j = Math.floor((z - r) / 64); j <= Math.floor((z + r) / 64); j++)
      for (const q of this.cells.get(this.key(i, j)) ?? []) if (!this.free?.has(q.c[0], q.c[1], q.c[2]) && Math.hypot(q.c[0] - x, q.c[2] - z) < r && !this.gone.has(q) && (this.hosts?.shows(q) ?? true)) near.push(q);
    const old = this.obj;
    this.obj = near.length ? this.atlas.mesh(near) : null;
    if (old) { this.atlas.release(old.geometry); old.removeFromParent(); old.geometry.dispose(); old.dispose(); }
    if (this.obj) { this.obj.name = 'world.labels'; this.scene.add(this.obj); }
  }
}
