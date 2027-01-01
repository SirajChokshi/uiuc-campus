import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { fittedOf } from '../climb/beside-plan.ts';
import { rCenter, rd, rw } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Role } from './academic-rooms.ts';
import type { Site } from './pass.ts';

export type Family = 'campus' | 'science' | 'school' | 'library' | 'arts';

interface Use { role: Role; kind: string; label: string; use: string; size: [number, number]; side: number; most: number; finish: string[];   like?: RegExp }

const USES: Record<string, Use> = {
  study: { role: 'study', kind: 'study_room', label: 'Study Room', use: 'Group study room', size: [14, 32], side: 3.2, most: 2, finish: ['lounge', 'office'] },
  seminar: { role: 'meeting', kind: 'seminar_room', label: 'Seminar Room', use: 'Seminar room', size: [26, 90], side: 3.8, most: 1, finish: ['classroom', 'office'], like: /seminar_room|conference_room/ },
  meet: { role: 'meeting', kind: 'conference_room', label: 'Meeting Room', use: 'Meeting room', size: [14, 60], side: 3.2, most: 1, finish: ['office'], like: /conference_room/ },
  kitchen: { role: 'kitchen', kind: 'break_room', label: 'Kitchenette', use: 'Shared kitchenette', size: [16, 50], side: 3.4, most: 1, finish: ['kitchen', 'lounge', 'office'], like: /break_room|kitchen/ },
  staff: { role: 'kitchen', kind: 'break_room', label: 'Staff Room', use: 'Staff room', size: [14, 70], side: 3, most: 1, finish: ['kitchen', 'lounge', 'office'], like: /break_room/ },
  copy: { role: 'copy', kind: 'office', label: 'Copy Room', use: 'Copy and mail room', size: [7, 22], side: 2.2, most: 1, finish: ['office'] },
  lounge: { role: 'lounge', kind: 'lounge', label: 'Lounge', use: 'Shared lounge', size: [20, 90], side: 3.6, most: 1, finish: ['lounge', 'office'], like: /^lounge$/ },
  reading: { role: 'reading', kind: 'study_lounge', label: 'Reading Room', use: 'Reading room', size: [20, 100], side: 3.6, most: 1, finish: ['library', 'lounge', 'office'], like: /reading_room|study_lounge/ },
  carrels: { role: 'carrels', kind: 'study_lounge', label: 'Quiet Study', use: 'Individual study carrels', size: [14, 70], side: 2.8, most: 1, finish: ['library', 'office'] },
  shared: { role: 'workroom', kind: 'open_office', label: 'Shared Office', use: 'Shared graduate office', size: [30, 120], side: 3.6, most: 2, finish: ['office'], like: /open_office/ },
  computers: { role: 'computers', kind: 'computer_lab', label: 'Computer Lab', use: 'Computer lab', size: [36, 120], side: 4.6, most: 1, finish: ['classroom', 'office'], like: /computer_lab/ },
  maker: { role: 'maker', kind: 'makerspace', label: 'Project Room', use: 'Project and prototyping room', size: [30, 110], side: 4.2, most: 1, finish: ['lab', 'studio', 'classroom', 'office'], like: /makerspace|workshop/ },
  studio: { role: 'studio', kind: 'studio', label: 'Studio', use: 'Shared studio', size: [24, 120], side: 4, most: 2, finish: ['studio', 'classroom', 'office'] },
  tutor: { role: 'study', kind: 'study_room', label: 'Tutoring Room', use: 'Small group tutoring room', size: [14, 36], side: 3.2, most: 2, finish: ['classroom', 'office'] },
};

const MIX: Record<Family, string[]> = {
  campus: ['kitchen', 'seminar', 'study', 'shared', 'lounge', 'copy', 'reading', 'computers'],
  science: ['kitchen', 'seminar', 'shared', 'copy', 'study', 'maker', 'lounge'],
  school: ['staff', 'tutor', 'meet', 'copy', 'reading'],
  library: ['study', 'carrels', 'reading', 'staff', 'meet', 'maker'],
  arts: ['studio', 'kitchen', 'meet', 'lounge', 'copy'],
};

const given = new WeakMap<PRoom, Role>();
export const givenRole = (r: PRoom) => given.get(r);

const filler = (r: PRoom) => {
  const s = r.src;
  if (s.kind !== 'office' || r.kind !== 'office' || s.tenant || s.unit || s.home || s.verified || s.space || s.furniture || s.furnishingSet || r.look) return false;
  if (s.name && !/^offices?$/i.test(s.name.trim())) return false;
  if (s.finish && !/^(office|classroom|service)$/.test(s.finish)) return false;
  const u = (s.use ?? '').toLowerCase();
  return !u || /unknown|undocumented|likely/.test(u) || (/offices?\b/.test(u) && !/dean|director|president|head|chair|counsel|advis|clinic|consult|incubator|tenant|client|interview|private/.test(u));
};

const CROWD = 8;

export function mix(s: Site, plan: Plan, fam: Family) {
  const offices = plan.rooms.filter((r) => r.reached && r.kind === 'office');
  if (offices.length < CROWD) return;
  const other = (r: PRoom) => r.doors.map((d) => plan.rooms[d.a === r.i ? d.b : d.a]);
  const fit = fittedOf(plan.floor), promised = new Set(fit?.promised ?? []);
  for (const a of fit?.arrivals ?? []) if (a.named || a.exact) {
    const r = plan.rooms[plan.roomAt(...plan.frame.toLocal(...a.to))];
    if (r) promised.add(r.src.id);
  }
  const free = offices.filter((r) => filler(r) && !promised.has(r.src.id) && r.doors.length === 1 && r.doors[0].kind === 'door' && other(r).every((o) => o && isCirculation(o.kind)) && !plan.links.some((l) => l.room === r.i));
  const want = Math.min(Math.floor(free.length / 2), Math.round(offices.length * 0.35));
  if (want < 1) return;
  const R = makeRng(5, `mix:${s.b.id}:${plan.floor.level}`), list = MIX[fam];
  const taken: XZ[] = [], used = new Map<string, number>(), left = new Set(free);
  const have = (re: RegExp) => plan.rooms.filter((r) => r.reached && re.test(r.src.kind)).length;
  const rest = list.slice(2), k = Math.floor(R() * rest.length), seq = [...list.slice(0, 2), ...rest.slice(k), ...rest.slice(0, k)];
  for (let round = 0; round < 2; round++) for (const id of seq) {
    if (taken.length >= want) return;
    const u = USES[id];
    if ((used.get(id) ?? 0) >= u.most || (u.like && have(u.like) >= (u.role === 'workroom' ? 2 : 1) + (id === 'seminar' ? 1 : 0))) continue;
    let best: PRoom | undefined, bs = -Infinity;
    const mid = (u.size[0] + u.size[1]) / 2;
    for (const r of left) {
      if (r.area < u.size[0] || r.area > u.size[1] || Math.min(rw(r.inner), rd(r.inner)) < u.side) continue;
      const c = rCenter(r.inner), apart = taken.length ? Math.min(30, ...taken.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1]))) : 0;
      const sc = apart + R() * 8 - Math.abs(r.area - mid) * 0.15 + (u.role === 'lounge' || u.role === 'reading' ? r.windows.length : 0);
      if (sc > bs) { bs = sc; best = r; }
    }
    if (!best) continue;
    left.delete(best); taken.push(rCenter(best.inner)); used.set(id, (used.get(id) ?? 0) + 1);
    const finish = u.finish.find((f) => s.L.finishes?.[f]) ?? best.src.finish;
    best.src = { ...best.src, kind: u.kind, name: u.label, use: u.use, finish, furnishings: undefined, capacity: undefined };
    best.kind = normKind(u.kind, plan.host);
    best.label = best.src.number ? `${best.src.number} ${u.label}` : u.label;
    given.set(best, u.role);
  }
}
