import type { XZ } from '../../../core/data.ts';
import type { AppHost, AppIcon, Glyph, Message, PhoneApp } from '../phone-os/api.ts';
import { artFor, frameFor, mapFor, shotFor, watch, photoOf } from './attach-media.ts';
import { apart, away, keyOf, payment, point, placeDetail, WIDTH, type Card } from './attach-model.ts';
import { move, viewPhoto } from './attach-viewer.ts';
import type { Msg } from './shared.ts';

type Of<K extends Card['kind']> = Extract<Card, { kind: K }>;
interface At { x: Msg; app: AppHost; m: Message; mine: boolean; key: string }

const PHOTO_OFF: Glyph = { path: 'M4 5h16v14H4zM4 16l5-5 3 3M15 9h.01M3 3l18 18' };
const TURN: Glyph = { path: 'M7 20v-7a4 4 0 014-4h8m-5-5l5 5-5 5' };
const LINK: Glyph = { path: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1' };
const CLIP: Glyph = { path: 'M20 11.5l-8 8a5 5 0 01-7-7l8.5-8.5a3.3 3.3 0 014.7 4.7L9.8 17a1.7 1.7 0 01-2.4-2.4L15 7' };
const COIN: Glyph = { path: 'M12 2a10 10 0 100 20 10 10 0 000-20zm.8 3.5v1.6c1.2.2 2.1.8 2.6 1.8l-1.5.8c-.4-.7-1-1-1.9-1-1 0-1.7.5-1.7 1.2 0 .8.8 1 2.1 1.4 1.7.4 3.3 1 3.3 2.9 0 1.4-1.1 2.4-2.9 2.7v1.6h-1.6v-1.6c-1.4-.2-2.5-1-3-2.2l1.6-.7c.4.8 1.1 1.3 2.2 1.3 1.1 0 1.9-.5 1.9-1.3s-.7-1.1-2.2-1.5c-1.6-.4-3.2-1-3.2-2.9 0-1.3 1-2.3 2.7-2.6V5.5z', fill: true };

function shell({ x, mine }: At, kind: string, w = WIDTH) {
  const e = x.os.ui.div(`pm-attach pma pma-${kind} ${mine ? 'pma-mine' : 'pma-theirs'}`);
  e.style.width = `${w}px`;
  return e;
}

const attempt = <T>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };


function photoCard(at: At, c: Of<'photo'>): HTMLElement {
  const { x, app, m, key } = at, { ui, phone } = x.os;
  const shot = c.photo ? shotFor(x, key, c.photo) : null;
  const art = shot ? null : artFor(x, key, c.art);
  const box = frameFor(x, key, c, !shot && !art), root = shell(at, 'photo', box.w);
  const pic = ui.div('pma-pic');
  pic.style.aspectRatio = `${box.w} / ${box.h}`;
  root.append(pic);
  if (c.caption) { root.classList.add('pma-captioned'); root.append(ui.div('pma-caption', ui.div('pma-clamp', c.caption))); }

  let media: HTMLCanvasElement | HTMLImageElement | null = null;
  const label = c.caption ? `Photo: ${c.caption}` : 'Photo';
  const open = () => { if (media) viewPhoto(x, app, m, c, media); };
  const live = (el: HTMLCanvasElement | HTMLImageElement) => {
    media = el; el.className = 'pma-img';
    root.classList.remove('pma-missing');
    pic.replaceChildren(el);
    ui.tap(root, open, { key, label });
  };
  const missing = () => {
    media = null;
    root.classList.add('pma-missing');
    pic.replaceChildren(ui.div('pma-gone', ui.glyph(PHOTO_OFF), ui.div('pma-gone-title', 'Photo Unavailable'),
      c.photo ? ui.div('pma-gone-text', 'It may have been deleted') : null));
    if (root.hasAttribute('data-tap')) ui.tap(root, () => {}, { key, label: 'Photo unavailable', disabled: true });
    else { root.setAttribute('role', 'img'); root.setAttribute('aria-label', 'Photo unavailable'); }
  };
  const drawn = () => { const art = artFor(x, key, c.art); if (art) live(art); else missing(); };

  if (shot) {
    live(shot.img);
    if (shot.state === 'loading') {
      pic.classList.add('pma-loading');
      shot.then = () => {
        pic.classList.remove('pma-loading');
        if (shot.state === 'ready') move(x, shot.img, [{ opacity: 0 }, { opacity: 1 }], 180);
        else drawn();
      };
    }
  } else if (art) live(art); else missing();

  if (c.photo) {
    const had = !!shot;
    watch(x, key, () => {
      if (!root.isConnected) return watch(x, key, null);
      if (had === !!photoOf(phone.photos, c.photo)) return;
      watch(x, key, null);
      attempt(() => app.top?.refresh(), undefined);
    });
  }
  return root;
}


const ticking = new Set<{ el: HTMLElement; f: () => void }>();
let timer: ReturnType<typeof setInterval> | undefined;
function follow(el: HTMLElement, f: () => void) {
  ticking.add({ el, f });
  timer ??= setInterval(() => {
    for (const t of ticking) if (t.el.isConnected) attempt(t.f, undefined); else ticking.delete(t);
    if (!ticking.size) { clearInterval(timer); timer = undefined; }
  }, 1000);
}

function routed(x: Msg, to: XZ) {
  return attempt(() => {
    const w = point(x.os.ctx.state.waypoint) ?? point(x.hud.nav?.target);
    return !!w && apart(w, to) < 3;
  }, false);
}

function placeCard(at: At, c: Of<'place'>): HTMLElement {
  const { x, app, key } = at, { ui, phone } = x.os;
  const name = c.name || attempt(() => phone.placeName(c.at), '') || 'Dropped Pin';
  const root = shell(at, 'place');
  const map = ui.div('pma-map');
  const drawn = attempt<HTMLElement | null>(() => mapFor(x, key, c.at), null);
  if (drawn) map.append(drawn); else map.append(ui.div('pma-gone', ui.glyph('map')));

  const detail = placeDetail(name, c.detail);
  const dist = ui.el('span', 'pma-dist'), go = ui.div('pma-go');
  const line = ui.div('pma-line', dist, detail ? ui.el('span', 'pma-sep', '·') : null, detail ? ui.el('span', 'pma-what', detail) : null);
  let on: boolean | undefined;
  const update = () => {
    const now = routed(x, c.at);
    if (now !== on) {
      on = now;
      go.classList.toggle('pma-on', on);
      go.replaceChildren(ui.glyph(on ? 'check' : TURN));
      go.title = on ? 'Route set' : 'Directions';
    }
    const me = point(phone.me());
    const a = me ? away(apart(me, c.at), (n) => phone.fmt.dist(n)) : '';
    if (dist.textContent !== a) dist.textContent = a;
  };
  attempt(update, undefined);
  follow(root, update);

  root.append(map, ui.div('pma-where', ui.div('pma-row-main', ui.div('pma-title', name), line), go));
  return ui.tap(root, () => app.leave(() => {
    phone.route([c.at[0], c.at[1]], name);
    attempt(() => x.hud.toast(`Route set to ${name}`), undefined);
  }), { key, label: `Directions to ${name}` });
}


function moneyCard(at: At, c: Of<'money'>): HTMLElement {
  const { ui } = at.x.os, p = payment(c.amount, at.mine);
  const root = shell(at, 'money');
  if (p.request) root.classList.add('pma-request');
  const amount = ui.div('pma-amount', p.amount);
  amount.style.fontSize = `${p.size}px`;
  root.append(
    ui.div('pma-brand', ui.glyph(COIN), ui.el('span', '', 'Cash')),
    amount,
    ui.div('pma-status', p.request ? null : ui.glyph('check'), p.status),
  );
  if (c.note) root.append(ui.div('pma-note', ui.div('pma-clamp', c.note)));
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', `${p.status} ${p.amount}${c.note ? `, ${c.note}` : ''}`);
  return root;
}


function appIcon(at: At, icon: AppIcon | undefined, size: number): HTMLElement {
  const { ui } = at.x.os;
  return attempt(() => ui.appIcon(icon!, size), null as unknown as HTMLElement) ?? ui.icon(LINK, 'gray', size);
}

function linkCard(at: At, c: Of<'link'>): HTMLElement {
  const { x, app, key } = at, { ui, phone } = x.os;
  const find = (): PhoneApp | undefined => attempt(() => phone.app(c.app), undefined);
  const target = find(), name = target?.name || '';
  const root = shell(at, 'link');
  const title = c.title || name || 'Link';
  const open = () => {
    if (find() && attempt(() => phone.open(c.app, c.params), false)) return;
    phone.sound('error');
    app.toast('This link isn’t available', 'warning');
  };

  if (!target) {
    root.classList.add('pma-dead');
    root.append(ui.div('pma-row', ui.icon(c.glyph ?? LINK, 'gray', 40),
      ui.div('pma-row-main', ui.div('pma-title', title), ui.div('pma-sub', 'No longer available'))));
    return ui.tap(root, open, { key, label: `${title}, unavailable` });
  }

  const bg = target.icon?.bg, [top, low] = Array.isArray(bg) ? bg : [bg, bg];
  const tone = (v: unknown, d: string) => ui.color(typeof v === 'string' && v ? v : d);
  const hero = ui.div('pma-hero');
  hero.style.setProperty('--pma-a', tone(c.color ?? top, 'var(--ph-blue)'));
  hero.style.setProperty('--pma-b', tone(c.color ?? low, 'var(--ph-blue)'));
  if (c.glyph) { hero.classList.add('pma-bold'); hero.append(ui.div('pma-hero-glyph', ui.glyph(c.glyph))); }
  else hero.append(ui.div('pma-hero-icon', appIcon(at, target.icon, 60)));

  root.append(hero, ui.div('pma-meta',
    ui.div('pma-title', title),
    c.detail ? ui.div('pma-detail', c.detail) : null,
    ui.div('pma-source', appIcon(at, target.icon, 18), ui.el('span', 'pma-source-name', name), ui.el('span', 'pma-open', 'Open'))));
  return ui.tap(root, open, { key, label: `${title}. Open ${name}` });
}


function otherCard(at: At, title = ''): HTMLElement {
  const { ui } = at.x.os, root = shell(at, 'other');
  root.append(ui.div('pma-row', ui.div('pma-other-icon', ui.glyph(CLIP)),
    ui.div('pma-row-main', ui.div('pma-title', title || 'Attachment'), ui.div('pma-sub', 'Can’t be shown here'))));
  return root;
}

export function card(x: Msg, app: AppHost, c: Card, m: Message): HTMLElement {
  const at: At = { x, app, m, mine: !!m?.mine, key: `pma:${keyOf(m, c)}` };
  switch (c.kind) {
    case 'photo': return photoCard(at, c);
    case 'place': return placeCard(at, c);
    case 'money': return moneyCard(at, c);
    case 'link': return linkCard(at, c);
    case 'other': return otherCard(at, c.title);
    default: { const never: never = c; return never; }
  }
}
