import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';
import { Copies } from './copies.ts';
import { assign, Lifetimes, type Kind, type Step } from './plan.ts';
import { latesOf, restsOf } from './rest.ts';
import { Group, Store } from './store.ts';

const LEARN = 3;
const REPLANS = 4;
const SHAPES = 64;

class Slot {
  tex: N; id: number;
  by: N = null;
  lead: N = null;
  path: N[] | null = null;
  rests = false; late = false; host = false;
  group: Group | null = null;
  drawn = -1;
  leads: N[] = [];
  used = false;
  over = false;
  covers = false;
  constructor(tex: N, id: number) { this.tex = tex; this.id = id; }
}

class Seen {
  o: N; t: N; version: number; kids: number;
  ros: N[] = [];
  binds: N[] = [];
  held: N[] = [];
  reads: Slot[] = [];
  writes: Slot[] = [];
  fresh: N[] | null = null;
  id: number;
  deps: N[] = [];
  under = new Set<Seen>();
  ran = -1;
  linked = false;
  constructor(o: N, t: N, id: number) { this.o = o; this.t = t; this.id = id; this.version = o.material.version; this.kids = o.children.length; }
}

const bound = (b: N): N => b.textureNode?.value ?? b._texture;

const plain = (t: N) => t && t.textures?.length === 1 && !t.depthBuffer && !t.stencilBuffer && !(t.samples > 0) && t.depth === 1 &&
  !t.isCubeRenderTarget && !t.isRenderTarget3D && !t.isXRRenderTarget && !t.multiview;

export class Sharing {
  readonly stats = { shared: 0, groups: 0, savedMB: 0, dropped: 0, plans: 0 };
  readonly copies: Copies;
  private on = true;
  private watching = false;
  private r: N;
  private store: Store;
  private graph: N;
  private scene: N;
  private slots = new Map<N, Slot>();
  private life = new Lifetimes<Slot>();
  private seen = new Map<N, Seen[]>();
  private unseen = new WeakMap<object, number>();
  private count = 0;
  private inside = false;
  private inScene = false;
  private frame = -1;
  private frames = 0;
  private again = false;
  private steps: Step<Slot>[] = [];
  private pool: Step<Slot>[] = [];
  private trail: number[] = [];
  private known = new Set<number>();
  private plan: Slot[][] = [];
  private groups = new Map<Slot, Group>();
  private host: Slot;
  private hosts: Slot[] = [];
  private lent: Slot;
  private pending = false;
  private planned = -1; private grown = 0;
  private lateIn = -1;
  private open: N[] = [];
  private stack: (Seen | null)[] = [];
  private byNode = new Map<N, Seen[]>();
  private owners = new Map<N, N>();
  private lives = new Map<N, () => boolean>();
  private computed = new WeakMap<object, Slot[]>();

  static attach(r: N, graph: N, stored: boolean): Sharing | null {
    if (!Store.fits(r) || typeof r._renderScene !== 'function' || !(r._objects?._renderObjects instanceof Set) || !r._nodes?.nodeFrame) return null;
    const pass = graph.pass, t = pass?.renderTarget;
    if (!t || (pass.options?.samples ?? r.samples) !== 0 || t.texture.type !== THREE.HalfFloatType || pass.autoClear === false) return null;
    return new Sharing(r, graph, stored);
  }

  private constructor(r: N, graph: N, stored: boolean) {
    this.r = r; this.graph = graph; this.scene = graph.pass.renderTarget;
    this.store = new Store(r);
    this.copies = new Copies(this.store, this.scene, stored);
    for (const t of this.scene.textures) {
      const h = this.slot(t); h.host = true; h.by = graph.pass;
      this.hosts.push(h); this.groups.set(h, new Group());
    }
    this.host = this.hosts[0];
    this.lent = new Slot({ name: 'scene copy' }, -1); this.lent.host = true;
    this.groups.set(this.lent, this.copies.group);
    this.hosts.push(this.lent);
    for (const rest of restsOf(graph)) if (rest.live) this.lives.set(rest.lead, rest.live);
    for (const rest of restsOf(graph)) for (const n of rest.nodes) { const s = this.slot(n.renderTarget.texture); s.rests = true; s.by = n; s.lead = rest.lead; }
  }

  private watch() {
    const r = this.r, self = this, draw = r._renderScene;
    this.watching = true;
    r._renderScene = function (o: N, cam: N, fb?: boolean) {
      if (self.inScene) return draw.call(r, o, cam, fb);
      const t = r._renderTarget;
      if (!self.inside) {
        const out = draw.call(r, o, cam, fb);
        if (o.isQuadMesh === true && self.on && self.plan.length) self.outside(o, t, out);
        return out;
      }
      if (t === self.scene) {
        self.inScene = true;
        try { return draw.call(r, o, cam, fb); } finally { self.inScene = false; for (const h of self.hosts) self.wrote(h); self.note(self.hosts, []); }
      }
      if (o.isQuadMesh !== true) {
        const out = draw.call(r, o, cam, fb);
        if (t) for (const x of t.textures) self.drop(self.slots.get(x));
        return out;
      }
      const whole = r.autoClear && r.autoClearColor && !t?.scissorTest;
      self.open.push(t); self.stack.push(self.look(o, t, null));
      let out: N;
      try {
        if (t !== null) { const s = self.slots.get(t.textures[0]); if (s !== undefined && s.group !== null) self.before(s); }
        out = draw.call(r, o, cam, fb);
      } finally { self.open.pop(); self.stack.pop(); }
      self.passed(o, t, out, whole);
      return out;
    };
    const compute = r.compute;
    if (typeof compute === 'function') r.compute = function (nodes: N, size?: N) {
      const out = compute.call(r, nodes, size);
      if (!self.inScene) for (const n of Array.isArray(nodes) ? nodes : [nodes]) self.dispatched(n);
      return out;
    };
    const back = r.readRenderTargetPixelsAsync;
    if (typeof back === 'function') r.readRenderTargetPixelsAsync = function (t: N, ...rest: N[]) {
      for (const x of t?.textures ?? []) { const s = self.slots.get(x); if (s?.group) self.drop(s.host ? s.group.owner : s); }
      return back.call(r, t, ...rest);
    };
    const copy = r.copyTextureToTexture;
    if (typeof copy === 'function') r.copyTextureToTexture = function (a: N, b: N, ...rest: N[]) {
      self.drop(self.slots.get(a)); self.drop(self.slots.get(b));
      return copy.call(r, a, b, ...rest);
    };
  }

  offer(by: N, targets: N[], late = true) {
    for (const t of targets) if (plain(t)) { const s = this.slot(t.texture); s.by = by; s.late = late; }
  }

  private slot(tex: N) {
    let s = this.slots.get(tex);
    if (!s) this.slots.set(tex, (s = new Slot(tex, this.slots.size)));
    return s;
  }

  run(draw: () => void) {
    if (!this.watching) this.watch();
    const id = this.r._nodes.nodeFrame.frameId;
    this.again = id === this.frame;
    if (!this.again) {
      this.frame = id; this.frames++;
      if (this.pending) { this.pending = false; this.apply(); }
      this.store.settle(this.scene);
      this.steps.length = this.trail.length = 0;
    }
    const learning = !this.again && this.frames <= LEARN;
    const undo = learning ? restsOf(this.graph).map((q) => q.wake()) : null;
    this.inside = true;
    try { draw(); } finally { this.inside = false; if (undo) for (const u of undo) u(); }
    if (this.again) return;
    if (this.host.drawn !== id) { if (learning) this.frames--; return; }
    let shape = this.trail.length;
    for (let i = 0; i < this.trail.length; i++) shape = (Math.imul(shape, 31) + this.trail[i]) | 0;
    if (learning || !this.known.has(shape)) {
      if (this.known.size >= SHAPES) this.known.clear();
      this.known.add(shape);
      this.learn();
    }
    if (this.frames >= LEARN && this.life.version !== this.planned) this.pending = true;
  }

  set(on: boolean) { this.on = on; this.copies.set(on); this.pending = true; }

  private learn() {
    for (const p of this.steps) {
      const w: N = p.writes[0];
      if (w && !(w instanceof Slot)) { const s = this.slots.get(w); p.writes = s ? [s] : []; }
    }
    const full = (s: Slot) => !s.host && s.by?.isRTTNode === true && s.by.getResolutionScale() === 1;
    const hold = (s: Slot, steps: Step<Slot>[]) => full(s) && steps.some((p) => p.reads.includes(s) && p.writes.some(full));
    this.life.learn(this.steps, (s) => s.rests, hold);
  }

  private kind(s: Slot): Kind | null {
    if (s === this.lent) return { shape: this.shape(s), host: true, spare: true };
    const t = s.tex, rt = t.renderTarget;
    if (!rt || t.format !== THREE.RGBAFormat || t.internalFormat || t.isStorageTexture || (t.type !== THREE.HalfFloatType && t.type !== THREE.UnsignedByteType)) return null;
    if (s.host) return { shape: this.shape(s), host: true };
    if (!s.by || !plain(rt) || rt.textures[0] !== t) return null;
    if (t.generateMipmaps || t.mipmaps?.length) return null;
    if (s.by.isRTTNode && (!s.by.autoResize || (!s.rests && s.by.autoUpdate === false))) return null;
    return { shape: this.shape(s), late: s.late };
  }
  private shape(s: Slot) {
    const t = s === this.lent ? this.scene.texture : s.tex, by = s.by;
    const k = s.host || by?._renderTargetWeights ? 1 : by?.getResolutionScale?.() ?? 0;
    return `${k}:${t.type}:${t.colorSpace}`;
  }

  private apply() {
    const grow = this.grown < REPLANS;
    let next = assign(this.life, (s) => this.kind(s), this.plan);
    if (!grow) next = next.map((g) => g.filter((s) => s.host || this.plan.some((o) => o.includes(s)))).filter((g) => g.length > 1 || g[0]?.host);
    if (this.planned !== this.life.version) { this.grown++; this.stats.plans++; }
    this.planned = this.life.version;
    const want = new Map<Slot, Group>();
    let saved = 0, shared = 0;
    for (const keys of this.on ? next : []) {
      const host = keys.find((s) => s.host);
      let g = host ? this.groups.get(host) : keys.map((s) => s.group).find((q) => q && ![...this.groups.values()].includes(q) && ![...want.values()].includes(q));
      g ??= new Group();
      keys.forEach((s, i) => {
        want.set(s, g!);
        s.leads = [];
        for (const e of keys) if (e !== s && !e.host && this.life.follows(e, s)) { const l = this.leadOf(e, s); if (l && !s.leads.includes(l)) s.leads.push(l); }
        s.covers = keys.some((e) => e !== s && e !== this.lent && this.life.follows(e, s));
        s.over = !!host && host !== this.lent && s !== host;
        if (i > 0) { shared++; saved += s.tex.image.width * s.tex.image.height * (s.tex.type === THREE.HalfFloatType ? 8 : 4); }
      });
    }
    for (const s of this.slots.values()) {
      const g = want.get(s) ?? null;
      if (!g) s.leads = [];
      if (s.host && !g && s.group) continue;
      if (g !== s.group) { this.store.join(s.tex, g); s.group = g; }
    }
    this.plan = next;
    this.stats.shared = shared; this.stats.groups = next.filter((g) => g.length > 1).length; this.stats.savedMB = Math.round(saved / 1048576);
  }

  private leadOf(e: Slot, s: Slot): N {
    const P = e.path ?? [], Q = s.path ?? [];
    if (P.includes(s.tex.renderTarget) || Q.includes(e.tex.renderTarget)) return null;
    if (e.lead) return e.lead === (s.lead ?? s.by) ? null : e.lead;
    let k = 0;
    while (k < P.length && P[k] === Q[k]) k++;
    for (let i = k; i < P.length; i++) { const up = P[i] && this.slots.get(P[i].textures[0]); if (up?.by) return up.lead ?? up.by; }
    return e.by === s.by ? null : e.by;
  }

  private before(s: Slot) {
    if (s.leads.length) this.lead(s.leads);
    const me = this.stack[this.stack.length - 1];
    if (!s.covers) return;
    if (me !== null && me.deps.length) this.lead(me.deps, me.ros[0]);
    if (s.over && this.lateIn !== this.frame) {
      this.lateIn = this.frame;
      for (const l of latesOf(this.graph)) if (l.due()) {
        if (this.host.drawn !== this.frame) this.lead([this.host.by]);
        l.early();
      }
    }
    const e: Slot | null = s.group?.owner ?? null;
    if (e && e !== s && e !== this.lent && e.used && e.drawn === this.frame && this.store.together(e.tex, s.tex) && this.wanted(e, s)) {
      this.drop(s);
      this.store.join(s.tex, null); s.group = null; s.leads = [];
      this.store.settle(this.scene);
    }
  }

  private wanted(e: Slot, s: Slot): boolean {
    const S = this.stack, nf = this.r._nodes.nodeFrame, top = S.length - 1;
    if (e.by === s.by) return S[top]?.reads.includes(e) === true;
    for (let i = top; i >= 0; i--) {
      const a = S[i];
      if (a === null) continue;
      if (a.reads.includes(e)) return true;
      if (i === top) continue;
      for (const d of a.deps) {
        const list = this.byNode.get(d);
        if (list === undefined || d.updateBeforeType !== 'frame') continue;
        const ref = d.updateReference(nf);
        if (ref && nf.updateBeforeMap.get(ref)?.frameId === nf.frameId) continue;
        if (d.isRTTNode && d.autoUpdate === false && d.textureNeedsUpdate === false) continue;
        if (this.lives.get(d)?.() === false) continue;
        for (const q of list) if (this.reaches(q, e, 0)) return true;
      }
    }
    return false;
  }

  private reaches(q: Seen, e: Slot, depth: number): boolean {
    if (q.ran === this.frame) return false;
    if (q.reads.includes(e)) return true;
    if (depth < 16) for (const c of q.under) if (this.reaches(c, e, depth + 1)) return true;
    return false;
  }

  private lead(nodes: N[], ro: N = null) {
    const N_ = this.r._nodes, nf = N_.nodeFrame, was = nf.renderer;
    nf.renderer = this.r;
    try { for (const n of nodes) nf.updateBeforeNode.call(ro && N_.getNodeFrameForRender ? N_.getNodeFrameForRender(ro) : nf, n); } finally { nf.renderer = was; }
  }

  private wrote(s: Slot) {
    s.drawn = this.frame;
    if (s.group) s.group.owner = s;
  }

  private read(s: Slot) {
    const g = s.group;
    if (!g || g.owner === s || (s.rests && s.drawn !== this.frame)) return;
    const o: Slot | null = g.owner;
    if (o && o !== this.lent && !this.store.together(o.tex, s.tex)) return;
    this.drop(s.host ? o : s);
  }

  private drop(s: Slot | null | undefined) {
    if (!s || s === this.lent || this.life.barred.has(s)) return;
    this.life.bar(s);
    if (s.group) { this.stats.dropped++; this.pending = true; console.warn(`[targets] ${s.tex.name || 'a target'} was used out of turn and keeps its own storage`); }
  }

  private note(writes: Slot[], reads: Slot[]) {
    if (this.again) return;
    const i = this.steps.length, p = (this.pool[i] ??= { writes, reads });
    p.writes = writes; p.reads = reads;
    this.steps.push(p);
  }

  private look(o: N, t: N, ctx: N): Seen | null {
    const m = o.material;
    let list = this.seen.get(m);
    if (!list) this.seen.set(m, (list = []));
    let p: Seen | undefined;
    for (let i = 0; i < list.length; i++) { const q = list[i]; if (q.o === o && q.t === t && (ctx === null || q.ros[0].context === ctx)) { p = q; break; } }
    if (p && p.version === m.version && p.kids === o.children.length && this.r._objects._renderObjects.has(p.ros[0])) {
      for (let i = 0; i < p.binds.length; i++) if (bound(p.binds[i]) !== p.held[i]) { p.reads = this.readsOf(p); break; }
      return p;
    }
    if (!ctx) return null;
    if (p) list.splice(list.indexOf(p), 1);
    p = new Seen(o, t, ++this.count);
    const objs = new Set<N>([o, ...o.children]);
    for (const ro of this.r._objects._renderObjects) {
      if (!objs.has(ro.object) || ro.context !== ctx || (ro.object === o && ro.material !== m)) continue;
      p.ros.push(ro);
      for (const bg of ro.getBindings()) for (const b of bg.bindings) if (b.isSampledTexture) p.binds.push(b);
    }
    if (!p.ros.length) return null;
    p.ros.sort((a, b) => (a.object === o ? -1 : b.object === o ? 1 : 0));
    p.reads = this.readsOf(p);
    for (const ro of p.ros) for (const d of ro._nodeBuilderState?.updateBeforeNodes ?? []) {
      if (p.deps.includes(d)) continue;
      p.deps.push(d);
      if (d.isRTTNode) this.owners.set(d.renderTarget, d);
      else if (Array.isArray(d.passes)) for (const x of d.passes) if (x?.isRTTNode) this.owners.set(x.renderTarget, d);
    }
    if (t) for (const x of t.textures) { const s = this.slots.get(x); if (s) p.writes.push(s); }
    if (t && !p.writes.length && plain(t)) p.fresh = [t.textures[0]];
    list.push(p);
    return p;
  }

  private readsOf(p: Seen): Slot[] {
    const out: Slot[] = [];
    p.binds.forEach((b, i) => {
      const x = (p.held[i] = bound(b));
      if (!x?.isRenderTargetTexture) return;
      let s = this.slots.get(x);
      if (!s) {
        const n = b.textureNode, base = n?.isRTTNode ? n.getBase() : null;
        if (base?.autoResize && base.renderTarget?.texture === x && plain(base.renderTarget)) { s = this.slot(x); s.by = base; }
      }
      if (s && !out.includes(s)) out.push(s);
    });
    return out;
  }

  private passed(o: N, t: N, ctx: N, whole: boolean) {
    const p = this.look(o, t, ctx);
    if (!p) {
      if (t) for (const x of t.textures) this.drop(this.slots.get(x));
      else this.blind();
      return;
    }
    let writes = p.writes;
    if (t && !writes.length) {
      const s = this.slots.get(t.textures[0]);
      if (s) writes = p.writes = [s]; else if (p.fresh) writes = p.fresh;
    }
    const up = this.stack[this.stack.length - 1];
    if (up && up !== p) up.under.add(p);
    if (!p.linked) this.link(p);
    p.ran = this.frame;
    for (const s of p.reads) { s.used = true; this.read(s); }
    for (const s of p.writes) { if (!whole) this.drop(s); s.path ??= this.open.slice(); this.wrote(s); }
    this.trail.push(p.id);
    this.note(writes, p.reads);
  }

  private link(p: Seen) {
    const n = p.t && (this.slots.get(p.t.textures[0])?.by ?? this.owners.get(p.t));
    if (!n) { p.linked = !p.t; return; }
    p.linked = true;
    let list = this.byNode.get(n);
    if (!list) this.byNode.set(n, (list = []));
    list.push(p);
  }

  private blind() { if (this.plan.length) for (const g of this.plan) for (const s of g) if (!s.host) this.drop(s); }

  private outside(o: N, t: N, ctx: N) {
    if (this.unseen.get(o.material) === o.material.version) return;
    const p = this.look(o, t, ctx);
    if (!p) { this.unseen.set(o.material, o.material.version); return; }
    for (const s of p.reads) if (s.group) this.drop(s);
    if (t) for (const x of t.textures) { const s = this.slots.get(x); if (s?.group) this.drop(s); }
  }

  private dispatched(n: N) {
    let list = this.computed.get(n);
    if (!list) {
      list = [];
      const groups = this.r._bindings?.has?.(n) ? this.r._bindings.get(n).bindings : null;
      if (!groups) return;
      for (const bg of groups) for (const b of bg.bindings) {
        const x = b.isSampledTexture ? b._texture : null;
        if (!x?.isRenderTargetTexture) continue;
        const s = this.slot(x);
        if (b.store || b.isStorageTexture) this.drop(s); else list.push(s);
      }
      this.computed.set(n, list);
    }
    for (const s of list) {
      if (this.inside) this.read(s); else if (s.group) this.drop(s);
    }
    if (this.inside && list.length) this.note([], list);
  }

  describe() { return this.plan.map((g) => g.map((s) => `${s.tex.name || s.id}@${s.tex.image ? s.tex.image.width + 'x' + s.tex.image.height : ''}`)); }
}
