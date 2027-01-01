import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance } from '../../characters/api.ts';
import type { Figure } from '../../interiors/hero-crowd.ts';
import type { HeroLevel, HeroSpec } from '../../interiors/hero-spec.ts';
import { EarlyRoam } from '../hillclimb/walkin-folk-life.ts';
import type { NpcOptions } from '../../pedestrians/api.ts';
import { Strollers } from '../strollers.ts';
import { authoredLook, authoredWay, keepAuthored } from './gender-authored.ts';
import { wardrobeFrom } from './gender-look.ts';
import { atStand, isHost } from './wcs-stand.ts';

interface Walker { f: Figure; y: number; wait: number; actor: { position: { x: number; z: number }; ped?: { look: Appearance } } }
type Roam = {
  ctx: Ctx; spec: HeroSpec; level: HeroLevel | null; dress: Strollers['dress'];
  take(f: Figure): boolean; setOff(s: Walker, kept: XZ[]): boolean; passable(a: XZ, b: XZ, y: number): boolean;
  rest(s: Walker, ok?: boolean): void; pos(s: Walker): XZ;
};

const specs = new WeakMap<object, HeroSpec>();
let strolls = false;

export function hookStrolls() {
  if (strolls) return;
  strolls = true;
  const P = Strollers.prototype as unknown as Roam;
  const { dress, take, setOff, passable, rest } = P;
  const going = new WeakMap<Roam, Walker>();
  const wardrobe = (ctx: Ctx) => wardrobeFrom(ctx.services.characters, (id) => ctx.assets?.get(id));
  P.dress = function (f, o) {
    specs.set(this, this.spec);
    const own = keepAuthored(this.ctx, this.spec, { dress: (g: Figure, n: NpcOptions) => dress.call(this, g, n) } as unknown as Strollers);
    own.dress(f, o);
  };
  P.take = function (f) {
    specs.set(this, this.spec);
    if (isHost(f.p)) return false;
    if (f.opts?.appearance) f.opts.appearance = authoredLook(this.spec, f, f.opts.appearance, this.ctx.services.characters, wardrobe(this.ctx));
    return take.call(this, f);
  };
  P.setOff = function (w, kept) {
    going.set(this, w);
    try { return setOff.call(this, w, kept); } finally { going.delete(this); }
  };
  P.passable = function (a, b, y) {
    const look = going.get(this)?.f.opts?.appearance;
    if (look && this.level && !authoredWay(this.spec, this.level, a, b, y, look)) return false;
    return passable.call(this, a, b, y);
  };
  P.rest = function (w, ok) {
    rest.call(this, w, ok);
    const at = this.pos(w);
    if (atStand(at[0], at[1], w.y)) w.wait = 0.2;
  };
}

let hooked = false;
export function hookParked() {
  if (hooked) return;
  hooked = true;
  const P = EarlyRoam.prototype as unknown as {
    r: { list: Walker[] }; ctx: Ctx; parked: { f: Figure; a?: { look: Appearance } }[];
    park(): void; wake(): void;
  };
  const park = P.park, wake = P.wake;
  const keep = (e: { r: object; ctx: Ctx }, f: Figure, a?: { look: Appearance }) => {
    const spec = specs.get(e.r), look = a?.look ?? f.opts?.appearance;
    if (!spec || !look) return;
    const k = authoredLook(spec, f, look, e.ctx.services.characters, wardrobeFrom(e.ctx.services.characters, (id) => e.ctx.assets?.get(id)));
    if (a) a.look = k;
    if (f.opts) Object.assign(f.opts, { appearance: k, gender: k.gender, role: k.role });
  };
  P.park = function () {
    for (const w of this.r.list) keep(this, w.f, w.actor.ped);
    park.call(this);
  };
  P.wake = function () {
    for (const p of this.parked) keep(this, p.f, p.a);
    wake.call(this);
  };
}
