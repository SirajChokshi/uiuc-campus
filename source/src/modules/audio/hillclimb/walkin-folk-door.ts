
import type { Building, Entrance } from '../../../core/data.ts';
import { depthOf, reach, sideOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { doorSound } from '../nsound/doorways.ts';

interface Queued { fam: string; def: SoundDef; o: PlayOpts }
interface Hooks { queue: Queued[]; m: Pick<Mixer, 'hasClip'>; quietT?: number }

const NEAR = 2.2, GONE = 4.5;

const half = (name: string): SoundDef => ({ ...SOUNDS.get('door')!, name, group: 'Assets', dur: 0.7, vars: 1, jitter: 0.03 });

export interface Voice { open: string; shut: string; volume: number }
export function voiceOf(b: Pick<Building, 'kind'> | undefined, e: Pick<Entrance, 'door' | 'kind' | 'treatment'> | undefined, glass: boolean): Voice | null {
  const kind = b?.kind ?? '';
  if ((e?.door as string) === 'open' || e?.kind === 'gate') return null;
  if (e?.treatment === 'revolving') return { open: 'door_auto', shut: '', volume: 0.8 };
  const was = /dorm|house|residential/.test(kind) ? 'door' : 'door_heavy', name = doorSound(kind, e, was);
  if (name === 'glass' && glass) return { open: 'sfx_door_glass_open', shut: 'sfx_door_glass_close', volume: 0.6 };
  if (e?.door === 'metal') return { open: 'door_open', shut: 'door_metal', volume: 0.8 };
  return { open: 'door_open', shut: 'door_close', volume: name === 'door' ? 0.9 : 1 };
}

export class DoorVoice {
  private ctx: Ctx;
  private d: Passage | null = null;
  private e: Entrance | undefined;
  private b: Building | undefined;
  private ajar = false;
  private last = -9;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get hooks() { const h = reach<Hooks>(this.ctx, 'audiohooks'); return h?.queue && h.m ? h : null; }

  opened(d: Passage, b: Building, e: Entrance) {
    if (this.d && this.d.at !== d.at) this.shut();
    this.d = d; this.b = b;
    const all = this.ctx.services.buildings?.entrances?.(b) ?? b.entrances ?? [];
    this.e = e.door ? e : all.find((o) => o?.door && o.at && Math.hypot(o.at[0] - e.at[0], o.at[1] - e.at[1]) < 1.5) ?? e;
  }
  crossed() {
    const h = this.hooks;
    if (!h) return;
    for (let i = h.queue.length - 1; i >= 0; i--) if (h.queue[i].fam === 'door' && !h.queue[i].o.at) h.queue.splice(i, 1);
    this.open();
  }
  closed() { this.shut(); this.d = null; }

  tick() {
    const d = this.d;
    if (!d) return;
    const P = this.ctx.services.player, p = P.position, k = depthOf(d, p.x, p.z), r = Math.hypot(p.x - d.at.x, p.z - d.at.z);
    if (this.ajar) { if (r > GONE) this.shut(); return; }
    const v = (P.velocity?.x ?? 0) * d.nx + (P.velocity?.z ?? 0) * d.nz;
    if (Math.abs(k) < NEAR && Math.abs(sideOf(d, p.x, p.z)) < d.width / 2 + 0.6 && v * Math.sign(k) < -0.5) this.open();
  }

  private voice() { const h = this.hooks; return h ? voiceOf(this.b, this.e, !!h.m.hasClip?.('sfx_door_glass_open') && !!h.m.hasClip?.('sfx_door_glass_close')) : null; }
  private play(name: string, volume: number, at: V3) {
    const h = this.hooks, def = name && (SOUNDS.get(name) ?? (name.startsWith('sfx_') ? half(name) : undefined));
    if (!h || !def || this.ctx.time - (h.quietT ?? -99) < 8) return;
    h.queue.push({ fam: 'door', def, o: { at: { x: at.x, y: at.y + 1.1, z: at.z }, volume, outside: false } });
  }
  private open() {
    if (this.ajar || !this.d) return;
    this.ajar = true;
    if (this.ctx.time - this.last < 1) return;
    this.last = this.ctx.time;
    const v = this.voice();
    if (v) this.play(v.open, v.volume, this.d.at);
  }
  private shut() {
    if (!this.ajar || !this.d) return;
    this.ajar = false;
    const v = this.voice();
    if (v) this.play(v.shut, v.volume * 0.9, this.d.at);
  }
}
