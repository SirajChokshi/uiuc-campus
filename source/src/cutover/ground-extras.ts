import { Encoder, decode } from './ground-codec.ts';
import type { BakedPiece } from './ground-breakables.ts';
import type { Fixture, Goal } from './ground-goals.ts';
import type { MapEdits, RackPlaces } from './ground-map.ts';

export interface Extras { map: MapEdits; racks: RackPlaces[]; pieces: BakedPiece[]; alike: Record<string, string>; goals: Goal[]; fixtures: Fixture[] }

const MM = 1000, CM = 100;
const mm = (v: number) => Math.round(v * MM);
type Sort = Omit<BakedPiece, 'id' | 'key' | 'x' | 'y' | 'z' | 'yaw' | 'span' | 'tid' | 'at' | 'hull' | 'box'> & {   own: number };

const panelKey = (id: string, x: number, z: number) => `${id}@${Math.round(x * 10)},${Math.round(z * 10)}`;

export function packExtras({ map, racks, pieces, alike, goals, fixtures }: Extras): Uint8Array {
  const E = new Encoder(), sorts: Sort[] = [], sortOf = new Map<string, number>();
  const ids: string[] = [], idOf = new Map<string, number>();
  const id = (s: string) => { let i = idOf.get(s); if (i === undefined) idOf.set(s, (i = ids.push(s) - 1)); return i; };
  const keys: Record<number, string> = {}, hulls: Record<number, unknown> = {};
  const c = { id: [] as number[], sort: [] as number[], tid: [] as number[], x: [] as number[], y: [] as number[], z: [] as number[], yaw: [] as number[], n: [] as number[], at: [] as number[], span: [] as number[], box: [] as number[] };
  const list = [...pieces].sort((a, b) => Math.floor(a.x / 64) - Math.floor(b.x / 64) || a.z - b.z);
  list.forEach(({ id: i, key, x, y, z, yaw, span, tid, at, hull, box, ...rest }, k) => {
    const sort: Sort = { ...rest, own: tid === undefined ? 0 : tid === i ? 1 : 2 }, name = JSON.stringify(sort);
    let s = sortOf.get(name);
    if (s === undefined) sortOf.set(name, (s = sorts.push(sort) - 1));
    c.id.push(id(i)); c.sort.push(s);
    if (sort.own === 2) c.tid.push(id(tid!));
    const X = mm(x), Y = mm(y), Z = mm(z);
    c.x.push(X); c.y.push(Y); c.z.push(Z); c.yaw.push(mm(yaw));
    c.n.push(at.length / 3 + (span ? 1000 : 0));
    for (let j = 0; j < at.length; j += 3) c.at.push(mm(at[j]) - X, mm(at[j + 1]) - Y, mm(at[j + 2]) - Z);
    if (span) for (const [u, v] of span) c.span.push(mm(u) - X, mm(v) - Z);
    if (key !== undefined && key !== (span ? panelKey(i, X / MM, Z / MM) : i)) keys[k] = key;
    if (hull) hulls[k] = hull;
    for (let j = 0; j < 6; j++) c.box.push(box ? Math.round(box[j] * CM) : 0);
  });
  for (const [k, v] of Object.entries(c)) E.col(k, v, k === 'box' ? 6 : k === 'at' || k === 'span' || k === 'n' ? 0 : 1);
  const rn: number[] = [], rp: number[] = [];
  for (const r of racks) for (const l of [r[4], r[5] ?? []]) { rn.push(l.length); for (const v of l) rp.push(Math.round(v * CM)); }
  E.col('rn', rn, 0); E.col('rp', rp, 3);
  E.head = { map, alike, goals, fixtures, sorts, ids, keys, hulls, racks: racks.map((r) => r[0]) };
  return E.finish();
}

export function unpackExtras(b: Uint8Array): Extras {
  const { head, cols: c } = decode(b), H = head as { map: MapEdits; alike: Extras['alike']; goals: Goal[]; fixtures: Fixture[]; sorts: Sort[]; ids: string[]; keys: Record<number, string>; hulls: Record<number, BakedPiece['hull']>; racks: string[] };
  const pieces: BakedPiece[] = [];
  let t = 0, a = 0, s = 0;
  for (let k = 0; k < c.id.length; k++) {
    const { own, ...sort } = H.sorts[c.sort[k]], id = H.ids[c.id[k]], X = c.x[k], Y = c.y[k], Z = c.z[k];
    const p: BakedPiece = { ...sort, id, x: X / MM, y: Y / MM, z: Z / MM, yaw: c.yaw[k] / MM, at: [] };
    if (own) p.tid = own === 1 ? id : H.ids[c.tid[t++]];
    for (let j = c.n[k] % 1000; j > 0; j--, a += 3) p.at.push((X + c.at[a]) / MM, (Y + c.at[a + 1]) / MM, (Z + c.at[a + 2]) / MM);
    if (c.n[k] >= 1000) { p.span = [[(X + c.span[s]) / MM, (Z + c.span[s + 1]) / MM], [(X + c.span[s + 2]) / MM, (Z + c.span[s + 3]) / MM]]; s += 4; p.key = panelKey(id, p.x, p.z); }
    if (H.keys[k]) p.key = H.keys[k];
    if (H.hulls[k]) p.hull = H.hulls[k];
    const B = c.box?.subarray(k * 6, k * 6 + 6);
    if (B?.some((n) => n !== 0)) p.box = Array.from(B, (n) => n / CM);
    pieces.push(p);
  }
  let r = 0;
  const take = (n: number) => Array.from(c.rp.subarray(r, (r += n)), (v) => v / CM);
  const racks = H.racks.map((id, i): RackPlaces => [id, 0, 0, 0, take(c.rn[i * 2]), take(c.rn[i * 2 + 1])]);
  return { map: H.map, racks, pieces, alike: H.alike, goals: H.goals, fixtures: H.fixtures };
}
