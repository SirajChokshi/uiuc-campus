import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { GOLD, kind, MARSHAL, RIVALS, type PlaceKind } from '../api.ts';
import { kerbSpots, onRoute } from '../route.ts';
import { alive, flee, foiled, grudge, halt, Heat, HOW, onto, landed, order, overdue, giveUp, puff, PURPLE, purpleCar, rival, scurry, skip, tap, timed, toot, turnOff } from './common.ts';

type Trap = 'pincer' | 'detour' | 'splash';
const TRAP: Record<Trap, PlaceKind[]> = { pincer: ['street', 'greek', 'shops', 'dorm'], detour: ['engineering', 'class', 'library', 'quad'], splash: ['sports', 'food', 'arts', 'quad'] };

interface Plan { way: Path; j: number }

export const ambush = kind<Plan>({
  id: 'ambush', variants: ['pincer', 'detour', 'splash'], lead: 150, minLevel: 2, limit: 90, pairs: false, shares: true,
  plan(p) {
    const t = turnOff(p, 240, undefined, 40);
    const v = t && order(p, TRAP, t.place.kind)[0];
    if (!t || !v || t.s < 120) return null;
    return { s: t.s + 12, at: p.on(t.s + 12).at, place: t.place, variant: v, seconds: 24, data: { way: t.way, j: t.s } };
  },
  make(h, spot) {
    const v = spot.variant as Trap, { way, j } = spot.data, sh = h.sh, name = spot.place.name;
    const cars: Heat[] = [], foes: (Figure | null)[] = [], backup: (Figure | null)[] = [];
    const gang = () => (wave ? backup : foes), aim = () => (wave ? way.sample(110).at : gate);
    let wave = 0, sprung = false, since = 0, work = 0, last = -9, knocked = 0, rough = 0, early = false;
    const need = mix(5, 7, h.hard), top = mix(11, 13, h.hard);
    const live = () => cars.filter((c) => !c.beaten);
    const nearest = () => live().sort((a, b) => a.d - b.d)[0] as Heat | undefined;
    const gate = v === 'pincer' ? h.on(j - 34).at : way.sample(28).at;

    const spring = (soon: boolean) => {
      if (sprung) return;
      sprung = true; early = soon; h.pace(0.5);
      for (const c of cars) { c.on = true; c.r.side = 0; c.r.speed = 8; }
      toot(h, gate);
      if (soon) { sh.cheerUp('Ambush spoiled!', 'Now chase them off'); sh.say(RIVALS.short, 'They found us! Scatter! Scatter musically!'); }
      else { sh.alarm('Ambush!', 'Chase them off the route', 'notify'); sh.say(RIVALS.short, 'Surprise! This parade has a new leader!'); h.mood(-0.04); }
    };
    const finish = (title: string, note: string, say: string, bonus = 0) => h.done(foiled(Math.min(1, timed(h.age, 24, 55, 0.6) + bonus), title, note, say));

    return {
      prepare() {
        if (v === 'pincer') {
          [30, 38].forEach((u, i) => {
            const r = purpleCar(h, i ? 'sedan' : 'hatchback', onto(h.path, j - u, way));
            if (r) { r.park((i ? -1 : 1) * Math.max(2.4, Math.min(3.4, h.on(j - u).width / 2 - 1.3))); const c = new Heat(h, r, need, top + i * 1.5); c.least = 5 + i * 4; cars.push(c); }
          });
        } else {
          const spots = kerbSpots(h.roads.sites, way, v === 'detour' ? 22 : 30, 4);
          spots.slice(0, 3).forEach((p, i) => foes.push(rival(h, p, way.sample(way.project(p).s).at, i ? 'hands_on_hips' : 'point', (k) => { if (k > 0.25) { knocked = Math.max(knocked, k); rough = Math.max(rough, k); } else work += 0.15; })));
          if (spots[3]) h.model(v === 'detour' ? 'barrier' : 'waterBalloons', spots[3], onRoute(way, 25).yaw, { spare: 'balloons' });
          if (spots[1]) h.model(v === 'detour' ? 'detour' : 'sign', spots[1], onRoute(way, 25).yaw + Math.PI);
          if (v === 'splash') {
            const more = kerbSpots(h.roads.sites, way, 110, 4);
            more.slice(0, 3).forEach((p) => backup.push(rival(h, p, way.sample(way.project(p).s).at, 'cheer_pump', (k) => { if (k > 0.25) { knocked = Math.max(knocked, k); rough = Math.max(rough, k); } else work += 0.15; })));
            if (more[3]) h.model('waterBalloons', more[3], onRoute(way, 110).yaw, { spare: 'balloons' });
          }
          if (v === 'detour') {
            const r = purpleCar(h, 'van', kit.trim(way, 40, way.length));
            if (r) cars.push(new Heat(h, r, need, top));
          }
        }
      },
      begin() {
        if (v === 'pincer' ? !cars.length : !foes.some(Boolean)) return;
        h.pace(0.5); h.excused(true);
        sh.alarm(v === 'pincer' ? 'Ambush spotted!' : v === 'detour' ? 'Fake detour!' : 'Water balloon ambush!', name, 'notify');
        const what = v === 'pincer' ? `Two purple cars are lying in wait by ${name}.` : v === 'detour' ? `They put up a fake detour sign by ${name}!` : `They’re waiting with water balloons by ${name}!`;
        sh.say(MARSHAL, `${grudge(h, 'Heads up!')} ${what}`);
      },
      tick(dt) {
        if (v === 'pincer' ? !cars.length : !foes.some(Boolean)) { skip(h); return; }
        if (!sprung) {
          const near = dist(h.here, aim()) < 30;
          if (v === 'pincer') {
            if (near) spring(true);
            else if (h.lead.s > j - 70 || overdue(h, 30)) spring(false);
            return;
          }
          if (near && Math.abs(sh.ride.speed) < 6) work += dt / 6;
          if (knocked || !alive(h, gang()).length) work = 1;
          if (work >= 1) {
            for (const f of alive(h, gang())) scurry(h, f);
            if (v === 'detour' && cars[0]) { spring(true); return; }
            if (v === 'splash' && !wave && alive(h, backup).length) {
              wave = 1; work = 0; knocked = 0; since = 0; h.pace(0.5);
              sh.cheerUp('First gang scattered!', 'Their backup is down the street');
              sh.say(MARSHAL, 'A second gang is reloading down that street. Your call!');
              return;
            }
            finish(v === 'detour' ? 'Fake detour removed!' : 'Ambush foiled!', rough ? 'A bit rough' : 'The floats stay dry', v === 'detour' ? 'That sign said “Paraid this way.” Honestly.' : 'Not a drop on the papier-mâché!');
          } else if (wave ? (since += dt) > 30 : h.lead.s > j - 15 || overdue(h)) {
            if (wave) { h.done(foiled(0.6, 'The floats are safe', 'Their backup slipped away', 'Good enough. Back to the parade!')); return; }
            if (v === 'splash') for (let i = 0; i < 3; i++) sh.burst('splash', sh.s.ground(h.lead.at, 2 + i), { count: 60, scale: 1.6 });
            sh.sound(v === 'splash' ? 'splash_big' : 'buzzer', 0.8);
            h.done(landed(v === 'splash' ? 'The floats got soaked!' : 'The parade took the fake turn', `By ${name}`, v === 'splash' ? 'My float! It’s papier-mâché soup!' : 'We drove in a circle. A dignified circle.'));
          }
          return;
        }
        since += dt;
        for (const c of cars) {
          if (c.beaten) continue;
          c.tick(dt);
          if (c.beaten) { giveUp(h, c.r); puff(h, c.r.at, GOLD); if (live().length) sh.cheerUp('One down!', 'Get the other one'); }
          else if (v === 'pincer' && !early) h.mood(-dt * 0.004);
        }
        if (!live().length) finish(v === 'pincer' ? 'Ambush broken up!' : 'Ringleader caught!', early ? 'Sprung early' : cars[0].note, v === 'pincer' ? 'Ambushed the ambushers. Beautiful.' : 'No more fake signs on my watch!', early ? 0.1 : -0.1);
        else if (live().some((c) => c.r.done) || since > 40) {
          const left = live().length;
          for (const c of live()) flee(h, c.r, 16);
          if (left < cars.length) h.done({ ...foiled(0.5, 'One got away', 'Half the ambush stopped', 'Half an ambush is just a nuisance.'), tags: ['pranks-foiled'] });
          else h.done(landed('The pranksters escaped', `Toward ${name}`, 'They waved. I did not wave back.'));
        }
      },
      goal: () => (sprung ? (v === 'pincer' ? `Chase off the ambushers · ${cars.length - live().length}/${cars.length}` : 'Catch the ringleader’s van')
        : wave ? 'Scatter the backup gang, or head back' : v === 'pincer' ? `Spring the ambush by ${name}` : v === 'detour' ? `Tear down the fake detour by ${name}` : `Break up the ambush by ${name}`),
      hint: () => (sprung ? HOW : v === 'pincer' ? 'Reach their hiding spot before the parade does' : wave && dist(h.here, aim()) >= 30 ? 'Chase down the backup for full marks, or [E] to call it done' : 'Get close and honk [H] or press [E]'),
      target: () => (sprung ? nearest()?.r.at : aim()),
      paint() {
        if (!sprung) { sh.beacon(spot, aim(), 7, PURPLE, v === 'pincer' ? 'shield' : 'cross'); return; }
        const n = nearest();
        for (const c of live()) sh.beacon(c, c.r.at, 5, PURPLE, 'bolt', c === n);
      },
      bar: () => (sprung ? (nearest() ? { label: 'Wearing them down', value: nearest()!.value, color: PURPLE } : undefined) : v === 'pincer' ? undefined : { label: v === 'detour' ? 'Taking down the sign' : 'Scaring them off', value: work, color: PURPLE }),
      act() {
        if (sprung || v === 'pincer') return undefined;
        if (dist(h.here, aim()) < 30) return { label: v === 'detour' ? 'Take down the sign' : 'Confiscate the balloons', run: () => { if (h.age - last > 0.6) { last = h.age; work += 0.3; sh.sound('pickup', 0.6); } } };
        return wave && since > 2 ? { label: 'Head back to the parade', run: () => h.done(foiled(0.65, 'The floats are safe', 'Left the backup gang behind', 'Wise. The parade needs you.')) } : undefined;
      },
      honk() {
        if (sprung) return !!nearest()?.honk();
        if (v === 'pincer') { if (dist(h.here, gate) < 50) { spring(true); return true; } return false; }
        if (dist(h.here, aim()) > 35 || h.age - last < 0.6) return false;
        last = h.age; work += 0.3;
        for (const f of alive(h, gang())) f.act('startle');
        return true;
      },
      crashed: (_f: number, o?: Vehicle) => cars.some((c) => (sprung ? c.crash(o) : o === c.r.v)),
      pilot() {
        if (sprung) return nearest()?.pilot() ?? {};
        return h.drive(aim(), { cruise: 18, keys: tap(h, 'KeyH', v !== 'pincer' && dist(h.here, aim()) < 30) });
      },
      end(r) {
        for (const c of cars) if (!c.beaten) flee(h, c.r);
        if (r && r.score < 0.35) for (const f of alive(h, [...foes, ...backup])) if (!f.moving) halt(f, 'cheer');
      },
    };
  },
});
