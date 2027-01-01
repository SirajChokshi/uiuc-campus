import { piece, seatOn } from '../../play-real/sweep/quadlife.ts';
import * as THREE from 'three/webgpu';
import type { RideFit } from '../../../characters/api.ts';
import { live, padTint } from '../../keys-games/prompts.ts';
import type { Session } from '../../packs.ts';
import { DRUMLINE, lasting } from '../../missions/regulars.ts';
import { Arena, Cast, toward } from './arena.ts';
import { div, DISPLAY, SANS, SHADE } from './board.ts';
import { banner, bunting, CHROME, cooler, CREAM, IRON, NAVY, ORANGE, type Kit, type Parts } from './mesh.ts';
import { CALLS, CAPTAIN, chartFor, VERDICTS, DRUMS, Performance, WINDOW, type Beat, type Grade, type Lane } from './rhythm.ts';
import { BAD, clamp, damp, ease, GOOD, GOLDTXT, rankOf } from './score.ts';
import type { Voice } from './synth.ts';
import { DRUM_SPOT, type Venue } from './venues.ts';

const LANE = ['#ff8a3d', '#4cc3ff'];
const GRADE: Record<Grade | 'stray', [string, string]> = { perfect: ['Perfect', GOLDTXT], great: ['Great', GOOD], good: ['Good', '#8fd8ff'], miss: ['Miss', BAD], stray: ['Off beat', '#ff9a8a'] };
const AHEAD = 1.7;

const SEAT = 0.6, RIDE = 0.9, HAND: [number, number, number] = [0.2, 0.2, -0.3];
const GRIP: RideFit = { hand: HAND, foot: [0.2, -0.56, -0.42] };
const HEAD = SEAT + HAND[1] - 0.13, REACH = 0.55;

interface Drum { flash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>; pulse: number }
interface Station { drums: Drum[]; sticks: THREE.Group[]; swing: number[]; cymbal: THREE.Mesh | null; ring: number; seated: boolean }

function shell(k: Kit, body: Parts, metal: Parts, x: number, top: number, z: number, r: number, depth: number, color: number) {
  body.cyl(color, x, top - depth / 2, z, r, depth);
  body.cyl(CREAM, x, top - depth / 2, z, r + 0.002, depth * 0.16);
  body.cyl(0xe9e6dc, x, top + 0.004, z, r - 0.004, 0.008);
  for (const y of [top + 0.008, top - depth]) metal.hoop(CHROME, x, y, z, r + 0.006, 0.012);
  const lugs = k.fine ? 10 : 6;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2, lx = x + Math.cos(a) * (r + 0.012), lz = z + Math.sin(a) * (r + 0.012);
    metal.rod(CHROME, [lx, top - depth, lz], [lx, top, lz], 0.005, 0.005, 4);
    metal.cyl(CHROME, lx, top - depth / 2, lz, 0.012, depth * 0.35);
  }
}

let shared: { kit: Kit; body: Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>; stick: THREE.BufferGeometry; stool: THREE.BufferGeometry; cym: THREE.BufferGeometry; disc: THREE.BufferGeometry } | null = null;

function kitGeometry(k: Kit, two: boolean, seated: boolean) {
  const id = `${two}${seated}`;
  if (shared?.kit !== k) {
    const st = k.parts(8); st.rod(0xd8b98a, [0, 0, 0.1], [0, 0, -0.3], 0.014, 0.009, 6); st.ball(0xd8b98a, 0, 0, -0.305, 0.015);
    st.rod(0x1d1f24, [0, 0, 0.1], [0, 0, 0.02], 0.0155, 0.0155, 6);
    const cy = k.parts(16); cy.lathe(0xc9a24a, [[0.23, -0.03], [0.08, 0.0], [0.05, 0.025], [0.01, 0.035], [0, 0.035]], 0, 0, 0, 32); cy.lathe(0xa8843a, [[0, 0.03], [0.08, -0.005], [0.23, -0.032]]);
    const disc = k.keep(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2));
    const ch = k.parts(16);
    ch.cyl(0x1c1c1f, 0, SEAT - 0.04, 0.02, 0.18, 0.09); ch.ball(0x1c1c1f, 0, SEAT, 0.02, 0.18, 1, 0.15, 1);
    ch.rod(CHROME, [0, 0.2, 0.02], [0, SEAT - 0.08, 0.02], 0.025);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 1.6; ch.rod(CHROME, [0, 0.25, 0.02], [Math.cos(a) * 0.27, 0.01, 0.02 + Math.sin(a) * 0.27], 0.014, 0.014, 6); }
    shared = { kit: k, body: new Map(), stool: k.keep(ch.build()), stick: k.keep(st.build()), cym: k.keep(cy.build()), disc };
  }
  let g = shared.body.get(id);
  if (!g) {
    const b = k.parts(20), m = k.parts(8), top = seated ? HEAD : 0.98, z = seated ? -REACH : -0.45;
    const stand = (x: number, y: number, zz: number) => {
      m.rod(CHROME, [x, 0.25, zz], [x, y, zz], 0.014);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; m.rod(CHROME, [x, 0.3, zz], [x + Math.cos(a) * 0.24, 0.01, zz + Math.sin(a) * 0.24], 0.011, 0.011, 5); b.ball(IRON, x + Math.cos(a) * 0.24, 0.015, zz + Math.sin(a) * 0.24, 0.02); }
      m.cyl(IRON, x, 0.42, zz, 0.022, 0.04);
    };
    for (const [x, r, d, c] of layout(two)) { shell(k, b, m, x, top, z, r, d, c); stand(x, top - d, z); }
    if (two) stand(0.68, top + 0.3, z - 0.25);
    const tx = two ? -0.6 : 0.48, tz = z - (two ? 0.05 : 0.22);
    shell(k, b, m, tx, top - 0.12, tz, 0.19, 0.36, two ? NAVY : ORANGE);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; m.rod(CHROME, [tx + Math.cos(a) * 0.2, top - 0.3, tz + Math.sin(a) * 0.2], [tx + Math.cos(a) * 0.26, 0, tz + Math.sin(a) * 0.26], 0.008, 0.008, 4); }
    if (seated) b.pad(IRON, 0.2, 0.02, -0.5, 0.1, 0.025, 0.26, 0.01);
    shared.body.set(id, (g = [k.keep(b.build()), k.keep(m.build())]));
  }
  return g;
}
const layout = (two: boolean): [number, number, number, number][] => (two ? [[-0.17, 0.17, 0.2, ORANGE], [0.2, 0.19, 0.34, 0x1f5fa8]] : [[0, 0.18, 0.28, NAVY]]);

function station(k: Kit, parent: THREE.Object3D, x: number, y: number, z: number, turn: number, two: boolean, seated: boolean): Station {
  const g = k.group(parent, x, y, z, turn), [bg, mg] = kitGeometry(k, two, seated), S = shared!;
  const top = seated ? HEAD : 0.98, dz = seated ? -REACH : -0.45;
  for (const [geo, mat] of [[bg, k.paint], [mg, k.metal]] as const) { const m = new THREE.Mesh(geo, mat); m.castShadow = k.fine; m.receiveShadow = true; g.add(m); }
  const drums = layout(two).map(([dx, r], i) => {
    const dg = k.group(g, dx, top, dz), flash = new THREE.Mesh(S.disc, k.glow(two ? new THREE.Color(LANE[i]).getHex() : 0xffc080, 0, true));
    flash.scale.setScalar(r); flash.position.y = 0.025; flash.visible = false; dg.add(flash);
    return { flash, pulse: 0 };
  });
  const cymbal = two ? new THREE.Mesh(S.cym, k.metal) : null;
  if (cymbal) { cymbal.position.set(0.68, top + 0.33, dz - 0.25); cymbal.castShadow = k.fine; g.add(cymbal); }
  const sticks = [-1, 1].map((s) => {
    const piv = k.group(g, s * HAND[0], seated ? SEAT + HAND[1] : 1.1, seated ? HAND[2] : -0.2);
    piv.rotation.order = 'YXZ'; piv.rotation.y = two ? s * 0.12 : s * 0.5;
    piv.add(new THREE.Mesh(S.stick, k.paint));
    return piv;
  });
  if (seated) { const stool = new THREE.Mesh(S.stool, k.paint); stool.castShadow = k.fine; g.add(stool); }
  return { drums, sticks, swing: [1, 1], cymbal, ring: 0, seated };
}
function strike(st: Station, i: number) {
  const d = st.drums[Math.min(i, st.drums.length - 1)];
  d.pulse = 1; st.swing[i] = 0;
}
function settle(st: Station, dt: number, t: number, bob = 0) {
  for (const d of st.drums) {
    d.pulse = Math.max(0, d.pulse - dt * 6);
    d.flash.visible = d.pulse > 0; d.flash.material.opacity = d.pulse * 0.7;
  }
  st.swing.forEach((v, i) => {
    const a = (st.swing[i] = Math.min(1, v + dt * 5.5));
    st.sticks[i].rotation.x = -0.45 + 0.8 * (1 - (1 - a) ** 3) + bob * (i ? 0.05 : -0.05);
  });
  st.ring = Math.max(0, st.ring - dt * 1.5);
  st.cymbal?.rotation.set(0.15 + Math.sin(t * 30) * 0.18 * st.ring, 0, 0.1);
}

export class Drumline extends Arena {
  perf: Performance;
  closing = 'Nailed it!';
  now = -1;
  private mine: Station; private crew: { c: Cast; st: Station }[] = [];
  private fans: Cast[] = [];
  private idx = 0; private seen = 0; private side = 0; private sitK = 0; private warned = 0;
  private cv: HTMLCanvasElement; private g: CanvasRenderingContext2D; private label: HTMLElement; private tip: HTMLElement; private comboEl: HTMLElement; private comboN: HTMLElement; private hype: HTMLElement; private sec: HTMLElement;
  private labelT = 9; private comboA = 0; private hypeV = 0.6; private flashes = [0, 0]; private deck: number; private mark: THREE.Group; private markK = 1;
  private calls = 0;
  private mode = ''; private low = false; private cues: { lane: Lane; at: number }[] = [];

  constructor(s: Session, venue: Venue, rng: () => number) {
    super(s, venue, DRUMS, rng);
    this.dressing = 'drums';
    this.perf = new Performance(chartFor(s.completions(s.activity.id)));
    this.readyFor = 1.8;
    const k = this.kit, F = this.field, [px, pz] = DRUM_SPOT;
    this.deck = Math.max(...[[-1.2, -1.3], [1.2, -1.3], [-1.2, 0.7], [1.2, 0.7], [0, 0]].map(([x, z]) => this.floor(px + x, pz + z))) + 0.015;
    const body = k.parts(12);
    body.box(0x1a1d24, px, this.deck - 0.15, pz - 0.3, 2.5, 0.3, 2.1);
    const rug = k.canvas(512, 512, (c, w) => {
      c.fillStyle = '#1a2130'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 5000; i++) { c.fillStyle = i % 2 ? '#ffffff0c' : '#00000030'; c.fillRect((i * 131.7) % w, (i * 71.3) % w, 2, 2); }
      c.strokeStyle = '#e0500c'; c.lineWidth = 14; c.strokeRect(22, 22, w - 44, w - 44); c.strokeStyle = '#e6e1d3'; c.lineWidth = 4; c.strokeRect(44, 44, w - 88, w - 88);
    });
    k.mesh(new THREE.PlaneGeometry(2.45, 2.05).rotateX(-Math.PI / 2).translate(px, this.deck + 0.004, pz - 0.3), F, k.printed(rug, { roughness: 0.95 }), false).receiveShadow = true;
    this.mine = station(k, F, px, this.deck, pz, 0, true, !!this.P.character?.fitRide);

    const seats: [number, number][] = [[0, 0.4], [-2.1, 1.3], [2.1, 1.3], [-3.5, 3.0], [3.5, 3.0]];
    seats.slice(0, k.fine ? 5 : 3).forEach(([x, z], i) => {
      const turn = toward(px - x, pz - z), c = this.person(x, z, lasting(this.s.ctx.services.characters, DRUMLINE[i], { seed: 4100 + i * 311, outfit: 'student', shirt: i ? '#1d3a6e' : '#e8641b' }, DRUMLINE), turn);
      if (!c) return;
      if (c.post) Object.assign(c, { x, z, turn, y: this.floor(x, z), post: null });
      const st = station(k, F, x, c.y, z, turn, false, !!c.c.fitRide);
      if (st.seated) { seatOn(c, GRIP); c.c.fitRide?.(GRIP); c.rest = 'ride'; c.set('ride'); c.lift = SEAT - RIDE; c.cheer = false; }
      this.crew.push({ c, st });
    });

    const by = this.floor(0, -2);
    for (const x of [-3.2, 3.2]) body.rod(IRON, [x, this.floor(x, -2) - 0.2, -2], [x, by + 3.1, -2], 0.035);
    body.rod(IRON, [-3.2, by + 2.9, -2], [3.2, by + 2.9, -2], 0.025);
    const sign = k.panel(F, 5.6, 0.9, (c, w, h) => {
      c.fillStyle = '#142a52'; c.fillRect(0, 0, w, h); c.fillStyle = '#e0500c'; c.fillRect(0, 0, w, h * 0.1); c.fillRect(0, h * 0.9, w, h * 0.1);
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `italic 800 ${h * 0.66}px ${DISPLAY}`; c.fillText('CAMPUS DRUMLINE', w / 2, h * 0.53, w * 0.9);
    }, { px: 1024, lit: 0.15 });
    sign.position.set(0, by + 2.4, -1.97);
    for (const x of [-4.8, 4.8]) {
      body.rod(IRON, [x, this.floor(x, 6.5) - 0.2, 6.5], [x, by + 3, 6.5], 0.03);
      bunting(k, F, [x * 0.667, by + 3.05, -2], [x, by + 2.98, 6.5], [ORANGE, CREAM, NAVY], 0.45);
      banner(k, F, x > 0 ? 4.3 : -4.3, this.floor(x, -1.4), -1.4, '#e0500c', '#142a52', 'DRUMLINE', x > 0 ? Math.PI : 0);
    }
    for (const [x, z, w, h, up] of [[-2.6, -1.0, 0.8, 0.6, 0], [-2.65, -1.0, 0.6, 0.45, 0.62], [2.6, -1.0, 1.0, 0.7, 0]]) {
      const y = this.floor(x, z) + up;
      body.pad(0x1b1d21, x, y + h / 2 + 0.02, z, w, h, 0.55, 0.02);
      for (const sy of [0.03, h + 0.01]) body.box(CHROME, x, y + sy, z, w + 0.02, 0.03, 0.57);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.box(CHROME, x + sx * w / 2, y + h / 2 + 0.02, z + sz * 0.275, 0.03, h, 0.03);
    }
    piece(k, F, body, -1.5, this.floor(-1.5, -1.3), -1.3, 0.3, 'crate', 'cooler', (p, x, y, z, t) => cooler(p, x, y, z, t));
    k.mesh(body, F);
    s.cleanup(() => { shared = null; });
    this.lamp(0, 5, 3, 10, 20);
    this.lamp(px, 3, pz + 2, 4, 10);
    const crowd: [number, number][] = [[-5.2, 0.2], [5.2, 0.2], [-5.3, 4.6], [5.3, 4.8]];
    crowd.slice(0, k.fine ? 4 : 1).forEach(([x, z], i) => { const c = this.free(x, z) ? this.person(x, z, { seed: 7300 + i * 97, outfit: 'casual', backpack: i === 2 }) : null; if (c) { c.face(0, 3); this.fans.push(c); } });
    const r = k.ring(0.5, ORANGE, F, 0.06); this.mark = r.g; r.g.position.set(px, this.deck + 0.015, pz);

    const box = div(this.ui.layer, 'position:absolute;right:clamp(10px,2.6vmin,48px);top:max(16%,9em);bottom:clamp(10px,3vmin,48px);width:min(190px,20vw)');
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'width:100%;height:100%;display:block'; box.append(this.cv);
    this.g = this.cv.getContext('2d')!;
    const side = div(box, `position:absolute;right:calc(100% + 2em);top:62%;text-align:right;white-space:nowrap;text-shadow:${SHADE};z-index:1`);
    this.comboEl = div(side, `font:italic 800 3.2em/1 ${DISPLAY};opacity:0;transform-origin:right bottom`);
    this.comboN = div(this.comboEl, '');
    div(this.comboEl, `font:700 .36em/1.2 ${DISPLAY};letter-spacing:.14em;font-style:normal`, 'COMBO');
    const lab = div(side, 'height:3.6em;margin-top:.4em');
    this.label = div(lab, `font:italic 800 2.4em/1 ${DISPLAY};text-transform:uppercase;opacity:0;transform-origin:right center`);
    this.tip = div(lab, `font:600 1em/1.3 ${SANS};color:#dfe4eb;opacity:0`);
    this.sec = div(box, `position:absolute;left:0;right:0;top:-2em;text-align:center;font:700 1.3em ${DISPLAY};letter-spacing:.12em;text-transform:uppercase;text-shadow:${SHADE}`);
    const track = div(box, 'position:absolute;left:-1.1em;top:12%;bottom:20%;width:.5em;border-radius:.3em;background:rgba(11,15,23,.8);overflow:hidden');
    this.hype = div(track, 'position:absolute;inset:0;transform-origin:bottom;background:#5fc98a');
    this.ui.moveCall('27%', -9);
    this.status = this.perf.chart.title;
  }

  override graft(old: Arena) {
    if (!(old instanceof Drumline) || old.crew.length !== this.crew.length) return;
    this.mine = old.mine;
    this.crew.forEach((q, i) => { q.st = old.crew[i].st; });
    this.rest();
  }
  override rest() {
    for (const st of [this.mine, ...this.crew.map((q) => q.st)]) {
      for (const d of st.drums) d.pulse = 0;
      st.swing.fill(1); st.ring = 0;
      settle(st, 0, 0);
      for (const q of st.sticks) q.visible = st !== this.mine;
    }
    this.mark.visible = false;
  }
  override reseat(c: Cast) { if (c.lift) c.c.fitRide?.(GRIP); }

  arrive() {
    const [x, z] = DRUM_SPOT;
    this.hold(x, z, 0, (bx, bz) => (bz < z - 0.1 ? [x + (bx < x ? -1.2 : 1.25), z + 0.1] : null));
    this.s.cleanup(() => this.P.character.fitRide?.(null));
    this.music(0);
    this.synth.warm(['snare', 'kick', 'tenor', 'hat', 'crash', 'click', 'rim', 'brass', 'tuba']);
    this.ui.shout(this.perf.chart.title, `${this.perf.chart.bpm} BPM · Hit each note as it reaches the ring`, GOLDTXT, 2.2);
  }
  override get settled() { return super.settled && (!this.body || this.sitK >= 1); }
  override idle(dt: number) {
    for (const l of [0, 1] as Lane[]) if (this.hit(l ? 'jump' : 'interact')) { strike(this.mine, l); this.flashes[l] = 1; this.drum(l ? 'kick' : 'snare', 0.4); }
    if (!super.settled || !this.body) return;
    const b = this.body;
    b.faceTo(0, dt, 10);
    if (this.mine.seated && this.sitK === 0 && Math.abs(b.turn) < 0.5) { b.c.fitRide?.(GRIP); b.rest = 'ride'; b.set('ride'); }
    else if (this.mine.seated && this.sitK === 0) return;
    this.sitK = Math.min(1, this.sitK + dt / 0.35);
    b.lift = this.deck - b.y + (this.mine.seated ? (SEAT - RIDE) * ease(this.sitK) : 0);
  }
  begin() { this.now = 0; }

  private drum(v: Voice, gain: number, delay = 0, hz?: number, pan = 0) {
    if (this.synth.hit(v, gain, delay, hz, pan) || delay > 0) return;
    const alt: Partial<Record<Voice, [string, number]>> = { snare: ['clap', 1.3], rim: ['clap', 1.6], kick: ['ball_kick', 0.6], tenor: ['ball_bounce', 1.4], click: ['turn_signal', 1.2], crash: ['impact_metal', 1.8] };
    const a = alt[v];
    if (a) this.sfx(a[0], gain, a[1] * this.vary(0.04));
  }
  private voice(b: Beat, delay: number) {
    switch (b.v) {
      case 'call0': this.drum('snare', 0.85, delay, undefined, -0.2); break;
      case 'call1': this.drum('kick', 0.85, delay, undefined, 0.2); break;
      case 'hat': this.drum('hat', b.gain * 0.3, delay, undefined, 0.35); break;
      case 'brass': this.drum('brass', b.gain * 0.8, delay, b.hz, -0.3); break;
      case 'crash': this.drum('crash', b.gain * 0.6, delay); break;
      default: this.drum(b.v, b.gain * 0.8, delay, b.hz);
    }
  }

  play(dt: number) {
    const p = this.perf, C = p.chart;
    if (this.phase === 'over') { this.flourish(dt); return; }
    this.now += dt;
    const t = this.now, bar = p.barAt(t);
    const look = this.s.ctx.config.capture || !this.synth.live ? 0 : Math.max(0.1, dt * 2);
    while (this.idx < C.backing.length && C.backing[this.idx].t <= t + look) { const b = C.backing[this.idx++]; this.voice(b, Math.max(0, b.t - t)); }
    while (this.seen < C.backing.length && C.backing[this.seen].t <= t) this.show(C.backing[this.seen++]);

    const m = `${bar.mode}|${bar.name}`;
    if (m !== this.mode) {
      this.mode = m; this.sec.textContent = bar.name; this.status = `${C.title} · ${bar.name}`;
      const after = p.echoed(p.barAt(bar.t - C.beat));
      if (after) {
        this.sfx('cheer', 0.3, this.vary(0.05)); this.accent(0.3); this.rumble(0.3, 120);
        for (const f of this.fans) f.hold('clap', 1.5);
      }
      if (bar.mode === 'call') {
        const call = CALLS[this.calls++ % CALLS.length];
        this.ui.shout(after ? 'Clean echo!' : 'Listen…', after ? `Now listen: ${call}` : `${CAPTAIN}: “${call}”`, after ? GOOD : '#8fd8ff', 1.5);
      }
      else if (bar.mode === 'echo') this.ui.shout('Your turn!', '', GOLDTXT, 0.9);
      else if (bar.mode === 'play' && bar.level > 0) {
        this.ui.shout(after ? 'Clean echo!' : bar.name, after ? `Now: ${bar.name}` : bar.level === 2 ? 'Give it everything' : 'Lock in with the line', after ? GOOD : '#fff', 1.3);
        if (bar.level === 2) { this.accent(0.6); this.rumble(0.3, 200); for (const f of this.fans) { f.rest = 'dance'; f.hold('cheer', 1.5); } }
      }
    }
    if (this.body) this.body.faceTo(0, dt, 14);
    if (this.hit('interact')) this.press(0);
    if (this.hit('jump')) this.press(1);
    if (p.sweep(t, dt).length) this.judge('miss');
    const done = p.tally.perfect + p.tally.great + p.tally.good + p.tally.miss;
    const low = p.hype < 0.3;
    if (low && !this.low && t > this.warned) { this.warned = t + 8; this.ui.shout('Hold it together', 'The crowd is losing patience', BAD, 1.4); this.sfx('timer_tick', 0.8, 0.8); }
    this.low = low;
    if (done) this.ui.setNote(`${Math.round(p.accuracy * 100)}% accuracy · Crowd ${Math.round(p.hype * 100)}%`, low ? BAD : undefined);
    this.ui.setSide(p.combo >= 10 ? `+${(p.mult - 1) * 10}%` : '');
    const line = this.award(p.score, true);
    if (line && bar.mode === 'play') this.ui.shout(line, '', GOLDTXT, 1);
    if (p.flopped && bar.level > 0) { this.sfx('whistle', 0.7); this.finish(`${CAPTAIN} stopped the run-through`, 'Cut!'); }
    else if (t >= C.length - C.beat * 2) this.finish('', 'Rough run');
  }
  private flourish(dt: number) {
    this.now += dt;
    if (this.points < DRUMS.bronze || this.perf.flopped) return;
    const b = this.perf.chart.beat / 4;
    if (this.t > 1 && Math.floor(this.now / b) !== Math.floor((this.now - dt) / b)) { this.side++; strike(this.mine, this.side % 2); for (const [i, q] of this.crew.entries()) strike(q.st, (i + this.side) % 2); }
  }
  private press(lane: Lane) {
    strike(this.mine, lane); this.flashes[lane] = 1;
    const bar = this.perf.barAt(this.now), next = this.perf.upcoming(lane);
    const idle = (bar.mode === 'count' || bar.mode === 'call' || bar.mode === 'end') && !(next && next.t - this.now < 0.4);
    const pan = lane ? 0.15 : -0.15;
    if (idle) { this.drum(lane ? 'kick' : 'snare', 0.4, 0, undefined, pan); return; }
    const r = this.perf.press(lane, this.now, this.dt);
    if (!r) { this.drum(lane ? 'kick' : 'rim', lane ? 0.5 : 0.6, 0, lane ? 1.3 : 1, pan); this.judge('stray'); return; }
    this.drum(lane ? 'kick' : 'snare', r.grade === 'perfect' ? 1 : 0.8, 0, undefined, pan);
    this.rumble(lane ? 0.22 : 0.1, 50);
    if (r.note.chord && lane === 1) { this.drum('crash', 0.5); this.mine.ring = 1; this.accent(0.5); this.rumble(0.45, 120); }
    this.judge(r.grade, r.grade !== 'perfect' ? (r.err < 0 ? 'Early' : 'Late') : '');
    if (r.grade === 'perfect') for (const q of this.crew.slice(1)) strike(q.st, (lane + this.side++) % 2);
    const c = this.perf.combo;
    if ((c % 10 === 0 && c <= 30) || c % 25 === 0) {
      this.ui.shout(`${c} combo`, c <= 30 ? `+${c}% bonus` : 'On fire!', GOLDTXT, 1);
      this.sfx('cheer', c >= 30 ? 0.45 : 0.22, this.vary(0.05)); this.accent(0.35);
      for (const f of this.fans) f.hold(c >= 30 ? 'cheer' : 'clap', 2);
      if (c === 50) this.burst('confetti', this.world(0, this.deck + 3, 2), { count: 24, radius: 2, scale: 0.8 });
    }
  }
  private judge(g: Grade | 'stray', hint = '') {
    const [txt, col] = GRADE[g];
    this.label.textContent = txt; this.label.style.color = col; this.tip.textContent = hint;
    this.labelT = 0;
    if (g === 'miss') { this.drum('click', 0.25, 0, 0.5); this.rumble(0.12, 60); }
    if (this.perf.combo >= 5) this.comboN.textContent = String(this.perf.combo);
  }
  private show(b: Beat) {
    const lead = this.crew[0]?.st;
    if (b.v === 'click') this.ui.shout(String(4 - b.step / 2), '', '#fff', Math.min(0.5, this.perf.chart.beat));
    if (b.v === 'call0' || b.v === 'call1') { const l: Lane = b.v === 'call0' ? 0 : 1; if (lead) strike(lead, l); this.cues.push({ lane: l, at: b.t }); }
    if (b.v === 'tenor' || b.v === 'tuba') for (const [i, q] of this.crew.entries()) if (i && (i + b.step) % 2) strike(q.st, b.step % 2 ? 1 : 0);
    if (b.v === 'hat' && b.step % 4 === 0 && lead && this.perf.barAt(b.t).mode === 'play') strike(lead, b.step / 4 ? 1 : 0);
    if (b.v === 'crash') for (const q of this.crew) strike(q.st, 1);
  }
  override finish(lost = '', title = 'Time!') {
    if (this.phase !== 'play') return;
    super.finish(lost, title);
    if (this.points >= DRUMS.bronze && !lost) {
      this.s.note += ` · ${Math.round(this.perf.accuracy * 100)}% accuracy`;
      this.s.plan.finale = [CAPTAIN, VERDICTS[rankOf(this.points, DRUMS)]];
    }
    else for (const f of this.fans) f.gesture('shake_head', 1.2);
  }

  view(dt: number) {
    const time = this.s.ctx.time, C = this.perf.chart, live = this.phase === 'play';
    const beat = this.now / C.beat, bob = live ? Math.sin(beat * Math.PI) : 0, pulse = live ? Math.abs(Math.cos(beat * Math.PI)) ** 4 : 0;
    if (this.body) { this.markK = Math.max(0, this.markK - dt * 3); }
    this.mark.visible = this.markK > 0;
    this.mark.scale.setScalar(Math.max(0.01, this.markK) * (1 + Math.sin(time * 5) * 0.06));
    const sticks = ease(this.sitK * 1.5 - 0.5);
    for (const q of this.mine.sticks) { q.visible = sticks > 0; q.scale.setScalar(Math.max(0.01, sticks)); }
    settle(this.mine, dt, time, bob);
    this.crew.forEach((q, i) => { settle(q.st, dt, time + i, bob); if (live) q.c.c.lean?.(Math.sin(beat * Math.PI + i) * 0.12, 0.05 + 0.18 * pulse); });
    if (live) this.body?.c.lean?.(this.flashes[0] * 0.25 - this.flashes[1] * 0.25, 0.1 * pulse);
    const [x, z] = DRUM_SPOT, y = this.deck, push = live ? this.perf.barAt(this.now).level * 0.15 : 0;
    this.shot(x - 1.3 + Math.sin(time * 0.25) * 0.3, y + 2.75 - push * 0.3, z + 3.3 - push, x + 0.75, y + 0.6, z - 3.2, 2.5, dt);
    if (this.ui.shown) this.paint(dt);
  }

  private paint(dt: number) {
    const cv = this.cv, g = this.g, dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const C = this.perf.chart, t = this.now, line = H * 0.85, sp = line / AHEAD, lw = W / 2;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(11,15,23,0)'); bg.addColorStop(0.22, 'rgba(11,15,23,.7)'); bg.addColorStop(1, 'rgba(11,15,23,.9)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, W, H, 6); g.fill();
    const bar = this.perf.barAt(Math.max(0, t)), hot = this.perf.mult >= 4;
    g.fillStyle = hot ? '#f7bb4599' : '#ffffff22'; g.fillRect(lw - 0.5, 0, 1, H);
    for (let b = Math.max(0, Math.ceil(t / C.beat)); b * C.beat - t < AHEAD && b * C.beat < C.length; b++) {
      const y = line - (b * C.beat - t) * sp; g.globalAlpha = clamp(y / (H * 0.25), 0, 1) * (b % 4 ? 0.1 : 0.3); g.fillStyle = '#fff'; g.fillRect(0, y, W, b % 4 ? 1 : 2);
    }
    g.globalAlpha = 1;
    const R = Math.min(lw * 0.34, 24);
    g.setLineDash([5, 5]); g.lineWidth = 3;
    for (let i = this.seen; i < C.backing.length && C.backing[i].t - t < AHEAD; i++) {
      const b = C.backing[i];
      if (b.v !== 'call0' && b.v !== 'call1') continue;
      const l = b.v === 'call0' ? 0 : 1, y = line - (b.t - t) * sp;
      g.globalAlpha = 0.65 * clamp(y / (H * 0.2), 0, 1); g.strokeStyle = LANE[l]; g.beginPath(); g.arc(lw * (l + 0.5), y, R * 0.85, 0, 7); g.stroke();
    }
    g.setLineDash([]); g.globalAlpha = 1;
    const pad = this.s.ctx.input.usingPad;
    for (let l = 0; l < 2; l++) {
      const cx = lw * (l + 0.5), f = (this.flashes[l] = Math.max(0, this.flashes[l] - dt * 5));
      if (f > 0) {
        const gr = g.createLinearGradient(0, line, 0, line - 150); gr.addColorStop(0, LANE[l]); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = f * 0.4; g.fillStyle = gr; g.fillRect(l * lw, line - 150, lw, 150);
        g.globalAlpha = f * 0.8; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, line, R * (1 + (1 - f) * 0.7), 0, 7); g.stroke();
        g.globalAlpha = f * 0.5; g.fillStyle = LANE[l]; g.beginPath(); g.arc(cx, line, R, 0, 7); g.fill(); g.globalAlpha = 1;
      }
      g.strokeStyle = LANE[l]; g.lineWidth = 3.5; g.beginPath(); g.arc(cx, line, R, 0, 7); g.stroke();
      g.font = `700 14px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const key = this.ui.key(l ? 'jump' : 'interact'), tint = pad && live(this.s.ctx.input) ? padTint(key) : null, kw = Math.max(22, g.measureText(key).width + 12), ky = line + R + (H - line - R) / 2;
      g.fillStyle = tint ? tint[0] : pad ? (l ? '#3c9a3f' : '#2f72d0') : LANE[l];
      g.beginPath(); g.roundRect(cx - kw / 2, ky - 11, kw, 22, pad ? 11 : 4); g.fill();
      g.fillStyle = tint ? tint[1] : pad ? '#fff' : '#11151c'; g.fillText(key, cx, ky + 1);
    }
    for (const q of C.notes) {
      const d = q.t - t;
      if (d > AHEAD) break;
      if ((q.grade && q.grade !== 'miss') || d < -0.3) continue;
      const y = line - d * sp, cx = lw * (q.lane + 0.5);
      g.globalAlpha = q.grade ? 0.35 * clamp((d + 0.3) / (0.3 - WINDOW.good), 0, 1) : clamp(y / (H * 0.2), 0, 1);
      if (q.chord && q.lane === 0) { g.fillStyle = GOLDTXT; g.fillRect(cx, y - 4, lw, 8); }
      g.fillStyle = q.grade ? '#888' : LANE[q.lane]; g.beginPath(); g.arc(cx, y, R * 0.88, 0, 7); g.fill();
      g.strokeStyle = q.chord ? GOLDTXT : '#ffffffe0'; g.lineWidth = q.chord ? 4 : 2.5; g.stroke();
      g.strokeStyle = '#ffffff88'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, y, R * 0.55, 0, 7); g.stroke();
    }
    this.cues = this.cues.filter((c) => t - c.at < 0.35);
    for (const c of this.cues) { const u = clamp((t - c.at) / 0.35, 0, 1); g.globalAlpha = 1 - u; g.strokeStyle = LANE[c.lane]; g.lineWidth = 5; g.beginPath(); g.arc(lw * (c.lane + 0.5), line, R * (1 + u * 0.8), 0, 7); g.stroke(); }
    g.globalAlpha = 1;
    for (let l = 0; l < 2; l++) {
      g.font = `700 ${Math.round(R * 0.62)}px ${DISPLAY}`; g.fillStyle = LANE[l]; g.globalAlpha = 0.85;
      g.fillText(l ? 'BASS' : 'SNARE', lw * (l + 0.5), line + 1, R * 1.6);
    }
    g.globalAlpha = 1;
    this.labelT += dt;
    const a = String(+clamp(1 - (this.labelT - 0.35) * 4, 0, 1).toFixed(2));
    this.label.style.opacity = a; this.tip.style.opacity = a;
    this.label.style.transform = `scale(${(1 + 0.22 * (1 - ease(this.labelT / 0.12))).toFixed(3)})`;
    this.comboA = clamp(this.comboA + (this.perf.combo >= 5 ? dt * 6 : -dt * 4), 0, 1);
    this.comboEl.style.opacity = this.comboA.toFixed(2);
    this.comboEl.style.color = hot ? GOLDTXT : '#fff';
    this.hypeV += (this.perf.hype - this.hypeV) * damp(10, dt);
    this.hype.style.transform = `scaleY(${this.hypeV.toFixed(3)})`;
    const col = this.perf.hype < 0.3 ? '#ef5a62' : this.perf.hype < 0.55 ? '#f7bb45' : '#5fc98a';
    if (this.hype.dataset.c !== col) { this.hype.dataset.c = col; this.hype.style.background = col; }
  }
}
