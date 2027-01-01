
import * as THREE from 'three/webgpu';
import type { LateStages, Offer, OfferKind } from '../../../core/seamless/burst-stages.ts';
import { sharedEntry } from '../../../core/shared-images.ts';
import type { Codec, Mip } from '../../heroes/blocks.ts';
import type { Encoder, Job } from '../blocks.ts';

type Any = any;

const SLOTS: Record<string, OfferKind> = { baseColorTexture: 'colour', emissiveTexture: 'colour', normalTexture: 'normal', metallicRoughnessTexture: 'data', occlusionTexture: 'data' };
const WEIGHT: Record<OfferKind, number> = { colour: 4, normal: 1.5, data: 1 };

export function candidates(g: Any) {
  const seen = new Map<number, number>();
  const source = (i: number): number | undefined => { const t = g.textures?.[i]; return t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.EXT_texture_avif?.source ?? t?.source; };
  const scan = (o: Any, slot: string, m: Any) => {
    if (!o || typeof o !== 'object') return;
    if (slot.endsWith('Texture') && typeof o.index === 'number') {
      const i = source(o.index);
      if (i === undefined) return;
      const kind = SLOTS[slot], clear = slot === 'baseColorTexture' && m.alphaMode && m.alphaMode !== 'OPAQUE';
      const tag = !kind || clear ? 0 : kind === 'colour' ? 1 : 2, was = seen.get(i);
      seen.set(i, was === undefined || was === tag ? tag : 0);
      return;
    }
    for (const k in o) if (k !== 'extras') scan(o[k], k, m);
  };
  for (const m of g.materials ?? []) scan(m, '', m);
  for (const [i, tag] of seen) if (!tag) seen.delete(i);
  return seen;
}

export const crewFor = (cores: number) => Math.max(1, Math.min(6, Math.floor((cores * 5) / 8)));

type Spec = Omit<Job, 'id'>;
interface Early { spec: Spec; rank: number; done: Promise<Mip[] | null>; end: (m: Mip[] | null) => void; begun: boolean }

const same = (a: Spec, b: Spec) => a.width === b.width && a.height === b.height && a.codec === b.codec && a.srgb === b.srgb;

export class EarlyCopies implements LateStages {
  private encode: Encoder; private crew: number; private when: () => boolean; private inside: () => boolean;
  private all = new Map<object, Early>();
  private line: Early[] = [];
  private busy = 0; private over = false;
  arrived = false;

  constructor(encode: Encoder, crew: number, when: () => boolean, inside: () => boolean = () => true) { this.encode = encode; this.crew = crew; this.when = when; this.inside = inside; }

  on() { return !this.over && this.when(); }
  indoors() { this.inside = () => true; this.arrived = true; }
  candidates(json: unknown) { return candidates(json); }

  offer({ key, blob, kind, width, height, inner }: Offer) {
    if (this.over || this.all.has(key)) return;
    const codec: Codec = kind === 'normal' ? 'bc5' : 'bc1';
    let end!: Early['end'];
    const done = new Promise<Mip[] | null>((r) => { end = r; });
    const e: Early = { spec: { blob, width: width & ~3, height: height & ~3, codec, srgb: kind === 'colour' }, rank: WEIGHT[kind] * Math.sqrt(width * height) * (inner === this.inside() ? 3 : 1), done, end, begun: false };
    this.all.set(key, e); this.line.push(e);
    this.pump();
  }

  protected room() { return this.crew; }

  private pump() {
    while (!this.over && this.busy < this.room() && this.line.length) {
      let at = 0;
      for (let i = 1; i < this.line.length; i++) if (this.line[i].rank > this.line[at].rank) at = i;
      const e = this.line.splice(at, 1)[0];
      e.begun = true; this.busy++;
      this.encode(e.spec).catch(() => null).then((m) => { this.busy--; e.end(m); this.pump(); });
    }
  }

  private of(source: object) { const k = sharedEntry(source); return k ? this.all.get(k) : undefined; }
  started(source: object) { return !!this.of(source)?.begun; }

  handOver(sources: Iterable<object>) {
    const kept = new Set<object>();
    for (const s of sources) { const k = sharedEntry(s); if (k) kept.add(k); }
    for (const [k, e] of this.all) if (!e.begun || !kept.has(k)) { this.all.delete(k); if (!e.begun) e.end(null); }
    this.line = [];
  }

  take(source: object, spec: Spec): Promise<Mip[] | null> {
    const k = sharedEntry(source), e = k && this.all.get(k);
    if (!e || !same(e.spec, spec)) return this.encode(spec);
    this.all.delete(k!);
    return e.done;
  }

  drop() { this.over = true; for (const e of this.line) e.end(null); this.line = []; this.all.clear(); }
}

export function prominence(root: THREE.Object3D, eye: THREE.Vector3, look: THREE.Vector3, parent?: THREE.Object3D) {
  const out = new Map<object, number>(), s = new THREE.Sphere(), d = new THREE.Vector3(), M = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  const outer = !root.parent && parent ? (parent.updateWorldMatrix(true, false), parent.matrixWorld) : null;
  root.traverse((o) => {
    const m = o as THREE.Mesh, g = m.geometry;
    if (!m.isMesh || !g || Array.isArray(m.material) || !m.material) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    s.copy(g.boundingSphere!).applyMatrix4(outer ? M.multiplyMatrices(outer, m.matrixWorld) : m.matrixWorld);
    const far = d.subVectors(s.center, eye).length(), gap = Math.max(0, far - s.radius);
    const facing = far > s.radius ? d.dot(look) / far : 1;
    const size = Math.min(1, s.radius / Math.max(far, 0.5));
    const v = (0.05 + size) / (1 + gap / 4) * (facing > 0.3 ? 1 : 0.35);
    const mat = m.material as unknown as Record<string, THREE.Texture | null>;
    for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
      const t = mat[k];
      if (t?.isTexture && v > (out.get(t.source) ?? 0)) out.set(t.source, v);
    }
  });
  return out;
}

export const weightOf = (kind: OfferKind) => WEIGHT[kind];

export interface Eye { at: THREE.Vector3; look: THREE.Vector3; parent?: THREE.Object3D }
