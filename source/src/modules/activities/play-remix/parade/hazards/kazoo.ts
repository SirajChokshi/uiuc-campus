import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { COOL } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { MARSHAL, RIVALS, type Mark } from '../api.ts';
import { announce, Approach, batter, brisk, burst, eitherKerb, flee, go, here, inLine, lost, made, near, other, pose, prankster, prop, PURPLE, sfx, slide, stay, straight, tap, toot, vanish, verge, won, type Hazard } from './common.ts';

export const kazooShots = (hard: number) => Math.round(mix(5, 6, hard));
export const pumping = (hard: number) => mix(0.25, 0.35, hard);

export const kazoo: Hazard<{ post: XZ; side: number }> = {
  seconds: 16,
  plan(p) {
    const q = straight(p, 30);
    if (!q) return null;
    const s = q.s + 15, k = eitherKerb(p, s - 6);
    return k && { s, data: { post: k.at, side: k.side } };
  },
  make(h, spot) {
    const sh = h.sh, { post, side } = spot.data, on = h.on(spot.s), name = spot.place.name;
    const real = made(h, 'kazoo'), what = real ? 'kazoo' : 'balloon wall', What = real ? 'Kazoo' : 'Balloon wall';
    const full = kazooShots(h.hard), A = new Approach(h, spot.s - 9, mix(17, 14, h.hard));
    const by = h.on(spot.s - 10, -side * 1.5).at;
    let air = full, shown = 1, size = 1.5, wobble = 0, honk = 2, t = 0;
    let body: THREE.Object3D | undefined, flat: THREE.Object3D | undefined, pump: THREE.Object3D | undefined, f: Figure | null = null;
    let pumps = true, unplugged = false, over: '' | 'flat' | 'burst' = '', warned = false, told = false;

    const scare = (line: string) => {
      if (!pumps || over) return;
      pumps = false; flee(h, f);
      sh.panel.callout('Pump abandoned!', COOL, real ? 'The kazoo can’t refill now' : 'No more balloons coming', true);
      sh.chat(RIVALS.short, line, -1);
    };
    const vent = (n: number) => {
      air = Math.max(0, air - n); wobble = 1;
      toot(h, spot.at, mix(2, 0.9, air / full));
      burst(h, 'steam', spot.at, real ? 1 + 1.5 * (air / full) : 1 + 2 * (air / full), 10, 1.2, '#e6d8ff');
      if (air <= 0.01) deflate();
      else if (pumps && !told && air < full - 1.5) { told = true; pumper.weight = 2.5; sh.say(MARSHAL, 'That prankster keeps pumping it back up! Blast them or honk them off.'); }
    };
    const deflate = () => {
      if (over) return;
      over = 'flat'; t = 0; air = 0;
      if (pumps) { pumps = false; flee(h, f); }
      toot(h, spot.at, 0.6); h.sfx(real ? 'deflate' : 'pop', 0.9, spot.at);
      burst(h, 'confetti', spot.at, 2.5, 120, 1.8, RIVALS.shirt);
      settle(1);
    };
    const settle = (secs: number) => {
      const rest = verge(h, spot.s + 2, side), o = body;
      if (!o) return;
      const a = o.scale.clone();
      sh.stage.animate(secs, (k) => o.scale.set(a.x * (1 + 0.15 * k), mix(a.y, (flat ? 0.3 : 0.08) * size, k), a.z * (1 + 0.15 * k)), () => {
        if (flat) { flat.visible = true; o.removeFromParent(); slide(h, flat, rest, 1.2, 1.2, 0.05); }
        else if (real) slide(h, o, rest, 1.2, 0.6, 0.05);
        else vanish(h, o, 0.2);
      });
    };
    const crash = () => {
      over = 'burst'; t = 0;
      const lead = h.lead, k = clamp(air / full, 0.4, 1);
      toot(h, spot.at, 0.5); sfx(h, 'backfire', spot.at, 0.8, 0.8); sh.feel(0.5, 200);
      burst(h, 'confetti', spot.at, 3, 160, 2.2, RIVALS.shirt);
      batter(h, [0.15 * k, 0.08 * k], real ? 'Kazoo collision!' : 'Tangled in balloons!');
      if (!lead.out && k > 0.6) h.prank(lead);
      pose(h, f, 'laugh', 'cheer');
      settle(0.4);
    };

    const target: Mark = { at: () => spot.at, r: 4.5, up: real ? 1.5 : 2.2, weight: 1.5, label: real ? 'Giant kazoo' : 'Balloon wall', live: () => !over, hit: () => { if (!over) vent(1); } };
    const pumper: Mark = {
      at: () => (f && sh.stage.figs.has(f) ? f.p : post), r: 3, up: 1.3, weight: 0.5, label: 'Pumper', live: () => pumps && !over,
      hit: () => { scare('Confetti in the intake! I’m out!'); },
    };
    const canPlug = () => !over && !unplugged && near(h, spot.at, 16);
    const canScare = () => pumps && !over && near(h, post, 32);

    return {
      prepare() {
        const [w, , l] = h.looks.size('kazoo') ?? [5, 2, 4], yaw = on.yaw + Math.PI + (l > w ? Math.PI / 2 : 0);
        size = real ? clamp(clamp(on.width * 0.8, 6.5, 9) / Math.max(0.5, w, l), 0.5, 4) : 1;
        body = prop(h, 'kazoo', spot.at, yaw, size);
        if (h.looks.has('kazooFlat')) { flat = prop(h, 'kazooFlat', spot.at, yaw, size); flat.visible = false; }
        pump = prop(h, 'barrel', verge(h, spot.s - 4.5, side), on.yaw);
        f = prankster(h, post, spot.at, h.looks.anim('prank'), () => scare('Okay! Hands off the pump!'));
      },
      begin() {
        A.start();
        h.cannon.target(target); h.cannon.target(pumper);
        toot(h, spot.at, 0.7);
        if (real) announce(h, 'Giant kazoo ahead!', name, `They blew up a giant kazoo by ${name}! Let the air out before the floats get there.`);
        else announce(h, 'Balloon wall ahead!', name, `The kazoos walled off the road by ${name} with balloons! Pop them before the floats get there.`);
      },
      tick(dt) {
        t += dt;
        if (over) {
          if (t > (over === 'flat' ? 1.3 : 1)) {
            if (over === 'flat') h.done(won(brisk(h.age, 12), real ? 'Kazoo deflated!' : 'Balloons popped!', unplugged ? (real ? 'Pulled the plug by hand' : 'Cut the strings') : real ? 'Not a toot left in it' : 'Pop, pop, pop', real ? 'Flat as a pancake. And finally in tune.' : 'That’s how you burst their bubble.'));
            else h.done(lost(`The float hit the ${what}`, real ? 'That was the loudest note all day' : 'Tangled in a hundred strings', real ? 'We have been kazooed. In public.' : 'We’re wearing their balloons now. Humiliating.', air < full / 2 ? 0.25 : 0.1));
          }
          return;
        }
        A.tick(dt);
        if (pumps && f && !sh.stage.figs.has(f)) pumps = false;
        if (pumps && air < full) air = Math.min(full, air + pumping(h.hard) * dt);
        if (unplugged) { air = Math.max(0, air - (full / 6) * dt); if (air <= 0.01) { deflate(); return; } }
        if ((honk -= dt) <= 0) { honk = 3.5; if (near(h, spot.at, 120)) toot(h, spot.at, 0.7 + 0.2 * h.rng()); if (pumps && here(h, f)) f.act('cheer_jump', 0.8); }
        if (!warned && A.gap < 45) { warned = true; sh.alarm(`The floats are nearly at the ${what}!`, '', 'countdown'); }
        wobble = Math.max(0, wobble - dt * 3);
        shown += (air / full - shown) * Math.min(1, dt * 6);
        if (body) {
          const w = Math.sin(h.age * 28) * 0.06 * wobble, breathe = Math.sin(h.age * 3) * 0.02;
          const x = size * mix(0.7, 1, shown) * (1 + w + breathe);
          body.scale.set(x, size * mix(0.35, 1, shown) * (1 - w + breathe), x);
        }
        if (A.due && inLine(h).length) crash();
      },
      goal: () => (real ? `Deflate the giant kazoo by ${name}` : `Pop the balloon wall by ${name}`),
      hint() {
        if (over) return '';
        if (unplugged) return `${real ? 'The plug is out' : 'Strings cut'} · blast it to finish faster`;
        if (canPlug()) return real ? '[Fire] deflate it · [E] pull the plug to save confetti' : '[Fire] pop them · [E] cut the strings to save confetti';
        if (canScare()) return `[Fire] ${real ? 'deflate the kazoo' : 'pop the balloons'} · [H] scare off the pumper`;
        return h.cannon.ammo < Math.ceil(air) ? `Low on confetti · drive up and ${real ? 'pull the plug' : 'cut the strings'} [E]` : `Blast the ${what} [Fire] before the floats arrive`;
      },
      target: () => (over ? undefined : spot.at),
      paint() {
        if (over) return;
        sh.beacon(spot, spot.at, 5, PURPLE, 'music', true);
        if (pumps) sh.cue(pumper, pumper.at(), PURPLE, 'cross');
      },
      bar: () => (over ? undefined : { ...A.bar(real ? 'Kazoo air' : What, `${Math.ceil(air)} ${Math.ceil(air) === 1 ? 'shot' : 'shots'} · floats ${Math.round(A.gap)} m`), value: air / full }),
      act: () => (canPlug() ? { label: real ? 'Pull the kazoo’s plug' : 'Cut the strings', run: () => { unplugged = true; scare('Hey! That’s the emergency plug!'); h.sfx(real ? 'deflate' : 'pop', 0.8, spot.at); sh.panel.callout(real ? 'Plug pulled!' : 'Strings cut!', COOL, real ? 'Air is rushing out' : 'The wall is coming apart', true); } } : undefined),
      honk() { if (!canScare()) return false; scare('Rude! I bruise easily, you know!'); return true; },
      crashed: (_f, o) => !o && near(h, spot.at, 10),
      pilot() {
        if (over) return stay(h);
        const moment = near(h, spot.at, 34) ? 'kazoo' : undefined;
        if (other() || h.cannon.ammo <= 0) return unplugged ? stay(h) : { ...go(h, by, { keep: 5, keys: tap(h, 'KeyE', canPlug()) }), moment };
        return { ...go(h, spot.at, { keep: 22, keys: h.cannon.keys(pumps && h.cannon.aim === pumper ? pumper : target) }), moment };
      },
      end() { if (!over && body) { over = 'flat'; settle(0.6); } },
    };
  },
};
