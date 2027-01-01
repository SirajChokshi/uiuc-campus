import type { Photo, Photos } from '../phone-os/api.ts';
import { extrasOf, type Extras } from './library.ts';
import { fileName } from './model.ts';

type Size = 'thumb' | 'full';

export class Images {
  readonly lib: Photos;
  private own: Partial<Extras>;
  private known = new Map<string, string>();
  constructor(lib: Photos) {
    this.lib = lib; this.own = extrasOf(lib);
    lib.onChange(() => { for (const k of this.known.keys()) if (!lib.get(k.slice(k.indexOf(':') + 1))) this.known.delete(k); });
  }
  get loaded() { return this.own.loaded ?? true; }
  peek(id: string, size: Size) { return this.own.peek ? this.own.peek(id, size) : this.known.get(`${size}:${id}`) ?? ''; }
  async load(id: string, size: Size) {
    let u = this.peek(id, size);
    if (u) return u;
    try { u = await this.lib.url(id, size); } catch { u = ''; }
    if (u && !this.own.peek && this.lib.get(id)) this.known.set(`${size}:${id}`, u);
    return u || '';
  }
  async blob(id: string): Promise<Blob | undefined> {
    if (this.own.blob) return this.own.blob(id, 'full');
    const u = await this.load(id, 'full');
    return u ? (await fetch(u)).blob() : undefined;
  }

  show(e: HTMLImageElement, id: string, size: Size, u: string) {
    e.onerror = () => {
      e.onerror = () => e.classList.add('photos-missing');
      this.known.delete(`${size}:${id}`);
      void this.lib.url(id, size).then((v) => { if (v && v !== u) put(e, v); else e.classList.add('photos-missing'); }, () => e.classList.add('photos-missing'));
    };
    put(e, u);
  }

  img(id: string, size: Size, cls = ''): HTMLImageElement {
    const e = blank(cls);
    const hit = this.peek(id, size);
    if (hit) { this.show(e, id, size, hit); return e; }
    const low = size === 'full' ? this.peek(id, 'thumb') : '';
    if (low) put(e, low);
    void this.load(id, size).then(async (u) => {
      if (!u) { if (!low) e.classList.add('photos-missing'); return; }
      if (low) { const pre = new Image(); pre.src = u; await pre.decode().catch(() => {}); }
      this.show(e, id, size, u);
    });
    return e;
  }
}

function blank(cls: string) {
  const e = document.createElement('img');
  e.className = `photos-img ${cls}`.trim();
  e.alt = ''; e.draggable = false; e.decoding = 'async';
  return e;
}
function put(e: HTMLImageElement, u: string) { e.src = u; e.classList.add('on'); }

export class Lazy {
  private images: Images;
  private io: IntersectionObserver | null;
  private waiting = new Map<Element, string>();
  constructor(images: Images, root: HTMLElement, margin = '240px 0px') {
    this.images = images;
    this.io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((seen) => {
      for (const s of seen) if (s.isIntersecting) this.fill(s.target as HTMLImageElement);
    }, { root, rootMargin: margin }) : null;
  }
  img(id: string, cls = ''): HTMLImageElement {
    if (!this.io || this.images.peek(id, 'thumb')) return this.images.img(id, 'thumb', cls);
    const e = blank(cls);
    this.waiting.set(e, id);
    this.io.observe(e);
    return e;
  }
  private fill(e: HTMLImageElement) {
    const id = this.waiting.get(e);
    this.io?.unobserve(e); this.waiting.delete(e);
    if (!id) return;
    void this.images.load(id, 'thumb').then((u) => { if (u) this.images.show(e, id, 'thumb', u); else e.classList.add('photos-missing'); });
  }
  reset() { this.io?.disconnect(); this.waiting.clear(); }
  drop(e: Element) { if (this.waiting.delete(e)) this.io?.unobserve(e); }
}

export async function download(images: Images, p: Photo): Promise<boolean> {
  try {
    let blob = await images.blob(p.id);
    if (!blob?.size) return false;
    if (blob.type === 'image/webp') blob = (await jpeg(blob).catch(() => null)) ?? blob;
    const href = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = href; a.download = fileName(p, blob.type); a.hidden = true;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
    return true;
  } catch (e) { console.warn('[phone] photo not downloaded', e); return false; }
}

async function jpeg(b: Blob): Promise<Blob | null> {
  const pic = await createImageBitmap(b), c = document.createElement('canvas');
  c.width = pic.width; c.height = pic.height;
  c.getContext('2d')!.drawImage(pic, 0, 0);
  pic.close();
  return new Promise((ok) => c.toBlob((b) => { c.width = c.height = 0; ok(b); }, 'image/jpeg', 0.92));
}
