
export const SLOTS = ['body', 'head', 'hair', 'top', 'bottom', 'shoes', 'outer', 'acc'] as const;
export type Slot = typeof SLOTS[number];
export const REQUIRED: readonly Slot[] = ['body', 'head', 'hair', 'top', 'bottom', 'shoes'];
export const CHANNELS = ['top', 'bottom', 'outer', 'skin', 'hair'] as const;
export type Channel = typeof CHANNELS[number];
export const SHAPES = ['build', 'belly', 'shoulders'] as const;
export type Family = 'f' | 'm';

export type Parts = Partial<Record<Slot, string>>;
export type Colours = Partial<Record<Channel, string>>;

export interface KitLook { parts: Parts; colours: Colours; shape: [number, number, number] }

export interface KitPart {
  slot: Slot; name: string; tags: string[]; age: string[]; weight: number;
  colour: Channel | null; base: string | null; palette: string[];
  covers: Slot[]; needs: string[]; blocks: string[];
}
export interface KitCost { level: number; triangles: number; draws: number }
export interface KitUniform { parts: Parts; colours: Colours }

export interface CrowdKit {
  version: 1; family: Family;
  cost: KitCost[];
  default: Parts;
  parts: KitPart[];
  skin: { base: string | null; tones: string[] };
  hair_tones: string[];
  shape: Record<typeof SHAPES[number], [number, number]>;
  uniforms: Record<string, KitUniform>;
}

export const KIT_LIMITS = [
  { triangles: 45000, draws: 2, texels: 8 },
  { triangles: 12000, draws: 1, texels: 3 },
  { triangles: 2900, draws: 1, texels: 1 },
] as const;
export const kitLimit = (level: number) => KIT_LIMITS[Math.min(Math.max(level, 0), KIT_LIMITS.length - 1)];

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown) => list(v).filter((s): s is string => typeof s === 'string' && !!s);
const hex = (v: unknown): v is string => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
const hexes = (v: unknown) => list(v).filter(hex);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isSlot = (v: unknown): v is Slot => (SLOTS as readonly unknown[]).includes(v);
const isChannel = (v: unknown): v is Channel => (CHANNELS as readonly unknown[]).includes(v);

export const partKey = (slot: Slot, name: string) => `${slot}/${name}`;
export const nodeName = (slot: Slot, name: string) => `kp_${slot}_${name}`;

export function partOfNode(node: string | undefined): { slot: Slot; name: string } | null {
  const m = /^kp_([a-z]+)_(.+)$/.exec(node ?? '');
  return m && isSlot(m[1]) ? { slot: m[1], name: m[2] } : null;
}

function partsOf(v: unknown): Parts {
  const o = obj(v), out: Parts = {};
  if (o) for (const s of SLOTS) if (typeof o[s] === 'string' && o[s]) out[s] = o[s] as string;
  return out;
}
function coloursOf(v: unknown): Colours {
  const o = obj(v), out: Colours = {};
  if (o) for (const c of CHANNELS) if (hex(o[c])) out[c] = o[c] as string;
  return out;
}
function costsOf(v: unknown): KitCost[] {
  return list(v).flatMap((c) => {
    const o = obj(c);
    return o && num(o.level) && num(o.triangles) && o.triangles > 0 ? [{ level: o.level, triangles: o.triangles, draws: num(o.draws) && o.draws > 0 ? o.draws : kitLimit(o.level).draws }] : [];
  }).sort((a, b) => a.level - b.level);
}

type Entry = { extra?: Record<string, unknown> } | null | undefined;
const raw = (e: Entry) => obj(e?.extra?.crowd_kit);

export const isKit = (e: Entry) => !!raw(e);

export function kitCost(e: Entry, level: number): KitCost | null {
  const k = raw(e);
  return k ? costsOf(k.cost).find((c) => c.level === level) ?? null : null;
}

export function costed<E extends { extra?: Record<string, unknown>; lods?: { level: number; triangles?: number }[] }>(e: E): E {
  const k = raw(e);
  if (!k || !e.lods) return e;
  const cost = costsOf(k.cost);
  return { ...e, lods: e.lods.map((l) => {
    const c = cost.find((q) => q.level === l.level);
    return c ? { ...l, triangles: c.triangles, draw_calls: c.draws } : l;
  }) };
}

export function readKit(e: Entry): CrowdKit | null {
  const k = raw(e);
  if (!k || k.version !== 1 || (k.family !== 'f' && k.family !== 'm')) return null;
  const parts: KitPart[] = [], seen = new Set<string>();
  for (const p of list(k.parts)) {
    const o = obj(p);
    if (!o || !isSlot(o.slot) || typeof o.name !== 'string' || !o.name) continue;
    const key = partKey(o.slot, o.name);
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push({
      slot: o.slot, name: o.name, tags: strs(o.tags), age: strs(o.age), weight: num(o.weight) ? Math.max(0, o.weight) : 1,
      colour: isChannel(o.colour) ? o.colour : null, base: hex(o.base) ? o.base : null, palette: hexes(o.palette),
      covers: list(o.covers).filter((s): s is Slot => isSlot(s) && s !== o.slot), needs: strs(o.needs), blocks: strs(o.blocks),
    });
  }
  if (!parts.length) return null;
  const given = partsOf(k.default), def: Parts = {};
  for (const s of SLOTS) {
    const n = given[s];
    if (n && seen.has(partKey(s, n))) def[s] = n;
    else if (REQUIRED.includes(s)) { const first = parts.find((p) => p.slot === s); if (first) def[s] = first.name; }
  }
  const skin = obj(k.skin), shape = obj(k.shape), uniforms: Record<string, KitUniform> = {};
  for (const [role, u] of Object.entries(obj(k.uniforms) ?? {})) if (obj(u)) uniforms[role] = { parts: partsOf(u), colours: coloursOf(obj(u)!.colours) };
  const range = (v: unknown): [number, number] => (Array.isArray(v) && num(v[0]) && num(v[1]) ? [Math.max(-1, Math.min(v[0], v[1])), Math.min(1, Math.max(v[0], v[1]))] : [0, 0]);
  return {
    version: 1, family: k.family, cost: costsOf(k.cost), default: def, parts,
    skin: { base: hex(skin?.base) ? skin.base : null, tones: hexes(skin?.tones) },
    hair_tones: hexes(k.hair_tones),
    shape: { build: range(shape?.build), belly: range(shape?.belly), shoulders: range(shape?.shoulders) },
    uniforms,
  };
}

export function wornParts(kit: CrowdKit, chosen?: Parts | null): Parts {
  const find = (s: Slot, n: string | undefined) => (n ? kit.parts.find((p) => p.slot === s && p.name === n) : undefined);
  const from = chosen ?? kit.default, out: Parts = {}, on: KitPart[] = [];
  for (const s of SLOTS) {
    const p = find(s, from[s]) ?? (REQUIRED.includes(s) ? find(s, kit.default[s]) : undefined);
    if (p) { out[s] = p.name; on.push(p); }
  }
  for (const p of on) if (out[p.slot] === p.name) for (const c of p.covers) delete out[c];
  return out;
}

export function kitProblems(e: Entry & { lods?: { level: number; path?: string }[] }): string[] {
  const k = raw(e);
  if (!k) return [];
  const kit = readKit(e);
  if (!kit) return ['extra.crowd_kit needs version 1, family "f" or "m" and a list of parts'];
  const out: string[] = [];
  if (kit.parts.length < list(k.parts).length) out.push('some parts have an unknown slot, no name or a repeated name');
  const has = (s: Slot, n: string) => kit.parts.some((p) => p.slot === s && p.name === n);
  const def = partsOf(k.default);
  for (const s of SLOTS) if (def[s] && !has(s, def[s]!)) out.push(`default ${s} "${def[s]}" is not a part`);
  for (const s of REQUIRED) if (!kit.parts.some((p) => p.slot === s)) out.push(`no ${s} part`);
  for (const [role, u] of Object.entries(kit.uniforms)) for (const s of SLOTS) if (u.parts[s] && !has(s, u.parts[s]!)) out.push(`uniform ${role} ${s} "${u.parts[s]}" is not a part`);
  for (const l of e?.lods ?? []) {
    if (!l.path) continue;
    const c = kit.cost.find((q) => q.level === l.level), most = kitLimit(l.level);
    if (!c) { out.push(`cost has no level ${l.level}`); continue; }
    if (c.triangles > most.triangles) out.push(`level ${l.level} costs ${c.triangles} triangles (most ${most.triangles})`);
    if (c.draws > most.draws) out.push(`level ${l.level} costs ${c.draws} draws (most ${most.draws})`);
  }
  return out;
}
