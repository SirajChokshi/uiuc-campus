import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance, CharactersService } from '../../../characters/api.ts';
import { dist } from '../../graph.ts';
import { local, type Roads, type Stop } from '../../packs/jobs/roads.ts';
import { kit } from '../../plan.ts';
import type { Casting } from '../../play-real/jobs/patrol.ts';
import type { Item, KindDef, Look, Round } from '../../play-remix/moving/api.ts';
import { build, sizeOf, warm } from '../../play-remix/moving/looks.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import { layPatches, type LaidHaul } from './patches.ts';
import { spotKey, type Hand, type Scenery, type Thing } from './scene.ts';
import { castLook, settledLook, stampLook } from '../persona.ts';

export const lookKey = (l: Look) => (typeof l === 'string' ? l : `${l[0]?.prop ?? 'box'}:${l.length}:${JSON.stringify(l).length}`);

export function kerb(sites: Sites, st: Stop, n = 0): XZ {
  const yaw = kit.yawTo(st.curb, st.center), free = (x: number) => !sites.blocked(local(st.curb, yaw, 0.4, x), 0.7);
  const side = free(1.8) ? 1.8 : -1.8, opts = [side, -side, side * 2, -side * 2, side * 3].filter(free);
  return local(st.curb, yaw, 0.4, opts.length ? opts[n % opts.length] : side);
}
export function back(sites: Sites, st: Stop, p: XZ): XZ {
  const d = dist(st.center, st.curb) || 1, ux = (st.curb[0] - st.center[0]) / d, uz = (st.curb[1] - st.center[1]) / d;
  for (const k of [1.6, 1, 0.5]) { const q: XZ = [p[0] + ux * k, p[1] + uz * k]; if (!sites.blocked(q, 0.5) && !sites.onRoadway(q) && !sites.fenced(p, q)) return q; }
  return p;
}
export const post = (sites: Sites, st: Stop, n = 0) => back(sites, st, n ? kerb(sites, st, n + 1) : st.curb);

export function resting(sites: Sites, st: Stop, n: number, taken: (p: XZ) => boolean): XZ {
  const yaw = kit.yawTo(st.curb, st.center), first = kerb(sites, st, n);
  const ok = (p: XZ) => !sites.blocked(p, 0.7) && !sites.onRoadway(p) && !sites.fenced(st.curb, p) && !taken(p);
  if (ok(first)) return first;
  for (let i = 0; i < 5; i++) { const p = kerb(sites, st, n + i); if (ok(p)) return p; }
  for (const deep of [0.6, 1.6, 2.6]) for (let i = 1; i < 9; i++) for (const s of [1, -1]) {
    const p = local(st.curb, yaw, -deep, s * (1.2 + i * 1.1));
    if (ok(p) && sites.clearLine(st.curb, p)) return p;
  }
  return first;
}

export function friendOf(it: Item, place = it.to?.name, C?: CharactersService): { look: Appearance; cast: Casting } {
  const name = `${it.name}’s friend`;
  return { look: castLook({ seed: (it.look.seed ?? 1) + 17, outfit: 'casual', backpack: false }, { name, role: 'helper', places: [place] }, C), cast: { role: 'ally', name } };
}

const friendAt = friendOf;

export const giverOf = (it: Item, C?: CharactersService) => stampLook(it.look, { name: it.name, role: 'customer', places: settledLook(it.look, it.name) ? undefined : [it.from?.name], keepsName: true }, C);

interface Pickup { load: Thing; giver: Hand; id: string }
interface Receiver { at: XZ; round: number; hand: Hand }

export class Staging {
  readonly scene: Scenery;
  private sites: Sites; private ctx: Ctx; private shadows: boolean;
  private pickups = new Map<Item, Pickup>();
  private ids = new Map<Item, string>();
  private receivers: Receiver[] = [];

  constructor(scene: Scenery, ctx: Ctx, sites: Sites, shadows: boolean) { this.scene = scene; this.ctx = ctx; this.sites = sites; this.shadows = shadows; }

  model(l: Look) { return build(l, this.shadows, this.ctx); }

  lay(rounds: readonly Round[], roads: Roads, level: number, defOf: (id: string) => KindDef | undefined, haul: LaidHaul) {
    const jobs: (() => void)[] = [];
    rounds.forEach((r, i) => {
      const def = defOf(r.kind);
      let dress: ReturnType<NonNullable<KindDef['dress']>> = {};
      try { dress = def?.dress?.(r, roads, !this.shadows) ?? {}; } catch (e) { console.warn(`[activities] moving ${r.kind}`, e); }
      const seen: Item[] = [];
      r.items.forEach((it, j) => {
        const n = seen.filter((q) => dist(q.from.curb, it.from.curb) < 4).length;
        seen.push(it);
        it.look = giverOf(it, this.ctx.services.characters);
        const id = `load:${it.cargo.id}@${spotKey(it.from.curb)}:${j}`;
        this.ids.set(it, id);
        this.scene.expect(it.from.curb, id);
        this.scene.expect(it.to.curb, `to@${spotKey(it.to.curb)}`);
        jobs.push(() => { if (!it.hidden) this.pickups.set(it, this.pickup(it, n, i, id)); this.expectAt(it.to, it, i); });
      });
      for (const st of dress.drops ?? []) { this.scene.expect(st.curb, `to@${spotKey(st.curb)}`); jobs.push(() => this.expectAt(st, r.items[0], i)); }
      warm(this.ctx, (dress.things ?? []).map((t) => t.look));
      for (const t of dress.things ?? []) {
        this.scene.expect(t.at, `${lookKey(t.look)}@${spotKey(t.at)}`);
        jobs.push(() => this.scene.thing(() => this.model(t.look), t.at, t.yaw ?? 0, t.k ?? 1, { what: lookKey(t.look), r: t.r, tall: t.tall, round: i, leaves: !!t.road, due: t.road ? 0 : undefined }));
      }
      for (const q of dress.folk ?? []) {
        this.scene.expect(q.at, `who@${spotKey(q.at)}`);
        const near = r.items.flatMap((it) => [it.from, it.to]).find((st) => dist(st.curb, q.at) < 15);
        const look = stampLook(q.look ?? kit.student(rngFrom(`moving${spotKey(q.at)}`), { outfit: 'casual', backpack: false }), { role: q.look?.occupation || 'helper', places: settledLook(q.look) ? undefined : [near?.name] }, this.ctx.services.characters);
        jobs.push(() => this.scene.hand(q.at, kit.yawTo(q.at, q.face), look, { anim: q.anim, or: q.or, round: i }));
      }
      if (def?.patches !== false) {
        const legs = r.items.filter((it) => !it.hidden).map((it): [XZ, XZ] => [it.from.center, it.to.center]);
        const spots = layPatches(roads, legs, level);
        for (const s of spots) this.scene.expect(s.at, `rough@${spotKey(s.at)}`);
        jobs.push(() => haul.prepare(this.scene, spots, i));
      }
    });
    for (const j of jobs) j();
    this.scene.open();
  }

  private pickup(it: Item, n: number, round: number, id: string): Pickup {
    const st = it.from, at = post(this.sites, st, n), m = sizeOf(it.cargo.look);
    const load = this.scene.thing(() => this.model(it.cargo.look), kerb(this.sites, st, n), kit.yawTo(st.curb, st.center) + Math.PI, 1, { what: lookKey(it.cargo.look), id, round, r: Math.max(1.2, Math.max(m.x, m.z) / 2), tall: Math.max(1.5, m.y) });
    const giver = this.scene.hand(at, kit.yawTo(at, st.center), it.look, { id: `giver:${id}`, round, cast: { role: 'ally', name: it.name } });
    return { load, giver, id };
  }
  fetch(it: Item, n: number, round: number): Pickup {
    it.look = giverOf(it, this.ctx.services.characters);
    const p = this.pickups.get(it);
    this.pickups.delete(it);
    const got = p && !p.load.gone ? p : this.pickup(it, n, round, this.idOf(it));
    got.load.claimed = got.giver.claimed = true;
    return got;
  }
  idOf(it: Item) { return this.ids.get(it) ?? `load:${it.cargo.id}@${spotKey(it.from.curb)}`; }

  private expectAt(st: Stop, it: Item, round: number): Receiver {
    const friendOf = (q: Item) => friendAt(q, st.name, this.ctx.services.characters);
    const had = this.receivers.find((q) => q.round === round && !q.hand.gone && !q.hand.off && dist(q.at, st.curb) < 4);
    if (had) return had;
    const at = post(this.sites, st), who = friendOf(it);
    const q = { at: st.curb, round, hand: this.scene.hand(at, kit.yawTo(at, st.center), who.look, { id: `taker@${spotKey(st.curb)}`, round, cast: who.cast }) };
    this.receivers.push(q);
    return q;
  }
  receiver(st: Stop, it: Item, round: number): Hand {
    const q = this.expectAt(st, it, round);
    q.hand.claimed = true;
    return q.hand;
  }
}
