
import { Dents } from '../../dents.ts';
import { Prepare } from '../../drive-hitches/prepare.ts';
import type { Blow } from '../api.ts';
import { slice as others } from '../heavy/index.ts';
import { isHeavy } from '../kinds.ts';
import { SLOT, type Drawn, type Slice, type Wreck } from '../state.ts';
import { buildOf, chosen, pack, Scars, type Build } from './book.ts';
import { beginFine, drawFine, dropFine, Fine, openFine, releaseFine, tendFine } from './fine.ts';
import { heavyOf, packHeavy, raise, Scuffs, type Heavy } from './heavy.ts';

class Own extends Scars {
  build: Build; of: unknown; rev = -1;
  readonly seen = new Float32Array(8);
  heavy: { H: Heavy; S: Scuffs } | null = null;
  fine: Fine | null = null;
  constructor(w: Wreck) { super(); this.of = w.car.spec; this.build = buildOf(w.car.spec, seedOf(w)); this.fit(w); }
  fit(w: Wreck) {
    const v = w.car;
    if (isHeavy(v) && !v.trailer) { this.heavy = { H: heavyOf(v.spec, this.build, v.kind, v.model), S: this.heavy?.S ?? new Scuffs() }; this.fine ??= new Fine(); }
    else if (this.heavy) { this.heavy = null; dropFine(this.fine!); this.fine = null; w.data.fill(0, SLOT.more * 4, SLOT.more * 4 + 8); }
  }
}

const later = (f: Drawn) => others.draw?.(f);
let prepare: Prepare | null = null;
const scratch = new Float32Array(8), probe = new Dents(0);
function seedOf(w: Wreck) { w.dents.write(scratch, 0); return Math.floor(scratch[2] * 0.5 + 0.01) / 64; }

export const slice: Slice = {
  open(s) { openFine(s); prepare = s.ctx.camera && s.ctx.renderer ? new Prepare(s) : null; },
  frame(_dt, cars) { beginFine(); prepare?.frame(cars); },
  release(parts) { releaseFine(parts); prepare?.release(parts); },
  draw: (f) => drawFine(f, later),

  blow(w: Wreck, b: Blow) {
    const s: Own = (w.own.dents ??= new Own(w)), { w: W, l } = w.car.spec;
    s.add(b);
    if (s.heavy) { if (!w.own.restoring) raise(b, w.car.spec.h); s.heavy.S.add(b); }
    probe.zones.set(s.told);
    probe.hit(b.x, b.z, b.nx, b.nz, Math.max(0.15, b.spread), b.amount, W, l);
    s.told.set(probe.zones);
  },

  worn(w: Wreck, k: number) {
    const s = w.own.dents as Own | undefined;
    if (k < 1 && s) { s.scale(k); if (s.heavy) for (const d of s.heavy.S.list) d.amount *= k; }
  },

  mend(w: Wreck) { const s = w.own.dents as Own | undefined; if (s?.fine) dropFine(s.fine); delete w.own.dents; },

  pack(f: Drawn) {
    const w = f.w, s = w.own.dents as Own | undefined;
    if (!s) return;
    if (s.of !== w.car.spec) { s.of = w.car.spec; s.build = buildOf(w.car.spec, s.build.seed); s.fit(w); s.rev = -1; }
    for (let i = 0; i < 8; i++) if (s.seen[i] !== w.zones[i]) { s.rev = -1; break; }
    if (s.rev !== w.rev) {
      s.rev = w.rev; s.seen.set(w.zones);
      if (s.heavy) {
        const list = s.list; s.list = s.heavy.S.list;
        packHeavy(w.data, chosen(s, s.build, w.zones), s.heavy.H, s.build);
        s.list = list; s.fine!.stale = true;
      } else pack(w.data, s, s.build, w.zones);
    }
    if (s.fine) tendFine(s.fine, f, s.build.hw, s.build.hl);
  },
};
