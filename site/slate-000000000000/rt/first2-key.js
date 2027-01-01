// Fingerprint of a layer's materials and geometry, so that a stale survey is not trusted.
// Plant sway (ultra/wsway.js) marks materials at load in bits 16 up and sets bit 128; surveys see them as baked.
const flagsOf = (f) => (f >>> 16 ? f & 0xff7f : f);

const NONE = {};
const libOf = (e) => (Array.isArray(e?.lib) && e.lib[0] ? `lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len}` : null);

/** Names a stored range: by library key where it has one, since pack addresses move between builds. */
export const rangeKey = (e, pack = 'pack.bin') => libOf(e) ?? `${e.src ?? pack}:${e.off ?? 0}:${e.len}`;

const text = (mix, s) => { for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); };

export function surveyKey(L) {
  let h = 0x811c9dc5;
  const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193) >>> 0; };
  const piece = (p) => { const k = libOf(p); if (k) text(mix, k); else { mix(p.off); mix(p.len); } };
  for (const m of L.materials ?? []) { const f = m?.family ?? 0; mix(typeof f === 'number' ? f : f.length * 31 + f.charCodeAt(0)); mix(flagsOf(m?.flags ?? 0)); }
  for (const c of L.cells ?? []) piece(c ?? NONE);
  for (const m of L.models ?? []) for (const l of m?.levels ?? []) piece(l ?? NONE);
  return h.toString(16);
}

/** The same, blind to where pieces are stored, so that repacking a layer keeps its survey. */
export function contentKey(L) {
  let h = 0x811c9dc5;
  const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193) >>> 0; };
  for (const m of L.materials ?? []) { const f = m?.family ?? 0; mix(typeof f === 'number' ? f : f.length * 31 + f.charCodeAt(0)); mix(flagsOf(m?.flags ?? 0)); }
  const piece = (p) => { const k = p.tris === undefined && libOf(p); if (k) text(mix, k); else mix(p.tris ?? p.len); mix(p.clusters); mix(p.insts); };
  for (const c of L.cells ?? []) piece(c ?? NONE);
  for (const m of L.models ?? []) for (const l of m?.levels ?? []) piece(l ?? NONE);
  return 'c' + h.toString(16);
}
