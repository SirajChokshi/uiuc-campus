import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { along, local, type Cover, type Lane } from '../ncarin1/covers.ts';
import { stallOf, type Guide } from '../ncarin1/hideout.ts';
import { dist } from '../nav.ts';
import { sink } from '../npolice/contact.ts';

type Body = Pick<Vehicle, 'position' | 'yaw' | 'size'>;

const HW = 1.1, HL = 2.3;
const BEAT = 0.5;

const taken = (cars: readonly Body[], x: number, z: number, yaw: number, hw = HW, hl = HL) =>
  cars.some((v) => sink(x, z, yaw, hw, hl, { x: v.position.x, z: v.position.z, vx: 0, vz: 0, hw: v.size.x / 2, hl: v.size.z / 2, yaw: v.yaw }) > 0);

export function vacant(l: Lane, cars: readonly Body[]) {
  if (taken(cars, l.at[0], l.at[1], l.yaw)) return false;
  const [o] = local(l.way, l.at[0], l.at[1]);
  for (let k = 2.5; k <= o + 1; k += 2.5) { const [x, z] = along(l.way, o - k); if (taken(cars, x, z, l.yaw, 0.8, 1.5)) return false; }
  return true;
}

export function stallsOff(c: Cover, l: Lane): Lane[] {
  const out: { s: Lane; k: number }[] = [];
  for (const t of c.space.stalls) {
    const [o, x] = local(l.way, t.at[0], t.at[1]);
    if (o < 8 || Math.abs(x) > 9) continue;
    const post = Math.min(12, ...c.space.posts.map((p) => dist(p[0], p[1], t.at[0], t.at[1])));
    out.push({ k: Math.abs(o - 18) + Math.abs(x) + post, s: { ...l, way: { ...l.way, at: along(t, -4), dir: t.dir }, at: t.at, yaw: yawFromDir(t.dir[0], t.dir[1]) } });
  }
  return out.sort((a, b) => a.k - b.k).map((o) => o.s);
}

export const freeStall = (list: readonly Lane[], l: Lane, cars: readonly Body[]) => list.find((s) => vacant(s, cars)) ?? l;

export class FreeGuide implements Guide {
  private ctx: Ctx;
  private view: Guide;
  private covers: () => readonly { cover: Cover }[];
  private asked: Lane | null = null;
  private lane: Lane | null = null;
  private list: Lane[] = [];
  private shown: Lane | null = null;
  private next = 0;

  constructor(ctx: Ctx, view: Guide, covers: () => readonly { cover: Cover }[]) { this.ctx = ctx; this.view = view; this.covers = covers; }

  show(l: Lane | null) {
    if (l !== this.asked) {
      this.asked = this.shown = l; this.lane = null; this.list = []; this.next = 0;
      const c = l && this.covers().find((m) => m.cover.space.stalls.length && stallOf(m.cover) === l)?.cover;
      if (c && l !== c.lane) { this.lane = c.lane; this.list = [l, ...stallsOff(c, c.lane).filter((s) => !same(s.at, l.at))]; }
    }
    if (this.lane && this.shown && this.ctx.time >= this.next) {
      this.next = this.ctx.time + BEAT;
      const cars = this.cars(this.lane);
      if (this.shown === this.lane || !vacant(this.shown, cars)) this.shown = freeStall(this.list, this.lane, cars);
    }
    this.view.show(this.shown);
  }

  private cars(l: Lane): Body[] {
    const S = this.ctx.services, me = S.player.vehicle, [x, z] = along(l.way, 20), top = S.player.position.y;
    return (S.vehicles?.near?.(x, z, 40) ?? []).filter((v) => v !== me && v.size.x >= 1.2 && Math.abs(v.speed) < 1 && Math.abs(v.position.y - top) < 3);
  }
}

const same = (a: XZ, b: XZ) => a[0] === b[0] && a[1] === b[1];
