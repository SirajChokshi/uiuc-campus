import type { LiveActivity, Notice, PhoneService } from '../../../hud/phone-os/api.ts';
import { played } from '../../nmission/clock.ts';
import { deskOf } from '../../phone-offers/hook.ts';
import { CABBY, GIGS } from './chat.ts';
import { liveKey } from './copy.ts';
import { Lull, YIELD } from './pace.ts';

export interface Shared { lull: Lull; cabby: boolean; gigs: boolean }
const shared = new WeakMap<PhoneService, Shared>();
export function sharedOf(phone: PhoneService): Shared {
  let s = shared.get(phone);
  if (!s) {
    shared.set(phone, (s = { lull: new Lull(), cabby: false, gigs: false }));
    const lull = s.lull, ev = phone.ctx?.events;
    const hear = (e: { contact: string }) => { if (e.contact !== CABBY && e.contact !== GIGS) lull.heard(phone.played); };
    ev?.on('phone:message', hear); ev?.on('phone:reply', hear);
  }
  return s;
}

const loop = (phone: PhoneService) => { try { return phone.ctx ? deskOf(phone.ctx) : null; } catch { return null; } };

export function mayText(phone: PhoneService, s: Shared, calm: number): boolean {
  const now = phone.played;
  if (!s.lull.open(now, calm)) return false;
  const d = loop(phone);
  if (d && (d.busy || d.held)) return false;
  const yielding = s.lull.since(now) < YIELD;
  for (const t of phone.messages.threads) {
    if (t.contact.id === CABBY || t.contact.id === GIGS) continue;
    if (t.typing || (yielding && t.prompt)) return false;
  }
  return true;
}

export const wanted = (phone: PhoneService) => loop(phone)?.wanted ?? true;

export function hush(phone: PhoneService, secs: number) {
  const f = (phone.ctx?.services?.activities as { flow?: { idle?: number; gap?: number } } | undefined)?.flow;
  if (f && typeof f.idle === 'number' && typeof f.gap === 'number') { f.idle = 0; f.gap = secs; }
}

export const chatty = (phone: PhoneService) => played(phone.ctx?.config);

export const inFront = (phone: PhoneService, app: string) => phone.isOpen && phone.current === app;

export function tell(phone: PhoneService, n: Notice | null) {
  if (n && !inFront(phone, n.app)) phone.notify(n);
}

export function outcome(phone: PhoneService, n: Notice | null) {
  if (n && phone.isOpen && phone.current !== n.app) phone.notify(n);
}

export function drop(phone: PhoneService, id: string) {
  if (phone.noticeState(id) !== 'gone') phone.dismiss(id);
}

export function free(phone: PhoneService, s: Shared): boolean {
  if (s.cabby || s.gigs || phone.isOpen || phone.showing || !phone.idle || phone.prefs.quiet) return false;
  return !phone.ctx?.services?.activities?.active;
}

export class Slot {
  private phone: PhoneService;
  private key: string;
  private sig = '';
  constructor(phone: PhoneService, key: string) { this.phone = phone; this.key = key; }
  get on() { return this.sig !== ''; }
  set(a: LiveActivity | null): boolean {
    const sig = liveKey(a);
    if (sig === this.sig) return false;
    this.sig = sig;
    this.phone.live(this.key, a);
    return true;
  }
}

export class Settle {
  sat = 0;
  calm = 0;
  step(dt: number, idle: boolean) { if (idle) { this.sat += dt; this.calm += dt; } else this.calm = 0; }
}
