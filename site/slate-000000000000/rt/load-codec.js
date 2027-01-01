// Decoders shipped with the scenery. A layer names one in `"codec"` and may give `"shared"`, a file whose bytes
// `init` receives. A piece with `"codec": null` is read as usual. Each layer gets a module instance of its own.
//   export async function init(shared) {}      // ArrayBuffer, or undefined without a shared file
//   export function decode(bytes, meta) {}     // ArrayBuffer of the stored range and the piece's layer.json entry
// `decode` may return a promise. It gives what readPiece gives, or the bare ArrayBuffer.
import { SEC, readPiece } from './format.js';

/** Present in engines whose loader runs the decoder a drop ships. */
export const CODEC_HOOK = 1;

export const codecOf = (L, p) => (L.codec && p.codec !== null ? String(L.codec) : '');

/** Where decoders live: `world.codecs[name]`, relative to the data root, else decode/<name>.mjs or decode/decode.mjs. */
const __codecAt = {"../decode/decode.js":"../decode/decode.js","decode/decode.js":"../decode/decode.js","../decode/decode.mjs":"../decode/decode.js","decode/decode.mjs":"../decode/decode.js","../decode/fc1.js":"../decode/decode.js","decode/fc1.js":"../decode/decode.js","../decode/fc1.mjs":"../decode/decode.js","decode/fc1.mjs":"../decode/decode.js"};
export function codecUrls(world, name, base) {
  const to = new Map(Object.entries(__codecAt).map(([k, v]) => [new URL(k, base).href, new URL(v, base).href]));
  return [...new Set(__codecUrls(world, name, base).map((u) => to.get(u) ?? u))];
}
function __codecUrls(world, name, base) {
  const at = world?.codecs?.[name];
  return (at ? [at] : [`../decode/${name}.mjs`, '../decode/decode.mjs', `decode/${name}.mjs`, 'decode/decode.mjs']).map((u) => new URL(u, base).href);
}

export function asPiece(r) {
  if (r && r.buf && r.vert && r.cluster) {
    const p = readPiece(r.buf);
    for (const k in SEC) if ((r[k]?.count ?? 0) !== p[k].count || (p[k].count && r[k].off !== p[k].off)) throw new Error(`decoded ${k} disagrees with its buffer`);
    return p;
  }
  return readPiece(r);
}

async function fetchAll(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}

/** Opens the decoder of one layer. */
export async function openCodec({ name, urls, shared, layer }, load = (u) => import(/* @vite-ignore */ u), get = fetchAll) {
  let M, why;
  for (const u of urls) {
    try { M = await load(`${u}?layer=${encodeURIComponent(layer)}`); break; } catch (e) { why = e; }
  }
  if (!M) throw new Error(`codec ${name}: ${why?.message ?? 'no decoder'}`);
  if (typeof M.decode !== 'function') throw new Error(`codec ${name}: decode() is not exported`);
  const table = shared ? await get(shared) : undefined;
  await M.init?.(table);
  return async (bytes, meta) => asPiece(await M.decode(bytes, meta));
}

/** Decoders of one worker, opened on first use. */
export function codecs(load, get) {
  const open = new Map();
  return {
    add(id, spec) { open.set(id, { spec, p: null }); },
    async decode(id, bytes, meta) {
      const c = open.get(id);
      if (!c) throw new Error('unknown codec');
      return (await (c.p ??= openCodec(c.spec, load, get)))(bytes, meta);
    },
  };
}
