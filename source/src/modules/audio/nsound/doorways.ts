import type { Building, Entrance } from '../../../core/data.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import { SOUNDS, familyOf, type SoundDef, type Surface } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';

interface Queued { fam: string; def: SoundDef; o: PlayOpts }
type Way = 'stairs' | 'ramp' | 'door';

const LIGHT = /^(commercial|retail|dining|office|hotel|medical|mixed_use|residential|apartments|dorm)$/;
const SHOP = /^(commercial|retail|dining|mixed_use)$/;
const HOME = /dorm|house|residential/;
const REACH = 10;

export function doorSound(kind: string, e: Pick<Entrance, 'door' | 'kind'> | undefined, was: string): string {
  if (!e) return was;
  const front = e.kind === 'storefront';
  if ((e.door === 'glass' && (front || LIGHT.test(kind))) || (!e.door && front)) return 'glass';
  if (e.door === 'metal' && HOME.test(kind)) return 'door_heavy';
  if ((e.door === 'wood' || e.door === 'glazed_wood') && (front || SHOP.test(kind))) return 'door';
  return was;
}

const half = (name: string): SoundDef => ({ ...SOUNDS.get('door')!, name, group: 'Assets', dur: 0.7, vars: 1, jitter: 0.03 });
const GLASS_OPEN = half('sfx_door_glass_open'), GLASS_CLOSE = half('sfx_door_glass_close');

const STEPS = [0, 0.27, 0.54, 0.82, 1.12];

export class Doorways {
  private ctx: Ctx;
  private m: Mixer;
  private queue: Queued[];
  private floor: () => Surface;
  private warm = false;

  constructor(ctx: Ctx, m: Mixer, queue: Queued[], floor: () => Surface, on: <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => void) {
    this.ctx = ctx; this.m = m; this.queue = queue; this.floor = floor;
    on('interior:enter', (e) => { this.ready(); this.street(e.building); });
    on('interior:exit', (e) => this.street(e.building));
  }

  private has(name: string) { return !!this.m.hasClip?.(name); }
  private get glass() { return this.has(GLASS_OPEN.name) && this.has(GLASS_CLOSE.name); }
  private ready() {
    if (this.warm) return;
    this.warm = true;
    for (const d of [GLASS_OPEN, GLASS_CLOSE, SOUNDS.get('step_stairs')!]) if (this.has(d.name)) this.m.clips?.get(d, () => {});
  }

  settle(held: Queued[]) {
    if (!this.warm && this.ctx.time > 3) this.ready();
    for (let i = held.length - 1; i >= 0; i--) {
      const q = held[i];
      if (q.def.name !== 'door_metal' || q.o.at || !this.ctx.services.interiors?.inside) continue;
      const way = this.way();
      if (way === 'door') {
        if (!this.has('door_metal') && this.has('door')) q.def = SOUNDS.get('door')!;
        continue;
      }
      const step = SOUNDS.get(way === 'stairs' ? 'step_stairs' : `step_${this.floor()}`) ?? SOUNDS.get('step_concrete')!;
      const vol = q.o.volume ?? 1;
      held.splice(i, 1, ...STEPS.map((delay, k) => ({ fam: familyOf(step.name), def: step, o: { volume: vol * (k === STEPS.length - 1 ? 0.8 : 1.25), delay } })));
    }
  }

  private street(b: Building | undefined) {
    const p = this.ctx.services.player?.position;
    if (!b || !p) return;
    const q = this.queue.findLast((c) => c.fam === 'door' && !c.o.at && (c.def.name === 'door' || c.def.name === 'door_heavy'));
    if (!q) return;
    const S = this.ctx.services, all = S.buildings?.entrances?.(b) ?? b.entrances ?? [];
    let best: Entrance | undefined, least = REACH;
    for (const e of S.interiors?.waysIn?.(b.id, true) ?? all) {
      const d = e?.at ? Math.hypot(e.at[0] - p.x, e.at[1] - p.z) : Infinity;
      if (d < least) { least = d; best = e; }
    }
    if (!best) return;
    const e = best.door ? best : all.find((o) => o?.door && o.at && Math.hypot(o.at[0] - best!.at[0], o.at[1] - best!.at[1]) < 1.5) ?? best;
    const name = doorSound(b.kind ?? '', e, q.def.name);
    if (name === q.def.name) return;
    if (name !== 'glass') { q.def = SOUNDS.get(name)!; return; }
    if (!this.glass) return;
    q.def = GLASS_OPEN; q.o = { ...q.o, volume: 0.6 };
    this.queue.push({ fam: 'door', def: GLASS_CLOSE, o: { volume: 0.7, delay: 0.75 } });
  }

  private way(): Way {
    const { ctx } = this, I = ctx.services.interiors, p = ctx.services.player?.position;
    const used = ctx.interactions?.active?.find((a) => ctx.input.pressed(a.action));
    const label = used?.label ?? '';
    if (/^Take stairs\b/.test(label)) return 'stairs';
    if (/^Take ramp\b/.test(label)) return 'ramp';
    if (/^(Enter|Go on into)\b/.test(label)) return 'door';
    const at = used?.item.at && typeof used.item.at !== 'function' ? used.item.at : p;
    if (!at) return 'door';
    const A = I.authoredSurvey;
    const ways: { kind: string; at: [number, number]; radius: number; label?: string }[] = A?.inside
      ? A.ways.filter((w) => !w.walk && Math.abs(w.y - at.y) < 2.5)
      : [...(I.floor?.survey?.ways ?? []), ...(A?.back() ?? []).map((w) => ({ ...w, kind: 'door' }))];
    let best: (typeof ways)[number] | undefined, least = Infinity;
    for (const w of ways) {
      if (w.kind === 'exit' || w.kind === 'elevator') continue;
      const d = Math.hypot(w.at[0] - at.x, w.at[1] - at.z) - (label && w.label === label ? 5 : 0);
      if (d <= w.radius + 1.5 && d < least) { least = d; best = w; }
    }
    return best?.kind === 'stairs' || best?.kind === 'ramp' ? best.kind : 'door';
  }
}

const attached = new WeakMap<object, Doorways>();
export function fitDoorways(owner: object, ctx: Ctx, m: Mixer, queue: Queued[], held: Queued[], floor: () => Surface, on: <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => void) {
  let d = attached.get(owner);
  if (!d) attached.set(owner, (d = new Doorways(ctx, m, queue, floor, on)));
  d.settle(held);
}
