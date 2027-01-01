import { dist } from '../../../graph.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { GOLD, RIVALS, type Host, type Incident, type OnRoute, type Spot } from '../api.ts';
import { Meter } from './hud.ts';
import { grade, sweep } from './legacy.ts';
import { CAP, Finale, follow, sloppy } from './stage.ts';

const PER = 2, SPOTS = 3, SHOTS = PER * SPOTS, REACH = 11;

export function volley(h: Host, spot: Spot): Incident {
  const F = new Finale(h, spot, 'volley');
  const a = spot.s + 45, b = h.path.length - 14;
  const spots: OnRoute[] = Array.from({ length: SPOTS }, (_, i) => {
    const u = a + ((b - a) * i) / (SPOTS - 1);
    const d = [0, -8, 8, -14].find((k) => u + k < h.path.length - 8 && kit.bendAt(h.path, u + k, 10) < 0.2) ?? 0;
    return h.on(u + d);
  });
  const marks: (number | undefined)[] = Array(SHOTS).fill(undefined);
  let n = 0, t = 0, wait = 0, mid = 0.5, idle = 0, meter: Meter | undefined, off: (() => void) | undefined, live = false;

  const at = () => spots[Math.min(SPOTS - 1, Math.floor(n / PER))];
  const good = () => mix(0.17, 0.12, h.hard) * (1 + F.L.ease);
  const period = () => mix(1.25, 0.95, h.hard) * (1 - 0.06 * Math.floor(n / PER));
  const x = () => sweep(t, period());
  const sum = () => marks.reduce<number>((s, m) => s + (m ?? 0), 0);

  const next = () => {
    t = h.rng() < 0.5 ? 0 : period(); mid = 0.3 + h.rng() * 0.4; idle = 0;
    if (n >= SHOTS) { finish(); return; }
    if (n % PER === 0) { live = false; point(); }
  };
  const point = () => { off?.(); off = h.mark(at().at, 'Confetti spot', GOLD, 'intro'); };
  const finish = () => {
    off?.(); meter?.hide();
    F.wrap(sum() / SHOTS, 'Perfect volley!', 'Look at all that confetti! The groundskeepers will never forgive us.', 'Well. Some confetti happened. Near people.');
  };
  const fire = (g: number) => {
    const p = at();
    marks[n] = g; wait = 1.2;
    if (g >= 0.7) {
      F.confetti(p.at, g >= 1 ? 1.6 : 1); F.spray(g);
      for (const s of [-1, 1]) F.confetti(h.on(p.s + 6, s * p.width / 2).at, g);
      F.roar(p.at, 40); h.cheer();
      h.sh.sound(g >= 1 ? 'bowl_roar' : 'cheer', 0.9); h.sh.sound('whoosh_heavy', 0.6); h.sh.feel(0.3 + 0.3 * g, 180);
      h.mood(0.02 * g);
      h.sh.panel.callout(g >= 1 ? 'Right on the beat!' : 'Nice shot!', g >= 1 ? GOLD : GOOD, '', true);
      if (g >= 1) h.sh.accent(3);
    } else {
      F.confetti(p.at, 0.25, F.L.landed ? RIVALS.shirt : undefined);
      h.sh.sound(F.L.landed ? 'horn_moped' : 'ooh', 0.6);
      h.sh.panel.callout(g > 0 ? 'Off the beat' : 'Too slow!', WARN, '', true);
    }
    n++; next();
  };
  const ready = () => live && !F.over && wait <= 0;

  return {
    prepare() { F.line(h.path, spot.s + 30, h.path.length - 4); },
    begin() {
      h.hold(spot.s + 22);
      meter = new Meter(h.sh.s.ctx);
      F.open(`Welcome to ${F.where}! Stop in each ring and fire the confetti on the beat.`);
      point();
    },
    tick(dt) {
      if (F.tick(dt)) return;
      if (h.age > CAP) { finish(); return; }
      wait -= dt;
      const d = dist(h.here, at().at);
      if (!live && d < REACH && Math.abs(h.sh.ride.speed) < 7) { live = true; t = 0; idle = 0; h.sh.sound('countdown', 0.6); }
      else if (live && d > REACH + 6) live = false;
      if (!live) { meter?.hide(); return; }
      if (wait <= 0) { t += dt; idle += dt; }
      if (idle > period() * 5) { fire(0); return; }
      meter?.show({ x: x(), mid, good: good(), best: good() * 0.45, key: 'E', label: 'Fire on the gold', marks });
    },
    goal: () => (F.over ? `Enjoy the cheers at ${F.where}` : `${F.title} at ${F.where}`),
    hint: () => (F.over ? 'The crowd wants one more look at you' : !live ? `Drive to confetti spot ${Math.floor(n / PER) + 1} of ${SPOTS} and stop` : 'Press [E] or honk [H] when the needle hits the gold'),
    target: () => (F.over || live ? undefined : at().at),
    paint() { if (!F.over) h.sh.beacon(at(), at().at, 7, live ? GOOD : GOLD, 'intro', true); },
    bar: () => ({ label: 'Confetti volley', value: sum() / SHOTS, color: GOLD, text: `${n}/${SHOTS}` }),
    act: () => (live && !F.over ? { label: 'Fire the confetti', run: () => { if (ready()) fire(grade(x() - mid, good())); } } : undefined),
    honk() { if (ready()) { fire(grade(x() - mid, good())); return true; } return live; },
    pilot() {
      if (F.over) return { goal: h.here, stop: true, keys: [] };
      if (!live) return follow(h, h.path, h.pos, at().s, { cruise: 13, keys: [] });
      const err = x() - mid, hit = ready() && (sloppy() ? idle > 1 && Math.abs(err) > good() * 1.3 : Math.abs(err) < clamp(good() * 0.25, 0.02, 1));
      return { goal: h.here, stop: true, keys: hit ? [n % PER ? 'KeyH' : 'KeyE'] : [], moment: n >= 1 && idle > 0.3 ? 'volley' : undefined };
    },
    end() { meter?.remove(); },
  };
}
