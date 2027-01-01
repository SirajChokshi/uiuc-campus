import { patientFetch } from './net.ts';
import { slotsValid } from './pack-slots.ts';
import type { PackIndex } from './packs.ts';

export interface Manifest<E = unknown> { assets: E[]; attribution?: { attribution: string; license: string; url?: string }[]; packs?: PackIndex;   edition?: string }

export class ManifestError extends Error {
  refused: boolean;
  spent: boolean;
  constructor(why: string, refused = false, spent = false) { super(`asset manifest: ${why}`); this.name = 'ManifestError'; this.refused = refused; this.spent = spent; }
}

export interface ManifestOptions {
  expected?: boolean;
  fresh?: boolean;
  waits?: readonly number[];
  again?: (e: ManifestError, round: number) => Promise<void>;
}

const WAITS = [1000, 3000];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function once<E>(url: string, expected: boolean, fresh: boolean): Promise<Manifest<E> | null> {
  let r: Response;
  try { r = await patientFetch(url, { cache: fresh ? 'reload' : 'no-cache' }); } catch (e) { throw new ManifestError(String((e as Error)?.message ?? e), false, true); }
  const absent = (why: string, refused = false) => { if (expected) throw new ManifestError(why, refused); return null; };
  if (!r.ok) {
    r.body?.cancel().catch(() => {});
    if (r.status === 404 || r.status === 410) return absent(String(r.status));
    const refused = r.status === 401 || r.status === 403;
    throw new ManifestError(String(r.status), refused, refused || [429, 502, 503, 504].includes(r.status));
  }
  if (/html/i.test(r.headers.get('content-type') ?? '')) { r.body?.cancel().catch(() => {}); return absent('got a page', true); }
  let body: string;
  try { body = await r.text(); } catch (e) { throw new ManifestError(String((e as Error)?.message ?? e)); }
  let m: Manifest<E>;
  try { m = JSON.parse(body); } catch { throw new ManifestError('unreadable'); }
  if (!m || !Array.isArray(m.assets) || m.assets.some((e) => !e || typeof e !== 'object')) throw new ManifestError('no asset list');
  if (m.packs && (!Array.isArray(m.packs.names) || !m.packs.index || typeof m.packs.index !== 'object')) throw new ManifestError('no pack index');
  if (m.packs && !slotsValid(m.packs)) throw new ManifestError('broken pack slots');
  return m;
}

export async function readManifest<E>(url: string, { expected = false, fresh = false, waits = WAITS, again }: ManifestOptions = {}): Promise<Manifest<E> | null> {
  for (let round = 0; ; round++) {
    let err: ManifestError;
    for (let i = 0; ; i++) {
      try { return await once<E>(url, expected, fresh); } catch (e) { err = e instanceof ManifestError ? e : new ManifestError(String(e)); }
      if (err.spent || i >= waits.length) break;
      await sleep(waits[i]);
    }
    if (!again) throw err;
    console.warn(`[assets] ${err.message}`);
    await again(err, round);
  }
}
