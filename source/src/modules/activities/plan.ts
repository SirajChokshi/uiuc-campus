import { tellMileage } from './controls/units.ts';
import type { XZ } from '../../core/data.ts';
import { wrapAngle } from '../../core/geo.ts';
import { decideGender, personaOf, placeGender, roleGender, type Anim, type Appearance, type Gender } from '../characters/api.ts';
import { roleAt as fareRole } from './cabby-core/gender.ts';
import type { CabinRoom, VehicleKind } from '../vehicles/api.ts';
import type { ActivityInfo } from './api.ts';
import { laidOut } from './clearance/layout.ts';
import { seedsFor } from './fire-scout/seeds.ts';
import { FOOD, SNACKS, type Buff } from './goods.ts';
import { driveFrom, driveLength } from './njobs/oneway.ts';
import { dist, Path } from './graph.ts';
import { LANDMARKS } from './landmarks.ts';
import { gist, inHours, type Almanac, type Lore } from './lore.ts';
import { shopMenu } from './menu.ts';
import { nearbyKitchen } from './njobs/kitchens.ts';
import { customTurn, servingOnly } from './play-fix/deliver/openkitchens.ts';
import type { PackHost, PlanScript, StepScript } from './packs.ts';
import { hostLook } from './missions/regulars.ts';
import { namesFor, personLook, roleAt, type Who } from './persona.ts';
import { isClassroom, namesOf, pick, rngFrom, type Site, type Sites } from './sites.ts';

export type Kind = 'intro' | 'delivery' | 'street_race' | 'bike_race' | 'tour' | 'collectibles' | 'taxi' | 'dash' | 'photo';

export interface Step {
  type: 'go' | 'gate' | 'stop' | 'photo' | 'buy' | 'collect' | 'ritual' | 'custom';
  script?: StepScript;
  text: string;
  at: XZ;
  radius: number;
  site?: Site;
  yaw?: number;
  width?: number;
  s?: number;
  finish?: boolean;
  time?: number;
  npc?: { at: XZ; yaw: number; appearance: Appearance; anim: Anim;   name?: string };
  intro?: [string, string];
  done?: [string, string];
  pay?: number;
  progress?: string;
  gift?: string;
  lore?: string[];
  act?: string;
  buff?: Buff;
  refill?: boolean;
  quiet?: boolean;
}

export interface Plan {
  script?: PlanScript;
  steps: Step[];
  reward: number;
  bonus?: number;
  time?: number;
  from?: XZ;
  finale?: [string, string];
  vehicle?: { kind: VehicleKind; at: XZ; yaw: number; seat: boolean; color?: string; room?: CabinRoom };
  course?: Path;
  ghost?: number[];
}

export interface Activity extends ActivityInfo { pack?: boolean; available?(host: PackHost): boolean; kind: Kind; plan(from: XZ, attempt: number, rng: () => number): Plan | null; dynamic: boolean; timed: boolean;   themed?: boolean }

export const COLORS: Record<Kind, string> = {
  intro: '#ffb020', delivery: '#ff7a1a', street_race: '#e8414f', bike_race: '#2fd08a', tour: '#3d9bff',
  collectibles: '#f5c518', taxi: '#a8e63a', dash: '#b46cff', photo: '#22d3e0',
};

const yawTo = (a: XZ, b: XZ) => Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
const LIVING = /dorm|residen|apartment|fraternity|sorority|greek/;
const CLASS = /^(academic|university|college|classroom|education|educational|lecture)/;
const ANYPLACE = /dorm|residen|apartment|academic|university|library|stadium|arena|commercial|retail|office|cultur|athlet|venue|civic/;
const FARES = /^(dorm|academic|university|library|stadium|arena|cultur|venue)/;

const ORDERS = ['a late lunch', 'a study-group feast', 'a surprise dinner', 'a stack of takeout', 'an extra-large combo', 'tonight’s special'];
const THANKS = ['You saved my day. Thank you!', 'Still warm? You’re a legend.', 'Perfect timing, I was starving.', 'My hero. Enjoy the tip!', 'That was fast. Thanks!'];
const RIDERS = ['Maya', 'Dev', 'Jordan', 'Priya', 'Marcus', 'Lena', 'Omar', 'Grace', 'Theo', 'Nadia'];
const CHATTER = ['Are you my Cabby?', 'No rush, I just love the view.', 'I think I left my charger. Never mind, let’s go.', 'First fare of the day? Lucky me.', 'Take the scenic route. Or don’t!'];

const student = (rng: () => number, extra: Partial<Appearance> = {}, who?: Who): Appearance => personLook({ seed: Math.floor(rng() * 1e6), outfit: 'student', backpack: true, ...extra }, who);

export interface PlannerCtx { found(id: string): boolean; collectibles: Site[]; kitchen?(): Site | undefined; lore?: Almanac; hour?(): number; learned?(id: string): boolean;   given?(what: 'gift' | 'cash'): boolean }

export interface Ritual { lore: Lore; act: string; buff: Buff }
const SPIRIT: Buff = { name: 'School spirit', seconds: 150, stamina: 5 };
export const LUCK: Buff = { name: 'Good luck', seconds: 300, stamina: 1.5 };
export function rituals(lore?: Almanac): Ritual[] {
  const out: Ritual[] = [];
  for (const l of lore?.placed ?? []) {
    const t = `${l.name} ${l.text}`, cheer = /answers? ([A-Z](?:-[A-Z]){1,5})/.exec(t)?.[1];
    let act = '';
    if (/tradition|custom/.test(l.kind)) {
      const rub = /rub(?:bing|s)? (.+?nose|.+?foot|.+?toe)/i.exec(l.name)?.[1];
      if (rub && /luck/i.test(l.text)) { out.push({ lore: l, act: `Rub ${rub} for luck`, buff: LUCK }); continue; }
      if (/sing requested|sing .*songs/i.test(l.text)) act = `Request a song (${l.name})`;
      else if (/ghost stor/i.test(l.name)) act = 'Listen to a ghost story';
    } else if (cheer) act = `Answer the cheer: ${cheer}!`;
    if (act) out.push({ lore: l, act, buff: SPIRIT });
  }
  return out;
}

const PACE = { foot: 5.8, dash: 4.1, walk: 4.2, drive: 11, traffic: 7.5 };
const allowance = (d: number, pace: number, slack: number) => Math.ceil(d / pace + slack);
const five = (v: number) => Math.max(5, Math.round(v / 5) * 5);
const wage = (seconds: number, rate = 1) => five((15 + seconds * 0.9) * rate);
const along = (sites: Sites, mode: 'legal' | 'walk', a: XZ, b: XZ, rough = false) => {
  const d = dist(a, b), len = (rough ? 0 : mode === 'legal' ? driveLength(sites.graph(mode), a, b) : sites.graph(mode).route(a, b)?.length) || d * 1.35;
  return Math.min(Math.max(d * 1.2, len), d * 3 + 100);
};

const go = (site: Site, text: string, extra: Partial<Step> = {}): Step => ({ type: 'go', text, at: site.at, radius: 6, site, ...extra });

function greeter(sites: Sites, at: XZ, from: XZ, appearance: Appearance, anim: Anim = 'wave'): Step['npc'] {
  const y = yawTo(at, from) + Math.PI / 2, p = sites.open([at[0] - Math.sin(y) * 2.2, at[1] - Math.cos(y) * 2.2], 10, 0.8);
  return { at: p, yaw: yawTo(p, from), appearance: hostLook(appearance), anim };
}

const nearest = <T extends { at: XZ }>(items: T[], p: XZ) => [...items].sort((a, b) => dist(a.at, p) - dist(b.at, p));

function chain(pool: Site[], n: number, maxLeg: number) {
  const out = pool.slice(0, 1), rest = pool.slice(1);
  while (out.length < n && rest.length) {
    const cur = out[out.length - 1].at;
    rest.sort((a, b) => dist(a.at, cur) - dist(b.at, cur));
    if (dist(rest[0].at, cur) > maxLeg && out.length >= 3) break;
    out.push(rest.shift()!);
  }
  return out;
}

function cutBacktracks(p: Path) {
  for (let s = 20; s < p.length - 20; s += 5) {
    const u = p.sample(s - 10), v = p.sample(s + 10);
    if (u.dx * v.dx + u.dz * v.dz < -0.8) return new Path([...p.points.filter((_p, j) => p.s[j] < s - 12), { at: u.at, width: u.width }]);
  }
  return p;
}

const trim = (p: Path, from: number, to: number) => new Path([p.sample(from), ...p.points.filter((_p, j) => p.s[j] > from + 2 && p.s[j] < to - 3), p.sample(to)].map(({ at, width }) => ({ at, width })));
const bendAt = (c: Path, s: number, w: number) => { const a = c.sample(s - w), b = c.sample(s + w); return 1 - (a.dx * b.dx + a.dz * b.dz); };

function paceProfile(c: Path, top: number, corner: number) {
  const n = Math.max(2, Math.ceil(c.length / 5)), v: number[] = [];
  for (let i = 0; i < n; i++) v.push(top - (top - corner) * Math.min(1, bendAt(c, i * 5 + 2.5, corner * 1.6) * 1.3));
  const acc = corner * 0.5;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 12 * 5));
  v[0] = Math.min(v[0], 4);
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * 5));
  return v;
}

function raceSteps(course: Path, car: boolean): Step[] {
  const L = course.length, spacing = car ? 170 : 110, lead = car ? 28 : 14, w = car ? 18 : 10, gap = car ? 90 : 55;
  const settle = (s: number) => {
    let best = s, low = Infinity;
    for (let o = -w; o <= w * 1.5; o += w / 3) { const k = bendAt(course, s + o, w * 0.8) + Math.abs(o) * 0.002; if (k < low) { low = k; best = s + o; } }
    return best;
  };
  const turns: number[] = [];
  for (let s = w; s < L - w; s += 4) {
    const k = bendAt(course, s, w);
    if (k > 0.45 && k >= bendAt(course, s - 4, w) && k >= bendAt(course, s + 4, w)) turns.push(s);
  }
  const at: number[] = [];
  turns.forEach((t, i) => {
    const next = turns[i + 1] ?? Infinity, s = settle(t + Math.min(lead, (next - t) / 2));
    if (next - t < gap * 0.8 || s < spacing * 0.5 || s > L - gap || s - (at[at.length - 1] ?? 0) < gap) return;
    at.push(s);
  });
  const filled: number[] = [];
  let prev = 0;
  for (const s of [...at, L]) {
    const parts = Math.max(1, Math.round((s - prev) / spacing));
    for (let k = 1; k < parts; k++) filled.push(settle(prev + ((s - prev) * k) / parts));
    filled.push(s); prev = s;
  }
  return filled.map((s, i) => {
    const c = course.sample(s), finish = i === filled.length - 1, a = course.sample(s - 5).at, b = course.sample(s + 5).at;
    const width = car ? Math.min(16, Math.max(8, c.width + 1)) : Math.min(7, Math.max(4.5, c.width + 2.5));
    return { type: 'gate', at: c.at, s, finish, yaw: yawTo(a, b), width,
      radius: car ? Math.max(10, width / 2 + 4) : 7, text: finish ? 'Cross the finish line' : car ? 'Drive through the checkpoints' : 'Ride through the checkpoints', progress: `${i}/${filled.length}` };
  });
}

export function buildActivities(sites: Sites, pc: PlannerCtx): Activity[] {
  const list: Activity[] = [];
  const { spawn, landmarks } = sites;
  const b = sites.data.manifest.bounds;
  const big = (b.maxX - b.minX) * (b.maxZ - b.minZ) > 4e6;
  const add = (id: string, kind: Kind, name: string, description: string, at: XZ, reward: number, plan: Activity['plan'], dynamic = false, themed = false) => {
    const sample = plan(at, -1, rngFrom(id));
    if (!sample) return false;
    if (dynamic) reward = Math.round((sample.reward + sample.steps.reduce((t, s) => t + (s.pay ?? 0), 0)) / 5) * 5;
    if (!dynamic && list.some((a) => a.name === name)) name += ` (${list.filter((a) => a.kind === kind).length + 1})`;
    list.push({ id, kind, name, description, color: COLORS[kind], timed: !!sample.time || sample.steps.some((s) => s.time), at: themed || kind === 'intro' ? spawn : sites.claim(at, big && dynamic ? 30 : 14), reward, done: false, plan, dynamic, ...(themed ? { themed } : {}) });
    return true;
  };
  const spread = <T extends { at: XZ }>(items: T[], n: number, gap: number) => {
    const out: T[] = [];
    for (const t of nearest(items, spawn)) if (out.length < n && out.every((o) => dist(o.at, t.at) > gap)) out.push(t);
    return out;
  };
  const anyKnown = landmarks.filter((l) => l.known).length >= 5;
  const famed = anyKnown ? landmarks.filter((l) => l.known) : landmarks;
  const lore = pc.lore, hour = () => pc.hour?.() ?? 12, late = () => inHours([21, 4], hour());
  const where = (p: XZ) => nearest(famed.filter((l) => dist(l.at, p) < 250), p)[0]?.name ?? sites.streetAt(p) ?? 'campus';

  add('intro', 'intro', 'Welcome to campus', 'Meet your orientation leader and learn the ropes.', spawn, 50, (from, _n, rng) => {
    const inside = sites.solidAt(...from);
    const start = (inside && sites.building(inside)?.at) || from;
    const home = dist(start, spawn) < 20, yaw = home ? sites.data.manifest.spawn.yaw : rng() * 6.28;
    const gem = pc.collectibles.filter((c) => !pc.found(c.id) && dist(c.at, start) > 20 && dist(c.at, start) < 120).sort((a, b) => dist(a.at, start) - dist(b.at, start))[0];
    const turn = gem ? wrapAngle(yawTo(start, gem.at) - yaw) : 0;
    const meet = sites.nearby(start, 12, 16, yaw + (home ? (turn > 0 ? -0.25 : 0.25) : turn));
    const gift = pc.given?.('gift') ? undefined : 'energy', hello = gift ? 'Welcome to campus! Take an energy drink, on me.' : 'Good to see you again!';
    const steps: Step[] = [{ type: 'go', text: 'Meet Casey (WASD to walk)', at: meet, radius: 3.5, gift, quiet: true,
      intro: ['Casey', 'Over here! You must be new. Come say hi.'],
      npc: { at: meet, yaw: yawTo(meet, start), appearance: hostLook({ seed: 4127, outfit: 'staff', shirt: '#ff5f05' }), anim: 'wave', name: 'Casey' } }];
    if (gem) steps.push({ type: 'collect', text: 'Grab the keepsake (hold Shift to run)', at: gem.at, radius: 3.5, site: gem,
      intro: ['Casey', `${hello} See that orange I? There are ${pc.collectibles.length} of them hidden around here.`] });
    const last = gem?.at ?? meet;
    const shop = (home ? sites.treatStop() : undefined) ?? sites.treatStop(last, 0);
    if (shop) {
      const cash = !pc.given?.('cash'), name = shop.business.name, the = shop.host && `${/(store|center|centre|union|library|building|lab|club)$/i.test(shop.host) && !/^the /i.test(shop.host) ? 'the ' : ''}${shop.host}`;
      if (cash) steps[steps.length - 1].pay = 15;
      const spot = sites.beforeFront(shop);
      steps.push({ type: 'buy', text: `Get a treat at ${name}${the ? ` in ${the}` : ''} (press E)`, at: spot, radius: 5, site: { ...sites.shopSite(shop), at: spot },
        intro: ['Casey', `${cash ? `Here’s $15 for ${name}` : `Treat yourself at ${name}`}${the ? `, inside ${the}` : ''}. Food patches you up and coffee keeps you running.`] });
    } else {
      const sight = nearest(landmarks.filter((l) => dist(l.at, last) > 30), last)[0];
      if (sight) steps.push(go(sight, `Take a look at ${sight.name}`, { radius: 8, intro: ['Casey', `${gem ? '' : `${hello} `}Stretch your legs and head over to ${sight.name}.`] }));
    }
    steps[steps.length - 1].done = ['Casey', `You’re all set! Press M for the map. Your phone (P) has jobs, races and tours${lore?.all.length ? ', plus a journal for what you discover' : ''}.`];
    return { steps, reward: 50 };
  }, true);

  const food = sites.shops.filter((s) => FOOD.has(s.kind));
  const kitchens = (food.length ? food : sites.shops.filter((s) => SNACKS.has(s.kind))).map((s) => sites.shopSite(s));
  const kitchenOf = new Map(food.map((s) => [s.business.id, s]));
  const favorite = (id: string) => { const s = kitchenOf.get(id); const l = s && lore?.ofShop(s); return l?.find((q) => inHours(q.hours, hour())); };
  const specialty = (id: string, rng: () => number) => {
    const s = kitchenOf.get(id), m = s?.business.offerings?.length ? shopMenu(s.kind, s.business).entries.filter((e) => e.local && (e.item.health ?? 0) >= 30 && !/menu|dish(es)?$|food$|meals?$|specials?$/i.test(e.item.name)) : [];
    return m.length ? pick(m, rng).item.name : '';
  };
  const studySpot = lore?.placed.find((l) => l.hours && /deliver/i.test(l.text) && !l.shop);
  spread(kitchens, big ? 4 : 1, 700).forEach((k, i) => {
    add(`delivery-${i}`, 'delivery', 'Food delivery run', 'Pick up an order from a nearby kitchen and deliver it to two customers while it’s hot.', sites.aside(k.at), 60, (from, n, rng) => {
      const open = sites.fence ? kitchens.filter((q) => sites.within(q.at)) : kitchens;
      if (!open.length) return null;
      const close = nearest(open, from).slice(0, n > 0 ? 4 : 1);
      const standIn = pc.kitchen?.() ? undefined : nearbyKitchen(sites, from, dist(close[0].at, from), n, rng);
      const reach = dist(close[0].at, from) + 120, around = n > 0 && rng() < 0.65 ? nearest(open.filter((q) => dist(q.at, from) < reach), from) : [];
      const stars = around.filter((q) => favorite(q.id));
      const known = (stars.length ? stars : around.filter((q) => kitchenOf.get(q.id)?.business.offerings?.length)).slice(0, 4);
      const kitchen = pc.kitchen?.() ?? standIn ?? (known.length ? pick(known, rng) : n <= 0 && dist(from, k.at) < 150 && kitchens.includes(k) ? k : pick(close.filter((q) => dist(q.at, from) < dist(close[0].at, from) + 100), rng));
      const dish = specialty(kitchen.id, rng), order = dish ? `an order from ${kitchen.name} (${dish})` : `${pick(ORDERS, rng)} from ${kitchen.name}`, tip = favorite(kitchen.id);
      const study = studySpot && sites.within(studySpot.site!.at) && inHours(studySpot.hours, hour()) && dist(studySpot.site!.at, kitchen.at) < 450 ? studySpot : undefined;
      const drops: Site[] = [];
      for (let j = 0; j < 2; j++) {
        const prev = drops[j - 1]?.at ?? kitchen.at;
        const avoid = [kitchen.at, ...drops.map((s) => s.at)];
        const far = n > 0 ? 260 : 200, walk = n < 0 ? () => 0 : sites.graph('walk').reachFrom(prev, far * 1.5);
        const fresh = (s: Site) => avoid.every((a) => dist(a, s.at) > 50) && walk(s.at) < far * 1.5;
        const halls = sites.buildingsAround(prev, 110, far, /^dorm/, 6).filter(fresh), flats = halls.length >= 2 ? [] : sites.buildingsAround(prev, 110, far, LIVING, 8).filter(fresh);
        const opts = halls.length && (rng() < 0.6 || !flats.length) ? halls : flats;
        const d = study && customTurn(n) && j === 1 ? study.site : opts.length ? pick(opts, rng) : sites.destination(prev, 110, far, LIVING, rng, avoid);
        if (d) drops.push(d);
      }
      if (!drops.length) return null;
      let prev = kitchen.at, total = 0;
      const steps: Step[] = [go(kitchen, `Pick up ${order}`, { refill: true, progress: `0/${drops.length}`, ...(tip ? { lore: [tip.id], done: [kitchen.name, gist(tip.text)] as [string, string] } : {}), npc: greeter(sites, kitchen.at, from, student(rng, { outfit: 'staff', backpack: false }, { role: 'kitchen staff' }), 'interact') })];
      drops.forEach((d, j) => {
        const leg = along(sites, 'walk', prev, d.at, n < 0), part = wage(leg / PACE.foot); total += part;
        steps.push(go(d, `Deliver to ${d.name}`, { time: allowance(leg, PACE.walk, 18), progress: `${j}/${drops.length}`, npc: greeter(sites, d.at, prev, student(rng, {}, { role: roleAt('customer', d.name) })), done: study && customTurn(n) && d === study.site ? ['Tired student', 'You made it! I came down the moment you texted.'] : ['Customer', pick(THANKS, rng)], lore: study && customTurn(n) && d === study.site ? [study.id] : undefined, pay: j < drops.length - 1 ? five(part * 0.6) : 0 }));
        prev = d.at;
      });
      const reward = five(total - steps.reduce((t, s) => t + (s.pay ?? 0), 0)) + (study && customTurn(n) ? 20 : 0);
      return { steps, reward, bonus: five(total * 0.4) };
    }, true);
  });
  for (const a of list) if (a.kind === 'delivery') a.plan = servingOnly(sites, kitchens, a.plan);

  const homes = (sites.data.homes ?? []).map((h) => { const hb = sites.geo.buildings.get(h.buildingId); const s = hb && sites.building(hb); return s ? { ...s, name: h.name } : null; }).filter((s): s is Site => !!s);
  const dashFrom: Site[] = [];
  const central = nearest(landmarks.slice(0, 12), spawn);
  for (const s of [...(homes.every((h) => dist(h.at, spawn) > 300) ? central.slice(0, 1) : []), ...homes, ...central])
    if (dashFrom.length < (big ? Math.max(2, homes.length) : 1) && (homes.includes(s) || dashFrom.length < 2) && dashFrom.every((o) => dist(o.at, s.at) > 300) && sites.buildingsAround(s.at, 120, 500, CLASS, 1).length) dashFrom.push(s);
  const rush = lore?.find(/passing period|between classes/i), minutes = rush && /(\d+)[ -]minute|\b(ten|five|fifteen)[ -]minute/i.exec(`${rush.name} ${rush.text}`);
  const gap = rush && minutes ? [rush, `${(minutes[1] ?? minutes[2]).toLowerCase().replace('ten', '10')} minutes`] as const : undefined;
  const called = new Map<string, readonly [string, string]>(), nicknames = new Map<string, readonly [string, string]>();
  for (const l of lore?.all ?? []) for (const m of l.text.matchAll(/"([A-Z]{2,5})" for the ([A-Z][\w ]+)/g)) called.set(m[2].trim().toLowerCase(), [m[1], l.id]);
  for (const l of lore?.all ?? []) for (const m of l.text.matchAll(/the ([A-Z][\w ]+?), known as ([A-Z]{2,5})\b/g)) called.set(m[1].toLowerCase(), [m[2], l.id]);
  if (called.size) for (const b of sites.buildings) { const c = namesOf(b).map((n) => called.get(n)).find(Boolean); if (c) nicknames.set(b.id, c); }
  const lecture = sites.buildings.filter(isClassroom).length >= 5;
  const tiers = lecture ? [[130, 320, isClassroom], [80, 600, isClassroom]] as const : [[130, 320, isClassroom], [80, 750, isClassroom], [120, 420, undefined], [60, 900, undefined]] as const;
  dashFrom.forEach((home, i) => add(`dash-${i}`, 'dash', 'Late for class', 'You overslept. Dash to lecture before the doors close.', home.at, 50, (here, n, rng) => {
    let wide: Site[] = [], from = here;
    const look = () => { for (const [lo, hi, only] of tiers) if ((wide = sites.buildingsAround(from, lo, hi, CLASS, 12, only)).length) break; };
    look();
    if (lecture && !wide.length) { from = nearest(sites.fence ? dashFrom.filter((q) => sites.within(q.at)) : dashFrom, here)[0]?.at ?? here; look(); }
    if (lecture && !wide.length) return null;
    const brisk = wide.filter((s) => dist(s.at, from) < 330), halls = brisk.length ? brisk : nearest(wide, from).slice(0, 3);
    const hall = halls.length ? (n > 0 ? pick(halls, rng) : halls[Math.min(1, halls.length - 1)]) : sites.destination(from, 120, 400, ANYPLACE, rng);
    if (!hall) return null;
    const route = n < 0 ? null : sites.graph('walk').route(from, hall.at);
    const d = dist(from, hall.at), len = Math.min(Math.max(d * 1.3, (route?.length ?? 0) + (route ? 15 : 0)), d * 2.2 + 80);
    const nick = hall.buildingId ? nicknames.get(hall.buildingId) : undefined;
    const bell = gap && n % 3 === 1 ? [` This campus gives you just ${gap[1]} between classes.`, gap[0].id] : undefined;
    return { ...(from !== here ? { from } : {}), steps: [go(hall, `Get to your lecture in ${nick ? `${hall.name} (${nick[0]})` : hall.name}`, { radius: 7, refill: true, lore: [bell?.[1], nick?.[1]].filter((q): q is string => !!q), intro: ['Text from your study buddy', `Lecture’s about to start in ${nick?.[0] ?? hall.name}.${bell?.[0] ?? ''} Hold Shift and run!`] })],
      time: allowance(len, PACE.dash, 15), reward: wage(len / PACE.foot), bonus: five(wage(len / PACE.foot) * 0.4) };
  }, true));

  const stadium = landmarks.find((l) => LANDMARKS[l.rank ?? -1]?.stadium) ?? landmarks.find((l) => l.buildingId && sites.geo.buildings.get(l.buildingId)?.kind === 'stadium');
  const anchors: XZ[] = [spawn];
  if (big) {
    if (stadium) anchors.push(stadium.at);
    for (const l of nearest(landmarks.slice(0, 30), spawn).slice(4)) if (anchors.every((a) => dist(a, l.at) > 850)) anchors.push(l.at);
  }
  const races = (kind: 'street_race' | 'bike_race') => {
    const car = kind === 'street_race', g = sites.graph(car ? 'car' : 'bike');
    const starts: XZ[] = [];
    for (const a of anchors) {
      if (starts.length >= (big ? 3 : 1)) break;
      const i = starts.length, tier = (car ? [1, 1.3, 1.6] : [1, 1.15, 1.3])[i], cap = (car ? [1400, 1750, 2100] : [520, 640, 800])[i], origin = car ? a : sites.outsideVista(a);
      const legLen = (car ? 420 : 200) * tier, minLen = car ? 350 : 200;
      let raw: Path | null = null, top = Infinity, win = -1;
      const seeds = seedsFor(g, origin, `${kind}${i}`, legLen);
      for (const k of seeds.tries) {
        const c = g.course(origin, 4, legLen, rngFrom(`${kind}${i}.${k}`));
        let q = c && cutBacktracks(c);
        if (q && q.length > cap) q = trim(q, 0, cap);
        if (!q || q.length < minLen) continue;
        let bends = 0;
        for (let s = 15; s < q.length - 15; s += 15) { const u = q.sample(s - 12), v = q.sample(s + 12); bends += 1 - (u.dx * v.dx + u.dz * v.dz); }
        const ideal = Math.min(cap, legLen * 3), score = (Math.abs(q.length - ideal) / ideal) * 4 + (bends / (q.length / 100)) * (car ? 1 : 2) + (car && bends < 1.5 ? 1 : 0);
        if (score < top) { top = score; raw = q; win = k; }
      }
      seeds.won(win);
      if (!raw) continue;
      let grid = 25;
      while (grid < raw.length * 0.2 && bendAt(raw, grid + 20, 20) > 0.3) grid += 10;
      const course = trim(raw, grid, raw.length - 12);
      const p0 = course.sample(0), p1 = course.sample(12);
      if (starts.some((s) => dist(s, p0.at) < 600)) continue;
      starts.push(p0.at);
      const yaw = yawTo(p0.at, p1.at);
      const km = tellMileage(`${kind}-${i}`, course.length), vehicle: VehicleKind = car ? 'sports' : 'bike';
      const home = nearest(famed.filter((l) => dist(l.at, p0.at) < 450), p0.at)[0]?.name ?? where(p0.at);
      const street = sites.geo.nearestRoad(...p1.at, 20, (r) => !!r.name)?.road.name ?? home;
      const ghost = car ? paceProfile(course, [17, 19.5, 22][i], 8 + i * 1.5) : paceProfile(course, [6.2, 6.9, 7.6][i], 4.5);
      const par = ghost.reduce((t, v) => t + 5 / v, 0), reward = wage(par, [0.9, 1, 1.1][i]);
      const theme = car ? parades.find((l) => course.project(l.site!.center).d < (l.site!.size > 60 ? 220 : 150)) : undefined;
      if (theme) parades.splice(parades.indexOf(theme), 1);
      const cheer = theme && rites.find((r) => r.act.startsWith('Answer') && dist(r.lore.site!.center, theme.site!.center) < 1200)?.act.split(': ')[1];
      const gates = raceSteps(course, car);
      if (theme) gates[gates.length - 1].lore = [theme.id];
      add(`${kind}-${i}`, kind, theme ? `Street race: ${theme.name.replace(/ week and parade$/i, ' Parade')}` : `${car ? 'Street race' : 'Bike race'}: ${street}`, `${theme ? `${gist(theme.text)} ` : ''}${km} of checkpoints around ${home} ${car ? 'in a borrowed sports car' : 'on a borrowed bike'}. ${['An easy first run. ', '', 'Fast ghost. '][i]}${car ? '' : 'Hold Shift to pedal harder. '}Beat the ghost for a bonus.`,
        [p0.at[0] - p0.dz * (p0.width / 2 + 2), p0.at[1] + p0.dx * (p0.width / 2 + 2)], reward, () => ({
          steps: gates, finale: cheer ? ['The crowd', cheer] : undefined,
          course, reward, bonus: five(reward * 0.5), time: Math.ceil(par * 1.5 + 15), ghost,
          vehicle: { kind: vehicle, at: car ? [p0.at[0] - p0.dz * p0.width * 0.22, p0.at[1] + p0.dx * p0.width * 0.22] : p0.at, yaw, seat: true, color: car ? '#e84a27' : '#13294b' },
        }));
    }
  };
  const rites = rituals(lore);
  const parades = (lore?.placed ?? []).filter((l) => l.group === 'Events' && /parade|car show|motorcade/i.test(l.name));
  races('street_race');
  races('bike_race');

  const fares = famed.filter((l) => l.size > 5);
  const isVenue = (q: { name?: string }) => !!q.name && !/annex|office|services|comput|survey|research|admin|admissions|records|safety|#|[A-Z] & [A-Z]$|fabricat|testing|facilit(y|ies)$|headhouse|greenhouse|radiation|nuclear/i.test(q.name);
  const safeRide = lore?.find(/safe.?ride/i);
  const cabs = spread(landmarks.slice(0, 15).filter((l) => sites.curb(l.at) && !sites.inVista(l.at)), big ? 2 : 1, 900);
  if (!cabs.length && sites.curb(spawn)) cabs.push({ id: 'spawn', name: 'campus', at: spawn, center: spawn, size: 5 });
  type Stop = [Site, NonNullable<ReturnType<Sites['curb']>>, number];
  const curbs = new Map<string, ReturnType<Sites['curb']>>();
  const curbOf = (l: Site) => {
    const id = `${Math.round(l.at[0])},${Math.round(l.at[1])}`;
    let k = curbs.get(id);
    if (k === undefined) curbs.set(id, (k = sites.curb(l.at)));
    return k;
  };
  const NO_RIDE = /hydrogen|liquefier|police|jail|shelter|funeral|mortuar|cemetery|hospital|counsel|clinic|emergency|church|chapel|nuclear|radiation|connector$|^Z(-\d)? Building|pavilion$/i;
  const stopsNear = (prev: XZ, avoid: XZ[], road: (p: XZ) => number, pool: Site[], near: number, far: number): Stop[] => {
    const out: Stop[] = [];
    for (const l of pool) {
      if (dist(l.at, prev) > far || !sites.within(l.at) || NO_RIDE.test(l.name) || avoid.some((v) => dist(v, l.at) <= 60)) continue;
      const k = curbOf(l);
      if (!k) continue;
      const crow = dist(k.lane, prev), len = Math.max(road(k.lane), crow);
      if (crow <= 60 || len < near || len > far || len > crow * 2.5 + 150) continue;
      if (out.some((o) => dist(o[1].lane, k.lane) < 35 || o[0].name === l.name)) continue;
      out.push([l, k, len]);
    }
    return out;
  };
  cabs.forEach((c, i) => add(`taxi-${i}`, 'taxi', 'Cabby shift', 'Borrow a car, pick up three passengers and drive them where they need to go.', c.at, 120, (from, n, rng) => {
    const cab = sites.curb(from, 300) ?? sites.curb(c.at);
    if (!cab) return null;
    const steps: Step[] = [];
    let prev = cab.lane;
    const visited: XZ[] = [];
    let fare: Gender;
    const fareFits = (l: { name?: string }) => (placeGender(l.name) ?? fare) === fare;
    const choose = (ride: boolean, first: boolean): Stop | null => {
      const [near, far] = ride ? [220, 520] : [80, 300], road = driveFrom(sites.graph('legal'), prev, 800), roams = dist(prev, cab.lane) > 350;
      const look = (pool: Site[], hi: number, lo = near) => stopsNear(prev, visited, road, pool.filter(fareFits), lo, hi);
      const join = (to: Stop[], more: Stop[]) => { for (const o of more) if (to.every((s) => dist(s[1].lane, o[1].lane) >= 35 && s[0].name !== o[0].name)) to.push(o); return to; };
      const build = (hi: number, kinds: RegExp, limit: number) => sites.buildingsAround(prev, near * 0.8, hi, kinds, limit, (q) => isVenue(q) && fareFits(q));
      const topUp = (hi: number, kinds: RegExp) => join(all, look(build(hi, kinds, 24), hi).sort((a, b) => a[2] - b[2]).slice(0, 5));
      const stars = look(fares, far);
      let all = join([...stars], look(build(far, FARES, 24), far));
      if (!ride && n > 0 && all.length < 6) { join(stars, look(fares, 400)); join(all, stars); join(all, look(build(400, FARES, 28), 400)); }
      if (all.length < 3) {
        const hi = ride ? far : 500;
        if (!ride) { join(stars, look(fares, hi)); join(all, stars); topUp(hi, FARES); }
        if (all.length < 3) topUp(hi, ANYPLACE);
      }
      if (!all.length && !ride) {
        const any = sites.buildingsAround(prev, 60, 480, /./, 24, (q) => !!q.name && !/ & /.test(q.name) && fareFits(q));
        all = look([...landmarks, ...any], 520, 60).sort((a, b) => a[2] - b[2]).slice(0, 4);
      }
      if (!all.length) return null;
      const back = roams ? all.filter((q) => dist(q[1].lane, cab.lane) < dist(prev, cab.lane)) : [];
      if (back.length >= Math.min(all.length, n > 0 ? 3 : 1) && back.length) all = back;
      let got: Stop;
      if (first && n > 0) {
        const usual = stars[0], turn = all.filter((q) => q !== usual).sort((a, b) => a[2] - b[2]).slice(0, usual ? 5 : 6);
        if (usual) turn.push(usual);
        got = turn[(n - 1) % turn.length];
      } else {
        const known = all.filter((q) => stars.includes(q));
        got = n === 0 && first && known.length ? known[0] : pick(known.length && (n === 0 || rng() < 0.45) ? known : all, rng);
      }
      visited.push(got[0].at);
      return got;
    };
    const safe = late() ? safeRide : undefined;
    const o = Math.floor(rng() * RIDERS.length), riders = new Set<string>();
    for (let j = 0; j < 3; j++) {
      fare = decideGender({ role: 'rider', seed: `fare:${o}:${j}:${Math.round(prev[0])}:${Math.round(prev[1])}` });
      type Curb = NonNullable<ReturnType<Sites['curb']>>;
      const leg = (ride: boolean) => (n >= 0 && choose(ride, !ride && j === 0)) || ((ride ? search(220, 520, true) : search(80, 300, false)) ?? search(150, 1300, false));
      const search = (near: number, far: number, ride: boolean): [Site, Curb, number] | null => {
        const road = driveFrom(sites.graph('legal'), prev, far + 300), roams = dist(prev, cab.lane) > 350;
        const fresh = (l: Site) => fareFits(l) && dist(l.at, prev) > near * 0.7 && sites.within(l.at) && visited.every((v) => dist(v, l.at) > 50);
        const fits = (l: Site) => { if (!fresh(l)) return false; const d = road(l.at); return d < far && (!ride || d > near); };
        const local = (l: Site[]) => { const back = roams ? l.filter((q) => dist(q.at, cab.lane) < dist(prev, cab.lane)) : []; return back.length ? back : l; };
        const stars = local(fares.filter((l) => dist(l.at, prev) < far * 0.8 && fits(l)));
        const venues = local(sites.buildingsAround(prev, near * 0.8, far * 0.75, FARES, 16, isVenue).filter(fits));
        const fallback = () => local(sites.buildingsAround(prev, near * 0.8, far * 0.8, ANYPLACE, 12, (q) => isVenue(q) && !/ \d$/.test(q.name!)).filter(fits));
        let spare: [Site, Curb, number] | null = null, others: Site[] | undefined;
        for (let t = 0; t < 8; t++) {
          const s = t < 2 && stars.length ? pick(stars, rng) : t < 5 && venues.length ? pick(venues, rng)
            : t < 7 && (others ??= fallback()).length ? pick(others, rng)
            : sites.destination(prev, near * 0.8, far * 0.7, ANYPLACE, rng, visited);
          const k = s && sites.curb(s.at);
          if (!s || !k || !fareFits(s) || dist(k.lane, prev) <= 60 || visited.some((v) => dist(v, s.at) <= 50)) continue;
          const len = Math.max(road(k.lane), dist(k.lane, prev));
          if (len > far || (ride && len < near) || len > dist(k.lane, prev) * 2.5 + 150) { if (!spare || len < spare[2]) spare = [s, k, len]; continue; }
          visited.push(s.at);
          return [s, k, len];
        }
        if (!spare) return null;
        visited.push(spare[0].at);
        return [spare[0], spare[1], along(sites, 'legal', prev, spare[1].lane)];
      };
      const A = leg(false); if (!A) break;
      const prog = `${j}/3`;
      const night = j === 1 ? safe : undefined, chat = !night && j === 1 && lore?.loose.length ? pick(lore.loose.filter((l) => inHours(l.hours, hour()) && /talk|Daily|History|year/.test(l.group)), rng) : undefined;
      const outfit = rng() < 0.5 ? 'casual' : 'student', seed = Math.floor(rng() * 1e6);
      prev = A[1].lane;
      const B = leg(true);
      if (!B) break;
      const role = [A[0].name, B[0].name].map((p) => fareRole(p)).find((r) => roleGender(r)) ?? roleAt('rider', A[0].name, B[0].name);
      const gender = decideGender({ gender: fare, role, seed });
      const { name: rider } = personaOf({ gender, role, seed, names: namesFor(gender, RIDERS.filter((r) => !riders.has(r))) });
      riders.add(rider);
      const look = personLook({ seed, outfit, backpack: true }, { gender, role, name: rider });
      steps.push({ type: 'stop', text: `Pick up ${rider} near ${A[0].name}`, at: A[1].lane, radius: 10, yaw: A[1].yaw, time: allowance(A[2], PACE.traffic, 22), progress: prog,
        npc: { at: A[1].curb, yaw: yawTo(A[1].curb, A[1].lane), appearance: look, anim: 'wave', name: rider } });
      const told = night ?? chat;
      steps[steps.length - 1].done = [rider, told ? `To ${B[0].name}, thanks. Did you know? ${gist(told.text)}` : `${pick(CHATTER, rng)} ${B[0].name}, please.`];
      if (told) steps[steps.length - 1].lore = [told.id];
      const d = B[2];
      steps.push({ type: 'stop', text: `Drive ${rider} to ${B[0].name}`, at: B[1].lane, radius: 10, yaw: B[1].yaw, site: B[0], time: allowance(d, PACE.traffic, 22), progress: prog, pay: wage((A[2] + d) / PACE.drive + 10), done: [rider, 'Right here is perfect. Thanks!'] });
      prev = B[1].lane;
    }
    if (!steps.length) return null;
    const lead = n < 0 || cab.oneway ? null : sites.graph('legal').route(cab.lane, steps[0].at)?.sample(30).at;
    let { lane, yaw } = cab;
    if (lead && (lead[0] - lane[0]) * -Math.sin(yaw) + (lead[1] - lane[1]) * -Math.cos(yaw) < -5) { yaw += Math.PI; lane = [cab.center[0] * 2 - lane[0], cab.center[1] * 2 - lane[1]]; }
    return { steps, reward: 40, bonus: 60, vehicle: { kind: 'sedan', at: lane, yaw, seat: true, room: { riders: 1, rear: true } } };
  }, true));

  const used = new Set<Site>();
  for (let i = 0; i < (big ? 3 : 1); i++) {
    const pool = landmarks.filter((l) => !used.has(l)), reach = i === 2 ? 750 : 550;
    const local = pool.filter((l) => dist(l.at, spawn) < 800);
    const around = (h: Site) => pool.filter((l) => l !== h && dist(l.at, h.at) < reach);
    const head = i === 0 ? (local.length >= 3 ? local : pool)[0] : pool.slice(0, 12).find((h) => around(h).filter((l) => l.known || !anyKnown).length >= 3) ?? pool.find((h) => around(h).length >= 3) ?? pool[0];
    if (!head) break;
    const rest = pool.filter((l) => l !== head), close = around(head);
    const stops = chain([head, ...(close.length >= 3 ? close : nearest(rest, head.at)).slice(0, i ? 7 : 5)], i ? 4 : 5, big ? [450, 350, 600][i] : 3000);
    if (stops.length < (i ? 3 : 2)) break;
    stops.forEach((s) => used.add(s));
    let len = 0; stops.forEach((s, j) => { if (j) len += dist(s.at, stops[j - 1].at); });
    const reward = wage(len / PACE.foot + stops.length * 6, 1);
    add(`tour-${i}`, 'tour', i ? `Tour around ${stops[0].name}` : 'Campus landmark tour', `A guided stroll past ${stops.length} sights, from ${stops[0].name} to ${stops[stops.length - 1].name}. No time limit.`, stops[0].at, reward, (from, n) => ({
      reward, steps: stops.map((s, j) => {
        const tales = lore?.about(s) ?? [], tale = tales[Math.max(0, n) % (tales.length || 1)];
        return go(s, `Visit ${s.name}`, { radius: 9, progress: `${j}/${stops.length}`,
          intro: j === 0 ? ['Tour guide', 'Glad you could come! Follow the markers and take your time.'] : undefined,
          done: ['Tour guide', tale?.text ?? s.fact ?? describe(s)], lore: tale ? [tale.id] : undefined,
          npc: j === 0 ? greeter(sites, s.at, from, { seed: 900 + i, outfit: 'staff', shirt: '#13294b' }) : undefined });
      }),
    }));
  }

  const core = /Traditions|History|spirit/, customs = new Map<string, Lore[]>();
  for (const l of lore?.placed ?? []) if (!l.shop && /Traditions|History|spirit|Sounds|Events|talk|Daily/.test(l.group)) {
    const key = [...customs.keys()].find((k) => dist(customs.get(k)![0].site!.at, l.site!.at) < 40) ?? l.id;
    customs.set(key, [...(customs.get(key) ?? []), l]);
  }
  const rite = (l: Lore) => rites.find((r) => r.lore === l);
  if (customs.size >= 3) add('traditions', 'tour', 'Campus traditions walk', 'Visit three nearby campus customs and take part. What you find depends on the time of day.', spawn, 90, (from, n, rng) => {
    const open = [...customs.values()].map((g) => {
      const now = g.filter((l) => inHours(l.hours, hour())).sort((m, k) => Number(core.test(k.group)) - Number(core.test(m.group)));
      return now.find((l) => rite(l) && !pc.learned?.(l.id)) ?? now.find(rite) ?? now.find((l) => !pc.learned?.(l.id)) ?? (now.length ? pick(now, rng) : null);
    }).filter((l): l is Lore => !!l && sites.within(l.site!.at));
    if (open.length < 2) return null;
    const pull = (l: Lore) => (rite(l) ? 220 : core.test(l.group) ? 100 : 0);
    const cost = (l: Lore) => dist(l.site!.at, from) - pull(l) - (pc.learned?.(l.id) ? 0 : 150) + (n > 0 ? rng() * 150 : 0);
    const pool = [...open].sort((m, k) => cost(m) - cost(k));
    const route = [pool.shift()!];
    while (route.length < 3 && pool.length) {
      const cur = route[route.length - 1].site!.at;
      pool.sort((m, k) => dist(m.site!.at, cur) - pull(m) - dist(k.site!.at, cur) + pull(k));
      route.push(pool.shift()!);
    }
    let len = 0;
    route.forEach((l, j) => { if (j) len += dist(l.site!.at, route[j - 1].site!.at); });
    return { reward: wage(len / PACE.foot + 30), steps: route.map((l, j): Step => {
      const s = l.site!, r = rite(l), prev = route[j - 1]?.site!.at ?? from;
      return { type: r ? 'ritual' : 'go', act: r?.act, buff: r?.buff, text: r ? `${s.name}: ${r.act}` : `Visit ${s.name}: ${l.name}`, at: s.at, radius: 8, site: s, progress: `${j}/${route.length}`,
        intro: j === 0 ? ['Campus guide', 'Time to try a few local customs. Follow the markers.'] : undefined,
        done: [l.name, l.text], lore: [l.id], npc: greeter(sites, s.at, prev, student(rng, /spirit|talk/.test(l.group) ? { shirt: '#FF5F05' } : {}, { role: 'campus guide' }), r ? 'idle' : 'talk') };
    }) };
  }, true, true);


  const built = landmarks.filter((l) => l.buildingId || !l.grounds), best = built.filter((l) => l.known);
  const solid = best.length >= 6 ? best : built;
  const subjects = solid.length >= 3 ? solid : landmarks;
  const shotSets: Site[][] = [];
  const remaining = [...subjects];
  for (let i = 0; i < (big ? 4 : 1) && remaining.length >= 2; i++) {
    const head = i === 0 ? nearest(remaining.slice(0, 6), spawn)[0] : remaining[0];
    const rest = remaining.filter((l) => l !== head), close = rest.filter((l) => dist(l.at, head.at) < 600);
    const set = chain([head, ...(close.length >= 2 ? close : nearest(rest, head.at)).slice(0, 3)], 3, 3000);
    set.forEach((s) => remaining.splice(remaining.indexOf(s), 1));
    shotSets.push(set);
  }
  shotSets.forEach((set, i) => {
    const spots = new Map(set.map((s) => [s, sites.photoSpot(s)])), spot = (s: Site) => spots.get(s)!;
    const reward = wage(set.reduce((t, s, j) => t + (j ? dist(s.at, set[j - 1].at) / PACE.foot : 0) + 12, 0));
    add(`photo-${i}`, 'photo', `Photo challenge: ${set[0].name}`, `Frame postcard shots of ${set.map((s) => s.name).join(', ')}.`, spot(set[0]), reward, (_f, _n, rng) => ({
      reward, steps: set.map((s, j): Step => {
        const step: Step = { type: 'photo', text: `Photograph ${s.name}: aim and press E`, at: spot(s), radius: Math.max(70, Math.min(160, s.size * 2.5)), site: s, progress: `${j}/${set.length}` };
        const pose = lore?.about(s).find((l) => /photo|pictures?/i.test(l.name) || /traditionally pose|pose with .* for photos/i.test(l.text));
        if (!pose) return step;
        const d = dist(s.at, s.center) || 1, at = sites.open([s.at[0] + ((s.center[0] - s.at[0]) / d) * Math.min(3, d / 2), s.at[1] + ((s.center[1] - s.at[1]) / d) * Math.min(3, d / 2)], 8, 0.6);
        return { ...step, text: `${pose.name}: aim and press E`, pay: 15, lore: [pose.id], done: ['Happy subject', `Great one! ${gist(pose.text)}`],
          npc: { at, yaw: yawTo(at, step.at), appearance: student(rng, { backpack: false, shirt: '#13294B' }, { role: 'photo subject' }), anim: 'wave' } };
      }),
    }));
  });

  const gems = pc.collectibles;
  if (gems.length) add('collectibles', 'collectibles', 'Keepsake hunt', `Track down the next few of ${gems.length} keepsakes hidden around campus. You can also find them any time.`, sites.nearby(spawn, 18, 26, sites.data.manifest.spawn.yaw + 2), 60, (from) => {
    const left = gems.filter((g) => !pc.found(g.id));
    if (!left.length) return null;
    const set = chain(nearest(left, from).slice(0, 6), 3, 5000);
    return { reward: wage(set.reduce((t, g, j) => t + dist(g.at, j ? set[j - 1].at : from) / PACE.foot, 0), 0.5), steps: set.map((g, j) => ({ type: 'collect', text: g.id === 'first' ? 'Find the nearby keepsake' : `Find the keepsake near ${g.name.replace(/^Near /, '')}`, at: g.at, radius: 3.5, site: g, progress: `${j}/${set.length}` })) };
  }, true);

  return list;
}

function describe(s: Site) {
  return s.buildingId ? `Here’s ${s.name}. Take a moment to look around before we move on.` : `And this is ${s.name}, a favorite spot to catch your breath.`;
}

 
const laidSteps = (course: Path, car: boolean) => laidOut(course, raceSteps(course, car), car);

export const kit = { yawTo, student, PACE, allowance, five, wage, along, go, greeter, nearest, chain, cutBacktracks, trim, bendAt, paceProfile, raceSteps: laidSteps };
