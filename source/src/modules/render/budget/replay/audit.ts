import type { N } from '../../tsl.ts';
import { copyDesc } from './bindings.ts';
import type { Pass, Replay } from './replay.ts';

interface Snap { groups: N[]; bytes: Uint32Array[]; names: string[] }

const words = (a: N) => new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);

export class Audit {
  passes = 0; uniforms = 0; changed = 0; slotted = 0; mips = 0;
  mismatches = 0;
  readonly errors: string[] = [];
  private R: Replay;
  constructor(R: Replay) { this.R = R; }

  report() { return { passes: this.passes, uniforms: this.uniforms, changed: this.changed, slotted: this.slotted, mips: this.mips, mismatches: this.mismatches, errors: this.errors }; }

  before(p: Pass, refresh: () => void): Snap {
    const be = this.R.be, kept: { b: N; a: number[]; w: Uint32Array }[] = [];
    for (const g of p.groups) if (g.uniforms) { const b = g.uniforms.b; kept.push({ b, a: b.values.slice(), w: words(b.buffer).slice() }); }
    refresh();
    const snap: Snap = { groups: [], bytes: [], names: [] };
    for (const g of p.groups) {
      snap.groups.push(g.data.group);
      for (const b of g.bg.bindings) {
        if (!b.isUniformBuffer) continue;
        const slot = g.uniforms && g.uniforms.b === b ? g.uniforms.slot : null;
        if (slot) this.slotted++;
        snap.bytes.push((slot ? slot.sent : words(b.buffer)).slice());
        snap.names.push(`${g.bg.name}.${b.name}`);
      }
    }
    for (const k of kept) {
      const w = words(k.b.buffer);
      if (w.every((x, i) => x === k.w[i])) continue;
      this.changed++;
      w.set(k.w);
      const a = k.b.values;
      for (let i = 0; i < a.length; i++) a[i] = k.a[i];
      this.R.batch.send(be.get(k.b).buffer, w, 0, w.length);
    }
    return snap;
  }

  after(p: Pass, snap: Snap, draw: () => N): N {
    const be = this.R.be, was = be.draw, tu = be.textureUtils, gen = tu.generateMipmaps;
    const name = `${p.t ? p.t.texture.name || p.o.name : 'canvas'} ${p.w}x${p.h}`;
    const bad = (what: string) => { this.mismatches++; if (this.errors.length < 20) this.errors.push(`${name}: ${what}`); };
    let seen = 0;
    const mips: N[] = [];
    be.draw = (ro: N, info: N) => {
      if (ro.object === p.o) {
        seen++;
        const rc = ro.context;
        if (ro !== p.ro) bad('render object');
        if (rc.viewport || rc.scissor) bad('viewport');
        const d = copyDesc(be.get(rc).descriptor);
        if (d.colorAttachments.length !== p.desc.colorAttachments.length) bad('attachments');
        d.colorAttachments.forEach((c: N, i: number) => {
          const m = p.desc.colorAttachments[i];
          if (!m) return;
          if (p.t !== null && c.view !== m.view) bad('attachment view');
          if (c.loadOp !== m.loadOp || c.storeOp !== m.storeOp) bad(`load/store ${c.loadOp}/${c.storeOp} vs ${m.loadOp}/${m.storeOp}`);
          if (c.loadOp === 'clear' && JSON.stringify(c.clearValue) !== JSON.stringify(m.clearValue)) bad('clear value');
        });
        const z = d.depthStencilAttachment, y = p.desc.depthStencilAttachment;
        if (!!z !== !!y || (z && (z.view !== y.view || z.depthLoadOp !== y.depthLoadOp || z.depthStoreOp !== y.depthStoreOp || z.depthClearValue !== y.depthClearValue))) bad('depth attachment');
        if (be.get(ro.pipeline).pipeline !== p.pipe) bad('pipeline');
        const q = ro.getDrawParameters();
        if (q.vertexCount !== p.count || q.instanceCount !== p.inst || q.firstVertex !== p.first) bad('draw');
        const V = ro.getVertexBuffers();
        if (V.length !== p.vbs.length || V.some((v: N, i: number) => be.get(v).buffer !== p.vbs[i])) bad('vertex buffers');
        const G = ro.getBindings();
        if (G.length !== snap.groups.length) bad('bind group count');
        let k = 0;
        G.forEach((g: N, i: number) => {
          if (be.get(g).group !== snap.groups[i]) bad(`bind group ${g.name}`);
          for (const b of g.bindings) {
            if (!b.isUniformBuffer) continue;
            const w = words(b.buffer), m = snap.bytes[k];
            this.uniforms += w.length;
            if (!m || m.length !== w.length) bad(`uniforms ${snap.names[k]} missing`);
            else for (let j = 0; j < w.length; j++) if (w[j] !== m[j]) { bad(`uniform ${snap.names[k]}[${j}] ${b.buffer[j]}`); break; }
            k++;
          }
        });
      }
      return was.call(be, ro, info);
    };
    tu.generateMipmaps = (t: N, e?: N) => { mips.push(t); return gen.call(tu, t, e); };
    try { return draw(); } finally {
      be.draw = was; tu.generateMipmaps = gen;
      this.passes++; this.mips += mips.length;
      if (seen !== 1) bad(`${seen} draws`);
      const want = p.t ? p.t.textures.filter((t: N) => t.generateMipmaps === true && t.mipmapsAutoUpdate === true) : [];
      if (mips.length !== want.length || mips.some((t, i) => t !== want[i])) bad('mipmaps');
    }
  }
}
