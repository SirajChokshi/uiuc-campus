import type * as THREE from 'three/webgpu';
import type { BuildingShell, Cladding, ShellGlazing, ShellWindows } from './api.ts';
import { glazingOf } from './glazing.ts';
import { isBrick, isStone, SURF as S } from './mesh.ts';
import type { Slice } from './scene.ts';
import { MODE, TRIM } from './style.ts';
import { isChosen } from './realism/fvl/save-tex/finish-tag.ts';
import { isClad, unlift } from './realism/fvl/save-tex/clad-tag.ts';

const ROW = 32;
const SKIN = 256, PANE = 512, CAPPED = 2048;

function claddingOf(s: number): Cladding {
  if (isBrick(s)) return 'brick';
  if (isStone(s) || s === S.dressed) return 'stone';
  switch (s) {
    case S.concrete: case S.block: case S.block_split: case S.concrete_board: case S.concrete_precast: return 'concrete';
    case S.stucco: return 'render';
    case S.siding: case S.wood: case S.shingle_wood: case S.stucco_timber: case S.wood_slat: return 'boards';
    case S.panel: case S.panel_composite: case S.metal_corrugated: case S.panel_ribbed: return 'panels';
    case S.plain: return 'trim';
    default: return 'none';
  }
}

export class Shells {
  private rows: Float32Array;
  private like: Map<number, number>;
  private owners = new WeakMap<THREE.BufferAttribute, THREE.BufferGeometry | null>();
  private cache = new WeakMap<Slice, BuildingShell>();
  private wins: (ShellWindows | null | undefined)[] = [];

  forget(id: number) { this.wins[id] = undefined; this.glass[id] = undefined; }
  private glass: (ShellGlazing | null | undefined)[] = [];
  vary(s: number, like: number) { this.like.set(s, like); this.clad.length = 0; }
  private clad: Cladding[] = [];

  constructor(rows: Float32Array, like: Map<number, number>) {
    this.rows = rows; this.like = like;
  }

  private geometry(scene: THREE.Object3D, s: Slice) {
    const g = this.owners.get(s.attr);
    if (g !== undefined) return g;
    for (const group of scene.children) {
      if (!group.name.startsWith('buildings:')) continue;
      for (const o of group.children) { const q = (o as THREE.Mesh).geometry; if (q?.index) this.owners.set(q.index, q); }
    }
    const found = this.owners.get(s.attr) ?? null;
    this.owners.set(s.attr, found);
    return found;
  }

  find(scene: THREE.Object3D, slices: Set<Slice> | undefined): BuildingShell | undefined {
    if (!slices) return undefined;
    for (const s of slices) {
      if (s.saved || (s.kept ?? s.end) <= s.start) continue;
      const g = this.geometry(scene, s), pos = g?.attributes.position as THREE.InterleavedBufferAttribute | undefined;
      if (!g || !pos?.isInterleavedBufferAttribute || !g.attributes.aFace || pos.data.stride !== 10) continue;
      let shell = this.cache.get(s);
      if (shell) return shell;
      const lanes = pos.data, tint = g.attributes.aTint as THREE.BufferAttribute;
      const signs: BuildingShell['signs'] = [];
      for (const o of slices) {
        if (o === s || o.saved || (o.kept ?? o.end) <= o.start) continue;
        const q = this.geometry(scene, o);
        if (q && !q.attributes.aFace) signs.push({ vertices: q.attributes.position.array, index: o.attr.array, start: o.start, end: o.kept ?? o.end });
      }
      shell = {
        get vertices() { return lanes.array as Float32Array; }, stride: 10, index: s.attr.array, start: s.start, end: s.kept ?? s.end, signs,
        shown: () => !s.saved && slices.has(s),
        cladding: (v) => { const k = tint.array[v * 4 + 3]; return (this.clad[k] ??= claddingOf(isBrick(k) ? k : this.like.get(k) ?? k)); },
        glazing: (v) => { const id = Math.round(unlift(lanes.array[v * 10 + 9])); return id <= 0 ? null : (this.glass[id] !== undefined ? this.glass[id]! : (this.glass[id] = glazingOf(this.rows, id))); },
        windows: (v) => { const id = Math.round(unlift(lanes.array[v * 10 + 9])); return id === 0 || isChosen(id) || isClad(id) ? undefined : id < 0 ? null : (this.wins[id] !== undefined ? this.wins[id] : (this.wins[id] = this.read(id))); },
      };
      this.cache.set(s, shell);
      return shell;
    }
    return undefined;
  }

  private read(id: number): ShellWindows | null {
    const d = this.rows, o = id * ROW;
    if (o + ROW > d.length) return null;
    const floorH = d[o], width = d[o + 1], height = d[o + 2], sill = d[o + 3], mode = Math.round(d[o + 4]), bits = Math.round(d[o + 11]), band = d[o + 19], lift = d[o + 27];
    if (!(floorH > 0.5) || bits & (PANE | CAPPED)) return null;
    const cont = (mode === MODE.ribbon || mode === MODE.curtain) && lift > -1.5;
    const w: ShellWindows = { floorH, width, height, sill, side: 0.06, below: 0.06, above: 0.06, continuous: cont, glazed: false, garage: mode === MODE.parking, band };
    if (bits & SKIN) { w.side += band; w.below += band; w.above += band; if (bits & TRIM.lintel) w.above = Math.max(w.above, 0.36 + band); }
    if (mode === MODE.store || lift > 0.01 || height > floorH - 0.1 || (mode === MODE.curtain && lift > -0.5 && !(bits & TRIM.spandrel))) w.glazed = true;
    if (bits & TRIM.surround) { const m = mode === MODE.punched ? 0.11 : 0.2; w.side += m; w.below += m; w.above += m; }
    if (bits & TRIM.shutters) w.side += 0.62;
    if (bits & TRIM.sill) { w.below = Math.max(w.below, bits & SKIN ? 0.18 : 0.16); w.side = Math.max(w.side, 0.12); }
    if (bits & TRIM.lintel) { w.above = Math.max(w.above, 0.3); w.side = Math.max(w.side, 0.16); }
    if (bits & TRIM.keystone) w.above = Math.max(w.above, 0.36);
    if (bits & TRIM.spandrel) w.above = w.below = floorH;
    return w;
  }
}
