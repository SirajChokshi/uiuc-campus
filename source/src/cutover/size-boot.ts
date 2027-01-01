
import { assetUrl } from '../core/load.ts';
import { patientFetch } from '../core/net.ts';
import type { PackIndex } from '../core/packs.ts';
import { shipHook } from './ship-hook.ts';
import { pinOf } from './ship-read.js';

declare const __SIZE_BOOT__: string | null;

const FILE = 'cutover/boot/files.bin';
const PATIENCE = 15000;

export interface Library { base: string; packs: PackIndex | undefined }

export async function stored(lib: Library, id: string, get: (url: string, init?: RequestInit) => Promise<Response> = patientFetch): Promise<ArrayBuffer | null> {
  const P = lib.packs, key = `prebuilt/b/${id}.bin`;
  if (!P?.index || !Object.hasOwn(P.index, key)) return null;
  const [i, off, len, codec] = P.index[key];
  if (codec || !len) return null;
  const url = `${lib.base}/${(P.slots ?? P.names)[i]}`;
  const r = await get(url, { headers: { Range: `bytes=${off}-${off + len - 1}` } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await r.arrayBuffer(), body = r.status === 206 ? b : b.slice(off, off + len);
  if (body.byteLength !== len) throw new Error(`${url}: short read`);
  if (globalThis.crypto?.subtle) {
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body), 0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (sum !== id) throw new Error(`${url}: other bytes`);
  }
  return body;
}

export function bootFetch(inner: typeof fetch, root: string, id: string, library: Promise<Library>, get?: (url: string, init?: RequestInit) => Promise<Response>, patience = PATIENCE): typeof fetch {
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
