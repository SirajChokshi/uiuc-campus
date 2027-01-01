import { Box3, BufferAttribute, Vector3, type InterleavedBuffer, type InterleavedBufferAttribute, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import type { Later } from '../../drive-load/away.ts';
import { measureAll, type Measured, type Spans } from '../../drive-load/spans.ts';
import { RIG, type P3, type Rig } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import type { PartName, Window } from '../api.ts';

export const SURFACES = ['paint', 'plastic', 'chrome', 'rubber', 'lamp_lens', 'glass', 'cabin'] as const;
export type SurfaceClass = (typeof SURFACES)[number];
export type PaneId = Window | 'quarterL' | 'quarterR' | 'roof';
export type PieceId = PartName | PaneId;

export interface Span { part: number; start: number; count: number }
export interface Piece { spans: Span[]; bounds: Box3 }

export interface AuthoredPart extends Piece {
  name: PartName;
  node: string;
  pivot: P3;
  axis: P3; open: number;
  slide?: P3;
  separable: boolean;
  parent: PartName | null;
  behind: Span[];
}
export interface AuthoredPane extends Piece { name: PaneId; node: string;   on: PartName | null }
export interface AuthoredLamp {
  name: string;
  kind: string;
  lit: Piece | null; housing: Piece | null; lens: Piece | null;
  on: PartName | null;
}

export interface Authored {
  parts: Partial<Record<PartName, AuthoredPart>>;
  panes: Partial<Record<PaneId, AuthoredPane>>;
  lamps: Record<string, AuthoredLamp>;
  surface: Uint8Array[];
  engine: P3 | null;
}

export interface Run {
  end: number;
  chain: PieceId[];
  under: PartName[] | null;
}
type Index = Uint16Array | Uint32Array;
export interface Level {
  a: Authored; parts: Part[]; runs: Run[][]; at: Map<object, number>;
  hidden: (Index | null)[];
  unseen: Part[];
}

export const levels = new WeakMap<object, Level>();
export const bufferOf = (p: Part): InterleavedBuffer | undefined => (p.geo.attributes?.position as InterleavedBufferAttribute | undefined)?.data;

const PART_OF: Record<string, PartName> = {
  hood: 'hood', trunk: 'trunk', tailgate: 'trunk', bumper_f: 'bumperF', bumper_r: 'bumperR', mirror_l: 'mirrorL', mirror_r: 'mirrorR',
  door_fl: 'doorFL', door_fr: 'doorFR', door_rl: 'doorRL', door_rr: 'doorRR',
};
const PANE_OF: Record<string, PaneId> = {
  glass_front: 'front', glass_rear: 'rear', glass_door_fl: 'fl', glass_door_fr: 'fr', glass_door_rl: 'rl', glass_door_rr: 'rr',
  glass_quarter_l: 'quarterL', glass_quarter_r: 'quarterR', glass_roof: 'roof',
};
const UNDER: Record<string, string[]> = {
  engine_bay: ['hood'], trunk_bay: ['trunk', 'tailgate'], crash_beam_f: ['bumper_f'], crash_beam_r: ['bumper_r'],
  hood_under: ['hood'], trunk_under: ['trunk'], tailgate_under: ['tailgate'],
};
const OPEN: Partial<Record<PartName, number>> = { hood: 1, trunk: -1.1, bumperF: 0.25, bumperR: -0.25, mirrorL: 1, mirrorR: -1 };
const LAMP = /^(light|housing|lens)_(.+)$/, LID = /_(lid|hood|trunk|tailgate|bumper_[fr]|mirror_[lr])$/;
const ROLE = { light: 'lit', housing: 'housing', lens: 'lens' } as const;

type Dict = Record<string, any>;
const dict = (o: unknown): Dict => (o && typeof o === 'object' ? (o as Dict) : {});
const own = <T>(t: Record<string, T>, k: string): T | undefined => (Object.hasOwn(t, k) ? t[k] : undefined);
const isP3 = (a: unknown): a is P3 => Array.isArray(a) && a.length === 3 && a.every((n) => Number.isFinite(n));
const p3 = (a: unknown): P3 | null => { const q = isP3(a) ? a : dict(a).position; return isP3(q) ? [q[0], q[1], q[2]] : null; };
const classOf = (c: unknown) => (SURFACES as readonly unknown[]).indexOf(c);
const piece = (): Piece => ({ spans: [], bounds: new Box3() });

function guess(m: MeshStandardMaterial, lit: boolean) {
  const n = m.name ?? '';
  const c: SurfaceClass = n.startsWith('paint') ? 'paint' : lit || n.startsWith('emissive_') ? 'lamp_lens' : m.transparent ? 'glass'
    : /interior|cabin|seat|dash|upholst/i.test(n) ? 'cabin' : /rubber|tyre|tire/.test(n) ? 'rubber' : /chrome/.test(n) || m.metalness > 0.6 ? 'chrome' : 'plastic';
  return classOf(c);
}

interface Group { verts: number }
interface Aside { node: Object3D; parent: Object3D }

const noted = new WeakMap<Object3D, Aside[]>();
export function noting<G extends { scene: Object3D } | null, A extends unknown[], S extends { gltf(...a: A): Promise<G> }>(src: S): S {
  const gltf = async (...a: A) => {
    const g = await src.gltf(...a);
    if (g && !noted.has(g.scene)) {
      const found: Aside[] = [];
      const walk = (o: Object3D) => { for (const c of o.children) if (c.userData?.hidden === true) found.push({ node: c, parent: o }); else walk(c); };
      walk(g.scene);
      noted.set(g.scene, found);
    }
    return g;
  };
  return Object.assign(Object.create(src) as S, { gltf });
}

export class Notes {
  private scene: Object3D; private x: Dict; private rigs: Map<string, Rig>;
  private groups: Group[] = [];
  private seen: { mesh: Mesh; span: Span }[] = [];
  private lent: Aside[];
  constructor(scene: Object3D, x: Dict, rigs: Map<string, Rig>) {
    this.scene = scene; this.x = x; this.rigs = rigs;
    this.lent = (noted.get(scene) ?? []).filter((h) => !h.node.parent);
    for (const h of this.lent) h.parent.add(h.node);
  }

  add(mesh: Mesh, g: Group) {
    let part = this.groups.indexOf(g);
    if (part < 0) part = this.groups.push(g) - 1;
    this.seen.push({ mesh, span: { part, start: g.verts, count: mesh.geometry.attributes.position.count } });
  }

  done(parts: Part[]) {
    const L = this.later();
    const groups = parts.map((p) => ({ buf: bufferOf(p)!.array as Float32Array, idx: p.geo.index!.array as Index }));
    const m = measureAll(groups, L.spans);
    groups.forEach((g, k) => { if (m.hidden[k]) parts[k].geo.setIndex(new BufferAttribute(g.idx, 1)); });
    L.finish(parts, m);
  }

  later(): Later {
    try { return this.read(); } finally { for (const h of this.lent) h.node.removeFromParent(); }
  }

  private read(): Later {
    const { scene, x } = this, said = dict(x.parts), doors = dict(x.doors), pivots = dict(x.pivots), attached = dict(x.attached), classes = dict(x.surface_classes);
    const nodes = new Map<string, Object3D>();
    scene.traverse((o) => { if (o !== scene && !nodes.has(o.name)) nodes.set(o.name, o); });
    const where = (o: Object3D) => o.getWorldPosition(new Vector3()).toArray() as P3;
    const info = (n: string): Dict => dict(own(said, n) ?? nodes.get(n)?.userData.part);
    const partAt = (n: unknown) => (typeof n === 'string' && nodes.has(n) ? own(PART_OF, n) : undefined);

    const up = new Map<string, string>();
    const above = (n: string | undefined) => { const c: string[] = []; for (let q = n; q; q = up.get(q)) c.push(q); return c; };
    for (const n of Object.keys(PART_OF)) {
      const o = nodes.get(n);
      if (!o) continue;
      let p = typeof info(n).parent === 'string' && partAt(info(n).parent) ? (info(n).parent as string) : undefined;
      for (let a = o.parent; !p && a && a !== scene; a = a.parent) if (partAt(a.name)) p = a.name;
      if (p && p !== n && !above(p).includes(n)) up.set(n, p);
    }
    const chainOf = (n: string) => above(n).map((q) => PART_OF[q]);

    const under = new Map<string, PartName[]>();
    const cover = (h: unknown, n: string) => { if (typeof h === 'string' && partAt(n)) { const l = under.get(h) ?? []; if (!l.includes(PART_OF[n])) l.push(PART_OF[n]); under.set(h, l); } };
    for (const n of Object.keys(PART_OF)) { const b = info(n).behind; if (Array.isArray(b)) for (const h of b) cover(h, n); }
    for (const [h, l] of Object.entries(UNDER)) if (!under.has(h) && nodes.has(h)) for (const n of l) cover(h, n);

    const a: Authored = { parts: {}, panes: {}, lamps: {}, surface: this.groups.map((g) => new Uint8Array(g.verts)), engine: null };
    const runs: Run[][] = this.groups.map(() => []);
    const into: Piece[][][] = this.groups.map(() => []);

    const partFor = (n: string) => {
      const name = PART_OF[n], had = a.parts[name];
      if (had) return had;
      const o = nodes.get(n)!, door = n.startsWith('door_'), d = door ? { ...dict(doors[n]), ...info(n) } : info(n), rig = this.rigs.get(n);
      const pivot = p3(d.pivot) ?? p3(pivots[n]) ?? where(o), side = n.endsWith('l') ? -1 : 1;
      let axis = new Vector3(...(p3(d.axis) ?? (name === 'hood' || name === 'trunk' ? [1, 0, 0] : [0, 1, 0])));
      if (axis.lengthSq() < 1e-6) axis = new Vector3(0, 1, 0);
      axis.normalize();
      let open = Number.isFinite(d.open_rad) ? (d.open_rad as number) : door ? 1.1 : OPEN[name] ?? 0;
      let slide: P3 | undefined;
      if (door) {
        const s = p3(d.slide);
        if (s && Math.abs(s[2]) > 0.1) { slide = s; open = 0; }
        else if (Math.abs(axis.y) > 0.99) { axis.set(0, 1, 0); open = rig?.[3] === RIG.door ? rig[1] : side * Math.min(1.4, Math.abs(open)); }
      }
      const p = up.get(n);
      return (a.parts[name] = { ...piece(), name, node: n, pivot, axis: axis.toArray() as P3, open, ...(slide && { slide }), separable: d.separable !== false, parent: p ? PART_OF[p] : null, behind: [] });
    };

    for (const { mesh, span } of this.seen) {
      let carrier: string | undefined, pane: string | undefined, lamp: RegExpExecArray | undefined, hidden: PartName[] | null = null, flagged = false;
      for (let o: Object3D | null = mesh; o && o !== scene; o = o.parent) {
        const n = o.name;
        if (!hidden) hidden = under.get(n) ?? null;
        flagged ||= o.userData.hidden === true;
        if (!carrier) carrier = partAt(n) ? n : partAt(own(attached, n)) ? attached[n] : undefined;
        if (!pane && own(PANE_OF, n)) pane = n;
        const l = LAMP.exec(n);
        if (l && (!lamp || lamp[1] === l[1])) lamp = l;
      }
      const on = carrier ? chainOf(carrier) : [];
      if (!flagged) hidden = null;
      else hidden ??= lamp ? [] : on.slice(0, 1);

      const m = mesh.material as MeshStandardMaterial, lit = lamp?.[1] === 'light';
      let c = classOf(m.userData?.surface_class);
      if (c < 0) c = classOf(own(classes, m.name));
      if (c < 0) c = guess(m, lit);
      const S = a.surface[span.part], per = mesh.geometry.attributes._surface_class;
      S.fill(c, span.start, span.start + span.count);
      if (per) for (let i = 0; i < span.count; i++) { const k = Math.round(per.getX(i)); if (k >= 0 && k < SURFACES.length) S[span.start + i] = k; }

      const chain: PieceId[] = pane && !hidden ? [PANE_OF[pane], ...on] : on;
      runs[span.part].push({ end: span.start + span.count, chain, under: hidden });
      const takes: Piece[] = [];
      into[span.part].push(takes);

      if (hidden) for (const n of Object.keys(PART_OF)) if (partAt(n) && hidden.includes(PART_OF[n])) partFor(n).behind.push(span);
      if (hidden && !lamp) continue;
      const put = (q: Piece) => { q.spans.push(span); takes.push(q); };
      if (!hidden) for (const q of above(carrier)) put(partFor(q));
      if (pane && !hidden) { const name = PANE_OF[pane]; put((a.panes[name] ??= { ...piece(), name, node: pane, on: on[0] ?? null })); }
      if (lamp) {
        const name = lamp[2], L = (a.lamps[name] ??= { name, kind: name.replace(LID, ''), lit: null, housing: null, lens: null, on: on[0] ?? null });
        put((L[ROLE[lamp[1] as keyof typeof ROLE]] ??= piece()));
      }
    }
    for (const k of Object.keys(a.parts) as PartName[]) if (!a.parts[k]!.spans.length) delete a.parts[k];
    const e = nodes.get('anchor_engine');
    a.engine = e ? where(e) : p3(dict(x.anchors).anchor_engine);
    const spans: Spans[] = runs.map((rs) => ({ ends: rs.map((r) => r.end), off: rs.map((r) => !!r.under) }));
    return { spans, finish: (parts, { boxes, hidden }) => {
      const box = new Box3();
      let o = 0;
      for (const g of into) for (const takes of g) {
        if (takes.length) {
          box.min.set(boxes[o], boxes[o + 1], boxes[o + 2]); box.max.set(boxes[o + 3], boxes[o + 4], boxes[o + 5]);
          for (const q of takes) q.bounds.union(box);
        }
        o += 6;
      }
      const whole = [...parts], unseen = whole.filter((p, k) => hidden[k] && !p.geo.index!.count);
      if (unseen.length) parts.splice(0, parts.length, ...whole.filter((p) => !unseen.includes(p)));
      if (!Object.keys(a.parts).length && !Object.keys(a.panes).length) return;
      const at = new Map<object, number>();
      whole.forEach((p, i) => at.set(bufferOf(p)!, i));
      const level: Level = { a, parts, runs, at, hidden, unseen };
      for (const b of at.keys()) levels.set(b, level);
    } };
  }
}

export const notesFor = (x: Dict, scene: Object3D, rigs: Map<string, Rig>) => (x.damage_spec ? new Notes(scene, x, rigs) : undefined);
