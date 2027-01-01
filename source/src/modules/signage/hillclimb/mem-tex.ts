


import type * as THREE from 'three/webgpu';
import { uploadsSettled } from '../../../core/held-uploads.ts';
import { compressStats, shapeOf } from '../../../core/slim/compress.ts';
import { FAITHFUL, bytesOf, type Shape, type Use } from '../../../core/slim/compress-gpu.ts';
import { addGlow, glowOf, type Glow, type Sign } from './mem-tex-glow.ts';
import { GpuCoder, type Coder, type Cut } from './mem-tex-gpu.ts';
import type { Mend } from './mem-tex-mend.ts';
import { Split, farOf } from './mem-tex-split.ts';


type Any = any;

export const signStats = { saved: 0, pages: 0, refused: 0, signs: 0, mended: 0, late: 0, restored: 0, failed: 0, worst: 99, coarse: 99, cpuMs: 0, sheet: 'plain' };

const USE: Use = { mask: 15, apart: Infinity, covered: false };
const FINE = 3;
const SHEET = 1;
const ABOVE = 0.3, HOPELESS = 7, MOST = 800, MOST_SIGNS = 12;
const POLL = 1000, QUIET = 2000, IDLE = 10000;
const LABEL = 'signage.compress';

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number) => Math.ceil(n / 4) * 4;

export type Mender = (m: Mend) => Promise<Uint8Array | null>;

let worker: Worker | null = null, idle: ReturnType<typeof setTimeout> | undefined;
const mender: Mender = (m) => new Promise((ok) => {
  clearTimeout(idle);
  const end = (b: Uint8Array | null) => { idle = setTimeout(() => { worker?.terminate(); worker = null; }, IDLE); ok(b); };
  try {
    worker ??= new Worker(new URL('./mem-tex-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => end(data.db ? data.blocks : null);
    worker.onerror = (e) => { e.preventDefault(); worker?.terminate(); worker = null; ok(null); };
    worker.postMessage(m, [m.src.buffer, m.got.buffer, m.blocks.buffer] as ArrayBuffer[]);
  } catch { ok(null); }
});

interface Host {
  r: Any; be: Any; dev: Any;
  open(): Promise<Coder | null>;
  mend: Mender;
  quiet: number;
  line: Promise<void>;
  packed: Map<Any, { saved: number }>;
  split: Split | null;
}
let host: Host | null | undefined;

function follow(r: Any, open: () => Promise<Coder | null>, mend: Mender, quiet: number): Host {
  const be = r.backend, u = be.textureUtils, mips = u.generateMipmaps, down = u.destroyTexture, packed = new Map<Any, { saved: number }>();
  u.generateMipmaps = (t: Any, e?: Any) => (packed.has(t) ? undefined : mips.call(u, t, e));
  u.destroyTexture = (t: Any, spare?: boolean) => {
    const p = packed.get(t);
    if (p) { packed.delete(t); signStats.saved -= p.saved; }
    return down.call(u, t, spare);
  };
  let coder: Promise<Coder | null> | undefined, mending: Promise<unknown> = Promise.resolve();
  const one: Mender = (m) => { const p = mending.then(() => mend(m)); mending = p.catch(() => null); return p; };
  return { r, be, dev: be.device, mend: one, quiet, packed, split: null, line: Promise.resolve(),
    open: () => (coder ??= open().catch((err) => { signStats.failed++; console.warn('[signage] compression off:', err); return null; })) };
}

export function hostSigns(r: Any, coder: Coder, mend: Mender) { host = follow(r, async () => coder, mend, 0); }

function hostFor(r: Any): Host | null {
  if (host !== undefined) return host?.r === r ? host : null;
  const be = r?.backend, u = be?.textureUtils, B = be?.bindingUtils;
  const still = typeof location !== 'undefined' && new URLSearchParams(location.search).has('capture');
  if (still || !be?.isWebGPUBackend || !be.device?.features?.has?.('texture-compression-bc') || !r._textures?.has
    || [u?.generateMipmaps, u?.destroyTexture, B?.createBindGroup].some((f) => typeof f !== 'function')) return (host = null);
  return (host = follow(r, async () => {
    while (!compressStats.on) { if (compressStats.failed) return null; await wait(POLL); }
    return GpuCoder.open(be.device);
  }, mender, QUIET));
}

export function splitSigns(r: THREE.WebGPURenderer, aniso: number): Split | null {
  const H = hostFor(r);
  return H ? (H.split ??= new Split(r, aniso)) : null;
}

function queue(H: Host, f: (c: Coder) => Promise<void>) {
  void H.open().then((c) => {
    if (!c) return;
    inLine(H, () => f(c));
  });
}

function inLine(H: Host, f: () => Promise<void>) {
  H.line = H.line.then(f).catch((err) => { signStats.failed++; console.warn('[signage] signs left plain:', err); });
}

const storage = (H: Host, t: Any) => (H.be.has(t) ? H.be.get(t).texture : null);

function count(H: Host, t: Any, delta: number) {
  const info = H.r.info, m = info?.memoryMap?.get(t);
  signStats.saved -= delta;
  if (!m) return;
  m.size += delta; info.memory.total += delta; info.memory.texturesSize += delta;
}

function swap(H: Host, t: Any, to: Any, saved: number) {
  const t0 = performance.now(), { be, r } = H, data = be.get(t), from = data.texture;
  data.texture = to;
  for (const k in data) if (k.startsWith('view-')) data[k] = undefined;
  for (const g of (r._textures.has(t) && r._textures.get(t).bindGroups) || []) {
    const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
    if (!d?.layout) continue;
    d.groups = undefined; d.versions = undefined;
    if (!list.some((b) => b.isSampledTexture && b.texture === t)) continue;
    if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
  }
  from.destroy();
  if (saved > 0) H.packed.set(t, { saved }); else H.packed.delete(t);
  count(H, t, -saved);
  signStats.cpuMs += performance.now() - t0;
}

function wholeShape(H: Host, t: Any, raw: Any, w: number, h: number): Shape | null {
  const s = raw && shapeOf(t, H.be.get(t).textureDescriptorGPU);
  return s && s.srgb && s.levels > FINE && s.width === w && s.height === h && raw.width === w && raw.height === h && raw.mipLevelCount === s.levels && raw.format === 'rgba8unorm-srgb' ? s : null;
}

async function encode(c: Coder, raw: Any, s: Shape, levels: number, alive: () => boolean) {
  const checks: Promise<void>[] = [];
  let got = null;
  try {
    got = await c.encoder.encode(raw, { ...s, levels }, USE, { guard: (f) => { const p = c.guarded(f); p.catch(() => {}); checks.push(p); }, pause: async () => alive() }, LABEL);
    await Promise.all(checks);
  } catch (err) {
    got?.texture.destroy();
    if (alive()) throw err;
    return null;
  }
  return got?.texture ?? null;
}

export function signAt(s: Sign, l: number): Sign {
  if (!l) return s;
  const k = 1 << l, x = Math.ceil(s.x / k), y = Math.ceil(s.y / k);
  return { ...s, x, y, w: Math.max(1, Math.floor((s.x + s.w) / k) - x), h: Math.max(1, Math.floor((s.y + s.h) / k) - y) };
}

async function prove(H: Host, c: Coder, raw: Any, blocks: Any, all: Sign[], alpha: boolean, alive: () => boolean, l: number, at: [number, number] = [0, 0]): Promise<number | null> {
  const signs = all.map((s) => signAt(s, l)), o: [number, number] = [at[0] >> l, at[1] >> l];
  const db = await c.judge(raw, blocks, signs, alpha, o, l);
  const short = db.map((_, i) => i).filter((i) => db[i] < FAITHFUL).sort((a, b) => db[a] - db[b]);
  if (short.length > MOST_SIGNS || (short.length && db[short[0]] < FAITHFUL - HOPELESS)) return null;
  for (const i of short) {
    if (!alive()) return null;
    const s = signs[i], x = s.x & ~3, y = s.y & ~3, w = cells(s.x + s.w) - x, h = cells(s.y + s.h) - y;
    const others: number[] = [];
    if (l) for (const q of all) {
      if (q === all[i]) continue;
      const k = 1 << l, x0 = Math.floor(q.x / k) - x, y0 = Math.floor(q.y / k) - y, x1 = Math.ceil((q.x + q.w) / k) - x, y1 = Math.ceil((q.y + q.h) / k) - y;
      if (x0 < w && y0 < h && x1 > 0 && y1 > 0) others.push(x0, y0, x1, y1);
    }
    const got = await c.read(raw, blocks, x, y, w, h, o, l);
    const fixed = await H.mend({ w, h, x0: s.x - x, y0: s.y - y, x1: s.x - x + s.w, y1: s.y - y + s.h, cut: s.cut, alpha, glows: s.glows, ...got, aim: FAITHFUL + ABOVE, most: MOST, coarse: l > 0, others });
    if (!fixed || !alive()) return null;
    await c.guarded(() => c.write(blocks, x + o[0], y + o[1], w, h, fixed, l));
    [db[i]] = await c.judge(raw, blocks, [s], alpha, o, l);
    if (db[i] < FAITHFUL) return null;
    signStats.mended++;
  }
  return Math.min(99, ...db);
}

interface Parts { fine: number; blocks: Any; far: Any; saved: number; db: number; coarse: number }

async function divide(H: Host, c: Coder, raw: Any, s: Shape, signs: Sign[], alpha: boolean, alive: () => boolean, most = FINE): Promise<Parts | null> {
  if (signs.some((q) => q.cut)) most = 1;
  const coded = await encode(c, raw, s, most, alive);
  if (!coded) return null;
  const made = [coded];
  let kept: Parts | null = null;
  try {
    let fine = 0, db = 99, coarse = 99;
    for (; fine < most; fine++) {
      const v = alive() ? await prove(H, c, raw, coded, signs, alpha, alive, fine) : null;
      if (v === null) break;
      if (fine) coarse = Math.min(coarse, v); else db = v;
    }
    if (!fine || !alive()) return null;
    const head = { ...s, levels: fine }, rest = { ...s, width: side(s.width, fine), height: side(s.height, fine), levels: s.levels - fine };
    const make = (q: Shape, format: string) => { const t = H.dev.createTexture({ label: LABEL, size: [q.width, q.height, 1], mipLevelCount: q.levels, format, usage: 7 }); made.push(t); return t; };
    const p: Parts = { fine, blocks: coded, far: null, db, coarse, saved: bytesOf(s, false) - bytesOf(head, true) - bytesOf(rest, false) };
    await c.guarded(() => {
      if (fine < most) p.blocks = make(head, 'bc7-rgba-unorm-srgb');
      p.far = make(rest, 'rgba8unorm-srgb');
      const enc = H.dev.createCommandEncoder({ label: LABEL });
      const copy = (from: Any, l: number, to: Any, tl: number, k: (n: number) => number) =>
        enc.copyTextureToTexture({ texture: from, mipLevel: l, origin: [0, 0, 0] }, { texture: to, mipLevel: tl, origin: [0, 0, 0] }, [k(side(s.width, l)), k(side(s.height, l)), 1]);
      if (p.blocks !== coded) for (let l = 0; l < fine; l++) copy(coded, l, p.blocks, l, cells);
      for (let l = fine; l < s.levels; l++) copy(raw, l, p.far, l - fine, (n) => n);
      H.dev.queue.submit([enc.finish()]);
    });
    return alive() ? (kept = p) : null;
  } catch (err) {
    if (alive()) throw err;
    return null;
  } finally {
    for (const t of made) if (t !== kept?.blocks && t !== kept?.far) t.destroy();
  }
}

function install(H: Host, t: Any, far: Any, p: Parts) {
  swap(H, far, p.far, 0);
  swap(H, t, p.blocks, p.saved);
  signStats.worst = Math.min(signStats.worst, p.db); signStats.coarse = Math.min(signStats.coarse, p.coarse);
}

interface Tile { x: number; y: number; w: number; h: number; page: number; cut?: boolean }

export function signsOf(g: THREE.BufferGeometry, atlas: { pages: { w: number; h: number }[]; tiles: Tile[] }, n: number): Sign[] {
  const P = atlas.pages[n], I = g.index?.array, uv = g.attributes.uv?.array, glow = g.attributes.glow?.array, back = g.attributes.back?.array;
  if (!P || !I || !uv || !glow || !back) return [];
  const tiles = atlas.tiles.filter((t) => t.page === n), ROW = 64, rows: number[][] = [];
  tiles.forEach((t, i) => { for (let r = Math.floor(t.y / ROW); r <= Math.floor((t.y + t.h) / ROW); r++) (rows[r] ??= []).push(i); });
  const found = new Map<number, Sign>();
  let last = -1, seen = -1;
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const x = ((uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3) * P.w, y = (1 - (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3) * P.h;
    const holds = (k: number) => { const t = tiles[k]; return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h; };
    const k = last >= 0 && holds(last) ? last : rows[Math.floor(y / ROW)]?.find(holds);
    if (k === undefined) return [];
    let s = found.get(k);
    if (!s) { const t = tiles[k]; found.set(k, (s = { x: t.x, y: P.h - t.y - t.h, w: t.w, h: t.h, cut: !!t.cut, glows: [] })); }
    else if (k === last && seen >= 0 && glow[a * 4] === glow[seen * 4] && glow[a * 4 + 1] === glow[seen * 4 + 1] && back[a * 4 + 3] === back[seen * 4 + 3]) continue;
    last = k; seen = a;
    addGlow(s.glows, glowOf(back, glow, a * 4));
  }
  return [...found.values()];
}

export function packPage(r: THREE.WebGPURenderer, t: THREE.Texture, mesh: THREE.Mesh | undefined, atlas: { pages: { w: number; h: number }[]; tiles: Tile[]; masked(n: number): boolean }, n: number) {
  const drop = t.onUpdate, H = mesh && drop ? hostFor(r) : null;
  if (!H?.split || !drop || !mesh) return;
  const P = atlas.pages[n];
  if (!P || !shapeOf(t, { dimension: '2d', format: 'rgba8unorm-srgb', size: { width: P.w, height: P.h } })) return;
  const signs = signsOf(mesh.geometry, atlas, n), alpha = atlas.masked(n);
  if (!signs.length) return;
  H.split.own(t, mesh.material);
  t.onUpdate = (x) => {
    drop.call(t, x);
    const raw = storage(H, t), shape = wholeShape(H, t, raw, P.w, P.h);
    if (!shape) return;
    const alive = () => storage(H, t) === raw;
    queue(H, async (c) => {
      await uploadsSettled();
      if (!alive()) return;
      const p = await divide(H, c, raw, shape, signs, alpha, alive);
      if (!alive()) return;
      if (!p) { signStats.refused++; return; }
      install(H, t, farOf(t), p);
      signStats.pages++; signStats.signs += signs.length;
    });
  };
}

interface Cell { x: number; y: number; w: number; h: number; iw: number; ih: number }
interface Filling { cell: Cell; sign: Sign;   own: Any; cuts: Cut[] }

export function glowsOf(g: THREE.BufferGeometry, I: ArrayLike<number>, at: number[]): Glow[] {
  const glow = g.attributes.glow?.array, back = g.attributes.back?.array, out: Glow[] = [];
  if (glow && back) for (const i of at) addGlow(out, glowOf(back, glow, I[i] * 4));
  return out;
}

export class SheetPack {
  private H: Host; private t: Any; private own: number; private gutter: number;
  private c: Coder | null = null; private shape!: Shape; private blocks: Any = null; private far: Any = null; private fine = 0;
  private state: 'plain' | 'turning' | 'packed' | 'off' = 'plain';
  private known = new Map<Cell, Sign>();
  private now: Filling | null = null;
  private unproven = new Set<Filling>();
  private touched = 0; private era = 0; private saved = 0; private glows: Glow[] = [];

  constructor(H: Host, t: Any, own: number, gutter: number) {
    this.H = H; this.t = t; this.own = own; this.gutter = gutter;
    H.split!.own(t);
    t.addEventListener('dispose', () => this.lost());
    signStats.sheet = 'plain';
    queue(H, async (c) => { this.c = c; void this.soon(); });
  }

  private to(s: SheetPack['state']) { this.state = signStats.sheet = s; }

  drop() {
    if (!this.now) return;
    this.now.own?.destroy(); this.now.own = null; this.now = null;
  }

  light(glows: Glow[]) { this.glows = glows; }

  begin(cell: Cell, cut: boolean) {
    this.touched = performance.now();
    this.drop();
    const sign: Sign = { x: cell.x + this.gutter, y: cell.y + this.gutter, w: cell.iw, h: cell.ih, cut, glows: this.glows };
    this.now = { cell, sign, own: null, cuts: [] };
    if (this.state === 'turning') { this.era++; this.to('plain'); void this.soon(); }
    for (const k of this.known.keys()) if (k.x < cell.x + cell.w && cell.x < k.x + k.w && k.y < cell.y + cell.h && cell.y < k.y + k.h) this.known.delete(k);
    for (const f of this.unproven) if (!this.known.has(f.cell)) this.forget(f);
    if (this.state !== 'packed') return;
    try {
      this.now.own = this.H.dev.createTexture({ label: LABEL, size: [cell.w, cell.h, 1], mipLevelCount: this.fine, format: 'rgba8unorm-srgb', usage: 7 });
    } catch (err) { this.fail(err); }
  }

  put(px: Uint8Array, x: number, y: number, w: number, h: number, level: number) {
    const f = this.now;
    if (this.state !== 'packed' || !f?.own) return false;
    try {
      const lay = { offset: 0, bytesPerRow: w * 4, rowsPerImage: h };
      if (level >= this.fine) { this.H.dev.queue.writeTexture({ texture: this.far, mipLevel: level - this.fine, origin: [x, y, 0] }, px, lay, [w, h, 1]); return true; }
      const ox = x - (f.cell.x >> level), oy = y - (f.cell.y >> level);
      this.H.dev.queue.writeTexture({ texture: f.own, mipLevel: level, origin: [ox, oy, 0] }, px, lay, [w, h, 1]);
      f.cuts.push({ from: f.own, level, x: ox, y: oy, w, h, to: this.blocks, toLevel: level, tx: x, ty: y });
      return true;
    } catch (err) { this.fail(err); return false; }
  }

  piece() { if (this.now?.cuts.length) this.send(this.now); }

  private send(f: Filling) {
    const t0 = performance.now();
    try { this.c!.guarded(() => this.c!.now(f.cuts.splice(0))).catch((err) => this.fail(err)); } catch (err) { this.fail(err); }
    signStats.cpuMs += performance.now() - t0;
  }

  end() {
    const f = this.now;
    if (!f) return;
    this.piece();
    this.now = null; this.touched = performance.now();
    if (this.state === 'off') return;
    this.known.set(f.cell, f.sign);
    if (this.state !== 'packed' || !f.own) return;
    this.unproven.add(f);
    void (async () => {
      const alive = () => this.unproven.has(f), at: [number, number] = [f.cell.x, f.cell.y];
      if (!alive()) return;
      try {
        let db = 99, coarse = 99;
        for (let l = 0; l < this.fine; l++) {
          const v = await prove(this.H, this.c!, f.own, this.blocks, [{ ...f.sign, x: this.gutter, y: this.gutter }], true, alive, l, at);
          if (!alive()) return;
          if (v === null) { this.restore(); return; }
          if (l) coarse = Math.min(coarse, v); else db = v;
        }
        signStats.late++; signStats.worst = Math.min(signStats.worst, db); signStats.coarse = Math.min(signStats.coarse, coarse);
        this.forget(f);
      } catch (err) { if (alive()) this.fail(err); }
    })();
  }

  private forget(f: Filling) { this.unproven.delete(f); f.own?.destroy(); f.own = null; }

  private async soon() {
    const era = this.era;
    do {
      await wait(this.H.quiet);
      if (era !== this.era || this.state !== 'plain') return;
    } while (this.now || !this.known.size || performance.now() - this.touched < this.H.quiet);
    inLine(this.H, async () => {
      if (era !== this.era || this.state !== 'plain' || this.now) { if (era === this.era && this.state === 'plain') void this.soon(); return; }
      try { await this.turn(era); } catch (err) { if (era === this.era) this.to('off'); throw err; }
    });
  }

  private async turn(era: number) {
    const { H, t } = this, c = this.c!, raw = storage(H, t), shape = wholeShape(H, t, raw, t.image.width, t.image.height);
    if (!shape) { this.to('off'); return; }
    this.shape = shape; this.to('turning');
    const alive = () => era === this.era && storage(H, t) === raw;
    const p = await divide(H, c, raw, shape, [...this.known.values()], true, alive, Math.min(SHEET, this.own + 1));
    if (!alive()) return;
    if (!p) { signStats.refused++; this.to('off'); return; }
    this.blocks = p.blocks; this.far = p.far; this.fine = p.fine; this.saved = p.saved;
    this.to('packed');
    install(H, t, farOf(t), p);
  }

  private fail(err: unknown) {
    if (this.state !== 'packed') return;
    signStats.failed++; console.warn('[signage] close-up signs left plain:', err);
    this.restore();
  }

  private restore() {
    const { H, t } = this, s = this.shape, raw = H.dev.createTexture(H.be.get(t).textureDescriptorGPU);
    this.c!.unpack(this.blocks, raw, this.fine);
    this.c!.unpack(this.far, raw, s.levels - this.fine, this.fine);
    const enc = H.dev.createCommandEncoder({ label: LABEL });
    const open = [...this.unproven, ...(this.now?.own ? [this.now] : [])];
    for (const { cell, own } of open) for (let l = 0; l < this.fine; l++) {
      enc.copyTextureToTexture({ texture: own, mipLevel: l }, { texture: raw, mipLevel: l, origin: [cell.x >> l, cell.y >> l, 0] }, [cell.w >> l, cell.h >> l, 1]);
    }
    H.dev.queue.submit([enc.finish()]);
    this.to('off');
    const far = farOf(t)!;
    swap(H, far, H.dev.createTexture(H.be.get(far).textureDescriptorGPU), 0);
    swap(H, t, raw, -this.saved);
    signStats.restored++;
    this.release();
  }

  private release() {
    for (const f of [...this.unproven]) this.forget(f);
    if (this.now) { this.now.own?.destroy(); this.now.own = null; this.now.cuts = []; }
    this.far = this.blocks = null;
    this.known.clear();
  }

  private lost() { this.era++; this.release(); this.now = null; this.to('off'); }
}

export function packSheet(r: THREE.WebGPURenderer | null, t: THREE.Texture, own: number, gutter: number): SheetPack | null {
  const H = r && hostFor(r);
  return H?.split ? new SheetPack(H, t, own, gutter) : null;
}
