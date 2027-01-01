import type { WorldPerson } from '../../activities/phone-offers/people.ts';
import { fillPronouns, genderMismatches, genderOf, personaOf, readGender, restorePersona, savedGender, type Gender } from '../../characters/api.ts';
import type { Contact } from '../phone-os/api.ts';
import { emojiGender, emojiOf } from '../phone-os/avatar.ts';

const NOBODY = new Set(['campus.board', 'cabby.app', 'gigs.app', 'life.crew', 'story.club', 'play.crew', 'race.grid']);
const SERVICE = /^(campus board|cabby|gigs|study group|lost & found club|pickup ppl|chambana grand prix)$/i;

export const isPerson = (c: Pick<Contact, 'id' | 'name' | 'members' | 'service'>) => !c.service && !c.members?.length && !NOBODY.has(c.id) && !SERVICE.test(c.name ?? '');


export interface Saved { gender?: unknown; sex?: unknown; female?: unknown; role?: unknown; identity?: unknown; name?: unknown; emoji?: unknown }
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export function restoreContact(id: string, name: string, s: Saved, world?: WorldPerson | null): Contact {
  const role = str(s.role), identity = str(s.identity), given = readGender(s.gender);
  const old = readGender(s.sex) ?? (typeof s.female === 'boolean' ? (s.female ? 'female' : 'male') : savedGender(identity));
  const model = world?.gender ?? old;
  const p = restorePersona({ gender: given, role, name, identity, seed: id }, model);
  return { id, name: p.name, gender: p.gender, ...(role && { role }), ...(identity && { identity }) };
}

export function personOf(c: Contact, had?: Contact | null, world?: WorldPerson | null): Contact {
  if (!isPerson(c)) {
    if (c.gender === undefined && c.voice === undefined && c.pronouns === undefined) return c;
    const { gender: _g, voice: _v, pronouns: _p, ...rest } = c;
    return rest;
  }
  const role = world?.role ?? c.role ?? had?.role;
  const renamed = !!world && !world.label && !!world.name && !!world.cast && world.name !== world.cast;
  const asked = renamed ? (c.name.includes(world!.cast!) ? c.name.replace(world!.cast!, world!.name) : world!.name) : c.name;
  const given = world?.gender ?? genderOf(c);
  const kept = had?.gender ?? null;
  const seed = world?.seed ?? c.id;
  const p = personaOf({ gender: given, role, name: asked, model: kept, seed });
  const out: Contact = { ...c, name: p.name, gender: p.gender, voice: p.voice, pronouns: p.pronouns };
  if (role) out.role = role;
  if (c.emoji) {
    const e = emojiOf(c.emoji, p.gender);
    if (e) out.emoji = e; else delete out.emoji;
  }
  return out;
}

export function contactMismatches(c: Contact, world?: WorldPerson | null): string[] {
  if (!isPerson(c)) return c.gender ? ['a group or service has a gender'] : [];
  const out = genderMismatches({ gender: c.gender, role: c.role, name: c.name, voice: c.voice, pronouns: c.pronouns });
  const face = emojiGender(c.emoji);
  if (face && face !== c.gender) out.push(`avatar is ${face}, not ${c.gender}`);
  if (world && world.gender !== c.gender) out.push(`is ${c.gender}, in the world ${world.gender}`);
  return out;
}


const SLOT = /\{([^{}@=+|]+)(\+?)(?:=([^{}@|]+)\|([^{}@|]+))?@([^{}]*)\}/g;
const ANY = /\{[^{}]+\}/;
const PRONOUN: Record<string, string> = { she: 'she', he: 'he', him: 'him', her: 'her', his: 'his', hers: 'hers', herself: 'herself', himself: 'himself' };

export const written = (s: string) => (s.includes('@') ? s.replace(SLOT, (_, w: string) => w) : s);

export type Who = (id: string) => { gender: Gender; name?: string } | null | undefined;

function slot(w: string, plus: string, f: string | undefined, m: string | undefined, who: { gender: Gender; name?: string }) {
  if (f !== undefined && m !== undefined) return who.gender === 'female' ? f : m;
  const k = w.toLowerCase(), key = k === 'her' && plus ? 'his' : PRONOUN[k] ?? k;
  const out = fillPronouns(`{${key}}`, who.gender);
  if (out[0] === '{') return w;
  const word = out === "ma'am" && w.includes('’') ? 'ma’am' : out;
  if (w.length > 1 && w === w.toUpperCase()) return word.toUpperCase();
  return w[0] === w[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

export function fillSlots(text: string, self: string, who: Who): string {
  if (!ANY.test(text)) return text;
  const out = text.replace(SLOT, (all, w: string, plus: string, f: string | undefined, m: string | undefined, id: string) => {
    const p = who(id || self);
    return p ? slot(w, plus, f, m, p) : w;
  });
  if (!out.includes('{')) return out;
  const p = who(self);
  return p ? out.replace(/\{[^{}]+\}/g, (s) => (s === '{title}' ? s : fillPronouns(s, p.gender))) : out;
}

export function slotMismatches(template: string, text: string, self: string, who: Who): string[] {
  return fillSlots(template, self, who) === text ? [] : [`"${text}" disagrees with "${template}"`];
}


interface Learned { re: RegExp; template: string; plain: string[] }
const learned = new Map<string, Learned>();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function learnSlots(lines: unknown) {
  if (typeof lines === 'string') {
    if (!lines.includes('@') || learned.has(lines)) return;
    const plain: string[] = [];
    let re = '', at = 0, any = false;
    for (const m of lines.matchAll(/\{[^{}]+\}/g)) {
      const before = lines.slice(at, m.index);
      plain.push(before);
      re += escape(before);
      const s = new RegExp(SLOT.source).exec(m[0]);
      if (s && s[0] === m[0]) {
        const [, w, plus, f, g] = s;
        re += `(?:${escape(slot(w, plus, f, g, { gender: 'female' }))}|${escape(slot(w, plus, f, g, { gender: 'male' }))}|${escape(w)})`;
        any = true;
      } else re += '(.+?)';
      at = m.index! + m[0].length;
    }
    if (!any) return;
    plain.push(lines.slice(at));
    learned.set(lines, { re: new RegExp(`^${re}${escape(lines.slice(at))}$`, 'u'), template: lines, plain });
    return;
  }
  if (Array.isArray(lines)) { for (const l of lines) learnSlots(l); return; }
  if (lines && typeof lines === 'object') for (const v of Object.values(lines)) learnSlots(v);
}

export function recallSlots(text: string): string | null {
  for (const l of learned.values()) {
    if (!l.plain.every((p) => !p || text.includes(p))) continue;
    const m = l.re.exec(text);
    if (!m) continue;
    let i = 1;
    return l.template.replace(/\{[^{}]+\}/g, (s) => (s.includes('@') ? s : m[i++] ?? s));
  }
  return null;
}

export function rename(text: string, was: string, now: string) {
  if (!was || was === now) return text;
  const a = was.replace(/\s*\([^)]*\)/g, '').trim().split(/\s+/), b = now.replace(/\s*\([^)]*\)/g, '').trim().split(/\s+/);
  const swap = (t: string, x: string, y: string) => t.replace(new RegExp(`(?<![\\p{L}])${escape(x)}(?![\\p{L}])`, 'giu'), (s) => (s === s.toLowerCase() ? y.toLowerCase() : s === s.toUpperCase() ? y.toUpperCase() : y));
  if (a.length !== b.length) return swap(text, a.join(' '), b.join(' '));
  a.forEach((x, i) => { if (x !== b[i]) text = swap(text, x, b[i]); });
  return text;
}
