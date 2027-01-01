
import * as THREE from 'three/webgpu';
import { boundsOf, inPolygon, ringArea } from '../../../../core/geo.ts';
import { markRows } from '../../../../core/gpu-upload.ts';
import { homeSwitched } from '../../../render/features/roomsbounce/bakes.ts';
import type { Estate, EstateSpec } from '../../estate.ts';
import { FloorField, Grid } from '../../hifi-field.ts';
import type { HifiLight } from '../../hifi-spec.ts';
import type { P3 } from '../../meta.ts';

type Room = EstateSpec['rooms'][number];
type Spot = EstateSpec['spots'][number];
interface Shown { on: { value: unknown }; field: THREE.DataTexture; switches?: RoomSwitches | null }

export interface RoomSwitches {
  readonly flips: number;
  cell(i: number, k: number): number;
  burns(id: string, x: number, z: number, i: number): boolean;
}

const NONE = -1, FIXED = -2;

export class Circuits implements RoomSwitches {
  private es: EstateSpec;
  private of = new Map<string, string>();
  private main = '';
  private off = new Set<string>();
  private last = '';
  private laid = false;
  private shown: Shown | null = null; private fields: FloorField[] = [];
  private owner: (Int16Array | undefined)[] = [];
  private names: string[] = [];
  private stale = false;
  private mixed = false;
  private whole = true;
  flips = 0;

  constructor(es: EstateSpec) { this.es = es; }

  private roomOf(level: number, id: string, p: P3): Room | undefined {
    return this.es.rooms.find((r) => r.id === id && r.level === level) ?? this.es.rooms.find((r) => r.level === level && inPolygon(r.poly, p[0], p[2]));
  }
  private switches() { return (this.es.spots ?? []).filter((s) => s.act === 'lights'); }
  private switched(s: Spot) { const r = this.roomOf(s.level, s.room, s.p); return r?.home ? r : undefined; }

  lay(fields?: FloorField[]) {
    if (this.laid) return;
    this.laid = true;
    const es = this.es, ruled = new Set(this.switches().map((s) => this.switched(s)).filter((r): r is Room => !!r));
    if (!ruled.size) return;
    const space = new Map<Room, string>(), area = new Map<string, number>();
    es.floors.forEach((f, i) => {
      if (![...ruled].some((r) => r.level === f.level)) return;
      const rooms = es.rooms.filter((r) => r.level === f.level);
      let F = fields?.[i];
      if (!F) {
        const b = boundsOf(es.rooms.flatMap((r) => r.poly[0]));
        F = new FloorField(new Grid(b.minX, b.minZ, b.maxX, b.maxZ, 40000), f.y, rooms, es.boxes.filter((q) => q.c[1] + q.s[1] / 2 > f.y && q.c[1] - q.s[1] / 2 < f.y + 1.5));
      }
      for (const r of ruled) if (r.level === f.level && !space.has(r)) {
        const open = F.together(r.id), c = open[0]?.id ?? r.id;
        for (const q of rooms) if (q === r || open.includes(q)) space.set(q, c);
        area.set(c, open.reduce((t, q) => t + Math.abs(ringArea(q.poly[0])), 0));
      }
    });
    const arrival = this.roomOf(es.spawn.level, '', es.spawn.p);
    this.main = (arrival && space.get(arrival)) || [...area].sort((p, q) => q[1] - p[1])[0][0];
    for (const r of es.rooms) if (r.home) this.of.set(r.id, space.get(r) ?? this.main);
    this.names = [...area.keys()];
  }

  get split() { this.lay(); return this.names.length > 1; }
  at(n: number) { const s = this.switches()[n], r = s && this.switched(s); return r && this.circuit(r.id); }
  circuit(id: string | null | undefined) { this.lay(); return id ? this.of.get(id) : undefined; }
  rooms(id: string) { const c = this.circuit(id); return c ? [...this.of].filter(([, d]) => d === c).map(([r]) => r) : []; }
  isOn(c: string) { return !this.off.has(c); }
  set(c: string, on: boolean) {
    if (on) this.off.delete(c); else this.off.add(c);
    this.last = c; this.stale = true;
  }
  here(id: string | null | undefined) { return this.isOn(this.circuit(id) ?? this.last); }

  lit(l: HifiLight, on: boolean) {
    if (!l.switchable) return true;
    if (!on) return false;
    if (!this.off.size) return true;
    return !this.off.has(this.of.get(this.roomOf(l.level, l.room, l.p)?.id ?? '') ?? this.main);
  }
  litIn(id: string, on: boolean) { return on && !this.off.has(this.of.get(id) ?? this.main); }

  bind(shown: Shown, fields: FloorField[]) {
    this.lay(fields);
    this.shown = shown; this.fields = fields; this.owner = []; this.stale = true; this.mixed = false; this.whole = true;
    if (this.names.length > 1) shown.switches = this;
  }

  free(shown: Shown) {
    if (this.shown !== shown) return;
    this.shown = null; this.fields = []; this.owner = []; this.mixed = false;
  }

  cell(i: number, k: number) {
    const F = this.fields[i];
    if (!this.mixed) return F.sw[k];
    const c = (this.owner[i] ??= this.owners(F, i))[k];
    return c >= 0 && this.off.has(this.names[c]) ? F.sw[k] : 0;
  }
  burns(id: string, x: number, z: number, i: number) {
    if (!this.whole) return false;
    if (!this.off.size) return true;
    return !this.off.has(this.of.get(this.roomOf(this.es.floors[i].level, id, [x, 0, z])?.id ?? '') ?? this.main);
  }

  show(on: boolean) {
    const L = this.shown;
    if (!L) return;
    const some = on && this.off.size > 0 && this.off.size < this.names.length;
    const gate = on && !this.off.size ? 1 : 0;
    L.on.value = gate;
    if (!this.stale && some === this.mixed && on === this.whole) return;
    this.stale = false; this.whole = on; this.flips++;
    if (L.switches) homeSwitched();
    if (!some && !this.mixed) return;
    this.mixed = some;
    const data = (L.field.image as unknown as { data: Uint16Array }).data, h = THREE.DataUtils.toHalfFloat;
    const dark = this.names.map((c) => this.off.has(c));
    this.fields.forEach((F, i) => {
      const n = F.G.n, own = some ? (this.owner[i] ??= this.owners(F, i)) : null;
      for (let k = 0; k < n; k++) {
        const c = own ? own[k] : NONE, off = !own || (c >= 0 && dark[c]);
        data[(i * n + k) * 4 + 3] = off ? h(F.sw[k]) : 0;
      }
    });
    markRows(L.field, 0, this.fields.length * (this.fields[0]?.G.nz ?? 0));
  }

  private owners(F: FloorField, i: number) {
    const G = F.G, N = G.nx, rooms = this.es.rooms.filter((r) => r.level === this.es.floors[i].level);
    const index = rooms.map((r) => { const c = this.of.get(r.id); return c ? this.names.indexOf(c) : FIXED; });
    const own = new Int16Array(G.n).fill(NONE);
    if (index.every((c) => c === FIXED)) return own;
    const has = Uint8Array.from(F.open);
    for (let k = 0; k < G.n; k++) if (has[k]) own[k] = index[F.room[k]];
    for (let pass = 0; pass < 4; pass++) {
      const next = has.slice();
      for (let k = N + 1; k < G.n - N - 1; k++) {
        if (has[k]) continue;
        const mine = F.room[k] >= 0 ? index[F.room[k]] : NONE;
        let got = NONE;
        for (const q of [k + 1, k - 1, k + N, k - N]) {
          if (!has[q]) continue;
          if (own[q] === mine) { got = mine; break; }
          if (got === NONE) got = own[q];
        }
        if (got === NONE) continue;
        own[k] = got; next[k] = 1;
      }
      has.set(next);
    }
    return own;
  }
}

const kept = new WeakMap<EstateSpec, Circuits>();
export function circuitsOf(es: EstateSpec) { let c = kept.get(es); if (!c) kept.set(es, (c = new Circuits(es))); return c; }

export function splitCircuits(es: EstateSpec) { const c = kept.get(es); return c?.split ? c : null; }

export function wireCircuits(es: EstateSpec, shown: Shown, fields: FloorField[]) {
  const C = circuitsOf(es);
  C.lay(fields);
  if (!C.split) return null;
  C.bind(shown, fields);
  return C;
}

type Host = Pick<Estate, 'spec' | 'hifiModel' | 'lampsOn' | 'here' | 'setLamps'>;
interface Switch { act: string; room?: string }
interface Unit { estate?: Host; lampsOn: boolean; spots: Switch[] }

function behind(u: Unit, sp: Switch) {
  const e = u.estate;
  if (!e?.hifiModel) return null;
  const C = circuitsOf(e.spec);
  if (!C.split) return null;
  const c = C.circuit(sp.room) ?? C.at(u.spots.filter((q) => q.act === 'lights').indexOf(sp));
  return c ? { C, c } : null;
}

export function lightsOn(u: Unit, sp: Switch) {
  const b = behind(u, sp);
  return b ? u.estate!.lampsOn && b.C.isOn(b.c) : u.lampsOn;
}

export function flipLights(u: Unit, sp: Switch, light: (on: boolean) => void) {
  const b = behind(u, sp);
  if (b) { b.C.set(b.c, !lightsOn(u, sp)); u.lampsOn = true; u.estate!.setLamps(true); return; }
  u.lampsOn = !u.lampsOn;
  if (u.estate) u.estate.setLamps(u.lampsOn); else light(u.lampsOn);
}

export const lightsHere = (e: Host) => e.lampsOn && (!e.hifiModel || circuitsOf(e.spec).here(e.here?.room));
export const lightsAt = (u: Pick<Unit, 'estate' | 'lampsOn'>, id: string | undefined) => u.lampsOn && (!u.estate?.hifiModel || circuitsOf(u.estate.spec).litIn(id ?? '', true));
