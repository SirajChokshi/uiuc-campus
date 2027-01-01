import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { tidyName } from '../nwater/tidy.ts';
import { dist, edgeDist } from '../util.ts';
import { climbName, compassIn, exitLabel, inline, passageLabel, the, type Climb } from './names.ts';
import { isCore, isWay, WAY_NAME, type FloorPlan, type PlanRoom, type PlanWay } from './plan.ts';

export interface WayContext {
  titles?: readonly string[];
  keep?: readonly string[];
}

const isClimb = (k: string): k is Climb => k === 'stairs' || k === 'elevator' || k === 'ramp';
const COMPASS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
const LANDMARKS = /lobby|atrium|lounge|commons|caf[eé]|library|reading room|auditorium|lecture hall|^gym$|fitness|laundry|mail room|game room|ballroom|event hall|dining|food court|^pool$|gallery|waiting room|reception|chapel|sanctuary|theater/;

const placed = (dir: string, base: string) => `${dir[0].toUpperCase()}${dir.slice(1)} ${inline(base)}`;

function core(p: FloorPlan, w: PlanWay): PlanRoom | undefined {
  const re = w.kind === 'elevator' ? /elevat|lift/ : /stair/, reach = w.kind === 'elevator' ? 4 : 5;
  let best: PlanRoom | undefined, bd = reach;
  for (const r of p.rooms) if (re.test(r.kind) && r.area < 150) {
    const d = dist(r.at, w.at);
    if (d < bd && (r.name !== WAY_NAME[w.kind] || !best)) { bd = d; best = r; }
  }
  return best;
}

function given(p: FloorPlan, w: PlanWay, c: WayContext) {
  const said = w.said ?? '';
  if (isClimb(w.kind)) {
    const own = climbName(w.kind, said), room = core(p, w)?.name ?? '';
    if (room && room.toLowerCase().includes(WAY_NAME[w.kind].toLowerCase()) && room !== WAY_NAME[w.kind]) return room;
    return own;
  }
  if (w.kind === 'exit') return exitLabel(said, c.titles, c.keep, w.main);
  if (w.kind === 'door') return passageLabel(said, c.keep, w.beyond ? 'Rest of the building' : 'Passage');
  return said || WAY_NAME[w.kind];
}

function across(list: PlanWay[], base: string): string[] | null {
  const m = /^(north|south|east|west) (.+)$/i.exec(base);
  if (!m) return null;
  const d = m[1].toLowerCase(), upright = d === 'north' || d === 'south', ax = upright ? 0 : 1, gap = list[1].at[ax] - list[0].at[ax];
  if (Math.abs(gap) < 8) return null;
  const [lo, hi] = upright ? [`${d}west`, `${d}east`] : [`north${d}`, `south${d}`];
  return (gap > 0 ? [lo, hi] : [hi, lo]).map((q) => placed(q, m[2]));
}
interface Mark { where: string; room?: PlanRoom; at?: XZ }

function marks(p: FloorPlan): Mark[] {
  const count = new Map<string, number>();
  for (const r of p.rooms) if (r.name && !r.closed) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  const out: Mark[] = [];
  for (const r of p.rooms) {
    if (!r.name || r.closed || count.get(r.name) !== 1 || r.name.length > 22 || isCore(r.kind) || isWay(r.kind) || r.use === 'wet' || r.use === 'service' || r.use === 'living' || r.area < 10) continue;
    const shared = LANDMARKS.test(r.name.toLowerCase());
    if (shared || r.listed && r.area >= 25 && (r.tenant || r.use !== 'study' && r.use !== 'work')) out.push({ where: the(r.name), room: r });
  }
  for (const w of p.ways) if (w.kind === 'exit' && w.main) out.push({ where: 'the main exit', at: w.at });
  return out;
}

function near(m: Mark, at: XZ, reach: number) {
  if (!m.room) return dist(m.at!, at) <= reach ? dist(m.at!, at) : Infinity;
  const b = m.room.box;
  if (at[0] < b.minX - reach || at[0] > b.maxX + reach || at[1] < b.minZ - reach || at[1] > b.maxZ + reach) return Infinity;
  const d = inPolygon(m.room.poly, at[0], at[1]) ? 0 : edgeDist(m.room.poly[0], at[0], at[1]);
  return d <= reach ? d : Infinity;
}

export function nameWays(p: FloorPlan, c: WayContext = p.context ?? {}) {
  p.context = c;
  for (const w of p.ways) { w.said ??= w.name === WAY_NAME[w.kind] || w.name === 'Main exit' ? '' : w.name; w.name = tidyName(w, given(p, w, c), c.keep); }
  const b = p.bounds, mid: XZ = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  const wide = Math.max(3, (b.maxX - b.minX) / 2), deep = Math.max(3, (b.maxZ - b.minZ) / 2), span = Math.max(wide, deep);
  const rx = Math.sqrt(wide * span), rz = Math.sqrt(deep * span), reach = Math.min(11, Math.max(6, span * 0.45));
  let all: Mark[] | undefined;
  const dirOf = (at: XZ, eight: boolean) => {
    const x = (at[0] - mid[0]) / rx, z = (at[1] - mid[1]) / rz;
    if (Math.hypot(x, z) < 0.3) return 'central';
    if (!eight) return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'south' : 'north';
    return COMPASS[(Math.round(Math.atan2(z, x) / (Math.PI / 4)) + 8) % 8];
  };

  const key = (kind: string, n: string) => `${kind}|${n}`;
  const groups = new Map<string, PlanWay[]>();
  for (const w of p.ways) if (w.kind !== 'home') groups.set(key(w.kind, w.name), [...(groups.get(key(w.kind, w.name)) ?? []), w]);
  const taken = new Set(groups.keys());
  for (const list of groups.values()) {
    const { kind, name: base } = list[0], peers = p.ways.filter((w) => w.kind === kind);
    const bare = base === WAY_NAME[kind];
    if (list.length < 2 && !(bare && peers.length > 1)) continue;
    if (kind === 'door' && !/^(?:More rooms|Rest of the building|Passage)$/.test(base)) continue;
    const free = (n: string) => !taken.has(key(kind, n));
    const settled = (names: string[]) => names.length > 0 && names.every((n) => !!n && free(n)) && new Set(names).size === names.length;
    const use = (names: string[]) => list.forEach((w, i) => { if (names[i]) { w.name = names[i]; taken.add(key(kind, w.name)); } });
    all ??= marks(p);
    const by = (others: PlanWay[], far: number) => list.map((w) => all!.filter((m) => !(kind === 'exit' && m.at))
      .map((m) => ({ m, d: Math.min(near(m, w.land, far), near(m, w.at, far)) }))
      .filter((q) => q.d < Infinity && !others.some((o) => o !== w && near(q.m, o.land, far * 1.5) < Infinity))
      .sort((m, n) => m.d - n.d).map((q) => `${base} by ${q.m.where}`).find(free) ?? '');
    const beside = by(list.length < 2 ? peers : list, reach);

    if (kind !== 'exit' && list.length <= 4 && settled(beside)) { use(beside); continue; }
    let dirs: string[] = [];
    if (!compassIn(base)) {
      const options = [false, true].map((eight) => list.map((w) => dirOf(w.at, eight)));
      if (list.length === 2) {
        const dx = list[1].at[0] - list[0].at[0], dz = list[1].at[1] - list[0].at[1];
        if (Math.hypot(dx, dz) > 3) options.push(Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? ['west', 'east'] : ['east', 'west']) : dz > 0 ? ['north', 'south'] : ['south', 'north']);
      }
      const named = options.map((o) => o.map((d) => (kind === 'exit' && d === 'central' ? '' : placed(d, base))));
      const score = (o: string[]) => new Set(o.filter((n) => n && free(n))).size;
      dirs = named.find(settled) ?? (score(named[0]) > score(named[1]) ? named[0] : named[1]);
      if (settled(dirs)) {
        use(kind !== 'exit' && list.length <= 3 && beside.filter(Boolean).length === list.length - 1 ? beside.map((n, i) => n || dirs[i]) : dirs);
        continue;
      }
    }
    const split = list.length === 2 && !dirs.length ? across(list, base) : null;
    if (split && settled(split)) { use(split); continue; }
    const told = list.map((_, i) => beside[i] || (dirs[i] && free(dirs[i]) ? dirs[i] : ''));
    const clash = (i: number) => !beside[i] && told.some((n, j) => j !== i && n === told[i]);
    const further = list.map((w, i) => (clash(i) ? by(list.filter((_, j) => told[j] === told[i]), reach * 1.6)[i] : ''));
    use(told.map((n, i) => further[i] || n));
  }
}
