import type { AppIcon, Child, Glyph, Photo, Photos } from '../phone-os/api.ts';
import { glyph } from '../phone-os/glyphs.ts';
import { div, el } from '../phone-os/kit.ts';
import { anim } from '../phone-os/motion.ts';
import { ASPECTS, clamp, FILL, FILTERS, poseLabel, shotRect, viewIn, zoomLabel, ZOOMS, zoomStop, type Rect } from './model.ts';
import type { Screen, Session } from './session.ts';

export const ICON: AppIcon = {
  bg: ['#f4f4f6', '#b9bbc1'],
  svg: '<path fill="#2c2c2e" d="M22.5 14h15c1.6 0 2.6.8 3.4 2.2L42.5 19H48a5 5 0 015 5v18a5 5 0 01-5 5H12a5 5 0 01-5-5V24a5 5 0 015-5h5.5l1.6-2.8c.8-1.4 1.8-2.2 3.4-2.2z"/>'
    + '<rect x="11" y="16.5" width="6" height="3" rx="1" fill="#2c2c2e"/>'
    + '<circle cx="30" cy="32.5" r="11" fill="#d8d9de"/><circle cx="30" cy="32.5" r="8.6" fill="#1c1c1e"/>'
    + '<circle cx="30" cy="32.5" r="5" fill="#34363d"/><circle cx="27.6" cy="30" r="1.7" fill="#fff" opacity=".75"/>'
    + '<circle cx="46" cy="25" r="1.9" fill="#ffcc00"/>',
};

const G = {
  close: { path: 'M6.5 6.5l11 11m0-11l-11 11' },
  flip: { path: 'M4.5 10.5A7.7 7.7 0 0118.4 7.8M19.5 13.5a7.7 7.7 0 01-13.9 2.7M18.8 3.6v4.4h-4.4M5.2 20.4V16h4.4' },
  grid: { path: 'M4 4h16v16H4zM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16' },
  photo: { path: 'M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM3.5 16.5l5-5 4.5 4.5 3-3 4.5 4.5M15.5 9.5h.01' },
  pose: { path: 'M12 3.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM5 9l4 2.5h6L19 7M9.5 11.5V15l-1.5 6M14.5 11.5V15l1.5 6M9.5 15.5h5' },
} satisfies Record<string, Glyph>;

export interface Actions {
  back(): void;
  photos(id: string): void;
  live(): boolean;
}

const px = (v: number) => `${Math.round(v * 100) / 100}px`;
const place = (e: HTMLElement, r: Rect) => Object.assign(e.style, { left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };

function press(cls: string, label: string, run: () => void, ...kids: Child[]) {
  const e = div(cls, ...kids);
  e.setAttribute('role', 'button');
  e.setAttribute('aria-label', label);
  e.dataset.cam = '';
  e.addEventListener('click', (ev) => { ev.stopPropagation(); run(); });
  return e;
}

export type Hint = [keys: string[], pad: string[], label: string];

export class View implements Screen {
  readonly el: HTMLDivElement;
  s!: Session;
  private canvas: HTMLCanvasElement;
  private photos: Photos;
  private act: Actions;
  private still: boolean;
  private frameEl = div('camera-frame');
  private blink = div('camera-blink');
  private veil = div('camera-veil');
  private deck = div('camera-deck');
  private note = div('camera-note');
  private news = div('camera-news');
  private newsLeft = 0;
  private noteLeft = 0;
  private aspects: HTMLElement[];
  private filters: HTMLElement[];
  private strip = div('camera-strip');
  private zooms: HTMLElement[];
  private gridBtn: HTMLElement;
  private poseRow = div('camera-poses');
  private poseList = div('camera-poselist');
  private poseSig = '';
  private shutterBtn: HTMLElement;
  private flipBtn: HTMLElement;
  private thumb: HTMLElement;
  private thumbImg = el('img', 'camera-thumbimg');
  private thumbId = '';
  private want = '';
  private hints = div('camera-hints');
  private hintSig = '';
  private hintFor: (s: Session) => Hint[];
  private flying?: { el: HTMLElement; url: string };
  private view: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private rect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private laid = '';
  private room = 0;
  private drag: { id: number; x: number; y: number } | null = null;
  private ro?: ResizeObserver;
  private before = '';
  private filtered = false;
  private spin = 0;
  private mounted = false;

  constructor(canvas: HTMLCanvasElement, photos: Photos, act: Actions, hintFor: (s: Session) => Hint[], still: boolean) {
    this.canvas = canvas; this.photos = photos; this.act = act; this.hintFor = hintFor; this.still = still;

    const lines = div('camera-lines', el('i'), el('i'), el('i'), el('i'));
    this.note.hidden = this.news.hidden = true;
    this.note.setAttribute('role', 'status');
    this.frameEl.append(lines, div('camera-cross'), this.veil, this.blink, this.note);

    this.aspects = ASPECTS.map((a, i) => press('camera-opt', `Aspect ${a.id}`, () => this.s.setAspect(i), a.id));
    this.gridBtn = press('camera-round camera-gridbtn', 'Grid', () => this.s.toggleGrid(), glyph(G.grid));
    const top = div('camera-top',
      press('camera-round camera-close', 'Back', () => act.back(), glyph(G.close)),
      div('camera-seg', ...this.aspects),
      this.gridBtn);

    this.zooms = ZOOMS.map((z) => press('camera-zoom', `Zoom ${z}×`, () => this.s.zoomTo(z), el('span')));
    this.filters = FILTERS.map((f, i) => press('camera-filter', `${f.name} filter`, () => this.s.setFilter(i), f.name));
    this.strip.append(...this.filters);
    this.poseRow.append(div('camera-poselabel', glyph(G.pose), 'Pose'), this.poseList);
    this.deck.append(div('camera-zooms', ...this.zooms), div('camera-filters', div('camera-window', this.strip)));

    this.flipBtn = press('camera-round camera-flip', 'Switch camera', () => this.s.flip(), glyph(G.flip));
    this.shutterBtn = press('camera-shutter', 'Take photo', () => void this.s.shoot(), el('i'));
    this.thumbImg.alt = ''; this.thumbImg.draggable = false; this.thumbImg.hidden = true;
    this.thumb = press('camera-thumb', 'Open last photo', () => this.openPhoto(), glyph(G.photo), this.thumbImg);
    const rail = div('camera-rail', this.flipBtn, this.shutterBtn, this.thumb);

    this.el = div('camera-view ph-theme', this.frameEl, this.deck, this.poseRow, top, rail, this.hints, this.news);
    this.el.dataset.look = 'dark';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', 'Camera viewfinder');
    this.listen();
  }

  private listen() {
    const e = this.el;
    e.addEventListener('mousedown', (ev) => ev.preventDefault());
    e.addEventListener('click', (ev) => ev.stopPropagation());
    e.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
    e.addEventListener('wheel', (ev) => {
      const l = this.poseList;
      if (l.contains(ev.target as Node) && (l.scrollHeight > l.clientHeight + 1 || l.scrollWidth > l.clientWidth + 1)) {
        if (l.scrollWidth > l.clientWidth + 1 && !ev.deltaX) { ev.preventDefault(); l.scrollLeft += ev.deltaY; }
        return;
      }
      ev.preventDefault();
      if (this.act.live()) this.s.wheel(ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaMode === 2 ? ev.deltaY * 240 : ev.deltaY, ev.ctrlKey);
    }, { passive: false });
    e.addEventListener('pointerdown', (ev) => {
      if ((ev.button !== 0 && ev.button !== 2) || (ev.target as Element).closest('[data-cam], .camera-poses')) return;
      this.drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      try { e.setPointerCapture(ev.pointerId); } catch {   }
      e.classList.add('camera-dragging');
    });
    e.addEventListener('pointermove', (ev) => {
      const d = this.drag;
      if (!d || d.id !== ev.pointerId) return;
      const k = 800 / Math.max(400, innerHeight);
      this.s.drag((ev.clientX - d.x) * k, (ev.clientY - d.y) * k);
      d.x = ev.clientX; d.y = ev.clientY;
    });
    const end = (ev: PointerEvent) => { if (this.drag?.id === ev.pointerId) this.drop(); };
    e.addEventListener('pointerup', end);
    e.addEventListener('pointercancel', end);
    e.addEventListener('lostpointercapture', end);
  }
  drop() {
    const d = this.drag;
    this.drag = null;
    this.el.classList.remove('camera-dragging');
    if (d && this.el.hasPointerCapture?.(d.id)) this.el.releasePointerCapture(d.id);
  }

  mount(parent: HTMLElement) {
    this.mounted = true;
    this.el.classList.remove('camera-leaving');
    this.el.getAnimations?.().forEach((a) => a.cancel());
    for (const old of parent.querySelectorAll(':scope > .camera-view')) old.remove();
    parent.append(this.el);
    this.before = this.canvas.style.filter;
    this.laid = '';
    this.measure();
    if (typeof ResizeObserver === 'function') { this.ro = new ResizeObserver(() => { if (this.mounted) this.measure(); }); this.ro.observe(this.el); }
    this.el.classList.toggle('camera-masked', this.s.masked);
    this.changed(); this.zoomed();
    this.syncThumb();
    void this.photos.ready?.then(() => { if (this.mounted) this.syncThumb(); }, () => {});
    anim(this.el, [{ opacity: 0 }, { opacity: 1 }], 260, 'ease-out');
    anim(this.frameEl, [{ transform: 'scale(1.06)' }, { transform: 'none' }], 420);
    for (const c of ['.camera-rail', '.camera-top', '.camera-deck']) {
      const n = this.el.querySelector(c)!;
      anim(n, [{ opacity: 0, scale: '0.96' }, { opacity: 1, scale: '1' }], 360);
    }
  }

  unmount(fade: boolean) {
    if (!this.mounted) return;
    this.mounted = false;
    this.ro?.disconnect(); this.ro = undefined;
    this.drop();
    this.land();
    this.paintFilter('');
    this.note.hidden = this.news.hidden = true; this.noteLeft = this.newsLeft = 0;
    this.el.classList.remove('camera-masked');
    if (fade && !this.still && this.el.isConnected) {
      this.el.classList.add('camera-leaving');
      anim(this.el, [{ opacity: 1 }, { opacity: 0 }], 200, 'ease-out', () => { if (!this.mounted) { this.el.remove(); this.el.classList.remove('camera-leaving'); } });
    } else this.el.remove();
  }

  private paintFilter(css: string) {
    if (!css && !this.filtered) return;
    this.filtered = !!css;
    this.canvas.style.filter = css ? [this.before === 'none' ? '' : this.before, css].filter(Boolean).join(' ') : this.before;
  }

  private measure() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.view = viewIn(this.canvas.getBoundingClientRect(), this.el.getBoundingClientRect(), w);
    if (!this.view.w || !this.view.h) this.view = { x: 0, y: 0, w, h };
    this.el.classList.toggle('camera-tall', w < h * 1.15);
    this.el.classList.toggle('camera-narrow', w < 1180);
    const side = this.view.x + shotRect(this.view.w, this.view.h, 16 / 9).x;
    this.el.style.setProperty('--cam-rail', px(clamp(side / 2 - 38, 14, 64)));
    this.el.style.setProperty('--cam-band', px(this.view.y + (this.view.h * (1 - FILL)) / 2));
    this.laid = '';
    this.layout();
  }

  private layout() {
    const v = this.view, c = this.s.center, sig = `${this.s.aspect}|${c[0]}|${c[1]}`;
    if (sig === this.laid || !v.w) return;
    const first = !this.laid;
    this.laid = sig;
    const r = shotRect(v.w, v.h, this.s.ratio, c);
    this.rect = { x: v.x + r.x, y: v.y + r.y, w: r.w, h: r.h };
    this.el.classList.toggle('camera-jump', first);
    place(this.frameEl, this.rect);
    const dw = Math.max(r.w, Math.min(v.w - 32, 640));
    const x = clamp(this.rect.x + (r.w - dw) / 2, v.x, v.x + v.w - dw);
    place(this.deck, this.el.classList.contains('camera-tall') ? { x, y: v.y, w: dw, h: v.h - 104 } : { x, y: this.rect.y, w: dw, h: r.h });
    this.room = dw;
    this.slide();
    if (first) { void this.el.offsetWidth; this.el.classList.remove('camera-jump'); }
  }

  private slide() {
    const f = this.filters[this.s.filter], all = this.strip.offsetWidth, w = Math.min(all + 6, this.room - 24);
    if (!all || w <= 0) return;
    const box = this.strip.parentElement!.parentElement!;
    box.style.width = px(w);
    const at = clamp(w / 2 - (f.offsetLeft + f.offsetWidth / 2), Math.min(3, w - all - 3), 3);
    this.strip.style.transform = `translateX(${px(at)})`;
    box.classList.toggle('camera-more-l', at < 2);
    box.classList.toggle('camera-more-r', at + all > w - 2);
  }

  tick(dt: number) {
    this.layout();
    if (this.noteLeft > 0 && (this.noteLeft -= dt) <= 0) this.note.hidden = true;
    if (this.newsLeft > 0 && (this.newsLeft -= dt) <= 0) this.news.hidden = true;
  }

  tell(title: string, body: string) {
    this.news.replaceChildren(div('camera-news-title', title), div('camera-news-body', body));
    this.news.hidden = false; this.newsLeft = 4;
    anim(this.news, [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], 320);
  }

  say(t: string, sec = 1.4) {
    text(this.note, t);
    this.note.hidden = false; this.noteLeft = sec;
    anim(this.note, [{ opacity: 0, transform: 'translate(-50%, -6px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 200);
  }

  changed() {
    const s = this.s;
    if (!this.mounted) return;
    this.layout();
    this.aspects.forEach((a, i) => a.classList.toggle('on', i === s.aspect));
    this.filters.forEach((f, i) => f.classList.toggle('on', i === s.filter));
    this.slide();
    this.paintFilter(s.look.css);
    this.el.classList.toggle('camera-nogrid', !s.grid);
    this.gridBtn.classList.toggle('on', s.grid);
    this.el.classList.toggle('camera-selfie', s.selfie);
    this.flipBtn.setAttribute('aria-label', s.selfie ? 'Switch to rear camera' : 'Switch to selfie camera');

    const poses = s.posing ? s.poses : [];
    this.poseRow.hidden = !poses.length;
    const sig = poses.join('\n');
    if (sig !== this.poseSig) {
      this.poseSig = sig;
      this.poseList.replaceChildren(...poses.map((p, i) => press('camera-pose', `Pose ${poseLabel(p, i)}`, () => s.setPose(i), poseLabel(p, i))));
    }
    [...this.poseList.children].forEach((p, i) => p.classList.toggle('on', i === s.pose));
    const on = this.poseList.children[s.pose] as HTMLElement | undefined;
    if (on) {
      const l = this.poseList;
      l.scrollLeft = on.offsetLeft - (l.clientWidth - on.offsetWidth) / 2;
      l.scrollTop = on.offsetTop - (l.clientHeight - on.offsetHeight) / 2;
    }

    const list = this.hintFor(s), hs = JSON.stringify(list);
    if (hs !== this.hintSig) {
      this.hintSig = hs;
      const caps = (ks: string[], pad: boolean) => ks.map((k) => { const c = el('kbd', pad ? 'gc-pad' : '', k); if (pad) c.dataset.b = k; return c; });
      this.hints.replaceChildren(...list.map(([k, p, l]) => div(`camera-hint${k.length ? '' : ' gc-pad-only'}${p.length ? '' : ' gc-kb-only'}`,
        div('camera-caps gc-kb-only', ...caps(k, false)), div('camera-caps gc-pad-only', ...caps(p, true)), l)));
    }
  }

  zoomed() {
    const z = this.s.zoom.value, at = zoomStop(z);
    this.zooms.forEach((b, i) => { b.classList.toggle('on', i === at); text(b.firstElementChild as HTMLElement, zoomLabel(i, z)); });
  }

  flipped() {
    this.spin += 180;
    (this.flipBtn.firstElementChild as SVGElement).style.transform = `rotate(${this.spin}deg)`;
    if (!this.s.masked) this.lift();
    this.say(this.s.selfie ? 'Selfie' : 'Photo', 1);
  }

  private lift() { anim(this.veil, [{ opacity: 1 }, { opacity: 0 }], 320, 'ease-out'); }

  mask(on: boolean) {
    const was = this.el.classList.contains('camera-masked');
    this.el.classList.toggle('camera-masked', on);
    if (on) this.veil.getAnimations?.().forEach((a) => a.cancel());
    else if (was && this.mounted) this.lift();
  }

  full() { this.tell('Photo Library Full', 'Every photo is a favorite. Delete some to make room.'); }

  shutter() {
    anim(this.blink, [{ opacity: 0.9 }, { opacity: 0.9, offset: 0.25 }, { opacity: 0 }], 240, 'ease-out');
    anim(this.shutterBtn.firstElementChild!, [{ transform: 'scale(0.86)' }, { transform: 'none' }], 260);
  }

  failed(why: string) { this.say(why, 2.4); }

  openPhoto() {
    const id = this.photos.list[0]?.id;
    if (id) this.act.photos(id); else this.say('No photos yet');
  }

  saved(p: Photo, image: Blob) {
    this.land();
    if (this.still || !this.el.animate) { this.syncThumb(); return; }
    const url = URL.createObjectURL(image), from = this.rect, to = this.thumbBox();
    const f = div('camera-fly');
    f.style.backgroundImage = `url("${url}")`;
    place(f, from);
    this.el.append(f);
    this.flying = { el: f, url };
    this.want = p.id;
    const side = Math.min(from.w, from.h), k = to.w / side;
    const dx = to.x + to.w / 2 - (from.x + from.w / 2), dy = to.y + to.h / 2 - (from.y + from.h / 2);
    const ix = (from.w - side) / 2, iy = (from.h - side) / 2;
    const img = new Image(); img.src = url;
    const done = this.load(p.id, true);
    void img.decode().catch(() => {}).then(() => {
    if (this.flying?.el !== f) return;
      const a = f.animate([
        { transform: 'none', clipPath: 'inset(0 round 0px)', opacity: 1 },
        { transform: 'scale(0.94)', clipPath: `inset(0 round 14px)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${dx}px, ${dy}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${12 / k}px)`, opacity: 1 },
      ], { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' });
      a.onfinish = () => void done.then((u) => {
        if (this.flying?.el !== f) return;
        if (u) this.show(p.id, u);
        this.land();
        anim(this.thumb, [{ transform: 'scale(1.12)' }, { transform: 'none' }], 260, 'cubic-bezier(0.3, 1.4, 0.5, 1)');
      });
    });
  }

  private thumbBox(): Rect {
    const o = this.el.getBoundingClientRect(), t = this.thumb.getBoundingClientRect();
    return viewIn(t, o, this.el.clientWidth);
  }

  private land() {
    if (!this.flying) return;
    this.flying.el.remove();
    URL.revokeObjectURL(this.flying.url);
    this.flying = undefined;
    this.want = this.thumbId;
  }

  private async load(id: string, decode = false) {
    try {
      const u = await this.photos.url(id, 'thumb');
      if (u && decode) { const i = new Image(); i.src = u; await i.decode().catch(() => {}); }
      return u;
    } catch { return ''; }
  }

  private show(id: string, url: string) {
    this.thumbId = this.want = url ? id : '';
    if (url) this.thumbImg.src = url; else this.thumbImg.removeAttribute('src');
    this.thumbImg.hidden = !url;
    this.thumb.classList.toggle('has', !!url);
    if (this.mounted) this.changed();
  }

  syncThumb() {
    if (!this.mounted) return;
    const id = this.photos.list[0]?.id ?? '';
    if (id === this.want) return;
    if (!id) { this.land(); this.show('', ''); return; }
    if (this.s.shooting && !this.still) return;
    this.want = id;
    void this.load(id).then((u) => { if (this.want === id) this.show(id, u); });
  }
}
