import { paradeFights } from '../../../peaceful-missions/jobs/parade.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, ease, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { GOLD, type Result } from '../api.ts';
import { announce, clearSpot, LIMIT, Approach, batter, burst, eitherKerb, go, helper, here, inLine, lane, lost, made, near, other, pose, prop, RepairKit, sfx, sized, slide, stay, straight, tap, through, verge, won, type Hazard } from './common.ts';
import { castGender, speakOf } from '../../persona.ts';

const WHO = 'Crew chief Odalys';
const ofOdalys = (t: string) => speakOf(t, castGender({ role: 'float crew', name: WHO }));
export const salvaging = (hard: number) => mix(6, 7, hard);
export const RUSH = 15;

export const cart: Hazard<{ post: XZ; side: number }> = {
  seconds: 20,
  plan(p) {
    const q = straight(p, 36);
    if (!q) return null;
    const s = q.s + 12, k = eitherKerb(p, s + 3);
    return k && { s, data: { post: k.at, side: k.side } };
  },
  make(h, spot) {
    const sh = h.sh, { post, side } = spot.data, on = h.on(spot.s), name = spot.place.name;
    const A = new Approach(h, spot.s - 9, mix(21, 18, h.hard)), need = salvaging(h.hard), kit = new RepairKit(h);
    const real = made(h, 'cartToppled');
    const boxes: { o: THREE.Object3D; at: XZ; in: boolean }[] = [];
    let body: THREE.Object3D | undefined, f: Figure | null = null, tilt = 0, lift = 0;
    let phase: 'ask' | 'work' | 'saved' | 'shoved' | 'hit' = 'ask', work = 0, t = 0, packed = 0, result: Result | null = null, nagged = false;
    const home = verge(h, spot.s + 5, side), wait = h.on(spot.s - 12, -side * 1.2).at;
    const close = () => near(h, spot.at, 22);

    const lean = (k: number) => { if (body && !real) { body.rotation.z = tilt * k; body.position.y = sh.s.ground([body.position.x, body.position.z]).y + lift * k; } };
    const right = () => { if (!real) sh.stage.animate(0.7, (k) => lean(1 - ease(k))); };
    const scatter = (far: number) => boxes.forEach((b, i) => { if (!b.in) { b.in = true; slide(h, b.o, verge(h, spot.s + far + i * 1.4, i % 2 ? side : -side), 0.9, 2 + i, 0.8, i * 0.05); } });

    const salvage = () => {
      if (phase !== 'ask') return;
      phase = 'work';
      sh.say(WHO, 'Bless you. Stay close and keep an eye out while I heave.');
      sfx(h, 'select');
      const by = h.on(spot.s + 1.5, side * 1.8).at;
      if (here(h, f)) f.walk(() => by, 3.5, () => { f?.face(spot.at); pose(h, f, h.looks.anim('repair'), 'interact'); }, 'interact');
    };
    const shove = () => {
      if (phase !== 'ask') return;
      phase = 'shoved'; t = 0;
      sfx(h, 'impact_wood', spot.at, 1); sfx(h, 'wood_break', spot.at, 0.6); sh.feel(0.5, 180);
      burst(h, 'dust', spot.at, 0.6, 16, 1.2); burst(h, 'confetti', spot.at, 1, 120, 1.6);
      slide(h, body, verge(h, spot.s + 8, side), 1, 2.4, 0.7);
      scatter(6);
      f?.act('gasp');
      sh.say(WHO, 'Into the gutter?! My beautiful, alphabetized cart!');
      result = won(0.7, 'Cart dumped!', `+${RUSH} s on schedule · supplies lost`, paradeFights() ? 'Fast. Crunchy. We’ll invoice the Kazoo Collective.' : 'Fast. Crunchy. Odalys will forgive us. Eventually.', { rush: RUSH, spirit: 0.02, tags: ['road-rushed'] });
    };
    const saved = () => {
      phase = 'saved'; t = 0;
      right(); sfx(h, 'impact_wood', spot.at, 0.6);
      const o = body;
      sh.later(0.75, () => slide(h, o, home, 2.2, 0, 0));
      if (here(h, f)) f.walk(() => post, 2.2, () => f?.face(h.here), 'cheer');
      if (!paradeFights()) { A.release(); result = won(1, 'Supply cart saved!', 'Every box back aboard', 'Every last roll of tape! Odalys is crying glitter.', { tags: ['road-tidy'] }); return; }
      h.cannon.refill();
      A.release();
      sh.cheerUp('Supplies saved!', 'Confetti refilled · grab the repair kit');
      kit.lay(clearSpot(h, spot.s + 22, -side * lane(on.width)), spot.at);
      result = won(1, 'Supply cart saved!', 'Confetti refilled', 'Every last roll of tape! Odalys is crying glitter.', { tags: ['road-tidy'] });
    };

    return {
      prepare() {
        body = prop(h, 'cartToppled', spot.at, on.yaw + 0.9);
        if (!real) {
          body.rotation.order = 'YXZ';
          sized(h, body, (v) => { tilt = 1.35 * side; lift = Math.min(v.x, 1.4) / 2; lean(1); });
        }
        for (let i = 0; i < 5; i++) {
          const at = local(spot.at, on.yaw, -3.5 + i * 1.5, (i % 2 ? 1 : -1) * (1.3 + (i % 3) * 0.4));
          boxes.push({ o: prop(h, 'supplies', at, i * 1.7), at, in: false });
        }
        f = helper(h, post, spot.at, 'hands_on_hips', WHO);
      },
      begin() {
        A.start();
        f?.act('wave');
        announce(h, 'Supply cart toppled!', name, `Our supply cart flipped by ${name}! Save the load, or tell Odalys to dump it and keep moving.`);
      },
      tick(dt) {
        t += dt;
        if (phase === 'ask' || phase === 'work') {
          A.tick(dt);
          if (phase === 'work') {
            if (close()) work = clamp(work + dt / need);
            const due = Math.floor(work * boxes.length + 1e-6);
            while (packed < due) {
              const b = boxes[packed++]; b.in = true;
              const o = b.o, a = o.position.clone(), c = sh.s.ground(spot.at, 0.6);
              sh.stage.animate(0.6, (k) => { const u = ease(k); o.position.set(mix(a.x, c.x, u), mix(a.y, c.y, u) + Math.sin(u * Math.PI), mix(a.z, c.z, u)); o.scale.setScalar(Math.max(0.01, 1 - u * u)); }, () => o.removeFromParent());
              sfx(h, 'drop', spot.at, 0.6);
            }
            if (!nagged && A.left < need * (1 - work)) { nagged = true; sh.chat(WHO, 'Cutting it close! The floats are right there!', -1); }
            if (work >= 1) { saved(); return; }
          }
          if (A.due && inLine(h).length) {
            if (!paradeFights()) {
              phase = 'hit'; t = 0; slide(h, body, verge(h, spot.s + 6, side), 1.2, 0, 0.4); scatter(4);
              if (here(h, f)) f.walk(() => post, 3, undefined, 'idle');
              result = { ...lost('The cart was left behind', 'Odalys will fetch it later', 'We’ll come back for those supplies.'), tags: [] };
              return;
            }
            phase = 'hit'; t = 0;
            sfx(h, 'crash_light', spot.at, 0.8); sfx(h, 'wood_break', spot.at, 0.7);
            burst(h, 'dust', spot.at, 0.8, 18, 1.4);
            batter(h, [0.15, 0.08], 'Crunched into the supply cart!');
            slide(h, body, verge(h, spot.s + 6, side), 1, 1.8, 0.4); scatter(4);
            if (here(h, f)) f.walk(() => post, 4, undefined, 'cower');
            result = { ...lost('The float hit our own cart', 'Supplies everywhere', 'Taken out by our own glitter reserves. Humbling.'), tags: [] };
          }
          return;
        }
        if (!result) return;
        if (phase === 'saved') {
          if (!paradeFights()) { if (t > 1) h.done(result); }
          else if (kit.got || ((t > 9 || h.age > LIMIT - 3 || !near(h, kit.at ?? spot.at, 80)) && kit.stow(dt))) h.done(kit.add(kit.got ? { ...result, note: 'Confetti refilled · repair kit collected' } : result));
        } else if (t > 1.1) h.done(result);
      },
      goal: () => (phase === 'saved' ? (paradeFights() ? 'Grab the repair kit, or drive on' : 'Lead the parade on') : phase === 'work' ? (paradeFights() ? ofOdalys('Guard Odalys while {she} saves the supplies') : ofOdalys('Stay with Odalys while {she} saves the supplies')) : `Deal with the toppled cart by ${name}`),
      hint() {
        switch (phase) {
          case 'ask': return close() ? `[E] save supplies${paradeFights() ? ' and a repair kit' : ''} · [H] dump it to gain time` : 'Save the supplies, or dump the cart to gain time';
          case 'work': return close() ? 'Stay close while Odalys packs up' : 'Get back to the cart!';
          case 'saved': return paradeFights() ? 'Optional: drive over the repair kit to mend a float' : '';
          case 'shoved': case 'hit': return '';
          default: { const never: never = phase; return never; }
        }
      },
      target: () => (phase === 'saved' ? (kit.open ? kit.at : undefined) : phase === 'ask' || phase === 'work' ? spot.at : undefined),
      paint() {
        kit.paint();
        if (phase === 'ask') sh.beacon(spot, spot.at, 5, GOLD, 'delivery', true);
        else if (phase === 'work') sh.beacon(spot, spot.at, 8, close() ? GOOD : WARN, 'wrench', true);
      },
      bar() {
        if (phase === 'work') return { label: 'Salvaging', value: work, color: GOOD, text: `Floats ${Math.round(A.gap)} m off`, urgent: A.gap < 30 };
        return phase === 'ask' ? A.bar('Toppled cart') : undefined;
      },
      act: () => (phase === 'ask' && close() ? { label: 'Help salvage the supplies', run: salvage } : undefined),
      honk() { if (phase !== 'ask' || !near(h, spot.at, 35)) return false; shove(); return true; },
      crashed: (_f, o) => !o && near(h, spot.at, 12),
      pilot() {
        const moment = near(h, spot.at, 22) ? 'cart' : undefined;
        if (phase === 'ask') {
          if (other()) return { ...go(h, wait, { keep: 5, keys: tap(h, 'KeyH', near(h, spot.at, 33)) }), moment };
          return { ...go(h, wait, { keep: 5, keys: tap(h, 'KeyE', close()) }), moment };
        }
        if (phase === 'work') return close() ? stay(h) : go(h, wait, { keep: 5 });
        if (phase === 'saved' && kit.open) return through(h, [{ s: spot.s + 22, at: kit.at! }], 12);
        return stay(h);
      },
      end() {
        if (phase === 'ask' || phase === 'work') { slide(h, body, home, 1); scatter(3); if (here(h, f)) f.walk(() => post, 3); }
      },
    };
  },
};
