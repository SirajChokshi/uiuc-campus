import { standing } from '../../play-world/quad/venue.ts';
import * as THREE from 'three/webgpu';
import type { SoundHandle } from '../../../audio/api.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { lasting } from '../../missions/regulars.ts';
import type { Session } from '../../packs.ts';
import { Showdown } from '../../nwater/showdown.ts';
import { clock } from '../../store.ts';
import { Arena, Cast, toward } from './arena.ts';
import { piece } from '../../play-real/sweep/quadlife.ts';
import { div, DISPLAY, fade, PANEL, place, Popups, SANS, SHADE, tag } from './board.ts';
import { banner, bunting, canopy, CREAM, IRON, NAVY, ORANGE, type Parts } from './mesh.ts';
import { chimeFor, CLUBS, Dealer, FAIR, interval, pace, Sheet, type Mood, type Wish } from './recruit.ts';
import { BAD, Buffer, clamp, damp, ease, fmt, GOLDTXT, GOOD } from './score.ts';
import { AISLE, type Venue } from './venues.ts';

type State = 'walk' | 'stop' | 'signed' | 'away';
interface Visitor { c: Cast; ui: { o: HTMLElement; i: HTMLElement }; mood: Mood; wish: Wish; woken: boolean; state: State; dir: number; lane: number; speed: number; wait: number; life: number; shown: string; a: number; size: number; pop: number; sx: number; sy: number; shift: number }

type Look = 'nope' | 'star' | Wish | `h${Wish}`;
const PHONES = '<path d="M5 14v-2a7 7 0 0114 0v2" stroke="#fff" stroke-width="2.4" fill="none"/><rect x="3.5" y="12.5" width="4.5" height="7" rx="2" fill="#fff"/><rect x="16" y="12.5" width="4.5" height="7" rx="2" fill="#fff"/>';
const WISHES = [
  { col: '#3a9e68', svg: '<path d="M19 4.5C10 4.5 5.5 8.5 5.5 14c0 1.3.3 2.5.9 3.4l-1.6 1.8M6.4 17.4c1 .8 2.3 1.2 3.8 1.2 5.6 0 8.8-5 8.8-14.1z" fill="#fff" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' },
  { col: '#8a5cd6', svg: '<path d="M9 17V5.5l10-2V15" stroke="#fff" stroke-width="2.4" fill="none" stroke-linejoin="round"/><circle cx="6.8" cy="17.2" r="3" fill="#fff"/><circle cx="16.8" cy="15.2" r="3" fill="#fff"/>' },
  { col: '#2b86cc', svg: '<path d="M12 20S3.5 14.6 3.5 9A4.5 4.5 0 0112 6.8 4.5 4.5 0 0120.5 9c0 5.6-8.5 11-8.5 11z" fill="#fff"/>' },
];
const NOPE = { col: '#d23a43', svg: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>' };
const MARKS: Record<Look, { col: string; svg: string }> = {
  0: WISHES[0], 1: WISHES[1], 2: WISHES[2],
  h0: { col: WISHES[0].col, svg: PHONES }, h1: { col: WISHES[1].col, svg: PHONES }, h2: { col: WISHES[2].col, svg: PHONES },
  nope: NOPE,
  star: { col: '#d99a14', svg: '<path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9z" fill="#fff"/>' },
};
const lookOf = (v: Visitor): Look => (v.mood === 'keen' ? v.wish : v.mood === 'busy' ? `h${v.wish}` : v.mood);
const SKY = '#a9c8ff';
const icon = (k: Look, em = 2.3, edge = '#f4f6f9') => `<div style="width:${em}em;height:${em}em;margin:0 auto;box-sizing:border-box;border-radius:${k === 'nope' ? '20%' : '50%'};background:${MARKS[k].col};border:.15em solid ${edge};display:grid;place-items:center;box-shadow:0 .2em .6em #0008;flex:none"><svg viewBox="0 0 24 24" width="68%" height="68%">${MARKS[k].svg}</svg></div>`;

const OTHERS: [string, number, number][] = [['KITE CLUB', 0x2c5e86, CREAM], ['BOARD GAMES', 0x86313a, CREAM], ['ORIGAMI', 0xc8932a, 0x3b3f4a], ['QUIZ BOWL', 0x4b5d8a, 0xd6dbe6], ['BIRDING', 0x56743a, CREAM], ['JUGGLING', 0x874a90, CREAM]];
const YES = ['I’m in!', 'Sign me up!', 'Sounds fun!', 'Count me in', 'See you there!', 'You had me at hello', 'Is there free food?'];
const NO = ['No thanks', 'Late for class!', 'Not for me', 'Maybe next year'];
const GLAD: Anim[] = ['high_five', 'receive', 'nod'];
const EDGE = 9, LANE = 3.8;

function table(p: Parts, x: number, y: number, z: number, turn: number, color: number) {
  p.place(x, y, z, turn);
  p.pad(CREAM, 0, 0.75, 0, 1.9, 0.04, 0.8, 0.01);
  p.box(color, 0, 0.45, 0.41, 1.9, 0.6, 0.015);
  p.box(CREAM, 0, 0.6, 0.42, 1.9, 0.05, 0.01);
  for (const s of [-0.95, 0.95]) p.box(color, s, 0.5, 0, 0.015, 0.5, 0.8);
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.3, 0.3]) p.box(IRON, sx, 0.37, sz, 0.03, 0.74, 0.03);
  p.box(0xf2f0ea, 0, 1.12, -0.25, 0.7, 0.7, 0.015);
  for (const s of [-1, 1]) p.add(new THREE.BoxGeometry(0.35, 0.7, 0.015).rotateY(-s * 0.6).translate(s * 0.49, 1.12, -0.15), 0xf2f0ea);
  p.box(color, 0, 1.36, -0.238, 0.6, 0.12, 0.01);
  for (let i = 0; i < 4; i++) p.box([0xc8d6e5, 0xf0d9a0, 0xb7d3b0, 0xe8b4b8][i], -0.15 + (i % 2) * 0.3, 0.95 + (i >> 1) * 0.2, -0.238, 0.22, 0.14, 0.01);
  p.box(0xffffff, -0.65, 0.79, 0.15, 0.22, 0.04, 0.3); p.box(0x7a5230, 0.55, 0.776, 0.18, 0.24, 0.012, 0.32); p.box(0xffffff, 0.55, 0.785, 0.19, 0.2, 0.005, 0.26);
  p.lathe(0xbfc6cc, [[0, 0], [0.07, 0], [0.12, 0.08], [0.11, 0.08], [0.06, 0.05], [0, 0.05]], 0.05, 0.77, 0.15, 12);
  for (let i = 0; i < 6; i++) p.ball([0xe33b3b, 0xf2c230, 0x3aa655][i % 3], 0.05 + Math.cos(i) * 0.05, 0.835, 0.15 + Math.sin(i) * 0.05, 0.022);
  p.home();
}

export class Fair extends Arena {
  sheet: Sheet;
  closing = 'That’s a wrap!';
  crowd: Visitor[] = [];
  left = FAIR.seconds;
  target: Visitor | null = null;
  club: (typeof CLUBS)[number];
  show: Showdown;
  private deal = new Dealer();
  private next = 0;
  private host: Cast | null; private pops: Popups; private wave: THREE.Group; private waveM: THREE.MeshBasicNodeMaterial; private waveT = 9;
  private word: HTMLElement; private wordT = 0;
  private listEl: HTMLElement; private listFor = ''; private listPop = 0; private top = 0;
  private ask: ReturnType<typeof tag>; private askFor = ''; private askA = 0;
  private pick: THREE.Group; private pickM: THREE.MeshBasicNodeMaterial[]; private pickK = 0; private mine: THREE.Group;
  private bellEl: HTMLElement; private bellFill: HTMLElement; private bellCap: HTMLElement; private capFor = ''; private legend: HTMLElement; private legendA = 1; private shake = 0; private ready = 0;
  private lastTick = 99; private waveAt: [number, number] = [0, 0]; private taught = new Set<string>();
  private eBuf = new Buffer(0.22); private bBuf = new Buffer(0.3); private look2: [number, number] | null = null; private lookT = 0; private refused = 0; private said = 0;
  private hum?: SoundHandle; private humV = 0; private stride = 0; private cheering = false; private cooling = false;

  constructor(s: Session, venue: Venue, rng: () => number, attempt: number) {
    super(s, venue, FAIR, rng);
    this.sheet = new Sheet(rng);
    const was = standing() as (Arena & { club?: { name: string } }) | null;
    this.club = CLUBS.find((c) => c.name === was?.club?.name) ?? CLUBS[attempt % CLUBS.length];
    this.dressing = `classic:${this.club.name}`;
    this.readyFor = 2.6; this.stance = false;
    const k = this.kit, F = this.field, mine = parseInt(this.club.color.slice(1), 16), props = k.parts(10);
    let n = 0;
    for (const side of [-1, 1]) for (const z of [2.5, -2.5, 7.5, -7.5]) {
      const own = side === -1 && z === -2.5, x = side * (AISLE.half + 1.8), y = this.floor(x, z), turn = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      if (!own && !k.fine && z > 5) continue;
      const [name, a, b] = own ? [this.club.short, mine, CREAM] : OTHERS[n++ % OTHERS.length];
      const g = k.group(F, x, y, z, turn);
      canopy(k, g, a, b);
      piece(k, F, props, x - side * 0.7, y, z, turn, 'table', 'club table', (p, x, y, z, t) => table(p, x, y, z, t, a));
      const css = `#${a.toString(16).padStart(6, '0')}`;
      const sign = k.panel(g, 2.7, 0.4, (c, w, h) => { c.fillStyle = css; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${h * 0.72}px ${DISPLAY}`; c.fillText(name, w / 2, h * 0.55, w * 0.92); }, { px: 512, lit: 0.15 });
      sign.position.set(0, 2.02, 1.53);
      if (own) {
        const bx = x + 1.4, bz = z - 1.4;
        for (let i = 0; i < 6; i++) {
          const ox = Math.cos(i * 1.3) * 0.28, oz = Math.sin(i * 1.3) * 0.28, oy = 3.1 + (i % 3) * 0.28;
          props.ball(i % 2 ? mine : 0xf2c230, bx + ox, y + oy, bz + oz, 0.19, 1, 1.2, 1);
          props.rod(0xdddddd, [bx + 0.1, y + 2, bz - 0.1], [bx + ox, y + oy - 0.2, bz + oz], 0.006, 0.006, 3);
        }
        this.lamp(x + 1, y + 3, z, 5, 12);
      } else if (k.fine && Math.abs(z) < 5) {
        const c = this.person(x + side * 0.2, z + 0.4, { seed: 300 + n * 51, outfit: 'student' }, toward(-side, 0));
        if (c) { c.rest = n % 2 ? 'talk' : 'idle'; c.set(c.rest); }
      }
    }
    for (const x of [-4.6, 4.6]) {
      const y = this.floor(x, 0) + 3.4;
      bunting(k, F, [x, y, -11.5], [x, y, 10.5], [ORANGE, CREAM, NAVY, mine], 0.25);
      for (const z of [-11.5, 10.5]) props.rod(IRON, [x, this.floor(x, z) - 0.2, z], [x, y + 0.05, z], 0.03, 0.03, 6);
    }
    const gy = 3.4;
    bunting(k, F, [-4.6, gy + this.floor(-4.6, 0), -11.5], [4.6, gy + this.floor(4.6, 0), -11.5], [ORANGE, CREAM, NAVY, mine], 0.5);
    k.mesh(props, F);
    this.lamp(0, 7, 0, 10, 28);
    for (const x of [-5.6, 5]) banner(k, F, x, this.floor(x, -11), -11, '#142a52', '#e0500c', 'CLUB FAIR');
    this.host = this.person(-6.2, -2.1, lasting(this.s.ctx.services.characters, { name: 'Theo', id: 'fair:Theo', sex: 'male', shirt: this.club.color }, { seed: 6061, outfit: 'student', shirt: this.club.color }), toward(1, 0));
    if (this.host) this.host.gesture('wave', 2.2);

    const pool = k.fine ? 14 : 11;
    for (let i = 0; i < pool; i++) {
      const look: Appearance = { seed: 900 + i * 1777 + attempt * 31, outfit: i % 4 === 3 ? 'casual' : 'student', backpack: i % 2 === 0 };
      const dir = i % 2 ? -1 : 1, lane = -LANE + (2 * LANE * ((i * 5) % pool + 0.5)) / pool, z = -EDGE + 1 + ((2 * EDGE - 2) * i) / (pool - 1);
      const c = this.person(lane, z, look, toward(0, dir));
      if (!c) break;
      this.crowd.push({ c, ui: tag(this.ui.layer, 'text-align:center'), mood: 'keen', wish: 0, woken: false, state: 'away', dir, lane, speed: 1.3, wait: 0, life: 0, shown: '', a: 0, size: 1, pop: 0, sx: 0, sy: 0, shift: 0 });
    }
    this.ask = tag(this.ui.layer, 'transform:none;left:1.9em;bottom:.9em'); this.ask.o.style.zIndex = '15';
    this.pops = new Popups(this.ui.layer);
    const wave = k.ring(1, 0x7cc4ff, F, 0.05, 0); this.wave = wave.g; this.waveM = wave.mat; this.wave.visible = false;
    const pick = k.ring(0.6, 0xffffff, F, 0.1, 0); this.pick = pick.g; this.pick.visible = false;
    this.pickM = this.pick.children.map((m) => (m as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>).material);
    this.mine = k.ring(0.48, 0xffffff, F, 0.07, 0).g; this.mine.visible = false;

    const aside = div(this.ui.layer, 'position:absolute;right:clamp(10px,2.6vmin,48px);top:27%;width:14.5em;display:grid;gap:.6em');
    this.bellEl = div(aside, `padding:.6em .8em;${PANEL}`);
    this.bellCap = div(this.bellEl, 'display:flex;gap:.6em;align-items:center;font-weight:600');
    this.bellFill = div(div(this.bellEl, 'margin-top:.5em;height:.35em;border-radius:.2em;background:#ffffff26;overflow:hidden'), `height:100%;transform-origin:left;background:${SKY}`);
    this.legend = div(aside, `padding:.6em .8em;${PANEL};display:grid;gap:.4em;color:#dfe4eb`);
    this.listEl = div(this.ui.layer, `position:absolute;left:50%;transform:translateX(-50%);top:calc(clamp(10px,2.6vmin,48px) + 7.8em);display:flex;align-items:center;gap:.7em;padding:.4em 1em;${PANEL};font-weight:600;white-space:nowrap`);
    this.word = div(this.ui.layer, `position:absolute;left:0;right:0;text-align:center;font:600 1.15em ${SANS};text-shadow:${SHADE};opacity:0;z-index:30`);
    const rows: [Look, string][] = [[0, 'Match the list · 100'], ['h1', 'Ring bell first · 150'], ['nope', 'Avoid, breaks streak'], ['star', 'Matches any · 250']];
    for (const [m, t] of rows) div(this.legend, 'display:grid;grid-template-columns:1.6em 1fr;gap:.6em;align-items:center;white-space:nowrap').innerHTML = `${icon(m, 1.6)}<span>${t}</span>`;
    this.ui.setSide(clock(FAIR.seconds));
    this.ui.setNote('0 sign-ups');
    this.status = this.club.name;
    this.ui.moveCall('30%');
    this.show = new Showdown(this, { pops: this.pops, bell: this.bellEl, host: this.host, renew: (v) => this.renew(v as Visitor), say: (t, c) => this.say(t, c) }, attempt);
  }

  override roamers() { return this.crowd.map((v) => v.c); }
  override follows(c: Cast) { return c === this.show?.rival; }
  override lead(c: Cast) { return c === this.show?.rival ? 'rival' : undefined; }

  arrive() {
    const [bx, bz] = this.me;
    this.hold(clamp(bx, -3.5, 3.5), clamp(bz, -EDGE, EDGE), 0);
    this.synth.warm(['bell']);
    this.ui.shout(this.club.name, this.club.pitch, GOLDTXT, 2.5);
    this.hum = this.loop('amb_crowd', 0, this.world(0, 1.5, 0));
    const [x, z] = this.me, W = this.sheet.wants, first = [W[0], W[1], undefined, W[2], W[1], (3 - W[0] - W[1]) as Wish];
    [...this.crowd].sort((a, b) => Math.hypot(a.c.x - x, a.c.z - z) - Math.hypot(b.c.x - x, b.c.z - z)).slice(0, 6).forEach((v, i) => this.renew(v, first[i]));
  }
  begin() {
    this.sfx('countdown_go', 0.7); this.rumble(0.25, 120);
    this.ui.shout('Recruit!', 'Match the sign at the top', GOOD, 1.6); this.music(0.4, 'drive');
  }
  private get progress() { return 1 - this.left / FAIR.seconds; }
  private lacking(): Wish | undefined {
    return this.sheet.wants.slice(0, 2).find((w, i) => !this.crowd.some((v) => this.open(v) && v.wish === w && (v.mood === 'keen' || (v.mood === 'busy' && (i > 0 || this.sheet.cool < 1))) && (v.state === 'stop' || v.life > 2.5)));
  }
  private renew(v: Visitor, wish?: Wish) {
    const need = this.phase === 'play' ? this.lacking() : undefined;
    v.mood = this.deal.next(this.progress, this.rng());
    if (need !== undefined && need === this.sheet.wants[0] && v.mood !== 'star') v.mood = 'keen';
    v.wish = wish ?? need ?? ((3 - this.sheet.wants[0] - this.sheet.wants[1]) as Wish);
    v.speed = pace(v.mood, this.progress) * (0.9 + this.rng() * 0.2);
    v.woken = false; v.state = 'walk'; v.wait = 0; v.life = v.mood === 'star' ? 9 : v.mood === 'nope' ? 8 : 11;
    if (v.mood === 'star' && this.phase === 'play') {
      this.teach('star', 'Club hopper!', 'Run them down. They match any sign', GOLDTXT);
      this.synth.hit('bell', 0.25, 0, 1568); this.synth.hit('bell', 0.2, 0.09, 2093);
    }
  }
  private teach(id: string, big: string, small: string, color: string) {
    if (this.taught.has(id) || this.ui.best) return false;
    this.taught.add(id); this.ui.shout(big, small, color, 2); return true;
  }

  open(v: Visitor) { return (v.state === 'walk' || v.state === 'stop') && this.phase === 'play'; }
  wanted(v: Visitor) { return this.open(v) && v.mood !== 'nope' && v.mood !== 'busy' && this.sheet.fits(v.mood, v.wish); }

  private nearest(x: number, z: number, extra = 0): Visitor | null {
    let best: Visitor | null = null, bd = Infinity;
    const b = this.body, fx = b ? -Math.sin(b.turn) : 0, fz = b ? -Math.cos(b.turn) : -1;
    for (const v of this.crowd) {
      if (!this.open(v)) continue;
      const dx = v.c.x - x, dz = v.c.z - z, d = Math.hypot(dx, dz);
      if (d > (this.wanted(v) ? FAIR.reach + extra : extra ? 0 : v.mood === 'nope' ? 1.7 : 2) + (v === this.target ? 0.3 : 0)) continue;
      const cost = d - ((dx * fx + dz * fz) / (d || 1)) * 0.7 + (v.mood === 'nope' ? 2.5 : this.wanted(v) ? 0 : 1.5) - (v === this.target ? 0.35 : 0);
      if (cost < bd) { bd = cost; best = v; }
    }
    return best;
  }
  private head(v: Visitor, up = 2.15) { return this.world(v.c.x, v.c.y + up, v.c.z); }

  private drive(dt: number) {
    const b = this.body, i = this.s.ctx.input;
    if (!b) return;
    const live = this.phase !== 'over', slow = this.sheet.stun > 0 ? 0.3 : this.sheet.gap > 0.2 ? 0.3 : 1;
    b.steer(live ? i.axis('left', 'right') : 0, live ? -i.axis('back', 'forward') : 0, 4.8 * slow, dt, AISLE.half - 0.2, EDGE);
    if ((this.stride += b.v * dt) > 1.7) { this.stride = 0; this.sfx('step_grass', 0.5, this.vary(0.08)); }
    if (this.look2 && (this.lookT -= dt) > 0 && b.v < 1) b.face(this.look2[0], this.look2[1], dt * 2);
  }

  override idle(dt: number) {
    for (const v of this.crowd) this.move(v, dt);
    if (super.settled) this.drive(dt);
    this.hints();
    this.eBuf.tick(dt);
    if (this.hit('interact') && this.t < 0.25) this.eBuf.push();
  }
  private hints() {
    if (this.phase === 'ready' || this.t < 15 || (this.sheet.signed < 3 && this.t < 30)) this.ui.keys(['move', 'Move'], ['interact', 'Recruit'], ['jump', 'Ring the bell']);
    else this.ui.keys();
  }

  play(dt: number) {
    const S = this.sheet;
    S.tick(dt); this.refused -= dt;
    this.drive(dt);
    for (const v of this.crowd) this.move(v, dt);
    if (this.phase !== 'play') return;
    if (this.cooling && S.cool <= 0) { this.cooling = false; this.ready = 1; this.sfx('click', 0.3, 1.2); }
    this.left -= dt;
    const sec = Math.ceil(this.left);
    if (sec !== this.lastTick) {
      this.lastTick = sec;
      this.ui.setSide(clock(Math.max(0, sec)), sec <= 10);
      if (sec <= 5 && sec > 0) { this.sfx('timer_tick', 0.6 + (5 - sec) * 0.08); this.rumble(0.1, 50); }
      if (sec === 35 && !this.show.hushes(sec)) { this.ui.shout('Midday crowd', 'More browsers, fewer easy yeses', GOLDTXT, 1.6); this.sfx('cheer', 0.25, 1.08); this.music(0.65, 'drive'); }
      if (sec === 10 && !this.show.hushes(sec)) { this.ui.shout('10 seconds', this.points < FAIR.bronze ? `${fmt(FAIR.bronze - this.points)} more for bronze` : 'Last chance', this.points < FAIR.bronze ? BAD : '#fff', 1.4); this.music(0.85, 'drive'); }
    }
    if ((this.next -= dt) <= 0) {
      const [px, pz] = this.me, near = (v: Visitor) => this.crowd.reduce((n, o) => n + (this.open(o) && Math.hypot(o.c.x - v.c.x, o.c.z - v.c.z) < 3 ? 1 : 0), 0);
      const lead = this.crowd.find((v) => this.wanted(v) && v.mood === 'keen'), ox = lead?.c.x ?? px, oz = lead?.c.z ?? pz;
      const idle = this.crowd.filter((v) => v.state === 'away' && v.wait <= 0)
        .map((v) => ({ v, k: Math.abs(Math.hypot(v.c.x - ox, v.c.z - oz) - 7.5) + (Math.hypot(v.c.x - px, v.c.z - pz) < 4 ? 8 : 0) + (v.c.z > pz + 2.5 || v.c.z < pz - 11 ? 10 : 0) + near(v) * 3 + this.rng() * 3 })).sort((a, b) => a.k - b.k);
      if (idle.length) { this.renew(idle[0].v); this.next = this.lacking() !== undefined ? 0.4 : interval(this.progress, this.crowd.filter((v) => this.open(v)).length) * (0.8 + this.rng() * 0.4); } else this.next = 0.25;
    }
    this.show.tick(dt);
    const [x, z] = this.me;
    this.target = this.nearest(x, z);
    if (this.lacking() === S.wants[0]) this.next = Math.min(this.next, 0.25);
    if (this.target?.mood === 'busy' && this.target.wish === S.wants[0]) this.teach('busy', 'Headphones on', `Press ${this.ui.word('jump')} to ring your bell`, SKY);
    this.eBuf.tick(dt); this.bBuf.tick(dt);
    if (this.hit('jump')) {
      if (S.cool > 0 && S.cool < 0.3) this.bBuf.push();
      else if (S.cool > 0) this.refuse(`Bell ready in ${S.cool.toFixed(1)}s`, true);
      else this.ring(x, z);
    } else if (S.cool <= 0 && this.bBuf.take()) this.ring(x, z);
    if (this.hit('interact')) {
      if (S.gap > 0) { if (S.gap < 0.22) this.eBuf.push(); else if (S.stun > 0) this.refuse('Off balance…'); }
      else if (this.target) this.pitch(this.target);
      else if (this.nearest(x, z, 1.2)) this.eBuf.push();
      else { this.refuse('Nobody in reach'); this.emote('shrug', 0.5, true); }
    } else if (this.eBuf.on && this.target && this.wanted(this.target) && S.gap <= 0) { this.eBuf.clear(); this.pitch(this.target); }
    this.status = `${S.signed} signed up`;
    this.ui.setNote(`${S.signed} sign-up${S.signed === 1 ? '' : 's'}  ·  Streak ${S.streak}${S.mult > 1 ? `  ·  ×${S.mult}` : ''}`, S.stun > 0 ? BAD : S.mult >= 2 ? GOLDTXT : undefined);
    this.hints();
    if (this.left <= 0) {
      this.sfx('buzzer', 0.6); this.target = null;
      this.finish('', 'Fair’s over');
    }
  }
  private refuse(t: string, bell = false, color = '#dfe4eb') {
    if (bell) this.shake = 1;
    if (this.refused > 0) return;
    this.refused = 0.5;
    this.sfx('error', 0.3, this.vary(0.05)); this.rumble(0.12, 50);
    this.say(t, color);
  }
  private say(t: string, color: string) { this.ui.write(this.word, t); this.word.style.color = color; this.wordT = 1.2; }

  private ring(x: number, z: number) {
    let n = 0;
    for (const v of this.crowd) {
      if (v.state !== 'walk' || (v.mood !== 'busy' && v.mood !== 'star') || Math.hypot(v.c.x - x, v.c.z - z) > FAIR.call) continue;
      if (v.mood === 'busy') { v.woken = true; v.mood = 'keen'; }
      n++;
      v.state = 'stop'; v.wait = FAIR.heard; v.pop = 1; v.c.c.lookAt?.(() => this.here3(1.6));
      v.c.gesture('startle', 0.5, true);
    }
    this.waveAt = [x, z]; this.waveT = 0;
    this.emote('wave', 0.8, true);
    if (!n) {
      this.sheet.cool = 0.8; this.sfx('bike_bell', 0.35, 1.1);
      this.say('No headphones in range', SKY);
    } else {
      this.sheet.ring(); this.sfx('bike_bell', 0.9, this.vary(0.04)); this.rumble(0.2 + n * 0.08, 140);
      if (n > 1) this.pops.add(this.here3(2.3), `${n} listening!`, SKY);
      this.teach('rung', 'They heard you', 'Recruit them before they drift off', SKY);
      this.taught.add('busy');
    }
    this.cooling = true;
  }

  private pitch(v: Visitor) {
    const S = this.sheet, before = S.mult, lost = S.streak, o = S.pitch(v.mood, v.woken, v.wish), c = v.c;
    this.look2 = [c.x, c.z]; this.lookT = 0.5;
    switch (o.kind) {
      case 'signed': {
        const big = v.mood === 'star', note = this.award(S.score);
        this.listPop = 1; v.state = 'signed'; v.wait = big ? 1 : 0.65; v.pop = 1;
        c.c.lookAt?.(() => this.here3(1.6));
        const g = big ? 'cheer_jump' : GLAD[this.said % GLAD.length];
        c.halt(); c.gesture(g, big ? 1 : 0.65, false);
        this.emote(g === 'high_five' ? 'high_five' : 'handoff', 0.45, true);
        this.sfx('paper', 0.5, this.vary(0.1));
        this.s.ctx.services.feedback?.cue?.('pickup', { at: this.head(v, 1.2), only: ['fx'], strength: big ? 0.9 : 0.5, color: big ? GOLDTXT : GOOD });
        if (!this.synth.hit('bell', 0.32, 0, chimeFor(S.streak))) this.sfx('collect', 0.5);
        if (big) this.synth.hit('bell', 0.25, 0.08, chimeFor(S.streak) * 1.5);
        this.rumble(big ? 0.5 : 0.15, big ? 200 : 70);
        const line = big ? 'I’ll bring my friends!' : this.said % 3 === 0 ? YES[(this.said / 3) % YES.length] : '';
        this.pops.add(this.head(v, 2.3), `+${o.points}`, big ? GOLDTXT : GOOD, line);
        this.said++;
        if (big) { this.burst('confetti', this.head(v, 2.2), { count: 24, scale: 0.7 }); this.sfx('cheer', 0.35, this.vary(0.06)); this.accent(0.4); this.host?.gesture('cheer_pump', 1.5); }
        else if (this.said % 3 === 0) this.host?.gesture('clap', 1.2);
        if (note) this.ui.shout(note, '', GOLDTXT, 1.2);
        else if (S.mult > before) { this.ui.shout(`Streak ×${S.mult}`, '', GOOD, 1); this.accent(0.25); }
        this.show.signed(v);
        this.target = null;
        return;
      }
      case 'wrong':
        v.state = 'away'; v.wait = 4; v.pop = 1;
        v.dir = c.z > this.me[1] ? 1 : -1;
        c.gesture('shake_head', 0.9, true); this.emote('apologize', 0.7, true);
        this.sfx('error', 0.6); this.rumble(0.45, 180); this.accent(0.35);
        this.pops.add(this.head(v, 2.3), NO[this.deal.n % NO.length], BAD, '', false);
        if (before > 1) this.ui.shout('Streak lost', `${lost} in a row`, BAD, 1.1);
        else this.teach('nope', 'Shake it off', 'Red marks aren’t interested', BAD);
        this.target = null;
        return;
      case 'deaf':
        v.pop = 1; this.shake = 1;
        this.refuse(`Ring the bell (${this.ui.word('jump')})`, true, SKY);
        return;
      case 'other':
        v.pop = 1; this.listPop = 1;
        this.refuse('Find the sign on the list');
        return;
      default: { const never: never = o.kind; void never; }
    }
  }

  private move(v: Visitor, dt: number) {
    const c = v.c, [mx, mz] = this.me;
    if (this.cheering) { c.face(mx, mz, dt); return; }
    if (this.show.steer(v, dt)) return;
    switch (v.state) {
      case 'stop':
        c.halt(); c.face(mx, mz, dt * 1.5);
        if ((v.wait -= dt) <= 0) {
          v.state = 'walk'; v.life = Math.max(v.life, 3); c.c.lookAt?.(null);
          if (v.woken) { v.woken = false; v.mood = 'busy'; v.pop = 1; }
        }
        return;
      case 'signed':
        c.halt(); c.face(mx, mz, dt * 2);
        if ((v.wait -= dt) <= 0) { c.c.lookAt?.(null); v.state = 'away'; v.wait = 2.5; }
        return;
      case 'away': v.wait -= dt; break;
      case 'walk': if (this.phase === 'play' && (v.life -= dt) <= 0) { v.state = 'away'; v.wait = 1.5; } break;
      default: { const never: never = v.state; void never; }
    }
    if (c.z * v.dir > EDGE - 0.3) v.dir = -v.dir;
    let tx = v.lane;
    const around = (ox: number, oz: number, w: number, flip: number) => {
      const ahead = (oz - c.z) * v.dir;
      if (ahead < -0.5 || ahead > 2.5 || Math.abs(ox - tx) > w) return;
      const side = Math.abs(c.x - ox) < 0.1 ? flip : Math.sign(c.x - ox);
      tx = ox + w * (Math.abs(ox + w * side) > LANE + 0.2 ? -side : side);
    };
    if (this.body) around(mx, mz, 1.2, 1);
    for (const o of this.crowd) if (o !== v) {
      around(o.c.x, o.c.z, 0.9, v.lane < o.c.x ? -1 : 1);
      const ox = c.x - o.c.x, oz = c.z - o.c.z, d = Math.hypot(ox, oz);
      if (d < 0.6 && d > 0.01) { const push = ((0.6 - d) * damp(8, dt)) / d; c.x += ox * push; c.z += oz * push; }
    }
    const d = Math.hypot(c.x - mx, c.z - mz);
    if (this.body && d < 0.7 && d > 0.01) { const push = ((0.7 - d) * damp(12, dt)) / d; c.x += (c.x - mx) * push; c.z += (c.z - mz) * push; }
    c.x = clamp(c.x, -LANE - 0.3, LANE + 0.3);
    const sp = v.state === 'walk' && this.phase !== 'walk' ? v.speed : 1.2;
    c.go(c.x + clamp(clamp(tx, -LANE, LANE) - c.x, -2.5, 2.5), c.z + v.dir * 3, sp, dt, { through: true });
  }

  override summary() { return `${fmt(this.points)} points · ${this.sheet.signed} members`; }
  override finish(lost = '', title = 'Time!') {
    if (this.phase !== 'play') return;
    const cheer = !lost && this.points >= FAIR.bronze;
    for (const v of this.crowd) { v.c.c.lookAt?.(null); v.state = 'away'; }
    this.show.finish();
    super.finish(lost, title);
    if (cheer) this.cheering = true;
  }

  view(dt: number) {
    if (this.phase === 'walk') for (const v of this.crowd) this.move(v, dt);
    if (this.hum && this.humV < 1) { this.humV = Math.min(1, this.humV + dt * 0.5); this.hum.setVolume(0.45 * this.humV); }
    const b = this.body;
    if (b) {
      const cx = b.x * 0.4, cz = clamp(b.z * 0.6 + 0.5, -4.5, 6.5);
      this.shot(cx, b.y + 9, cz + 10, cx, b.y + 0.5, cz - 2.8, 4, dt);
      this.mine.visible = true; this.mine.position.set(b.x, b.y + 0.05, b.z);
    }
    this.show.view(dt);
    if (!this.ui.shown && this.phase === 'walk') return;
    const t = this.target;
    this.pickK = clamp(this.pickK + (t ? dt * 8 : -dt * 6), 0, 1);
    this.pick.visible = this.pickK > 0; this.pick.scale.setScalar(0.6 + 0.4 * ease(this.pickK));
    this.askA = clamp(this.askA + (t ? dt * 12 : -dt * 8), 0, 1); fade(this.ask.o, this.askA);
    if (t) {
      const k = t.mood === 'busy' ? 'jump' : this.wanted(t) ? 'interact' : '', verb = t.mood === 'busy' ? 'Ring bell' : t.mood === 'nope' ? 'Not interested' : k ? 'Recruit' : 'Not next on the list', sig = `${verb}${this.ui.key(k)}`;
      if (sig !== this.askFor) { this.askFor = sig; this.ask.i.innerHTML = `<div style="display:flex;gap:.45em;align-items:center;padding:.25em .65em .25em ${k ? '.25em' : '.65em'};min-height:1.5em;${PANEL};font:600 1em ${SANS};color:${t.mood === 'nope' ? BAD : k ? '#f4f6f9' : '#b9c2cf'}">${k ? this.ui.cap(k) : ''}<span>${verb}</span></div>`; }
      this.pick.position.set(t.c.x, t.c.y + 0.07, t.c.z);
      for (const m of this.pickM) m.color.set(MARKS[lookOf(t)].col);
    }
    this.waveT += dt;
    const w = this.waveT / 0.55;
    this.wave.visible = w < 1;
    if (w < 1) { const [x, z] = this.waveAt; this.wave.position.set(x, this.floor(x, z) + 0.1, z); this.wave.scale.setScalar(0.5 + (FAIR.call - 0.5) * (1 - (1 - w) ** 2)); this.waveM.opacity = 0.9 * (1 - w); }

    const W = this.sheet.wants, lf = `${W.join()}${this.sheet.signed}${this.sheet.rush}`;
    if (lf !== this.listFor) { this.listFor = lf; this.listEl.innerHTML = this.sheet.rush ? this.show.banner() : `<span>Next up</span><div>${icon(W[0], 2.3, GOLDTXT)}</div><span style="color:#a3adbb">then</span><div style="opacity:.75">${icon(W[1], 1.6)}</div><div style="opacity:.5">${icon(W[2], 1.4)}</div>`; }
    this.listPop = Math.max(0, this.listPop - dt * 4);
    this.listEl.style.transform = `translateX(-50%) scale(${(1 + 0.1 * this.listPop).toFixed(3)})`;
    this.listEl.style.top = `${this.ui.panel.offsetTop + this.ui.panel.offsetHeight + 6}px`;
    this.top = this.listEl.offsetTop + this.listEl.offsetHeight;
    this.wordT = Math.max(0, this.wordT - dt); this.word.style.top = `${this.top + 6}px`; fade(this.word, this.wordT * 3);
    if (this.phase === 'over') { fade(this.listEl, (this.t - 2) * 3.4); fade(this.bellEl, (this.t - 2) * 3.4); }
    const cap = this.ui.key('jump');
    if (cap !== this.capFor) { this.capFor = cap; this.bellCap.innerHTML = `${this.ui.cap('jump')}<span>Recruiting bell</span>`; }
    const r = 1 - this.sheet.cool / FAIR.cool;
    this.shake = Math.max(0, this.shake - dt * 3); this.ready = Math.max(0, this.ready - dt * 4);
    this.bellFill.style.transform = `scaleX(${r.toFixed(3)})`; fade(this.bellCap, r >= 1 ? 1 : 0.6);
    this.bellEl.style.transform = `translateX(${(Math.sin(this.shake * 18) * 6 * this.shake).toFixed(1)}px) scale(${(1 + 0.05 * this.ready).toFixed(3)})`;
    if (this.phase === 'over' || (this.phase === 'play' && this.t > (this.ui.best ? 5 : 30))) this.legendA = Math.max(0, this.legendA - dt * (this.phase === 'over' ? 3 : 1));
    fade(this.legend, this.legendA);
  }

  override overlay(dt: number) {
    if (this.phase === 'walk') return;
    this.marks(dt);
    this.show.overlay();
    this.pops.tick(dt, (q) => this.screen(q));
    const t = this.target;
    if (t) place(this.ask.o, { x: t.sx / innerWidth, y: (t.sy - t.shift) / innerHeight, on: t.sy > -innerHeight });
  }

  private marks(dt: number) {
    const W = innerWidth, H = innerHeight, list: Visitor[] = [], gap = Math.max(30, H * 0.055);
    for (const v of this.crowd) {
      const show = (v.state === 'walk' || v.state === 'stop') && (this.phase === 'play' || this.phase === 'ready');
      v.a = clamp(v.a + (show ? dt * 4 : -dt * 7), 0, 1);
      if (v.a <= 0) { fade(v.ui.o, 0); continue; }
      if (show) {
        const key = lookOf(v), on = v === this.target, hot = this.sheet.fits(v.mood, v.wish) && v.mood === 'keen';
        const sig = `${key}${on}${hot}`;
        if (sig !== v.shown) {
          v.shown = sig;
          v.ui.i.innerHTML = icon(key, 2.3, hot ? GOLDTXT : '#f4f6f9') + '<div style="width:0;height:0;margin:-.05em auto 0;border:.4em solid transparent;border-top-color:#f4f6f9;border-bottom:0"></div>';
          v.ui.o.style.zIndex = on ? '10' : key === 'star' || hot ? '5' : '1';
        }
      }
      const p = this.screen(this.world(v.c.x, v.c.y + v.c.c.height + 0.35, v.c.z));
      v.sx = p.x * W; v.sy = p.y * H;
      if (this.wanted(v)) { if (!p.front) { v.sx = W / 2; v.sy = H; } v.sx = clamp(v.sx, W * 0.1, W * 0.9); v.sy = clamp(v.sy, this.top + gap, H * 0.88); }
      else if (!p.on) v.sy = -999;
      list.push(v);
    }
    list.sort((a, b) => (b === this.target ? 1 : 0) - (a === this.target ? 1 : 0) || b.sy - a.sy);
    list.forEach((v, i) => {
      let y = v.sy;
      for (let pass = 0; pass < 2; pass++) for (let j = 0; j < i; j++) { const o = list[j], oy = o.sy - o.shift; if (Math.abs(o.sx - v.sx) < gap && Math.abs(oy - y) < gap) y = oy - gap; }
      v.shift += (clamp(v.sy - y, -gap * 2, gap * 2) - v.shift) * damp(12, dt);
      const on = v === this.target, far = clamp(1.1 - Math.max(0, this.me[1] - v.c.z) * 0.025, 0.78, 1.1);
      const now = (v.mood === 'keen' || v.mood === 'busy') && (v.wish === this.sheet.wants[0] || this.sheet.rush), off = (v.mood === 'keen' || v.mood === 'busy') && !now && v.wish !== this.sheet.wants[1] && !on;
      const want = on ? 1.25 : v.mood === 'star' ? 1.25 + Math.sin(this.s.ctx.time * 8) * 0.08 : now ? far + 0.2 + Math.sin(this.s.ctx.time * 7) * 0.05 : far * 0.85;
      v.size += (want - v.size) * damp(16, dt); v.pop = Math.max(0, v.pop - dt * 4);
      const due = v.state === 'stop' ? v.wait : v.state === 'walk' && v.mood !== 'nope' ? v.life : 9, blink = due < 1.6 ? 0.6 + 0.4 * Math.cos(due * 12) : 1;
      place(v.ui.o, { x: v.sx / W, y: (v.sy - v.shift) / H, on: v.sy > -H });
      fade(v.ui.o, v.a * blink * (off ? 0.75 : 1));
      v.ui.i.style.transform = `translateX(-50%) scale(${(v.size * (0.6 + 0.4 * ease(v.a)) * (1 + 0.35 * v.pop)).toFixed(3)})`;
    });
  }
}
