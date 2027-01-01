
import { assetUrl } from '../core/load.ts';
import { patientFetch } from '../core/net.ts';
import { awayFetch, awayUrl, type Beneath } from '../core/pack-away.ts';
import type { PackIndex } from '../core/packs.ts';
import { shipHook } from './ship-hook.ts';
import { pinOf } from './ship-read.js';

declare const __SIZE_BOOT__: string | null;

const FILE = 'cutover/boot/files.bin';
const PATIENCE = 15000;

export interface Library { base: string; packs: PackIndex | undefined }

export async function stored(lib: Library, id: string, get: Beneath = patientFetch): Promise<ArrayBuffer | null> {
  const P = lib.packs, key = `prebuilt/b/${id}.bin`;
  if (!P?.index || !Object.hasOwn(P.index, key)) return null;
  const [i, off, len, codec] = P.index[key];
  if (codec || !len) return null;
  const url = `${lib.base}/${(P.slots ?? P.names)[i]}`;
  const init = { headers: { Range: `bytes=${off}-${off + len - 1}` } }, away = P.away?.[i];
  let r: Response;
  if (away) {
    const to = awayUrl(away, P.awayAt, url), wrap = (g: typeof get): typeof get => (u, o) => awayFetch(g, to, o);
    r = await (get.beneath ? get.beneath(wrap)(url, init) : wrap(get)(url, init));
  } else r = await get(url, init);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await r.arrayBuffer(), body = r.status === 206 ? b : b.slice(off, off + len);
  if (body.byteLength !== len) throw new Error(`${url}: short read`);
  if (globalThis.crypto?.subtle) {
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body), 0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (sum !== id) throw new Error(`${url}: other bytes`);
  }
  return body;
}

export function bootFetch(inner: typeof fetch, root: string, id: string, library: Promise<Library>, get?: Beneath, patience = PATIENCE): typeof fetch {
  const at = new URL(FILE, root).href;
  return async (input, init) => {
    if (typeof input !== 'string' || init || input !== at) return inner(input, init);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('the asset library is late')), patience); });
    let lib: Library;
    try { lib = await Promise.race([library, late]); } finally { clearTimeout(timer); }
    const body = await stored(lib, id, get);
    return body ? new Response(body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.byteLength) } }) : inner(input, init);
  };
}

const id = typeof __SIZE_BOOT__ === 'undefined' ? null : __SIZE_BOOT__;
if (id && typeof window !== 'undefined' && pinOf()) {
  const library = new Promise<Library>((ok, no) => {
    const next = shipHook.opened;
    shipHook.opened = (base, packs, why) => {
      shipHook.opened = next;
      next?.(base, packs, why);
      if (packs) ok({ base, packs }); else no(new Error('the asset library did not open'));
    };
  });
  library.catch(() => {});
  window.fetch = bootFetch(window.fetch.bind(window), new URL(assetUrl('') || './', location.href).href, id, library);
}
