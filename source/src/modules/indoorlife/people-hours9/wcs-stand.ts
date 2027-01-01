import type { XZ } from '../../../core/data.ts';
import { fillPronouns, firstName, nameGender, roleGender } from '../../characters/api.ts';
import { edgeDist } from '../../interiors/geom.ts';
import { roomIn, type HeroRoom, type HeroSpec } from '../../interiors/hero-spec.ts';
import { yawTo } from '../grid.ts';
import type { GenderPlace } from './gender-place.ts';

type Person = HeroSpec['people'][number];

export const WCS_STAND = {
  interior: 'int_siebel_cs', level: 0,
  poster: [42.03, -3.9] as XZ, origin: [203, -725] as XZ, y: 1.92,
  hosts: [[0.55, -0.85], [1.05, 0.85]] as XZ[],
  deep: 2.4, wide: 1.7,
  reach: 3.8,
};
export const WCS_ROLE = 'wcs_stand';
export const WCS_PLACE: GenderPlace = { gender: roleGender(WCS_ROLE)!, role: WCS_ROLE, closed: true, team: false, label: 'wcs_stand' };

const womanName = (seed: number) => {
  for (let i = 0; ; i++) {
    const n = firstName(WCS_PLACE.gender, seed + i * 31);
    if (nameGender(n) === WCS_PLACE.gender) return n;
  }
};
const first = womanName(211);
let second = womanName(1400);
for (let i = 1; second === first; i++) second = womanName(1400 + i * 7);
export const WCS_NAMES = [first, second];

export function wcsLines(i: number): string[] {
  const me = WCS_NAMES[i % 2], other = WCS_NAMES[(i + 1) % 2];
  return (i % 2 ? [
    `Hi, I’m ${me}! I run the WCS study groups.`,
    `${other} is organizing Thursday’s mentorship mixer. {She} has been planning it for weeks.`,
    `We meet for coding nights every week. ${other} brings the snacks, and {she} never forgets.`,
    `I’m ${me}. ${other} can sign you up for Women in Computer Science.`,
    `I met my mentor at WCS. ${other} says {she} met {hers} here too.`,
  ] : [
    `Hi, I’m ${me}! Welcome to Women in Computer Science.`,
    `Our mentorship mixer is Thursday. ${other} is coming, and {she} would love to meet you.`,
    `I’m ${me}. Ask ${other} about study groups, {she} runs them.`,
    `Women in Computer Science welcomes new members. ${other} can sign you up.`,
    `I met my mentor at WCS. ${other} says {she} met {hers} here too.`,
  ]).map((l) => fillPronouns(l, WCS_PLACE.gender));
}
export const WCS_HELLO = [...wcsLines(0), ...wcsLines(1)];

export const WCS_OFFICE = ['Hi! This is the WCS office. Come on in.', 'We are getting ready for the mentorship mixer on Thursday.', 'Want to join Women in Computer Science? I can tell you more.', 'I am a WCS member. Need a study partner?'];

const hosts = new WeakMap<object, number>();
export const isHost = (p: object) => hosts.has(p);
export const hostNumber = (p: object) => hosts.get(p) ?? 0;

const poster = (origin: readonly [number, number] = WCS_STAND.origin): XZ => [origin[0] + WCS_STAND.poster[0], origin[1] + WCS_STAND.poster[1]];
let at = poster(), floor = WCS_STAND.y;

export function atStand(x: number, z: number, y: number, margin = 0) {
  const out = x - at[0], along = z - at[1];
  return Math.abs(y - floor) < 1.5 && out > -0.3 - margin && Math.hypot(out, along) < WCS_STAND.reach + margin;
}

export function crossesStand(a: XZ, b: XZ, y: number) {
  if (Math.abs(y - floor) >= 1.5) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
  for (let i = 0; i <= n; i++) if (atStand(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, y)) return true;
  return false;
}

export const standSpot = () => ({ at, y: floor });

export function offStand(x: number, z: number): XZ[] {
  const edge = WCS_STAND.reach + 0.5, u = Math.min(Math.max(x, at[0] + 1.5), at[0] + 3);
  return [[u, at[1] + edge], [u + 0.5, at[1] + edge + 1], [u - 0.3, at[1] + edge + 2], [u, at[1] + edge + 3]];
}

export const beforeStand = (x: number, z: number, y: number) => Math.abs(y - floor) < 1.5 && x - at[0] > -0.3 && x - at[0] < 2.4 && Math.abs(z - at[1]) < 1.7;

export const besideStand = (x: number): XZ[] => [[Math.min(Math.max(x, at[0] + 1.5), at[0] + 2), at[1] + 2.4], [at[0] + 2.7, at[1] + 1.8], [at[0] + 2.9, at[1]]];

export const isWcsRole = (role: string | undefined) => !!role && /wcs|women in comput/i.test(role) && roleGender(role) === WCS_PLACE.gender;

export function hostSpots(): { at: XZ; yaw: number }[] {
  const toward: XZ = [at[0] + 3, at[1]];
  return WCS_STAND.hosts.map(([o, s]) => { const q: XZ = [at[0] + o, at[1] + s]; return { at: q, yaw: yawTo(q, toward) }; });
}

export function staffStand(spec: HeroSpec) {
  if (spec.id !== WCS_STAND.interior) return;
  const l = spec.levels.find((q) => q.level === WCS_STAND.level);
  if (!l) return;
  at = poster([spec.origin[0], spec.origin[2]]);
  floor = l.y;
  const had = spec.people.filter(isHost).length;
  for (const p of spec.people) {
    if (isHost(p) || p.level !== l.level || !atStand(p.at[0], p.at[1], p.y)) continue;
    p.at = offStand(p.at[0], p.at[1])[0];
    if (p.anim === 'sit' || p.anim.startsWith('sit_')) { p.anim = 'idle'; p.y = l.y; }
  }
  if (had >= WCS_STAND.hosts.length) return;
  const lobby = roomIn(l, at[0] + 1, at[1], l.y);
  const inLobby = (q: XZ) => !lobby || roomIn(l, q[0], q[1], l.y) === lobby;
  const add = hostSpots().slice(had).map((h, i): Person => {
    const near: XZ = [h.at[0], at[1] + Math.sign(h.at[1] - at[1]) * 0.35];
    const spot = inLobby(h.at) || !inLobby(near) ? h.at : near;
    const p: Person = { at: spot, y: l.y, yaw: yawTo(spot, [at[0] + 3, at[1]]), level: l.level, anim: i ? 'idle' : 'talk', outfit: 'student', room: roomIn(l, spot[0], spot[1], l.y)?.room.id ?? 'ne' };
    hosts.set(p, had + i);
    return p;
  });
  spec.people = [...spec.people, ...add];
}

export const standKept = (id: string, level: number): XZ[] => (id === WCS_STAND.interior && level === WCS_STAND.level
  ? [[at[0] + 0.8, at[1] - 0.9], [at[0] + 0.8, at[1] + 0.9], [at[0] + 1.8, at[1]], [at[0] + 1.8, at[1] - 2.2], [at[0] + 1.8, at[1] + 2.2]] : []);

export const WCS_ROOM = '-1:0211';
const members = new WeakSet<object>();
export const isMember = (p: object) => members.has(p);

export function fillWcs(spec: HeroSpec, wcs: (r: HeroRoom) => boolean) {
  const add: Person[] = [];
  for (const l of spec.levels) for (const r of l.rooms) {
    if (!wcs(r) || spec.people.some((p) => p.level === l.level && roomIn(l, p.at[0], p.at[1], p.y) === r)) continue;
    const seats = (spec.seats ?? []).filter((s) => s.level === l.level && roomIn(l, s.at[0], s.at[1], s.floor ?? s.y) === r);
    const got: Person[] = [];
    for (const s of seats) {
      if (got.length === 2) break;
      if (got.some((q) => Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < 0.7)) continue;
      got.push({ at: s.at, y: s.y, yaw: s.yaw, level: l.level, anim: 'sit', outfit: 'student', room: r.room.id, ...(s.part && { part: s.part }) });
    }
    const c = r.spot.at;
    for (let i = 0; i < 16 && got.length < 2; i++) {
      const d = 0.8 + (i >> 3) * 0.6, a = (i % 8) * Math.PI / 4, at: XZ = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
      if (roomIn(l, at[0], at[1], r.spot.y) !== r || edgeDist(r.room.polygon, at[0], at[1]) < 0.4) continue;
      if (got.some((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 0.8)) continue;
      got.push({ at, y: r.spot.y, yaw: yawTo(at, c), level: l.level, anim: got.length ? 'idle' : 'talk', outfit: 'student', room: r.room.id });
    }
    for (const p of got) { members.add(p); add.push(p); }
  }
  if (add.length) spec.people = [...spec.people, ...add];
}
