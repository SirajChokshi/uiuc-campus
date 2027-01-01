import { inflate } from './boot-data.js';
import { fetchSpan, spansOf } from './boot-read.js';
import { SLACK, wants } from './scale-survey.js';

const MERGE = { gap: 192 << 10, most: 1.5e6, span: 8 << 20 };
const MARGIN = 64;

export async function regions(S, base, eyes, count) {
  const url = new URL(S.file, base).href;
  const list = [S.deps, ...S.parts.filter((p) => wants(p, eyes, SLACK + MARGIN))].map((p, k) => ({ f: url, off: p[0], len: p[1], k }));
  const out = new Array(list.length);
  await Promise.all(spansOf(list, MERGE).map(async (g) => {
    const b = await fetchSpan(url, g.lo, g.hi, () => {});
    count?.(b.byteLength);
    await Promise.all(g.list.map(async (e) => { out[e.k] = await inflate(new Uint8Array(b, e.off - g.lo, e.len)); }));
  }));
  return { deps: out[0], parts: out.slice(1) };
}

export function fillScene(S, scene, base, eyes, count) {
  if (S.v !== 1) return Promise.resolve(false);
  return regions(S, base, eyes, count).then((r) => { Object.assign(scene, r); return true; }, (e) => { console.warn('boot: survey regions unread', e?.message ?? e); return false; });
}
