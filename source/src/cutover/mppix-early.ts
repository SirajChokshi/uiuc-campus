

import type * as THREE from 'three/webgpu';
import { waitingKept } from '../core/kept-images.ts';
import type { Any } from './api.ts';

export const EVERY = 1, GRACE = 1.5;
export const FRAME_BYTES = 2 << 20, FRAME_MS = 1;
export const IN_FLIGHT = 24 << 20;
export const PRESSED = 4 << 20;

export interface Packer { takes(t: THREE.Texture): boolean; owes(t: THREE.Texture): boolean }
export type Source = (give: (t: THREE.Texture, owner?: () => boolean) => void) => void;

export class Early {
  readonly stats = { sent: 0, bytes: 0, waiting: 0, flying: 0, ms: 0, worst: 0, failed: 0 };
  private r: Any;
  private packer: () => Packer | null;
  private sources: Source[] = [];
  private queue: [THREE.Texture, (() => boolean) | undefined][] = [];
  private at = 0;
  private since = new WeakMap<object, number>();
  private tried = new WeakSet<object>();
  private flying: [THREE.Texture, number][] = [];
  private clock = 0;
  private next = 0;
  private debt = 0;
  private room: () => number;
  private now: () => number;
  private waits: (t: THREE.Texture) => number;

  constructor(r: Any, packer: () => Packer | null, room: () => number = () => IN_FLIGHT, now = () => performance.now(), waits = waitingKept) {
    this.r = r; this.packer = packer; this.room = room; this.now = now; this.waits = waits;
  }

  add(s: Source) { this.sources.push(s); }

  private look(P: Packer) {
    this.next = this.clock + EVERY;
    const q: Early['queue'] = [], seen = new Set<object>();
    let bytes = 0;
    for (const s of this.sources) s((t, owner) => {
      const src = t.source;
      if (seen.has(src) || this.tried.has(src)) return;
      seen.add(src);
      const n = t.version > 0 ? this.waits(t) : 0;
      if (!n || !P.takes(t)) return;
      bytes += n;
      const from = this.since.get(src);
      if (from === undefined) this.since.set(src, this.clock);
      else if (this.clock - from >= GRACE) q.push([t, owner]);
    });
    this.queue = q; this.at = 0; this.stats.waiting = bytes;
  }

  step(dt: number) {
    this.clock += dt;
    const P = this.packer();
    if (!P || this.r._isDeviceLost) return;
    if (this.clock >= this.next) this.look(P);
    if (this.flying.length) {
      this.flying = this.flying.filter(([t]) => P.owes(t));
      this.stats.flying = this.flying.reduce((n, f) => n + f[1], 0);
    }
    if (this.at >= this.queue.length) return;
    if (this.debt > 0) { this.debt -= FRAME_BYTES; return; }
    const most = this.stats.flying >= IN_FLIGHT ? 0 : this.room();
    if (this.stats.flying >= most) return;
    const t0 = this.now();
    let sent = 0;
    while (this.at < this.queue.length && sent < FRAME_BYTES && this.stats.flying < most) {
      const [t, owner] = this.queue[this.at++];
      if (owner && !owner()) continue;
      const n = this.waits(t);
      if (!n || this.tried.has(t.source)) continue;
      this.tried.add(t.source);
      try { this.r.initTexture(t); } catch (err) { this.stats.failed++; console.warn('[mppix] cannot upload', err); continue; }
      sent += n; this.stats.sent++; this.stats.bytes += n; this.stats.waiting = Math.max(0, this.stats.waiting - n);
      if (P.owes(t)) { this.flying.push([t, n]); this.stats.flying += n; }
      if (this.now() - t0 > FRAME_MS) break;
    }
    if (this.at >= this.queue.length) { this.queue = []; this.at = 0; }
    if (!sent) return;
    this.debt = Math.max(0, sent - FRAME_BYTES);
    const ms = this.now() - t0;
    this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
  }
}

export function roomIn(b: Any): number {
  if (!b?.active) return IN_FLIGHT;
  if (b.used.gpu > b.limits.gpu.soft) return 0;
  return b.tight() || (b.stage?.() ?? 0) >= 3 ? PRESSED : IN_FLIGHT;
}

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'specularMap', 'specularIntensityMap', 'specularColorMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap'];

function give(mat: Any, to: Parameters<Source>[0], owner: () => boolean) {
  if (Array.isArray(mat)) { for (const m of mat) give(m, to, owner); return; }
  if (mat) for (const k of SLOTS) { const t = mat[k]; if (t?.isTexture) to(t, owner); }
}

export function furniture(lib: Any): Source {
  return (to) => {
    if (!lib?.models?.size) return;
    const rank = (l: Any, i: number, n: number) => (lib.showing?.has(l) ? 0 : i === n - 1 ? 1 : 2);
    for (let want = 0; want < 3; want++) for (const [key, m] of lib.models) {
      if (lib.held && !lib.held.has(key)) continue;
      for (let i = 0; i < m.lods.length; i++) {
        const l = m.lods[i];
        if (l.state !== 'done' || rank(l, i, m.lods.length) !== want) continue;
        const parts = l.parts, owner = () => l.parts === parts && l.state === 'done';
        for (const p of parts) give(p.mat, to, owner);
      }
    }
  };
}
