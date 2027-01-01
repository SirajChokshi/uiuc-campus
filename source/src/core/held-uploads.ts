type Any = any;

export const DEEP = 2_000_000;
export const KEEP = 256 << 20;

const EXACT: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

interface Kept { key: Any; image: Any; from: Any; ready: Promise<void> | null; users: number; bytes: number; owned: boolean }
interface Place { kept: Kept; flip: boolean; sx: number; sy: number; level: number; x: number; y: number; z: number; w: number; h: number; pre: boolean }
type At = Omit<Place, 'kept'>;
interface Owed { places: Place[]; mips: boolean }

const num = (o: Any, i: number, k: string, d = 0): number => (o == null ? d : (o[k] ?? o[i] ?? d));
const spot = (o: Any) => [num(o, 0, 'x'), num(o, 1, 'y'), num(o, 2, 'z')];
const extent = (o: Any) => [num(o, 0, 'width'), num(o, 1, 'height', 1), num(o, 2, 'depthOrArrayLayers', 1)];
const is = (x: unknown, C: Any) => typeof C === 'function' && x instanceof C;

function glName() {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

export function virtualGpu(info: { vendor?: string; architecture?: string } | undefined, ua = globalThis.navigator?.userAgent ?? '', name = glName) {
  if (!/Macintosh/.test(ua) || !/Chrome\/\d+/.test(ua) || info?.vendor !== 'apple' || info.architecture) return false;
  const n = name();
  return !n || /paravirtual/i.test(n);
}

function hook(o: Any, k: string, make: (was: Any) => Any) {
  const own = Object.prototype.hasOwnProperty.call(o, k), was = o[k], now = make(was);
  o[k] = now;
  return () => { if (o[k] !== now) return; if (own) o[k] = was; else delete o[k]; };
}

let current: HeldUploads | null = null;
export const uploadsSettled = (): Promise<void> => current?.settled() ?? Promise.resolve();
export const uploadsOwed = (): boolean => !!current?.owes;
export const sendHeld = (t: object) => current?.send(t);
export function redoWhenExact(again: () => void) { if (current?.owes) void current.settled().then(again); }

export class HeldUploads {
  readonly stats = { sent: 0, held: 0, exact: 0, ms: 0 };
  private q: Any;
  private utils: Any;
  private copy: Any;
  private write: Any;
  private mips: Any;
  private undo: (() => void)[] = [];
  private ready = 0;
  private queued = 0;
  private waiting = false;
  private due = false;
  private owed = new Map<Any, Owed>();
  private kept = new Map<Any, Kept>();
  private bytes = 0;
  private pad: Any = null;
  private idle: (() => void)[] = [];
  private paying = false;

  constructor(backend: Any, on?: boolean) {
    const q = backend?.device?.queue, u = backend?.textureUtils;
    if (on === false || backend?.isWebGPUBackend !== true || typeof q?.copyExternalImageToTexture !== 'function' || typeof q.writeTexture !== 'function'
      || typeof q.onSubmittedWorkDone !== 'function' || typeof u?._generateMipmaps !== 'function') return;
    if (on === undefined && !virtualGpu(backend.device.adapterInfo)) return;
    this.q = q; this.utils = u;
    current = this;
  }

  get usable() { return !!this.q; }
  get owes() { return this.owed.size > 0; }

  compiled(chars: number, compiling?: Promise<unknown>) {
    if (!this.q || !chars) return;
    if (compiling) void compiling.then(() => this.arrived(chars), () => {});
    else this.arrived(chars);
  }

  private arrived(chars: number) {
    this.ready += chars;
    if (this.waiting || this.due) return;
    this.due = true;
    queueMicrotask(() => { this.due = false; if (!this.waiting) this.used(); });
  }

  hold() { this.waiting = true; }

  begin() {
    this.waiting = false;
    if (this.deep) this.install();
  }

  used() {
    this.waiting = false;
    const n = this.ready;
    if (!n) { if (!this.deep) this.pay(); return; }
    this.ready = 0; this.queued += n;
    if (this.queued >= DEEP) this.install();
    const done = () => {
      this.queued -= n;
      if (!this.deep) this.pay();
    };
    try { this.q.onSubmittedWorkDone().then(done, done); } catch { done(); }
  }

  private get deep() { return this.queued + (this.waiting ? 0 : this.ready) >= DEEP; }

  settled(): Promise<void> {
    if (!this.undo.length) return Promise.resolve();
    return new Promise((ok) => this.idle.push(ok));
  }

  private install() {
    if (this.undo.length) return;
    const G = globalThis as Any;
    this.undo.push(
      hook(this.q, 'copyExternalImageToTexture', (was) => { this.copy = was; return (s: Any, d: Any, e: Any) => this.upload(s, d, e); }),
      hook(this.q, 'writeTexture', (was) => { this.write = was; return (d: Any, ...a: Any[]) => { if (this.owed.size) this.flush(d?.texture); return was.call(this.q, d, ...a); }; }),
      hook(this.utils, '_generateMipmaps', (was) => {
        this.mips = was;
        return (t: Any, ...a: Any[]) => { const o = this.owed.get(t); if (o) o.mips = true; return was.call(this.utils, t, ...a); };
      }),
    );
    const E = G.GPUCommandEncoder?.prototype, T = G.GPUTexture?.prototype, self = this;
    if (E?.copyTextureToTexture) this.undo.push(hook(E, 'copyTextureToTexture', (was) => function (this: Any, a: Any, b: Any, e: Any) {
      if (self.owed.size) self.copied(a, b, e);
      return was.call(this, a, b, e);
    }));
    if (E?.copyTextureToBuffer) this.undo.push(hook(E, 'copyTextureToBuffer', (was) => function (this: Any, a: Any, ...rest: Any[]) {
      if (self.owed.size) self.flush(a?.texture);
      return was.call(this, a, ...rest);
    }));
    if (T?.destroy) this.undo.push(hook(T, 'destroy', (was) => function (this: Any) { self.forget(this); return was.call(this); }));
  }

  private uninstall() {
    for (const f of this.undo.splice(0).reverse()) f();
    if (this.pad) { this.pad.canvas.width = this.pad.canvas.height = 0; this.pad = null; }
    for (const f of this.idle.splice(0)) f();
  }

  private upload(s: Any, d: Any, e: Any) {
    const t = d?.texture, usual = () => { this.flush(t); return this.copy.call(this.q, s, d, e); };
    if (!this.deep) return usual();
    const G = globalThis as Any, img = s?.source, bitmap = is(img, G.ImageBitmap), el = !bitmap && is(img, G.HTMLImageElement);
    const canvas = !bitmap && !el && (is(img, G.HTMLCanvasElement) || is(img, G.OffscreenCanvas));
    if (!bitmap && !el && !canvas) return usual();
    const [w, h, n] = extent(e), [sx, sy] = spot(s.origin), [x, y, z] = spot(d.origin);
    const W = el ? img.naturalWidth : img.width, H = el ? img.naturalHeight : img.height;
    if (!(w > 0 && h > 0) || n !== 1 || sx + w > W || sy + h > H || (t?.format !== 'rgba8unorm' && t?.format !== 'rgba8unorm-srgb')
      || (d.colorSpace ?? 'srgb') !== 'srgb' || (d.aspect ?? 'all') !== 'all') return usual();
    const at: At = { flip: !!s.flipY, sx, sy, level: d.mipLevel ?? 0, x, y, z, w, h, pre: !!d.premultipliedAlpha };
    const bytes = W * H * 4, room = (!canvas && this.kept.has(img)) || this.bytes + bytes <= KEEP, t0 = performance.now();
    if (canvas) {
      const c = img.getContext('2d')?.getContextAttributes?.();
      if (!c || c.alpha === false || (c.colorSpace ?? 'srgb') !== 'srgb' || (c.colorType ?? 'unorm8') !== 'unorm8') return usual();
      if (!c.willReadFrequently) {
        if (!room) return usual();
        this.cover(t, at);
        this.owe(t, img, 'canvas', bytes, at);
        this.stats.held++;
        return;
      }
    }
    let px: Uint8ClampedArray;
    try { px = this.read(img, at); } catch { return usual(); }
    let clear = false;
    for (let i = 3; i < px.length; i += 4) {
      const a = px[i];
      if (a === 255) continue;
      if (!room) return usual();
      clear = true;
      if (!at.pre) break;
      for (let k = i - 3; k < i; k++) px[k] = (px[k] * a) / 255;
    }
    this.cover(t, at);
    this.write.call(this.q, { texture: t, mipLevel: at.level, origin: [x, y, z] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
    this.stats.sent++;
    this.stats.ms += performance.now() - t0;
    if (clear) this.owe(t, img, canvas ? 'canvas' : bitmap ? 'bitmap' : 'image', bytes, at);
  }

  private read(img: Any, { sx, sy, w, h, flip }: At): Uint8ClampedArray {
    let g = this.pad;
    if (!g) g = this.pad = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    const c = g.canvas;
    if (c.width < w) c.width = w;
    if (c.height < h) c.height = h;
    g.globalCompositeOperation = 'copy';
    g.setTransform(1, 0, 0, flip ? -1 : 1, 0, flip ? h : 0);
    g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  }

  private owe(t: Any, img: Any, kind: 'bitmap' | 'image' | 'canvas', bytes: number, at: At) {
    const key = kind === 'canvas' ? {} : img;
    let k = this.kept.get(key);
    if (!k) {
      const made: Kept = (k = { key, image: img, from: img, ready: null, users: 0, bytes, owned: kind !== 'image' });
      if (made.owned) {
        made.image = null;
        made.ready = createImageBitmap(img, kind === 'bitmap' ? EXACT : undefined).then((b) => { made.ready = null; made.from = null; if (made.users) made.image = b; else b.close(); }, () => { made.ready = null; });
      }
      this.kept.set(key, k); this.bytes += bytes;
    }
    this.place(t, { ...at, kept: k });
  }

  private place(t: Any, p: Place) {
    p.kept.users++;
    const o = this.owed.get(t);
    if (o) o.places.push(p); else this.owed.set(t, { places: [p], mips: false });
  }

  private drop(p: Place) {
    const k = p.kept;
    if (--k.users) return;
    this.bytes -= k.bytes;
    this.kept.delete(k.key);
    if (k.owned) k.image?.close();
    k.image = k.from = null;
  }

  private forget(t: Any) {
    const o = this.owed.get(t);
    if (!o) return;
    this.owed.delete(t);
    for (const p of o.places) this.drop(p);
  }

  send(t: Any) { if (this.owed.size) this.flush(t); }

  private flush(t: Any) {
    const o = this.owed.get(t);
    if (!o) return;
    try {
      for (const p of o.places) {
        const source = p.kept.image ?? p.kept.from;
        if (!source?.width) continue;
        this.copy.call(this.q, { source, origin: [p.sx, p.sy], flipY: p.flip }, { texture: t, mipLevel: p.level, origin: [p.x, p.y, p.z], premultipliedAlpha: p.pre }, [p.w, p.h, 1]);
        this.stats.exact++;
      }
      if (o.mips) this.mips.call(this.utils, t);
    } catch (err) { console.warn('[gpu] could not send a held image', err); }
    this.forget(t);
  }

  private cover(t: Any, { level, x, y, z, w, h }: Pick<At, 'level' | 'x' | 'y' | 'z' | 'w' | 'h'>) {
    const o = this.owed.get(t);
    if (!o) return;
    if (o.mips && level > 0) { this.flush(t); return; }
    const hit = o.places.filter((p) => p.level === level && p.z === z && x < p.x + p.w && p.x < x + w && y < p.y + p.h && p.y < y + h);
    if (hit.some((p) => x > p.x || y > p.y || x + w < p.x + p.w || y + h < p.y + p.h)) { this.flush(t); return; }
    o.places = o.places.filter((p) => !hit.includes(p));
    for (const p of hit) this.drop(p);
    if (!o.places.length) this.owed.delete(t);
  }

  private copied(a: Any, b: Any, e: Any) {
    if (a.texture === b.texture) { this.flush(a.texture); return; }
    const [w, h, n] = extent(e), [ax, ay, az] = spot(a.origin), [bx, by, bz] = spot(b.origin), la = a.mipLevel ?? 0, lb = b.mipLevel ?? 0;
    for (let i = 0; i < n; i++) this.cover(b.texture, { level: lb, x: bx, y: by, z: bz + i, w, h });
    const from = this.owed.get(a.texture);
    if (!from) return;
    const inside = (p: Place) => p.level === la && p.z >= az && p.z < az + n && p.x >= ax && p.y >= ay && p.x + p.w <= ax + w && p.y + p.h <= ay + h;
    const apart = (p: Place) => (p.level !== la ? !(from.mips && la > p.level) : p.z < az || p.z >= az + n || ax >= p.x + p.w || p.x >= ax + w || ay >= p.y + p.h || p.y >= ay + h);
    if (!from.places.every((p) => inside(p) || apart(p))) { this.flush(a.texture); return; }
    for (const p of from.places) if (inside(p)) this.place(b.texture, { ...p, level: lb, x: p.x - ax + bx, y: p.y - ay + by, z: p.z - az + bz });
  }

  private pay() {
    if (!this.undo.length || this.paying) return;
    const late = [...this.kept.values()].flatMap((k) => (k.ready ? [k.ready] : []));
    if (late.length) {
      this.paying = true;
      void Promise.all(late).then(() => { this.paying = false; if (!this.deep) this.pay(); });
      return;
    }
    for (const t of [...this.owed.keys()]) this.flush(t);
    this.uninstall();
  }
}
