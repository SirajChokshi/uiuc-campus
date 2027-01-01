import type { XZ } from '../../../core/data.ts';
import type { Contact, Messages, Params, Photo, Photos } from '../phone-os/api.ts';

export type Album = 'library' | 'favorites' | 'places' | 'selfies';
export type Grouping = 'day' | 'place';
export interface Group { key: string; title: string; sub: string; photos: Photo[] }
export interface Scope { album: Album; place?: string; by?: Grouping }

export const ALBUMS: readonly { id: Album; label: string }[] = [
  { id: 'library', label: 'Library' }, { id: 'favorites', label: 'Favorites' }, { id: 'places', label: 'Places' }, { id: 'selfies', label: 'Selfies' },
];
export const asAlbum = (v: unknown): Album => ALBUMS.find((a) => a.id === v)?.id ?? 'library';
export const asGrouping = (v: unknown): Grouping => (v === 'place' ? 'place' : 'day');
export const COLUMNS = [2, 3, 5] as const;
export const asColumns = (v: unknown): number => COLUMNS.find((c) => c === v) ?? 3;
export function zoomColumns(now: number, dir: 1 | -1): number {
  const i = COLUMNS.indexOf(asColumns(now) as (typeof COLUMNS)[number]);
  return COLUMNS[Math.max(0, Math.min(COLUMNS.length - 1, i - dir))];
}

export const hasPlace = (at: unknown): at is XZ => Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1]);
export const placeOf = (p: Photo) => (typeof p.place === 'string' && p.place.trim()) || 'Campus';
export const isSelfie = (p: Photo) => !!p.selfie || !!p.tags?.includes('selfie');
export const count = (n: number, one = 'Photo') => `${n} ${one}${n === 1 ? '' : 's'}`;
const takenAt = (p: Photo) => (Number.isFinite(p.taken) ? p.taken : 0);

export function inScope(list: readonly Photo[], s: Scope): Photo[] {
  switch (s.album) {
    case 'library': return [...list];
    case 'favorites': return list.filter((p) => p.favorite);
    case 'selfies': return list.filter(isSelfie);
    case 'places': return s.place === undefined ? [...list] : list.filter((p) => placeOf(p) === s.place);
    default: { const never: never = s.album; return never; }
  }
}


const midnight = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', o);
const WEEKDAY = fmt({ weekday: 'long' }), SHORT = fmt({ month: 'short', day: 'numeric' }), SHORT_Y = fmt({ month: 'short', day: 'numeric', year: 'numeric' });
const LONG = fmt({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export function dayLabel(t: number, now: number): string {
  const ago = Math.round((midnight(now) - midnight(t)) / 864e5);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago > 1 && ago < 7) return WEEKDAY.format(t);
  return (new Date(t).getFullYear() === new Date(now).getFullYear() ? SHORT : SHORT_Y).format(t);
}
export const longDate = (t: number) => LONG.format(t);

export function span(list: readonly Photo[], now: number): string {
  if (!list.length) return '';
  let lo = Infinity, hi = -Infinity;
  for (const p of list) { lo = Math.min(lo, takenAt(p)); hi = Math.max(hi, takenAt(p)); }
  if (dayKey(lo) === dayKey(hi)) return dayLabel(hi, now);
  const a = new Date(lo), b = new Date(hi);
  if (a.getFullYear() !== b.getFullYear()) return `${SHORT_Y.format(a)} – ${SHORT_Y.format(b)}`;
  const tail = a.getMonth() === b.getMonth() ? String(b.getDate()) : SHORT.format(b);
  return `${SHORT.format(a)} – ${tail}${b.getFullYear() === new Date(now).getFullYear() ? '' : `, ${b.getFullYear()}`}`;
}


function bucket(list: readonly Photo[], key: (p: Photo) => string) {
  const m = new Map<string, Photo[]>();
  for (const p of list) { const k = key(p), b = m.get(k); if (b) b.push(p); else m.set(k, [p]); }
  return [...m];
}

export function placesLine(list: readonly Photo[]): string {
  const names = bucket(list, placeOf).sort((a, b) => b[1].length - a[1].length).map(([k]) => k);
  if (names.length <= 2) return names.join(' & ');
  return `${names[0]}, ${names[1]} & ${names.length - 2} more`;
}

export function groups(list: readonly Photo[], by: Grouping, now: number): Group[] {
  if (by === 'place') return bucket(list, placeOf).map(([k, photos]) => ({ key: `place:${k}`, title: k, sub: `${span(photos, now)} · ${count(photos.length)}`, photos }));
  return bucket(list, (p) => dayKey(takenAt(p))).map(([k, photos]) => ({
    key: `day:${k}`, title: dayLabel(takenAt(photos[0]), now), sub: placesLine(photos), photos,
  }));
}

export function sections(all: readonly Photo[], s: Scope, now: number): Group[] {
  const list = inScope(all, s);
  if (!list.length) return [];
  if (s.album === 'library') return groups(list, s.by ?? 'day', now);
  return [{ key: 'all', title: span(list, now), sub: s.album === 'places' ? '' : placesLine(list), photos: list }];
}

export const ordered = (list: readonly Photo[], s: Scope, now: number) => sections(list, s, now).flatMap((g) => g.photos);

export const cover = (list: readonly Photo[]) => list.find((p) => p.favorite) ?? list[0];

export function footnote(list: readonly Photo[], s: Scope, total: number, max: number, now: number): string {
  if (s.album === 'library' && max > 0 && total >= max - 10) {
    if (total >= max && list.length >= total && list.every((p) => p.favorite)) return 'Library full of favorites. Delete some to take new photos.';
    return total >= max ? 'Library full. New photos replace the oldest ones you haven’t favorited.' : `Room for ${count(max - total, 'more photo')}. Favorites are always kept.`;
  }
  if (s.album === 'places') return '';
  return s.album === 'library' ? span(list, now) : `From ${count(new Set(list.map(placeOf)).size, 'place')}`;
}

export const signature = (list: readonly Photo[]) => list.map((p) => (p.favorite ? `${p.id}*` : p.id)).join();

export const linked = (params: Params): string => (typeof params.photo === 'string' || typeof params.photo === 'number' ? String(params.photo) : '');


export class Walk {
  ids: string[];
  index: number;
  private lib: Pick<Photos, 'get'>;
  constructor(lib: Pick<Photos, 'get'>, ids: readonly string[], start: string) {
    this.lib = lib;
    this.ids = ids.filter((id) => lib.get(id));
    if (!this.ids.includes(start) && lib.get(start)) this.ids.unshift(start);
    this.index = Math.max(0, this.ids.indexOf(start));
  }
  get id() { return this.ids[this.index] ?? ''; }
  get photo(): Photo | undefined { return this.lib.get(this.id); }
  get length() { return this.ids.length; }
  at(d: number): Photo | undefined { const id = this.ids[this.index + d]; return id === undefined ? undefined : this.lib.get(id); }
  step(d: number) { return this.go(this.index + d); }
  go(i: number) {
    if (i < 0 || i >= this.ids.length || i === this.index) return false;
    this.index = i;
    return true;
  }
  prune() {
    const cur = this.id, before = this.ids.slice(0, this.index).filter((id) => this.lib.get(id)).length;
    this.ids = this.ids.filter((id) => this.lib.get(id));
    const i = this.ids.indexOf(cur);
    this.index = i >= 0 ? i : Math.max(0, Math.min(before, this.ids.length - 1));
    return this.ids.length > 0;
  }
}

export function swipe(dx: number, v: number, width: number): -1 | 0 | 1 {
  const far = Math.abs(dx) > width * 0.22, flick = Math.abs(v) > 0.45 && Math.abs(dx) > 18 && Math.sign(v) === Math.sign(dx);
  if (!far && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

export function fit(w: number, h: number, bw: number, bh: number) {
  const k = Math.min(bw / (w || 4), bh / (h || 3));
  return { w: (w || 4) * k, h: (h || 3) * k };
}

export const ZOOMS = [1, 1.6, 2.5, 4];
export function nextZoom(z: number, dir: 1 | -1) {
  return dir > 0 ? ZOOMS.find((s) => s > z + 0.01) ?? ZOOMS[ZOOMS.length - 1] : [...ZOOMS].reverse().find((s) => s < z - 0.01) ?? 1;
}
export function clampPan(off: number, size: number, box: number, z: number) {
  const m = Math.max(0, (size * z - box) / 2);
  return Math.max(-m, Math.min(m, off)) || 0;
}


export function partOfDay(hour: number) {
  const h = (((Number(hour) || 0) % 24) + 24) % 24;
  return h < 5 ? 'Night' : h < 7.5 ? 'Sunrise' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 19.5 ? 'Golden hour' : h < 21 ? 'Evening' : 'Night';
}
export const cameraOf = (p: Photo) => (isSelfie(p) ? 'Front camera' : 'Rear camera');
export const sizeOf = (p: Photo) => `${Math.round(p.w || 0)} × ${Math.round(p.h || 0)}`;

export function tagsOf(p: Photo): string[] {
  return (p.tags ?? []).filter((t) => typeof t === 'string' && /^[A-Za-z][A-Za-z '’&-]{1,23}$/.test(t) && t.toLowerCase() !== 'selfie')
    .slice(0, 4).map((t) => { const s = t.replace(/-/g, ' '); return s[0].toUpperCase() + s.slice(1); });
}

export const NEAR = 15;
export const distance = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);


export interface Recipient { contact: Contact; recent: boolean; sent: boolean }

const holds = (m: Messages, to: string, photo: string) => !!m.thread(to)?.messages.some((x) => x.mine && x.attach?.type === 'photo' && x.attach.photo === photo);

export function recipients(m: Messages, photo: string): Recipient[] {
  const seen = new Set<string>(), out: Recipient[] = [];
  const add = (c: Contact, recent: boolean) => { if (seen.has(c.id)) return; seen.add(c.id); out.push({ contact: c, recent, sent: holds(m, c.id, photo) }); };
  const threads = m.threads.map((t) => t.contact);
  for (const c of [...threads.filter((c) => c.pinned), ...threads.filter((c) => !c.pinned)]) add(c, true);
  const members = new Set(m.contacts.flatMap((c) => c.members ?? []));
  const rest = m.contacts.filter((c) => !seen.has(c.id) && (!members.has(c.id) || c.openers || c.pinned));
  for (const c of [...rest.filter((c) => c.pinned), ...rest.filter((c) => !c.pinned)]) add(c, false);
  return out;
}

export function send(m: Messages, to: string, photo: string) {
  if (holds(m, to, photo)) return false;
  m.say(to, '', { type: 'photo', photo });
  return true;
}

export const shared = (m: Messages, photo: string) => m.threads.some((t) => t.messages.some((x) => x.attach?.type === 'photo' && x.attach.photo === photo));

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
export function fileName(p: Photo, type: string) {
  const slug = placeOf(p).normalize('NFKD').replace(/[̀-ͯ'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'campus';
  const d = new Date(takenAt(p)), two = (n: number) => String(n).padStart(2, '0');
  return `${slug}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${EXT[type] ?? 'jpg'}`;
}
