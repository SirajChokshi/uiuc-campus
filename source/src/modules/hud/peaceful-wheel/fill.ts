import type { Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice } from '../../../core/keys/wheel.ts';
import type { Ctx } from '../../../core/types.ts';
import { ownCar } from './own.ts';
import { roughWords } from './words.ts';

interface Cabby {
  opener?(tab?: 'drive' | 'ride'): void;
  drive: { state(): { online: boolean; offer?: unknown; summary: string } };
  booking?: { state(): { phase: string; summary: string } };
}
interface Phone { app(id: string): { available?(): boolean } | undefined; open(app: string, params?: object): boolean }

const app = (ctx: Ctx, id: string) => {
  const p = ctx.services.phone as unknown as Phone | undefined, a = p?.app?.(id);
  return a && a.available?.() !== false ? p! : null;
};

export function cabbySlice(ctx: Ctx, c: Context): Slice | null {
  const cab = (ctx.services.activities as { cabby?: Cabby } | undefined)?.cabby, phone = app(ctx, 'cabby');
  if (!cab || (!cab.opener && !phone) || c === 'game') return null;
  const d = cab.drive.state(), b = cab.booking?.state(), booked = !!b && b.phase !== 'idle';
  const tab = booked || (!d.online && b && c !== 'drive') ? 'ride' : 'drive';
  const idle = !booked && !d.online;
  const detail = booked ? b!.summary : !idle ? d.summary : tab === 'ride' ? 'Book a ride or drive for fares' : 'Drive for fares';
  return {
    id: 'cabby', label: 'Cabby', detail: roughWords(detail) ? 'Book a ride or drive for fares' : detail, icon: 'car', color: '#a8e63a',
    on: !idle, order: 55, badge: d.offer ? '1' : undefined, rough: false, theft: false,
    off: idle && c === 'ride' ? 'Get off the bus first' : undefined,
    run: () => { if (cab.opener) cab.opener(tab); else phone?.open('cabby', { tab }); },
  };
}

const APPS: readonly [string, string, string, string, string, number][] = [
  ['camera', 'Photos', 'Take a photo', 'camera', '#f5a35c', 62],
  ['messages', 'Messages', 'Read your texts', 'chat', '#5fd38a', 64],
  ['transit', 'Buses', 'Bus lines and arrivals', 'bus', '#6fa8dc', 66],
  ['journal', 'Journal', 'Places you have found', 'book', '#9aa7f5', 68],
  ['homes', 'Home', 'Your home on campus', 'home', '#f0c060', 69],
  ['pack', 'Backpack', 'Snacks and kits', 'pack', '#e8a066', 71],
];
const PHOTO = 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z';

function spares(ctx: Ctx, c: Context, page: Page): Slice[] {
  const out: Slice[] = [];
  if (page === 'radio') return out;
  for (const [id, label, detail, icon, color, order] of APPS) {
    if (page === 'pack' && id !== 'pack' && id !== 'homes') continue;
    if (page === 'actions' && id === 'pack') continue;
    const p = app(ctx, id);
    if (!p) continue;
    out.push({ id: `app:${id}`, label, detail, icon: id === 'camera' ? PHOTO : icon, color, order: order + 100, rough: false, theft: false, run: () => { p.open(id); } });
  }
  if (page === 'actions' && c === 'game') out.unshift({ id: 'phone', label: 'Phone', detail: 'Jobs, homes and your backpack', icon: 'phone', color: '#7fb8ff', act: 'phone', order: 50, rough: false, theft: false });
  return out;
}

export function settleRing(ctx: Ctx, list: Slice[], c: Context, page: Page): Slice[] {
  const out = [...list];
  if (page === 'actions') {
    if (!out.some((s) => s.id === 'cabby')) { const k = cabbySlice(ctx, c); if (k) out.push(k); }
    const own = ownCar(ctx), v = own?.car;
    const mine = !!v && (own?.is ? own.is(ctx.services.player?.vehicle) : ctx.services.player?.vehicle === v);
    if (mine && out.some((s) => s.id === 'own-recover' && !s.off) && !ctx.interactions?.active.some((p) => p.action === 'unstick')) {
      const i = out.findIndex((s) => s.id === 'unstick');
      if (i >= 0) out.splice(i, 1);
    }
  }
  const want = page === 'actions' ? 6 : 4;
  if (out.length && out.length < want) {
    for (const s of spares(ctx, c, page)) {
      if (out.length >= want) break;
      if (!out.some((q) => q.id === s.id)) out.push(s);
    }
  }
  return out.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
}
