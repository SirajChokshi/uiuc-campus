
import type * as THREE from 'three';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry } from '../../../core/assets.ts';
import type { TexelPlan, Tools } from '../../../core/texel-fit.ts';

export const LEAST = 256 * 256;
const NUDGE = 0.02;

type Fit = Tools['fit'];
interface Def { uri?: string; bufferView?: number }

const prints = new WeakMap<object, string>();
export const printOfSource = (source: object) => prints.get(source);
export const nameSource = (source: object, print: string) => { prints.set(source, print); };

export const ragged = (w: number, h: number) => ((w | h) & 3) !== 0 && w * h >= LEAST;

export function whole(n: number, most = Infinity) {
  const up = Math.ceil(n / 4) * 4, down = Math.floor(n / 4) * 4;
  return Math.max(4, up > most || (down >= 4 && n - down < up - n) ? down : up);
}

export function wholeCap(w: number, h: number, cap: number, fit: Fit) {
  const [a, b] = fit(w, h, cap);
  if ((a === w && b === h) || !ragged(a, b)) return cap;
  const steps = 200;
  for (let i = 1; i <= steps; i++) for (const s of [1, -1]) {
    const c = cap * (1 + (s * i * NUDGE) / steps), [x, y] = fit(w, h, c);
    if ((x !== w || y !== h) && !((x | y) & 3)) return c;
  }
  return cap;
}

async function digest(b: ArrayBuffer) {
  const d = new Uint32Array(await crypto.subtle.digest('SHA-256', b));
  return `${b.byteLength}:${Array.from(d.subarray(0, 4), (n) => n.toString(16)).join('.')}`;
}

const first = (e: AssetEntry) => {
  let f: { level: number; path?: string } | undefined;
  for (const l of e.lods ?? []) if (l.path && (!f || l.level < f.level)) f = l;
  return f?.path ?? e.path;
};

export function naming(inner: (e: AssetEntry, path: string) => TexelPlan | undefined, blocks: () => boolean | null) {
  return (e: AssetEntry, path: string): TexelPlan | undefined => {
    const plan = inner(e, path), align = blocks();
    if (align === null || e.category !== 'vehicles' || path !== first(e) || !globalThis.crypto?.subtle) return plan;
    return (parser: GLTFParser, most: number, tools: Tools) => {
      const base = plan?.(parser, most, tools), caps = base?.caps ?? [];
      const images: Def[] = parser.json.images ?? [];
      let named: Promise<(string | null)[]> | null = null;
      const read = async (d: Def): Promise<ArrayBuffer | null> => {
        if (d.bufferView !== undefined) return (await parser.getDependency('bufferView', d.bufferView)) as ArrayBuffer;
        if (!d.uri || d.uri.startsWith('data:')) return null;
        return (await tools.read(d.uri)).arrayBuffer();
      };
      const start = async () => {
        await base?.start?.();
        const bytes = await Promise.all(images.map((d) => read(d).catch(() => null)));
        if (align) bytes.forEach((b, i) => {
          const s = b && tools.size(new Uint8Array(b, 0, Math.min(b.byteLength, 65536)));
          if (!s) return;
          const cap = caps[i] ?? most, c = wholeCap(s[0], s[1], cap, tools.fit);
          if (c !== cap) caps[i] = c;
        });
        named = Promise.all(bytes.map((b) => (b ? digest(b).catch(() => null) : null)));
      };
      const done = async () => {
        await base?.done?.();
        const cache = (parser as unknown as { sourceCache: Record<number, Promise<THREE.Texture> | undefined> }).sourceCache;
        await Promise.all(((await named) ?? []).map(async (p, i) => {
          const t = p ? await cache[i]?.catch(() => null) : null;
          if (p && t?.source) nameSource(t.source, p);
        }));
      };
      return { caps, start: () => (images.length ? start() : base?.start?.() ?? null), done: () => (images.length ? done() : base?.done?.() ?? null) };
    };
  };
}
