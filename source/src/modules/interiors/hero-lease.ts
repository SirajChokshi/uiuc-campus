
import type { AssetEntry, Assets } from '../../core/assets.ts';

const counts = new WeakMap<object, Map<string, number>>();

export const fileOf = (e: Pick<AssetEntry, 'path' | 'lods'> | undefined, lod: number) => e && (e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path);

export function lease(library: Pick<Assets, 'release'>, file: string, free: () => unknown): () => void {
  let c = counts.get(library);
  if (!c) counts.set(library, (c = new Map()));
  const all = c;
  all.set(file, (all.get(file) ?? 0) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    drop(all, file, free);
  };
}

function drop(all: Map<string, number>, file: string, free: () => unknown) {
  const n = (all.get(file) ?? 1) - 1;
  if (n > 0) all.set(file, n); else { all.delete(file); void free(); }
}

export class Leases {
  private list: [string, number, string][] = [];
  private library: Pick<Assets, 'get' | 'release'>; private via: Pick<Assets, 'release'>; private own: string | undefined;
  constructor(library: Pick<Assets, 'get' | 'release'>, via: Pick<Assets, 'release'> = library, own?: string) { this.library = library; this.via = via; this.own = own; }

  private get all() {
    let c = counts.get(this.library);
    if (!c) counts.set(this.library, (c = new Map()));
    return c;
  }
  some(f: (h: [string, number]) => boolean) { return this.list.some(([id, l]) => f([id, l])); }
  push([id, l]: [string, number]) {
    if (id === this.own) return;
    const file = fileOf(this.library.get(id), l) ?? id, all = this.all;
    if (this.list.some((h) => h[2] === file)) return;
    all.set(file, (all.get(file) ?? 0) + 1);
    this.list.push([id, l, file]);
  }
  free() { for (const [id, l, file] of this.list.splice(0)) drop(this.all, file, () => this.via.release(id, l)); }
}
