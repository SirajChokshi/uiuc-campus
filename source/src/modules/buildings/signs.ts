import * as THREE from 'three/webgpu';
import { drawTall, tallCells, turned } from './lead-facades/tall-signs.ts';
import { CanvasAtlas, type AtlasSlot } from '../../core/canvas-atlas.ts';
import { textureBytes } from '../../core/stream.ts';
import { bareStrips, type Strip } from './blur/fronts-signs.ts';
import type { SignSpot } from './build.ts';
import * as bare from './fixes/lettering-atlas.ts';
import { sharedGraphs } from './hillclimb/stshade-signs.ts';
import { T, type N } from './material.ts';

const CW = 512, CH = 64, COLS = 2, ROWS = 8;
const PAGE = COLS * ROWS, LARGEST = 256, MOST = 1024;
const USUAL = 128;
const colsFor = (cells: number) => (cells > 128 ? 2 * COLS : COLS);
const PACE = 6;
const LINGER = 90;
const FONTS: Record<string, [string, string]> = { mono: ['700', '"Courier New", monospace'], condensed: ['700 condensed', 'Impact, "Arial Narrow", sans-serif'], script: ['italic 600', '"Brush Script MT", "Segoe Script", cursive'] };
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const keyOf = (s: SignSpot, text: string, rows: number, px: number) => `${text}|${s.fg}|${s.bg}|${s.serif}|${s.font}|${((s.w / s.h) * rows).toFixed(1)}|${px}`;

interface Cell { s: SignSpot; key: string; text: string; rows: number; px: number; patch?: bare.Patch }
const sizeOf = (c: Cell) => c.patch?.tall ?? 1;
const shortKey = (key: string) => key.slice(0, -1) + '1';
interface Page { atlas: CanvasAtlas; mat: THREE.MeshStandardNodeMaterial; room: number; held: Map<string, number>; idle: number; warming: number }
function taken(p: Page) {
  let n = 0;
  for (const k of p.held.keys()) n += k.startsWith('bare|') && k.endsWith('|2') ? 2 : 1;
  return n;
}

function shelved(sizes: Iterable<number>, cols = COLS) {
  let tall = 0, low = 0;
  for (const n of sizes) if (n > 1) tall++; else low++;
  return Math.ceil(tall / cols) * cols * 2 + Math.ceil(low / cols) * cols;
}
const heldSizes = (p: Page) => [...p.held.keys()].map((k) => (k.startsWith('bare|') && k.endsWith('|2') ? 2 : 1));

export class Signs {
  private pages: Page[] = [];
  private renderer: THREE.WebGPURenderer | null;
  private paint: (mat: THREE.MeshStandardNodeMaterial, map: THREE.Texture | null) => void;
  private blank?: THREE.MeshStandardNodeMaterial;
  private ruler?: CanvasRenderingContext2D;
  private spent = 0;
  allowance: () => number = () => Infinity;

  constructor(night: N, renderer: THREE.WebGPURenderer | null = null) {
    this.renderer = renderer;
    const t = T.reference('material.map', 'texture', null).sample(T.uv());
    const lit = T.attribute('aLit', 'float'), dusk = T.smoothstep(0.15, 0.6, night);
    const graph = sharedGraphs((mat, width, height) => bare.cutOut(mat, t, width, height).mul(lit).mul(dusk).mul(1.2));
    this.paint = (mat, map) => {
      const { width, height } = (map?.image ?? { width: CW * COLS, height: CH * ROWS }) as { width: number; height: number };
      graph(mat, width, height);
    };
  }

  material(map: THREE.Texture | null) {
    const mat = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.6 });
    this.paint(mat, map);
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    return mat;
  }

  readonly most = Math.round(MOST * CW * CH * 4 * (4 / 3));
  get bytes() { return this.pages.reduce((n, p) => n + textureBytes(p.atlas.texture), 0); }
  get textures(): THREE.Texture[] { return this.pages.map((p) => p.atlas.texture); }

  private page(cells: Cell[], fresh = false): Page | undefined {
    const keys = new Map(cells.map((c) => [c.key, sizeOf(c)]));
    if (!keys.size) return undefined;
    let best: Page | undefined, score = -Infinity, total = 0, fallback: Page | undefined;
    for (const p of this.pages) {
      total += p.room;
      let known = 0;
      const more: number[] = [];
      for (const [k, n] of keys) { if (!p.held.has(k)) more.push(n); if (p.atlas.has(k)) known++; }
      const k = known * 1000 + p.held.size;
      if (!more.length || shelved([...heldSizes(p), ...more], colsFor(p.room)) <= p.room) { if (k > score) { score = k; best = p; } }
      else if (!fallback || p.room - taken(p) > fallback.room - taken(fallback)) fallback = p;
    }
    if (best && !fresh) return best;
    const cols = colsFor(shelved(keys.values())), room = Math.min(LARGEST, Math.max(PAGE, shelved(keys.values(), cols)));
    if (total + room > MOST) {
      this.evictIdle();
      total = this.pages.reduce((a, p) => a + p.room, 0);
      if (fallback && !this.pages.includes(fallback)) fallback = this.pages[0];
    }
    if (total + room > MOST) return fresh ? undefined : fallback ?? this.pages[0];
    const atlas = new CanvasAtlas(this.renderer, { width: CW * cols, height: (CH * room) / cols, anisotropy: 4, name: 'building-signs', pack: (key) => ({ mask: key.startsWith('bare|') ? 3 : 7, gain: 1.2 }) });
    const p: Page = { atlas, mat: this.material(atlas.texture), room, held: new Map(), idle: 0, warming: 0 };
    this.pages.push(p);
    return p;
  }

  private slot(p: Page, c: Cell): AtlasSlot | null {
    const q = c.patch;
    const slot = q ? p.atlas.acquire(q.key, CW, CH * q.tall, (g) => q.paint(g, q.tall)) ?? (q.tall > 1 ? p.atlas.acquire(shortKey(q.key), CW, CH, (g) => q.paint(g, 1)) : null)
      : p.atlas.acquire(c.key, CW, CH, (g) => this.draw(g, c.s, c.text, c.rows, c.px));
    if (slot) { p.held.set(slot.key, (p.held.get(slot.key) ?? 0) + 1); p.idle = 0; }
    return slot;
  }

  private take(cells: Cell[]) {
    const order = cells.map((_, i) => i).sort((a, b) => sizeOf(cells[b]) - sizeOf(cells[a]));
    const fill = (p: Page) => { const got: (AtlasSlot | null)[] = []; for (const i of order) got[i] = this.slot(p, cells[i]); return got; };
    let page = this.page(cells);
    if (!page) return { page, got: cells.map((): AtlasSlot | null => null) };
    let got = fill(page);
    if (got.includes(null) && shelved(new Map(cells.map((c) => [c.key, sizeOf(c)])).values(), colsFor(LARGEST)) <= LARGEST) {
      const own = this.page(cells, true);
      if (own) {
        for (const i of got) if (i) this.free(page, i);
        page = own; got = fill(page);
      }
    }
    return { page, got };
  }

  private free(p: Page, slot: AtlasSlot) {
    p.atlas.release(slot);
    const n = p.held.get(slot.key)! - 1;
    if (n > 0) p.held.set(slot.key, n); else p.held.delete(slot.key);
  }

  private plan(list: SignSpot[]) {
    return list.map((s) => s.bare
      ? bare.patchesOf((this.ruler ??= document.createElement('canvas').getContext('2d')!), s, (px) => this.font(s, px), CW, CH).map((patch): Cell => ({ s, key: patch.key, text: '', rows: 1, px: 0, patch }))
      : this.cells(s).map((c): Cell => ({ s, key: keyOf(s, c.text, c.rows, c.px), ...c })));
  }

  get paced() { return this.spent >= PACE; }

  warm(list: SignSpot[], hurry: () => boolean) {
    const cells = this.plan(list).flat().sort((a, b) => sizeOf(b) - sizeOf(a)), kept: AtlasSlot[] = [], p = this.page(cells);
    if (p) p.warming++;
    let open = !!p;
    const release = () => {
      if (!p || !open) return;
      open = false; p.warming--;
      for (const slot of kept) this.free(p, slot);
    };
    const self = this;
    function* steps() {
      for (const c of cells) {
        if (!open) return;
        if (!p!.atlas.has(c.key)) {
          while (self.paced && !hurry()) { yield; if (!open) return; }
          self.spent++;
        }
        const slot = self.slot(p!, c);
        if (slot) kept.push(slot);
      }
    }
    return { steps: steps(), release };
  }

  private font(s: SignSpot, px: number) { return s.font ? `${FONTS[s.font][0]} ${px}px ${FONTS[s.font][1]}` : `${s.serif ? '600' : '700'} ${px}px ${s.serif ? 'Georgia, "Times New Roman", serif' : '"Helvetica Neue", Arial, sans-serif'}`; }

  private cells(s: SignSpot): { text: string; rows: number; px: number }[] {
    let lines = s.lines;
    const aspect = s.w / s.h;
    if (!lines || lines.length < 2) return tallCells(() => (this.ruler ??= document.createElement('canvas').getContext('2d')!), s.text, aspect, s.serif, s.font === 'script', (px) => this.font(s, px), CH) ?? [{ text: s.text, rows: 1, px: 0 }];
    if (aspect / lines.length > 4) return [{ text: lines.join(' · '), rows: 1, px: 0 }];
    if (aspect < 1) lines = lines.flatMap((l) => {
      const w = l.split(' ');
      if (w.length < 2 || l.length < 12) return [l];
      let k = 1;
      while (k < w.length - 1 && w.slice(0, k + 1).join(' ').length <= l.length / 2 + 2) k++;
      return [w.slice(0, k).join(' '), w.slice(k).join(' ')];
    });
    const n = lines.length, g = (this.ruler ??= document.createElement('canvas').getContext('2d')!), vw = CH * aspect * n;
    g.font = this.font(s, 56);
    const w = Math.max(...lines.map((l) => g.measureText(s.serif ? l.toUpperCase() : l).width)), px = Math.floor(Math.min(56, (56 * vw * 0.92) / Math.max(1, w)));
    return lines.map((text) => ({ text, rows: n, px: Math.max(8, px) }));
  }

  private draw(g: CanvasRenderingContext2D, s: SignSpot, raw: string, rows: number, fixed: number) {
    g.fillStyle = css(s.bg); g.fillRect(0, 0, CW, CH);
    const aspect = (s.w / s.h) * rows, vw = CH * aspect;
    if (fixed < 0) { g.fillStyle = css(s.fg); return drawTall(g, CW, CH, raw, fixed, aspect, (px) => this.font(s, px)); }
    g.translate(CW / 2, CH / 2); g.scale(CW / vw, 1);
    g.fillStyle = css(s.fg); g.textAlign = 'center'; g.textBaseline = 'middle';
    const text = s.serif ? raw.toUpperCase() : raw, font = (px: number) => this.font(s, px);
    let lines = [text], px = fixed || 44;
    g.font = font(px);
    let w = g.measureText(text).width;
    if (!fixed && w > vw * 0.92 && aspect < 5) {
      const words = text.split(' '); let best = 1, bd = Infinity;
      for (let k = 1; k < words.length; k++) { const d = Math.abs(words.slice(0, k).join(' ').length - text.length / 2); if (d < bd) { bd = d; best = k; } }
      if (words.length > 1) { lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]; px = 26; g.font = font(px); w = Math.max(...lines.map((l) => g.measureText(l).width)); }
    }
    if (w > vw * 0.92) { px *= (vw * 0.92) / w; g.font = font(px); }
    lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length - 1) / 2) * px * 1.1 + px * 0.05));
  }

  flush() { for (const p of this.pages) p.atlas.flush(); }

  tick() {
    this.spent = 0;
    let idle = false;
    for (const p of this.pages) if (!p.held.size && !p.warming) { p.idle++; idle = true; }
    if (idle) this.evictIdle(this.bytes > this.allowance() || this.pages.reduce((a, p) => a + p.room, 0) > USUAL);
  }

  evictIdle(all = true) {
    for (let i = this.pages.length - 1; i >= 0; i--) {
      const p = this.pages[i];
      if (p.held.size || p.warming || (!all && p.idle < LINGER)) continue;
      p.atlas.dispose(); p.mat.dispose();
      this.pages.splice(i, 1);
    }
  }

  mesh(list: SignSpot[]) {
    const o = bare.strips(), { pos, nrm, uv, lit, idx } = o, held: AtlasSlot[] = [], strips: Strip[] = [];
    const plan = this.plan(list), { page, got } = this.take(plan.flat());
    let next = 0;
    const ranges = list.map((s, n) => {
      const from = next;
      next += plan[n].length;
      if (s.bare) {
        const start = idx.length, cells = plan[n];
        let k = 0;
        const first = held.length, patches = cells.map((c) => c.patch!), rows: bare.Patch[] = [];
        bare.addBare(o, s, patches, (q) => {
          const i = got[from + k++];
          if (!i) return null;
          held.push(i); rows.push(q);
          return (inset) => i.uv(inset);
        });
        strips.push(...bareStrips(idx, start, s.w, s.h / cells.length, held.slice(first), rows));
        return start;
      }
      const start = idx.length, cells = plan[n], edge = cells.length > 1 ? Math.min(0.08, s.h * 0.1) : 0, H = (s.h - 2 * edge) / cells.length;
      cells.forEach((cell, k) => {
        const i = got[from + k];
        if (!i) return;
        held.push(i);
        const [u0, v0, u1, v1] = i.uv(1);
        const tx = s.nz * s.w / 2, tz = -s.nx * s.w / 2, h = H / 2, y = s.p[1] + s.h / 2 - edge - H * (k + 0.5), b = pos.length / 3;
        for (const [a, c, u, v] of cell.px < 0 ? turned(u0, v0, u1, v1) : [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) {
          pos.push(s.p[0] + tx * a, y + h * c, s.p[2] + tz * a); nrm.push(s.nx, 0, s.nz); uv.push(u, v); lit.push(s.lit ? 1 : 0.12);
        }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        strips.push({ v: b, w: cell.px < 0 ? H : s.w, h: cell.px < 0 ? s.w : H, draw: (g) => this.draw(g, cell.s, cell.text, cell.rows, cell.px) });
      });
      return start;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 1));
    bare.finish(o, g);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const mesh = new THREE.Mesh(g, page?.mat ?? (this.blank ??= this.material(null)));
    mesh.receiveShadow = true;
    if (!held.length) mesh.visible = false;
    return { mesh, ranges, strips, total: idx.length, release: () => { for (const i of held.splice(0)) this.free(page!, i); } };
  }
}
