import type { XZ } from '../../../core/data.ts';
import type { Glyph, Message, Params, Thread } from '../phone-os/api.ts';

export type Card =
  | { kind: 'photo'; photo: string; art: string; caption: string }
  | { kind: 'place'; at: XZ; name: string; detail: string }
  | { kind: 'money'; amount: number; note: string }
  | { kind: 'link'; app: string; title: string; detail: string; params?: Params; glyph?: Glyph; color?: string }
  | { kind: 'other'; title: string };

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 240) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);

export function point(v: unknown): XZ | null {
  const [x, z] = Array.isArray(v) ? [v[0], v[1]] : isObj(v) ? [v.x, v.z] : [];
  return typeof x === 'number' && typeof z === 'number' && Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null;
}

function glyphOf(v: unknown): Glyph | undefined {
  if (typeof v === 'string') return v || undefined;
  return isObj(v) && typeof v.path === 'string' && v.path ? { path: v.path, fill: v.fill === true } : undefined;
}

function colorOf(v: unknown): string | undefined {
  return typeof v === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/+-]+\))$/i.test(v.trim()) ? v.trim() : undefined;
}

function paramsOf(v: unknown): Params | undefined {
  if (!isObj(v)) return undefined;
  const out: Params = {};
  for (const [k, x] of Object.entries(v)) if (typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) out[k] = x;
  return Object.keys(out).length ? out : undefined;
}

export function read(a: unknown): Card {
  try {
    if (!isObj(a)) return { kind: 'other', title: '' };
    switch (a.type) {
      case 'photo': return { kind: 'photo', photo: str(a.photo), art: str(a.art), caption: str(a.caption) };
      case 'place': {
        const at = point(a.at), name = str(a.name, 120);
        return at ? { kind: 'place', at, name, detail: str(a.detail, 120) } : { kind: 'other', title: name };
      }
      case 'money': {
        const amount = num(a.amount);
        return Number.isFinite(amount) ? { kind: 'money', amount, note: str(a.note, 160) } : { kind: 'other', title: str(a.note) };
      }
      case 'link': {
        const app = str(a.app, 80), title = str(a.title, 160);
        if (!app) return { kind: 'other', title };
        return { kind: 'link', app, title, detail: str(a.detail), params: paramsOf(a.params), glyph: glyphOf(a.glyph), color: colorOf(a.color) };
      }
      default: return { kind: 'other', title: str(a.title, 120) || str(a.name, 120) || str(a.caption, 120) || str(a.label, 120) };
    }
  } catch { return { kind: 'other', title: '' }; }
}


const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function dollars(v: number): string {
  const c = Math.round(Math.abs(Number(v) || 0) * 100);
  return `$${(c % 100 ? cents : whole).format(c / 100)}`;
}

export interface Payment { amount: string; status: string; request: boolean;   size: number }

export function payment(amount: number, mine: boolean): Payment {
  const request = amount < 0, text = dollars(amount);
  const status = request ? (mine ? 'You requested' : 'Requested') : mine ? 'Sent' : 'Received';
  return { amount: text, status, request, size: Math.max(16, Math.min(44, Math.floor(320 / text.length))) };
}


export function describe(a: unknown): string {
  const c = read(a);
  switch (c.kind) {
    case 'photo': return c.caption ? `Photo: ${c.caption}` : 'Photo';
    case 'place': return c.name ? `Location: ${c.name}` : 'Shared location';
    case 'money': return c.amount < 0 ? `Requested ${dollars(c.amount)}` : `Payment: ${dollars(c.amount)}`;
    case 'link': return c.title || 'Link';
    case 'other': return c.title || 'Attachment';
    default: { const never: never = c; return never; }
  }
}


export const WIDTH = 236;
export const ART_W = 440, ART_H = 330;
export const MAP_H = 92;

export function frame(w?: number, h?: number): { w: number; h: number } {
  const r = w && h && w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : 4 / 3;
  const ratio = Math.min(16 / 9, Math.max(3 / 4, r));
  const width = Math.round(Math.min(WIDTH, 264 * ratio));
  return { w: width, h: Math.round(width / ratio) };
}


export const apart = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function away(m: number, fmt: (m: number) => string): string {
  if (!Number.isFinite(m)) return '';
  return m < 25 ? 'You’re here' : fmt(m);
}

const SAME: Record<string, string> = {
  street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', boulevard: 'blvd', lane: 'ln', court: 'ct', parkway: 'pkwy', place: 'pl',
  north: 'n', south: 's', east: 'e', west: 'w', saint: 'st', mount: 'mt',
};
const FILLER = new Set(['the', 'of', 'at', 'in', 'on', 'and', 'a', 'n', 's', 'e', 'w', 'st', 'ave', 'rd', 'dr', 'blvd', 'ln', 'ct', 'pkwy', 'pl']);
const words = (s: string) => s.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => SAME[w] ?? w);
const core = (s: string) => words(s).filter((w) => !FILLER.has(w) && !/^\d+$/.test(w));

function repeats(part: string, name: string) {
  const p = core(part), n = core(name);
  if (!p.length || !n.length) return words(part).join(' ') === words(name).join(' ');
  return p.every((w) => n.includes(w));
}

const PAY = /^(?:pays?\s+|earn\s+|up to\s+)?[+~]?[$€£]\s?[\d,.]+k?(?:\s*(?:reward|pay|each))?$/i;
const FAR = /^(?:about\s+|~)?[\d.,]+\s*(?:ft|mi|m|km|miles?|feet|min|mins)(?:\s+away)?$/i;

export function placeDetail(name: string, detail: string): string {
  const out: string[] = [];
  for (const raw of detail.split(/\s+[·•|–—-]\s+|\s*[·•|]\s*/)) {
    let part = raw.trim();
    if (!part || PAY.test(part) || FAR.test(part) || repeats(part, name)) continue;
    const colon = /^([^:]{2,}):\s*(.+)$/.exec(part);
    if (colon) {
      if (repeats(colon[2], name)) part = colon[1].trim();
      else if (repeats(colon[1], name)) part = colon[2].trim();
    } else {
      const tail = /^(.+?)\s+(?:at|in|on|near|around|from|to|by)\s+(?:the\s+)?(.+)$/i.exec(part);
      if (tail && core(tail[2]).length && repeats(tail[2], name)) part = tail[1].trim();
    }
    if (part && !repeats(part, name)) out.push(part);
  }
  return out.join(' · ');
}

export function mapView(at: XZ, me: XZ | null): { center: XZ; span: number; me: boolean } {
  const alone = { center: at, span: 220, me: false };
  if (!me || apart(at, me) < 20) return alone;
  const k = WIDTH / MAP_H, dx = Math.abs(me[0] - at[0]), dz = Math.abs(me[1] - at[1]);
  const need = Math.max((dz * 2) / 0.62, (dx * 2) / k / 0.8);
  if (need > 560) return alone;
  return { center: at, span: Math.max(180, Math.ceil(need)), me: true };
}


export const same = (a: Message | undefined, b: Message | undefined) => !!a && !!b && (a === b || (a.id !== undefined && a.id === b.id));

export function threadOf(threads: readonly Thread[], m: Message | undefined): Thread | undefined {
  if (!m) return undefined;
  return threads.find((t) => t.messages.some((q) => q === m)) ?? threads.find((t) => t.messages.some((q) => same(q, m)));
}

export function keyOf(m: Message | undefined, c: Card): string {
  const body = c.kind === 'photo' ? `${c.photo}|${c.art}` : c.kind === 'place' ? `${c.at[0]},${c.at[1]}` : c.kind;
  return `${m?.id ?? '-'}#${c.kind}:${body}`;
}


export class Kept<V> {
  private all = new Map<string, { v: V; tag: unknown }>();
  private max: number;
  private drop: (v: V) => void;
  constructor(max: number, drop: (v: V) => void = () => {}) { this.max = max; this.drop = drop; }
  get size() { return this.all.size; }
  peek(key: string): V | undefined { return this.all.get(key)?.v; }
  get(key: string, make: () => V, tag?: unknown): V {
    const had = this.all.get(key);
    if (had) {
      this.all.delete(key);
      if (had.tag === tag) { this.all.set(key, had); return had.v; }
      this.drop(had.v);
    }
    const v = make();
    this.all.set(key, { v, tag });
    while (this.all.size > this.max) {
      const [k, old] = this.all.entries().next().value!;
      this.all.delete(k); this.drop(old.v);
    }
    return v;
  }
  forget(key: string) {
    const had = this.all.get(key);
    if (had) { this.all.delete(key); this.drop(had.v); }
  }
}


export interface Zoom { k: number; x: number; y: number }
export const MAX_ZOOM = 4;

export function clampZoom(z: Zoom, w: number, h: number, vw: number, vh: number): Zoom {
  const k = Math.min(MAX_ZOOM, Math.max(1, z.k));
  const mx = Math.max(0, (w * k - vw) / 2), my = Math.max(0, (h * k - vh) / 2);
  return { k, x: Math.min(mx, Math.max(-mx, z.x)) || 0, y: Math.min(my, Math.max(-my, z.y)) || 0 };
}

export function fit(w: number, h: number, vw: number, vh: number) {
  const s = Math.min(vw / Math.max(1, w), vh / Math.max(1, h));
  return { w: w * s, h: h * s };
}
