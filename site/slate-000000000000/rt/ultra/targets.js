// Less memory for the ultra path's render targets. ?targets=0 turns it off at load.
//
// 1. Baseline targets that ultra never draws into are not allocated: dropped AO, reflections and SMAA get 1x1
//    stand-ins, and baseline post is built only if no post plugin is running.
// 2. Targets that plugins make with G.tex in `resize` and use only through G.draw share memory when their
//    lifetimes do not overlap. Lifetimes come from the draws declared in `resize`:
//    - scratch: cleared, then read by later draws of the same plugin, with no cycle.
//    - result: a full-size rgba16float target that a mid or hdr plugin with `chain` clears and never reads, so it
//      can only be handed on, and such results are scratch by contract. Each frame it goes into whichever image
//      target is free: `color`, `lit` or a spare.
//    A target read before it was written in a frame, or used outside its plugin's stages, gets memory of its own
//    and keeps what it held, or is drawn again when that was overwritten.
//    `G.tex(label, w, h, format, { persist: true })` or `persist: true` on a plugin opts out.
import { BPP } from '../shade-gpu.js';

const STAGES = ['pre', 'mid', 'hdr', 'post'];
const HDR = 'rgba16float';
const bytes = (w, h, f, mips = 1) => { let n = 0; for (let i = 0; i < mips; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * (BPP[f] ?? 4); return n; };
const dim = (v) => Math.max(1, Math.floor(v));

/** Whether texture `name` can affect what entry point `fs` of `code` returns. Reads scaled by zero do not count. */
export function reaches(code, name, entry = 'fs') {
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    .replace(new RegExp(`textureSample\\w*\\(\\s*${name}\\s*,(?:[^()]|\\([^()]*\\))*\\)(?:\\.[xyzwrgba]+)?\\s*\\*\\s*0(?:\\.0*)?\\s*;`, 'g'), '0;');
  const fns = new Map();
  for (const m of src.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    let i = src.indexOf('{', m.index), depth = 0; const at = i;
    if (i < 0) return true;
    for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && !--depth) break; }
    fns.set(m[1], src.slice(at, i));
  }
  if (!fns.has(entry)) return true;
  const seen = new Set([entry]), todo = [entry];
  while (todo.length) {
    for (const [w] of fns.get(todo.pop()).matchAll(/\b[A-Za-z_]\w*\b/g)) {
      if (w === name) return true;
      if (fns.has(w) && !seen.has(w)) { seen.add(w); todo.push(w); }
    }
  }
  return false;
}

export function createTargets(Q, plugs, drop, passes) {
  if (Q.get('targets') === '0') return null;
  const inPlace = drop.has('composite') && !passes.composite;
  const idle = [];
  if (drop.has('ao') || inPlace) idle.push(/^(ao\d|w\d)$/);
  if (drop.has('ssr') || inPlace) idle.push(/^ssr/);
  if (drop.has('smaa')) idle.push(/^(edges|weights)$/);
  if (inPlace) idle.push(/^lit$/);
  const deferred = plugs.some((p) => p.post) && plugs.some((p) => p.post && p.sw.on);
  const S = { saved: 0, inner: null, api: null, wake: null, pano: null, panoUsed: false, panoSeen: false, freed: 0 };

  const api = {
    /** Called with the baseline's Gpu before any plugin sees it. */
    watch(G) {
      S.inner = G;
      const tex = G.tex.bind(G), pass = G.pass.bind(G), upload = G.upload.bind(G);
      G.tex = (label, w, h, format, o = {}) => {
        if (o.keep || !idle.some((r) => r.test(label))) return tex(label, w, h, format, o);
        S.saved += bytes(dim(w), dim(h), format, o.mips);
        const e = 1 << ((o.mips ?? 1) - 1);
        return tex(label, e, e, format, o);
      };
      // The photographed sky is uploaded once the passes that could read it are known.
      G.upload = (label, w, h, format, data, ...rest) => {
        if (label !== 'pano' || rest.length) return upload(label, w, h, format, data, ...rest);
        const o = { t: null, w, h, n: 0, format, mips: 1, view: null };
        S.pano = { o, w, h, format, data };
        return o;
      };
      G.pass = (label, code, ...rest) => {
        if (S.pano && /\bvar\s+pano\s*:/.test(code)) { S.panoSeen = true; if (reaches(code, 'pano')) S.panoUsed = true; }
        return pass(label, code, ...rest);
      };
      const ready = G.ready.bind(G);
      G.ready = () => {
        const P = S.pano;
        if (P) {
          S.pano = null;
          const dead = S.panoSeen && !S.panoUsed;
          const r = dead ? upload('pano', 1, 1, P.format, new Uint16Array(4)) : upload('pano', P.w, P.h, P.format, P.data);
          if (dead) S.freed += bytes(P.w, P.h, P.format);
          Object.assign(P.o, r);
        }
        return ready();
      };
    },

    /** Baseline post and SMAA for targets T. `make` builds them into T.P and T.A. */
    post(T, make) {
      S.wake = null;
      if (!deferred) return make();
      // Placeholders for the host's own edits; anything else that looks inside builds them.
      const stub = { per: [], pre: [] };
      const later = (k, keys) => Object.defineProperties({}, Object.fromEntries(keys.map((n) => [n, { enumerable: true,
        get: () => { if (S.A?.hosting) return stub[n] ?? null; S.wake?.(); return T[k][n]; }, set: (v) => { stub[n] = v; } }])));
      T.P = later('P', ['ldr', 'per']); T.A = later('A', ['pre', 'last']);
      S.wake = () => {
        S.wake = null;
        const was = S.inner.total;
        // Ultra always runs the composite, so baseline post reads only `lit`.
        if (S.A && !inPlace) S.A.quiet(make); else make();
        if (inPlace) T.P.per[1] = T.P.per[0];
        if (drop.has('smaa')) T.A.pre = [];
        if (S.api) S.api.targetMB += (S.inner.total - was) / 1e6;
      };
    },

    /** A draw that the composite makes for the plugin now in `resize`, so that what it reads may share memory. */
    composite(P, out, list, bind) {
      const A = S.A, L = A && list.map((r) => A.local(r)).find(Boolean);
      if (!L) return null;
      const O = A.who ?? L.owner;
      for (const r of list) { const M = A.local(r); if (M) M.held = true; }
      A.binder = bind;
      let D; try { D = A.as(O, () => A.draw(P, out, list)); } finally { A.binder = null; }
      return (enc) => {
        const was = A.enc; A.enc = enc;
        try { A.as(O, () => A.G.run(enc, D)); } finally { A.enc = was; }
      };
    },

    /** Called at the end of attach. */
    attach(shade, ctx, { C, T, inner, stage }) {
      S.api = shade;
      const A = S.A = new Aliases(shade, ctx.G, C, T, inner, stage, plugs, inPlace);
      const resize = shade.resize, stats = shade.stats, begin = shade.begin, middle = shade.middle;
      shade.begin = (enc, f) => { A.frame++; A.homed = 0; return begin(enc, f); };
      shade.middle = (enc, f) => { A.inMiddle = true; try { return middle(enc, f); } finally { A.inMiddle = false; } };
      shade.resize = (w, h) => {
        S.saved = 0; A.reset(w, h);
        A.hosting = true;
        try { resize(w, h); } finally { A.hosting = false; }
        A.commit();
        shade.targetMB = (S.inner.total + ctx.G.total) / 1e6;
      };
      shade.stats = () => {
        const s = stats();
        s.engine = { ...s.engine, copiesSaved: s.engine.copiesSaved + A.homed, targets: { freedMB: +((S.saved + S.freed) / 1e6).toFixed(1), postDeferred: !!S.wake, ...A.stats() } };
        return s;
      };
    },
  };
  return api;
}

class Aliases {
  constructor(shade, G, C, T, inner, stage, plugs, inPlace) {
    Object.assign(this, { shade, G, C, T, inner, inPlace });
    this.tex0 = G.tex.bind(G); this.bind0 = G.bind.bind(G); this.draw0 = G.draw.bind(G); this.run0 = G.run.bind(G);
    this.owners = []; this.who = null; this.homed = 0; this.frame = 0; this.inMiddle = false; this.enc = null; this.call = 0; this.mine = false; this.open = false;
    this.reset(1, 1);

    let order = 0;
    const at = new Map();
    for (const k of STAGES) {
      for (const p of stage[k]) { at.set(p, [...(at.get(p) ?? []), { k, order }]); if (k !== 'post') order++; }
      if (k === 'pre') this.composite = order;
      order++;
    }
    for (const p of plugs) {
      const s = at.get(p) ?? [];
      const O = { p, stages: s.map((x) => x.k), first: s.length ? s[0].order : -1, last: s.length ? s.at(-1).order : Infinity, shares: s.length > 0 && !p.persist, k: s.length === 1 ? s[0].k : null };
      this.owners.push(O);
      if (p.resize) { const f = p.resize; p.resize = (...a) => { this.adopt(); this.hosting = false; try { return this.as(O, () => f.apply(p, a)); } finally { this.hosting = true; } }; }
      for (const { k } of s) {
        const f = p[k];
        p[k] = (enc, fr, t, more) => {
          this.who = O; this.call++; this.enc = enc; this.cur = this.C ? this.C.cur : this.home;
          try { const r = f.call(p, enc, fr, t, more); return r ? this.result(r) : r; } finally { this.who = null; this.enc = null; }
        };
      }
    }
    G.tex = (label, w, h, format, o) => this.tex(label, w, h, format, o);
    G.bind = (P, list) => this.bind(P, list);
    G.draw = (P, out, list, o) => this.draw(P, out, list, o);
    G.run = (enc, D) => {
      const r = D.alias;
      if (!r) return this.run0(enc, D);
      const was = this.enc; this.enc = enc;
      try { this.before(r, D); this.exec(enc, r, D); } finally { this.enc = was; }
    };
    this.hook(G.d);
  }

  as(O, f) { const was = this.who; this.who = O; try { return f(); } finally { this.who = was; } }

  reset(w, h) {
    this.w = w; this.h = h; this.open = true; this.adopted = false; this.home = null;
    this.locals = []; this.recs = []; this.ids = new Map(); this.handles = new Map();
    this.engine = new Map(); this.backs = []; this.images = []; this.evicted = [];
    for (const O of this.owners) { O.uses = new Set(); O.recs = []; O.locals = []; }
    this.anyone = new Set();
  }

  /** Learns the engine's targets of this size. */
  adopt() {
    if (this.adopted) return;
    this.adopted = true;
    const I = this.inner.targets();
    this.home = this.inPlace ? I.color.view : I.out.view;
    const add = (o, label, kind) => {
      const B = { o, label, kind, key: key(o), held: [], holder: null, call: -1, last: -1 };
      this.engine.set(o.view, B);
      const cv = o.t.createView.bind(o.t);
      o.t.createView = (d) => { const v = cv(d); this.engine.set(v, B); return v; };
      return B;
    };
    if (!this.inPlace) this.images.push(add(I.color, 'color', 'color'), add(I.out, 'lit', 'lit'));
    this.T.g.forEach((g, i) => { if (g.w === this.w && g.h === this.h && g.w > 1) this.backs.push(add(g, 'g' + i, 'g')); });
  }

  /** Raw uses: notes who reads engine targets and keeps escaped views working. */
  hook(d) {
    const mk = d.createBindGroup.bind(d), A = this;
    d.createBindGroup = (desc) => {
      if (A.mine || !A.adopted) return mk(desc);
      let swap = false;
      for (const e of desc.entries) {
        const B = A.engine.get(e.resource);
        if (B) A.use(B);
        else if (A.ids.size && A.ids.has(e.resource)) swap = true;
      }
      return mk(swap ? { ...desc, entries: Array.from(desc.entries, (e) => ({ binding: e.binding, resource: A.raw(e.resource) })) } : desc);
    };
    const E = GPUCommandEncoder.prototype, begin = E.beginRenderPass;
    E.beginRenderPass = function (desc) {
      const a = desc.colorAttachments;
      if (!A.mine && a && (A.ids.size || A.who)) {
        let swap = false;
        for (let i = 0; i < a.length; i++) {
          const v = a[i]?.view; if (!v) continue;
          if (A.ids.has(v)) swap = true;
          else if (A.who) { const B = A.engine.get(v); if (B && B.kind !== 'lit') A.use(B); }
        }
        if (swap) return begin.call(this, { ...desc, colorAttachments: Array.from(a, (x) => (x && A.ids.has(x.view) ? { ...x, view: A.raw(x.view) } : x)) });
      }
      return begin.call(this, desc);
    };
  }
  raw(v) { const L = this.ids.get(v); if (!L) return v; this.evict(L, 'used outside G.draw'); return L.back.o.view; }
  quiet(f) { const was = this.mine; this.mine = true; try { return f(); } finally { this.mine = was; } }

  use(B, O = this.who) {
    if (B.kind === 'lit') return;
    if (O?.stages.length) { if (O.uses.has(B)) return; O.uses.add(B); B.last = Math.max(B.last, O.last); }
    else if (!O && this.inMiddle) { if (B.last >= this.composite) return; B.last = this.composite; } // the composite's stand-ins
    else { if (this.anyone.has(B)) return; this.anyone.add(B); B.last = Infinity; }
    for (const L of [...B.held]) if (B.last >= L.owner.first) this.evict(L, `${B.label} is read later`);
  }

  // ---- allocation
  tex(label, w, h, format, o) {
    const O = this.who;
    if (!this.open || !O?.shares || (o && Object.keys(o).some((k) => o[k] !== undefined && !(k === 'persist' && !o[k]))) || format.startsWith('depth')) return this.tex0(label, w, h, format, o);
    w = dim(w); h = dim(h);
    const L = { label, w, h, format, key: key({ w, h, format }), n: bytes(w, h, format), owner: O, kind: 'new', back: null, id: null, writers: [], readers: [], recs: [], call: -1, at: -1, by: null };
    const A = this;
    L.h0 = {
      w, h, format, mips: 1,
      get n() { return L.n; },
      get t() { A.evict(L, 'texture used directly'); return L.back.o.t; },
      get view() { return A.viewOf(L); },
      level(i) { A.evict(L, 'texture used directly'); return L.back.o.level(i); },
    };
    this.locals.push(L); O.locals.push(L); this.handles.set(L.h0, L);
    return L.h0;
  }
  viewOf(L) {
    if (L.kind === 'own') return L.id ?? L.back.o.view;
    if (!L.id) {
      // A view of its own that stands for L wherever it turns up.
      const B = L.back ?? [...this.images, ...this.backs].find((b) => b.key === L.key) ?? (this.isImage(L) ? this.image() : this.spare(L));
      L.id = B.o.t.createView(); this.engine.delete(L.id); L.idOf = B;
      this.ids.set(L.id, L);
    }
    return L.id;
  }
  spare(L) {
    const B = { o: this.tex0(L.label, L.w, L.h, L.format), label: L.label, kind: 'spare', key: L.key, held: [], holder: null, call: -1, last: -1 };
    this.backs.push(B); return B;
  }
  local(r) { return r && typeof r === 'object' ? this.handles.get(r) ?? this.ids.get(r) : undefined; }
  view(r) { const L = this.local(r); return L ? L.back.o.view : r; }

  bind(P, list) {
    if (this.mine) return this.bind0(P, list);
    let hit = false;
    for (const r of list) { if (!r) continue; const L = this.local(r); if (L) { this.evict(L, 'bound outside G.draw'); hit = true; } else this.note(r); }
    return this.quiet(() => this.bind0(P, hit ? list.map((r) => this.view(r)) : list));
  }
  note(r, O = this.who) { const B = r && (this.engine.get(r) ?? this.engine.get(r.view)); if (B) this.use(B, O); }

  draw(P, out, list, o = {}) {
    const outs = Array.isArray(out) ? out : [out];
    const touched = [...new Set([...outs, ...list].map((r) => this.local(r)).filter(Boolean))];
    const O = this.who ?? touched[0]?.owner ?? null;
    for (const r of list) if (!this.local(r)) this.note(r, O);
    for (const r of outs) if (!this.local(r)) this.note(r, O);
    if (o.depth) this.note(o.depth.view, O);
    if (!touched.length) {
      return this.draw0(P, out, list, o);
    }
    const reads = [...new Set(list.map((r) => this.local(r)).filter(Boolean))];
    const slots = outs.map((r) => this.local(r) ?? null);
    // A draw that reads its own target only holds a place for the canvas.
    const writes = slots.filter((L) => L && !reads.includes(L));
    const R = { P, outs, list, o, O, reads, writes, slots, D: null, bind: this.binder };
    for (const L of touched) { L.recs.push(R); if (L.owner !== O) L.foreign = true; }
    for (const L of reads) L.readers.push(R);
    for (const L of writes) { L.writers.push(R); if (o.load) L.loads = true; }
    this.recs.push(R); O.recs.push(R);
    if (this.open) {
      const A = this;
      R.D = { pipe: P.pipe, desc: { label: 'shade.' + P.label, colorAttachments: outs.map(() => ({ view: null, loadOp: o.load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) }, alias: R };
      if (o.depth) R.D.desc.depthStencilAttachment = o.depth;
      Object.defineProperty(R.D, 'group', { configurable: true, enumerable: true, get() { for (const L of touched) A.evict(L, 'draw used during resize'); A.fill(R); return R.D.group; }, set(g) { R.group = g; } });
      return R.D;
    }
    this.late(R, touched);
    R.D = { pipe: P.pipe, group: null, desc: null, alias: R };
    this.fill(R);
    return R.D;
  }
  fill(R) {
    const was = this.C?.owner;
    if (this.C) this.C.owner = R.O.p;
    const G = this.G, b0 = G.bind;
    if (R.bind) G.bind = R.bind;
    const made = this.quiet(() => this.draw0(R.P, R.outs.map((r) => this.view(r)), R.list.map((r) => this.view(r)), R.o));
    G.bind = b0;
    if (this.C) this.C.owner = was;
    const D = R.D;
    if (R.made && D.group !== R.made) R.group = D.group;
    R.made = made.group;
    Object.defineProperty(D, 'group', { configurable: true, enumerable: true, writable: true, value: R.group ?? made.group });
    if (!D.desc) D.desc = made.desc;
    else made.desc.colorAttachments.forEach((a, i) => { const c = D.desc.colorAttachments[i]; if (c.view === null || (R.slots[i] && c.view === R.views?.[i])) c.view = a.view; });
    R.views = made.desc.colorAttachments.map((a) => a.view);
    D.alias = [...R.reads, ...R.writes].some((L) => L.kind !== 'own') ? R : null;
  }

  // ---- planning
  commit() {
    this.adopt();
    this.open = false;
    for (const O of this.owners) {
      if (!O.locals.length) continue;
      this.graph(O);
      for (const L of O.locals) {
        if (L.kind !== 'new') continue;
        const image = this.isImage(L);
        let kind = 'own';
        if (L.writers.length && !L.loads && !L.foreign && !L.cyclic) kind = image ? (L.readers.length || !O.p.chain ? 'own' : 'result') : L.readers.length ? 'shared' : 'own';
        if (kind === 'own') this.own(L); else L.kind = kind;
      }
    }
    const shared = this.locals.filter((L) => L.kind === 'shared').sort((a, b) => a.owner.first - b.owner.first || a.rank - b.rank);
    for (const L of shared) {
      const B = this.backs.find((b) => b.key === L.key && this.fits(L, b)) ?? this.spare(L);
      B.held.push(L); L.back = B;
    }
    for (const L of this.locals) if (L.kind === 'result') L.back = this.images[0] ?? this.image();
    for (const R of this.recs) this.fill(R);
  }
  isImage(L) { return L.format === HDR && L.w === this.w && L.h === this.h && (L.owner.k === 'mid' || L.owner.k === 'hdr'); }
  image() {
    const B = { o: this.tex0('image' + this.images.length, this.w, this.h, HDR), label: 'image' + this.images.length, kind: 'spare', key: key({ w: this.w, h: this.h, format: HDR }), held: [], holder: null, call: -1, last: -1 };
    this.images.push(B); return B;
  }
  own(L, take = null) {
    let B = take ?? L.idOf;
    const pool = B && [this.backs, this.images].find((p) => p.includes(B));
    if (pool && B.kind === 'spare' && !B.held.length && (B.call < 0 || take)) pool.splice(pool.indexOf(B), 1);
    else B = { o: this.tex0(L.label, L.w, L.h, L.format), label: L.label, kind: 'own', key: L.key, held: [], call: -1 };
    B.kind = 'own'; L.back = B; L.kind = 'own';
  }

  /** Order among one plugin's draws: a draw follows every writer of what it reads. */
  graph(O) {
    const next = new Map(O.recs.map((R) => [R, new Set()]));
    for (const R of O.recs) for (const L of R.reads) for (const W of L.writers) if (next.has(W)) next.get(W).add(R);
    const reach = (R) => { const s = new Set(), todo = [...next.get(R)]; while (todo.length) { const x = todo.pop(); if (s.has(x)) continue; s.add(x); todo.push(...next.get(x)); } return s; };
    for (const R of O.recs) R.after = reach(R);
    for (const L of O.locals) {
      // Cycles among targets: a draw that writes history beside a result does not make the result history.
      const seen = new Set(), todo = L.readers.flatMap((R) => R.writes);
      while (todo.length) { const x = todo.pop(); if (seen.has(x)) continue; seen.add(x); for (const R of x.readers) todo.push(...R.writes); }
      L.cyclic = seen.has(L);
      L.rank = Math.max(0, ...L.writers.map((W) => O.recs.filter((R) => R.after.has(W)).length));
    }
  }
  /** Whether all of X's life ends before Y's begins, in any valid order of the draws. */
  ends(X, Y) { return X.readers.every((r) => Y.writers.every((w) => r.after?.has(w))); }
  fits(L, B) {
    const O = L.owner;
    if (B.kind === 'g' && (O.first < this.composite || B.last >= O.first)) return false;
    return B.held.every((M) => {
      const N = M.owner;
      if (M === L) return true;
      if (N === O) return this.ends(M, L) || this.ends(L, M);
      // What the composite reads lives until then.
      const end = (X) => (X.held ? Math.max(X.owner.last, this.composite) : X.owner.last);
      return end(M) < O.first || end(L) < N.first || (N.k === 'post' && O.k === 'post');
    });
  }

  late(R, touched) {
    for (const O of new Set(touched.map((L) => L.owner))) this.graph(O);
    for (const L of touched) {
      if (L.kind === 'own') continue;
      if (L.foreign || L.loads || L.cyclic) this.evict(L, 'later draw conflicts');
      else if (L.kind === 'result' && L.readers.length) this.evict(L, 'result read by its maker');
    }
    for (const L of R.O.locals) if (L.kind === 'shared' && !this.fits(L, L.back)) this.evict(L, 'later draw conflicts');
  }

  evict(L, why) {
    if (L.kind === 'own') return;
    const was = L.kind, from = L.back, before = this.G.total;
    if (was === 'new') return this.own(L);
    this.evicted.push(`${L.label}: ${why}`);
    if (was === 'shared') from.held.splice(from.held.indexOf(L), 1);
    // Keep the memory L was drawn into when nobody else is using it this frame.
    const kept = !!L.by && from.holder === L && from.kind === 'spare' && !from.held.some((M) => M.at === this.frame);
    const moved = [L];
    if (kept) {
      const others = from.held.splice(0);
      this.own(L, from);
      for (const M of others) { M.back = this.backs.find((b) => b.key === M.key && this.fits(M, b)) ?? this.spare(M); M.back.held.push(M); moved.push(M); }
    } else this.own(L);
    for (const R of new Set(moved.flatMap((M) => M.recs))) if (R.D) this.fill(R);
    this.shade.targetMB += (this.G.total - before) / 1e6;
    if (!kept && L.by && this.enc && this.who === L.owner) this.redraw(L, new Set());
  }
  /** Draws L again, after whatever it was drawn from that is gone too. */
  redraw(L, seen) {
    const R = L.by;
    if (!R || seen.has(L) || R.writes.length !== 1 || R.slots.length !== 1) return;
    seen.add(L);
    for (const M of R.reads) if (M.kind === 'shared' && M.back.holder !== M) this.redraw(M, seen);
    L.back.holder = L; R.home = false;
    this.exec(this.enc, R, R.D);
  }

  // ---- per frame
  exec(enc, R, D) {
    this.mine = true;
    try { if (R.home && this.C?.on) this.direct(enc, R, D); else this.run0(enc, D); } finally { this.mine = false; }
  }
  before(R, D) {
    if (this.open) { for (const L of [...R.reads, ...R.writes]) this.evict(L, 'drawn during resize'); this.fill(R); return; }
    const g = R.D.group;
    if (this.who !== R.O) { for (const L of [...R.reads, ...R.writes]) this.evict(L, 'drawn outside its stage'); }
    else for (let i = 0; i < R.reads.length; i++) {
      const L = R.reads[i];
      if (L.kind === 'shared' && (L.at !== this.frame || L.back.holder !== L)) this.evict(L, 'read before written');
    }
    if (D !== R.D && D.group === g) D.group = R.D.group;
    R.home = false;
    for (let i = 0; i < R.slots.length; i++) {
      const L = R.slots[i], c = D.desc.colorAttachments[i];
      if (!L || L.kind === 'own' || !R.writes.includes(L)) continue;
      if (L.kind === 'result') {
        if (L.call !== this.call) { L.back = this.place(L); L.back.call = this.call; }
        c.view = R.views[i] = L.back.o.view;
        if (L.back.kind === 'lit') R.home = true;
      } else if (c.view !== R.views[i]) continue; // pointed elsewhere for this draw
      L.call = this.call; L.at = this.frame; L.by = R; L.back.holder = L;
    }
  }
  /** Draws into `lit` itself while Chain points every other use of it at the current image. */
  direct(enc, R, D) {
    const C = this.C, a = D.desc.colorAttachments;
    const desc = { ...D.desc, colorAttachments: a.map((x, i) => (x.view === C.home && R.slots[i]?.kind !== 'result' ? { ...x, view: C.cur } : x)) };
    C.on = false;
    let p; try { p = enc.beginRenderPass(desc); } finally { C.on = true; }
    p.setPipeline(D.pipe); p.setBindGroup(0, D.group); p.draw(3); p.end();
  }
  place(L) {
    const chained = !!this.C && !!L.owner.p.chain;
    for (const B of this.images) {
      if (B.o.view === this.cur || B.call === this.call) continue;
      if (B.kind === 'lit' && !chained) continue;
      if (B.kind === 'color' && B.last >= L.owner.first) continue;
      return B;
    }
    const B = this.image(); this.shade.targetMB += B.o.n / 1e6; return B;
  }
  result(r) {
    const L = this.ids.get(r);
    if (!L) return r;
    if (L.kind === 'shared' || (L.kind === 'result' && L.call !== this.call)) this.evict(L, 'handed on without being drawn');
    // The host counts no copy saved for a result that already sits at home.
    if (L.back.kind === 'lit' && this.cur !== this.home) this.homed++;
    return L.back.o.view;
  }

  stats() {
    const moved = this.locals.filter((L) => L.kind === 'shared' || L.kind === 'result');
    const paid = [...this.backs, ...this.images].filter((B) => B.kind === 'spare').reduce((s, B) => s + B.o.n, 0);
    return {
      sharedMB: +((moved.reduce((s, L) => s + L.n, 0) - paid) / 1e6).toFixed(1),
      shared: Object.fromEntries(moved.filter((L) => L.back.label !== L.label).map((L) => [L.label, L.back.label])),
      evicted: [...this.evicted],
    };
  }
}
const key = (o) => `${o.w}x${o.h}:${o.format}`;
