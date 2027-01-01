import { apart, keepLatest } from '../backlog.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { clamp } from '../dsp.ts';
import { BrokenGuards } from '../entry-cost/guard.ts';
import type { SoundDef } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import type { Cue } from './model.ts';
import { MELEE_EVENTS, beatOf, meleeCues, type MeleeBeat, type MeleeMoment, type MeleePayload } from './melee-cues.ts';
import { floorsPlayer, guardGives, Landings, weigh, type Blow } from '../move-action/landing.ts';
import { mark, type Struck } from '../entry-fraysound/strikes.ts';
import { prepare } from './reels.ts';
import type { On, Out, Pending } from './stage.ts';

const WARM = ['stumble_steps', 'melee_snap', 'melee_knock', 'melee_body', 'melee_weight', 'melee_guard', 'melee_swish', 'melee_heave', 'melee_brace', 'melee_dodge', 'melee_slip', 'melee_floor'];

interface Sent extends MeleePayload, Blow { officer?: boolean; x?: number; y?: number; z?: number; ped?: object }
interface Fights { melee?: { quiet?: boolean } }
interface Due { beat: MeleeBeat; at: V3 | null; mine: boolean; chain?: boolean; who?: object; more?: Cue[]; struck?: Struck }

const SAME = 0.15, DOWN = 1.2;
const BASE = /^(punch|punch_heavy|kick|block|hurt|grunt)$/;
const lane = (m: MeleeMoment) => (m === 'block' ? 'hit' : m);
const hold = (m: MeleeMoment) => (m === 'knockdown' ? DOWN : SAME);
const copy = (p: V3): V3 => ({ x: p.x, y: p.y, z: p.z });

export class Melee {
  last = -9;
  private ctx: Ctx; private m: Mixer; private out: Out;
  private combo = 0; private swung = -9; private contact = -9; private late = 0; private guards = new BrokenGuards();
  private told: Due[] = []; private old: Due[] = []; private asked: Due[] = [];
  private implied = new Set<Due>();
  private voiced = new Map<string, number>(); private felled = new WeakMap<object, number>();
  private queue: Pending[]; private held: () => Pending[];
  private falls: Landings;

  constructor(ctx: Ctx, m: Mixer, out: Out, on: On, queue: Pending[] = [], held: () => Pending[] = () => []) {
    this.ctx = ctx; this.m = m; this.out = out; this.queue = queue; this.held = held;
    prepare(m, WARM);
    this.falls = new Landings(ctx, m, out);
    this.take();
    const hears = on as unknown as (k: string, f: (p: Sent) => void) => void;
    hears('melee:fall', (p) => { this.late = clamp((p as { late?: number }).late || 0, -0.3, 0.5); });
    hears('melee:hit', (p) => this.guards.hear(p as { outcome?: string }));
    for (const n of Object.keys(MELEE_EVENTS)) hears(n, (p) => this.tell(n, p));
    hears('melee:engage', () => { this.take(); prepare(m, WARM); this.falls.warm(); });
    on('player:teleport', () => this.falls.clear());

    on('player:attack', (e) => {
      const { combo } = e;
      if ((e as { move?: string }).move) this.contact = ctx.time;
      if (ctx.time - this.last > 20) prepare(m, WARM);
      this.combo = combo || 0; this.swung = this.last = ctx.time;
      keepLatest(this.old, { beat: { move: 'swing', weight: 0.3, heavy: false }, at: null, mine: true, chain: true });
    });
    on('ped:hit', (e) => {
      const at = Number.isFinite(e.x) ? e : e.ped?.position;
      if (!at || (e.cause ? e.cause !== 'punch' : ctx.services.player.mode === 'drive')) return;
      keepLatest(this.old, { beat: { move: 'hit', weight: 0.4, heavy: false }, at: copy(at), mine: e.byPlayer, chain: e.byPlayer });
      const st = e.ped?.state;
      if (st === 'hit' || st === 'down') keepLatest(this.old, { beat: { move: 'knockdown', weight: 0.5, heavy: false, lead: (st === 'hit' ? 0.18 : 0) + this.floor() }, at: copy(at), mine: e.byPlayer });
    });
    on('player:damaged', ({ amount, source }) => {
      if (source === 'fight') { if (ctx.time - this.last > 20) prepare(m, WARM); this.last = ctx.time; keepLatest(this.old, { beat: { ...beatOf('melee:hit', { strength: 0.2 + (amount || 5) / 25 })!, taken: true }, at: null, mine: true }); }
    });
  }

  private take() { const f = (this.ctx.services.player as Fights | undefined)?.melee; if (f && !f.quiet) f.quiet = true; }

  private floor() { const c = this.ctx.services.characters?.clipInfo?.('down'); return c ? clamp(c.impact ?? c.duration * 0.7, 0.3, 1.2) : 0.75; }

  private tell(n: string, p: Sent) {
    const read = beatOf(n, p);
    if (!read) return;
    const beat = weigh(read, p);
    this.take();
    if (this.ctx.time - this.last > 20) { prepare(this.m, WARM); this.falls.warm(); }
    const t = (this.last = this.ctx.time);
    const at = Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x!, y: p.y ?? this.ctx.services.player.position.y, z: p.z! } : null;
    if (beat.move === 'swing' && p.by !== 'opponent') this.contact = t + (beat.lead ?? 0);
    const d: Due = { beat, at, mine: true, who: p.ped, more: beat.move === 'hit' ? guardGives(p) : undefined, struck: p as Struck };
    if (beat.move === 'knockdown') { this.fell(d, false); return; }
    keepLatest(this.told, d);
    if (floorsPlayer(p)) this.fell({ ...d, more: undefined, who: this, beat: { move: 'knockdown', weight: beat.weight, heavy: true, accent: true, taken: true, lead: this.falls.plain() } }, false);
    if (beat.move === 'hit' && (p.outcome === 'knockdown' || p.outcome === 'ko') && (!p.officer || p.ped || this.asked.length)) this.fell({ ...d, beat: { move: 'knockdown', weight: beat.weight, heavy: beat.heavy, accent: p.outcome === 'ko', taken: beat.taken, lead: 0.15 + this.floor() } }, true);
    if (beat.move === 'hit' && p.outcome === 'stagger' && beat.heavy) keepLatest(this.told, { beat: { move: 'stagger', weight: beat.weight * 0.7, heavy: false }, at, mine: true });
  }
  private fell(d: Due, implied: boolean) {
    const twin = this.told.find((o) => o.beat.move === 'knockdown' && (!o.who || !d.who || o.who === d.who));
    if (!twin) { keepLatest(this.told, d); if (implied) this.implied.add(d); return; }
    if (implied) return;
    if (this.implied.delete(twin)) twin.beat.lead = d.beat.lead;
    twin.beat.weight = Math.max(twin.beat.weight, d.beat.weight); twin.beat.accent ||= d.beat.accent;
  }
  private near(p: V3, r: number) { const q = this.ctx.services.player.position; return Math.hypot(p.x - q.x, p.z - q.z) < r; }

  request(def: SoundDef, o: PlayOpts) {
    if (!/^(punch|punch_heavy|kick|block)$/.test(def.name)) return;
    const at = o.at ? copy(o.at) : null, mine = !at || this.near(at, 3), heavy = def.name === 'punch_heavy' || def.name === 'kick';
    keepLatest(this.asked, { beat: { move: def.name === 'block' ? 'block' : 'hit', weight: heavy ? 0.8 : 0.4, heavy }, at, mine, chain: mine && def.name === 'punch' });
  }

  covers(move: MeleeMoment, within = hold(move)) {
    const t = this.ctx.time, k = lane(move);
    if (move === 'swing') return Math.abs(t - this.contact) <= SAME || (t > this.contact - 1.5 && t <= this.contact);
    return t - (this.voiced.get(k) ?? -9) <= within || this.told.some((d) => lane(d.beat.move) === k);
  }
  fromFall(move: 'stagger' | 'knockdown', source: string | undefined, strength = 4) {
    if (this.covers(move, move === 'stagger' ? 0.5 : DOWN)) return true;
    if (!/melee|fight|punch/.test(source ?? '')) return false;
    this.last = this.ctx.time;
    keepLatest(this.old, { beat: { ...beatOf('melee:hit', { strength: strength / 8 })!, move, lead: this.floor() }, at: null, mine: true });
    return true;
  }

  private drop(re: RegExp, lists = [this.queue, this.held()]) { for (const l of lists) for (let i = l.length - 1; i >= 0; i--) if (re.test(l[i].def.name)) l.splice(i, 1); }

  follow(dt: number) { this.falls.update(dt); }

  update() {
    this.take();
    if (!this.told.length && !this.old.length && !this.asked.length) return;
    try { this.settle(); } finally { this.late = 0; this.told.length = this.old.length = this.asked.length = 0; this.implied.clear(); }
  }

  private settle() {
    const t = this.ctx.time;
    const kept = this.old.filter(({ beat: { move } }) => {
      if (!(this.covers(move) || ((move === 'stagger' || move === 'knockdown') && this.covers('hit')))) return true;
      if (move === 'swing') this.drop(/^swing$/); else if (move === 'hit') this.drop(BASE);
      return false;
    });
    if (this.asked.length && this.covers('hit')) this.drop(BASE, [this.held()]);
    const given = this.guards.fill(this.told);
    if (given.length) apart(() => this.out.play(given));
    for (const d of this.told) {
      const k = lane(d.beat.move);
      if (k === 'knockdown' && d.who) {
        if (t - (this.felled.get(d.who) ?? -9) < 0.5) continue;
        this.felled.set(d.who, t);
      }
      this.voiced.set(k, t);
      if (k === 'knockdown' && !d.beat.taken && d.beat.lead !== undefined) d.beat.lead += this.late;
      this.voice(d, true);
    }
    for (const d of kept) this.voice(d, false);
    if (!this.old.some((d) => d.beat.move === 'hit') && !this.covers('hit')) for (const d of this.asked) this.voice(d, false);
  }

  private voice(d: Due, bare: boolean) { apart(() => this.sound(d, bare)); }
  private sound(d: Due, bare: boolean) {
    const { at, mine } = d;
    if (!mine && at && this.m.dist(at) > 30) return;
    let beat = d.beat;
    if (d.chain && this.ctx.time - this.swung < 0.6) { const c = Math.min(2, this.combo); beat = { ...beat, weight: c >= 2 ? 0.85 : 0.3 + c * 0.15, heavy: c >= 2 }; }
    const o = mine || !at ? {} : { at: { x: at.x, y: at.y + (beat.move === 'knockdown' ? 0.3 : 1), z: at.z } };
    const cues = meleeCues(beat, this.out.floor(), bare, this.m.maxVoices > 20 && mine), scale = mine ? (beat.move === 'swing' && beat.taken ? 0.85 : 1) : 0.8;
    if (bare && beat.move === 'knockdown') this.falls.voice(cues, beat.lead ?? 0, beat.taken ? undefined : d.who, o, scale);
    else this.out.play(mark(d.more?.length ? [...d.more, ...cues] : cues, beat, bare ? d.struck : undefined), o, scale);
  }
}
