import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { hearing } from '../peaceful-audio/events.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { isCarPack } from '../carfx/bank.ts';
import { packOf } from '../carfx/sounds.ts';
import { isOpenAir, type Engines } from '../engines.ts';
import { bundleOf, target } from '../gamefx/catalog.ts';
import { raceCues } from '../nfurn/racecues.ts';
import { kazoo } from '../move-kazoo/index.ts';
import { surfaceOf, type SoundDef, type Surface } from '../library.ts';
import { horns } from '../nfence/horns.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { Boarding } from './boarding.ts';
import { riders } from '../nport2/riders.ts';
import { fights } from './fights.ts';
import { theftSounds } from '../entry-jackfeel/thefts.ts';
import type { Cue } from './model.ts';
import { Moves } from './moves.ts';
import { treads } from '../nport2/tread.ts';
import { props } from './props.ts';
import { prepare, reelsOf, useReels } from './reels.ts';
import { MORE } from './more.ts';
import type { On, Out, Part, Pending, Stage } from './stage.ts';
import { reinforce, type Shot } from './voicing.ts';

function covered(entries: Iterable<AssetEntry>) {
  const out = new Set<string>();
  for (const e of entries) {
    if (e?.category !== 'audio' || !Array.isArray(e.extra?.takes)) continue;
    const car = isCarPack(e);
    if (!car && !bundleOf(e.extra.gamefx)) continue;
    for (const t of e.extra.takes as { sound: string }[]) if (car ? packOf.has(t?.sound) : target(t?.sound)) out.add(t.sound);
  }
  return out;
}

export function layReels(m: Mixer, assets: Pick<Assets, 'fetch' | 'entries'> | undefined) {
  if (!assets?.entries?.size) return;
  const taken = covered(assets.entries.values());
  useReels(m, assets, (n) => taken.has(n));
}

const doored = (v: Vehicle | undefined): v is Vehicle => !!v && !isOpenAir(v) && v.kind !== 'bus';

export class Layers {
  private parts: Part[] = [];
  private m: Mixer; private ctx: Ctx;
  private guard: (f: () => void) => void;
  private sweep = 0; private riding: string[] = [];

  constructor(ctx: Ctx, m: Mixer, e: Engines, shot: Shot, floor: () => Surface, guard: (f: () => void) => void, queue: Pending[], held: () => Pending[]) {
    this.m = m; this.ctx = ctx; this.guard = guard;
    const on: On = (k, f) => { hearing(ctx.events).on(k, (p) => { if (ctx.services.player) guard(() => f(p ?? ({} as GameEvents[typeof k]))); }); };
    const out: Out = {
      play: (cues: Cue[], o: PlayOpts = {}, scale = 1) => {
        for (const c of cues) {
          if (!(c.volume > 0.03)) continue;
          const p = { ...o, volume: c.volume * scale * (0.9 + m.rng() * 0.2), pitch: c.pitch, delay: c.delay || undefined, force: c.force };
          shot(c.name, p); reinforce(m, c.name, p);
        }
      },
      from: (v, mine) => (mine ? {} : { at: { x: v.position.x, y: v.position.y + 0.8, z: v.position.z }, outside: true }),
      ground: ({ position: p }) => surfaceOf(ctx.services.world?.surfaceAt(p.x, p.z, p.y + 0.5)) ?? 'asphalt',
      floor: () => floor(),
    };
    const doors = new Boarding(ctx, e, shot, out);
    on('vehicle:enter', ({ vehicle: v }) => { if (doored(v)) doors.begin(v, true); });
    on('vehicle:exit', ({ vehicle: v }) => { if (doored(v) && Math.abs(v.speed) < 8) doors.begin(v, false); });
    this.parts.push(doors, new Moves(ctx, m, e, out, on));
    guard(() => { const p = riders({ ctx, m, e, shot, out, on, queue, held }); if (p) this.parts.push(p); });
    this.riding = (reelsOf(m)?.names ?? []).filter((n) => /^(crash_|cycle_|nudge_|grazed_|hit_|scrape|grind_|road_|rail_)/.test(n));
    const stage: Stage = { ctx, m, e, shot, out, on, queue, held };
    guard(() => { const p = horns(stage); if (p) this.parts.push(p); });
    guard(() => this.parts.push(treads(stage)));
    for (const make of MORE) guard(() => { const p = make(stage); if (p) this.parts.push(p); });
    guard(() => this.parts.push(theftSounds(stage)));
    guard(() => { const p = fights(stage); if (p) this.parts.push(p, props(stage)); });
    guard(() => { const p = raceCues(stage); if (p) this.parts.push(p); });
    guard(() => { const p = kazoo(stage); if (p) this.parts.push(p); });
  }

  request(def: SoundDef, o: PlayOpts) {
    if (!this.ctx.services.player) return false;
    let took = false;
    for (const p of this.parts) {
      if (!p.request) continue;
      this.guard(() => { took = p.request!(def, o); });
      if (took) return true;
    }
    return false;
  }
  update(dt: number) {
    for (const p of this.parts) if (p.update) this.guard(() => p.update!(dt));
    const reels = reelsOf(this.m);
    if (!reels || (this.sweep -= dt) > 0) return;
    this.sweep = 2;
    if (this.ctx.services.player.vehicle && this.riding.length) prepare(this.m, this.riding);
    reels.trim(this.m);
  }
  settle(queue: Pending[], held: Pending[]) { for (const p of this.parts) if (p.settle) this.guard(() => p.settle!(queue, held)); }
}
