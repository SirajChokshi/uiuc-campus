import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist, Path } from '../../../graph.ts';
import { BAD, GOOD } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { MARSHAL, RIVALS, type Float, type Rail } from '../api.ts';
import { kerbSpots, onRoute, smooth } from '../route.ts';
import { across, announce, clearSpot, Approach, batter, brisk, burst, cap, flee, go, kerb, loose, lost, made, near, other, pose, prankster, prop, PURPLE, sfx, slide, stay, tap, through, toot, verge, won, type Hazard } from './common.ts';

interface Plan { way: Path; post: XZ; side: number }
interface Sign { s: number; at: XZ; side: number; o?: THREE.Object3D; hp: number; read?: boolean }
const TRAP = 50;
export const SIGNS = 3;

export const detour: Hazard<Plan> = {
  seconds: 20,
  plan(p) {
    const k0 = p.rng();
    for (let i = 0; i < 5; i++) {
      const way = p.branch(mix(p.from, p.to, (k0 + i * 0.4) % 1), 140);
      if (!way || way.length < 90) continue;
      const j = p.path.project(way.points[0].at).s + 12;
      if (j < Math.max(170, p.from - 50) || j > p.to + 50 || j > p.path.length - 150) continue;
      if (p.path.project(way.sample(TRAP).at).d < 20) continue;
      const side = across(p.on(j), way.sample(35).at) >= 0 ? 1 : -1;
      const post = kerb(p.roads.sites, p.path, j - 14, side) ?? kerb(p.roads.sites, p.path, j - 14, -side) ?? p.kerb(j - 20, 1)[0];
      if (post && !p.taken.some((q) => dist(q, p.on(j).at) < 40)) return { s: j, data: { way, post, side } };
    }
    return null;
  },
  make(h, spot) {
    const sh = h.sh, { way, post, side } = spot.data, j = spot.s, name = spot.place.name, on = h.on(j);
    const A = new Approach(h, j - 14, mix(22, 19, h.hard)), n = SIGNS, big = made(h, 'detour') ? 1 : 1.2;
    const edge = (s: number) => clamp(h.on(s).width / 2 - 2, 2.6, 3);
    const mainS = j - 12, mainAt = h.on(mainS, side * edge(mainS)).at;
    const trap = onRoute(way, TRAP), turn = side > 0 ? 'right' : 'left';
    const list: Sign[] = [], fake: XZ[] = [], truth: XZ[] = [];
    for (let u = 4; u <= TRAP; u += 5) fake.push(way.sample(u).at);
    for (let u = j - 10; u <= j + 45; u += 5) truth.push(h.on(u).at);
    let main: THREE.Object3D | undefined, f: Figure | null = null, gang: (Figure | null)[] = [];
    let phase: 'open' | 'flip' | 'astray' | 'over' = 'open', flip = 0, t = 0, honk = 1, stray: Float | null = null, rail: Rail | null = null, after: (() => void) | null = null;

    const up = () => list.filter((q) => q.hp > 0 && !q.read), read = () => list.filter((q) => q.read).length;
    const finish = (fn: () => void, wait = 1) => { phase = 'over'; t = -wait; after = fn; };
    const topple = (o: THREE.Object3D | undefined, s: number, sd: number) => {
      if (!o) return;
      sh.stage.animate(0.4, (k) => { o.rotation.x = 1.4 * k; });
      slide(h, o, verge(h, s + 5, sd), 0.9, 1, 0.6);
    };
    const fell = (q: Sign) => {
      if (q.hp <= 0) return;
      const first = up().length + read() === n;
      q.hp = 0; topple(q.o, q.s, q.side);
      sfx(h, 'impact_plastic', q.at, 0.9); burst(h, 'confetti', q.at, 1, 50, 1.2, RIVALS.shirt); sh.feel(0.25, 100);
      if (first) sh.chat(RIVALS.short, 'Hey! I spelled “detour” four different ways for that!', -1);
      if (up().length) sh.panel.callout('Fake sign down!', GOOD, `${up().length} to go`, true);
    };
    const canFlip = () => phase === 'open' && read() < 2 && near(h, mainAt, 20);
    const canCall = () => phase === 'astray' && !!stray && t > 3 && near(h, stray.at, 16);
    const callBack = () => {
      if (phase !== 'astray' || !stray) return;
      const s = stray;
      h.rejoin(s); h.cheer(s); sfx(h, 'whistle', s.at, 0.8);
      finish(() => h.done(won(0.6, 'Float called back!', `${cap(s.name)} nearly fell for it`, 'Nice save. That sign had very confident handwriting.')));
    };
    const sprung = (v: Float | null) => {
      const at = v?.at ?? h.lead.at;
      burst(h, 'confetti', at, 3, 160, 2, RIVALS.shirt); toot(h, at, 1.2);
      if (v) { if (!v.out) { h.hurt(v, 0.15, 'Lured into a trap!'); if (!v.out) h.prank(v); } h.rejoin(v); }
      else batter(h, [0.15], 'Fooled by the fake detour!');
      for (const q of gang) pose(h, q, 'laugh', 'cheer');
      finish(() => h.done(lost('The float took the fake detour', 'Straight into a Kazoo trap', '“Official Paraid Root.” And we believed it.')));
    };
    const next = () => { const l = up(); return l.find((q) => q.s > h.pos - 2) ?? l[0]; };

    return {
      prepare() {
        const stand = (s: number, at: XZ, k: number) => { const o = prop(h, 'detour', at, h.on(s).yaw + Math.PI, k); o.rotation.order = 'YXZ'; return o; };
        for (let i = 0; i < n; i++) {
          const s = j - 24 - (n - 1 - i) * 22, sd = (n - 1 - i) % 2 ? side : -side, at = clearSpot(h, s, sd * edge(s));
          const q: Sign = { s, at, side: across(h.on(s), at) >= 0 ? 1 : -1, o: stand(s, at, big), hp: 1 };
          list.push(q);
        }
        main = stand(mainS, mainAt, big * 1.25);
        f = prankster(h, post, on.at, h.looks.anim('waveFlag'), () => sh.chat(RIVALS.short, 'I have a permit! It’s drawn in crayon!', 2));
        const spots = kerbSpots(h.roads.sites, way, TRAP, 4);
        gang = spots.slice(0, 2).map((p) => prankster(h, p, trap.at, h.looks.anim('kazoo')));
        if (spots[2]) loose(h, 'barrier', spots[2], trap.yaw, 'barricade');
        if (spots[3]) prop(h, 'balloons', spots[3], 0, 1.2);
      },
      begin() {
        A.start(); f?.act('point'); toot(h, post);
        announce(h, 'Fake detour ahead!', name, `Fake detour signs before ${name}! Knock them down or the floats will turn ${turn} into a trap.`);
      },
      tick(dt) {
        t += dt;
        if (phase === 'over') { if (t >= 0 && after) { const a = after; after = null; a(); } return; }
        if (phase === 'astray') {
          if (!stray || !rail || stray.out) { sprung(null); return; }
          if (rail.path.project(trap.at).s - rail.s < 4 || rail.done || t > 13) sprung(stray);
          return;
        }
        A.tick(dt);
        if ((honk -= dt) <= 0) { honk = 4; if (near(h, post, 90)) { toot(h, post); f?.act('point'); } }
        if (phase === 'flip') {
          if (near(h, mainAt, 24)) flip = clamp(flip + dt / mix(4, 5.5, h.hard));
          if (main) main.rotation.y = h.on(mainS).yaw + Math.PI + flip * Math.PI;
          if (flip >= 1) {
            for (const q of up()) { q.hp = 0; topple(q.o, q.s, q.side); }
            slide(h, main, verge(h, mainS, side), 1); flee(h, f);
            h.shift(0.15); sfx(h, 'checkpoint', mainAt);
            finish(() => h.done(won(1, 'Tables turned!', 'The rivals will follow their own fake signs', 'Now their signs point them at the library. Diabolical.', { spirit: 0.16, pay: 0.07, tags: ['pranks-foiled', 'detour-flipped'] })));
            return;
          }
        } else {
          const nose = local(h.here, sh.ride.yaw, 1.2);
          if (Math.abs(sh.ride.speed) > 2) for (const q of up()) if (dist(q.at, nose) < 2.4 || dist(q.at, h.here) < 2.3) fell(q);
          for (const q of up()) if (h.lead.s > q.s - 5) {
            q.read = true; topple(q.o, q.s, q.side); toot(h, q.at, 1.1);
            if (read() === 1) sh.panel.callout('The floats believed a sign!', BAD, 'One more and they’ll turn', true);
          }
          if (!up().length && !read()) {
            topple(main, mainS, side); flee(h, f); h.cheer();
            finish(() => h.done(won(brisk(h.age, 14, 0.8), 'Fake detour flattened!', 'The floats keep to the real route', 'No more fake arrows on my parade!')), 0.8);
            return;
          }
        }
        if (!A.due && (phase === 'flip' || (up().length && read() < 2))) return;
        const left = up().length + read();
        for (const q of up()) { q.hp = 0; topple(q.o, q.s, q.side); }
        topple(main, mainS, side);
        if (left === 1 && phase === 'open') {
          batter(h, [0.06], 'Swerved at the last sign!');
          finish(() => h.done(won(0.65, 'Nearly fooled', 'One sign left standing', 'We wobbled at the corner, but we’re through.')));
          return;
        }
        const lead = h.lead;
        const head = kit.trim(h.path, Math.max(0, lead.s - 2), Math.max(lead.s + 1, j - 12));
        const pts = [...head.points, ...way.points.filter((q) => h.path.project(q.at).s > j - 10 || h.path.project(q.at).d > 6)];
        rail = h.borrow(lead, smooth(new Path(pts.filter((q, i) => !i || dist(q.at, pts[i - 1].at) > 1)), 1));
        if (!rail) { sprung(null); return; }
        stray = lead; rail.cruise = 8; rail.yields = false; phase = 'astray'; t = 0;
        h.pace(0.4); h.hold(j - 16);
        pose(h, f, 'laugh', 'cheer');
        sh.alarm('Wrong turn!', `Catch ${lead.name} and call it back`, 'buzzer');
        sh.say(MARSHAL, `${cap(lead.name)} fell for the signs! Catch up and honk it back!`);
      },
      goal() {
        if (phase === 'over') return `Get the floats past ${name}`;
        if (phase === 'astray') return `Call ${stray!.name} back from the fake detour`;
        if (phase === 'flip') return 'Turn the big sign against the rivals';
        return `Knock down the fake detour signs by ${name}`;
      },
      hint() {
        if (phase === 'astray') return canCall() ? 'Honk [H] or press [E] to call the float back' : 'Catch the float before it reaches the trap';
        if (phase === 'flip') return near(h, mainAt, 24) ? 'Stay by the big sign while it turns' : 'Get back to the big sign!';
        if (phase === 'over') return '';
        return canFlip() ? '[E] turn all their signs against them for a bonus' : 'Ram the fake signs, or drive to the big sign to turn them all';
      },
      target: () => (phase === 'astray' ? stray!.at : phase === 'over' ? undefined : phase === 'flip' ? mainAt : next()?.at),
      paint(fx) {
        if (phase === 'over') return;
        if (phase === 'astray') { sh.beacon(spot, stray!.at, 6, BAD, 'shield', true); sh.beacon(trap, trap.at, 5, PURPLE, 'cross', false); return; }
        fx.guide(fake, PURPLE, 2.2); fx.guide(truth, GOOD, 2.2);
        if (phase === 'flip') { sh.beacon(spot, mainAt, 6, GOOD, 'compass', true); return; }
        const m = next();
        for (const q of up()) sh.beacon(q, q.at, 2.6, PURPLE, 'cross', q === m);
        sh.cue(spot, mainAt, GOOD, 'compass');
      },
      bar() {
        if (phase === 'flip') return { label: 'Turning the sign', value: flip, color: GOOD, text: `Floats ${Math.round(A.gap)} m off`, urgent: A.gap < 30 };
        if (phase === 'astray' && rail) { const k = clamp(1 - (rail.path.project(trap.at).s - rail.s) / TRAP); return { label: 'Heading for the trap', value: k, color: BAD, urgent: k > 0.6 }; }
        return phase === 'open' ? A.bar('Fake signs', `${up().length} left${read() ? ` · ${read()} believed` : ''} · floats ${Math.round(A.gap)} m`) : undefined;
      },
      act() {
        if (canCall()) return { label: 'Call the float back', run: callBack };
        if (canFlip()) return { label: 'Turn their signs against them', run: () => { phase = 'flip'; sfx(h, 'select'); sh.say(RIVALS.short, 'Excuse me, that arrow is load-bearing!'); } };
        return undefined;
      },
      honk() { if (!canCall()) return false; callBack(); return true; },
      crashed: (_f, o) => (o ? o === stray?.v : h.pos > j - 90 && h.pos < j + 5),
      pilot() {
        const m = next(), moment = m && near(h, m.at, 30) ? 'detour' : undefined;
        if (phase === 'over' || phase === 'flip') return stay(h);
        if (phase === 'astray') return go(h, stray!.at, { keep: 10, cruise: 20, keys: tap(h, 'KeyH', canCall()) });
        if (other()) return { ...go(h, h.on(mainS - 8).at, { keep: 5, keys: tap(h, 'KeyE', canFlip()) }), moment };
        const ahead = up().filter((q) => q.s > h.pos - 2);
        return m ? { ...through(h, ahead.length ? ahead : [m], 10), moment } : stay(h);
      },
      end() { if (phase === 'open' || phase === 'flip') { for (const q of up()) { q.hp = 0; topple(q.o, q.s, q.side); } topple(main, mainS, side); } },
    };
  },
};
