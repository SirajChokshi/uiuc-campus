
import * as THREE from 'three/webgpu';
import { screened, type Outline } from '../../../core/slim/refused.ts';
import { GLASS_MAPS, named } from '../blur/frontlod-glass-rules.ts';
import { ROOM_NODE, roomDepth } from '../blur/heroreach-room.ts';
import type { Fixture } from '../fixtures.ts';
import { tintOf } from '../kit/spec.ts';

export interface Room { spare(): number; has(t: THREE.Texture): boolean; cap: number }
interface At { x: number; z: number }
export interface Gated { level: number; seen: At; streamed: boolean; state?: Promise<void> }

const PLENTY = 24;
export const GRACE = 2000;
const USUAL = 4;
const GONE = 150;

const far = (a: At, b: At) => Math.hypot(a.x - b.x, a.z - b.z);
const isMarker = (name: string | undefined) => {
  const s = THREE.PropertyBinding.sanitizeNodeName(name ?? '').toLowerCase();
  return s.startsWith('sign_face') || /^collider(?![a-z])|^ucx_/.test(s);
};

type Owner = Pick<Fixture, 'id' | 'tints' | 'oneOff' | 'glow'> & Partial<Pick<Fixture, 'kit' | 'entry'>>;
const isRoom = (name: string | undefined) => ROOM_NODE.test(THREE.PropertyBinding.sanitizeNodeName(name ?? ''));

export function colours(o: Outline, f?: Owner): string[] {
  const g = o.json, scene = g.scenes?.[g.scene ?? 0];
  if (!scene?.nodes || g.skins?.length) return [];
  const glass = f ? (GLASS_MAPS.get(f.id) ?? []).flatMap((m) => (Array.isArray(m?.rules) ? m.rules : [])) : [];
  const roomed = !!f?.kit && !!f.entry && roomDepth(f as Fixture) > 0;
  const out = new Set<string>(), seen = new Set<number>();
  const keyOf = (t: { index: number } | undefined) => {
    const def = t && g.textures?.[t.index], src = def?.extensions?.EXT_texture_webp?.source ?? def?.source;
    return src === undefined ? undefined : o.key(src);
  };
  const walk = (i: number, role?: string) => {
    const n = g.nodes?.[i];
    if (!n || seen.has(i) || isMarker(n.name) || (roomed && isRoom(n.name))) return;
    seen.add(i);
    const own = THREE.PropertyBinding.sanitizeNodeName(n.name ?? '');
    if (/^(tint|emissive)([_.0-9]|$)/i.test(own)) role = own.toLowerCase();
    else if (f?.tints.by.has(own)) role = own;
    const mesh = n.mesh === undefined ? undefined : g.meshes?.[n.mesh];
    if (mesh && !isMarker(mesh.name) && !(roomed && isRoom(mesh.name)) && !n.extensions) for (const p of mesh.primitives ?? []) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined || p.material === undefined) continue;
      const m = g.materials?.[p.material];
      if (!m) continue;
      const name: string = m.name ?? '', split = role && !/^(tint|emissive)/i.test(name) && !f?.tints.by.has(name) ? role : undefined;
      if (glass.some((r) => r.material === undefined || !name || named(r.material, name) || (split && named(r.material, split)))) continue;
      const k = keyOf(m.pbrMetallicRoughness?.baseColorTexture);
      if (k) out.add(k);
      if (f && !split && !m.extensions?.KHR_materials_transmission && (name.startsWith('emissive_') || f.glow.includes(name)) && !tintOf(f.tints, name, f.oneOff)) {
        const lit = keyOf(m.emissiveTexture);
        if (lit) out.add(lit);
      }
    }
    for (const c of n.children ?? []) walk(c, role);
  };
  for (const i of scene.nodes) walk(i);
  return [...out];
}

interface Ticket { l: Gated; o?: Outline; room: Room; need: string[]; stop: AbortController;   go?: () => void; until: number;   brings: string[] }

const REFUSED = Promise.resolve();

export class Refused {
  private tickets = new Map<Gated, Ticket>();
  private away: () => boolean;
  private now: () => number;

  constructor(away: () => boolean, now: () => number = () => performance.now()) { this.away = away; this.now = now; }

  start<T>(f: Owner, l: Gated, room: Room | undefined, start: (signal?: AbortSignal) => Promise<T>): { load: Promise<T>; dropped: () => boolean } {
    if (!room || !l.streamed || room.spare() >= PLENTY) return { load: start(), dropped: () => false };
    const t: Ticket = { l, room, need: [], stop: new AbortController(), until: 0, brings: [] }, signal = t.stop.signal;
    this.tickets.set(l, t);
    const load = screened(signal, (o) => {
      if (signal.aborted || !this.away()) return;
      t.o = o; t.need = colours(o, f);
      const fresh = this.fresh(t);
      if (fresh.length <= room.spare()) { t.brings = fresh; return; }
      t.until = this.now() + GRACE;
      return new Promise<void>((ok) => { t.go = ok; });
    }, () => start(signal));
    const end = () => { if (this.tickets.get(l) === t) this.end(t); };
    load.then(end, end);
    return { load, dropped: () => signal.aborted };
  }

  private fresh(t: Ticket, coming?: Set<string>): string[] {
    coming ??= this.coming();
    const out: string[] = [];
    for (const k of t.need) {
      const id = `${t.room.cap}|${k}`;
      if (coming.has(id)) continue;
      const s = t.o!.shared(k);
      if (s === null || (s && t.room.has(s))) continue;
      out.push(id);
    }
    return out;
  }

  private coming() {
    const all = new Set<string>();
    for (const t of this.tickets.values()) for (const id of t.brings) all.add(id);
    return all;
  }

  private end(t: Ticket) {
    this.tickets.delete(t.l);
    t.go?.(); t.go = undefined;
  }

  private drop(t: Ticket, state?: Promise<void>) { t.l.state = state; t.stop.abort(); this.end(t); }

  pass(at: At) {
    for (const [l, t] of this.tickets) if (t.go && far(l.seen, at) > GONE) this.drop(t);
    if (!this.tickets.size) return;
    const now = this.now(), coming = this.coming();
    let left: number | undefined;
    for (const t of this.tickets.values()) {
      if (!t.go) continue;
      if (now > t.until) { this.drop(t, REFUSED); continue; }
      left ??= t.room.spare() - coming.size * USUAL;
      let fresh: string[];
      try { fresh = this.fresh(t, coming); } catch { fresh = []; }
      if (fresh.length && fresh.length > left) continue;
      left -= fresh.length * USUAL;
      for (const id of fresh) coming.add(id);
      t.brings = fresh;
      const go = t.go; t.go = undefined; go();
    }
  }

  static holds(l: Gated) { return l.state === REFUSED; }

  static forget(l: Gated, at: At) { if (l.state === REFUSED && far(l.seen, at) > GONE) l.state = undefined; }

  clear(chains: Iterable<{ levels: Gated[]; base: { fx: { oneOff: boolean } } }>) {
    for (const t of [...this.tickets.values()]) if (t.go) this.drop(t);
    for (const c of chains) if (c.base.fx.oneOff) for (const l of c.levels) if (l.state === REFUSED) l.state = undefined;
  }
}
