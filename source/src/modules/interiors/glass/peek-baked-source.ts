import type { Ctx } from '../../../core/types.ts';
import { checksum } from '../../../core/pack-slots.ts';
import type { PeekRequest } from './peek-api.ts';
import { bakedName } from './peek-baked.ts';

export type Span = [number, number, string];
export interface BakedIndex { code: string; files: Record<string, Span> }
declare const __PEEK_BAKED__: BakedIndex | undefined;

export const BAKED_FILE = 'modules/interiors/glass.bin';
const WAIT = 1500;

export interface Baked { code: string; bytes: ArrayBuffer }

let whole: Promise<ArrayBuffer | null> | null = null;

async function load(url: string, [at, len, sum]: Span, code: string): Promise<Baked | null> {
  try {
    let b = whole && (await whole);
    if (!b) {
      const r = await fetch(url, { headers: { Range: `bytes=${at}-${at + len - 1}` } });
      if (!r.ok) return null;
      b = await r.arrayBuffer();
      if (r.status === 200) whole = Promise.resolve(b);
    }
    const part = b.byteLength === len ? b : at + len <= b.byteLength ? b.slice(at, at + len) : null;
    if (!part || checksum(part) !== sum) return null;
    const bytes = await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return { code, bytes };
  } catch { return null; }
}

export async function readBaked(ctx: Ctx, name: string, have = typeof __PEEK_BAKED__ === 'undefined' ? undefined : __PEEK_BAKED__, wait = WAIT): Promise<Baked | null> {
  const span = have?.code && Object.hasOwn(have.files, name) ? have.files[name] : undefined;
  if (!have || !span || !ctx.asset || typeof DecompressionStream === 'undefined') return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => { timer = setTimeout(() => ok(null), wait); });
  try { return await Promise.race([load(ctx.asset(BAKED_FILE), span, have.code), late]); } finally { clearTimeout(timer); }
}

interface Ask { bakedFor: number }
interface Reply { bakedTo: number; baked: Baked | null }

const serving = new WeakMap<Worker, (e: MessageEvent) => void>();
export function serveBaked(w: Worker, ctx: Ctx, req: PeekRequest) {
  if (!w.addEventListener) return;
  const was = serving.get(w);
  if (was) w.removeEventListener('message', was);
  const hear = (e: MessageEvent<Ask>) => {
    if (e.data?.bakedFor === undefined) return;
    e.stopImmediatePropagation();
    void readBaked(ctx, bakedName(req.entry.id, req.budget.triangles)).then((baked) => w.postMessage({ bakedTo: e.data.bakedFor, baked } satisfies Reply, baked ? [baked.bytes] : []));
  };
  serving.set(w, hear); w.addEventListener('message', hear);
}

let asked = 0;
export function askBaked(scope: Worker): Promise<Baked | null> {
  const n = ++asked;
  return new Promise((ok) => {
    const hear = (e: MessageEvent<Reply>) => {
      if (e.data?.bakedTo !== n) return;
      e.stopImmediatePropagation(); scope.removeEventListener('message', hear); ok(e.data.baked);
    };
    scope.addEventListener('message', hear);
    scope.postMessage({ bakedFor: n } satisfies Ask);
  });
}
