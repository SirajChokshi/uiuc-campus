import { peaceful } from '../../../core/peaceful.ts';
import { markerAllowed, missionAllowed, type MissionLike } from '../peaceful-hud/allowed.ts';
import type { Attachment, Contact, Photo, Reply, TextSpec } from '../phone-os/api.ts';
import { borrowBlame } from '../../../core/peaceful-theft/borrow.ts';
import { borrowWords } from '../peaceful-hud/borrow.ts';
import { roughId, roughText } from './words.ts';

interface Acts { allowed?(m: string | MissionLike): boolean; list?: readonly MissionLike[]; gigs?: { get?(id: string): unknown } }
interface Known { acts(): Acts | null | undefined; photo?(id: string): Photo | undefined }

const LASTING = /^(story\.|life\.|cabby\.|gigs\.|campus\.board$|vehicles[:.]|garage[:.]|transit[:.]|veo)/;
const OWN = /^(vehicles[:.]|garage[:.]|own[-_.]car|starter)/;
const OWN_WORDS = /\b(your (own )?car|free car|call your car|starter car|borrowed (car|bike|vehicle|ride))\b/i;
const REMOVED = /^(encounters-(chase|bike|joyride|getaway|prankster)|sparring|jobs-pursuit|garage-pickup)/;
const LISTED = /^(encounters-(sprint|relay|search|challenge|lift|stranded)$|errands-|explore-|pastimes-|quadlife-|skate-|racing-|roadtrips-|veo|jobs-(medic|care|fire|moving|parade)|garage-showoff$|story-|intro)/;
const REMOVED_NAMES = ['car pickup for dez', 'patrol pursuit', 'boxing club', 'stop that thief!', 'stolen wheels', 'getaway car', 'joyrider', 'prankster on the loose'];
const STORY = /^(story|intro)$/;
const FRIENDLY_CHASE = /rover|robot|errand_books|bookrun|squirrel|goose|balloon|treasure|scavenger|tag\b/i;
const ROUGH_EMOJI = /[👊🤛🤜🥊🔫🔪🗡💣🩸🚓🚔🥷🪓⚔⛓🚨]/u;

let known: Known = { acts: () => null };
const roughLines = new Set<string>(), calmLines = new Set<string>(), roughNames = new Set<string>(REMOVED_NAMES), calmNames = new Set<string>();
const roughShapes: RegExp[] = [], calmShapes: RegExp[] = [];
const roughContacts = new Set<string>();
const swept = new Set<() => void>();
let listed: readonly MissionLike[] | undefined, listedN = -1, answers: unknown, extra: readonly MissionLike[] = [];
const LOOK_EVERY = 1000;
let listedKey = '', lookedAt = -1, learned = 0;
export const jobsLearned = () => { learnJobs(); return learned; };
const keyOf = (l: readonly MissionLike[]) => l.map((a) => `${a?.id}:${a?.name ?? a?.title ?? ''}`).join('|');
const byId = new Map<string, MissionLike>();

export const calmPlay = peaceful;

export function bindJudge(k: Known) {
  known = k;
  listed = undefined; listedN = -1; extra = []; listedKey = ''; lookedAt = -1;
  byId.clear(); roughNames.clear(); calmNames.clear();
  for (const n of REMOVED_NAMES) roughNames.add(n);
  sweepAll();
}

export function onJudge(f: () => void) { swept.add(f); return () => { swept.delete(f); }; }
export function sweepAll() { for (const f of swept) f(); }

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
const plain = (s: string) => tidy(String(s ?? '').replace(/\s*[·•|-]\s*(Level|Lvl|Lv\.?)\s*\d+\s*$/i, '')).toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const shape = (s: string) => new RegExp(`^${tidy(s).split(/\{\w+\}/).map(escape).join('.{1,60}')}$`);
const solid = (s: string) => s.replace(/\{\w+\}/g, '').length >= 12;

export function learnLines(rough: Iterable<string>, calm: Iterable<string>, calmLooks: Iterable<string> = []) {
  const keep = new Set([...calm].map(tidy));
  for (const l of rough) {
    const t = tidy(l);
    if (keep.has(t) || t.length < 6) continue;
    if (/\{\w+\}/.test(t)) { if (solid(t)) roughShapes.push(shape(t)); } else roughLines.add(t);
  }
  for (const l of calmLooks) {
    const t = tidy(l);
    if (/\{\w+\}/.test(t)) { if (solid(t)) calmShapes.push(shape(t)); } else calmLines.add(t);
  }
  sweepAll();
}
export function learnContacts(ids: Iterable<string>) { for (const id of ids) roughContacts.add(id); sweepAll(); }

const acts = () => { try { return known.acts() ?? null; } catch { return null; } };
const answered = () => typeof acts()?.allowed === 'function';

export function jobAllowed(a: MissionLike | null | undefined): boolean {
  if (!peaceful() || !a) return true;
  if (answered()) return missionAllowed(acts(), a);
  return knownJob(a.id ?? '') ?? (STORY.test(a.kind ?? '') || !roughJob(a));
}

const knownJob = (id: string) => (REMOVED.test(id) ? false : LISTED.test(id) ? true : undefined);
export const removedKey = (k: string) => REMOVED.test(k) || k === 'car_errand';

export function roughJob(a: MissionLike): boolean {
  const kind = a.kind ?? '', id = a.id ?? '', text = `${a.name ?? a.title ?? ''}. ${a.description ?? ''}`;
  const friendly = FRIENDLY_CHASE.test(`${id} ${kind}`);
  const strip = (s: string) => (friendly ? s.replace(/(^|[^a-z])chas(?:e|es|ed|ing)(?=$|[^a-z])/gi, '$1 ') : s);
  return roughId(strip(kind)) || roughId(strip(id)) || roughText(strip(text));
}

export function jobIdAllowed(id: string | null | undefined): boolean {
  if (!peaceful() || !id) return true;
  learnJobs();
  const a = byId.get(id);
  if (OWN.test(id)) return true;
  if (a) return jobAllowed(a);
  if (answered()) return missionAllowed(acts(), id);
  return knownJob(id) ?? !roughId(id);
}

function learnJobs() {
  if (!jobsMoved()) return;
  const A = acts();
  let list: readonly MissionLike[] | undefined;
  try { list = A?.list; } catch { return; }
  if (!Array.isArray(list)) return;
  listed = list; listedN = list.length; answers = A?.allowed; listedKey = keyOf(list); lookedAt = Date.now();
  byId.clear(); roughNames.clear(); calmNames.clear();
  for (const n of REMOVED_NAMES) roughNames.add(n);
  addJobs(list);
  addJobs(extra);
  learned++;
}

function addJobs(list: readonly MissionLike[]) {
  for (const a of list) {
    if (!a?.id || byId.has(a.id)) continue;
    byId.set(a.id, a);
    const n = plain(a.name ?? a.title ?? '');
    if (n) (jobAllowed(a) ? calmNames : roughNames).add(n);
  }
  for (const n of calmNames) roughNames.delete(n);
}

export function learnJobsOf(list: readonly MissionLike[]) {
  extra = list;
  learnJobs();
  addJobs(list);
}

export function jobsMoved() {
  const A = acts();
  try {
    const now = Date.now();
    if (listed && A?.allowed === answers && listed.length === listedN && now >= lookedAt && now - lookedAt < LOOK_EVERY) return false;
    const list = A?.list;
    if (!Array.isArray(list)) return false;
    if (!listed || A?.allowed !== answers || listed.length !== listedN || keyOf(list) !== listedKey) return true;
    listed = list; lookedAt = now;
    return false;
  } catch { return false; }
}
export function relearn() { learnJobs(); }

function namesRough(s: string) {
  if (!roughNames.size) return false;
  if (roughNames.has(plain(s))) return true;
  for (const part of s.split(' · ')) if (roughNames.has(plain(part.replace(/^chapter \d+$/i, '')))) return true;
  return false;
}

export function textAllowed(s: string | null | undefined): boolean {
  if (!peaceful() || !s || typeof s !== 'string') return true;
  const t = tidy(s);
  if (roughLines.has(t)) return false;
  if (calmLines.has(t)) return true;
  if (calmNames.has(plain(t)) || calmShapes.some((r) => r.test(t))) return true;
  if (namesRough(t)) return false;
  return !roughText(t) && !roughShapes.some((r) => r.test(t)) && !borrowBlame(t, false);
}

export const artAllowed = (name: string | null | undefined) => !peaceful() || !name || !roughId(name);
export const emojiAllowed = (e: string | null | undefined) => !peaceful() || !e || !ROUGH_EMOJI.test(e);
const glyphAllowed = (g: unknown) => typeof g !== 'string' || artAllowed(g);

export function photoAllowed(p: Photo | null | undefined): boolean {
  if (!peaceful() || !p) return true;
  return textAllowed(p.place) && !(p.tags ?? []).some((t) => !idAllowed(t) || (!byId.has(t) && !OWN.test(t) && roughText(t)));
}

interface GigLike { id: string; kind?: string; title?: string; client?: string; blurb?: string; label?: string; where?: string }

export function gigAllowed(g: GigLike): boolean {
  if (!peaceful()) return true;
  const like = { id: g.id, kind: g.kind, name: g.title, description: [g.client, g.blurb, g.label, g.where].filter(Boolean).join('. ') };
  return jobAllowed(like) && textAllowed(g.title) && textAllowed(g.client) && textAllowed(g.where);
}
export const calmGigs = <G extends GigLike>(list: readonly G[]): readonly G[] => (peaceful() ? list.filter(gigAllowed) : list);

function gigIdAllowed(id: string, title: string) {
  let g: GigLike | undefined;
  try { g = acts()?.gigs?.get?.(id) as GigLike | undefined; } catch {   }
  return g ? gigAllowed(g) : jobIdAllowed(id) && gigAllowed({ id, title });
}

export function attachAllowed(a: Attachment | null | undefined): boolean {
  if (!peaceful() || !a || typeof a !== 'object') return true;
  switch (a.type) {
    case 'photo': {
      if (!artAllowed(a.art) || !textAllowed(a.caption)) return false;
      if (!a.photo) return true;
      try { return photoAllowed(known.photo?.(a.photo)); } catch { return true; }
    }
    case 'place': return OWN_WORDS.test(a.name ?? '') || calmNames.has(plain((a.detail ?? '').split(' · ').find((s) => !/^chapter \d+$/i.test(s)) ?? '')) || (textAllowed(a.name) && textAllowed(a.detail));
    case 'money': return textAllowed(a.note);
    case 'link': {
      if (OWN.test(a.app) || Object.values(a.params ?? {}).some((v) => typeof v === 'string' && OWN.test(v))) return true;
      if (!artAllowed(a.app) || !glyphAllowed(a.glyph) || !textAllowed(a.title) || !textAllowed(a.detail)) return false;
      for (const [k, v] of Object.entries(a.params ?? {})) {
        if (typeof v !== 'string') continue;
        if (k === 'gig') { if (!gigIdAllowed(v, a.title)) return false; continue; }
        if (k === 'thread') { if (!contactAllowed(v)) return false; continue; }
        if (v.includes(':') ? !markerAllowed({ id: v, label: a.title }) : !jobIdAllowed(v)) return false;
      }
      return true;
    }
    default: return true;
  }
}

export function contactAllowed(id: string, c?: Contact | null): boolean {
  if (!peaceful() || LASTING.test(id)) return true;
  if (roughContacts.has(id) || roughId(id)) return false;
  return !c || (!roughText(c.name) && !roughText(c.about) && emojiAllowed(c.emoji) && glyphAllowed(c.glyph));
}

const calmContacts = new WeakMap<Contact, Contact>();
export function calmContact(c: Contact): Contact {
  if (!peaceful()) return c;
  const about = roughText(c.about), emoji = !emojiAllowed(c.emoji), glyph = !glyphAllowed(c.glyph), members = c.members?.some((m) => !contactAllowed(m));
  if (!about && !emoji && !glyph && !members) return c;
  let k = calmContacts.get(c);
  if (!k) {
    k = { ...c };
    if (about) delete k.about;
    if (emoji) delete k.emoji;
    if (glyph) delete k.glyph;
    if (members) k.members = c.members!.filter((m) => contactAllowed(m));
    calmContacts.set(c, k);
  }
  return k;
}

const idAllowed = (id: string | undefined) => !id || OWN.test(id) || (byId.has(id) || knownJob(id) !== undefined ? jobIdAllowed(id) : !roughId(id));

export function replyAllowed(r: Reply): boolean {
  if (!peaceful()) return true;
  return idAllowed(r.id) && textAllowed(r.text) && textAllowed(r.hint);
}

export function calmReplies(list: Reply[]): Reply[] {
  if (!peaceful() || !list.length) return list;
  const out = list.filter(replyAllowed);
  if (out.length === list.length) return list;
  const yes = (r: Reply) => r.intent === 'accept';
  return list.some(yes) && !out.some(yes) ? [] : out;
}

export const lasting = (id: string) => LASTING.test(id);

export function savedAllowed(id: string, m: { text: string; attach?: Attachment; by?: string }, who?: Contact): boolean {
  if (!peaceful()) return true;
  return contactAllowed(id, who) && (!m.by || contactAllowed(m.by)) && textAllowed(m.text) && attachAllowed(m.attach);
}

export function calmText(t: TextSpec, who?: Contact): TextSpec | null {
  if (!peaceful()) return t;
  learnJobs();
  if (!contactAllowed(t.from, who) || (t.by && !contactAllowed(t.by)) || !idAllowed(t.once) || !idAllowed(t.prompt) || !attachAllowed(t.attach)) return null;
  const said = Array.isArray(t.text) ? (t.text as readonly string[]) : t.text ? [t.text as string] : [];
  const parts = said.map(borrowWords), fixed = parts.some((p, i) => p !== said[i]);
  const kept = parts.filter((p) => textAllowed(p));
  const replies = Array.isArray(t.replies) ? (t.replies as Reply[]) : [];
  const left = calmReplies(replies);
  if (replies.length && !left.length) return null;
  if (kept.length === parts.length && fixed) return { ...t, text: Array.isArray(t.text) ? kept : kept[0], ...(replies.length && { replies: left }) };
  if (kept.length === parts.length) return left === replies ? t : { ...t, replies: left };
  if (!kept.length || !LASTING.test(t.from) || parts.some((p) => namesRough(p) || roughLines.has(tidy(p)))) return null;
  return { ...t, text: kept, ...(replies.length && { replies: left }) };
}

export const calmBlock = (s: string) => (textAllowed(borrowWords(s)) ? borrowWords(s) : 'Not available right now');
