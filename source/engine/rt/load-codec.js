

import { SEC, readPiece } from './format.js';

export const CODEC_HOOK = 1;

export const codecOf = (L, p) => (L.codec && p.codec !== null ? String(L.codec) : '');

export function codecUrls(world, name, base) {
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

export async function openCodec({ name, urls, shared, layer }, load = (u) => import(  u), get = fetchAll) {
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
