
import type { FixAt, HeroFix } from '../fix.ts';
import stored from './carried.json' with { type: 'json' };

type Rev = string | number;
interface Entry { id: string; extra?: Record<string, unknown> }

export interface Carried {
  fix?: Rev;
  glass?: Rev;
  rails?: { solid: number[]; held: number[] };
  hedges?: { cores: string };
  baked?: Rev;
  detail?: { sharp?: string[]; library?: number };
  off?: string[];
}
export type CarriedTable = Record<string, Record<string, Carried>>;
const TABLE = stored as CarriedTable;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isRev = (v: unknown): v is Rev => (typeof v === 'string' && v !== '') || typeof v === 'number';

export function carriedTo(e: Entry | undefined, table: CarriedTable = TABLE): Carried | undefined {
  const rev = e?.extra?.revision;
  if (!e || !isRev(rev)) return undefined;
  const own = e.extra!.carried, mine = Object.hasOwn(table, e.id) ? table[e.id] : undefined;
  const kept = mine && Object.hasOwn(mine, String(rev)) ? mine[String(rev)] : undefined;
  if (!obj(own) || own.revision !== rev) return kept;
  return { ...kept, ...(own as Carried) };
}

const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function detailOf(e: Entry, d: unknown = e.extra?.detail): HeroFix | undefined {
  if (!obj(d)) return undefined;
  const names = Array.isArray(d.sharp) ? d.sharp.filter((n): n is string => typeof n === 'string' && n !== '').slice(0, 16) : [];
  const out: HeroFix = {};
  if (names.length) out.sharp = new RegExp(`^(?:${names.map(quote).join('|')})$`);
  if (typeof d.library === 'number' && d.library > 0) out.library = d.library;
  return out.sharp || out.library ? out : undefined;
}

export function carryFix(f: HeroFix | undefined, e: Entry, table: CarriedTable = TABLE): HeroFix | undefined {
  const rev = e.extra?.revision, c = carriedTo(e, table), own = join(detailOf(e), c?.detail && detailOf(e, c.detail));
  if (c && isRev(c.baked)) return own;
  let use = f && (!f.revisions || f.revisions.includes(rev)) ? f : undefined;
  const as = f && !use?.revisions ? c?.fix : undefined;
  if (f && isRev(as) && as !== rev && (!f.revisions || f.revisions.includes(as))) {
    const model = f.model;
    use = model ? { ...f, model: (scene, at: FixAt) => model.call(f, scene, { ...at, revision: as }) } : f;
  }
  return join(use, own);
}

function join(use: HeroFix | undefined, own: HeroFix | undefined): HeroFix | undefined {
  if (!own) return use;
  if (!use) return own;
  const both: HeroFix = { ...use, library: Math.max(use.library ?? 0, own.library ?? 0) || undefined };
  if (own.sharp) both.sharp = use.sharp ? new RegExp(`(?:${use.sharp.source})|(?:${own.sharp.source})`, use.sharp.flags) : own.sharp;
  return both;
}

export function carryGlass(rules: { revisions?: Record<string, Rev[]> }, e: Entry, table: CarriedTable = TABLE) {
  const rev = e.extra?.revision, all = rules.revisions;
  if (!all || !isRev(rev)) return;
  const as = carriedTo(e, table)?.glass;
  if (!isRev(as)) return;
  const sets = Object.keys(all).filter((k) => k === e.id || k.startsWith(`${e.id}@`)).map((k) => all[k]);
  if (!sets.some((s) => s.includes(rev))) sets.find((s) => s.includes(as))?.push(rev);
}

const segments = (v: unknown): v is number[] => Array.isArray(v) && v.length % 8 === 0 && v.every((n) => Number.isFinite(n));
const coded = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);

export function withCarried<B extends { revision: string }>(table: Record<string, B>, kind: 'rails' | 'hedges', ids: Iterable<{ id: string }>,
  get: (id: string) => { extra?: Record<string, unknown> } | undefined | null, kept: CarriedTable = TABLE): Record<string, B> {
  let out = table;
  for (const { id } of ids) {
    const extra = get(id)?.extra, revision = extra?.revision;
    if (typeof revision !== 'string' || (Object.hasOwn(table, id) && table[id].revision === revision)) continue;
    const c: unknown = carriedTo({ id, extra }, kept)?.[kind];
    if (!obj(c)) continue;
    const good = kind === 'rails' ? segments(c.solid) && segments(c.held) : coded(c.cores);
    if (!good) continue;
    if (out === table) out = { ...table };
    out[id] = { ...c, revision } as unknown as B;
  }
  return out;
}
