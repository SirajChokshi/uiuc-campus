

type XZ = [number, number];
export interface V3 { x: number; y: number; z: number }
export interface Axes { x: number; y: number; z: number; nx: number; nz: number }
export interface Box { s0: number; s1: number; y0: number; y1: number }
export interface Region extends Box { a0: number; a1: number }
export interface Pane extends Box { a: number; clear: boolean; bars: number; must?: boolean }
export interface Hole extends Box { front: number; back: number; cut: number; glass: number; door: boolean; parts?: (Box & { bars: number })[];   shape?: (Box & { bars: number })[] }
export interface Side { at: XZ; y: number; yaw: number; width?: number; ways?: XZ[]; id?: string; kind?: string; guessed?: boolean; rec?: XZ; rough?: boolean }
export interface Facts { along: number; through: number; rise: number; turn: number; width?: number; span?: number; kind?: string; authored?: boolean; sealed?: boolean; shifted?: boolean }
export interface Survey { street: XZ; outside: Side; inside: Side; source: 'model' | 'storefront' | 'shell' | 'record'; facts: Facts }
export interface Fit { door: Hole; inner: number; way: Box; windows: Hole[]; filled: number; seen: boolean; leaved: boolean; shut: boolean; pair: boolean; hinge: number; color: string;
  room?: Region }
export interface Leaf {
  at: V3; width: number; height: number; thickness: number; reach: number; floor: number; top: number; nx: number; nz: number;
  kind: 'swing' | 'slide'; swing: 'in' | 'out' | 'both'; source: 'node' | 'merged' | 'carved'; blocked: number;
  leaves: { hinge: V3; width: number; ux: number; uz: number;   turnOut?: number }[];
}
export interface Patch { axes: Axes; region: Region; panes: Pane[];   geo?: number }

export interface BakedDoor extends Patch {
  from?: V3;
  how: 'walk' | 'lead'; width: number; height: number;
  out: V3; in: V3;
  refused?: string;
  modelled: boolean;
  peeked?: boolean;
  drawn?: { s: number; a: number; width: number };
  facade?: Box & { a: number };
  fronts?: Patch[];
  fit?: Fit;
  engine?: { face: number; live: number | null; was: Hole };
  others?: { axes: Axes; hole: Hole }[];
  leaf?: Leaf;
  noLeaf?: string;
  clear?: { center: V3; half: V3; nx: number; nz: number; declared: boolean };
  node?: Region;
  wall?: number;
  ground?: number;
}
export interface BakedExit { id: string; street?: XZ; survey?: Survey; also?: Survey[]; verdict?: { how: 'direct' | 'guided' | 'loader'; why: string[] }; refused?: string; row?: number[]; doors: BakedDoor[] }
export interface PeekSite { level: number; large: boolean; hero: string; look?: Record<string, unknown>; windows: { c: [number, number, number]; n: XZ; hw: number; hh: number; depth: number }[] }
export interface BakedBuilding {
  id: string; name: string; shells: string[]; models: string[]; landmark?: string; behind?: string | true;
  keys: string[]; missing?: string[];
  colliders: { ids: string[]; fronts: string[] };
  peek?: PeekSite[];
  exits: BakedExit[];
  block?: [number, number];
}
type Raw = Record<string, any>;
export interface Model { id: string; origin?: number[]; buildings?: string[]; landmark?: string; inset?: string; doors?: Raw[]; absent?: boolean; rawOrigin?: number[]; rawDoors?: Raw[] }
export interface Host {
  id: string; hero?: string; landmark?: string; generated: boolean;
  fronts: { id: string; name?: string; brand?: string; mode: string; door: XZ; y: number; yaw: number; width: number; center: XZ; drawn?: { at: XZ; yaw: number; width: number } }[];
  doors?: { src: XZ; listed: boolean; a: XZ; t: XZ; n: XZ; s: number; seat: number; w: number; h: number; y: number; leaf: string }[];
}
export interface Index { v: number; source: string; engine?: string; models: Record<string, Model>; hosts: Record<string, Host>; buildings: BakedBuilding[] }

export interface Faces { n: number; t: Float32Array; c: Uint8Array }

const UNIT = 0.005, PORTAL = 4, SILL = 8, SILL_GLASS = 16, UV = [[1, 2], [0, 2], [1, 0]];
const MAGIC = 0x31444b57;
const KEEP = 4;

async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export function decodeFaces(b: Uint8Array): Faces[] {
  let p = 0;
  const u = () => { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; };
  const i = () => { const v = u(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const all: Faces[] = [], count = u();
  for (let k = 0; k < count; k++) {
    const t: number[] = [], c: number[] = [];
    for (let g = u(); g > 0; g--) {
      const key = b[p++], n = u(), ax = key >> 5, [U, V] = UV[ax], r = new Int32Array(n * 5);
      let z = 0;
      for (let j = 0; j < n; j++) r[j * 5 + 2] = z += i();
      z = 0;
      for (let j = 0; j < n; j++) r[j * 5 + 1] = z += i();
      for (let j = 0; j < n; j++) r[j * 5 + 3] = r[j * 5 + 1] + u();
      for (let j = 0; j < n; j++) r[j * 5 + 4] = r[j * 5 + 2] + u();
      z = 0;
      for (let j = 0; j < n; j++) r[j * 5] = z += i();
      const q = [0, 0, 0], put = (x: number, y: number) => { q[U] = x * UNIT; q[V] = y * UNIT; t.push(q[0], q[1], q[2]); };
      for (let j = 0; j < n * 5; j += 5) {
        q[ax] = r[j] * UNIT;
        const u0 = r[j + 1], v0 = r[j + 2], u1 = r[j + 3], v1 = r[j + 4];
        put(u0, v0); put(u1, v0); put(u1, v1); put(u0, v0); put(u1, v1); put(u0, v1);
        c.push(key & 31, key & 31);
      }
    }
    const n = u(), at = p, last = [0, 0, 0];
    p += n;
    for (let j = 0; j < n; j++) { c.push(b[at + j]); for (let m = 0; m < 9; m++) t.push((last[m % 3] += i()) * UNIT); }
    all.push({ n: c.length, t: Float32Array.from(t), c: Uint8Array.from(c) });
  }
  return all;
}

export interface DoorLike { spec: { id: string }; exit: { id: string }; at: V3 }

export class Doors {
  readonly index: Index;
  private by = new Map<string, BakedBuilding>();
  private body: Uint8Array;
  private held = new Map<string, Promise<Faces[]>>();
  private ready = new Map<string, Faces[]>();
  private entries: { id: string; extra: { hero: { origin: number[]; doors: Raw[] } } }[] | null = null;

  constructor(index: Index, body: Uint8Array) {
    this.index = index; this.body = body;
    for (const b of index.buildings) this.by.set(b.id, b);
  }

  static async read(buf: ArrayBuffer | Uint8Array): Promise<Doors> {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), h = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length < 8 || h.getUint32(0, true) !== MAGIC) throw new Error('walkin doors: not a doors file');
    const end = 8 + h.getUint32(4, true);
    return new Doors(JSON.parse(new TextDecoder().decode(await gunzip(b.subarray(8, end)))), b.subarray(end));
  }

  get buildings(): readonly BakedBuilding[] { return this.index.buildings; }
  building(id: string) { return this.by.get(id); }
  exit(id: string, exit: string) { return this.by.get(id)?.exits.find((x) => x.id === exit); }
  door(d: DoorLike): BakedDoor | undefined {
    let best: BakedDoor | undefined, low = 3;
    for (const q of this.exit(d.spec.id, d.exit.id)?.doors ?? []) {
      const f = q.from ?? q.axes, g = Math.min(Math.hypot(q.axes.x - d.at.x, q.axes.z - d.at.z), Math.hypot(f.x - d.at.x, f.z - d.at.z));
      if (g < low) { low = g; best = q; }
    }
    return best;
  }
  survey(id: string, exit: string, at?: readonly number[]): Survey | undefined {
    const x = this.exit(id, exit);
    if (!x?.survey || !at) return x?.survey;
    return [x.survey, ...(x.also ?? [])].find((s) => Math.hypot(s.street[0] - at[0], s.street[1] - at[1]) < 0.5) ?? x.survey;
  }
  keys(id: string): readonly string[] { return this.by.get(id)?.keys ?? []; }
  model(id: string) { return this.index.models[id]; }
  host(id: string) { return this.index.hosts[id]; }
  modelEntries() {
    return (this.entries ??= Object.values(this.index.models).filter((m) => m.rawOrigin ?? m.origin).map((m) => ({ id: m.id, extra: { hero: { origin: (m.rawOrigin ?? m.origin)!, doors: m.rawDoors ?? m.doors ?? [] } } })));
  }

  faces(id: string): Promise<Faces[]> {
    const had = this.held.get(id);
    if (had) { this.held.delete(id); this.held.set(id, had); return had; }
    const k = this.by.get(id)?.block;
    const got: Promise<Faces[]> = (k ? gunzip(this.body.subarray(k[0], k[0] + k[1])).then(decodeFaces) : Promise.resolve([])).then((f) => { if (this.held.get(id) === got) this.ready.set(id, f); return f; });
    this.held.set(id, got);
    if (this.held.size > KEEP) { const old = this.held.keys().next().value!; this.held.delete(old); this.ready.delete(old); }
    return got;
  }
  facesNow(id: string): Faces[] | undefined {
    const f = this.ready.get(id);
    if (!f) void this.faces(id).catch(() => {});
    return f;
  }
  drop() { this.held.clear(); this.ready.clear(); }
}

let loading: Promise<Doors | null> | null = null, now: Doors | null = null;
interface Loader { asset(path: string): string; config?: { params?: URLSearchParams } }

export function loadDoors(ctx: Loader): Promise<Doors | null> {
  if ((ctx.config?.params ?? new URLSearchParams(globalThis.location?.search ?? '')).get('walkin') === 'off') return Promise.resolve(null);
  return (loading ??= fetch(ctx.asset('cutover/walkin/doors.bin'))
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .then((b) => Doors.read(b)).then((d) => (now = d), (e) => { console.warn('[walkin] no baked doors', e); return null; }));
}
export const doors = () => now;


const alongOf = (f: Axes, x: number, z: number) => (x - f.x) * f.nx + (z - f.z) * f.nz;
const asideOf = (f: Axes, x: number, z: number) => (z - f.z) * f.nx - (x - f.x) * f.nz;
function carry(f: Axes, g: Axes) {
  const c = f.nx * g.nx + f.nz * g.nz, n = f.nz * g.nx - f.nx * g.nz;
  return { c, n, a: alongOf(g, f.x, f.z), s: asideOf(g, f.x, f.z), y: f.y - g.y };
}
const moveBox = <T extends Box>(b: T, m: ReturnType<typeof carry>, a: number): T & { a: number } => {
  const s = (b.s0 + b.s1) / 2, h = (b.s1 - b.s0) / 2, mid = m.s + a * m.n + s * m.c;
  return { ...b, s0: mid - h, s1: mid + h, y0: b.y0 + m.y, y1: b.y1 + m.y, a: m.a + a * m.c - s * m.n };
};

export function patchFor(d: BakedDoor, g: Axes): Patch | undefined {
  let best: Patch | undefined, top = 0.95;
  for (const p of [d, ...(d.fronts ?? [])]) { const c = p.axes.nx * g.nx + p.axes.nz * g.nz; if (c > top) { top = c; best = p; } }
  return best;
}

export function panesIn(d: BakedDoor, g: Axes = d.axes): Pane[] {
  const p = patchFor(d, g);
  if (!p) return [];
  const m = carry(p.axes, g);
  return p.panes.map((q) => moveBox(q, m, q.a));
}
export function drawnIn(d: BakedDoor, g: Axes = d.axes) {
  if (!d.drawn) return undefined;
  const m = carry(d.axes, g), { a, s } = d.drawn;
  return { s: m.s + a * m.n + s * m.c, a: m.a + a * m.c - s * m.n, width: d.drawn.width };
}
export function facadeIn(d: BakedDoor, g: Axes = d.axes) { return d.facade ? moveBox(d.facade, carry(d.axes, g), d.facade.a) : undefined; }

function moved(F: Faces, m: ReturnType<typeof carry>, use: number, R: Region, each: (t: Float32Array, c: number) => void) {
  const T = F.t, o = new Float32Array(9);
  let n = 0;
  for (let i = 0; i < F.n; i++) {
    if (!(F.c[i] & use)) continue;
    for (let k = 0; k < 9; k += 3) {
      const a = T[i * 9 + k], s = T[i * 9 + k + 1];
      o[k] = m.a + a * m.c - s * m.n; o[k + 1] = m.s + a * m.n + s * m.c; o[k + 2] = T[i * 9 + k + 2] + m.y;
    }
    if ((o[0] < R.a0 && o[3] < R.a0 && o[6] < R.a0) || (o[0] > R.a1 && o[3] > R.a1 && o[6] > R.a1)) continue;
    if ((o[1] < R.s0 && o[4] < R.s0 && o[7] < R.s0) || (o[1] > R.s1 && o[4] > R.s1 && o[7] > R.s1)) continue;
    if ((o[2] < R.y0 && o[5] < R.y0 && o[8] < R.y0) || (o[2] > R.y1 && o[5] > R.y1 && o[8] > R.y1)) continue;
    each(o, F.c[i]); n++;
  }
  return n;
}

export function fillPortal(faces: readonly Faces[], d: BakedDoor, g: Axes, R: Region, soup: { add(v: ArrayLike<number>, kind: 0 | 1 | 2 | 3, face: number): void }): number {
  const p = patchFor(d, g), F = p?.geo === undefined ? undefined : faces[p.geo];
  return p && F ? moved(F, carry(p.axes, g), PORTAL, R, (t, c) => soup.add(t, (c & 3) as 0 | 1 | 2 | 3, 1)) : 0;
}

export function fillSill(faces: readonly Faces[], d: BakedDoor, g: Axes, R: ArrayLike<number>, soup: { add(v: ArrayLike<number>, kind: number, src: number, at: number): void }, src = 0): number {
  const F = d.geo === undefined ? undefined : faces[d.geo];
  if (!F) return 0;
  const v = new Float32Array(9);
  return moved(F, carry(d.axes, g), SILL, { s0: R[0], y0: R[1], a0: R[2], s1: R[3], y1: R[4], a1: R[5] }, (t, c) => {
    for (let k = 0; k < 9; k += 3) { v[k] = t[k + 1]; v[k + 1] = t[k + 2]; v[k + 2] = t[k]; }
    soup.add(v, c & SILL_GLASS ? 5 : 1, src, 0);
  });
}

export function openingOf(d: BakedDoor) {
  const H = d.fit?.door, f = d.axes;
  if (!H) return null;
  const s = (H.s0 + H.s1) / 2;
  return { at: { x: f.x - f.nz * s, y: f.y, z: f.z + f.nx * s }, nx: f.nx, nz: f.nz, half: (H.s1 - H.s0) / 2, top: f.y + H.y1, lo: H.back - 0.1, hi: H.front + Math.max(0.1, H.cut) };
}

export function maskOf(h: Hole, shaped = false, W = 256, H = 96): Uint8Array | undefined {
  const parts = (shaped && h.shape) || h.parts;
  if (!parts) return undefined;
  const m = new Uint8Array(W * H), cw = (h.s1 - h.s0) / W, ch = (h.y1 - h.y0) / H, e = h.glass ? 0.035 : 0;
  for (const p of parts) {
    const n = Math.max(1, p.bars), w = (p.s1 - p.s0) / n;
    const i0 = Math.max(0, Math.floor((p.s0 - h.s0) / cw)), i1 = Math.min(W - 1, Math.ceil((p.s1 - h.s0) / cw));
    const j0 = Math.max(0, Math.floor((p.y0 - h.y0) / ch)), j1 = Math.min(H - 1, Math.ceil((p.y1 - h.y0) / ch));
    for (let j = j0; j <= j1; j++) {
      const y = h.y0 + (j + 0.5) * ch;
      if (y < p.y0 + e || y > p.y1 + e) continue;
      for (let i = i0; i <= i1; i++) {
        const x = h.s0 + (i + 0.5) * cw - p.s0, u = x - Math.min(n - 1, Math.floor(x / w)) * w;
        if (x >= 0 && u >= e && u <= w - e) m[j * W + i] = 255;
      }
    }
  }
  return m;
}

type RGB = [number, number, number];
export interface Gate {
  x: number; y: number; z: number; nx: number; nz: number; hw: number; hh: number; deep: number; cut: number; show: number; mask?: Uint8Array; lining?: RGB | null;
  glass: number;
  pane?: boolean | 'auto'; side?: 'outside' | 'inside' | 'both'; innerCut?: number;
}

const masks = new WeakMap<Hole, (Uint8Array | undefined)[]>();
function keptMask(h: Hole, shaped: boolean) {
  let m = masks.get(h);
  if (!m) masks.set(h, (m = []));
  const i = shaped ? 1 : 0;
  if (!(i in m)) m[i] = maskOf(h, shaped);
  return m[i];
}

export function gateOf(h: Hole, f: Axes, show = 1, shaped = false): Gate {
  const s = (h.s0 + h.s1) / 2, mask = keptMask(h, shaped);
  return { x: f.x + f.nx * h.front - f.nz * s, y: f.y + (h.y0 + h.y1) / 2, z: f.z + f.nz * h.front + f.nx * s, nx: f.nx, nz: f.nz, hw: (h.s1 - h.s0) / 2, hh: (h.y1 - h.y0) / 2, deep: Math.max(0, h.front - h.back), cut: h.cut, show, glass: h.glass, ...(mask && { mask }) };
}

const linear = (c: number) => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const GREY: RGB = [0.5, 0.48, 0.45];
export function tonesOf(d: BakedDoor, day = 1, ambient = 0.4): { light: RGB; wall: RGB } {
  const hex = parseInt((d.fit?.color ?? '#6b6660').slice(1, 7), 16) || 0, k = 0.12 + 0.2 * day, lit = Math.max(0.08, Math.min(2, ambient) * 0.9 + k * 0.5);
  const wall = [16, 8, 0].map((b, i) => ((linear(((hex >> b) & 255) / 255) + GREY[i]) / 2) * lit) as RGB;
  return { light: [k, k * 0.93, k * 0.85], wall };
}

export function backingOf(d: BakedDoor, day = 1, ambient = 0.4) {
  const r = d.fit?.room, f = d.axes;
  return r ? { x: f.x, z: f.z, nx: f.nx, nz: f.nz, ...r, ...tonesOf(d, day, ambient), fill: true } : null;
}

export function gatesOf(d: BakedDoor, windows = 11, o: { day?: number; ambient?: number; peek?: PeekSite; shaped?: boolean; pane?: boolean } = {}): Gate[] {
  if (!d.fit) return [];
  const first = gateOf(d.fit.door, d.axes);
  if (first.deep > 0.01) first.lining = tonesOf(d, o.day, o.ambient).wall;
  first.innerCut = 0.45;
  const n = Math.max(0, windows), f = d.axes;
  const more: Gate[] = o.peek
    ? o.peek.windows.map((w): Gate => ({ x: w.c[0], y: w.c[1], z: w.c[2], nx: w.n[0], nz: w.n[1], hw: w.hw + 0.15, hh: w.hh + 0.15, deep: 0, cut: -0.05, show: 1, glass: 0 })).sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z)).slice(0, n)
    : [...d.fit.windows.map((hole) => ({ hole, axes: f })), ...(d.others ?? [])].slice(0, n).map((q) => gateOf(q.hole, q.axes, 1, o.shaped));
  if (o.pane) for (const g of more) g.pane = 'auto';
  return [first, ...more];
}

export function insideGateOf(d: BakedDoor): Gate | null {
  const F = d.fit;
  return F ? { ...gateOf({ ...F.way, y0: F.way.y0 - 0.02, front: F.inner, back: F.inner, cut: 0.45, glass: 0, door: true }, d.axes), side: 'inside', innerCut: 0.45 } : null;
}

export function peekOf(b: BakedBuilding | undefined, level: number): PeekSite | undefined { return b?.peek?.find((q) => q.level === level); }
