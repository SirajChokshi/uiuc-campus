
import type { DataHashes } from '../../../core/data-cache.ts';
import { assetUrl } from '../../../core/load.ts';
import { fileBytes } from '../../../core/progress.ts';

declare const __DATA_HASHES__: DataHashes | null | undefined;

export const DIR = 'modules/interiors/inmodels', INDEX = 'index.json', VERSION = 1;
export const shardName = (i: number) => `fit-${i}.bin`;

export type Fitted = [number, number, number, number, number, number];
export interface FitIndex { version: number; stamp: string; files: Record<string, Fitted> }

const LINGER = 15000;

type Get = (file: string) => Promise<ArrayBuffer | null>;

export class FittedTextures {
  private get: Get;
  private stored: (path: string) => number;
  private index?: Promise<Map<string, Fitted> | null>;
  private shards = new Map<number, Promise<ArrayBuffer | null>>();
  private timer?: ReturnType<typeof setTimeout>;
  private linger: number;

  constructor(get: Get, stored: (path: string) => number, linger = LINGER) { this.get = get; this.stored = stored; this.linger = linger; }

  open() {
    return (this.index ??= this.get(`${DIR}/${INDEX}`).then((b) => {
      if (!b) return null;
      const x = JSON.parse(new TextDecoder().decode(b)) as FitIndex;
      return x?.version === VERSION && x.files ? new Map(Object.entries(x.files)) : null;
    }).catch(() => null));
  }

  async find(path: string, edge: number): Promise<ArrayBuffer | null> {
    try {
      const f = (await this.open())?.get(`${edge}|${path}`);
      if (!f) return null;
      const [shard, off, len, was] = f;
      if (!was || this.stored(path) !== was) return null;
      let s = this.shards.get(shard);
      if (!s) this.shards.set(shard, (s = this.get(`${DIR}/${shardName(shard)}`).catch(() => null)));
      this.touch();
      const b = await s;
      return b && off + len <= b.byteLength ? b.slice(off, off + len) : null;
    } catch { return null; }
  }

  private touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.shards.clear(), this.linger);
  }
}

let live: FittedTextures | null | undefined;

export function fittedTextures(): FittedTextures | null {
  if (live !== undefined) return live;
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__;
  return (live = table?.[DIR]?.[INDEX]
    ? new FittedTextures(async (f) => { const r = await fetch(assetUrl(f)); return r.ok ? r.arrayBuffer() : null; }, (p) => fileBytes(p)?.[1] ?? 0)
    : null);
}
