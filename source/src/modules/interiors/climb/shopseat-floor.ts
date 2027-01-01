import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea, rectOf, segDist, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { isBackstage } from '../plan.ts';
import { Cells, square } from './shopseat-grid.ts';

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export interface Span { u0: number; u1: number; v0: number; v1: number }

export class Face {
  ax: 0 | 1; sg: number;
  constructor(F: Frame2, yaw: number) {
    const [x, z] = yawForward((Number(yaw) || 0) - F.angle);
    this.ax = Math.abs(x) > Math.abs(z) ? 0 : 1; this.sg = (this.ax ? -z : -x) < 0 ? -1 : 1;
  }
  u(p: XZ) { return p[1 - this.ax]; }
  v(p: XZ) { return p[this.ax] * this.sg; }
  at(u: number, v: number): XZ { return this.ax ? [u, v * this.sg] : [v * this.sg, u]; }
  rect(s: Span) { return rectOf([this.at(s.u0, s.v0), this.at(s.u1, s.v1)]); }
  span(b: Rect): Span { const p: XZ = [b.x0, b.z0], q: XZ = [b.x1, b.z1], m = this.v(p), n = this.v(q); return { u0: this.u(p), u1: this.u(q), v0: Math.min(m, n), v1: Math.max(m, n) }; }
}

export interface Room { r: InteriorRoom; p: Polygon; box: Rect; area: number; kind: Kind; moved?: boolean }
export interface Op { o: InteriorOpening; at: XZ }

export class Sheet {
  L: InteriorLayout; f: InteriorFloor; F: Frame2; rooms: Room[]; ops: Op[];
  pins: { e: Entrance; id: string }[] = [];
  constructor(L: InteriorLayout, f: InteriorFloor, F: Frame2) {
    this.L = L; this.f = f; this.F = F;
    this.rooms = f.rooms.filter((r) => r?.polygon?.[0]?.length).map((r) => this.make({ ...r }, F.polyToLocal(r.polygon), false));
    this.ops = (f.openings ?? []).filter((o) => o?.at).map((o) => ({ o: { ...o }, at: this.to(o.at) }));
  }
  to(p: XZ) { return this.F.toLocal(p[0], p[1]); }
  make(r: InteriorRoom, p: Polygon, moved = true): Room { return { r, p, box: rectOf(p[0]), area: polyArea(p), kind: normKind(r.kind, this.L.kind), moved }; }
  get(id: string) { return this.rooms.find((q) => q.r.id === id); }
  at(p: XZ) { let best: Room | undefined; for (const q of this.rooms) if (q.r.kind !== 'void' && (!best || q.area < best.area) && inPoly(q.p, p[0], p[1])) best = q; return best; }
  verge(A: Face, u: number, v: number) {
    for (let d = -1.5; d < 5; d += 0.25) { const q = this.at(A.at(u, v + d)); if (q) return Math.max(v + d - 0.25, A.span(q.box).v0); }
    return NaN;
  }
  hall(q: Room) { return isCirculation(q.kind) && !q.r.unit && !q.r.tenant; }
  core(q: Room) { return q.kind === 'stairs' || q.kind === 'elevator' || (this.f.links ?? []).some((l) => inPoly(q.p, ...this.to(l.at))); }
  free(q: Room, dressed = false) { return !this.core(q) && !q.r.unit && !q.r.home && !q.r.verified && (dressed || !q.r.space) && !q.r.furniture?.length && q.r.kind !== 'void' && q.r.kind !== 'stage' && q.r.kind !== 'pool'; }
  uid(s: string) { let i = 1; while (this.get(`${s}-${i}`)) i++; return `${s}-${i}`; }

  exchange(a: Room, b: Room) {
    const A = { ...b.r, id: a.r.id, polygon: a.r.polygon }, B = { ...a.r, id: b.r.id, polygon: b.r.polygon };
    for (const [q, r, was] of [[a, A, b.area], [b, B, a.area]] as const) {
      if (r.capacity) r.capacity = Math.max(1, Math.round((r.capacity * q.area) / was));
      q.r = r; q.kind = normKind(r.kind, this.L.kind);
    }
  }

  recut(pool: Room[], plots: { r: InteriorRoom; at: Rect[] }[], gone: Set<Room> = new Set(), spare?: InteriorRoom, least = 12, whole = false): boolean {
    if (!pool.every((q) => square(q.p))) return false;
    const src = pool.slice().sort((a, b) => a.area - b.area), C = new Cells(src.map((q) => q.p), plots.flatMap((p) => p.at));
    const who: InteriorRoom[] = [], lab = new Map<string, number>();
    const of = (r: InteriorRoom) => { let l = lab.get(r.id); if (l === undefined) { lab.set(r.id, (l = who.length)); who.push(r); } return l; };
    const SPARE = -2;
    for (let k = 0; k < C.label.length; k++) if (C.src[k] >= 0) { const q = src[C.src[k]]; C.label[k] = gone.has(q) ? SPARE : of(plots.find((p) => p.r.id === q.r.id)?.r ?? q.r); }
    const taken = new Set<number>();
    const done = new Uint8Array(C.label.length);
    for (const p of plots) {
      const l = of(p.r);
      for (let k = 0; k < C.label.length; k++) {
        if (C.src[k] < 0 || done[k]) continue;
        const [x, z] = C.mid(k);
        if (p.at.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)) { C.label[k] = l; done[k] = 1; }
      }
      taken.add(l);
    }
    if (spare) C.swap(SPARE, of(spare));
    else for (const p of C.pieces().list) {
      if (p.label !== SPARE) continue;
      const by = new Map<number, number>();
      for (const s of C.seams()) { const o = s.left === SPARE ? s.right : s.right === SPARE ? s.left : -1; if (o >= 0) by.set(o, (by.get(o) ?? 0) + s.len); }
      const to = [...by].sort((a, b) => b[1] - a[1])[0];
      if (!to) return false;
      for (const k of p.cells) C.label[k] = to[0];
    }
    const hallish = (l: number) => isCirculation(normKind(who[l].kind, this.L.kind));
    if (whole) {
      const left = C.pieces().list;
      for (const q of pool) if (this.hall(q)) {
        const bits = left.filter((p) => p.label === of(q.r)).sort((a, b) => b.area - a.area);
        if (!bits.length || bits[0].area < 4 || bits.slice(1).some((p) => p.area > 1)) return false;
      }
    }
    C.tidy((l) => (hallish(l) ? 4 : taken.has(l) ? 8 : least));
    const made: Room[] = [];
    for (let l = 0; l < who.length; l++) {
      if (C.total(l) <= 0) { if (taken.has(l)) return false; continue; }
      const p = C.shape(l);
      if (!p) return false;
      const r = { ...who[l] }, old = this.get(r.id), q = this.make(r, p);
      if (old && r.capacity && old.area > 0) r.capacity = Math.max(1, Math.round((r.capacity * q.area) / old.area));
      made.push(q);
    }
    const ids = new Set([...pool.map((q) => q.r.id), ...made.map((q) => q.r.id)]);
    const was = this.rooms;
    this.rooms = [...this.rooms.filter((q) => !pool.includes(q)), ...made];
    this.mend(ids, whole ? was : []);
    return true;
  }

  shared(a: Room, b: Room) {
    const out: { a: XZ; b: XZ; len: number }[] = [];
    if (a.box.x0 > b.box.x1 + 0.3 || b.box.x0 > a.box.x1 + 0.3 || a.box.z0 > b.box.z1 + 0.3 || b.box.z0 > a.box.z1 + 0.3) return out;
    for (const R of a.p) for (let i = 0; i < R.length; i++) {
      const p = R[i], q = R[(i + 1) % R.length], L = gap(p, q);
      if (L < 0.8) continue;
      const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
      for (const S of b.p) for (let j = 0; j < S.length; j++) {
        const m = S[j], n = S[(j + 1) % S.length];
        const off = (c: XZ) => Math.abs((c[0] - p[0]) * dz - (c[1] - p[1]) * dx), t = (c: XZ) => (c[0] - p[0]) * dx + (c[1] - p[1]) * dz;
        if (off(m) > 0.25 || off(n) > 0.25) continue;
        const t0 = Math.max(0, Math.min(t(m), t(n))), t1 = Math.min(L, Math.max(t(m), t(n)));
        if (t1 - t0 >= 0.8) out.push({ a: [p[0] + dx * t0, p[1] + dz * t0], b: [p[0] + dx * t1, p[1] + dz * t1], len: t1 - t0 });
      }
    }
    return out.sort((m, n) => n.len - m.len);
  }
  around(a: Room) { return this.rooms.filter((b) => b !== a && b.r.kind !== 'void').map((b) => ({ b, e: this.shared(a, b)[0] })).filter((n) => n.e); }
  doorsOf(a: Room) { return this.ops.filter((q) => q.o.between?.includes(a.r.id)); }
  joined(a: Room, b: Room) { return this.ops.some((q) => q.o.between?.includes(a.r.id) && q.o.between.includes(b.r.id)); }
  door(a: Room, b: Room, e = this.shared(a, b)[0], o: { open?: boolean; width?: number; t?: number } = {}) {
    if (!e) return;
    const t = o.t ?? 0.5, at: XZ = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const yaw = yawFromDir(e.b[1] - e.a[1], e.a[0] - e.b[0]) + this.F.angle;
    this.ops.push({ at, o: { at: this.F.toWorld(...at), yaw, width: o.width ?? (o.open ? Math.max(1.6, e.len - 0.4) : 1.3), kind: o.open ? 'open' : 'door', between: [a.r.id, b.r.id] } });
  }
  mend(ids: Set<string>, was: Room[] = []) {
    this.ops = this.ops.filter((q) => {
      const ids2 = q.o.between;
      if (!ids2 || ids2.length !== 2 || !ids2.some((i) => ids.has(i))) return true;
      const a = this.get(ids2[0]), b = this.get(ids2[1]);
      if (!a || !b || a === b) return false;
      const on = (m: Room | undefined, n: Room | undefined) => (m && n ? this.shared(m, n).find((e) => segDist(q.at[0], q.at[1], e.a, e.b).d < 0.4) : undefined);
      const old = on(was.find((r) => r.r.id === ids2[0]), was.find((r) => r.r.id === ids2[1])), still = old && on(a, b);
      if (old && still && Math.abs(old.len - still.len) < 0.05 && gap(old.a, still.a) + gap(old.b, still.b) < 0.1) return true;
      const es = this.shared(a, b).filter((e) => e.len >= 1.5);
      if (!es.length) return false;
      const e = es.find((s) => segDist(q.at[0], q.at[1], s.a, s.b).d < 0.4) ?? es[0], m = Math.min(0.9, e.len / 2) / e.len;
      const t = Math.min(1 - m, Math.max(m, segDist(q.at[0], q.at[1], e.a, e.b).t));
      q.at = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
      q.o = { ...q.o, at: this.F.toWorld(...q.at), width: Math.min(q.o.width, e.len - 0.2) };
      return true;
    });
  }
  connect() {
    for (const a of this.rooms) {
      if (!a.moved) continue;
      const near = this.around(a).filter((n) => n.e.len >= 1.6);
      if (this.hall(a)) { for (const n of near) if (this.hall(n.b) && !this.joined(a, n.b)) this.door(a, n.b, n.e, { open: true }); continue; }
      if (this.doorsOf(a).length) continue;
      const n = near.filter((n) => this.hall(n.b)).sort((m, n) => n.e.len - m.e.len)[0];
      if (n) this.door(a, n.b, n.e);
    }
  }
  close(a: Room) {
    for (const q of this.doorsOf(a)) {
      const b = this.get(q.o.between!.find((i) => i !== a.r.id) ?? '');
      if (q.o.kind === 'open' && b && !(b.r.tenant && b.r.tenant === a.r.tenant)) q.o = { ...q.o, kind: 'door', width: 1.4 };
    }
  }
  exitRoom(q: Op) {
    const near = this.rooms.filter((r) => r.r.kind !== 'void').map((r) => ({ r, d: edgeDist(r.p, q.at[0], q.at[1]) })).sort((m, n) => m.d - n.d)[0];
    return near && near.d <= 2 ? near.r : undefined;
  }
  unexit(rooms: Room[]) {
    this.ops = this.ops.filter((q) => q.o.kind !== 'exit' || !rooms.includes(this.exitRoom(q)!));
  }
  exit(at: XZ, e: Entrance, width = 1.8) { this.ops.push({ at, o: { at: this.F.toWorld(...at), yaw: e.yaw, width, kind: 'exit' } }); }
  exitInto(room: Room, e: Entrance, width = 1.8) {
    const p = this.to(e.at), R = room.p[0];
    let best: { at: XZ; d: number } | undefined;
    for (let i = 0; i < R.length; i++) {
      const a = R[i], b = R[(i + 1) % R.length], L = gap(a, b);
      if (L < width + 0.6) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, m = width / 2 + 0.4;
      for (const s of [Math.min(L - m, Math.max(m, segDist(p[0], p[1], a, b).t * L)), L / 2]) {
        const at: XZ = [a[0] + dx * s, a[1] + dz * s], d = gap(at, p);
        const side = inPoly(room.p, at[0] - dz * 0.4, at[1] + dx * 0.4) ? 1 : -1;
        const clear = [-0.8, 0, 0.8].every((o) => !this.at([at[0] + dx * o + dz * side * 0.6, at[1] + dz * o - dx * side * 0.6]) && inPoly(room.p, at[0] + dx * o - dz * side * 1.5, at[1] + dz * o + dx * side * 1.5));
        if (clear && (!best || d < best.d)) best = { at, d };
      }
    }
    if (best) { this.exit(best.at, e, width); this.pins.push({ e, id: room.r.id }); }
    return !!best;
  }
  result(): InteriorFloor {
    return { ...this.f, rooms: this.rooms.map((q) => (q.moved ? { ...q.r, polygon: this.F.polyToWorld(q.p) } : q.r)), openings: this.ops.map((q) => q.o) };
  }
}
export const isPublic = (q: Room) => !isBackstage(q.kind) && q.kind !== 'garage';
