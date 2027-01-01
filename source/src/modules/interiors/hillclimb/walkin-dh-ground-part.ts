
import type { Carve } from '../carve.ts';
import type { Steps } from '../hero-pace.ts';
import type { Crossing, Doorway, Part, PartMaker, WalkIn } from './walkin-api.ts';
import { apart, dugOf, holding, refresh, seen, stats } from './walkin-dh-ground.ts';
import { kept } from './walkin-dh-ground-hook.ts';
import { lower } from './walkin-dh-ground-slot.ts';
import { Ground } from './walkin-hitch-ground.ts';
import { advance, AHEAD, NEARING } from './walkin-hitch-pace.ts';
import { intentOf } from './walkin-intent.ts';

interface Split { view?: unknown; c?: Crossing | null; site?: unknown; inside?: boolean }
interface Hitch { held: { get(h: Doorway['hero']): { ground?: Ground | null } | undefined } }

export function together(shell: unknown, c: Crossing): boolean {
  const s = shell as Split | undefined;
  if (s?.view) return s.c === c && s.site ? !!s.inside : c.inside;
  return c.inside || (!!s && !!c.load?.group?.parent);
}

const make: PartMaker = (w: WalkIn) => {
  const { ctx } = w;
  if (!ctx.scene || !ctx.geo || ctx.config?.capture) return null;
  const aim = intentOf(w);
  let own: { G: Ground; job: Steps | null } | null = null;
  let now: Crossing | null = null, eye: boolean | null = null, look = 0;

  const free = () => { own?.G.free(); own = null; };
  const shelf = (d: Doorway, C: Carve): Ground | null => {
    const G = (w as unknown as { hitch?: Hitch }).hitch?.held.get(d.hero)?.ground;
    return G?.carve === C ? G : own?.G.carve === C ? own.G : null;
  };
  const lend = (d: Doorway) => (C: Carve, f: () => void) => { const G = shelf(d, C); if (G) G.during(f); else f(); };

  const follow = (c: Crossing, side = together(w.shell, c)) => {
    if (c !== now || side === eye) return;
    eye = side;
    seen(c.door.spec, side, lend(c.door));
  };
  const end = () => {
    lower.eye = undefined;
    if (now) seen(now.door.spec, null);
    now = null; eye = null;
  };
  const prepare = (d: Doorway | null | undefined) => {
    const dug = d && dugOf(d.spec);
    if (!dug || shelf(d!, dug.C)) return;
    free();
    const G = new Ground(ctx.scene, dug.C);
    own = { G, job: G.prepare() };
  };

  const part: Part & { dug: unknown } = {
    dug: { stats, holding, dugOf },
    opened(c) {
      end();
      if (!kept.any || apart() || !dugOf(c.door.spec)) return;
      now = c;
      lower.eye = (q, inside) => { if (q === now) follow(now, inside); };
      follow(c);
    },
    crossing(c) { if (c === now) follow(c); },
    crossed(c) { follow(c); },
    update(c) { follow(c); },
    closed(c) { if (c === now) end(); },
    rest() { end(); free(); },
    tick(dt) {
      if (!kept.any) return;
      refresh();
      if (now || (w as { hitch?: Hitch }).hitch || apart()) return;
      if ((look -= dt) <= 0) {
        look = 0.25;
        const d = aim?.door ?? w.heading;
        if (d && !w.owner.inside && Math.hypot(d.at.x - ctx.services.player.position.x, d.at.z - ctx.services.player.position.z) < 12) prepare(d);
        else if (own && !w.owner.inside) {
          const B = own.G.carve.all, p = ctx.services.player.position;
          if (p.x < B.x0 - 45 || p.x > B.x1 + 45 || p.z < B.z0 - 45 || p.z > B.z1 + 45) free();
        }
      }
      if (own?.job && !w.owner.inside) try { if (advance(own.job, aim?.door ? NEARING : AHEAD)) own.job = null; } catch (e) { console.warn('[walkin] ground', e); free(); }
    },
  };
  return part;
};
export default make;
