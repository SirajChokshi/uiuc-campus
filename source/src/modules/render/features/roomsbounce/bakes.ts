

interface Plan { x0: number; z0: number; cell: number; nx: number; nz: number; n: number }

export interface Held { day: number; lamp: number;   fx: number; fz: number }
export interface Facing {
  turn: number;
  ceiling: number;
  level: number;
}
export type Bake = ((x: number, z: number, out: Held) => boolean) & {
  seen?: () => number;
  facing?: (x: number, z: number) => Facing | null;
  kept?: (x: number, z: number) => Kept | null;
  burns?: (room: string, x: number, z: number) => boolean;
};

export interface Kept { shape: number; glow: number }

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const cellAt = (G: Plan, x: number, z: number) => {
  const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? -1 : j * G.nx + i;
};
const rolled = (v: number) => (v / (1 + 0.45 * v)) * 1.15;

interface HomeField { readonly G: Plan; day: Float32Array; lamp: Float32Array; flow: Float32Array; room: Int16Array; gainDay: Float32Array; roomAt(x: number, z: number): { id: string } | null; together(id: string): { id: string }[] }
interface HomeOwner { readonly seen: { value: number }; readonly soft?: boolean; readonly switches?: { burns(room: string, x: number, z: number, i: number): boolean } | null; lampShare(x: number, z: number, i: number): number }
interface Home { G: Plan; fields: HomeField[]; floors: { y: number; clear: number }[]; m: number[] }

const PLAIN: Facing = { turn: 0.6, ceiling: -0.45, level: 0 };

const STRIDE = 8, MOST = 60000;
const noted = new WeakMap<object, { a: number[]; n: number }>();
const fitted = new WeakMap<object, (Facing | null)[]>();

export function noteFacing(field: object, x: number, y: number, z: number, n: ArrayLike<number>, w: number, c: ArrayLike<number>) {
  let s = noted.get(field);
  if (!s) noted.set(field, (s = { a: [], n: 0 }));
  const i = s.n++, o = i < MOST ? i : (Math.imul(i, 2654435761) >>> 0) % (i + 1);
  if (o >= MOST) return;
  const l = Math.hypot(n[0], n[1], n[2]) || 1, a = s.a, q = o * STRIDE;
  a[q] = x; a[q + 1] = z; a[q + 2] = n[0] / l; a[q + 3] = n[1] / l; a[q + 4] = n[2] / l; a[q + 5] = lum(c[0], c[1], c[2]); a[q + 6] = w; a[q + 7] = y;
}

export function takeFacing(field: object): Float32Array {
  const s = noted.get(field);
  noted.delete(field);
  return Float32Array.from(s?.a ?? []);
}

export function keepFacing(field: object, a: Float32Array | undefined) {
  if (a?.length) noted.set(field, { a: Array.from(a), n: a.length / STRIDE });
}

export function fitFacing(F: HomeField, floor: number, clear: number, keep: number): (Facing | null)[] {
  const s = noted.get(F);
  noted.delete(F);
  if (!s) return [];
  const G = F.G, a = s.a, N = STRIDE;
  const group = new Map<number, number>(), byId = new Map<string, number>(), sums: Float64Array[] = [];
  const groupOf = (k: number) => {
    const r = F.room[k];
    let g = group.get(r);
    if (g === undefined) {
      const id = F.roomAt(G.x0 + ((k % G.nx) + 0.5) * G.cell, G.z0 + (Math.floor(k / G.nx) + 0.5) * G.cell)?.id ?? '';
      const key = F.together(id)[0]?.id ?? id;
      g = byId.get(key);
      if (g === undefined) { byId.set(key, (g = sums.length)); sums.push(new Float64Array(10)); }
      group.set(r, g);
    }
    return g;
  };
  for (let i = 0; i < a.length; i += N) {
    const k = cellAt(G, a[i], a[i + 1]);
    if (k < 0 || F.room[k] < 0) continue;
    const ref = lum(F.day[k * 3], F.day[k * 3 + 1], F.day[k * 3 + 2]);
    if (ref < 0.03) continue;
    const nx = a[i + 2], ny = a[i + 3], nz = a[i + 4], w = a[i + 6], h = a[i + 7] - floor;
    const y = Math.max(-3, Math.min(3, Math.log2(Math.max(1e-3, rolled(a[i + 5] * F.gainDay[k])) / rolled(ref))));
    const S = sums[groupOf(k)];
    if (Math.abs(ny) < 0.4) {
      const fx = F.flow[k * 2], fz = F.flow[k * 2 + 1], fl = Math.hypot(fx, fz);
      S[6] += y * w; S[7] += w;
      if (fl < 0.1) continue;
      const x = (nx * fx + nz * fz) / fl;
      S[0] += x * w; S[1] += y * w; S[2] += x * x * w; S[3] += x * y * w; S[4] += w;
    } else if (ny < -0.8 && h > clear * 0.7) { S[8] += y * w; S[9] += w; }
  }
  const fits = sums.map((S): Facing | null => {
    if (S[7] < 2) return null;
    const level = S[6] / S[7];
    let turn = 0;
    if (S[4] > 2) {
      const mx = S[0] / S[4], my = S[1] / S[4], vx = S[2] / S[4] - mx * mx;
      if (vx > 0.05) turn = Math.max(0, (S[3] / S[4] - mx * my) / (vx + 0.03)) * keep;
    }
    return { turn, ceiling: S[9] > 1 ? (S[8] / S[9] - level) * keep : 0, level: level * keep };
  });
  const out: (Facing | null)[] = [];
  for (let k = 0; k < G.n; k++) { const r = F.room[k]; if (r >= 0 && out[r] === undefined) out[r] = fits[groupOf(k)]; }
  return out;
}

const homes: { o: WeakRef<HomeOwner>; h: Home }[] = [];

const yielded = new WeakMap<object, Map<string, Kept>>();
let yields = 0;
const share = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? 1 : Math.min(1, Math.max(0, v)));

export function yieldRoom(field: object, roomId: string, { shape, glow }: Partial<Kept> = {}) {
  const s = share(shape), g = share(glow);
  let rooms = yielded.get(field);
  const was = rooms?.get(roomId), s0 = was?.shape ?? 1, g0 = was?.glow ?? 1;
  const moved = (a: number, b: number) => a !== b && (Math.abs(a - b) >= 0.04 || b === 0 || b === 1);
  if (!moved(s0, s) && !moved(g0, g)) return;
  if (!rooms) yielded.set(field, (rooms = new Map()));
  if (s === 1 && g === 1) rooms.delete(roomId); else rooms.set(roomId, { shape: s, glow: g });
  yields++;
}

export function homeSwitched() { yields++; }

export const yieldsNow = () => yields;

export function shapedWithin(api: { enabled?: boolean; shape?: boolean } | null | undefined, rig: unknown) {
  return !!api?.enabled && api.shape === true && !!(rig as Rig | null | undefined)?.hall?.fall;
}

export function holdHome(owner: HomeOwner, G: Plan, fields: HomeField[], floors: { y: number; clear: number }[], toWorld: ArrayLike<number>) {
  for (let i = homes.length - 1; i >= 0; i--) if (!homes[i].o.deref() || (homes[i].h.m[12] === toWorld[12] && homes[i].h.m[14] === toWorld[14])) homes.splice(i, 1);
  homes.push({ o: new WeakRef(owner), h: { G, fields, floors, m: Array.from(toWorld) } });
}

export function homeBake(x: number, y: number, z: number, sky: number): Bake | null {
  for (const { o: ref, h: { G, fields, floors, m } } of homes) {
    const o = ref.deref();
    if (!o) continue;
    const lx = (wx: number, wz: number) => (wx - m[12]) * m[0] + (wz - m[14]) * m[2];
    const lz = (wx: number, wz: number) => (wx - m[12]) * m[8] + (wz - m[14]) * m[10];
    if (cellAt(G, lx(x, z), lz(x, z)) < 0) continue;
    let i = -1, best = 1;
    floors.forEach((f, j) => { const d = Math.abs(f.y + m[13] - y); if (d < best) { best = d; i = j; } });
    const F = fields[i];
    if (!F) continue;
    const lamps = 0.85 + 0.3 * (1 - Math.min(1, sky));
    const read: Bake = (wx, wz, out) => {
      const ax = lx(wx, wz), az = lz(wx, wz), k = cellAt(G, ax, az);
      if (k < 0 || F.room[k] < 0) return false;
      out.day = rolled(lum(F.day[k * 3], F.day[k * 3 + 1], F.day[k * 3 + 2])) * sky;
      out.lamp = rolled(lum(F.lamp[k * 3], F.lamp[k * 3 + 1], F.lamp[k * 3 + 2])) * lamps * o.lampShare(ax, az, i) + 0.03;
      out.fx = out.fz = 0;
      return true;
    };
    read.seen = () => o.seen.value || 1;
    const S = o.switches;
    if (S) read.burns = (room, wx, wz) => S.burns(room, lx(wx, wz), lz(wx, wz), i);
    const own = yielded.get(F), all = yielded.get(o);
    if (own?.size || all?.size) {
      const ids: (Kept | null)[] = [];
      read.kept = (wx, wz) => {
        const ax = lx(wx, wz), az = lz(wx, wz), k = cellAt(G, ax, az), r = k < 0 ? -1 : F.room[k];
        if (r < 0) return null;
        if (ids[r] === undefined) { const id = F.roomAt(ax, az)?.id ?? ''; ids[r] = own?.get(id) ?? all?.get(id) ?? null; }
        return ids[r];
      };
    }
    read.facing = (wx, wz) => {
      let f = fitted.get(F);
      if (!f) fitted.set(F, (f = fitFacing(F, floors[i].y, floors[i].clear, o.soft ? 0.8 : 1)));
      const k = cellAt(G, lx(wx, wz), lz(wx, wz));
      return k < 0 || F.room[k] < 0 ? null : f[F.room[k]] ?? PLAIN;
    };
    return read;
  }
  return null;
}

interface Rig { hall?: { fall?: unknown }; field?: { image?: { data?: unknown } }; G?: Plan; floors?: number[] }

function half(v: number) {
  const e = (v >> 10) & 31, f = v & 1023, s = v & 0x8000 ? -1 : 1;
  return s * (e === 0 ? f * 2 ** -24 : e === 31 ? 0 : (1 + f / 1024) * 2 ** (e - 15));
}

export function layeredBake(rig: unknown, y: number, sky: number): Bake | null {
  const r = rig as Rig | null | undefined, G = r?.G, F = r?.floors, data = r?.field?.image?.data;
  if (!G || !Array.isArray(F) || !F.length || !(data instanceof Uint16Array) || data.length < G.n * F.length * 8) return null;
  let i = 0;
  F.forEach((b, j) => { if (y + 0.5 > b) i = j; });
  const a0 = i * G.n * 4, b0 = a0 + G.n * F.length * 4;
  return (x, z, out) => {
    const k = cellAt(G, x, z);
    if (k < 0) return false;
    const a = a0 + k * 4, b = b0 + k * 4;
    out.lamp = lum(half(data[a]), half(data[a + 1]), half(data[a + 2]));
    out.day = lum(half(data[b]), half(data[b + 1]), half(data[b + 2])) * sky;
    out.fx = half(data[a + 3]); out.fz = half(data[b + 3]);
    return true;
  };
}
