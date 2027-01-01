import type { AppHost, Control, KeyHint, Message, Page, Thread } from '../phone-os/api.ts';
import { artOf, copyCanvas, paint, photoOf, urlOf, type PhotoCard } from './attach-media.ts';
import { ART_H, ART_W, clampZoom, fit, read, same, threadOf, type Zoom } from './attach-model.ts';
import type { Msg } from './shared.ts';

interface Item { m: Message; c: PhotoCard }

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const SPRING = 'cubic-bezier(0.25, 1.1, 0.4, 1)';
const REST: Zoom = { k: 1, x: 0, y: 0 };

export function move(x: Msg, el: Element | null | undefined, frames: Keyframe[], ms: number, easing = EASE) {
  if (x.os.still || !el?.animate) return null;
  return el.animate(frames, { duration: ms, easing });
}

function unslide(...els: (Element | undefined)[]) {
  for (const e of els) for (const a of e?.getAnimations?.() ?? []) {
    const k = (a.effect as KeyframeEffect | null)?.getKeyframes?.() ?? [];
    if (k.some((f) => String(f.transform ?? '').includes('translateX'))) a.finish();
  }
}

function cover(x: Msg, app: AppHost, open: (closed: () => void) => Page) {
  const under = app.top, body = under?.body, top = body?.scrollTop ?? 0;
  const atEnd = !body || body.scrollHeight - body.clientHeight - top < 4;
  let page: Page | undefined;
  page = open(() => {
    if (!under || !body) return;
    queueMicrotask(() => {
      if (app.top !== under) return;
      if (!atEnd) body.scrollTop = top;
      const host = under.el.parentElement;
      if (!x.os.still && page && host) {
        const ghost = page.el;
        ghost.getAnimations().forEach((a) => a.cancel());
        under.el.getAnimations().forEach((a) => a.cancel());
        if (!ghost.isConnected) under.el.after(ghost);
        ghost.style.pointerEvents = 'none';
        const a = move(x, ghost, [{ opacity: 1 }, { opacity: 0 }], 200);
        if (a) a.onfinish = a.oncancel = () => ghost.remove(); else ghost.remove();
      }
    });
  });
  if (!x.os.still) {
    unslide(page.el, under?.el);
    move(x, page.el, [{ opacity: 0 }, { opacity: 1 }], 220);
  }
  return page;
}

export function viewPhoto(x: Msg, app: AppHost, m: Message, c: PhotoCard, preview: HTMLCanvasElement | HTMLImageElement) {
  const { phone, ui } = x.os;
  let thread: Thread | undefined;
  try { thread = threadOf(x.store.threads, m); } catch {   }
  const usable = (q: PhotoCard) => !!photoOf(phone.photos, q.photo) || !!artOf(x, q.art);
  let items: Item[] = [];
  for (const q of thread?.messages ?? []) {
    if (same(q, m)) { items.push({ m: q, c }); continue; }
    const k = q.attach ? read(q.attach) : null;
    if (k?.kind === 'photo' && usable(k)) items.push({ m: q, c: k });
  }
  if (!items.some((i) => same(i.m, m))) items = [{ m, c }];
  let at = items.findIndex((i) => same(i.m, m));
  const many = items.length > 1;

  const stage = ui.div('pma-v-stage'), pic = ui.div('pma-v-pic');
  stage.append(pic);
  const who = ui.div('pma-v-who'), when = ui.div('pma-v-when');
  const caption = ui.div('pma-v-caption'), where = ui.div('pma-v-where'), dots = ui.div('pma-v-dots');
  const foot = ui.div('pma-v-foot', caption, where);
  let page: Page, zoom = REST, size = { w: ART_W, h: ART_H }, shown = 0, bare = false;

  const close = () => { phone.sound('back'); page.close(); };
  const shut = ui.tap(ui.div('pma-v-btn pma-v-close', ui.glyph('close')), close, { key: 'pma-close', label: 'Close' });
  const head = ui.div('pma-v-head', shut, ui.div('pma-v-title', who, when), ui.div('pma-v-gap'));
  const arrow = (d: number) => {
    const b = ui.div(`pma-v-btn pma-v-arrow ${d < 0 ? 'pma-v-prev' : 'pma-v-next'}`, ui.glyph(d < 0 ? 'chevron-left' : 'chevron-right'));
    b.setAttribute('role', 'button'); b.setAttribute('aria-label', d < 0 ? 'Previous photo' : 'Next photo');
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { e.stopPropagation(); step(d); });
    return b;
  };
  const prev = arrow(-1), next = arrow(1);
  if (many) foot.append(ui.div('pma-v-pager', prev, dots, next));
  const root = ui.div('pma-v', stage, head, foot);
  root.setAttribute('role', 'dialog');

  const view = () => ({ w: stage.clientWidth || 338, h: stage.clientHeight || 720 });
  const place = (z: Zoom, smooth = true) => {
    const v = view(), f = fit(size.w, size.h, v.w, v.h);
    zoom = clampZoom(z, f.w, f.h, v.w, v.h);
    pic.classList.toggle('pma-v-smooth', smooth && !x.os.still);
    pic.style.transform = zoom.k === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})`;
    root.classList.toggle('pma-v-zoomed', zoom.k > 1);
  };
  const toggleZoom = (dx = 0, dy = 0) => place(zoom.k > 1 ? REST : { k: 2.5, x: -dx * 1.5, y: -dy * 1.5 });
  const setBare = (on: boolean) => { bare = on; root.classList.toggle('pma-v-bare', on); };

  const sender = (q: Message) => {
    if (q.mine) return 'You';
    return (q.by && x.store.get(q.by)?.name) || thread?.contact.name || 'Photo';
  };

  const show = (i: number, dir = 0) => {
    at = i;
    const { m: q, c: k } = items[i], turn = ++shown, p = photoOf(phone.photos, k.photo);
    const first = same(q, m);
    who.textContent = sender(q);
    let clock = '';
    try { clock = phone.fmt.clock(q.hour); } catch {   }
    when.textContent = [clock, many ? `${i + 1} of ${items.length}` : ''].filter(Boolean).join(' · ');
    caption.textContent = k.caption; caption.hidden = !k.caption;
    const spot = p && typeof p.place === 'string' ? p.place : '';
    where.replaceChildren(...(spot ? [ui.glyph('pin'), ui.el('span', '', spot)] : []));
    where.hidden = !spot;
    root.setAttribute('aria-label', k.caption || `Photo from ${who.textContent}`);
    if (many) dots.replaceChildren(...(items.length <= 9 ? items.map((_, n) => ui.el('i', n === i ? 'on' : '')) : []));
    prev.classList.toggle('pma-v-end', i === 0); next.classList.toggle('pma-v-end', i === items.length - 1);
    place(REST, false);

    let el: HTMLElement;
    if (p) {
      size = { w: p.w || 4, h: p.h || 3 };
      const img = ui.el('img', 'pma-v-img');
      img.alt = k.caption; img.draggable = false;
      if (first && preview instanceof HTMLImageElement && preview.src) img.src = preview.src;
      else void urlOf(phone.photos, k.photo, 'thumb').then((u) => { if (u && turn === shown && !img.src) img.src = u; });
      void urlOf(phone.photos, k.photo, 'full').then((u) => { if (u && turn === shown) img.src = u; });
      el = img;
    } else {
      size = { w: ART_W, h: ART_H };
      const draw = artOf(x, k.art);
      const art = (draw && paint(draw, 2)) || (first && preview instanceof HTMLCanvasElement ? copyCanvas(preview) : null);
      el = art ?? ui.div('pma-v-gone', ui.glyph('photo'), ui.div('', 'Photo Unavailable'));
      if (art) art.className = 'pma-v-img';
    }
    pic.replaceChildren(el);
    if (dir) move(x, el, [{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 280);
  };
  const step = (d: number) => {
    const i = at + d;
    if (i < 0 || i >= items.length) {
      if (many) move(x, pic.firstElementChild, [{ transform: 'none' }, { transform: `translateX(${-d * 14}px)` }, { transform: 'none' }], 220);
      return;
    }
    phone.sound('toggle');
    show(i, d);
  };

  let drag: { x: number; y: number; z: Zoom; k: number; moved: boolean } | null = null, lastTap = 0, wasBare = false;
  const local = (e: MouseEvent) => {
    const r = stage.getBoundingClientRect(), k = r.width / (stage.offsetWidth || 1) || 1;
    return { x: (e.clientX - r.left - r.width / 2) / k, y: (e.clientY - r.top - r.height / 2) / k, k };
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, z: zoom, k: local(e).k, moved: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) / drag.k, dy = (e.clientY - drag.y) / drag.k;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    if (drag.z.k > 1) return place({ k: drag.z.k, x: drag.z.x + dx, y: drag.z.y + dy }, false);
    pic.classList.remove('pma-v-smooth');
    pic.style.transform = Math.abs(dx) > Math.abs(dy) ? `translateX(${many ? dx : dx / 4}px)` : `translateY(${Math.max(0, dy)}px) scale(${1 - Math.min(0.2, Math.max(0, dy) / 900)})`;
  });
  const release = (e: PointerEvent, cancel: boolean) => {
    if (!drag) return;
    const d = drag; drag = null;
    const dx = (e.clientX - d.x) / d.k, dy = (e.clientY - d.y) / d.k;
    if (d.moved) {
      if (d.z.k > 1) return;
      place(REST);
      if (cancel) return;
      if (Math.abs(dx) > Math.abs(dy)) { if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); }
      else if (dy > 90) close();
      return;
    }
    if (cancel) return;
    const now = performance.now();
    if (now - lastTap < 320) {
      lastTap = 0; setBare(wasBare);
      const p = local(e); toggleZoom(p.x, p.y);
    } else { lastTap = now; wasBare = bare; setBare(!bare); }
  };
  stage.addEventListener('pointerup', (e) => release(e, false));
  stage.addEventListener('pointercancel', (e) => release(e, true));
  stage.addEventListener('wheel', (e) => { e.preventDefault(); place({ ...zoom, k: zoom.k * Math.exp(-e.deltaY / 400) }, false); }, { passive: false });

  const control = (k: Control | null, e: { repeat: boolean }) => {
    const pan = 60;
    switch (k) {
      case 'left': case 'right': {
        const d = k === 'left' ? -1 : 1;
        if (zoom.k > 1) place({ ...zoom, x: zoom.x - d * pan }); else step(d);
        return true;
      }
      case 'up': case 'down':
        if (zoom.k > 1) place({ ...zoom, y: zoom.y + (k === 'up' ? pan : -pan) });
        return true;
      case 'prev': case 'next': step(k === 'prev' ? -1 : 1); return true;
      case 'zoomIn': place({ ...zoom, k: zoom.k * 1.5 }); return true;
      case 'zoomOut': place({ ...zoom, k: zoom.k / 1.5 < 1.05 ? 1 : zoom.k / 1.5 }); return true;
      case 'select': if (!e.repeat) { phone.sound('tap'); toggleZoom(); } return true;
      case 'alt': if (!e.repeat) setBare(!bare); return true;
      case 'back':
        if (zoom.k > 1) { if (!e.repeat) place(REST); return true; }
        return false;
      case 'alt2': case null: return false;
      default: { const never: never = k; return never; }
    }
  };

  const hints: KeyHint[] = [
    ...(many ? [{ keys: '←→', label: 'Browse' }] : []),
    { keys: 'Enter', label: 'Zoom' },
    { keys: 'E', pad: ['X'], label: 'Hide info' },
    { keys: '⌫', label: 'Close' },
  ];

  show(at);
  page = cover(x, app, (closed) => app.push({
    title: 'Photo', style: 'full', chrome: 'light', className: 'pma-viewer', focus: 'none', hints,
    build: () => root, control, onClose: () => { shown++; closed(); },
  }));
  move(x, pic.firstElementChild, [{ transform: 'scale(0.72)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], 340, SPRING);
}
