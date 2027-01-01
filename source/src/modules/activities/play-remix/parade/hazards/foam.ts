import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { COOL, GOOD } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { MARSHAL, RIVALS, type Float } from '../api.ts';
import { announce, Approach, burst, clearSpot, eitherKerb, flee, go, grow, inLine, loose, lost, near, other, prankster, prop, PURPLE, sfx, stay, straight, tap, through, toot, won, type Hazard } from './common.ts';

const SUDS = '#f4f0ff', GAP = 16;
export const drifts = (hard: number) => Math.round(mix(4, 5, hard));
export const refill = (hard: number) => mix(4, 3, hard);
export const SWEEP = 4;

interface Plan { post: XZ; side: number; at: { s: number; x: number }[] }
interface Drift { s: number; at: XZ; on: boolean; o?: THREE.Object3D }

export const foam: Hazard<Plan> = {
  seconds: 18,
  plan(p) {
    const n = drifts(p.hard), q = straight(p, Math.min(60, n * GAP));
    if (!q) return null;
    const k = eitherKerb(p, q.s + 8);
    if (!k) return null;
    const half = clamp(q.width / 2 - 1.8, 2.2, 3.2);
    const at = Array.from({ length: n }, (_, i) => ({ s: q.s + i * GAP, x: (i % 2 ? 1 : -1) * k.side * half }));
    return { s: q.s, data: { post: k.at, side: k.side, at } };
  },
  make(h, spot) {
    const sh = h.sh, { post, side } = spot.data, name = spot.place.name, n = spot.data.at.length;
    const A = new Approach(h, spot.s - 6, mix(19, 16, h.hard));
    const mid = h.path.project(post).s, rig = h.on(mid + 1.5, side * (h.on(mid).width / 2 + 0.9)).at;
    const rigAt = h.roads.sites.blocked(rig, 0.5) ? post : rig;
    const list: Drift[] = [];
    const struck = new Set<Float>();
    let machine: THREE.Object3D | undefined, f: Figure | null = null, running = true, extra = 0, lay = 0, puff = 0, swept = 0, hit = 0, t = 0, rolling = false, over = false, slow = false;

    const left = () => list.filter((d) => d.on);
    const suds = (p: XZ, k = 1) => sh.burst('dust', sh.s.ground(p, 0.1), { count: Math.round(7 * k), scale: 0.75, color: SUDS, radius: 1.5, velocity: { x: 0, y: -0.9, z: 0 } });
    const show = (d: Drift, on: boolean) => {
      d.on = on;
      if (d.o) grow(h, d.o, on ? 1 : 0.01, on ? 1 : 0.01, on ? 0.8 : 0.35);
      if (on) sh.S.fx?.decal('wet', sh.s.ground(d.at), { size: 5, length: 7, yaw: h.on(d.s).yaw });
    };
    const stop = (line: string) => {
      if (!running) return;
      running = false; flee(h, f);
      sfx(h, 'engine_misfire', rigAt, 0.8); burst(h, 'steam', rigAt, 1, 14, 1.2, SUDS);
      sh.panel.callout('Foam machine off!', GOOD, left().length ? 'Now sweep up what’s left' : '', true);
      sh.chat(RIVALS.short, line, -1);
    };
    const clear = (d: Drift) => {
      if (!d.on) return;
      show(d, false); swept++;
      suds(d.at, 2); burst(h, 'splash', d.at, 0.2, 40, 1.6, SUDS);
      sfx(h, 'splash', d.at, 0.7, 1 + swept * 0.06); sh.pop(d.at, COOL);
      sh.feel(0.2, 80);
      if (running && !left().length) stop('Too much demand! The foam budget is gone!');
    };
    const canStop = () => running && !over && near(h, rigAt, 20);
    const next = () => { const l = left(); return l.find((d) => d.s > h.pos - 2) ?? l[0]; };

    const finish = () => {
      over = true;
      if (!hit) { h.done(won(1, 'Slick swept away!', `${swept} drifts scattered`, 'Spotless! The road has never smelled so lemony.')); return; }
      const k = Math.min(1, hit / n);
      if (k <= 0.5) h.done(won(mix(0.8, 0.5, k * 2), 'Mostly swept', `${hit} ${hit === 1 ? 'drift' : 'drifts'} caught the floats`, 'A little wobbly, but we kept our dignity. Most of it.'));
      else h.done(lost('The floats skidded through the foam', `${hit} drifts left`, 'Who ordered the bubble bath?!', 0.25 * (1 - k)));
    };

    return {
      prepare() {
        const real = h.looks.has('foam');
        for (const q of spot.data.at) {
          const at = clearSpot(h, q.s, q.x);
          const d: Drift = { s: q.s, at, on: true, o: real ? prop(h, 'foam', at, h.on(q.s).yaw) : undefined };
          list.push(d);
        }
        for (const sd of [-1, 1]) { const e = h.on(spot.s - 8); loose(h, 'cone', h.on(e.s, sd * Math.max(2.5, e.width / 2 - 0.8)).at, 0, 'cone'); }
        machine = prop(h, 'barrel', rigAt, h.on(mid).yaw);
        f = prankster(h, post, spot.at, h.looks.anim('prank'), () => stop('Fine! Take your boring dry road!'));
      },
      begin() {
        A.start();
        for (const d of list) show(d, true);
        toot(h, rigAt);
        announce(h, 'Foam slick ahead!', name, `They’ve foamed the whole road by ${name}! Plough through it before the floats go skating.`);
      },
      tick(dt) {
        if (over) return;
        t += dt;
        const sp = Math.abs(sh.ride.speed);
        for (const d of list) if (d.on && dist(d.at, h.here) < 2.8) {
          if (sp >= SWEEP) clear(d);
          else if (!slow) { slow = true; sh.panel.callout('Too slow!', COOL, 'Drive through the foam with some speed', true); }
        }
        if ((puff -= dt) <= 0) {
          puff = sh.low ? 0.7 : 0.45;
          for (const d of list) if (d.on && !d.o && near(h, d.at, 110)) suds(d.at);
          if (running && near(h, rigAt, 110)) { const c = h.on(mid).at; sh.burst('dust', sh.s.ground(rigAt, 1), { count: 4, scale: 0.6, color: SUDS, dir: { x: (c[0] - rigAt[0]) / 5, y: 0.4, z: (c[1] - rigAt[1]) / 5 } }); }
        }
        if (running && !rolling) {
          if (swept && (lay += dt) > refill(h.hard)) {
            lay = 0;
            const end = list[list.length - 1], s = Math.max(end.s, h.pos) + GAP, q = spot.data.at[list.length % 2];
            const at = clearSpot(h, s, q.x), d: Drift = { s, at, on: true, o: h.looks.has('foam') ? prop(h, 'foam', at, h.on(s).yaw, 0.01) : undefined };
            list.push(d); extra++;
            show(d, true); suds(at, 2); sfx(h, 'spray', rigAt, 0.7);
            sh.panel.callout('More foam ahead!', PURPLE, 'Shut off the machine or sweep faster', true);
            sh.remark('foam-back', MARSHAL, 'That machine keeps pouring! Shut it off or outrun it.', 20);
            if (extra >= 3) stop('We’re out of soap! Somebody check the budget!');
          }
        }
        if (!left().length && !hit) { finish(); return; }
        if (!rolling) {
          A.tick(dt);
          if (A.due) { rolling = true; t = 0; h.pace(0.8); if (running) { running = false; flee(h, f); } }
          return;
        }
        const line = inLine(h), lead = line[0];
        for (const d of list) if (d.on && lead && (lead.s > d.s - 3 || t > 14)) {
          show(d, false); hit++;
          suds(d.at, 2.5); sfx(h, 'screech', d.at, 0.5, 1.2);
          const v = line[(hit - 1) % Math.min(2, line.length)];
          if (hit <= n) h.hurt(v, 0.25 / n, 'The floats are skidding!');
          if (!struck.has(v)) { struck.add(v); sh.S.fx?.decal('skid', sh.s.ground(v.at), { size: 1.8, length: 6, yaw: v.yaw }); }
        }
        if (!left().length || !lead) finish();
      },
      goal: () => (rolling ? 'Sweep the last of the foam' : `Clear the foam slick by ${name}`),
      hint() {
        if (canStop()) return '[E] shut off the foam machine · drive through the drifts';
        return running ? 'Drive through the foam to scatter it · [E] by the machine shuts it off' : 'Drive through the remaining foam';
      },
      target: () => next()?.at,
      paint() {
        const m = next();
        for (const d of list) if (d.on) sh.beacon(d, d.at, 3.2, '#d9c8ff', 'dash', d === m);
        if (running) sh.cue(spot, rigAt, PURPLE, 'cross');
      },
      bar: () => ({ ...A.bar('Foam left', `${left().length} ${left().length === 1 ? 'drift' : 'drifts'}${running ? ' · machine on' : ''}${rolling ? '' : ` · floats ${Math.round(A.gap)} m`}`), value: clamp(left().length / n) }),
      act: () => (canStop() ? { label: 'Shut off the foam machine', run: () => stop('Do you know what dish soap costs?!') } : undefined),
      crashed: (_f, o) => !o && h.pos > spot.s - 12 && h.pos < spot.s + n * GAP,
      pilot() {
        const l = left();
        if (!l.length) return stay(h);
        const moment = near(h, l[0].at, 30) ? 'foam' : undefined;
        const keys = other() ? tap(h, 'KeyE', canStop()) : [];
        const ahead = l.filter((d) => d.s > h.pos - 2);
        return { ...through(h, ahead.length ? ahead : [l[0]], 12, keys), moment };
      },
      end() { for (const d of list) if (d.on && d.o) show(d, false); },
    };
  },
};
