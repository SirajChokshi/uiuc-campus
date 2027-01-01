// Hands a plugin's result to the next stage without copying it.
//
// Plugins bind `T.out` once, at resize. When an earlier stage returns another view, every use of `T.out` by later
// stages in that frame is redirected to the returned view: bind groups are rebuilt with it and render passes that
// target `T.out` target it instead. Where that cannot be proven safe the host copies as before.

const RT = 0x10, TEX = 0x4;

export class Chain {
  constructor(device) {
    this.d = device;
    this.home = null; this.cur = null; this.on = false; this.owner = null;
    this.views = new WeakMap();   // view -> { tex, desc }
    this.groups = new WeakMap();  // group -> { layout, entries, alt }
    this.uses = new Map();        // owner -> Set of textures it touches besides home
    const C = this;

    const mkView = GPUTexture.prototype.createView;
    GPUTexture.prototype.createView = function (desc) { const v = mkView.call(this, desc); C.views.set(v, { tex: this, desc }); return v; };

    const mkGroup = this.mkGroup = device.createBindGroup.bind(device);
    device.createBindGroup = (desc) => {
      const g = mkGroup(desc);
      if (C.home || C.watch) {
        let hit = false;
        const entries = Array.from(desc.entries, (e) => ({ binding: e.binding, resource: e.resource }));
        for (const e of entries) {
          if (e.resource === C.home || (C.watch && C.views.get(e.resource)?.tex.format === 'rgba16float')) hit = true;
          else if (C.owner) { const v = C.views.get(e.resource); if (v) C.touch(v.tex); }
        }
        if (hit) C.groups.set(g, { layout: desc.layout, entries, alt: new Map() });
      }
      return g;
    };

    for (const P of [GPURenderPassEncoder.prototype, GPUComputePassEncoder.prototype]) {
      const set = P.setBindGroup;
      P.setBindGroup = function (i, g, ...rest) {
        if (C.on && g) { const r = C.groups.get(g); if (r) g = C.alt(r, g); }
        return set.call(this, i, g, ...rest);
      };
    }
    const E = GPUCommandEncoder.prototype, begin = this.begin = E.beginRenderPass;
    E.beginRenderPass = function (desc) {
      const a = desc.colorAttachments;
      if (a && (C.on || C.owner)) {
        let swap = false;
        for (let i = 0; i < a.length; i++) {
          const v = a[i]?.view;
          if (!v) continue;
          if (v === C.home) swap = C.on;
          else if (C.owner) { const t = C.views.get(v); if (t) C.touch(t.tex); }
        }
        if (swap) return begin.call(this, { ...desc, colorAttachments: Array.from(a, (x) => (x?.view === C.home ? { ...x, view: C.cur } : x)) });
      }
      return begin.call(this, desc);
    };
    // Copies straight from the home texture cannot be redirected.
    for (const k of ['copyTextureToTexture', 'copyTextureToBuffer']) {
      const f = E[k];
      E[k] = function (src, dst, size) {
        if (C.owner && C.homeTex && (src?.texture === C.homeTex || dst?.texture === C.homeTex)) C.owner.raw = true;
        return f.call(this, src, dst, size);
      };
    }
  }

  /** Call before the engine builds its own passes, so that theirs are known too. */
  before() { this.home = this.cur = null; this.on = false; this.watch = true; this.uses = new Map(); this.groups = new WeakMap(); }
  reset(view, w, h) {
    this.watch = false; this.home = this.cur = view; this.w = w; this.h = h;
    this.homeTex = this.views.get(view)?.tex ?? null;
  }
  touch(t) {
    let s = this.uses.get(this.owner);
    if (!s) this.uses.set(this.owner, (s = new Set()));
    s.add(t);
  }
  alt(r, g0) {
    if (r.hit === undefined) r.hit = r.entries.some((e) => e.resource === this.home);
    if (!r.hit) return g0;
    let g = r.alt.get(this.cur);
    if (!g) r.alt.set(this.cur, (g = this.mkGroup({ layout: r.layout, entries: r.entries.map((e) => (e.resource === this.home ? { binding: e.binding, resource: this.cur } : e)) })));
    return g;
  }
  /** Whether `view` can stand in for the home target. */
  fits(view) {
    const v = this.views.get(view);
    if (!v || !this.homeTex) return false;
    const t = v.tex, d = v.desc;
    if (d && (d.baseMipLevel || d.baseArrayLayer || (d.dimension && d.dimension !== '2d') || (d.format && d.format !== t.format))) return false;
    return t.format === 'rgba16float' && t.width === this.w && t.height === this.h && t.depthOrArrayLayers === 1 && t.sampleCount === 1 && (t.usage & (RT | TEX)) === (RT | TEX);
  }
  /** Whether `owner` may run while the image sits in `cur`. */
  safe(owner) {
    if (this.cur === this.home || owner.chain) return true;
    if (owner === this.from || owner.raw || owner.chain === false || !owner.ran) return false;
    return !this.uses.get(owner)?.has(this.views.get(this.cur).tex);
  }
  enter(owner) { this.owner = owner; this.on = this.cur !== this.home; }
  leave() { this.owner = null; this.on = false; }
}
