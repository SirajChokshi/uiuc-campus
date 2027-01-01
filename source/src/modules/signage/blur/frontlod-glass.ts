import * as THREE from 'three/webgpu';
import type { InsetCut } from '../../../core/insets.ts';
import type { ChunkBuild } from '../build.ts';
import type { Fixture, Spot } from '../fixtures.ts';
import { cutSoup } from '../inset.ts';
import type { TurnedPane } from '../kit/authored.ts';
import { bake } from '../kit/model.ts';
import { sliceX, sliceY, slid } from '../kit/spec.ts';
import { Soup } from '../mesh.ts';
import { hashStr, linear, type RGB } from '../util.ts';
import { cutGlass, opening, stacked, type Glazed } from './frontlod-glass-cut.ts';
import { GLASS_MAPS, mapFor, named, onLevel, problems, type GlassRule } from './frontlod-glass-rules.ts';

type Piece = { m: THREE.Mesh; at: THREE.Matrix4 };
type Encoder = Pick<ChunkBuild, 'win' | 'pane'>;
interface Drawn { parts: object; list: Spot[] }

const LIGHT = 0.9, WARM = '#ffe6c6';
const LIFT = 0.004;
const CELL = 128;

const held = new WeakMap<object, Glazed[]>();
const views = new WeakMap<object, GlassView>();
const told = new Set<string>();
const tell = (s: string) => { if (!told.has(s)) { told.add(s); console.warn(`storefront glass: ${s}`); } };

function under(o: THREE.Object3D, r: GlassRule) {
  if (r.node === undefined) return true;
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n.name && named(r.node, n.name)) return true;
  return false;
}

export function takeGlass(f: Fixture, level: number, byMat: Map<THREE.Material, Piece[]>): Glazed[] {
  const out: Glazed[] = [], maps = GLASS_MAPS.get(f.id);
  if (!maps) return out;
  const bad = problems(maps);
  if (bad.length) { tell(`${f.id}: ${bad[0]}`); return out; }
  const map = mapFor(f.entry, maps);
  if (!map) { tell(`${f.id} changed since its mapping was made; left as modelled`); return out; }
  const rules = map.rules.filter((r) => onLevel(r, f.entry, level)).map((rule) => {
    const faces = rule.faces ? ((f.kit?.glass ?? []) as TurnedPane[]).map((p) => opening(p, rule)) : [];
    const opens = rule.faces || rule.panes ? [...faces, ...(rule.panes ?? []).map((p) => opening(p, rule, f.pivot))] : undefined;
    return { rule, opens, keeps: (rule.keep ?? []).map((p) => opening(p, { ...rule, inset: 0 }, f.pivot)), hit: false };
  });
  if (!rules.length) return out;
  for (const [key, list] of byMat) {
    const left: Piece[] = [];
    for (const q of list) {
      const src = q.m.material as THREE.Material, mine = rules.filter((r) => (named(r.rule.material, src.name ?? '') || named(r.rule.material, key.name ?? '')) && under(q.m, r.rule));
      let rest: THREE.BufferGeometry | null | undefined;
      if (mine.length) {
        const g = bake(q.m, q.at), two = src.side === THREE.DoubleSide;
        let now: THREE.BufferGeometry | null = g;
        for (const r of mine) {
          if (!now) break;
          const c = cutGlass(now, [r], two, out);
          if (c !== undefined) { r.hit = true; now = c; rest = c; }
        }
      }
      if (rest === undefined) left.push(q);
      else if (rest) {
        rest.userData.shared = true;
        const m = new THREE.Mesh(rest, src);
        m.name = q.m.name;
        left.push({ m, at: new THREE.Matrix4() });
      }
    }
    if (left.length) byMat.set(key, left); else byMat.delete(key);
  }
  for (const r of rules) if (!r.hit && !map.follow) tell(`${f.id} level ${level}: rule ${map.rules.indexOf(r.rule)} matched no faces`);
  return out.flatMap(stacked);
}

function roomsOf(list: Glazed[], whole: boolean) {
  const span = list.map(({ open: o }) => { const p = o.plane, u = p.ox * p.rx + p.oz * p.rz; return [u + o.u0, p.oy + o.v0, u + o.u1, p.oy + o.v1]; });
  return span.map(([l, lo, r, hi], i) => {
    const p = list[i].open.plane;
    let a = lo, b = hi, c0 = l, c1 = r;
    span.forEach(([x0, c, x1, d], j) => {
      const q = list[j].open.plane;
      if (p.nx * q.nx + p.nz * q.nz > 0.9 && Math.abs(c - lo) < 2.5 && Math.max(b, d) - Math.min(a, c) < 4.5) { a = Math.min(a, c); b = Math.max(b, d); c0 = Math.min(c0, x0); c1 = Math.max(c1, x1); }
    });
    const floor = whole && a < 2.5 ? Math.min(0, a) : a - (whole ? 0.6 : 0.5);
    return [c0, floor, c1, Math.max(b + 0.25, floor + 3.2)];
  });
}

function pcg(n: number) {
  const st = (Math.imul(n >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul(((st >>> ((st >>> 28) + 4)) ^ st) >>> 0, 277803737) >>> 0;
  return (((w >>> 22) ^ w) >>> 0) / 2 ** 32;
}

export function darkBays(slot: number, off: number, cells: number[][]) {
  const shop = slot + Math.floor(off + 0.5) * 7;
  let dark = 0;
  for (const [x, y, w, bars] of cells) {
    const first = shop * 5 + Math.floor((x + 8) * 3) + Math.floor((y + 8) * 3) * 131, n = bars > 1 ? bars : Math.max(Math.floor(w / 1.4 + 0.5), 1);
    for (let i = 0; i < n; i++) if (pcg(first + i * 17 + 811) < 0.22) dark++;
  }
  return dark;
}

function write(s: Soup, enc: Encoder, list: Glazed[], spot: Spot) {
  const f = spot.fx, M = f.kit ?? f.board, [sx, sy, sz] = spot.scale, co = Math.cos(spot.yaw), si = Math.sin(spot.yaw);
  const X = (x: number) => sliceX(M, x, sx), Y = (y: number) => (M?.border ? slid(M, sy, sliceY(M, y, sy), spot.slide) : y * sy);
  const rooms = roomsOf(list, !f.kit || f.kit.type === 'storefront'), slot = spot.owner >= 0 ? spot.owner + 1 : 0;
  const laid = list.flatMap(({ open: o, pos }, i) => {
    const p = o.plane, k = Math.hypot(p.rx * sx, p.rz * sz), along = p.ox * p.rx + p.oz * p.rz;
    const run = (u: number) => (Math.abs(p.rz) < 1e-6 ? X(u * p.rx) * p.rx : u * k);
    const u0 = run(along + o.u0), u1 = run(along + o.u1), v0 = Y(p.oy + o.v0), v1 = Y(p.oy + o.v1);
    if (u1 - u0 < 1e-3 || v1 - v0 < 1e-3) return [];
    const r = rooms[i], room = [run(r[0]) - 0.3, Y(r[1]), run(r[2]) + 0.3, Y(r[3])];
    return [{ o, pos, run, u0, u1, v0, v1, room, bars: Math.max(1, Math.round(o.bars)) }];
  });
  const w = enc.win;
  (enc as unknown as { slot: number }).slot = slot;
  const encode = (q: (typeof laid)[number], seed: number) => {
    w.pos.length = w.nrm.length = w.uv.length = w.idx.length = 0;
    for (const a of w.extra.values()) a.data.length = 0;
    enc.pane(q.u0, q.v0, q.u1, q.v1, 0, q.room, [0, 0, 1, 1], linear(q.o.rule.tint ?? WARM) as RGB, [LIGHT * (q.o.rule.glow ?? 1), 0.19], 2.6, seed, undefined, q.bars);
  };
  const cells = laid.map((q) => { encode(q, 0); const c = w.extra.get('cell')?.data ?? [0, 0, 1, 1]; return [c[0], c[1], c[2] - c[0], q.bars]; });
  let seed = hashStr(`${spot.owner}`), fewest = Infinity;
  for (let t = 0, k = (seed >>> 5) % 97; t < 24 && fewest > 0; t++) {
    const off = (k + t * 7) % 97, d = darkBays(slot, off, cells);
    if (d < fewest) { fewest = d; seed = (off << 5) | ((seed >>> 9) % 5) << 9; }
  }
  for (const q of laid) {
    const { o, pos, run, u0, u1, v0, v1 } = q, p = o.plane;
    encode(q, seed);
    const ku = (w.uv[4] - w.uv[0]) / (u1 - u0), kv = (w.uv[5] - w.uv[1]) / (v1 - v0);
    let nx = p.nx / sx, nz = p.nz / sz;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const wx = nx * co + nz * si, wz = -nx * si + nz * co;
    const order = sx * sy * sz < 0 ? [0, 6, 3] : [0, 3, 6];
    for (let j = 0; j < pos.length; j += 9) for (const c of order) {
      const x = pos[j + c], y = pos[j + c + 1], z = pos[j + c + 2], lx = X(x), lz = z * sz;
      s.idx.push(s.count);
      s.pos.push(spot.x + lx * co + lz * si + wx * LIFT, spot.y + Y(y), spot.z - lx * si + lz * co + wz * LIFT);
      s.nrm.push(wx, 0, wz);
      s.uv.push(w.uv[0] + (run(x * p.rx + z * p.rz) - u0) * ku, w.uv[1] + (Y(y) - v0) * kv);
      for (const [name, a] of w.extra) { const d = s.extra.get(name)!.data; for (let e = 0; e < a.size; e++) d.push(a.data[e]); }
    }
  }
}

interface Cell { key: object[]; mesh?: THREE.Mesh }

export class GlassView {
  readonly group = new THREE.Group();
  private mat: THREE.Material;
  private enc: Encoder;
  private cuts: readonly InsetCut[];
  private cells = new Map<string, Cell>();
  private any = false;

  constructor(parent: THREE.Object3D, mat: THREE.Material, enc: Encoder, cuts: readonly InsetCut[] = []) {
    this.mat = mat; this.enc = enc; this.cuts = cuts;
    this.group.name = 'signage-reglazed';
    parent.add(this.group);
  }

  take(f: Fixture, level: number, byMat: Map<THREE.Material, Piece[]>, parts: object) {
    if (!GLASS_MAPS.has(f.id)) return;
    const g = takeGlass(f, level, byMat);
    if (g.length) { held.set(parts, g); this.any = true; }
  }

  show(models: readonly Drawn[]) {
    if (!this.any) return;
    const want = new Map<string, { g: Glazed[]; s: Spot }[]>();
    for (const m of models) {
      const g = m.list.length ? held.get(m.parts) : undefined;
      if (g) for (const s of m.list) {
        const id = `${Math.floor(s.x / CELL)},${Math.floor(s.z / CELL)}`, l = want.get(id);
        if (l) l.push({ g, s }); else want.set(id, [{ g, s }]);
      }
    }
    for (const [id, c] of this.cells) if (!want.has(id)) { this.clear(c); this.cells.delete(id); }
    for (const [id, l] of want) {
      const key = l.flatMap((q) => [q.g, q.s]), c = this.cells.get(id);
      if (c && c.key.length === key.length && c.key.every((k, i) => k === key[i])) continue;
      if (c) this.clear(c);
      const next: Cell = { key };
      this.cells.set(id, next);
      const s = new Soup(Object.fromEntries([...this.enc.win.extra].map(([n, a]) => [n, a.size])));
      for (const q of l) write(s, this.enc, q.g, q.s);
      let geo = s.build();
      if (geo && this.cuts.length) geo = cutSoup(geo, this.cuts);
      if (!geo) continue;
      const mesh = (next.mesh = new THREE.Mesh(geo, this.mat));
      mesh.name = 'signage-reglazed-windows'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
  }

  private clear(c: Cell) { if (c.mesh) { c.mesh.removeFromParent(); c.mesh.geometry.dispose(); } }
}

export function reglaze(models: { group: THREE.Object3D } | undefined, mat: THREE.Material, enc: () => Encoder, cuts?: readonly InsetCut[]) {
  if (models && GLASS_MAPS.size) views.set(models, new GlassView(models.group, mat, enc(), cuts));
}
export const cutViews = (models: object, f: Fixture, level: number, byMat: Map<THREE.Material, Piece[]>, parts: object) => views.get(models)?.take(f, level, byMat, parts);
export const showViews = (models: object, drawn: readonly Drawn[]) => views.get(models)?.show(drawn);
