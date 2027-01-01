
import { union } from '../carve.ts';
import { laysBasement } from '../fixes/basement.ts';
import { MeshBuf, SURF, type Surf } from '../mesh.ts';
import type { City, Detail, Door, Ids, Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, isGeneric, type Style, type Win } from '../style.ts';

type Span = [number, number];
type Holes = (Span[] | undefined)[] | undefined;
export interface HungDoor { s: number; y: number; win: Win; id: number }
type Plan = Map<Edge, HungDoor[]>;
interface Owner { city: City;   ids: Map<Style, Ids> }

const LOW = 0.45;
const SILL = 0.1;
const JAMB = 0.2;

const cities = new WeakMap<Door[], Owner>();
const styles = new WeakMap<City, Map<string, number>>();
const plans = new WeakMap<Detail, Plan | null>();
const live = new WeakMap<object, Plan>();

const opens = (w: Win) => (w.mode === MODE.punched || w.mode === MODE.arched || w.mode === MODE.pointed) && w.sill > LOW && w.floorH >= 2.2 && !w.slab && !w.splay;

const mayHang = (m: Model, d: Detail) => {
  const guessed = m.seed % 3 === 0 && isGeneric(m.b);
  for (const st of d.ids.keys()) if (opens(st.win) && (st.feat.has('balconies') || (guessed && (st.arch === 'tower' || st.arch === 'apartment') && st.floors >= 2))) return true;
  return false;
};

export function noteHung(city: City, m: Model) {
  if (m.doors && m.detail && !Array.isArray(m.b.balconies) && m.detail.some((d) => mayHang(m, d))) cities.set(m.doors, { city, ids: new Map(m.detail.flatMap((d) => [...d.ids])) });
}

class Decks extends MeshBuf {
  found: { e: Edge; s: number; y: number; hw: number }[] = [];
  constructor() { super(64); }
  override ebox(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (o0 === 0 && o1 === 1.4 && this.col === 0xa8a49b && this.surf === SURF.concrete && Math.abs(y1 - y0 - 0.18) < 1e-4) this.found.push({ e, s: (s0 + s1) / 2, y: y0 + 0.1, hw: (s1 - s0) / 2 });
  }
  override relief() {}
  override wall() {}
  override face() {}
  override faceTo() {}
  override beam() {}
  override box() {}
  override cyl() {}
}
let decks: Decks | undefined;

function doorLike(w: Win, hw: number): Win {
  const width = Math.max(1, Math.min(w.w, 2 * hw - 2 * JAMB, 2.8));
  const head = Math.min(w.floorH - 0.05, Math.max(w.sill + w.h, Math.min(2.2, w.floorH - 0.3)));
  return {
    ...w, w: width, sill: SILL, h: head - SILL, group: 1, rows: 1, cols: width < 1.3 ? 1 : width > 2.5 ? 3 : 2,
    trimBits: w.trimBits & ~(TRIM.sill | TRIM.rail | TRIM.shutters),
  };
}

function styleOf(city: City, w: Win) {
  let known = styles.get(city);
  if (!known) styles.set(city, (known = new Map()));
  const key = JSON.stringify(w);
  let id = known.get(key);
  if (id === undefined) known.set(key, (id = city.addStyle(w)));
  return id;
}

function planOf(m: Model, d: Detail, hang: (into: MeshBuf) => void): Plan | null {
  const known = plans.get(d);
  if (known !== undefined) return known;
  plans.set(d, null);
  const city = m.doors && cities.get(m.doors)?.city;
  if (!city || !mayHang(m, d)) return null;
  const P = (decks ??= new Decks());
  P.found = []; P.nv = P.ni = 0; P.cuts = null;
  hang(P);
  P.cuts = null;
  const plan: Plan = new Map(), made = new Map<Style, Map<number, { win: Win; id: number }>>();
  for (const k of P.found) {
    const w = d.walls.find((w) => w.e === k.e);
    if (!w || w.arc || !opens(w.style.win)) continue;
    const B = laysBasement(w);
    if (B && k.y < B.top - 0.05) continue;
    let sizes = made.get(w.style);
    if (!sizes) made.set(w.style, (sizes = new Map()));
    const size = Math.round(Math.min(w.style.win.w, 2 * k.hw - 2 * JAMB) * 20);
    let door = sizes.get(size);
    if (!door) { const win = doorLike(w.style.win, k.hw); sizes.set(size, (door = { win, id: styleOf(city, win) })); }
    if (!door.id) continue;
    const l = plan.get(k.e) ?? plan.set(k.e, []).get(k.e)!;
    l.push({ s: k.s, y: k.y, ...door });
  }
  if (!plan.size) return null;
  plans.set(d, plan);
  return plan;
}

export const hungDoors = (d: Detail): Plan | undefined => plans.get(d) ?? undefined;

export function openHung(c: object, m: Model, d: Detail, hang: (into: MeshBuf) => void) {
  const own = m.doors && cities.get(m.doors);
  const real = !!own && [...d.ids].every(([st, ids]) => (own.ids.get(st) ?? ids) === ids);
  const plan = real ? planOf(m, d, hang) : null;
  if (plan) live.set(c, plan); else live.delete(c);
}

export function layHungDoors(c: { m: MeshBuf }, e: Edge, cut: number[], holes: Holes, a: number, bw: number, y0: number, y1: number, base: number, fh: number, win: Win, shift: number, coat: (i: number) => Surf): { holes: Holes; fill(i: number, u: number, v: number): void } | undefined {
  const list = live.get(c)?.get(e);
  if (!list || Math.abs(win.floorH - fh) > 0.01 || !opens(win)) return;
  const added = new Map<number, Span[]>();
  for (const k of list) {
    const i = Math.floor((k.s - a) / bw), p = a + i * bw, f = (k.y - base) / fh, y = base + Math.round(f) * fh;
    if (i < 0 || i >= cut.length || Math.abs(p + bw / 2 - k.s) > 0.05 || Math.abs(y - k.y) > 0.02 || y < cut[i] - 0.01 || y < y0 - 0.01 || y + fh > y1 + 0.01) continue;
    if (holes?.[i]?.some(([u, v]) => u < y + fh - 0.01 && v > y + 0.01)) continue;
    c.m.paint(coat(i), k.id, bw).wall(e, p, p + bw, y, y + fh, (i + shift) * bw, y - base);
    (added.get(i) ?? added.set(i, []).get(i)!).push([y, y + fh]);
  }
  if (!added.size) return;
  const out = (holes ??= []);
  for (const [i, add] of added) out[i] = union([...(out[i] ?? []), ...add]);
  return {
    holes: out,
    fill(i, u, v) {
      const p = a + i * bw, wall = (lo: number, hi: number) => { if (hi > lo + 0.005) c.m.paint(coat(i)).wall(e, p, p + bw, lo, hi, p, lo - base); };
      for (const [lo, hi] of union(added.get(i) ?? [])) if (hi > u && lo < v) { wall(u, lo); u = hi; }
      wall(u, v);
    },
  };
}
