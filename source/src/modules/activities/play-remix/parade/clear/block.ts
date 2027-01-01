import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { COOL, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { kind, MARSHAL, type Place, type Rail } from '../api.ts';
import { announce, board, choose, driveOff, type Fit, friendly, go, hasty, look, loose, other, pavement, quick, recastTale, send, sideOf, slide, spotAt, stand, stay, stretch, tap, timely, within } from './kit.ts';
import { groupOf, seatDriver } from '../../persona.ts';

interface Tale extends Fit {
  car: VehicleKind; color: string; what: string; who: string; shirt: string; pose: Anim; load: string; loadIs: string;
  call(p: Place): string; found: string; rushed: string; thanks: string;
}
export const BLOCKS: Record<string, Tale> = {
  van: {
    fits: ['food', 'shops', 'street'], car: 'van', color: '#f2f2ee', what: 'delivery van', who: 'Gus', shirt: '#8a5a2b', pose: 'phone_call', load: 'supplies', loadIs: 'box',
    call: (p) => `A delivery van’s double-parked by ${p.name}. Find Gus, the driver!`,
    found: 'Was I blocking a parade? I thought that was my ringtone.', rushed: 'Okay, okay! The boxes can fend for themselves!', thanks: 'Thanks for asking nicely. I’ll take the long way.',
  },
  moving: {
    fits: ['dorm', 'greek'], car: 'truck', color: '#e8a33a', what: 'moving truck', who: 'Priya', shirt: '#3fb37f', pose: 'hands_on_hips', load: 'chair', loadIs: 'chair',
    call: (p) => `Someone’s moving in outside ${p.name} and left the truck in the road. Fetch Priya!`,
    found: 'Sorry! I was arguing with a futon. The futon won.', rushed: 'Fine! Keep the chair! It was my roommate’s!', thanks: 'You saved me from that futon. Bless you.',
  },
  crew: {
    fits: ['engineering', 'class', 'library', 'arts', 'sports', 'quad'], car: 'pickup', color: '#f26a1b', what: 'grounds truck', who: 'Walt', shirt: '#c8e03a', pose: 'drink', load: 'supplies', loadIs: 'crate',
    call: (p) => `The grounds truck is sitting in our lane by ${p.name}. Walt must be on break nearby.`,
    found: 'Parade’s today? I just raked for it.', rushed: 'Alright! Leave the crates, they’re decorative now!', thanks: 'Appreciate the courtesy. Enjoy the lawn. From the road.',
  },
};

interface Plan { post: XZ; side: number }

export const block = kind<Plan>({
  id: 'block', variants: Object.keys(BLOCKS), lead: 110, weight: 1.2, pairs: false, shares: true,
  plan(p) {
    const q = stretch(p, 32, 16);
    if (!q) return null;
    const place = p.place(q.at), v = choose(p, BLOCKS, place.kind), sites = p.roads.sites;
    const far = mix(28, 40, p.hard);
    for (const side of [sideOf(q, place.at), -sideOf(q, place.at)]) for (const d of [far, far * 0.8, -far * 0.8]) {
      const post = pavement(sites, p.path, q.s + d, side);
      if (post && pavement(sites, p.path, q.s, side)) return spotAt(p, q, v, 20 + Math.abs(d) / 4, { post, side });
    }
    const post = p.kerb(q.s + 30, 1)[0] ?? p.kerb(q.s, 1)[0];
    return post ? spotAt(p, q, v, 20, { post, side: sideOf(q, post) }) : null;
  },
  make(h, spot) {
    const moving = spot.variant === 'moving', role = moving ? 'resident' : 'delivery driver', group = moving ? groupOf(spot.place?.name, false) : null;
    const T = recastTale(BLOCKS[spot.variant], role, group), { post, side } = spot.data, sh = h.sh;
    let r: Rail | null = null, f: Figure | null = null;
    const load: THREE.Object3D[] = [];
    let phase: 'find' | 'pack' | 'back' | 'go' = 'find', rushed = false, packed = 0, t = 0, wait = 0, arrived = false;
    const need = Math.round(mix(2, 4, h.hard));
    const kerb = pavement(sh.s.sites, h.path, spot.s + 3, side, 1.4) ?? h.on(spot.s + 3, side * (h.on(spot.s).width / 2 + 1.5)).at;
    const present = () => !!f && sh.stage.figs.has(f);
    const near = () => within(h, present() ? f!.p : post, 16);
    const byVan = () => within(h, spot.at, 40);
    const stopBy = h.on(h.path.project(post).s, side * 1.5).at;

    const leave = () => {
      if (phase === 'go') return;
      phase = 'go'; t = 0;
      if (r) driveOff(h, r, spot.s);
      sh.sound('horn_double', 0.5);
    };
    const home = () => { phase = 'back'; if (r) board(h, f, r.v, leave, rushed ? 5.2 : 5); else leave(); };
    const stow = () => {
      const o = load[packed];
      if (o) slide(h, o, h.on(spot.s + 4 + packed * 1.3, side * (h.on(spot.s).width / 2 + 1.2)).at, 1.1);
      packed++;
      sh.sound('drop', 0.6);
    };
    const fetch = () => {
      if (phase !== 'find') return;
      phase = 'pack'; t = 0;
      sh.say(T.who, T.found); sh.sound('select', 0.7);
      f?.act('apologize');
      const w = h.on(spot.s).width;
      send(h, f, () => h.on(spot.s - 4, side * Math.min(2.2, w / 2 - 1)).at, 5, () => { if (phase === 'pack') { arrived = true; f?.play('interact', 'idle'); } });
    };
    const rush = () => {
      rushed = true;
      sh.say(T.who, T.rushed); f?.act('startle');
      load.forEach((o, i) => slide(h, o, h.on(spot.s - 3 + i * 1.6, side * 2.6).at, 0.9, i * 0.15, 1));
      home();
    };

    return {
      prepare() {
        r = h.rail(T.car, kit.trim(h.path, spot.s, Math.min(h.path.length, spot.s + 220)), 0, { color: T.color });
        if (!r) return;
        r.v.indicator = 'hazard'; r.v.unoccupied = true;
        const back = r.v.size.z / 2 + 1.2;
        for (let i = 0; i < need; i++) load.push(loose(h, T.load, h.on(spot.s - back - (i >> 1) * 1.4, (i & 1 ? 0.7 : -0.7)).at, i * 0.8, T.loadIs, { kind: 'exempt' }));
        const who = look(h, T.shirt, 'staff', T.who, role, group);
        seatDriver(sh.S.characters, r.v, who);
        f = stand(h, post, spot.at, who, T.pose, friendly(h, T.who));
      },
      begin() { h.hold(spot.s - 26); announce(h, 'Road blocked!', spot.place, T.call(spot.place)); },
      tick(dt) {
        if (!r) { h.done({ score: 0, title: '', skip: true }); return; }
        t += dt;
        if (phase === 'pack') {
          if (!arrived && t > 2 && h.lost(f)) arrived = true;
          const helping = within(h, spot.at, 24);
          if ((arrived || helping) && (wait += dt * (helping ? 1 : 0.5)) > 0.9) { wait = 0; stow(); }
          if (packed >= load.length) home();
        }
        if (phase === 'go' && (dist(r.at, spot.at) > 12 || t > 4)) {
          if (rushed) h.done(hasty(h, { score: 0, title: 'Moved on, messily', say: [MARSHAL, 'Quick. Loud. Littered. Two out of three.'], tags: ['road-rushed'] }));
          else h.done({ score: timely(h.age, spot.seconds + 4, h.hard, 0.7), title: 'Road clear!', note: `${T.who} tidied up first`, say: [T.who, T.thanks], tags: ['road-tidy'] });
        }
      },
      goal: () => (phase === 'find' ? `Fetch ${T.who} to move the ${T.what}` : phase === 'pack' ? `Help ${T.who} clear the load` : `Wait for the ${T.what} to pull away`),
      hint: () => (phase === 'find' ? (near() ? `[E] ask ${T.who} nicely · [H] rush them (${quick(h)})` : byVan() ? `Drive to ${T.who} for a tidy job, or honk [H] (${quick(h)})` : `Find ${T.who} on the pavement`)
        : phase === 'pack' ? (within(h, spot.at, 24) ? 'Wait here while the load comes off the road' : `Head back to the ${T.what} to speed things up`) : 'Give them room to pull out'),
      target: () => (phase === 'find' ? stopBy : phase === 'pack' ? h.on(spot.s - 16).at : undefined),
      paint() {
        if (phase === 'find') { sh.beacon(spot, stopBy, 7, COOL, 'taxi', true); if (present()) sh.cue(T, f!.p, COOL, 'taxi'); }
        else if (phase === 'pack') sh.beacon(spot, h.on(spot.s - 16).at, 8, WARN, 'delivery', true);
      },
      bar: () => (phase === 'pack' ? { label: 'Load cleared', value: clamp(packed / load.length), text: `${packed}/${load.length}`, color: COOL } : undefined),
      act: () => (phase === 'find' && near() ? { label: `Ask ${T.who} to move`, run: fetch } : undefined),
      honk() {
        if (phase !== 'find' || !byVan()) return false;
        rush(); return true;
      },
      crashed: (_f, o) => !!o && o === r?.v && phase === 'go',
      pilot() {
        if (phase === 'find') {
          if (other()) return go(h, spot.at, { keep: 30, keys: tap(h, 'KeyH', byVan()) });
          const keys = tap(h, 'KeyE', near()), u = h.path.project(post).s;
          if (u < spot.s || h.pos > spot.s + 8 || h.pos < spot.s - 80) return go(h, stopBy, { keep: 6, keys });
          if (within(h, stopBy, 7)) return stay(h, keys);
          const lane = -side * clamp(h.on(spot.s).width / 2 - 1.4, 2.8, 3.4), pts: XZ[] = [];
          for (let k = h.pos + 6; k < u; k += 5) pts.push(h.on(k, Math.abs(k - spot.s) < 22 ? lane : side * 1.5).at);
          return { goal: stopBy, path: [...pts, stopBy], cruise: 9, stop: true, keys };
        }
        if (phase === 'pack') return within(h, spot.at, 20) ? stay(h) : go(h, spot.at, { keep: 17 });
        return stay(h);
      },
      end() {
        if (r && phase !== 'go') {
          load.slice(packed).forEach((o, i) => slide(h, o, [kerb[0] + i * 0.9, kerb[1]], 1));
          if (present() && !h.lost(f)) f!.walk(() => kerb, 3);
          driveOff(h, r, spot.s);
        }
      },
    };
  },
});
