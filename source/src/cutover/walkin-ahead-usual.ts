

import * as THREE from 'three/webgpu';

type Any = any;

const NEXT = 1, USUAL = 2, MAYBE = 4;
const SLICE = 3;
const ROOM = 200;
const IDLE = /^(fx|squirrels)$/;

interface Due { p: Any; chars: number; ib?: number }
interface Inbind {
  stats?: { on?: number }; failed?: boolean;
  q?: { B?: { owed?: Due[]; byCode?: Map<string, Due> } } | null;
  doors?: { door?: { hero?: Any } | null } | null;
  maker?: { ready: boolean; pending?: boolean; within<T>(order: number, kind: string | undefined, f: (one: (m: Any) => Any[]) => T): T; sliced?<T>(order: number, kind: string | undefined, f: (one: (m: Any) => Any[]) => T): T } | null;
}

const codeOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export class Usual {
  readonly rooms: boolean;
  private I: Inbind;
  private todo: Any[] = [];
  private room: Any[] = [];
  private kept: Any[] = [];
  private seen = new WeakMap<object, object>();
  private found: Any[] = [];
  private stand = new THREE.Group();

  constructor(I: Inbind, off: string | null) { this.I = I; this.rooms = !(off ?? '').split(',').includes('-room'); this.stand.name = 'character'; }

  get on() { return !this.I.failed; }

  find(gpu: Any, be: Any) { for (const o of this.I.q!.B!.byCode?.values() ?? []) if (be.has(o.p) && be.get(o.p).pipeline === gpu) return o.p; return null; }

  people(meshes: readonly Any[]) {
    for (const m of meshes) {
      const mat = m?.material;
      if (!m?.isMesh || !mat || Array.isArray(mat) || this.seen.get(m) === mat) continue;
      this.seen.set(m, mat); this.todo.push(m);
    }
  }

  idle(scene: Any, cam: Any) {
    for (const root of scene.children) if (IDLE.test(root.name)) root.traverse((m: Any) => {
      if (m.isMesh && m.material && !Array.isArray(m.material) && m.geometry?.attributes?.position && !(m.castShadow && !m.receiveShadow) && m.layers.test(cam.layers)) this.people([m]);
    });
  }

  sample(meshes: readonly Any[]) {
    const mats = new Set<unknown>();
    this.room = [];
    for (const m of meshes) {
      const mat = m?.material;
      if (!m?.isMesh || !mat || Array.isArray(mat) || mat.visible === false || !m.geometry?.attributes?.position || mats.has(mat) || (m.isInstancedMesh && !m.count)) continue;
      mats.add(mat); this.room.push(m);
      if (this.room.length >= ROOM) break;
    }
  }

  look() {
    const M = this.I.maker;
    if ((!this.todo.length && !this.room.length) || !M?.ready) return;
    if (!this.todo.length) {
      const t0 = performance.now();
      try { (M.sliced ?? M.within).call(M, MAYBE, 'authored', (one) => { while (this.room.length && performance.now() - t0 < SLICE) { const m = this.room.shift(), got = one(m); if (M.pending) { this.room.unshift(m); break; } this.kept.push(...got); } }); }
      catch (e) { console.warn('[walkin] could not look up shaders of an interior', e); this.room = []; }
      return;
    }
    const t0 = performance.now();
    try {
      (M.sliced ?? M.within).call(M, MAYBE, undefined, (one) => {
        while (this.todo.length && performance.now() - t0 < SLICE) {
          const m = this.todo.shift();
          let top = m;
          while (top.parent) top = top.parent;
          const lone = !top.isScene && top.name !== 'character';
          if (lone) top.parent = this.stand;
          try { const got = one(m); if (M.pending) this.todo.unshift(m); else this.found.push(...got); } finally { if (lone) top.parent = null; }
          if (M.pending) break;
        }
      });
    } catch (e) { console.warn('[walkin] could not look up shaders of people', e); this.todo = []; }
  }

  pick(hero: object | null): { p: Any; chars: number }[] {
    const B = this.I.q!.B!, out: { p: Any; chars: number }[] = [];
    for (const p of [...this.found, ...this.kept]) { const o = B.byCode?.get(codeOf(p)); if (o) out.push({ p, chars: o.chars }); }
    const same = !!hero && this.I.doors?.door?.hero === hero;
    for (const o of B.owed!.filter((q) => q.ib !== undefined && q.ib <= USUAL && (q.ib !== NEXT || same)).sort((a, b) => a.ib! - b.ib!)) out.push({ p: o.p, chars: o.chars });
    return out;
  }

  forget() { this.todo = []; this.room = []; this.kept = []; this.found = []; this.seen = new WeakMap(); }
}

export function usualOf(off: string | null = null, I: Inbind | undefined = (globalThis as Any).__inbind): Usual | null {
  return I && !I.failed && I.stats?.on === 1 && Array.isArray(I.q?.B?.owed) ? new Usual(I, off) : null;
}
