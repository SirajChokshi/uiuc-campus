import type { XZ } from '../../../core/data.ts';
import { BAND, HEADROOM, type Direction, type Mark, type Row, type Wayfinding } from '../gen/wayfinding.ts';
import { clamp } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { authorship, settingOf, type Setting } from './fixtures-place.ts';
import type { Floor } from './pass.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function unguided(s: Setting) {
  switch (s.place) {
    case 'house': case 'flats': case 'dorm': case 'hotel': return true;
    case 'shop': return s.area < 2500;
    case 'church': return s.area < 2000;
    case 'works': case 'public': return s.area < 1000;
    default: { const never: never = s.place; return never; }
  }
}

const RANK: Record<Row['icon'], number> = { exit: 0, stairs: 1, place: 2, elevator: 3, rooms: 4, restroom: 5, wing: 6 };
function brief(rows: Row[]): Row[] {
  const out: Row[] = [];
  for (const r of rows.slice().sort((a, b) => RANK[a.icon] - RANK[b.icon])) {
    const host = out.find((o) => o.turn === r.turn);
    if (host && (r.icon === 'exit' || r.icon === 'stairs' || r.icon === 'elevator' || r.icon === 'restroom')) {
      if (r.icon !== 'exit' && !(r.icon === 'stairs' && /stair/i.test(host.text)) && host.also.length < 2) host.also.push(r.icon);
      host.to.push(...r.to);
    } else if (out.length < 2) out.push({ ...r, also: r.also.slice(0, 1), to: [...r.to] });
  }
  return rows.flatMap((r) => out.filter((o) => o.text === r.text && o.turn === r.turn));
}

export function restrain(f: Floor, wf: Wayfinding): Wayfinding {
  const s = settingOf(f), { plan } = f, quiet = unguided(s), lived = s.place === 'flats' || s.place === 'house' || s.place === 'hotel' || s.place === 'dorm';
  const striped = s.place === 'public' && s.area >= 1500;
  const home = (i: number) => !!plan.rooms[i] && s.home(plan.rooms[i]);

  const directions: Direction[] = [];
  if (!quiet) {
    const halls = plan.rooms.reduce((n, r) => n + (isCirculation(r.kind) ? r.area : 0), 0), most = clamp(Math.round(halls / 110), 2, 12);
    const hubs = new Map(wf.junctions.map((J) => [J.at, J]));
    for (const d of wf.directions) {
      const J = hubs.get(d.hub);
      if (!J || (J.weight < 14 && !J.inline) || home(d.room) || directions.length >= most) continue;
      if (directions.some((o) => gap(o.hub, d.hub) < (J.inline ? 26 : 13))) continue;
      const front = brief(d.front), back = brief(d.back), n = Math.max(front.length, back.length);
      if (!n) continue;
      const h = Math.min(d.h, BAND + n * 0.3);
      if (d.ceil === undefined) directions.push({ ...d, front, back, w: Math.min(d.w, 1.7), h, y: Math.max(1.3, Math.min(d.y, d.y + d.h - h)) });
      else directions.push({ ...d, front, back, w: Math.min(d.w, 2), h, y: clamp(Math.min(d.y + d.h, d.ceil - 0.15) - h, Math.min(HEADROOM, d.y), 2.3 + clamp(d.ceil - 4, 0, 4) * 0.15) });
    }
  }

  const marks: Mark[] = [], blades: XZ[] = [];
  const near = (m: Mark, test: (o: Mark) => boolean, d: number) => wf.marks.some((o) => o !== m && o.kind === m.kind && o.room === m.room && test(o) && gap(o.at, m.at) < d);
  for (const m of wf.marks) {
    const wide = m.w / m.h > 2.2, hung = m.ceil !== undefined;
    if (m.kind === 'exit') {
      if (s.place === 'house') continue;
      const w = Math.min(m.w, clamp(m.w * 0.55, 0.5, 0.62));
      marks.push({ ...m, w, h: Math.min(m.h, w / 2.4) });
      continue;
    }
    if (home(m.room)) continue;
    if (m.blade) {
      if (m.kind === 'room' || quiet || (hung && m.ceil! - m.y > 2.2) || blades.some((p) => gap(p, m.at) < 7)) continue;
      blades.push(m.at);
      const w = Math.min(m.w, 0.34), back = hung ? 0 : (m.w - w) / 2;
      marks.push({ ...m, w, h: w, at: [m.at[0] - m.n[1] * back, m.at[1] + m.n[0] * back] });
      continue;
    }
    if (m.kind === 'stairs' || m.kind === 'elevator') {
      if (m.floor) { const k = 0.38; marks.push({ ...m, w: k, h: k, y: m.y + (m.h - k) / 2 }); continue; }
      if (near(m, (o) => !!o.floor, m.w / 2 + 1.6)) continue;
      const w = Math.min(m.w, clamp((m.frame?.w ?? 1.2) * 0.85, 0.8, 1.3));
      marks.push({ ...m, w, h: Math.min(m.h, 0.26), frame: undefined });
      continue;
    }
    if (m.kind === 'restroom') { marks.push(wide ? { ...m, w: Math.min(m.w, 0.9), h: 0.22 } : { ...m, w: 0.32, h: 0.4, y: m.y + (m.h - 0.4) / 2 }); continue; }
    if (wide) {
      if (quiet || lived || (hung && m.ceil! - m.y > 1.8) || near(m, (o) => !o.blade && o.w / o.h <= 2.2 && o.title === m.title, m.w / 2 + 1.6)) continue;
      marks.push({ ...m, w: Math.min(m.w, 1.4), h: Math.min(m.h, 0.26) });
      continue;
    }
    const k = Math.min(1, 0.44 / m.w);
    marks.push({ ...m, w: m.w * k, h: m.h * k, y: m.y + (m.h * (1 - k)) / 2 });
  }

  let directory = wf.directory;
  if (directory && (quiet || directory.ceil !== undefined || home(directory.room))) directory = null;
  else if (directory) { const k = directory.w > 1.5 ? Math.min(1, 1.6 / directory.w) : 0.8; directory = { ...directory, w: directory.w * k, h: directory.h * k, y: directory.y + 0.1 }; }
  return { ...wf, directions, marks, directory, dressed: striped ? wf.dressed : () => false };
}

const UNNAMED = new Set<Kind>(['stairs', 'elevator', 'storage', 'mechanical', 'living', 'bedroom', 'apartment', 'dining_room', 'bathroom', 'kitchen', 'garage']);
const VAGUE = /patio|terrace|courtyard|outdoor|porch|balcony|yard|former|vacant|sales floor|dining (room|area)|seating|open area|unknown|storage|closet|janitor/i;

export function doorSign(f: Floor, signed: Set<number>, d: Door): boolean {
  const s = settingOf(f), a = f.plan.rooms[d.a], b = f.plan.rooms[d.b];
  if (!b || signed.has(a.i)) return false;
  if (authorship(f, a) === 'described' && a.src.space?.signs?.length) return true;
  const shop = !!a.src.tenant && a.src.tenant !== b.src.tenant && !!f.tenant(a.src.tenant);
  if (!shop) {
    if (s.place === 'house' || s.home(a) || s.home(b) || UNNAMED.has(a.kind) || VAGUE.test(a.src.name ?? '')) return false;
    if (!isCirculation(b.kind) && a.kind !== 'restroom' && (s.place === 'shop' || s.area < 800)) return false;
    if (s.place === 'shop' && !isCirculation(b.kind) && b.kind === 'kitchen_pro') return false;
  }
  signed.add(a.i);
  return true;
}

export interface Plaque { x: number; y: number; z: number; w: number; h: number }

export function plaque(f: Floor, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, depth: number): Plaque | null {
  const s = settingOf(f), plan: Plan = f.plan, r: PRoom | undefined = plan.rooms[plan.roomAt(x + nx * 0.3, z + nz * 0.3)];
  const same = { x, y, z, w, h }, scaled = (k: number, lift = 0.5): Plaque => ({ x, y: y + h * (1 - k) * lift, z, w: w * k, h: h * k });
  if (r && authorship(f, r) === 'kept') return same;
  const homely = s.place === 'house' || (!!r && s.home(r));
  if (w === 0.5 && h === 0.21) return homely || r?.kind === 'garage' || (s.place === 'shop' && r?.kind === 'workshop') ? null : scaled(0.9, 0);
  if (w === 0.9 && h === 0.36) return homely ? null : scaled(0.62);
  if (w === 0.46) return scaled(0.85);
  if (w === 3 && h === 0.5 && depth === 0.04) {
    if (homely || !r || r.area < 40) return null;
    return { ...scaled(clamp(Math.sqrt(r.area) / 12, 0.6, 0.8)), y: Math.min(y, 1.9) };
  }
  if (depth === 0.05) return scaled(Math.min(1, 0.34 / h, 2.2 / w), 0);
  if (depth === 0.03 && r) {
    if (r.src.space && !r.src.spaceOf) return same;
    const k = Math.min(1, clamp(0.3 + Math.sqrt(r.area) * 0.012, 0.34, 0.5) / h, 3 / w);
    let at = Math.min(y, Math.max(2.3, r.h * 0.55));
    for (const it of plan.items) if (it.room === r.i && Math.hypot(it.x - x, it.z - z) < (w * k) / 2 + 0.4) at = Math.min(y, Math.max(at, it.y + it.h + 0.15));
    return { x, y: at, z, w: w * k, h: h * k };
  }
  return same;
}
