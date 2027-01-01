
import type * as THREE from 'three/webgpu';
import type { Mip } from '../../../core/bc7.ts';
import type { Cover, PictureJob } from '../../../core/blocks-pixels.ts';
import { canPool } from '../../../core/hillclimb/walkin-read-pool.ts';
import { watchingImages } from '../../../core/kept-images.ts';
import type { LateImage } from '../../../core/late-image.ts';
import { isResting, lateImage, restImages, sharedEntry, type Rests } from '../../../core/shared-images.ts';

export type Model = { scene: THREE.Object3D; parser?: { associations?: Map<unknown, unknown> } };
type Entry = NonNullable<ReturnType<typeof sharedEntry>>;
export type FileJob = Omit<PictureJob, 'picture'> & { file: LateImage };

export const restsFor = (able: boolean, watching = able && watchingImages() && canPool()): Rests | undefined => (able && watching ? 'late' : undefined);

export const undecoded = (t: THREE.Texture): LateImage | undefined => lateImage(t.source);

export function standFor(file: LateImage | undefined): ImageBitmap | undefined {
  return file && ({ width: file.width, height: file.height, close() {} } as ImageBitmap);
}

export const stillUndecoded = (src: { data: unknown }, e: Entry | undefined, file: LateImage) => !!e && e.file === file && !!e.idle && !e.waking && src.data === e.idle;

export function settleUndecoded(e: Entry) { e.idle = null; e.file = undefined; }

const edge = (n: number) => Math.max(4, Math.round(n / 4) * 4);
export const blocksOf = (file: LateImage, srgb: boolean, cover: Cover, encode: (j: FileJob) => Promise<Mip[] | null>) =>
  encode({ file, width: edge(file.width), height: edge(file.height), flip: false, srgb, grow: true, cover, premultiply: false });

function sourcesOf(g: Model) {
  const out = new Set<object>(), seen = new Set<object>();
  const add = (t: unknown) => { const s = (t as THREE.Texture | null)?.isTexture ? (t as THREE.Texture).source : undefined; if (s && sharedEntry(s)) out.add(s); };
  const mat = (m: THREE.Material | undefined) => { if (!m || seen.has(m)) return; seen.add(m); for (const v of Object.values(m)) add(v); };
  g.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (Array.isArray(m)) m.forEach(mat); else mat(m); });
  g.parser?.associations?.forEach((_, x) => add(x));
  return out;
}

export class Undecoded {
  private models = new Map<Model, Set<object>>();
  held: ReadonlySet<object> = new Set();

  add(g: Model) {
    const all = sourcesOf(g);
    if (all.size) this.models.set(g, all);
  }

  begin(waits: (source: object) => boolean) {
    this.wake((s) => this.held.has(s) || waits(s)).catch(() => {});
  }

  async finish() {
    await this.wake(() => false);
    for (const all of this.models.values()) for (const s of all) { const e = sharedEntry(s); if (e && !e.idle) e.file = undefined; }
    this.models.clear(); this.held = new Set();
  }

  private async wake(waits: (source: object) => boolean) {
    const all: Promise<void>[] = [];
    for (const [g, sources] of this.models) {
      const keep: object[] = [];
      let any = false;
      for (const s of sources) {
        if (!sharedEntry(s)?.again) continue;
        if (isResting(s)) { if (waits(s)) continue; any = true; }
        keep.push(s);
      }
      if (any) all.push(restImages(g, keep));
    }
    await Promise.all(all);
  }
}
