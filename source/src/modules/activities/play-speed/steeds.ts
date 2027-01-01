import type { BodyInfo, VehiclesService } from '../../vehicles/api.ts';

const SUITS: Record<string, readonly string[]> = {
  Wren: ['racing', 'aero', 'road', 'fixie', 'track', 'dropbar'],
  Pip: ['fixie', 'fixed', 'singlespeed', 'bmx', 'beater'],
  Kota: ['mountain', 'mtb', 'hardtail', 'hybrid'],
  'Sir Reggie': ['vintage', 'classic', 'retro', 'steel'],
  'Big Bo': ['cruiser', 'beach', 'comfort'],
};
const RENTED = ['rental', 'shared', 'bikeshare', 'veo'];
const POWERED = ['ebike', 'electric', 'cargo'];

const words = (m: BodyInfo) => new Set([...m.tags, ...m.id.toLowerCase().split(/[^a-z0-9]+/)]);

export function steeds(list: readonly BodyInfo[]): Map<string, string> {
  const out = new Map<string, string>();
  const all = list.map((m) => ({ id: m.id, w: words(m) })).filter((m) => !RENTED.some((k) => m.w.has(k))).sort((a, b) => (a.id < b.id ? -1 : 1));
  const pedal = all.filter((m) => !POWERED.some((k) => m.w.has(k)));
  const taken = new Set<string>();
  const give = (name: string, id: string) => { out.set(name, id); taken.add(id); };
  const names = Object.keys(SUITS);
  for (const name of names) for (const k of SUITS[name]) {
    const m = pedal.find((q) => !taken.has(q.id) && q.w.has(k) && !(name === 'Wren' && q.w.has('vintage')));
    if (m) { give(name, m.id); break; }
  }
  const rest = pedal.length ? pedal : all;
  for (const name of names) {
    if (out.has(name) || !rest.length) continue;
    give(name, (rest.find((q) => !taken.has(q.id)) ?? rest[out.size % rest.length]).id);
  }
  return out;
}

const known = new WeakMap<object, { n: number; map: Map<string, string> }>();

export function steedOf(vs: VehiclesService | undefined, name: string): string | undefined {
  const list = vs?.models?.('bike');
  if (!vs || !list?.length) return undefined;
  let k = known.get(vs);
  if (!k || k.n !== list.length) known.set(vs, (k = { n: list.length, map: steeds(list) }));
  return k.map.get(name);
}
