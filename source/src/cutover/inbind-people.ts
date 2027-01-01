import * as THREE from 'three/webgpu';
import { sideTurn } from '../core/seamless/ldqtside-hold.ts';
import type { Ctx } from '../core/types.ts';
import { kitLevel } from '../modules/characters/kit/assemble.ts';
import { Fade } from '../modules/player/steadyview/fade.ts';
import type { Any } from './api.ts';
import type { Enclosed } from './inbind-api.ts';
import { drawable, type Maker } from './inbind-build.ts';
import { Shares, makeOf, makes, type Look, type Make } from './inbind-cast.ts';
import { INNER, LIKELY, MAYBE, NEXT, USUAL, codeOf, type Queue } from './inbind-queue.ts';



const EASE = { still: [3, 60], moving: [12, 250], near: [2, 40] } as const;
const MOST = 16;
const PATIENCE = 30000, WAITED = 10000;
const AGAIN = 3, PAUSE = 5000;

interface Job { m: Any; order: number; share?: number; seen?: Set<string>; into?: Any[]; late?: boolean; end?: () => void; lone?: boolean;
  kept?: Any[]; own?: boolean }
const MARKS = 'fx:decals';
export const seldom = (root: string, m: Any) => root === 'fx' && (m.name === 'fx:chips' || m.name === 'fx:wallmarks');
const ENCLOSED = 8;

const single = (d: Any) => { const m = new THREE.Mesh(d.geometry, d.material); m.userData.slot = 0; m.receiveShadow = true; return m; };
function batch(d: Any) {
  const g = new THREE.InstancedBufferGeometry();
  for (const k in d.geometry.attributes) g.setAttribute(k, d.geometry.attributes[k]);
  g.setIndex(d.geometry.index);
  g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  g.instanceCount = 1;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const m = new THREE.Mesh(g, d.material);
  m.frustumCulled = false; m.receiveShadow = true;
  return m;
}

export function rosterOf(ctx: Ctx): { R: Any; C: Any; me: Any } | null {
  const S: Any = ctx.services, me = S.player?.character, drawn = S.characters?.drawn?.();
  const R = me?.R ?? drawn?.bodies?.find((b: Any) => b?.R)?.R;
  return R?.wardrobe?.models && typeof R.singleModel === 'function' ? { R, C: drawn?.crowds ?? null, me } : null;
}

function masked<T>(m: Any, f: () => T): T {
  const mat = m.material;
  if (!mat?.isNodeMaterial || mat.maskNode || mat.colorWrite === false) return f();
  new Fade().set(m, 1, 0);
  try { return f(); } finally { mat.maskNode = null; delete mat.userData.indoorFade; mat.needsUpdate = true; }
}

export class Folk {
  readonly stats = { fetched: 0, usual: 0, rare: 0, body: 0, enclosed: 0 };
  private ctx: Ctx;
  private maker: Maker;
  private q: Queue;
  private todo: Job[] = [];
  private next = 0;
  private begun = false;
  private shares = new Shares<string>();
  private pipes = new Map<string, Any>();
  private built = 0;
  private fetching = 0;
  private until = 0;
  private usual: Any[] = [];
  private body: { of: Any; level: number; pipes: Any[]; meshes: Any[] } | null = null;
  enclosed: Enclosed | null = null;
  effects = false;
  private lone: { m: Any; code: string }[] = [];
  private inner = new Map<Any, Any[]>();
  private innerBuilt = 0;

  constructor(ctx: Ctx, maker: Maker, q: Queue) { this.ctx = ctx; this.maker = maker; this.q = q; }

  get sampling() { return performance.now() < this.until && (this.fetching > 0 || this.todo.some((j) => !!j.seen)); }

  wanted(body: boolean): Any[] { return body && this.body ? [...this.body.pipes, ...this.usual] : this.usual; }

  private begin() {
    const got = rosterOf(this.ctx);
    if (!got) return false;
    this.begun = true;
    const { R, C } = got;
    const flock = C?.flock?.mesh?.(0);
    if (flock) this.todo.push({ m: flock, order: USUAL });
    for (const o of C?.root?.children ?? []) if (o.geometry?.attributes?.aAt) { this.todo.push({ m: o, order: USUAL }); break; }
    if (this.effects) for (const o of this.ctx.scene.children) if (o.name === 'fx') for (const m of o.children) if (m.name === MARKS) this.todo.push({ m, order: USUAL });
    const list = this.sample(R, C);
    if (!list.length) {
      try { this.todo.push({ m: single(R.single(1, 0)), order: USUAL, lone: true }); } catch {   }
    }
    const held = [...(R.clips?.clips?.values?.() ?? [])].map((c: Any) => c.clip?.held).filter(Boolean);
    const item = held.find((h: Any) => h.item === 'phone') ?? held[0];
    if (item) {
      const d = R.held({ anim: { held: item } }, false)?.list?.[0];
      if (d) this.todo.push({ m: single(d), order: USUAL, late: true, lone: true });
    }
    const steps = C?.budget?.mass?.length ?? 0, far = steps > 1 ? C.flock?.mesh?.(steps - 1) : null;
    if (far && far.material !== flock?.material) this.todo.push({ m: far, order: USUAL, late: true });
    const gen = list.length && C ? R.cache?.get?.('c:2')?.[0] : null;
    if (gen) this.todo.push({ m: batch(gen), order: USUAL, late: true });
    const many = item && R.held({ anim: { held: item } }, true)?.list?.[0];
    if (many) this.todo.push({ m: batch(many), order: LIKELY, late: true });
    void this.fetch(R, C, list);
    return true;
  }

  private level(m: Any, C: Any): number {
    const steps = C?.budget?.close;
    if (m.kit && steps?.length && typeof C.close?.levelFor === 'function') return C.close.levelFor(m, steps[0][2]);
    if (steps?.length && typeof C.close?.levelFor === 'function') {
      for (let i = steps.length - 1; i >= 0; i--) { const l = C.close.levelFor(m, steps[i][2]); if (l >= 0) return l; }
      return -1;
    }
    return m.levels[Math.min(1, m.levels.length - 1)] ?? -1;
  }

  private sample(R: Any, C: Any): Make<Any>[] {
    const looks: Look<Any>[] = [];
    for (const m of R.wardrobe.models) {
      if (!m.common || m.role === 'player' || m.retired) continue;
      const level = this.level(m, C);
      if (level < 0) continue;
      const e: Any = this.ctx.assets?.get?.(m.id), lod = e?.lods?.find((l: Any) => l.level === level) ?? e?.lods?.[0];
      let draped = false;
      for (const ps of m.lods.values()) for (const p of ps) if (p.geometry?.attributes?.aDrape) draped = true;
      const here = m.kit ? m.lods.has(level) : [...m.lods.keys()].some((l: number) => l < m.far || m.levels.length === 1);
      looks.push({ m, role: m.role, job: m.job, family: !!m.kit, featured: e?.extra?.featured === true, make: makeOf(e?.path, lod?.draw_calls, draped, !!m.kit), cost: lod?.bytes ?? lod?.triangles ?? 0, here });
    }
    return makes(looks);
  }

  private async fetch(R: Any, C: Any, list: Make<Any>[]) {
    this.fetching += list.length; this.until = performance.now() + WAITED;
    const todo = list.slice();
    const run = async () => {
      for (let g = todo.shift(); g; g = todo.shift()) {
        let got = true;
        try { got = await this.one(R, C, g); } catch (e) { console.warn('[inbind] could not sample a look', e); }
        this.fetching--;
        if (!got) void this.later(R, C, g);
      }
    };
    await Promise.all([run(), run()]);
  }

  private async later(R: Any, C: Any, g: Make<Any>) {
    for (let i = 0; i < AGAIN; i++) {
      await new Promise((ok) => setTimeout(ok, PAUSE));
      try { if (await this.one(R, C, g)) return; } catch { return; }
    }
  }

  private async one(R: Any, C: Any, g: Make<Any>) {
    await sideTurn('indoor');
    const m = g.pick.m, stock = C?.close?.stock;
    const level: number = m.kit ? this.level(m, C) : [...m.lods.keys()].filter((l: number) => l < m.far).sort((a: number, b: number) => b - a)[0] ?? this.level(m, C);
    if (!m.lods.has(level)) {
      if (!stock?.get) return true;
      if (stock.seen.size >= stock.max && !m.kit) return false;
      this.stats.fetched++;
      stock.get(m, level, C.close.clock ?? 0);
      let t: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([Promise.resolve(m.load(level)).catch(() => null), new Promise((ok) => { t = setTimeout(ok, PATIENCE); })]);
      clearTimeout(t);
    }
    const pieces = m.lods.get(level);
    if (!pieces) return false;
    const list: Any[] = R.singleModel(m, level, kitLevel(pieces)?.all ?? pieces), seen = new Set<string>();
    await new Promise<void>((end) => {
      const jobs: Job[] = list.map((d) => ({ m: single(d), order: MAYBE, share: g.share, seen }));
      jobs.push({ m: null, order: MAYBE, end });
      const at = this.todo.findIndex((j) => j.late);
      this.todo.splice(at < 0 ? this.todo.length : at, 0, ...jobs);
    });
    return true;
  }

  enclose(sure: boolean, body: boolean) {
    const E = this.enclosed;
    if (!E) return;
    const order = sure ? NEXT : INNER;
    if (sure) for (const j of this.todo) if (j.kept) j.order = NEXT;
    const own: Any[] = body && this.body ? this.body.meshes : [];
    const list = [...own, ...this.lone.slice().sort((a, b) => this.shares.get(b.code) - this.shares.get(a.code)).map((l) => l.m)];
    const add: Job[] = [];
    for (const m of list) {
      const had = this.inner.get(m);
      if (had) { for (const p of had) this.q.want(p, order); continue; }
      const mine = own.includes(m);
      if (!mine && this.innerBuilt >= ENCLOSED) continue;
      const pipes: Any[] = [];
      this.inner.set(m, pipes);
      let takes = false;
      try { takes = !!E.takes(m.material); } catch {   }
      if (takes) add.push({ m, order, kept: pipes, own: mine, late: !sure });
    }
    if (sure) this.todo.unshift(...add); else this.todo.push(...add);
  }

  showBody(order = NEXT) {
    const got = rosterOf(this.ctx), model = got?.me?.member?.model;
    if (!got || !model) return;
    const level = Math.min(...model.lods.keys());
    if (!this.body || this.body.of !== model || this.body.level !== level) {
      const pieces = model.lods.get(level);
      if (!pieces) return;
      const meshes: Any[] = got.R.singleModel(model, level, pieces).map(single);
      const b = (this.body = { of: model, level, pipes: [] as Any[], meshes });
      const jobs = meshes.map((m) => ({ m, order, into: b.pipes }));
      if (order === NEXT) this.todo.unshift(...jobs); else this.todo.push(...jobs);
    } else if (order === NEXT) for (const j of this.todo) if (j.into === this.body!.pipes) j.order = NEXT;
    for (const p of this.body!.pipes) this.q.want(p, order);
  }

  tick(still: boolean, near: boolean) {
    const now = performance.now();
    if (now < this.next || !this.maker.ready) return;
    if (!this.begun && !this.begin()) { this.next = now + 1000; return; }
    let built = false;
    const t0 = now, how = this.next === 0 && still && near ? 'within' : 'sliced';
    if (how === 'sliced' && this.next === 0) this.next = 1;
    while (this.todo.length && !built && performance.now() - t0 < 4) {
      const j = this.todo.shift()!;
      if (!j.m) { j.end?.(); continue; }
      if (!drawable(j.m, this.ctx.camera)) continue;
      if (j.kept) {
        if (this.innerBuilt >= ENCLOSED && !j.own) { this.inner.delete(j.m); continue; }
        const run = () => this.maker[how](j.order, 'generated', (one) => one(j.m), this.enclosed!.lights);
        const got = j.own ? masked(j.m, run) : run();
        if (this.maker.pending) { this.todo.unshift(j); return; }
        j.kept.push(...got);
        built = this.maker.built;
        if (built) { this.innerBuilt++; this.stats.enclosed++; }
        continue;
      }
      if (this.built >= MOST && !j.into) continue;
      const run = () => this.maker[how](j.order, undefined, (one) => one(j.m));
      const pipes = j.into ? masked(j.m, run) : run();
      if (this.maker.pending) { this.todo.unshift(j); return; }
      built = this.maker.built;
      if (j.lone) this.lone.push({ m: j.m, code: '' });
      if (built && !j.into) this.built++;
      if (j.into) { j.into.push(...pipes); this.stats.body += pipes.length; }
      else if (j.order === USUAL) this.usual.push(...pipes);
      if (j.seen) for (const p of pipes) {
        const k = codeOf(p);
        if (j.seen.has(k)) continue;
        j.seen.add(k);
        const before = this.shares.usual(k), fresh = !this.pipes.has(k);
        this.pipes.set(k, p); this.shares.add([k], j.share!);
        if (fresh) this.stats.rare++;
        if (!before && this.shares.usual(k)) { this.stats.usual++; this.stats.rare--; this.q.want(p, USUAL); this.usual.push(p); this.lone.push({ m: j.m, code: k }); }
      }
    }
    if (built) { const [ease, least] = near ? EASE.near : still ? EASE.still : EASE.moving; this.next = performance.now() + Math.max(least, (performance.now() - t0 + this.maker.spent) * ease); }
  }
}
