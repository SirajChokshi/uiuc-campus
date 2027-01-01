import type { N } from '../../tsl.ts';

const STORED = 0x8;
const parked = (w: number, h: number) => w <= 1 && h <= 1;

class Backing {
  gpu: N; desc: N; w: number; h: number; format: string; levels: number; usage: number;
  users = new Set<N>();
  payer: N = null; bytes = 0;
  group: Group;
  constructor(group: Group, gpu: N, desc: N, w: number, h: number, levels: number) {
    this.group = group; this.gpu = gpu; this.desc = desc; this.w = w; this.h = h; this.levels = levels; this.format = gpu.format; this.usage = gpu.usage;
  }
}

export class Group {
  readonly members = new Set<N>();
    now: Backing | null = null;
  levels: (w: number, h: number) => number = () => 1;
  stored = false;
  owner: N = null;
}

export class Store {
  readonly stale = new Set<N>();
  private r: N;
  private be: N;
  private of = new WeakMap<object, Group>();
  private on = new WeakMap<object, Backing>();
  private make: N;

  static fits(r: N) {
    const be = r?.backend, u = be?.textureUtils;
    return be?.isWebGPUBackend === true && !!be.device && !be.compatibilityMode && typeof u?.createTexture === 'function' &&
      typeof u.destroyTexture === 'function' && typeof be.utils?.getCurrentColorFormat === 'function' && typeof r._textures?.updateTexture === 'function';
  }

  constructor(r: N) {
    this.r = r; this.be = r.backend;
    const u = this.be.textureUtils, make = (this.make = u.createTexture), drop = u.destroyTexture, self = this;
    u.createTexture = function (t: N, o: N = {}) {
      const g = self.of.get(t);
      return g === undefined ? make.call(this, t, o) : self.create(g, t, o);
    };
    u.destroyTexture = function (t: N, spare?: boolean) {
      const b = self.on.get(t);
      if (b === undefined) return drop.call(this, t, spare);
      self.on.delete(t);
      b.users.delete(t);
      if (b.users.size) {
        if (b.payer === t) { b.payer = b.users.values().next().value; self.charge(b.payer, b.bytes); self.charge(t, 0); }
        return drop.call(this, t, true);
      }
      if (b.group.now === b) b.group.now = null;
      return drop.call(this, t, spare);
    };

    const info = r.info;
    if (info?.memoryMap && typeof info.createTexture === 'function' && typeof info.updateTexture === 'function') for (const k of ['createTexture', 'updateTexture']) {
      const f = info[k];
      info[k] = function (t: N, o: N) {
        f.call(this, t, o);
        const b = self.on.get(t);
        if (b === undefined) return;
        if (b.payer === null) { b.payer = t; b.bytes = info.memoryMap.get(t)?.size ?? 0; } else if (b.payer !== t) self.charge(t, 0);
      };
    }
  }

  private charge(t: N, bytes: number) {
    const info = this.r.info, m = info?.memoryMap?.get(t);
    if (!m) return;
    const d = bytes - m.size;
    m.size = bytes; info.memory.total += d; info.memory.texturesSize += d;
  }

  group(t: N): Group | undefined { return this.of.get(t); }
  together(a: N, b: N) { const x = this.on.get(a); return x !== undefined && x === this.on.get(b); }

  join(t: N, g: Group | null) {
    const was = this.of.get(t);
    if (was === (g ?? undefined)) return;
    if (was) was.members.delete(t);
    const d = this.be.has(t) ? this.be.get(t) : null, live = d?.initialized === true && d.texture && d.textureDescriptorGPU;
    if (!g) {
      this.of.delete(t);
      if (this.on.has(t)) this.stale.add(t);
      return;
    }
    g.members.add(t); this.of.set(t, g);
    if (!live) return;
    const s = d.textureDescriptorGPU;
    if (parked(s.size.width, s.size.height)) return;
    if (!this.on.has(t) && d.texture.usage & STORED && !g.stored) { g.stored = true; if (g.now && !(g.now.usage & STORED)) for (const m of g.now.users) this.stale.add(m); }
    if (!g.now && !this.on.has(t) && s.mipLevelCount >= g.levels(s.size.width, s.size.height) && (!g.stored || d.texture.usage & STORED)) {
      g.now = new Backing(g, d.texture, s, s.size.width, s.size.height, s.mipLevelCount);
      g.now.users.add(t); this.on.set(t, g.now);
      g.now.payer = t; g.now.bytes = this.r.info?.memoryMap?.get(t)?.size ?? 0;
    } else this.stale.add(t);
  }

  private create(g: Group, t: N, o: N) {
    const u = this.be.textureUtils, w = o.width, h = o.height, want = o.levels ?? 1;
    if (parked(w, h) || (o.depth ?? 1) !== 1 || (o.sampleCount ?? 1) > 1) return this.make.call(u, t, o);
    let b = g.now;
    const format = t.isFramebufferTexture && o.renderTarget ? this.be.utils.getCurrentColorFormat(o.renderTarget) : null;
    if (b && b.w === w && b.h === h && b.levels >= want && (!format || format === b.format) && (!g.stored || b.usage & STORED)) {
      const d = this.be.get(t);
      d.format = b.format; d.texture = b.gpu; d.initialized = true; d.textureDescriptorGPU = b.desc;
    } else {
      const levels = Math.max(want, g.levels(w, h)), opts = { ...o, levels, needsMipmaps: levels > 1 };
      const lend = g.stored && !t.isStorageTexture && !t.isDepthTexture;
      if (lend) t.isStorageTexture = true;
      try { this.make.call(u, t, opts); } finally { if (lend) delete t.isStorageTexture; }
      const d = this.be.get(t);
      if (!d.initialized || !d.textureDescriptorGPU) return;
      if (b && b.w === w && b.h === h) for (const m of b.users) this.stale.add(m);
      b = g.now = new Backing(g, d.texture, d.textureDescriptorGPU, w, h, levels);
    }
    b.users.add(t); this.on.set(t, b);
    if (want < b.levels) {
      this.be.get(t)[`view-${b.gpu.width}-${b.gpu.height}-${b.gpu.mipLevelCount}-0`] = b.gpu.createView({ dimension: '2d', aspect: 'all', baseMipLevel: 0, mipLevelCount: 1 });
    }
  }

  settle(home: N) {
    if (!this.stale.size) return;
    const r = this.r, maps = r._textures, list = [...this.stale];
    this.stale.clear();
    const depth = (t: N) => (this.be.has(t) ? this.be.get(t).textureDescriptorGPU?.mipLevelCount ?? 0 : 0);
    list.sort((a, b) => depth(b) - depth(a));
    for (const t of list) {
      if (!maps.has(t) || !maps.get(t).initialized) continue;
      const levels = depth(t);
      t.needsUpdate = true;
      if (t.renderTarget && t.isRenderTargetTexture) {
        maps.updateTexture(t, { sampleCount: 1 });
        if (this.be.has(t.renderTarget)) delete this.be.get(t.renderTarget).descriptors;
      } else {
        const was = r.getRenderTarget(), mips = t.generateMipmaps;
        r.setRenderTarget(home);
        if (levels > 1) t.generateMipmaps = true;
        try { maps.updateTexture(t, { renderTarget: home }); } finally { t.generateMipmaps = mips; r.setRenderTarget(was); }
      }
    }
  }
}
