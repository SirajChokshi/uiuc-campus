import type { VehicleKind } from '../../vehicles/api.ts';
import type { Cue, Hit, Stuff } from '../action/model.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { PlayOpts } from '../mixer.ts';

interface Voice {
  layer: string; lead: number; tune: number;
  base: number; pitch: number; cut: number;
  mass: number; debris: number;
  tail?: [string, number, number, number];
  glass: boolean;
}

const v = (layer: string, lead: number, tune: number, base: number, pitch: number, cut: number, mass: number, debris: number, glass: boolean, tail?: Voice['tail']): Voice => ({ layer, lead, tune, base, pitch, cut, mass, debris, glass, tail });
const VOICES: Record<Stuff, Voice> = {
  car: v('hit_crumple', 1.7, 1.05, 0.72, 1.06, 0, 0.75, 1, true, ['hit_hollow', 0.7, 0.9, 0.06]),
  wall: v('hit_masonry', 1.5, 0.95, 0.85, 0.93, 5000, 1.15, 0.8, true),
  pole: v('hit_pole', 2.4, 1.25, 0.65, 1.12, 0, 0.7, 0.5, true, ['hit_pole', 1, 1.5, 0.1]),
  hollow: v('hit_hollow', 1.8, 0.9, 0.55, 1.05, 6000, 0.55, 0.6, false, ['hit_hollow', 0.9, 0.75, 0.14]),
  tree: v('hit_tree', 1.8, 0.95, 0.6, 0.85, 1400, 1.1, 0.3, true, ['hit_hedge', 0.9, 0.8, 0.12]),
  hedge: v('hit_hedge', 1.1, 1, 0.2, 1, 900, 0.3, 0, false, ['hit_hedge', 0.6, 0.85, 0.15]),
  wood: v('impact_wood', 0.8, 1.3, 0.6, 1.05, 4000, 0.7, 0.4, false, ['hit_tree', 1.5, 1.5, 0.01]),
  fence: v('hit_fence', 2.1, 1.05, 0.45, 1.15, 0, 0.45, 0.5, false, ['hit_fence', 0.9, 0.9, 0.16]),
};

const SIZE: Partial<Record<VehicleKind, number>> = { hatchback: 1.08, sports: 1.04, suv: 0.95, pickup: 0.94, van: 0.92, ambulance: 0.92, truck: 0.84, firetruck: 0.82, bus: 0.82 };

const spanOf = (k: number) => lerp(0.5, 1, smoothstep(0.05, 0.85, k));

export interface Blow { hit: Hit; kind: VehicleKind; zone?: string }

function colourCues(cues: Cue[], { hit, kind, zone = '' }: Blow): Cue[] {
  if (hit.small) return cues;
  const V = VOICES[hit.stuff], k = hit.k, span = spanOf(k), size = SIZE[kind] ?? 1, out: Cue[] = [];
  const side = zone === 'left' || zone === 'right', rear = zone.startsWith('rear');
  const lead = V.lead * lerp(1, 1.5, smoothstep(0.4, 1, k));
  let named = false;
  for (const c of cues) {
    let volume = c.volume * span, pitch = c.pitch ?? 1;
    if (c.name === V.layer && !named) { named = true; volume *= lead; pitch *= V.tune; }
    else if (c.name === 'hit_mass') volume *= V.mass * (hit.glance ? 0.5 : 1) * (rear ? 0.65 : 1);
    else if (c.name === 'hit_cabin') volume *= lerp(0.6, 1, clamp(V.mass)) * (hit.glance ? 0.6 : 1);
    else if (c.name === 'hit_debris') volume *= V.debris;
    else if (c.name === 'glass_break') { if (!V.glass || hit.glance) continue; }
    else if (c.name === 'hit_masonry') volume *= 0.5;
    else if (c.name === 'hit_plastic') volume *= side ? 0.6 : rear ? 2 : 0.8;
    else if (c.name === 'hit_hollow') volume *= 2.4;
    out.push({ ...c, volume: Math.min(volume, 3), pitch });
  }
  if (!named && hit.stuff === 'car') out.push({ name: 'hit_crumple', volume: (0.7 + k) * span, pitch: 1.1 * size, delay: 0.03 });
  if (V.tail && !hit.glance) {
    const [name, level, tune, delay] = V.tail;
    out.push({ name, volume: level * (0.6 + k * 0.9) * span, pitch: tune, delay, force: true, lean: 0.8 });
  }
  if (hit.stuff === 'wood' && !hit.glance) out.push({ name: 'hit_plastic', volume: (1.2 + k) * span, pitch: 0.8, delay: 0.03, force: true }, { name: 'hit_plastic', volume: (0.7 + k * 0.6) * span, pitch: 0.95, delay: 0.13, force: true });
  return out;
}

function colourBase(o: PlayOpts, { hit, kind, zone = '' }: Blow): PlayOpts {
  if (hit.small) return o;
  const V = VOICES[hit.stuff], k = hit.k;
  const share = lerp(V.base, Math.max(V.base, hit.stuff === 'hedge' ? 0.3 : 0.72), smoothstep(0.5, 1, k));
  const volume = (o.volume ?? 1) * spanOf(k) * share * (hit.glance ? 0.4 : 1);
  const pitch = (o.pitch ?? 1) * V.pitch * (SIZE[kind] ?? 1) * (zone.startsWith('rear') ? 1.06 : 1);
  const cut = V.cut ? V.cut * lerp(0.8, 1.6, k) : o.cutoff;
  return { ...o, volume, pitch, cutoff: cut };
}

export class Impacts {
  private blow: Blow | null = null;
  take(cues: Cue[], blow: Blow) { this.blow = blow; return colourCues(cues, blow); }
  settle(queue: { def: { name: string }; o: PlayOpts }[]) {
    if (!this.blow) return;
    for (const q of queue) if (!q.o.at && /^crash(_light|_heavy)?$/.test(q.def.name)) q.o = colourBase(q.o, this.blow);
    this.blow = null;
  }
}
