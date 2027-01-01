import { doorLight } from '../../render/hillclimb/walkin-light.ts';
import { gap } from '../hero-spec.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Doorway, Open, PartMaker } from './walkin-api.ts';
import { freshen, partsHere } from './walkin-cross-parts.ts';
import { prepare, prepared } from './walkin-light.ts';

const PATIENCE = 600;
const NEAR = 14, FAR = 24;
const WITHIN = 9, CLOSE = 5;

const make: PartMaker = (w) => {
  const D = doorLight(w.ctx);
  if (!D) return null;
  let idle = 0, look = 0, crossing = false;
  let early: Doorway | null = null;
  const mine = () => { const c = w.now, P = prepared(w); return c && P && P.hero === c.door.hero ? P : null; };
  const far = (d: Doorway) => { const p = w.ctx.services.player.position; return gap([d.at.x, d.at.z], [p.x, p.z]); };

  const scan = () => {
    const O = w.owner;
    if (early && O.hero !== early.hero && (!early.hero.got || far(early) > FAR)) {
      const P = prepared(w);
      if (P?.hero === early.hero && !P.asked && !w.now) P.release();
      early = null;
    }
    if (O.inside || O.hero) return;
    let best = w.now?.door ?? null, bd = best ? 0 : NEAR;
    if (!best) for (const d of w.near()) { const r = far(d); if (r < bd && d.hero.got && partsHere(d.hero.got, d.exit.inside)) { bd = r; best = d; } }
    if (!best || !best.hero.got) return;
    if (early && !w.now && early.hero !== best.hero && far(early) < bd + 3) best = early;
    early = best;
    const P = prepared(w);
    if (!P || (!P.asked && !w.now && P.hero !== best.hero && !D.easing)) {
      const Q = prepare(w, best.hero, best.exit.inside.level, best);
      if (Q) Q.place.early = true;
    } else if (P.hero === best.hero) P.place.early = true;
  };

  const sills = new WeakMap<Doorway, { x: number; y: number; z: number; nx: number; nz: number; width: number }>();
  let told = false, close: Doorway | null = null;
  const around = () => {
    const h: Open | null = w.owner.hero, p = w.ctx.services.player.position, out = [];
    let best = CLOSE;
    close = null;
    if (h && w.shell) for (const x of h.spec.exits) {
      if (Math.abs(x.at.y - p.y) > 2 || Math.abs(x.at.at[0] - p.x) > WITHIN || Math.abs(x.at.at[1] - p.z) > WITHIN) continue;
      const d = w.doorway(h, x);
      if (!d) continue;
      let s = sills.get(d);
      if (!s) sills.set(d, (s = { x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz, width: d.width }));
      out.push(s);
      const r = far(d);
      if (r < best) { best = r; close = d; }
    }
    if (close && !w.now && !prepared(w) && close.hero.got && partsHere(close.hero.got, close.exit.inside)) prepare(w, close.hero, close.exit.inside.level, close);
    if (out.length || told) { D.near(out); told = out.length > 0; }
  };

  type Drawn = { inside: boolean; view: { begin: () => boolean; shading: boolean } };
  const hooks = new Hooks();
  let drawn: Drawn | null = null;
  D.watch = (on) => {
    const s = w.shell as unknown as Drawn | undefined, now = on && s?.view && typeof s.view.begin === 'function' && 'shading' in s.view ? s : null;
    if (now === drawn) return;
    hooks.off(); drawn = now;
    if (now) hooks.wrap(now.view, 'begin', (begin) => () => { const live = begin(); D.through(live && !now.inside && now.view.shading); return live; });
  };

  const after = () => { if (crossing) { crossing = false; D.after(); } };
  return {
    opened(c) {
      const P = prepared(w);
      if (P?.asked && P.hero !== c.door.hero && P.drawn) return;
      const Q = prepare(w, c.door.hero, c.door.exit.inside.level, c.door);
      if (Q && w.shell) Q.place.early = true;
      idle = 0;
    },
    crossing(c) {
      const P = mine() ?? prepare(w, c.door.hero, c.door.exit.inside.level, c.door);
      if (P && !c.inside) { P.place.shown = P.drawn; if (P.drawn) P.update(); }
      crossing = true;
      D.before();
    },
    crossed(c) {
      const P = mine();
      if (P) {
        freshen(P.load, false);
        if (!c.inside) { P.place.shown = P.drawn; P.update(); }
      }
      after();
    },
    closed() {
      after();
      const P = prepared(w);
      if (P && !(P.asked && P.drawn) && !(P.place.early && early?.hero === P.hero)) P.release();
    },
    rest() { early = close = null; told = false; crossing = false; look = 0; prepared(w)?.release(); D.rest(); },
    tick(dt) {
      const pl = w.ctx.services.player;
      if (w.shell && pl.mode === 'foot') {
        if ((look -= dt) <= 0) { look = 0.3; scan(); around(); }
      }
      const P = prepared(w);
      if (!P) return;
      if (!P.live) { P.release(); return; }
      if (w.now?.door.hero === P.hero) return;
      if (P.place.early && early?.hero === P.hero && (!w.owner.inside || w.owner.hero === P.hero)) return;
      if (w.owner.hero === P.hero && told && (close || D.carried)) return;
      if (w.owner.inside || (P.seen && !P.drawn) || (!P.drawn && ++idle > PATIENCE)) P.release();
      else if (P.drawn) idle = 0;
    },
  };
};
export default make;
