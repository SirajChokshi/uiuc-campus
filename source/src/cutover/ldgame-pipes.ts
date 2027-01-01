

import { canon, readSet, type PipeSet } from '../core/hillclimb/load/ldflow-pipes.ts';
import type { Any } from './api.ts';
import { ldNote, ldOn } from './ld.ts';

export const MARK = 'ldgameKind';
const BODY = 'var<private> crashHurt :';
export const sidePath = (quality: string) => `cutover/ldgame/pipes-${quality}.bin`;
export const apartPath = (quality: string) => `cutover/ldgame/apart-${quality}.bin`;

const codeOf = (s: PipeSet, d: Any): string => (d.fragment ? s.modules[d.fragment.module] : '');
export const isShared = (code: string) => code.includes(`var<private> ${MARK} :`);
const isBody = (code: string) => code.includes(BODY);

export function stale(s: PipeSet): boolean {
  let old = false;
  for (const d of s.pipes) {
    const c = codeOf(s, d);
    if (!isBody(c)) continue;
    if (isShared(c)) return false;
    old = true;
  }
  return old;
}

export function splice(s: PipeSet, side: PipeSet | null, print: (code: string) => string): PipeSet {
  const out: Any = { ...s, modules: [], groups: [], layouts: [], pipes: [] };
  const table = (arr: Any[]) => { const ids = new Map<string, number>(); return (v: Any) => { const k = typeof v === 'string' ? v : canon(v); let i = ids.get(k); if (i === undefined) ids.set(k, (i = arr.push(v) - 1)); return i; }; };
  const mod = table(out.modules), grp = table(out.groups), lay = table(out.layouts);
  const add = (from: PipeSet, d: Any) => {
    const o = { ...d, layout: lay(from.layouts[d.layout].map((g) => grp(from.groups[g]))), vertex: { ...d.vertex, module: mod(from.modules[d.vertex.module]) } };
    if (d.fragment) o.fragment = { ...d.fragment, module: mod(from.modules[d.fragment.module]) };
    out.pipes.push(o);
  };
  const lead: number = Number.isInteger((s as Any).lead) ? (s as Any).lead : s.pipes.length;
  const gone = new Set<string>(), fresh = side ? side.pipes.filter((d) => isShared(codeOf(side, d))) : [];
  for (const d of fresh) add(side!, d);
  let kept = fresh.length;
  s.pipes.forEach((d, i) => {
    const c = codeOf(s, d);
    if (isBody(c)) { gone.add(print(c)); return; }
    add(s, d);
    if (i < lead) kept++;
  });
  if (Number.isInteger((s as Any).lead)) out.lead = kept;
  if (Array.isArray((s as Any).seen)) out.seen = [...new Set([...fresh.map((d) => print(codeOf(side!, d))), ...(s as Any).seen.filter((p: string) => !gone.has(p))])];
  return out;
}

export async function fitSet(s: PipeSet | null, get: (path: string) => Promise<Response>, print: (code: string) => string): Promise<PipeSet | null> {
  if (!s || s.quality === 'low') return s;
  const read = async (path: string): Promise<PipeSet | null> => {
    try {
      const r = await get(path);
      const o = r.ok ? await readSet(await r.arrayBuffer()) : null;
      return o && o.quality === s.quality && o.features.every((f) => s.features.includes(f)) ? o : null;
    } catch { return null; }
  };
  if (!ldOn('game')) return s.pipes.some((d) => isShared(codeOf(s, d))) ? (await read(apartPath(s.quality))) ?? s : s;
  if (!stale(s)) return s;
  const side = await read(sidePath(s.quality));
  const out = splice(s, side, print);
  ldNote('game').pipes = { was: s.pipes.length, now: out.pipes.length, side: !!side };
  return out;
}
