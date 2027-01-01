import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { may } from '../../../peaceful-people/rules.ts';
import { BAD, COOL } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { MARSHAL, RIVALS, type Float, type Mark } from '../api.ts';
import { announce, Approach, burst, clearSpot, eitherKerb, flee, go, here, inLine, kerb, lost, near, other, pose, prankster, prop, PURPLE, sfx, stay, straight, tap, toot, won, type Hazard } from './common.ts';

const WATER = '#5ab8ff', REACH = 24;
export const throwers = (hard: number) => (hard > 0.55 ? 4 : 3);
export const STOCK = 3, SOAK = 0.035, MOST = 0.28;
const OUCH = ['I’m hit! I’m sparkly!', 'Confetti in my bucket!', 'Retreat! Soggy retreat!', 'This was supposed to be one-sided!'];

interface Post { s: number; at: XZ; side: number }
interface Thrower extends Post {
  f: Figure | null; m: Mark; hp: number; stock: number; cool: number; wind: number; aim: Float | null; swung?: boolean; gone: boolean; hidden: boolean; ball?: THREE.Object3D; tub?: THREE.Object3D; shield: XZ;
}
interface Lob { from: XZ; to: () => XZ; t: number; len: number; ball?: THREE.Object3D; land: () => void;   wait: number; by: Thrower; hand?: THREE.Vector3 | null }

function off(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l);
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dz * k);
}

export const balloons: Hazard<Post[]> = {
  seconds: 20,
  plan(p) {
    const n = throwers(p.hard), q = straight(p, 40);
    if (!q) return null;
    const first = eitherKerb(p, q.s) ?? eitherKerb(p, q.s + 8);
    if (!first) return null;
    const posts: Post[] = [{ s: q.s, ...first }];
    for (let i = 1; i < n; i++) {
      const s = q.s + i * 16, want = i % 2 ? -first.side : first.side;
      const at = kerb(p.roads.sites, p.path, s, want);
      if (at) posts.push({ s, at, side: want });
      else { const k = eitherKerb(p, s + 5, -want); if (k) posts.push({ s: s + 5, ...k }); }
    }
    return posts.length >= 2 ? { s: q.s, data: posts } : null;
  },
  make(h, spot) {
    const sh = h.sh, name = spot.place.name, last = spot.data[spot.data.length - 1].s;
    const A = new Approach(h, spot.s - REACH + 6, mix(12, 10, h.hard));
    const gang: Thrower[] = [], lobs: Lob[] = [];
    let soaked = 0, dealt = 0, blocked = 0, rolling = false, t = 0, over = false, practice = 1, ended = 0, seized = -9, lull = 0;

    const live = () => gang.filter((g) => !g.gone), shown = () => gang.filter((g) => !g.gone && !g.hidden);
    const splash = (p: XZ, up: number, k = 1) => { burst(h, 'splash', p, up, Math.round(50 * k), 1.5 * k, WATER); sfx(h, k > 1 ? 'splash_big' : 'splash', p, 0.7); };
    const windup = h.looks.windup;
    const swing = (g: Thrower, to: XZ) => { if (!here(h, g.f)) return false; g.f.face(to); return !!g.f.act(h.looks.anim('throw')); };
    const lob = (g: Thrower, to: () => XZ, land: () => void) => {
      const wait = g.swung ? 0 : swing(g, to()) ? windup : 0;
      g.swung = false;
      const l: Lob = { from: g.at, to, t: 0, len: clamp(dist(g.at, to()) / 18, 0.6, 1.1), ball: g.ball, land, wait, by: g };
      lobs.push(l);
      if (!wait) launch(l);
    };
    const launch = (l: Lob) => {
      if (windup && here(h, l.by.f)) l.hand = h.looks.hand(l.by.f.ch);
      if (l.ball) l.ball.visible = true;
    };
    const rout = (g: Thrower, i: number) => {
      if (g.gone) return;
      g.gone = true; g.aim = null; flee(h, g.f);
      
      splash(g.at, 0.3, 1.3);
      sh.chat(RIVALS.short, OUCH[i % OUCH.length], 0);
      const n = shown().length;
      if (live().length) sh.panel.callout('Prankster routed!', COOL, n ? `${n} to go` : 'Keep your eyes open', true);
    };
    const strike = (g: Thrower) => {
      if (g.gone) return;
      g.hp--; g.wind = 0; g.aim = null; g.swung = false; g.cool = Math.max(g.cool, 1.2);
      if (g.hp <= 0) rout(g, gang.indexOf(g)); else { g.f?.act(may('jolt') ? 'stagger' : 'startle'); }
    };
    const shielding = (g: Thrower, v: Float) => near(h, g.shield, 5.5) || off(h.here, g.at, v.at) < 3;
    const toss = (g: Thrower, v: Float) => {
      g.stock--; g.cool = mix(2.8, 2.2, h.hard) + h.rng();
      lob(g, () => (shielding(g, v) ? h.here : v.at), () => {
        if (shielding(g, v)) {
          blocked++; splash(h.here, 1.6); sh.feel(0.3, 120);
          sh.panel.callout('Blocked!', COOL, 'Your car took the splash', true);
          strike(g);
        } else if (!v.out) {
          soaked++; splash(v.at, 2.2, 1.3);
          const d = Math.min(SOAK, MOST - dealt);
          if (d > 0) { dealt += d; h.hurt(v, d, 'Water balloon hit!'); }
          if (soaked === 4 && !v.out) h.prank(v);
        }
        if (g.stock <= 0 && !g.gone) { g.gone = true; flee(h, g.f); }
      });
    };
    const nearest = () => shown().sort((a, b) => dist(a.at, h.here) - dist(b.at, h.here))[0] as Thrower | undefined;
    const seizable = () => { const g = nearest(); return g && near(h, g.at, 13) ? g : undefined; };

    const reveal = () => {
      const hid = live().filter((g) => g.hidden);
      if (!hid.length) return;
      for (const g of hid) { g.hidden = false; pose(h, g.f, 'cheer_pump', 'cheer'); g.f?.act('cheer_jump', 1); toot(h, g.at, 1.8); }
      sh.panel.callout('More throwers!', PURPLE, 'They were hiding further down the road', true);
      sh.chat(RIVALS.short, 'Surprise! We brought friends!', -1);
    };
    const finish = () => {
      over = true;
      for (const g of live()) { g.gone = true; flee(h, g.f); }
      if (!soaked) h.done(won(1, 'Not a drop!', blocked ? `${blocked} balloons blocked` : 'Ambush broken up', 'Bone dry! The papier-mâché thanks you.'));
      else if (soaked <= 3) h.done(won(mix(0.9, 0.55, soaked / 3), 'Mostly dry', `${soaked} ${soaked === 1 ? 'splash' : 'splashes'} got through`, 'A little damp. We’ll call it a dewy finish.'));
      else h.done(lost('The floats got drenched!', `${soaked} water balloons landed`, 'My beautiful floats are now beautiful sponges.', clamp(0.3 - (soaked - 4) * 0.05)));
    };

    return {
      prepare() {
        const real = h.looks.has('waterBalloon');
        for (const [i, q] of spot.data.entries()) {
          const o = h.on(q.s), g: Thrower = { ...q, f: null, m: null!, hp: 2, stock: STOCK, cool: h.rng() * 1.5, wind: 0, aim: null, gone: false, hidden: i >= 2, shield: clearSpot(h, q.s, q.side * clamp(o.width / 2 - 1.5, 2.6, 3.6), false) };
          g.m = { at: () => (g.f && sh.stage.figs.has(g.f) ? g.f.p : g.at), r: 3, up: 1.3, weight: 1.5, label: 'Balloon thrower', live: () => !g.gone && !g.hidden && !over, hit: () => strike(g) };
          g.f = prankster(h, q.at, o.at, g.hidden ? 'kneel' : 'hands_on_hips', () => rout(g, 0));
          g.tub = prop(h, 'waterBalloons', kerb(h.roads.sites, h.path, q.s + 1.5, q.side, 2.2) ?? q.at, o.yaw);
          if (real) { g.ball = prop(h, 'waterBalloon', q.at, 0, 2); g.ball.visible = false; }
          gang.push(g);
        }
      },
      begin() {
        A.start();
        for (const g of gang) { h.cannon.target(g.m); if (!g.hidden) pose(h, g.f, 'cheer_pump', 'cheer'); }
        toot(h, spot.at);
        announce(h, 'Water balloon ambush!', name, `Pranksters with water balloons are lining the road by ${name}! Drive them off before the floats roll through.`);
      },
      tick(dt) {
        if (over) return;
        for (let i = lobs.length - 1; i >= 0; i--) {
          const l = lobs[i];
          if (l.wait > 0) {
            if (l.by.gone || !here(h, l.by.f)) { lobs.splice(i, 1); continue; }
            if ((l.wait -= dt) > 0) continue;
            launch(l);
          }
          const k = (l.t += dt / l.len), b = l.to();
          if (l.ball) {
            const a = l.hand ?? sh.s.ground(l.from, 1.8), c = sh.s.ground(b, 1.6), u = Math.min(1, k);
            l.ball.position.set(mix(a.x, c.x, u), mix(a.y, c.y, u) + Math.sin(u * Math.PI) * 3, mix(a.z, c.z, u));
            if (k >= 1) l.ball.visible = false;
          }
          if (k >= 1) { lobs.splice(i, 1); l.land(); }
        }
        if (!live().length && !lobs.length) { if ((ended += dt) > 0.6) finish(); return; }
        if (!rolling) {
          A.tick(dt);
          if ((practice -= dt) <= 0 && near(h, spot.at, 110)) {
            practice = 1.6;
            const l = shown(), g = l[Math.floor(h.rng() * l.length)];
            if (g) { const p = h.on(g.s + (h.rng() - 0.5) * 8).at; lob(g, () => p, () => splash(p, 0.1, 0.8)); }
          }
          if (!shown().length) { h.pace(1.4); lull += dt; }
          if (A.due || A.gap < 12 || lull > 8) reveal();
          if (A.due || lull > 8) { rolling = true; h.pace(0.6); sh.alarm('Balloons incoming!', 'Shield the floats or blast the throwers', 'countdown'); sh.say(MARSHAL, 'Here comes the splash zone! Get between them and the floats!'); }
          return;
        }
        t += dt;
        const line = inLine(h);
        for (const g of live()) {
          if (g.stock <= 0 || g.hidden) continue;
          if (g.aim) {
            g.wind -= dt;
            if (g.aim.out) { g.aim = null; g.swung = false; continue; }
            if (windup && !g.swung && g.wind <= windup) g.swung = swing(g, g.aim.at) || undefined;
            if (g.wind <= 0) { const v = g.aim; g.aim = null; toss(g, v); }
            continue;
          }
          if ((g.cool -= dt) > 0) continue;
          const v = line.filter((c) => Math.abs(c.s - g.s) < REACH).sort((a, b) => Math.abs(a.s - g.s) - Math.abs(b.s - g.s))[0];
          if (!v) continue;
          g.aim = v; g.wind = mix(1.3, 0.9, h.hard);
          if (here(h, g.f)) { g.f.face(v.at); g.f.act('point'); }
          sfx(h, 'timer_tick', g.at, 0.5, 1.3);
        }
        const tail = line[line.length - 1];
        if ((!tail || tail.s > last + REACH || t > 30) && !lobs.length) finish();
      },
      goal: () => (rolling ? 'Keep the water balloons off the floats' : `Break up the balloon ambush by ${name}`),
      hint() {
        if (!shown().length && live().length) return 'Too quiet… watch the kerbs further down the road';
        if (seizable() && h.cannon.ammo < 2) return '[E] tip over their bucket';
        if (rolling) return 'Blast throwers [Fire] or drive into a red ring to block';
        return h.cannon.ammo < 2 ? 'Drive up to a thrower and tip their bucket [E]' : 'Blast the throwers [Fire] before the floats arrive';
      },
      target: () => nearest()?.shield ?? (live().length ? h.on(last - 10).at : undefined),
      paint() {
        const n = nearest();
        for (const g of shown()) {
          if (g.aim) sh.beacon(g, g.shield, 4, shielding(g, g.aim) ? COOL : BAD, 'shield', false);
          else sh.beacon(g, g.at, 2.5, PURPLE, 'cross', g === n);
        }
      },
      bar: () => ({ label: 'Balloon throwers', value: gang.reduce((a, g) => a + (g.gone ? 0 : g.hp), 0) / Math.max(1, gang.length * 2), color: soaked > 2 ? BAD : PURPLE, urgent: soaked > 2, text: `${shown().length} left · ${soaked} ${soaked === 1 ? 'hit' : 'hits'}` }),
      act: () => { const g = seizable(); return g && h.age - seized > 1.2 ? { label: g.hp > 1 ? 'Grab at their bucket' : 'Tip over their bucket', run: () => { seized = h.age; splash(g.at, 0.5, 0.7); strike(g); } } : undefined; },
      crashed: (_f, o) => !!o && rolling && inLine(h).some((c) => c.v === o),
      pilot() {
        const g = nearest();
        if (!g) return live().length && !rolling ? go(h, h.on(last - 16).at, { keep: 8 }) : stay(h);
        const moment = near(h, g.at, 34) ? 'balloons' : undefined;
        if (other() || h.cannon.ammo <= 0) return { ...go(h, g.shield, { keep: 4, keys: tap(h, 'KeyE', !!seizable()) }), moment };
        const aim = h.cannon.aim, mine = gang.some((q) => q.m === aim);
        return { ...go(h, g.shield, { keep: 16, keys: mine ? h.cannon.keys() : [] }), moment };
      },
      end() { over = true; for (const g of gang) { g.ball?.removeFromParent(); if (!g.gone) { g.gone = true; flee(h, g.f); } } },
    };
  },
};
