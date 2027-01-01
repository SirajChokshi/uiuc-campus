import { takesType } from './adopt.ts';
import { keepCare } from './sense-rooms.ts';
import type { Business } from '../../../core/data.ts';
import { branded, familyOf } from '../gen/brands.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated, listed } from '../gen/wares.ts';
import { clamp, rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { careScheme, layCare } from './tpl-civic-care.ts';
import { drawRoom } from './tpl-civic-draw.ts';
import { frontScheme, layFront } from './tpl-civic-front.ts';
import { settleVisitors } from './tpl-civic-visitors.ts';
import { Fit, Stock, type Side } from './tpl-civic-fit.ts';
import { layMore, moreScheme } from './tpl-civic-more.ts';
import { isFront, lay, schemeOf, spareSeats, type Civic, type More, type Dressing, type Job, type Scheme, type Style, type Type } from './tpl-civic-templates.ts';
import { civicNamed, tradeOf, tradeOfBuilding, type Trade } from './tpl-civic-who.ts';
import type { Floor, Pass } from './pass.ts';

interface Done { scheme: Scheme; dress: Dressing; sides: Side[] }
interface Here { S: Stock; jobs: Map<number, Job>; done: Map<number, Done>;   kept: PRoom[] }
const floors = new WeakMap<Plan, Here>();

const low = (s: unknown) => String(s ?? '').toLowerCase();
const textOf = (r: PRoom) => low(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
const VET = /veterin|animal|equine|wildlife|livestock|cattle|canine|kennel/;
const AUTO = /\bauto|tire|tyre|lube|oil change|brake|car-x|midas|car wash|collision|body shop|muffler|transmission|safelite/;
const TALK = /counsel+(ing|or)|\blcsw\b|psychotherap|(group|outpatient) therapy|therapy office/;
const NOT_TALK = /financial|admission|advising|credit counsel|legal|career|debt/;
const OPERATE = /operating|surg(ery|ical) (suite|room|simulation)|catheter|invasive|endoscop/;
const IMAGE = /\bmri\b|\bct\b|radiolog|radiograph|x-ray|imaging|nuclear medicine|radiation (vault|oncology treatment|therapy)|brachytherap|ultrasound|mammograph/;
const DESKED = /reception|check-?in|registration|front desk|intake|counter|guest services/;

const CHAMBER = /council chamber|courtroom|court room|board chambers/;
const BOXES = /post office box|\bpo box/;
const SORTING = /mail (workroom|sorting)|carrier workroom|campus mail/;

function civicOf(r: PRoom, t: Trade | undefined, text: string): Pick<Job, 'type' | 'sub'> | undefined {
  const raw = low(r.src.kind);
  if (CHAMBER.test(text) && r.area > 60 && /theater|lecture|classroom|meeting|ballroom|hall/.test(r.kind)) return { type: 'chamber', sub: /court/.test(text) ? 'court' : 'council' };
  if (BOXES.test(text)) return { type: 'boxes' };
  if ((r.kind === 'mailroom' || r.kind === 'workshop') && (SORTING.test(text) || (t === 'post' && r.kind === 'mailroom'))) return { type: 'sorting', sub: r.area > 800 ? 'hall' : undefined };
  if (t !== 'police' && t !== 'post' && t !== 'fire' && t !== 'hall') return undefined;
  if (/emergency operations/.test(text)) return { type: 'briefing', sub: 'ops' };
  if (t === 'police') {
    if (/soft interview/.test(text)) return { type: 'counsel' };
    if (/interview room|interrogat/.test(text)) return { type: 'interview' };
    if (/holding cell/.test(text)) return { type: 'cells' };
    if (/roll call|briefing/.test(text)) return { type: 'briefing' };
    if (r.kind === 'open_office' && /camera monitoring/.test(text)) return { type: 'bureau', sub: 'cams' };
    if (r.kind === 'open_office' && /patrol|detective|investigation/.test(text)) return { type: 'bureau' };
  }
  if (t === 'hall' && /service counter/.test(text)) return { type: 'front', sub: 'service' };
  if (r.kind === 'lobby' && (raw === 'lobby' || raw === 'atrium' || (t === 'post' && raw === 'waiting_room')) && r.area < 400) return { type: 'front', sub: t };
  return undefined;
}

function agencyOf(about: string) {
  if (/insurance|state farm|allstate/.test(about)) return 'insure';
  if (/loan|lending|mortgage/.test(about)) return 'loan';
  if (/account|\btax|bookkeep/.test(about)) return 'tax';
  return 'advise';
}

export function typeOf(r: PRoom): Type | undefined {
  const raw = low(r.src.kind);
  if (r.kind === 'bank') return 'bank';
  const text = textOf(r);
  if (r.kind === 'clinic') return raw === 'patient_room' ? 'ward' : 'exam';
  if (raw === 'nurse_station') return r.area < 250 ? 'nurses' : undefined;
  if (r.kind === 'lobby' && (raw === 'waiting_room' || /waiting/.test(text))) return 'waiting';
  if ((r.kind === 'office' || r.kind === 'meeting' || r.kind === 'open_office') && TALK.test(text) && !NOT_TALK.test(text) && r.area < 250) return 'counsel';
  return undefined;
}

function styleOf(t: Trade | undefined, about: string): Style | undefined {
  if (/massage|\bspa\b|facial|esthetic|waxing|salon|nail/.test(about)) return 'spa';
  if (AUTO.test(about)) return 'auto';
  if (/dent(al|ist)|orthodont|operatory/.test(about)) return 'dental';
  if (/pediatric|paediatric|children/.test(about)) return 'kids';
  if (/\beye|optom|ophthal|optical/.test(about)) return 'eye';
  if (/chiropract|physical therapy|physiotherap|rehab|sports medicine|athletic training/.test(about)) return 'therapy';
  if (/counsel|psych|speech|behavioral|mental health/.test(about)) return 'counsel';
  switch (t) {
    case 'clinic': return 'medical';
    case 'dental': case 'therapy': case 'counsel': case 'office': case 'bank': return t;
    case 'hall': case 'police': case 'fire': return 'civic';
    default: return undefined;
  }
}

function jobsOf(f: Floor, kept: PRoom[]): Map<number, Job> {
  const jobs = new Map<number, Job>(), P = f.plan;
  const trade = tradeOfBuilding(f.b, f.tenants, f.use, f.generated ? '' : String(f.L.kind ?? ''));
  const only = f.tenants.length === 1 ? f.tenants[0] : undefined;
  const cares = P.rooms.some((r) => r.kind === 'clinic');
  const vets = VET.test(low(f.b.name)) || (f.L.floors ?? []).some((fl) => fl.rooms.some((q) => /animal|veterin/.test(low(`${q.name ?? ''} ${q.use ?? ''}`)) && /patient|exam|treat|waiting/.test(low(q.kind))));
  for (const r of P.rooms) {
    const s = r.src;
    if (!r.reached || s.space || s.home || s.unit || Array.isArray(s.furniture) || r.look?.set || r.look?.classic || r.faces || zoneOf(r) || curated(P, r)) continue;
    const own: Business | undefined = s.tenant ? f.tenant(s.tenant) ?? f.tenants.find((t) => t.id === s.tenant || t.name === s.tenant) : undefined;
    const biz = own ?? only, t = own ? tradeOf(own) : trade, text = textOf(r);
    const who = low(`${biz?.name ?? s.tenant ?? f.b.name ?? ''} ${biz?.subcategory ?? ''}`), about = `${text} ${who}`;
    let type = typeOf(r);
    const front = civicOf(r, t ?? (own ? civicNamed(own.name) : undefined), text);
    if (front && r.area >= 8 && !branded(r) && !/vacant|former/.test(text)) {
      const name = front.type === 'boxes' ? 'Post Office Boxes' : front.sub === 'service' ? 'City Services' : front.sub === 'post' ? 'Post Office' : biz?.name ?? f.b.name ?? undefined;
      jobs.set(r.i, { ...front, style: front.type === 'counsel' ? 'counsel' : 'civic', desk: false, name: name ?? undefined });
      continue;
    }
    if (r.area >= 30 && sportOf(s, r.kind) === 'therapy' && !branded(r)) { jobs.set(r.i, { type: 'rehab', style: 'therapy', desk: false, sub: r.kind === 'gym' ? 'hall' : undefined, name: biz?.name ?? f.b.name ?? undefined }); continue; }
    if (!type && r.kind === 'lobby' && low(s.kind) === 'lobby' && cares && (t === 'clinic' || t === 'dental' || t === 'therapy' || t === 'counsel' || f.use === 'medical') && r.area < 250) type = 'waiting';
    const narrow = Math.min(rw(r.inner), rd(r.inner)) < 1.8 && !(type === 'waiting' && r.area >= 20 && Math.min(rw(r.box), rd(r.box)) >= 3);
    if (!type || narrow || r.area < 6) continue;
    if (/vacant|unfinished|for lease|outdoor|patio|shelter|bell room|interview|coffee bar/.test(text)) continue;
    const vet = type !== 'bank' && type !== 'counsel' && (VET.test(about) || (vets && !own));
    const q = branded(r), name = biz?.name ?? (s.tenant && !/^[a-z0-9-]+$/.test(s.tenant) ? s.tenant : f.b.name) ?? undefined;
    const sport = sportOf(s, r.kind);
    if (sport && sport !== 'therapy') continue;
    if (type === 'bank') {
      if (q && familyOf(q.brand) !== 'bank') continue;
      if (!q && t !== 'bank' && !/bank|credit union|savings/.test(about)) {
        if (t === 'office') jobs.set(r.i, { type: 'agency', style: 'office', desk: true, sub: agencyOf(about), name: name ?? undefined });
        continue;
      }
      jobs.set(r.i, { type, style: 'bank', desk: true, name: name ?? undefined, brand: q?.brand.c[0] });
      continue;
    }
    if (q) { if (type === 'waiting' && low(s.kind) === 'waiting_room') kept.push(r); continue; }
    let style: Style | undefined = vet ? 'vet' : styleOf(t, text) ?? styleOf(t, who);
    const list = listed(r), care = (type: Type, o: Partial<Job> = {}) => { jobs.set(r.i, { type, style: vet ? 'vet' : 'medical', desk: false, ...o }); };
    if (type === 'counsel') {
      care('counsel', { style: 'counsel', sub: r.kind === 'meeting' || /group/.test(text) ? 'group' : /speech/.test(about) ? 'speech' : undefined });
      continue;
    }
    if (type === 'nurses') { care('nurses', { sub: /workstation|team|staff area/.test(text) ? 'team' : undefined }); continue; }
    if (type === 'ward' && !vet) {
      care('ward', { sub: /nicu|neonat|infant|nursery/.test(text) ? 'nicu' : /obstetric|labor|maternity|postpartum/.test(text) ? 'baby' : /behavioral|psych/.test(text) ? 'calm' : /\bp?icu\b|intensive|critical/.test(text) ? 'icu' : undefined });
      continue;
    }
    if (type === 'ward' || type === 'exam') {
      if (/tanning|tattoo|cold plunge|sound booth/.test(text)) continue;
      const exam = low(s.kind) === 'exam_room';
      if (!exam && OPERATE.test(text)) { care('surgery', { many: (r.area > 80 && /rooms|suites|group/.test(text)) || r.area > 160 }); continue; }
      if (!exam && style !== 'dental' && (IMAGE.test(text) || (!vet && list.includes('imaging_scanner') && r.area > 30))) {
        care('imaging', { scan: r.area > 28 && !/x-ray|radiograph|ultrasound|mammograph|brachytherap/.test(text) });
        continue;
      }
      if (vet) {
        care('vet', { sub: /equine|cattle|livestock|large animal|horse/.test(text) || list.includes('animal_stall') ? 'large' : type === 'ward' ? 'kennel' : undefined });
        continue;
      }
      if (/support room/.test(text)) { care('support'); continue; }
      if (/psychic/.test(about)) style = 'counsel';
      if (!style || style === 'office' || style === 'civic' || style === 'bank' || style === 'auto') style = /consult|therapy (office|room)/.test(text) && !/training/.test(text) ? 'counsel' : 'medical';
      if (style === 'counsel') { care('counsel', { style, sub: /speech/.test(about) ? 'speech' : undefined }); continue; }
      jobs.set(r.i, { type, style, desk: false, many: r.area > 40, single: /\d\s*$/.test(low(s.name)) || undefined });
      continue;
    }
    if (!style) {
      if (f.use === 'house' || f.use === 'dorm') continue;
      style = cares || f.use === 'medical' ? 'medical' : f.use === 'academic' || f.use === 'research' ? 'civic' : 'office';
    }
    jobs.set(r.i, { type, style, desk: DESKED.test(text) || low(s.kind) === 'lobby', name: name ?? undefined });
  }
  const by = new Map<string, PRoom[]>();
  for (const [i, j] of jobs) if (j.type === 'waiting') { const r = P.rooms[i], k = r.src.tenant ?? ''; by.set(k, [...(by.get(k) ?? []), r]); }
  for (const l of by.values()) {
    const street = (r: PRoom) => r.doors.some((d) => d.kind === 'exit');
    l.sort((a, b) => +street(b) - +street(a) || b.area - a.area);
    const named = l.filter((r) => jobs.get(r.i)!.desk);
    if (!named.length && P.exits.length && l[0].area >= 14) jobs.get(l[0].i)!.desk = true;
    named.slice(1).forEach((r) => { if (!DESKED.test(textOf(r)) || r.area < 28) jobs.get(r.i)!.desk = false; });
  }
  return jobs;
}

export const jobOf = (f: Floor, r: PRoom) => floors.get(f.plan)?.jobs.get(r.i);

const CIVIC = new Set<Type>(['front', 'boxes', 'sorting', 'chamber', 'interview', 'cells', 'briefing', 'bureau']);
const isCivic = (t: Type): t is Civic => CIVIC.has(t);

const isMore = (t: Type): t is More => t === 'rehab' || t === 'agency';

const doneIn = (f: Floor, r: PRoom) => floors.get(f.plan)?.done.get(r.i);
export const dressedIn = (f: Floor, r: PRoom): Pick<Done, 'scheme' | 'dress'> | undefined => doneIn(f, r);

function tone(w: number): [number, number, number] {
  const c: [number, number, number] = [1, 0.93 - w * 0.12, 0.86 - w * 0.3], k = 0.9 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return [c[0] * k, c[1] * k, c[2] * k];
}

export const pass: Pass = {
  plan() { keepCare(takesType('tpl-civic', 'exam') || takesType('tpl-civic', 'clinic')); },
  owns: (f, r) => !!doneIn(f, r),
  choose(f) { const kept: PRoom[] = []; floors.set(f.plan, { S: new Stock(f), jobs: jobsOf(f, kept), done: new Map(), kept }); },
  room(f, r) {
    const H = floors.get(f.plan), j = H?.jobs.get(r.i);
    if (!H || !j) return undefined;
    const q = branded(r);
    let F = new Fit(H.S, r, q?.door), dress = isFront(j.type) ? lay(F, j, j.type) : isMore(j.type) ? layMore(F, j, j.type) : isCivic(j.type) ? layFront(F, j, j.type) : layCare(F, j, j.type);
    if (j.type === 'waiting' && F.seats() < 2) {
      const G = new Fit(H.S, r, undefined, true), again = lay(G, { ...j, desk: false }, 'waiting');
      if (again && G.seats() > F.seats()) { F = G; dress = again; }
    }
    if (!dress) return undefined;
    const scheme = isFront(j.type) ? schemeOf(j, H.S.seed) : isMore(j.type) ? moreScheme(j, j.type) : isCivic(j.type) ? frontScheme(j, j.type) : careScheme(j, H.S.seed);
    if (q && scheme.feature) scheme.feature = { ...scheme.feature, frame: q.brand.c[0] };
    r.look = { ...scheme.look };
    if (j.type === 'waiting' || j.type === 'counsel' || j.type === 'briefing' || j.type === 'agency') settleVisitors(r.src, 'seated');
    else if (j.type === 'rehab') settleVisitors(r.src, 'rehab');
    else if (j.style === 'spa') settleVisitors(r.src, 'calm');
    H.done.set(r.i, { scheme, dress, sides: F.sides });
    return { items: F.items, npcs: F.npcs };
  },
  furnish(f, laid) {
    const H = floors.get(f.plan);
    for (const r of H?.kept ?? []) {
      const here = laid.items.filter((i) => i.room === r.i);
      if (here.some((i) => i.seat)) continue;
      const F = new Fit(H!.S, r, branded(r)?.door, true);
      F.avoid(here);
      spareSeats(F, clamp(Math.round(r.area / 8), 3, 6));
      if (!F.items.length) continue;
      laid.items.push(...F.items);
      settleVisitors(r.src, 'seated');
    }
  },
  finish(f, r, _fin, finishFor) {
    const d = doneIn(f, r);
    if (!d) return undefined;
    const src = { ...r.src, floorMaterial: undefined, wallMaterial: undefined, ceilingMaterial: undefined, wallColor: undefined, finish: undefined };
    return finishFor({ ...r, src }, { wainscot: 0, ...d.scheme.look });
  },
  light(f, r, t) {
    const d = doneIn(f, r);
    if (!d) return undefined;
    const c = tone(d.scheme.warm);
    return { col: t.col.clone().setRGB(c[0], c[1], c[2]), power: clamp(d.scheme.power, 0, 2) };
  },
  draw(f, st) {
    const H = floors.get(f.plan);
    if (!H) return;
    for (const l of st.lamps) {
      const d = H.done.get(l.room);
      if (!d) continue;
      const w = d.scheme.warm;
      l.color = (255 << 16) | (Math.round(246 - w * 16) << 8) | Math.round(236 - w * 40);
      l.power = Math.max(l.power, 2 * d.scheme.power);
    }
    for (const [i, d] of H.done) drawRoom(st, f.plan.rooms[i], d.sides, d.scheme, d.dress);
  },
};
