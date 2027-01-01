import type { Reply, Thread } from '../phone-os/api.ts';
import { shortName } from './list-model.ts';
import { blockOf } from './store.ts';

export type Intent = 'accept' | 'ask' | 'later' | 'decline' | 'say';

export interface HintPart { text: string; money: boolean }
export interface Choice {
  reply: Reply;
  key: string;
  intent: Intent;
  lead: boolean;
  why: string;
  hint: HintPart[];
  label: string;
}

export const MAX_OPENERS = 3;
export const MAX_CHOICES = 4;
export const GUARD = 0.45;

const RANK: Record<Intent, number> = { accept: 0, say: 1, ask: 2, later: 3, decline: 4 };
const MONEY = /(?:^|[\s(])[+−-]?\$\s?\d/;
const GO = /^(start|accept|begin|join|play|go|take|race|drive|deliver|help|enter|ride)\b/i;

function intentOf(r: Reply, guess: boolean): Intent {
  switch (r.intent) {
    case 'accept': case 'ask': case 'later': case 'decline': return r.intent;
    case undefined: case null: break;
    default: { const never: never = r.intent; void never; }
  }
  if (r.keep) return 'ask';
  if (guess && (r.leave || (r.hint && (GO.test(r.hint.trim()) || MONEY.test(r.hint))))) return 'accept';
  return 'say';
}

export function hintParts(hint: string | undefined): HintPart[] {
  if (typeof hint !== 'string') return [];
  return hint.split(/\s+[·•|]\s+|\s+[-–—]\s+/).map((s) => s.trim()).filter(Boolean).map((text) => ({ text, money: MONEY.test(text) }));
}

const WORD: Record<Intent, string> = { accept: 'Accept', ask: 'Ask', later: 'Later', decline: 'Decline', say: 'Reply' };

type Item = { reply: Reply; i: number; intent: Intent; why: string; hint: string | undefined };

const alike = (a: Item, b: Item) => !!a.reply.leave === !!b.reply.leave;

export class Turns {
  private n = 0;
  private seen = new Map<string, { turn: number; cut: boolean }>();
  of(offer: string, replies: readonly Reply[]): { turn: number; cut: boolean } {
    const accepts = replies.filter((r) => r.intent === 'accept');
    if (accepts.length < 2) return { turn: 0, cut: false };
    const k = JSON.stringify([offer, accepts.map((r) => r.text)]), over = replies.length > MAX_CHOICES;
    let t = this.seen.get(k);
    if (!t && over) {
      this.seen.set(k, (t = { turn: this.n++, cut: true }));
      if (this.seen.size > 40) this.seen.delete(this.seen.keys().next().value!);
    }
    return t ?? { turn: 0, cut: false };
  }
}

function trim(list: Item[], turn: number, cut: boolean): Item[] {
  let out = list;
  const accepts = out.filter((c) => c.intent === 'accept');
  if ((out.length > MAX_CHOICES || cut) && accepts.length > 1) {
    const open = accepts.filter((c) => !c.why), pool = open.length ? open : accepts;
    const one = { ...pool[((turn % pool.length) + pool.length) % pool.length] };
    one.hint ||= accepts.find((c) => c.hint && alike(c, one))?.hint;
    out = [one, ...out.filter((c) => c.intent !== 'accept')];
  }
  while (out.length > MAX_CHOICES) {
    const count = (k: Intent) => out.filter((c) => c.intent === k).length;
    let kind = out[out.length - 1].intent;
    for (const c of out) if (count(c.intent) > count(kind)) kind = c.intent;
    const at = out.findLastIndex((c) => c.intent === kind);
    out = out.filter((_, i) => i !== at);
  }
  return out;
}

export function choices(replies: readonly Reply[], casual = false, turn = 0, cut = false): Choice[] {
  const guess = !casual && !replies.some((r) => r.intent);
  let list: Item[] = replies.map((reply, i) => ({ reply, i, intent: intentOf(reply, guess), why: blockOf(reply), hint: reply.hint }));
  list.sort((a, b) => RANK[a.intent] - RANK[b.intent] || a.i - b.i);
  if (casual && list.length > MAX_OPENERS) list = [...list.filter((c) => !c.why), ...list.filter((c) => c.why)].slice(0, MAX_OPENERS).sort((a, b) => RANK[a.intent] - RANK[b.intent] || a.i - b.i);
  else if (!casual) list = trim(list, turn, cut);
  const lead = list.find((c) => c.intent === 'accept' && !c.why);
  return list.map((c) => {
    const { reply, intent, why } = c, hint = why ? [] : hintParts(c.hint);
    const tail = why ? `Unavailable: ${why}` : hint.map((h) => h.text).join(', ');
    return { reply, key: reply.id, intent, lead: c === lead, why, hint, label: `${WORD[intent]}: ${reply.text}${tail ? `. ${tail}` : ''}` };
  });
}

export const firstChoice = (list: readonly Choice[]) => list.findIndex((c) => !c.why);

export const signature = (list: readonly Choice[], prompt = '') => JSON.stringify([prompt, list.map((c) => [c.key, c.reply.text, c.intent, c.lead, c.why, c.hint.map((h) => h.text)])]);

export function sameOffer(a: readonly Choice[], b: readonly Choice[]) {
  const has = (l: readonly Choice[], c: Choice) => l.some((q) => q.key === c.key && q.reply.text === c.reply.text);
  return a.length > 0 && b.length > 0 && b.every((c) => has(a, c));
}

export function density(list: readonly Choice[]): 'roomy' | 'snug' | 'tight' {
  let lines = 0;
  for (const c of list) lines += Math.ceil(c.reply.text.length / 36) + (c.why || c.hint.length ? 0.8 : 0);
  return lines > 7 ? 'tight' : lines > 5.5 ? 'snug' : 'roomy';
}

export function current(replies: readonly Reply[], r: Reply): Reply | undefined {
  return replies.find((q) => q.id === r.id && q.text === r.text);
}

export function quietText(t: Pick<Thread, 'contact' | 'messages' | 'typing'>, incoming: boolean): string {
  const name = t.contact.members?.length ? '' : shortName(t.contact);
  const last = t.messages[t.messages.length - 1];
  if (incoming || t.typing) return name && name.length <= 14 ? `Waiting for ${name}…` : 'Waiting for a reply…';
  if (!last) return 'No messages yet';
  return last.mine ? 'You’re all caught up' : 'Nothing to add';
}

export class PressGuard {
  private until = -Infinity;
  private at = -Infinity;
  private span: number;
  constructor(span = GUARD) { this.span = span; }
  take(now: number) {
    if (this.held(now)) return false;
    this.at = now; this.until = now + this.span;
    return true;
  }
  held(now: number) { return now >= this.at && now < this.until; }
  release() { this.at = this.until = -Infinity; }
}
