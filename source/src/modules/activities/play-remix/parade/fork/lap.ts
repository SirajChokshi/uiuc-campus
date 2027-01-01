import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { GOLD, MARSHAL, type Host, type Incident, type Spot } from '../api.ts';
import type { Course, LapGate } from './course.ts';
import { CAP, Finale, follow, sloppy } from './stage.ts';

export function lap(h: Host, spot: Spot): Incident {
  const F = new Finale(h, spot, 'lap'), C = spot.data as Course, N = C.gates.length;
  let i = 0, s = 0, pts = 0, saluted = false, off: (() => void) | undefined, par = 0, late = 0;
  const taken: { at: XZ; t: number }[] = [];
  const gate = () => C.gates[Math.min(i, N - 1)];
  const wide = () => 1 + F.L.ease;
  const point = () => { off?.(); off = h.mark(gate().gold ?? gate().at, i === N - 1 ? 'Finish' : 'Salute gate', GOLD, 'dash'); };
  const left = () => par - h.age;
  const finish = () => {
    off?.();
    const speed = clamp(1 + Math.min(0, left()) / 10);
    F.wrap((pts / N) * (0.8 + 0.2 * speed), 'Flawless lap!', 'What driving! I haven’t seen a lap like that since I won the golf cart derby.', 'That was certainly a lap. Of something.');
  };
  const inZone = () => !F.over && gate().s - s < 22 && gate().s - s > -4;
  const salute = () => {
    if (!inZone() || saluted) return false;
    saluted = true; F.spray(0.8); F.roar(h.here, 35); h.sh.sound('cheer', 0.7);
    return true;
  };
  const across = (g: LapGate, p: XZ) => Math.abs((h.here[0] - p[0]) * Math.cos(g.yaw) - (h.here[1] - p[1]) * Math.sin(g.yaw));
  const pass = (g: LapGate) => {
    const gold = !!g.gold && across(g, g.gold) < g.gr * wide(), hit = gold || across(g, g.at) < g.r * wide();
    const base = !hit ? 0 : g.gold && !gold ? 0.6 : 0.75;
    const v = hit ? Math.min(1, base + (saluted ? 0.25 : 0) + (gold ? 0.25 : 0)) : 0;
    pts += v;
    if (hit) {
      taken.push({ at: gold ? g.gold! : g.at, t: 0 });
      h.sh.pop(h.here, gold ? GOLD : GOOD); h.sh.sound(gold ? 'level_up' : 'checkpoint', 0.6); h.sh.feel(0.25, 120);
      F.confetti(g.at, gold ? 1.3 : 0.7); F.roar(g.at, 30); h.mood(0.012 * v);
      if (i === Math.floor(N / 2)) { h.cheer(); h.sh.sound('bowl_chant', 0.6); }
      h.sh.panel.callout(gold ? 'Show-off line!' : saluted ? 'Salute!' : 'Through!', gold || saluted ? GOLD : GOOD, saluted || gold ? '' : 'Honk in the gate for more', true);
    } else { h.sh.sound('ooh', 0.5); h.sh.panel.callout('Missed the gate', WARN, '', true); }
    saluted = false; i++;
    if (i >= N) finish(); else point();
  };

  return {
    prepare() {
      const end = Math.min(C.path.length - 6, C.gates[N - 1].s + 18);
      F.line(C.path, 30, C.path.length, [], [...C.gates.slice(0, -1).filter((_, k) => k % 2 === 1 || !h.sh.low).map((g) => g.s + 6), end, end + 12 > C.path.length ? end - 12 : end + 12], 1.3);
    },
    begin() {
      h.hold(spot.s + 15);
      s = C.path.project(h.here).s;
      while (i < N - 2 && gate().s < s + 5) { pts += 0.75; i++; }
      par = (C.path.length - s) / mix(10.5, 12.5, h.hard) * (1 + F.L.ease * 0.5) + 3;
      F.open(`${F.where} is waiting! Take a victory lap through the gates and honk for the crowd.`);
      point();
    },
    tick(dt) {
      for (const k of taken) k.t += dt;
      if (F.tick(dt)) return;
      if (h.age > CAP) { finish(); return; }
      let q = C.path.project(h.here, Math.max(0, s - 20), s + 60);
      if (q.d > 15) { const far = C.path.project(h.here, s, gate().s + 30); if (far.d < q.d) q = far; }
      if (q.d < 25) s = q.s;
      const g = gate();
      if (s >= g.s || dist(h.here, g.gold ?? g.at) < 2.5) pass(g);
      else if (left() < 0 && !late) { late = 1; h.sh.chat(MARSHAL, 'Pick it up! The crowd’s arms are getting tired.'); }
    },
    goal: () => (F.over ? `Enjoy the cheers at ${F.where}` : `${F.title} at ${F.where}`),
    hint: () => (F.over ? 'The crowd wants one more look at you' : gate().gold ? 'Take the gold line for full marks, or the wide gate' : 'Drive through the gate and honk [H] to salute'),
    target: () => (F.over ? undefined : gate().gold ?? gate().at),
    paint(fx) {
      for (const k of taken) if (k.t < 0.3) fx.token(k.at[0], k.at[1], GOLD, 0, k.t, 200);
      if (F.over) return;
      const line: XZ[] = [], from = Math.ceil((s + 6) / 4) * 4;
      for (let u = from; u < Math.min(C.path.length, s + 80); u += 4) line.push(C.path.sample(u).at);
      if (line.length > 1) fx.guide(line, GOLD, 1.6, from);
      C.gates.slice(i, i + 2).forEach((g, k) => {
        const kind = i + k === N - 1 ? 'finish' : k ? 'after' : 'next';
        fx.gate(g.at[0], g.at[1], g.yaw, g.r * 2 * wide(), g.gold ? GOOD : GOLD, kind, 0);
        if (g.gold) { fx.gate(g.gold[0], g.gold[1], g.yaw, g.gr * 2 * wide(), GOLD, k ? 'after' : 'next', 0); fx.token(g.gold[0], g.gold[1], GOLD, i, -1, 160); }
      });
    },
    bar: () => ({ label: left() > 0 ? 'Victory lap' : 'Victory lap · hurry', value: F.over ? pts / N : clamp(left() / par), color: left() > 5 ? GOLD : WARN, text: `${i}/${N}`, urgent: !F.over && left() < 4 }),
    act: () => (inZone() && !saluted ? { label: 'Salute the crowd', run: salute } : undefined),
    honk: salute,
    pilot() {
      if (F.over) return { goal: h.here, stop: true, keys: [] };
      const g = gate(), aim = g.gold ?? g.at, prev = i ? C.gates[i - 1] : undefined;
      const keys = inZone() && !saluted && !sloppy() && g.s - s < 14 ? ['KeyH'] : [];
      const shift = (u: number, at: XZ): XZ => {
        const k = clamp(1 - (g.s - u) / 25), c = C.path.sample(g.s).at;
        const back = prev ? clamp(1 - (u - prev.s) / 15) : 0, pc = prev ? C.path.sample(prev.s).at : at, pa = prev ? prev.gold ?? prev.at : at;
        return [at[0] + (aim[0] - c[0]) * k + (pa[0] - pc[0]) * back, at[1] + (aim[1] - c[1]) * k + (pa[1] - pc[1]) * back];
      };
      const r = follow(h, C.path, s, Math.min(C.path.length, g.s + 30), { cruise: sloppy() ? 8 : 14, stop: false, keys }, sloppy() ? undefined : shift);
      return { ...r, moment: i >= 2 ? 'lap' : undefined };
    },
  };
}
