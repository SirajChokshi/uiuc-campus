import type { Context } from '../scheme.ts';
import { controlName, reachNow, type Named } from './lookup.ts';
import { CLASSIC, listSituation, meaning, PAD_KEY } from './meaning.ts';
import { act, begins, clause, filledFrom, fit, forWhat, noun, slotAt, TOKEN, tokenOf, useOf, VERB, verbOf, type Said, type Use } from './phrase.ts';

const LETTERS = '[A-HJ-PR-Z]';
const NAMED = `WASD|W/A/S/D|W A S D|A/D|W/S|Shift|Spacebar|Space|Tab|Escape|Esc|Alt|LMB|RMB|${PAD_KEY}`;
const MAYBE = new RegExp(`\\{|(?<![\\w'’\\-.&%$#@/])(?:${NAMED}|${LETTERS})(?![\\w'’\\-&%$@])|[Cc]lick|stick`);
const FIND = new RegExp(`${TOKEN.replace('(?:key|press|hold)', '(?:[Kk][Ee][Yy]|[Pp][Rr][Ee][Ss][Ss]|[Hh][Oo][Ll][Dd])')}|(?:(?<![\\w'’\\-.&%$#@/])|(?<=\\b[A-Z]/))(?:${NAMED}|${LETTERS})(?![\\w'’\\-&%$@]|\\.\\w|\\+(?!\\s))`, 'g');

const VERB_BEFORE = new RegExp(`(?:^|[^\\w-])(${VERB})(?: on)? $`);
const WEAK_VERB = /^(?:use|push|hit)$/i;
const AFTER_WEAK = /^(?:$|[.,!?;:)…·]| (?:to|for|again|now|when|while|and|or|then|once|twice|three|as|at|in|on|near|by|quickly|repeatedly|rapidly|until|before|after|if)\b)/;
const WITH = /\b(?:board|hop|jump|boost|sprint|run|honk|ring|toot|beep|open|opens|close|call|brake|stop|steer|drive|move|walk|accelerate|reverse|punch|attack|dodge|block|heal|eat|interact|grab|catch|take|pick|drop|throw|shoot|spray|fire|answer|accept|confirm|skip|reset|switch|toggle|change|aim|look|signal|cheer|wave|talk|enter|exit|leave|mount|dismount|ride|drift|slide|ollie|brace|use|start|select|it|them|up|down|off|out|in|over|back|again|steadily|gently|quickly)(?: (?:it|them|him|her|up|down|off|out|in|over|back|on|steadily|gently|quickly))? with $/i;
const NOT_WITH = /\b(?:start|starts|starting|begin|begins|end|ends|spell|spelled|spelt|rhymes?|filled|marked|labell?ed|lettered|graded|passed|scored|finished|ended|left|stuck|comes?|came|goes|went|along|together)\w* with $/i;
const OF = /\b(?:bursts?|taps?|press(?:es)?|touch(?:es)?|hold) of $/i;
const EASE = /\b(?:[Ee]ase off|[Ee]ase up on|[Ll]ay off|[Gg]o easy on|[Ss]tay on|[Ll]ean on) $/;

const FOLLOW = /^ (?:to|for|again|now|when|while|in the open|on foot)\b/;
const SUBJECT = /^ (?:boosts|changes|opens|toggles|switches|closes|brings up|calls up|shows|lets you|honks|brakes|accelerates|reverses|sprints|jumps|dodges|punches|heals|resets|skips|cycles|cancels|is (?:the|your|for|to)|will (?:open|let|take|bring|show|toggle|switch|reset))\b/;
const LABEL = /^(?::| =| [-–—]) (?=[A-Za-z])/;
const JOIN = /^(?:,? or |,? and | ?\/ ?|,? then )$/;
const PAIR = /^(?: ?\/ ?| or | and )/;

const PROSE_BEFORE = /\b(?:grade|grades|graded|scored|marks|vitamin|type|class|section|gate|lot|room|wing|building|bldg|hall|block|row|seat|floor|zone|option|choice|answer|part|team|group|unit|apt|apartment|suite|exhibit|appendix|phase|stage|tier|rank|size|model|series|hepatitis|blood|chord|letter|initial|post|annex|parking|final|midterm|quiz|exam|essay|paper|report)\s*$/i;
const PROSE_AFTER = /^ (?:flat|sharp|minor|major|minus|plus|grade|average|student|game|team|list|side|Mart|axis)\b/;
const GRADED = /\b(?:grade|grades|graded|gpa|report card|transcript)\b/i;

function prose(t: string, at: number, k: string) {
  if (k.length > 1) return false;
  const left = t.slice(Math.max(0, at - 24), at);
  if (PROSE_BEFORE.test(left.replace(/[([{]$/, ''))) return true;
  return /^[A-DF]$/.test(k) && GRADED.test(t) && !/\b(?:press|car|drive|get in|get out|bike)\b/i.test(t);
}

function reword(t: string, pad: boolean, keep: (s: string) => string): string {
  if (t.includes('look behind')) {
    t = t.replace(/(?:C changes camera\. Hold C|Press the right stick to change camera\. Hold it) to look behind\./,
      () => keep(`${controlName('camera', 'drive', pad)} changes camera. Hold ${controlName('lookBack', 'drive', pad)} to look behind.`));
  }
  if (t.includes('on foot') || t.includes('when no car is near')) {
    const r = reachNow('horn', 'foot', pad);
    if (r) {
      const wheel = r.how === 'wheel', k = r.name;
      t = t.replace(/\b([Pp]ress H|[Hh]old Y) (?:on foot|when no car is near)\b/g, (_, w: string) => {
        const v = wheel ? 'hold' : 'press';
        return keep(`${/^[A-Z]/.test(w) ? v[0].toUpperCase() + v.slice(1) : v} ${k} on foot`);
      })
        .replace(/\bwith H on foot\b/g, () => keep(wheel ? `when you hold ${k} on foot` : `with ${k} on foot`))
        .replace(/\(H on foot\)/g, () => keep(wheel ? `(hold ${k} on foot)` : `(${k} on foot)`))
        .replace(/\bH on foot\b/g, () => keep(wheel ? `hold ${k} on foot` : `${k} on foot`));
    }
  }
  return t;
}

const CLICK = '(?:[Ll]eft[- ]?)?[Cc]lick';
const CLICK_FIRST = new RegExp(`\\b${CLICK}(?: or | ?\\/ ?)(\\[?[EFJ]\\]?)(?![\\w'’-])`, 'g');
const CLICK_AFTER = new RegExp(`(\\[[EFJ]\\]|(?<=\\b(?:[Pp]ress|[Hh]old|[Tt]ap|[Hh]it|[Uu]se) )[EFJ]|(?<![\\w'’-])J)(?: or | ?\\/ ?)${CLICK}\\b`, 'g');

function plain(t: string): string {
  if (t.includes('lick')) t = t.replace(CLICK_FIRST, '$1').replace(CLICK_AFTER, '$1');
  if (t.includes('stick')) {
    t = t.replace(/\b([Cc])lick (?:in )?the (left|right) stick\b/g, (_, c: string, s: string) => `${c === 'C' ? 'P' : 'p'}ress ${s === 'left' ? 'L3' : 'R3'}`)
      .replace(/\b([Pp]ress|[Hh]old) (?:in )?the (left|right) stick\b/g, (_, v: string, s: string) => `${v} ${s === 'left' ? 'L3' : 'R3'}`);
  }
  return t;
}

interface Hit { from: number; to: number; k: string; wrap: '' | '[' | '{' | '(' }

function hits(t: string): Hit[] {
  const out: Hit[] = [];
  for (const m of t.matchAll(FIND)) {
    const k = m[0], from = m.index, to = from + k.length;
    if (k[0] === '{') { out.push({ from, to, k, wrap: '' }); continue; }
    const a = t[from - 1], b = t[to];
    if (a === '[' && b === ']') out.push({ from: from - 1, to: to + 1, k, wrap: '[' });
    else if (a === '{' && b === '}') { if (t[from - 2] !== '$') out.push({ from: from - 1, to: to + 1, k, wrap: '{' }); }
    else if (a === '(' && b === ')') out.push({ from: from - 1, to: to + 1, k, wrap: '(' });
    else out.push({ from, to, k, wrap: '' });
  }
  return out;
}

const isMove = (k: string) => /^[WASD]$/.test(k);

type Form = '' | 'verb' | 'with' | 'follow' | 'subject' | 'label' | 'aside' | 'joined' | 'key';

function formOf(t: string, h: Hit, prev: Hit | null, next: Hit | null): { form: Form; verb?: string; at?: number } {
  const left = t.slice(Math.max(0, h.from - 40), h.from), right = t.slice(h.to, h.to + 40), k = h.k;
  const v = VERB_BEFORE.exec(left);
  const verb = v ? { form: 'verb' as Form, verb: v[1], at: h.from - (v[0].length - (v[0].indexOf(v[1]))) } : null;
  if (h.wrap === '[' || h.wrap === '{') return verb ?? { form: 'aside' };
  if (PROSE_AFTER.test(right)) return { form: '' };
  if (h.wrap === '(') {
    if (/\w$/.test(left) || prose(t, h.from, k)) return { form: '' };
    if (k.length === 1 && /^ [a-z]/.test(right) && /\([A-D]\) [a-z].*\([A-D]\) [a-z]/.test(t)) return { form: '' };
    if (k.length === 1 && !left.trim() && /^[A-D]$/.test(k)) return { form: '' };
    return { form: 'aside' };
  }
  if (prev && JOIN.test(t.slice(prev.to, h.from))) {
    if (k !== 'A' || !/^ [a-z]/.test(right) || FOLLOW.test(right)) return { form: 'joined' };
  }
  if (verb) {
    const w = verb.verb;
    if (k === 'A' && !/^(?:tap|press|hit|mash)$/i.test(w) && !/^ (?:to|and|while|or)\b/.test(right)) return { form: '' };
    if (k === 'A' && /^ (?:[a-z]+)/.test(right) && !AFTER_WEAK.test(right)) return { form: '' };
    if (WEAK_VERB.test(w) && k.length === 1 && !AFTER_WEAK.test(right)) return { form: '' };
    if (/^use$/i.test(w) && /^[A-D]$/.test(k) && !(next && isMove(next.k) && PAIR.test(right))) return { form: '' };
    if (/^hit$/i.test(w) && /^[CDF]$/.test(k) && !/^ (?:to|for|again|now)\b/.test(right)) return { form: '' };
    if (/^(?:hold|release)$/i.test(w) && /^[CD]$/.test(k) && !AFTER_WEAK.test(right)) return { form: '' };
    if (k === 'Shift' && /^ (?:over|manager|lead|change)\b/.test(right)) return { form: '' };
    if (k === 'Escape' && !/^(?:press|tap|hit)$/i.test(w)) return { form: '' };
    return verb;
  }
  if (k === 'Escape') return { form: '' };
  if (/^ (?:key|button)\b/.test(right) && !/\b(?:a|any|every|each|one|no) $/i.test(left) && !(k === 'A' && !/\bthe $/.test(left))) return { form: 'key' };
  const e = EASE.exec(left);
  if (e && (k.length > 1 || isMove(k))) return { form: 'follow' };
  if (WITH.test(left) && !NOT_WITH.test(left) && AFTER_WEAK.test(right)) {
    if (!(k.length === 1 && /\b(?:it|them|up|down|off|out|in|over|back|again|use|start|take|drop|throw|stop|answer|talk|leave|enter|move|call|fire|change|select|wave|look) with $/i.test(left) && !/^[EFHJMPUWX]$/.test(k))) return { form: 'with' };
  }
  if (OF.test(left) && (k.length > 1 || !/^[A-D]$/.test(k))) return { form: 'follow' };
  const start = begins(t, h.from) || /(?:^|[\s,(])(?:or|and|then) $/.test(left) || /, $/.test(left);
  const head = begins(t, h.from) || left.endsWith('(');
  if (left.endsWith('(') && (/^ to [a-z]/.test(right) || (k !== 'A' && /^ for [a-z]/.test(right)))) return { form: 'follow' };
  if (next && isMove(k) && isMove(next.k) && /^(?:AD|SW)$/.test([k, next.k].sort().join('')) && PAIR.test(right) && right.slice(0, next.from - h.to).length <= 5 && (head || /^ (?:to|for)\b|^\)/.test(t.slice(next.to, next.to + 6)))) return { form: 'follow' };
  if (LABEL.test(right) && head) {
    const listed = /·| \| /.test(t) && right[0] === ':';
    if (!listed && !/^\s?\S* [a-z]/.test(right)) return { form: '' };
    if (k.length === 1 && (!/^[EFHJMPRUXGCLBW]$/.test(k) || !listed && !/^\s?\S* (?:jump|hop|boost|sprint|horn|honk|siren|bell|lights|reset|map|phone|camera|radio|interact|use|open|skip|exit|enter|drive|accelerate|brake|reverse|punch|attack|heal|slide|skate|skid|accept|decline|dismiss|swap|talk|grab|throw|shoot|fire|spray)\b/.test(right))) return { form: '' };
    if (k === 'Shift' && !listed && !/^: (?:boost|sprint|run|speed|push|grab|hold|walk|dash)/.test(right)) return { form: '' };
    return { form: 'label' };
  }
  if (SUBJECT.test(right) && (head || start)) {
    if (k === 'A') return { form: '' };
    if (/^ is /.test(right) && k.length === 1 && !/^ is (?:the |your |for |to )?(?:map|phone|camera|horn|jump|boost|sprint|radio|interact|the map|your map|your phone|the phone)\b/.test(right)) return { form: '' };
    if (k === 'Shift' && !/^ (?:boosts|sprints|is (?:for|to))\b/.test(right)) return { form: '' };
    return { form: 'subject' };
  }
  if (FOLLOW.test(right) && start) {
    const word = /^ (\w+)/.exec(right)![1];
    if (word === 'to') {
      if (k === 'A' && !/^ to (?:jump|hop|dodge|drift|slide|ollie|confirm|select|accept|continue|skip|get|start|handbrake|vault|climb)\b/.test(right)) return { form: '' };
      if (k.length === 1 && !/^[AEFHJMPUXBRWY]$/.test(k)) return { form: '' };
      if (k === 'W' || k === 'B' || k === 'Y' || k === 'R') { if (!/^ to (?:move|go|walk|drive|accelerate|sprint|boost|run|skate|ride|cancel|close|back|get|enter|exit|open|switch|change|leave|tune|cycle|board)\b/.test(right)) return { form: '' }; }
      if (!/^ to [a-z]{2}/.test(right)) return { form: '' };
      if (/^Space/.test(k) && !/^ to (?:jump|hop|leap|dodge|block|drift|slide|ollie|vault|climb|skip|continue|confirm|start|stop|brake|handbrake|get|ring|throw|shoot|serve|launch|charge|flap|swim|dive|pop|bail|let|release|drop|accept|begin|play|take|fire|boost|flip|land|kick|hit|swing|catch|pull|use|select|close|go|move|escape|break|struggle|mash|free)\b/.test(right)) return { form: '' };
      return { form: 'follow' };
    }
    if (k.length > 1 && k !== 'Tab' && k !== 'Alt' && head) return { form: k === 'Shift' && word !== 'for' && word !== 'again' ? '' : 'follow' };
    if ((word === 'in' || word === 'on') && /^[EF]$/.test(k)) return { form: 'follow' };
    if (word === 'again' && /^[EFHJMPU]$/.test(k) && head) return { form: 'follow' };
  }
  return { form: '' };
}

function resolve(t: string, h: Hit, c: Context, pad: boolean, form: Form, verb = '', paired = false): Use | null {
  const near = clause(t, h.from, h.to);
  const held = !!verb && verbOf(verb) === 'hold';
  const marked = h.wrap === '[' || h.wrap === '{';
  const sure = marked || (form === 'verb' && !WEAK_VERB.test(verb)) || form === 'label';
  const base = h.wrap === '{' && h.k !== 'F' ? 'drive' : form === 'label' ? listSituation(t, c) : c;
  const m = meaning(h.k, near, t, base, !marked && !paired, held, sure);
  if (!m) return null;
  if (h.wrap === '{' && h.k !== 'F') m.c = 'drive';
  if (m.back) return { n: 'pause', c: m.c, pad, r: { name: pad ? 'B' : 'Esc', how: 'press' } };
  return useOf(m.n, m.c, pad, near);
}

export function translate(src: string, c: Context, pad: boolean): string {
  if (src.length < 3 || !MAYBE.test(src)) return src;
  src = filledFrom(src, pad) ?? src;
  const kept: string[] = [];
  const keep = (s: string) => `\uE000${kept.push(s) - 1}\uE001`;
  const t = plain(reword(src, pad, keep));
  const list = hits(t);
  let out = '', at = 0, prev: Hit | null = null;
  for (let i = 0; i < list.length; i++) {
    const h = list[i];
    if (h.from < at) continue;
    let s: Said | null = null;
    if (h.k[0] === '{') {
      const k = tokenOf(h.k, c);
      const u = k && useOf(k.n, k.c, pad, k.pinned && k.c !== 'drive' ? '' : clause(t, h.from, h.to));
      s = !u ? { from: h.from, to: h.to, text: '' } : h.k.length === t.length && !k.verb ? { from: h.from, to: h.to, text: u.r.name } : fit(t, h.from, h.to, u, k.verb, at);
    } else {
      const next = list[i + 1] ?? null;
      const f = formOf(t, h, prev && prev.to === at ? prev : null, next);
      if (f.form) s = write(t, h, f, c, pad, at, list, i);
    }
    if (!s) { prev = null; continue; }
    out += t.slice(at, s.from) + s.text;
    at = s.to;
    prev = { ...h, to: s.to };
  }
  out += t.slice(at);
  return kept.length ? out.replace(/\uE000(\d+)\uE001/g, (_, i: string) => kept[Number(i)]) : out;
}

const boxed = (u: Use): Use => ({ ...u, r: { ...u.r, name: `[${u.r.name}]` } });

function write(t: string, h: Hit, f: { form: Form; verb?: string; at?: number }, c: Context, pad: boolean, floor: number, list: Hit[], i: number): Said | null {
  const next = list[i + 1];
  const gap = next && !h.wrap && !next.wrap && isMove(h.k) && isMove(next.k) ? t.slice(h.to, next.from) : '';
  const pair = /^(?: ?\/ ?| or | and )$/.test(gap) && /^(?:AD|SW)$/.test([h.k, next.k].sort().join(''));
  const u = resolve(t, h, c, pad, f.form, f.verb, pair);
  if (!u) return null;
  if (pair) {
    const g: Named = /[AD]/.test(h.k) ? 'steer' : 'updown';
    const name = pad ? controlName(g, u.c, true) : `${u.r.name}${gap}${controlName(CLASSIC[next.k], u.c, false)}`;
    return f.verb ? { from: Math.max(floor, f.at!), to: next.to, text: pad ? act(f.verb, { ...u, n: g, r: { name, how: 'press' } }) : `${f.verb} ${name}` } : { from: h.from, to: next.to, text: name };
  }
  const wrap = (s: string) => (h.wrap === '[' ? `[${s}]` : h.wrap === '(' ? `(${s})` : s);
  switch (f.form) {
    case 'verb': {
      const from = Math.max(floor, f.at!), why = forWhat(t, h.to);
      const said = act(f.verb!, u, false, why);
      return { from, to: h.to, text: h.wrap === '[' && !/click/i.test(u.r.name) ? act(f.verb!, boxed(u), false, why) : said };
    }
    case 'with': return { from: h.from - 5, to: h.to, text: noun(u, 'with') };
    case 'key': {
      const m = /^ (?:key|button)/.exec(t.slice(h.to))!, the = /\b([Tt])he $/.exec(t.slice(Math.max(floor, h.from - 5), h.from));
      const to = h.to + m[0].length;
      if (u.r.how === 'press' && !/click/i.test(u.r.name)) return { from: h.from, to, text: `${u.r.name} ${pad ? 'button' : 'key'}` };
      return { from: the ? h.from - 4 : h.from, to, text: the?.[1] === 'T' ? noun(u, 'subject', true) : noun(u, 'subject') };
    }
    case 'label': return { from: h.from, to: h.to, text: noun(u, 'label', true) };
    case 'subject': return { from: h.from, to: h.to, text: noun(u, 'subject', begins(t, h.from)) };
    case 'follow': case 'joined': {
      if (u.r.how === 'press' && !/click/i.test(u.r.name)) return { from: h.from, to: h.to, text: u.r.name };
      if (f.form === 'joined') return { from: h.from, to: h.to, text: u.r.how === 'press' ? u.r.name.toLowerCase() : noun(u, 'bare') };
      return fit(t, h.from, h.to, u, '', floor);
    }
    default: {
      if (h.wrap === '{') return fit(t, h.from, h.to, u, '', floor);
      if (h.wrap === '[' && u.r.how !== 'press' && slotAt(t, h.from, h.to) === 'with') return fit(t, h.from, h.to, u, '', floor);
      return { from: h.from, to: h.to, text: wrap(noun(u, 'aside')) };
    }
  }
}

const LIKELY = new RegExp(`\\{(?:key|press|hold|[A-Z]):?|(?<![\\w'’\\-.&%$#@/])(?:${NAMED}|[B-HJ-Z])(?![\\w'’\\-&%$@])|\\(A\\)|\\b(?:[Tt]ap|[Pp]ress|[Hh]old|[Hh]it|with) A\\b|^A to\\b|stick`);
export const mayName = (t: string) => t.length >= 3 && LIKELY.test(t);
