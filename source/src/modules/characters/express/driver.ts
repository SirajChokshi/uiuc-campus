
import { Life } from '../climb/face/living.ts';

interface V3 { x: number; y: number; z: number }
interface Q4 { x: number; y: number; z: number; w: number }

export interface HandShape {
  curl: [number, number, number, number];
  thumb: number;
  spread: number;
}
export interface ExpressionState {
  blink: number;
  jaw: number;
  smile: number; frown: number; surprise: number;
  gaze: [number, number];
  hands: [HandShape, HandShape];
}

interface Item { readonly item: string; readonly side: number; readonly parade?: string }
interface Take { readonly clip: { name: string; dur: number; loop: boolean; stride?: number; speed?: number; impact?: number; held?: Item } }
interface Over { readonly clip: Take; readonly at: number; readonly w: number; readonly rate?: number }
export interface Moving {
  readonly cur: Take; readonly time: number;
  readonly layer?: Over | null; readonly poise?: Over | null;
  readonly held?: Item | null;
  readonly ctl?: { readonly blow?: unknown; readonly grip?: unknown; readonly hands?: 'left' | 'right' | 'both' } | null;
}
export interface Posed { readonly at: readonly V3[]; readonly world: readonly Q4[]; readonly local: readonly Q4[] }

export type Tone = 'chatter' | 'greet' | 'annoyed' | 'panic' | 'pain' | 'laugh';
export interface Cues {
  saying: number; tone: Tone;
  looking: boolean; look: V3;
  since: number; jolt: number; startled: boolean;
  fighting: boolean; move: string | null; weary: number;
  cover?: readonly ('bar' | 'flat' | 'loose' | undefined)[];
  loose?: boolean;
  pose?: string; posed?: number;
}
const cues = new WeakMap<object, Cues>();
export function cuesOf(animator: object): Cues {
  let c = cues.get(animator);
  if (!c) cues.set(animator, (c = { saying: 0, tone: 'chatter', looking: false, look: { x: 0, y: 0, z: 0 }, since: 9, jolt: 0, startled: false, fighting: false, move: null, weary: 0 }));
  return c;
}

export interface Intent {
  seed: number;
  blink: number; jaw: number; smile: number; frown: number; surprise: number;
  lids: number; felt: number;
  calm: boolean; walking: boolean; running: boolean;
  spent: number;
  panting: boolean; pant: number; least: number;
  locked: boolean; near: boolean; yaw: number; pitch: number; far: number;
  fixed: boolean; talking: boolean;
  often: number;
  act: string;
}
const intents = new WeakMap<ExpressionState, Intent>();
export const intentOf = (s: ExpressionState): Intent | undefined => intents.get(s);

const HEAD = 4, JAW = 5, handOf = (s: number) => 9 + s * 5;
const CUP = /cup|mug|bottle|can$|^can_|drink|coffee/;
const YAW = 0.5, DOWN = 0.4, UP = 0.3;

const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

type Shape = 'rest' | 'open' | 'flat' | 'fist' | 'loose' | 'cup' | 'phone' | 'point' | 'bar' | 'tap';
const SHAPES: Record<Shape, readonly number[]> = {
  rest: [0.2, 0.26, 0.32, 0.4, 0.2, 0.12],
  open: [0.04, 0.02, 0.03, 0.06, 0, 0.75],
  flat: [0.1, 0.08, 0.1, 0.14, 0.25, 0],
  fist: [1, 1, 1, 1, 1, 0],
  loose: [0.55, 0.62, 0.68, 0.74, 0.5, 0],
  cup: [0.5, 0.54, 0.58, 0.62, 0.6, 0.1],
  phone: [0.36, 0.42, 0.48, 0.56, 0.3, 0.08],
  point: [0, 0.95, 1, 1, 0.85, 0],
  bar: [0.72, 0.75, 0.78, 0.82, 0.75, 0],
  tap: [0.2, 0.6, 0.68, 0.74, 0.4, 0.1],
};

type Mouth = 'still' | 'talk' | 'chat' | 'shout' | 'laugh' | 'breath' | 'open';
interface Act {
  mouth?: Mouth; jaw?: number; smile?: number; frown?: number; surprise?: number;
  lids?: number;
  both?: Shape; right?: Shape; left?: Shape; then?: Shape;
  stay?: boolean;
  watch?: number;
  fixed?: boolean;
  follow?: boolean;
}

const CALM: Act = {}, WALK: Act = {}, ACTING: Act = { follow: true };
const RUN: Act = { mouth: 'breath', both: 'loose', frown: 0.15 };
const FIGHT: Act = { both: 'fist', frown: 0.55, lids: 0.12, stay: true };
const STRIKE: Act = { both: 'fist', frown: 0.8, mouth: 'open', jaw: 0.3, lids: 0.2, stay: true };
const STRUCK: Act = { frown: 1, mouth: 'open', jaw: 0.6, lids: 0.65, follow: true };
const BRUISED: Act = { ...STRUCK, both: 'fist' };
const FALLEN: Act = { frown: 0.7, mouth: 'open', jaw: 0.5, lids: 0.55, stay: true };
const DOWNED: Act = { ...FALLEN, follow: true };
const RISE: Act = { frown: 0.6, mouth: 'open', jaw: 0.18, follow: true };
const WOBBLE: Act = { surprise: 0.8, mouth: 'open', jaw: 0.35, both: 'open' };
const EFFORT: Act = { frown: 0.45, follow: true, fixed: true };
const LAUGH: Act = { smile: 1, mouth: 'laugh', lids: 0.4 };
const JOY: Act = { smile: 1, mouth: 'shout', lids: 0.2 };
const SCREEN: Act = { right: 'phone', watch: 1 };
const CALL: Act = { mouth: 'chat', smile: 0.1, right: 'phone' };
const WHEEL: Act = { both: 'bar', fixed: true };
const LOAD: Act = { both: 'cup', frown: 0.2 };
const TAUNT: Act = { smile: 0.6, frown: 0.4, mouth: 'talk', follow: true };
const SWIM: Act = { both: 'flat', mouth: 'breath', frown: 0.2, fixed: true };

const ACTS = new Map<string, Act>();
const act = (names: string, a: Act) => { for (const n of names.split(' ')) ACTS.set(n, a); };
act('talk', { mouth: 'talk', smile: 0.2 });
act('phone gait_texting idle_texting', SCREEN);
act('phone_call gait_calling idle_calling', CALL);
act('film', { both: 'phone', surprise: 0.35, fixed: true });
act('drink', { right: 'cup', lids: 0.05 });
act('wave', { right: 'open', smile: 0.85, mouth: 'open', jaw: 0.12 });
act('cheer cheer_jump', { ...JOY, both: 'open' });
act('cheer_pump', { ...JOY, right: 'fist' });
act('clap', { both: 'flat', smile: 0.8 });
act('dance', { smile: 0.8, mouth: 'open', jaw: 0.12 });
act('laugh', LAUGH);
act('punch punch2', STRIKE);
act('guard', FIGHT);
act('dodge dodge_left dodge_right dodge_back', { ...FIGHT, both: 'loose' });
act('kick', { frown: 0.6, mouth: 'open', jaw: 0.2, both: 'loose' });
act('hit', STRUCK);
act('flinch', { frown: 0.7, surprise: 0.5, lids: 0.8 });
act('stagger stumble', WOBBLE);
act('down', FALLEN);
act('down_idle', { frown: 0.5, mouth: 'breath', lids: 0.55, stay: true });
act('get_up', RISE);
act('shove', { both: 'flat', frown: 0.9, mouth: 'open', jaw: 0.5 });
act('angry', { frown: 1, mouth: 'shout', follow: true });
act('calm_down', { both: 'open', frown: 0.2, mouth: 'talk' });
act('cower', { surprise: 0.7, frown: 0.7, mouth: 'open', jaw: 0.4, lids: 0.3, fixed: true });
act('startle', { surprise: 1, both: 'open', mouth: 'open', jaw: 0.7 });
act('jack_stumble', WOBBLE);
act('jack_angry', { frown: 1, mouth: 'shout', both: 'loose', stay: true });
act('jack_fear', { surprise: 0.8, frown: 0.6, mouth: 'open', jaw: 0.4, both: 'open', stay: true });
act('jack_pull', { frown: 0.7, both: 'cup', stay: true });
act('gasp', { surprise: 1, mouth: 'open', jaw: 0.75 });
act('duck', { surprise: 0.5, frown: 0.6, lids: 0.6, fixed: true });
act('fall', { surprise: 0.6, mouth: 'open', jaw: 0.35, both: 'open' });
act('apologize', { mouth: 'talk', frown: 0.3, smile: 0.25 });
act('nod', { smile: 0.4 });
act('shake_head', { frown: 0.5 });
act('shrug', { both: 'open', surprise: 0.35 });
act('point', { right: 'point', mouth: 'talk' });
act('high_five', { right: 'open', smile: 1, mouth: 'open', jaw: 0.3 });
act('handoff', { right: 'cup', then: 'open', smile: 0.4 });
act('receive', { right: 'open', then: 'cup', smile: 0.4, stay: true });
act('interact', { right: 'tap', fixed: true });
act('reach pick_up pick_up_table', { right: 'open', then: 'cup', watch: 1 });
act('catch', { both: 'open', then: 'cup', fixed: true, surprise: 0.3 });
act('throw', { right: 'cup', then: 'open', frown: 0.3, fixed: true });
act('jump_shot', { both: 'open', frown: 0.3, fixed: true });
act('check_watch', { frown: 0.15, lids: 0.15, watch: 0 });
act('look_up', { surprise: 0.4, mouth: 'open', jaw: 0.15, fixed: true });
act('look_around', { fixed: true });
act('shiver', { frown: 0.4, both: 'loose' });
act('catch_breath', { mouth: 'breath', jaw: 0.15, frown: 0.4, lids: 0.25 });
act('stretch', { lids: 0.45, mouth: 'open', jaw: 0.25, follow: true, fixed: true });
act('land_hard roll mantle vault vault_low', EFFORT);
act('climb', { both: 'bar', frown: 0.5, fixed: true });
act('idle_loosen', ACTING);
act('parade_kazoo', { right: 'loose', smile: 0.5 });
act('parade_drum', { both: 'bar', smile: 0.2, fixed: true });
act('parade_throw', { right: 'cup', then: 'open', smile: 0.6, frown: 0.3, fixed: true });
act('parade_wave', { both: 'open', smile: 1, mouth: 'open', jaw: 0.1 });
act('parade_pompom', { ...JOY, both: 'bar' });
act('parade_megaphone', { right: 'loose', mouth: 'shout', smile: 0.3 });
act('parade_flag', { right: 'bar', smile: 0.9, mouth: 'open', jaw: 0.12 });
act('parade_score', { right: 'bar', smile: 0.5 });
act('drive drive_bus ride ride_stand', WHEEL);
act('carry carry_walk', LOAD);
act('swim_stroke swim_tread', SWIM);
act('start_run start_sprint stop_run stop_sprint land_run pivot_left pivot_right cut_left cut_right', RUN);

const cache = new Map<string, Act>();
function actOf(c: Take['clip']): Act {
  let a = ACTS.get(c.name) ?? cache.get(c.name);
  if (posed) return posed;
  if (a) return a;
  const n = c.name;
  if (c.stride) return (c.speed ?? 0) >= 2.4 ? RUN : WALK;
  if (n.startsWith('tumble_')) a = n.endsWith('_up') ? RISE : FALLEN;
  else if (n.startsWith('wobble_')) a = WOBBLE;
  else a = /^(idle|sit|turn|start|stop|wade|jump|hop|leap|kneel|hands_on)/.test(n) ? CALM : ACTING;
  cache.set(n, a);
  return a;
}
let posed: Act | undefined;
const POSED = new Map<string, Act>();
function poseOf(c: Cues | undefined, dt: number): Act | undefined {
  if (!c?.posed) return undefined;
  const on = c.posed > 0;
  c.posed -= dt;
  if (!on || !c.pose) return undefined;
  let a = POSED.get(c.pose);
  if (!a) { const b = ACTS.get(c.pose); if (!b) return undefined; POSED.set(c.pose, (a = b.stay ? b : { ...b, stay: true })); }
  return a;
}
function fightAct(move: string | null): Act {
  if (!move || move === 'guard' || move.startsWith('block') || move.startsWith('dodge')) return FIGHT;
  if (move.startsWith('hit') || move.startsWith('stagger')) return BRUISED;
  if (move.startsWith('knockdown')) return DOWNED;
  if (move.startsWith('getup')) return RISE;
  return move === 'taunt' ? TAUNT : STRIKE;
}
const TONES: Record<Tone, Act> = {
  chatter: { mouth: 'talk', smile: 0.25 }, greet: { mouth: 'talk', smile: 0.6 }, annoyed: { mouth: 'shout', frown: 0.9 },
  panic: { mouth: 'shout', surprise: 1 }, pain: { mouth: 'open', jaw: 0.55, frown: 1, lids: 0.5 }, laugh: LAUGH,
};

const about = (c: number, w: number) => 2 * Math.atan2(w < 0 ? -c : c, Math.abs(w));
const hand = (): HandShape => ({ curl: [0.2, 0.26, 0.32, 0.4], thumb: 0.2, spread: 0.12 });

export class Expression {
  readonly state: ExpressionState = { blink: 0, jaw: 0, smile: 0, frown: 0, surprise: 0, gaze: [0, 0], hands: [hand(), hand()] };
  private r: number;
  private first = true;
  private t: number;
  private warmth: number; private tempo: number;
  private toBlink: number; private shut = -1; private twice = false; private lids = 0;
  private toGlance = 0; private awayY = 0; private awayP = 0; private locked = false;
  private syl = 9; private len = 0.2; private open = 0; private left = 0; private wait = 0; private stress = 0; private speaking = false;
  private last = '';
  private spent = 0;
  private dt = 0;
  private want = [0, 0, 0, 0, 0, 0];
  private own: Intent = { seed: 0, blink: 0, jaw: 0, smile: 0, frown: 0, surprise: 0, lids: 0, felt: 0, calm: false, walking: false, running: false, spent: 0,
    panting: false, pant: 0, least: 0, locked: false, near: false, yaw: 0, pitch: 0, far: 0, fixed: false, talking: false, often: 1, act: '' };
  private life: Life | null = null;
  private lively = 0;

  constructor(seed = Math.random()) {
    const s = Number.isFinite(seed) ? Math.abs(seed) : 0.5;
    this.r = 1 + ((Math.imul(Math.floor((s % 1) * 4294967295) ^ Math.floor(s), 2654435761) >>> 0) % 2147483645);
    this.rand();
    this.warmth = this.rand() * 0.1; this.tempo = 0.88 + this.rand() * 0.24; this.t = this.rand() * 20;
    this.toBlink = 0.2 + this.rand() * 3;
    this.own.seed = s;
  }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private k(rate: number) { return this.first ? 1 : 1 - Math.exp(-rate * this.dt); }
  reset() { this.first = true; this.shut = -1; this.life?.reset(); }
  enliven(k: number) {
    if (k === this.lively) return;
    this.lively = k; this.life = k > 0 ? new Life(this.r / 2147483647, k) : null;
  }

  update(animator: Moving, rig: Posed, dt: number, lookAt?: V3 | null): ExpressionState {
    dt = this.dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    posed = poseOf(cues.get(animator), dt);
    const S = this.state, a = animator, C = cues.get(a);
    this.t += dt;
    const I = this.own;
    S.jaw = I.jaw; S.smile = I.smile; S.frown = I.frown; S.surprise = I.surprise;
    const over = a.layer && a.layer.w > 0.4 ? a.layer : a.poise && a.poise.w > 0.4 ? a.poise : null;
    const clip = (over ? over.clip : a.cur).clip, at = over ? over.at * (over.rate ?? 1) : a.time;
    const loose = !!C?.loose, fight = !!C?.fighting && !loose, now = loose ? FALLEN : fight ? fightAct(C!.move) : actOf(clip), key = loose ? 'loose' : fight ? C!.move ?? 'fight' : clip.name;
    const said = C && C.saying > 0 ? TONES[C.tone] ?? TONES.chatter : null;
    if (key !== this.last) {
      if (!this.first && this.shut < 0 && now !== WALK && now !== RUN && !(now.surprise! > 0.5) && this.rand() < 0.35) this.shut = 0;
      if (now.mouth === 'talk' || now.mouth === 'chat') this.speakNow();
      this.last = key;
    }
    if (said && !this.speaking) this.speakNow();
    this.speaking = !!said;

    const once = !fight && !loose && !clip.loop && !now.stay;
    const fade = once ? 1 - 0.7 * ease(Math.max(clip.impact ?? 0, clip.dur * 0.6), clip.dur + 0.3, at) : 1;
    const item = fight || loose ? null : a.held ?? clip.held ?? null;
    const cup = item && CUP.test(item.item) ? rig.at[handOf(item.side)] : null, h = rig.at[HEAD];
    const sip = cup ? ease(0.3, 0.2, Math.hypot(cup.x - h.x, cup.y - h.y, cup.z - h.z)) : 0;

    this.cover = fight || loose ? undefined : C?.cover;
    this.spent = !loose && clip.stride && (clip.speed ?? 0) >= 2.4 ? Math.min(1, this.spent + dt / 8 * ((clip.speed! - 2) / 3)) : Math.max(0, this.spent - dt / 5);

    const struck = now === STRUCK || now === BRUISED || now === FALLEN || now === DOWNED;
    const jolt = C && !struck ? (1 - ease(0.15, 0.9, C.since)) * clamp(C.jolt * 1.4) : 0;
    const hurt = C?.startled ? 0 : jolt, alarm = C?.startled ? jolt : 0;

    const voice = said ?? now, mouth = voice.mouth ?? 'still';
    let jaw = this.mouth(mouth, voice.jaw ?? 0) * (said ? 1 : fade);
    if (!said && now === RUN) jaw = this.mouth('breath', 0) * (0.2 + 0.8 * this.spent);
    if (now === FALLEN || now === DOWNED) jaw *= 0.8 + 0.2 * Math.sin(this.t * 1.8);
    const tire = fight ? (now === FIGHT ? clamp(C!.weary) : 0) : now === CALM || now === WALK ? this.spent * 0.8 : 0;
    if (tire > 0.05) jaw = Math.max(jaw, this.mouth('breath', 0.05) * tire);
    const given = mouth === 'still' || mouth === 'breath' || mouth === 'open' ? clamp(-about(rig.local[JAW].x, rig.local[JAW].w) / 0.3) : 0;
    jaw = Math.max(jaw, given);
    I.panting = !said && !loose && (now === RUN || (mouth === 'still' && tire > 0.05) || (mouth === 'breath' && now.jaw !== undefined && !fight));
    I.pant = mouth === 'breath' && now !== RUN ? (voice.jaw ?? 0) * fade : 0;
    I.least = Math.max(given, jolt * 0.45) * (1 - sip);
    I.spent = this.spent; I.act = key;
    I.calm = (now === CALM || now === WALK) && !said && jolt < 0.05;
    I.walking = now === WALK; I.running = now === RUN;
    jaw = Math.max(jaw, jolt * 0.45) * (1 - sip);
    const calm = now === CALM || now === WALK ? this.warmth : 0;
    const sour = said && (said.frown ?? 0) + (said.surprise ?? 0) > 0.5 ? 0 : 1;

    const L = this.life;
    L?.step(dt, (now === CALM || now === WALK) && !said && !jolt, !!(lookAt ?? C?.looking), rig.world[HEAD]);
    if (L) jaw = Math.max(jaw, L.jaw * (1 - sip));
    S.jaw += (clamp(jaw) - S.jaw) * this.k(mouth === 'open' ? 18 : 32);
    const felt = Math.max((now.smile ?? 0) * fade * sour, said?.smile ?? 0);
    S.smile += (Math.max(calm, L?.smile ?? 0, felt) * (1 - hurt) - S.smile) * this.k(5);
    I.felt += (felt * (1 - hurt) - I.felt) * this.k(5);
    S.frown += (Math.max((now.frown ?? 0) * fade, said?.frown ?? 0, hurt, tire * 0.3, L?.frown ?? 0) - S.frown) * this.k(hurt > S.frown ? 20 : 7);
    S.surprise += (Math.max((now.surprise ?? 0) * fade, said?.surprise ?? 0, alarm, L?.surprise ?? 0) - S.surprise) * this.k(12);
    this.lids += (Math.max((now.lids ?? 0) * fade, said?.lids ?? 0, hurt * 0.6, sip * 0.25, L?.lids ?? 0) - this.lids) * this.k(12);

    const held = now.watch === undefined ? -1 : item ? item.side : now.watch, busy = held >= 0 && (!once || at < (clip.impact ?? clip.dur) + 0.2);
    const outer = lookAt ?? (busy ? null : C?.looking ? C.look : null);
    this.eyes(rig, outer ?? (busy ? rig.at[handOf(held) + 1] : null), !outer && busy, !!now.fixed || fight, mouth === 'talk');
    I.lids = this.lids; I.often = now.watch !== undefined ? 0.6 : mouth === 'talk' ? 1.3 : 1;
    this.blink(I.often);
    if (this.first) intents.set(S, I);
    I.jaw = S.jaw; I.smile = S.smile; I.frown = S.frown; I.surprise = S.surprise; S.blink = I.blink;

    const grab = !fight && !loose && a.ctl?.grip ? a.ctl.hands ?? (clip.name === 'vault' ? 'left' : clip.name === 'mantle' || clip.name === 'climb' ? 'both' : 'right') : '';
    for (let s = 0; s < 2; s++) {
      let shape = now.both ?? (s ? now.right : now.left);
      if (shape && now.then && at >= (clip.impact ?? clip.dur / 2)) shape = now.then;
      if (shape && once && !now.then && at > clip.dur + 0.2) shape = undefined;
      if (item?.side === s && !item.parade) shape = now.both === 'phone' || item.item.includes('phone') ? 'phone' : 'cup';
      if (grab && (grab === 'both' || (grab === 'right') === (s === 1))) shape = now.both ?? 'cup';
      this.hand(s, rig, shape, now);
    }
    this.first = false;
    return S;
  }

  private speakNow() { this.syl = 9; this.left = 0; this.wait = 0; this.stress = 0; }

  private mouth(m: Mouth, more: number) {
    const t = this.t * this.tempo;
    switch (m) {
      case 'still': return 0;
      case 'open': return more;
      case 'breath': return more + 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 6));
      case 'laugh': return 0.3 + 0.3 * Math.abs(Math.sin(t * 8)) * (0.7 + 0.3 * Math.sin(t * 1.7));
      case 'talk': case 'chat': case 'shout': break;
      default: { const never: never = m; return never; }
    }
    if (this.wait > 0) { this.wait -= this.dt; return 0; }
    const loud = m === 'shout';
    this.syl += this.dt * this.tempo;
    if (this.syl >= this.len) {
      if (this.left <= 0 && this.stress > 0) {
        this.stress = 0; this.syl = 9;
        this.wait = m === 'chat' ? 1 + this.rand() * 2.5 : loud ? 0.25 + this.rand() * 0.6 : 0.2 + this.rand() * 0.45;
        return 0;
      }
      if (this.left <= 0) { this.left = loud ? 2 + Math.floor(this.rand() * 4) : 5 + Math.floor(this.rand() * 8); this.stress = 0.8 + this.rand() * 0.3; }
      this.len = (loud ? 0.22 : 0.14) + this.rand() * (loud ? 0.2 : 0.11);
      this.left--; this.syl = this.dt > 0 ? Math.min(this.dt, this.len / 2) : this.len / 2;
      this.open = ((loud ? 0.5 : 0.24) + this.rand() * (loud ? 0.4 : 0.3)) * this.stress;
      this.stress = Math.max(0.6, this.stress - 0.03);
    }
    return (loud ? 0.1 : 0.05) + this.open * Math.pow(Math.sin(Math.PI * clamp(this.syl / this.len)), 0.8);
  }

  private eyes(rig: Posed, p: V3 | null, onHand: boolean, fixed: boolean, talking: boolean) {
    const h = rig.at[HEAD], q = rig.world[HEAD];
    let yaw = 0, pitch = 0, on = false, far = 0;
    if (p) {
      const x = p.x - h.x, y = p.y - h.y - 0.08, z = p.z - h.z, qx = -q.x, qy = -q.y, qz = -q.z, w = q.w;
      const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
      const lx = x + w * tx + qy * tz - qz * ty, ly = y + w * ty + qz * tx - qx * tz, lz = z + w * tz + qx * ty - qy * tx, flat = Math.hypot(lx, lz);
      const to = Math.atan2(-lx, -lz);
      if (flat > 0.03 && Math.abs(to) < 1.7) { on = true; yaw = to; pitch = Math.atan2(ly, flat); far = Math.hypot(flat, ly); }
    }
    const I = this.own;
    I.locked = on; I.near = onHand; I.yaw = yaw; I.pitch = pitch; I.far = far; I.fixed = fixed; I.talking = talking;
    if (on !== this.locked) {
      if (on && !this.first && this.shut < 0 && this.rand() < 0.3) this.shut = 0;
      this.locked = on; this.toGlance = 0;
    }
    const L = this.life;
    if ((this.toGlance -= this.dt) <= 0) {
      const was = this.awayY + this.awayP;
      if (L && !fixed && !onHand) {
        const off = on ? 0.07 : 0.32;
        this.awayY = (this.rand() - 0.5) * 2 * off; this.awayP = (this.rand() - 0.6) * off * 0.8;
        this.toGlance = 0.35 + this.rand() * 0.9;
        L.reset();
      } else if (on || fixed) {
        const off = on && talking && this.rand() < 0.15 ? 0.3 : onHand ? 0.06 : 0.035;
        this.awayY = (this.rand() - 0.5) * 2 * off; this.awayP = (this.rand() - 0.5) * off * 1.2;
        this.toGlance = 0.5 + this.rand() * 1.5;
      } else if (Math.abs(this.awayY) > 0.12 || this.rand() < 0.4) {
        this.awayY = (this.rand() - 0.5) * 0.12; this.awayP = (this.rand() - 0.7) * 0.1;
        this.toGlance = 0.8 + this.rand() * 2;
      } else {
        this.awayY = (this.rand() < 0.5 ? -1 : 1) * (0.15 + this.rand() * 0.25); this.awayP = (this.rand() - 0.6) * 0.25;
        this.toGlance = 0.5 + this.rand() * 1.3;
      }
      if (!this.first && this.shut < 0 && Math.abs(this.awayY + this.awayP - was) > 0.3 && this.rand() < 0.35) this.shut = 0;
    }
    const g = this.state.gaze, k = this.k(40), hy = L && !on && !fixed ? L.holdY : 0, hp = L && !on && !fixed ? L.holdP : 0;
    g[0] += (clamp(clamp(yaw, -YAW, YAW) + this.awayY + hy, -YAW, YAW) - g[0]) * k;
    g[1] += (clamp(clamp(pitch, -DOWN, UP) + this.awayP + hp, -DOWN, UP) - g[1]) * k;
  }

  private blink(often: number) {
    let b = 0;
    if (this.shut < 0 && (this.toBlink -= this.dt * often) <= 0) { this.shut = 0; this.twice = !this.twice && this.rand() < 0.15; }
    if (this.shut >= 0) {
      const was = this.shut;
      this.shut += this.dt;
      b = was < 0.08 && this.shut > 0.1 ? 1 : ease(0, 0.07, this.shut) * (1 - ease(0.11, 0.25, this.shut));
      if (this.shut > 0.25) { this.shut = -1; this.toBlink = this.twice ? 0.15 : (1.8 + this.rand() * 3.5) / this.tempo; }
    }
    const S = this.own, low = clamp(this.lids + Math.max(0, -this.state.gaze[1]) * 0.45);
    S.blink = low + (1 - low) * b;
  }

  private cover: Cues['cover'];
  private hand(s: number, rig: Posed, shape: Shape | undefined, now: Act) {
    shape = this.cover?.[s] || shape;
    const w = this.want, base = SHAPES[shape ?? 'rest'], f = rig.local[handOf(s) + 1];
    for (let i = 0; i < 6; i++) w[i] = base[i];
    if (!shape) {
      if (now.follow) {
        const grip = about(f.z, f.w) * (s ? -1 : 1) / 1.25, close = ease(0.2, 0.9, grip), open = ease(0.1, -0.15, grip), to = SHAPES[open > 0 ? 'open' : 'fist'];
        for (let i = 0; i < 6; i++) w[i] = mix(w[i], to[i], close || open);
      } else if (now === CALM || now === WALK || now.mouth === 'talk') {
        const lift = now.mouth === 'talk' ? ease(1.0, 1.25, rig.at[handOf(s)].y - rig.at[HEAD].y + 1.55) * 0.6 : 0;
        for (let i = 0; i < 6; i++) w[i] = mix(w[i], SHAPES.open[i], lift);
        for (let i = 0; i < 4; i++) w[i] += 0.03 * Math.sin(this.t * 0.8 * this.tempo + i * 0.8 + s * 2.1);
      }
    } else if (shape === 'phone' && now.watch !== undefined && Math.sin(this.t * 1.1) > -0.3) w[4] += 0.12 * Math.max(0, Math.sin(this.t * 11));
    else if (shape === 'tap') w[0] += 0.15 * Math.max(0, Math.sin(this.t * 10));
    const H = this.state.hands[s], fist = shape === 'fist', k = this.k(fist ? 45 : 16);
    for (let i = 0; i < 4; i++) H.curl[i] += (clamp(w[i]) - H.curl[i]) * k;
    H.thumb += (clamp(w[4]) - H.thumb) * this.k(fist ? 30 : 13);
    H.spread += (clamp(w[5]) - H.spread) * this.k(14);
  }
}
