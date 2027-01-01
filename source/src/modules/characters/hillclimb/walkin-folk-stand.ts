import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';


interface Contact { y: number; nx: number; ny: number; nz: number }
type Ground = (x: number, y: number, z: number, out: Contact) => boolean;
interface Post { jobs: string[]; mixed?: boolean }

export interface Early {
  has(x: number, z: number): boolean;
  floor(x: number, y: number, z: number): number | undefined;
}

const early = new Set<Early>();
let swap: ((on: boolean) => void) | null = null;
export function standEarly(e: Early) {
  if (!early.size) swap?.(true);
  early.add(e);
  return () => { if (early.delete(e) && !early.size) swap?.(false); };
}

let treads: Early['floor'] | null = null, tread: ((on: boolean) => void) | null = null;
export function standOn(f: Early['floor'] | null) { treads = f; tread?.(!!f); }

export function standIn<G extends Ground | null, R extends { posts: ((x: number, z: number, anim: string, body?: never) => Post | null) | null }>(roster: R, probe: G, scene: object, shared?: { close?: unknown } | null, use?: (g: G) => void): G {
  crowds = () => (shared ?? null) as { close?: Close } | null;
  const mine = (probe && ((x: number, y: number, z: number, out: Contact) => {
    const t = treads?.(x, y, z);
    if (t !== undefined) { out.y = t; out.nx = 0; out.ny = 1; out.nz = 0; return true; }
    if (early.size) for (const e of early) {
      const f = e.floor(x, y, z);
      if (f !== undefined) { out.y = f; out.nx = 0; out.ny = 1; out.nz = 0; return true; }
    }
    return probe(x, y, z, out);
  })) as G;
  const H = new Hooks();
  swap = (on) => {
    if (!on) { H.off(); use?.(treads ? mine : probe); return; }
    const posts = roster.posts as ((x: number, z: number, anim: string, body?: { parent: unknown }) => Post | null) | null;
    if (posts) H.put(roster, 'posts', ((x: number, z: number, anim: string, body?: { parent: unknown }) => {
      if (early.size && (!body?.parent || body.parent === scene)) for (const e of early) if (e.has(x, z)) return { jobs: [] };
      return posts(x, z, anim, body);
    }) as R['posts']);
    use?.(mine);
  };
  tread = (on) => { if (!early.size) use?.(on ? mine : probe); };
  if (early.size) swap(true); else if (treads) use?.(mine);
  return use ? probe : mine;
}

interface Model { levels: number[]; far: number }
interface Member { model: Model | null; open?: boolean }
interface Body { member?: Member; height: number; object: { visible: boolean; position: { x: number; y: number; z: number } } }
interface Close { B?: { close: [number, number, number][] }; res?: { get(m: Model, level: number, now: number): unknown }; now?: number; levelFor?(m: Model, tris: number): number }
interface Batch { all?: ({ d: number } | undefined)[] }

let crowds: () => { close?: Close } | null = () => null;

export function fetchDetail(c: object, d: number) {
  const b = c as Body, C = crowds()?.close;
  void b.height;
  const m = b.member?.model;
  if (!m || !C?.B || !C.res || !C.levelFor) return !b.member?.open;
  const step = C.B.close.find((s) => d <= s[0]);
  if (!step) return true;
  const level = C.levelFor(m, step[2]);
  return level < 0 || C.res.get(m, level, C.now ?? 0) !== 'loading';
}

export function veilBatched(crowd: object, id: number) { const w = (crowd as Batch).all?.[id]; if (w) w.d = NaN; }
