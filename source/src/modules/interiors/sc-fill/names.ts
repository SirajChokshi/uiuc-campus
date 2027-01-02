import type { InteriorRoom } from '../api.ts';
import { partOf } from '../gen/apartments.ts';
import { normKind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import { fillOn } from './look.ts';

const CODE = '[A-Z]?\\d{1,4}[A-Z]?';
const GENERIC = 'room|rm\\.?|apartment|apt\\.?|unit|suite|studio|loft|dorm room|bedroom';
const AFTER = new RegExp(`^(${GENERIC})\\s+#?(${CODE})$`, 'i'), BEFORE = new RegExp(`^(${CODE})\\s+(${GENERIC})$`, 'i');
const BARE = new RegExp(`^(${GENERIC})$`, 'i');
const sleeps = (kind: string) => kind === 'dorm' || kind === 'bedroom' || kind === 'apartment';

export const numberIn = (name: string | undefined) => { const s = (name ?? '').trim(); return AFTER.exec(s)?.[2] ?? BEFORE.exec(s)?.[1]; };
const wordIn = (name: string | undefined) => { const s = (name ?? '').trim(); return AFTER.exec(s)?.[1] ?? BEFORE.exec(s)?.[2]; };
const wordOf = (r: InteriorRoom, kind: string) => {
  const w = wordIn(r.name) ?? (BARE.test(r.name ?? '') ? r.name!.trim() : '');
  return /^(apt\.?|apartment)$/i.test(w) || (!w && kind === 'apartment') ? 'Apartment' : /^(room|rm\.?|dorm room|bedroom)$/i.test(w) || !w ? 'Room' : w[0].toUpperCase() + w.slice(1).toLowerCase();
};
const plain = (r: InteriorRoom) => !r.name || BARE.test(r.name.trim()) || !!numberIn(r.name);
const numberOf = (r: InteriorRoom) => (r.number === undefined || r.number === null ? '' : String(r.number).trim());

export function homeLabel(r: InteriorRoom, kind: string, word?: string) {
  const n = numberOf(r) || numberIn(r.name);
  return n && sleeps(kind) && plain(r) ? `${word ?? wordOf(r, kind)} ${n}` : undefined;
}

export function nameHomes(P: Plan) {
  const fill = fillOn(P.floor);
  if (!fill) return;
  const given = new Map(fill.rooms.filter((c) => c.name).map((c) => [c.id, c.name!]));
  const tally = new Map<string, Map<string, number>>();
  for (const r of P.rooms) {
    const g = given.get(r.src.id);
    if (!g || !wordIn(g) || !sleeps(r.kind)) continue;
    const t = tally.get(r.kind) ?? tally.set(r.kind, new Map()).get(r.kind)!, w = wordOf({ ...r.src, name: g }, r.kind);
    t.set(w, (t.get(w) ?? 0) + 1);
  }
  const usual = (kind: string) => [...(tally.get(kind) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const r of P.rooms) {
    const part = partOf(r);
    if (part && part.use !== 'shared') continue;
    const kind = part ? 'apartment' : r.kind, own = given.has(r.src.id) || (!!part && given.has(part.unit.id));
    const label = homeLabel(r.src, kind, own ? undefined : usual(kind));
    if (!label) continue;
    r.label = label;
    r.src.name = label;
    r.src.number = numberOf(r.src) || numberIn(label);
    if (!part) continue;
    part.unit.name = label;
    for (const q of P.rooms) {
      if (q === r || partOf(q)?.main !== r) continue;
      const rest = (q.src.name ?? q.label).replace(/^[^:]*:\s*/, '');
      q.label = q.src.name = `${label}: ${rest}`;
    }
  }
}

export function fillPlate(P: Plan, r: PRoom): string | undefined {
  if (!fillOn(P.floor) || r.src.tenant) return undefined;
  const part = partOf(r), kind = part ? 'apartment' : normKind(r.src.kind, P.host);
  if (!sleeps(kind) && !sleeps(r.kind)) return undefined;
  if (part && part.use !== 'shared') return '';
  const n = numberOf(r.src) || numberIn(r.src.name) || '';
  return plain(r.src) ? n : undefined;
}
