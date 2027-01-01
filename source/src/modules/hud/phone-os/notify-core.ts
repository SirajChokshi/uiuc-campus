import type { Attachment, Message, Notice, Thread } from './api.ts';

export interface Note extends Notice { id: string; at: number; hour: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function agoText(s: number) {
  if (!(s >= 60)) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function threadOf(n: Notice): string {
  const t = n.params?.thread;
  if (typeof t === 'string' && t) return t;
  return typeof n.id === 'string' && n.id.startsWith('msg:') ? n.id.slice(4) : '';
}

export const acts = (n: Notice) => !!n.actions?.length;

export function senderOf(n: Note): string {
  if (acts(n)) return `id:${n.id}`;
  const t = threadOf(n);
  if (t) return `${n.app}#${t}`;
  if (n.avatar?.name) return `${n.app}@${n.avatar.name}`;
  return `id:${n.id}`;
}

export const chatty = (n: Note) => !senderOf(n).startsWith('id:');

export function attachText(a: Attachment | undefined, money: (v: number) => string = (v) => `$${Math.round(v)}`): string {
  if (!a) return '';
  switch (a.type) {
    case 'photo': return a.caption || 'Photo';
    case 'place': return `Location: ${a.name}`;
    case 'money': return a.amount < 0 ? `Requested ${money(-a.amount)}` : `Sent you ${money(a.amount)}`;
    case 'link': return a.title;
    default: return '';
  }
}

export function lineOf(m: Message, name: (id: string) => string | undefined, money?: (v: number) => string): string {
  const t = m.text || attachText(m.attach, money);
  const who = m.by ? name(m.by) : undefined;
  return who && t ? `${who.split(' ')[0]}: ${t}` : t;
}

const LINES = 4;
const TOGETHER = 30;
const keepHead = (l: string[]) => (l.length > LINES ? [l[0], ...l.slice(1 - LINES)] : l);

export function unreadLines(t: Thread, max: number, name: (id: string) => string | undefined, money?: (v: number) => string): string[] {
  const run: Message[] = [], want = Math.max(1, t.unread);
  for (let i = t.messages.length - 1; i >= 0 && run.length < want; i--) {
    const m = t.messages[i];
    if (m.mine || (run.length && run[0].at - m.at > TOGETHER)) break;
    run.unshift(m);
  }
  const kept = run.length > max ? [run[0], ...run.slice(run.length - max + 1)].slice(0, max) : run;
  return kept.map((m, i) => lineOf(m, i && kept[i - 1].by === m.by ? () => undefined : name, money)).filter(Boolean);
}

export function joinLines(lines: readonly string[]): string {
  const l = lines.map((s) => s.trim()).filter(Boolean);
  if (l.length < 2) return l[0] ?? '';
  return l.map((s, i) => (i < l.length - 1 && /[\p{L}\p{N})]$/u.test(s) ? `${s}.` : s)).join(' ');
}


export interface Banner<N extends Note = Note> {
  n: N;
  sender: string;
  ids: string[];
  lines: string[];
  count: number;
  left: number;
  age: number;
  waited: number;
  heard: boolean;
  urgent: boolean;
}

export interface BannerView<N extends Note = Note> {
   
  show(b: Banner<N>, swap: boolean): boolean | void;
  update(b: Banner<N>): void;
  hide(b: Banner<N>, now: boolean): void;
  ring(b: Banner<N>): void;
}

export const QUEUE_MAX = 3;
const CROWDED = 2.6;
const HURRY = 1.2;
export const BURST = 8;
const STALE = 40;
const GAP = 0.3;
const stale = (b: Banner) => b.waited > STALE && !b.urgent && !acts(b.n);

export function lifeOf(n: Notice) {
  if (typeof n.seconds === 'number' && n.seconds > 0) return n.seconds;
  return acts(n) ? 8 : 5;
}

export class BannerQueue<N extends Note = Note> {
  current: Banner<N> | null = null;
  queue: Banner<N>[] = [];
  held = false;
  private view: BannerView<N>;
  private clock = 0;
  private gap = 0;
  private heard = new Map<string, number>();

  constructor(view: BannerView<N>) { this.view = view; }

  get idle() { return !this.current && !this.queue.length; }

  post(n: N, ready: (b: Banner<N>) => boolean = () => true) {
    const sender = senderOf(n);
    if (this.current && (this.current.sender === sender || this.current.ids.includes(n.id))) {
      this.merge(this.current, n);
      if (this.queue.length) this.crowd(this.current, CROWDED);
      this.heard.set(sender, this.clock);
      this.view.update(this.current);
      return;
    }
    const q = this.queue.find((b) => b.sender === sender || b.ids.includes(n.id));
    if (q) { this.merge(q, n); q.waited = 0; return; }
    const b: Banner<N> = { n, sender, ids: [n.id], lines: n.body ? [n.body] : [], count: 1, left: lifeOf(n), age: 0, waited: 0, heard: false, urgent: n.level === 'urgent' };
    if (!this.current && !this.queue.length && this.gap <= 0 && ready(b)) { this.start(b, false); return; }
    if (n.level === 'urgent') {
      const i = this.queue.findIndex((o) => !o.urgent);
      this.queue.splice(i < 0 ? this.queue.length : i, 0, b);
    } else this.queue.push(b);
    while (this.queue.length > QUEUE_MAX) {
      const i = this.queue.findIndex((o) => !o.urgent && !acts(o.n));
      this.queue.splice(i < 0 ? 0 : i, 1);
    }
    if (this.current) this.crowd(this.current, n.level === 'urgent' && !this.current.urgent ? HURRY : CROWDED);
  }

  private merge(b: Banner<N>, n: N) {
    const same = b.n.body === n.body && b.n.title === n.title;
    if (chatty(n)) {
      if (n.body && !same) b.lines = keepHead([...b.lines, n.body]);
      if (!same) b.count++;
    } else b.lines = n.body ? [n.body] : [];
    if (!b.ids.includes(n.id)) b.ids.push(n.id);
    b.urgent ||= n.level === 'urgent';
    b.n = n;
    b.left = chatty(n) ? Math.max(b.left, Math.min(lifeOf(n), Math.max(3.5, lifeOf(n) * 0.8))) : lifeOf(n);
  }

  private crowd(b: Banner<N>, keep: number) {
    if (acts(b.n)) keep = Math.max(keep, Math.min(6, lifeOf(b.n)));
    b.left = Math.min(b.left, Math.max(keep - b.age, keep < CROWDED ? 0.4 : 1.6));
  }

  private start(b: Banner<N>, swap: boolean) {
    this.current = b; this.held = false; b.age = 0;
    if (this.queue.length) this.crowd(b, CROWDED + 0.6);
    if (this.view.show(b, swap) === false) { this.current = null; b.waited = 0; this.queue.unshift(b); return; }
    const last = this.heard.get(b.sender);
    if (!b.heard && b.n.sound !== false && !(last !== undefined && this.clock - last < BURST)) this.view.ring(b);
    b.heard = true;
    this.heard.set(b.sender, this.clock);
    if (this.heard.size > 24) for (const [k, t] of this.heard) if (this.clock - t > BURST) this.heard.delete(k);
  }

  suspend() {
    const b = this.current;
    if (!b) return;
    this.current = null; this.held = false;
    this.view.hide(b, true);
    if (b.left > 1 || acts(b.n) || b.urgent) { b.left = Math.max(b.left, Math.min(3, lifeOf(b.n))); b.waited = 0; this.queue.unshift(b); }
  }

  end(now = false) {
    const b = this.current;
    if (!b) return;
    this.current = null; this.held = false;
    this.heard.set(b.sender, this.clock);
    this.view.hide(b, now);
    this.gap = now ? 0 : GAP;
  }

  has(id: string) { return this.queue.some((b) => b.n.id === id); }

  drop(id: string) {
    this.queue = this.queue.filter((b) => b.n.id !== id);
    if (this.current?.n.id === id) this.end();
  }

  reset() { this.queue = []; this.end(true); this.gap = 0; }

  tick(dt: number, visible: (b: Banner<N>) => boolean, ready: (b: Banner<N>) => boolean) {
    if (dt > 0) this.clock += dt;
    if (this.idle) { if (this.gap > 0) this.gap -= dt; return; }
    if (this.queue.length) {
      for (const b of this.queue) b.waited += dt;
      if (this.queue.some((b) => stale(b))) this.queue = this.queue.filter((b) => !stale(b));
    }
    const b = this.current;
    if (b) {
      if (!visible(b)) { this.suspend(); return; }
      b.age += dt;
      if (!this.held) b.left -= dt;
      if (b.left > 0) return;
      const i = this.queue.findIndex(ready);
      if (i >= 0) { this.heard.set(b.sender, this.clock); this.start(this.queue.splice(i, 1)[0], true); } else this.end();
      return;
    }
    if ((this.gap -= dt) > 0) return;
    const i = this.queue.findIndex(ready);
    if (i >= 0) this.start(this.queue.splice(i, 1)[0], false);
  }
}


export interface Group<N extends Note = Note> { app: string; items: N[] }

export function groupBy<N extends Note>(list: readonly N[]): Group<N>[] {
  const m = new Map<string, Group<N>>();
  for (const n of list) {
    const g = m.get(n.app);
    if (g) g.items.push(n); else m.set(n.app, { app: n.app, items: [n] });
  }
  return [...m.values()];
}

export const moreText = (n: number, app: string) => `${n} more ${app === 'messages' ? (n === 1 ? 'message' : 'messages') : n === 1 ? 'notification' : 'notifications'}`;

export function clockText(hour: number) {
  const m = Math.floor(((((hour || 0) % 24) + 24) % 24) * 60 + 1e-6) % 1440;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS: [string, number][] = [['September', 30], ['October', 31]];

export function dateText(played: number, short = false) {
  const d = Math.max(0, Math.floor((played || 0) / 2880));
  let day = 14 + (d % 42), i = 0;
  while (day > MONTHS[i][1]) day -= MONTHS[i++][1];
  const w = DAYS[d % 7], m = MONTHS[i][0];
  return short ? `${w.slice(0, 3)} ${m.slice(0, 3)} ${day}` : `${w}, ${m} ${day}`;
}

export interface Sky { glyph: string; label: string; temp: number; low: number; high: number }
const SKY: Record<string, [string, string, number]> = {
  clear: ['sun', 'Sunny', 0], cloudy: ['cloud', 'Cloudy', -3], overcast: ['cloud', 'Overcast', -6],
  rain: ['rain', 'Rain', -9], storm: ['rain', 'Storms', -8], fog: ['fog', 'Fog', -8], snow: ['snow', 'Snow', -38],
};

export function skyOf(weather: string | undefined, hour: number, night?: number): Sky {
  const k = weather && Object.hasOwn(SKY, weather) ? weather : 'clear';
  const [g, label, off] = SKY[k];
  const dark = night !== undefined ? night > 0.5 : hour < 6.5 || hour >= 19;
  const low = 54 + off, high = 72 + off - (off < 0 ? 3 : 0);
  const warm = 0.5 + 0.5 * Math.cos((((hour - 15) / 24) * Math.PI * 2));
  return { glyph: k === 'clear' && dark ? 'moon-fill' : g, label: k === 'clear' && dark ? 'Clear' : label, temp: Math.round(low + (high - low) * warm), low, high };
}

export function cashText(v: number) {
  const n = Math.round(Number(v) || 0), a = Math.abs(n), s = n < 0 ? '−$' : '$';
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (a >= 1e4) return `${s}${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
  return s + String(a).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const RIGHT = ['camera', 'photos', 'maps', 'activities'];
const LEFT = ['maps', 'cabby', 'transit', 'messages', 'activities', 'homes'];

export function quickApps(has: (id: string) => boolean, others: readonly string[] = []): [string | undefined, string | undefined] {
  const right = RIGHT.find(has) ?? others.find((id) => id !== 'settings' && has(id));
  const left = [...LEFT, ...others].find((id) => id !== right && id !== 'settings' && has(id));
  return [left, right];
}


export function spring(damping = 0.72, steps = 28): number[] {
  const w = 11, z = clamp(damping, 0.3, 0.99), wd = w * Math.sqrt(1 - z * z), out: number[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * (7 / (z * w));
    out.push(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t)));
  }
  out.push(1);
  return out;
}
