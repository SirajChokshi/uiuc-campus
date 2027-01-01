

import * as THREE from 'three/webgpu';
import { together } from '../core/together.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { casterOf, type Caster } from './doorpatio-caster.ts';

const G = globalThis as Any;
const AHEAD = 60;
const KEPT = 3;

interface Held { id: string; x: number; z: number; r: number; mesh: THREE.Mesh | null; job: Promise<void> | null; used: number }

export class KeptShade {
  readonly stats = { casting: '', triangles: 0, loaded: 0, failed: 0, drawn: 0 };
  enabled = true;
  private ctx: Ctx;
  private env: Any;
  private of: Any = null;
  private all = new Map<string, Held>();
  private now: Held[] = [];
  private key: Any[] = [];
  private mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  private wait = 0;
  private clock = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.env = ctx.services.env;
    this.mat.name = 'env.keptShade';
  }

  set(on: boolean) { this.enabled = on; this.key = []; this.tick(0); }

  async ready() { this.tick(0); await Promise.all(this.now.map((h) => h.job)); }

  tick(dt: number) {
    const H = (cut.engine as Any)?.hiding;
    if (!H) return;
    if (H !== this.of) this.learn(H);
    if (!this.all.size) return;
    this.clock += dt;
    const S: Any = this.ctx.services, st = S.interiors?.inside ?? null, v = G.__door?.view ?? null, k = this.key;
    if (k[0] !== st || k[1] !== v || k[2] !== H.version || k[3] !== this.env.within) {
      this.key = [st, v, H.version, this.env.within];
      this.choose(H, st, v);
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = 1;
    const p = S.player?.position;
    if (p) for (const h of this.all.values()) if (!h.job && Math.hypot(h.x - p.x, h.z - p.z) < h.r + AHEAD) this.load(h);
  }

  private learn(H: Any) {
    for (const h of this.all.values()) this.free(h);
    this.all.clear(); this.now = []; this.key = []; this.of = H;
    for (const key of H.keys('o:h:') as string[]) {
      const id = key.slice(4), e: Any = this.ctx.assets.get(id), s = e?.extra?.hero;
      if (!Array.isArray(s?.origin)) continue;
      const size = e.scale?.size_m;
      this.all.set(id, { id, x: s.origin[0], z: s.origin[2], r: s.radius ?? (size ? Math.hypot(size[0], size[2]) / 2 : 40), mesh: null, job: null, used: 0 });
    }
  }

  private choose(H: Any, st: Any, v: Any) {
    const want = new Set<Held>(), S: Any = this.ctx.services;
    const add = (id: string | undefined) => { const h = id && this.all.get(id); if (h) want.add(h); };
    const under = (b: string | undefined) => {
      if (!b) return;
      add(S.heroes?.get?.(b)?.id);
      for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === b) add(i.id);
    };
    if (this.enabled && this.env.within) {
      for (const id of this.all.keys()) if (H.isHidden(`h:${id}`)) add(id);
      const c = v?.spec?.carve;
      if (c?.building) { under(c.building); for (const b of c.shells ?? []) under(b); }
    }
    const next = [...want];
    if (next.length === this.now.length && next.every((h, i) => h === this.now[i])) return;
    for (const h of this.now) if (!want.has(h)) h.mesh?.removeFromParent();
    this.now = next;
    for (const h of next) { h.used = this.clock; this.load(h); if (h.mesh) this.ctx.scene.add(h.mesh); }
    this.changed();
  }

  private changed() {
    const on = this.now.filter((h) => h.mesh);
    this.stats.casting = on.map((h) => h.id).join();
    this.stats.triangles = on.reduce((n, h) => n + h.mesh!.geometry.index!.count / 3, 0);
    const cs = this.env.indoor?.rig?.sun?.cascades;
    if (cs) cs.dirty = true;
  }

  private load(h: Held) {
    if (h.job) return;
    const A = this.ctx.assets, read = async (p: string) => { const r = await A.fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); };
    h.used = this.clock;
    h.job = casterOf(A.get(h.id), read, (p, f) => together(p, read, f)).then((c) => {
      if (this.all.get(h.id) !== h) return;
      if (!c) { this.stats.failed++; return; }
      h.mesh = this.meshOf(c); this.stats.loaded++;
      if (this.now.includes(h)) { this.ctx.scene.add(h.mesh); this.changed(); }
      const idle = [...this.all.values()].filter((q) => q.mesh && !this.now.includes(q)).sort((a, b) => a.used - b.used);
      for (let n = idle.length + this.now.length - KEPT; n > 0 && idle.length; n--) this.free(idle.shift()!);
    }, (e) => { this.stats.failed++; console.warn(`[doorpatio] no shade from ${h.id}`, e); });
  }

  private free(h: Held) {
    if (!h.mesh) return;
    h.mesh.removeFromParent(); h.mesh.geometry.dispose();
    h.mesh = null; h.job = null;
  }

  private meshOf({ pos, idx, push }: Caster) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, this.mat);
    m.name = 'env.keptShade'; m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false;
    m.raycast = () => {};
    m.onBeforeShadow = (_r, _o, cam) => {
      const cs = this.env.indoor?.rig?.sun?.cascades;
      if (!cs?.cams.includes(cam)) return;
      g.instanceCount = 1; this.stats.drawn++;
      const e = cam.matrixWorld.elements;
      m.matrixWorld.makeTranslation(-e[8] * push, -e[9] * push, -e[10] * push);
    };
    m.onAfterShadow = () => { g.instanceCount = 0; };
    return m as unknown as THREE.Mesh;
  }
}
