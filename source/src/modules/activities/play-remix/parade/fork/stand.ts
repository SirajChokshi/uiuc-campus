import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { BAD, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { GOLD, RIVALS, type Host, type Incident, type Spot } from '../api.ts';
import { CAP, Finale, follow, sloppy } from './stage.ts';
import { castLook } from '../../persona.ts';

interface Pest { s: number; at: XZ; post: XZ; f: Figure | null; pals: Figure[]; boss: boolean; big: boolean; state: 'wait' | 'on' | 'won' | 'lost'; fuse: number; max: number; need: number; hits: number; cool: number; off?: () => void }

const REACH = 17;
const JEERS = ['Kazoooo!', 'Behold: silly string!', 'Who ordered glitter soup?', 'Our anthem has nine verses!', 'Prepare for maximum honk!'];

export function stand(h: Host, spot: Spot): Incident {
  const F = new Finale(h, spot, 'stand');
  const a = spot.s + 40, b = h.path.length - 12, n = 6;
  const pests: Pest[] = Array.from({ length: n }, (_, i) => {
    const s = a + ((b - a) * i) / (n - 1), q = h.on(s), sgn = i % 2 ? 1 : -1;
    const kerbs = h.kerb(s, 4), want = local(q.at, q.yaw, 0, sgn * (q.width / 2 + 2));
    const at = kerbs.sort((x, y) => dist(x, want) - dist(y, want))[0] ?? want;
    return { s, at, post: q.at, f: null, pals: [], boss: i === n - 1, big: i === 3, state: 'wait', fuse: 0, max: 1, need: 1, hits: 0, cool: 0 };
  });
  const waves = [[0], [1], [2, 3], [4], [5]];
  let w = -1, gap = 0, pts = 0, worth = 0, wave = 0;
  const on = () => pests.filter((p) => p.state === 'on');
  const nearest = () => on().sort((x, y) => dist(x.post, h.here) - dist(y.post, h.here))[0] as Pest | undefined;
  const value = (p: Pest) => (p.boss || p.big ? 2 : 1);
  const reach = (p: Pest) => dist(h.here, p.post) < REACH || dist(h.here, p.at) < REACH;

  const finish = () => {
    for (const p of pests) p.off?.();
    F.wrap(pts / pests.reduce((t, p) => t + value(p), 0), 'Kazoos defeated!', 'Not a kazoo left standing. Best. Parade. Ever.', 'So many kazoos. I’ll be hearing them in my sleep.');
  };
  const start = () => {
    w++;
    if (w >= waves.length) { finish(); return; }
    for (const i of waves[w]) {
      const p = pests[i];
      p.state = 'on';
      p.need = p.boss ? 5 + (F.L.landed ? 1 : 0) - (F.L.foiled ? 1 : 0) : 2 + (p.big || h.hard > 0.6 || (F.L.landed && i % 2) ? 1 : 0);
      const travel = dist(h.here, p.post) / 9;
      p.max = p.fuse = (travel + mix(4.5, 3.5, h.hard) + p.need * 0.7 + (waves[w].length > 1 && !p.big ? 4 : 0)) * (1 + F.L.ease);
      p.off = h.mark(p.at, p.boss ? 'Kazoo bandleader' : p.big ? 'Big kazoo prank' : RIVALS.short, RIVALS.shirt, 'street_race');
      for (const f of [p.f, ...p.pals]) if (f && !h.lost(f)) { f.play(p.boss ? 'dance' : 'cheer_pump', 'cheer'); f.face(h.here); }
      h.sh.burst('confetti', h.sh.s.ground(p.at, 2), { count: 40, scale: 1.2, color: RIVALS.shirt });
    }
    h.sh.sound('horn_moped', 0.8, h.sh.s.ground(pests[waves[w][0]].at, 1), 1.2);
    if (pests[waves[w][0]].boss) { h.sh.alarm('The bandleader!', 'Blast them until the kazoo gives out', 'horn_scooter'); h.sh.say(RIVALS.short, 'Behold my solo! It is forty minutes long!'); }
    else if (waves[w].length > 1) h.sh.panel.callout('Two at once!', RIVALS.shirt, 'The far one is bigger and worth double');
    else if (w > 0) h.sh.chat(RIVALS.short, JEERS);
  };
  const settle = (p: Pest, won: boolean) => {
    p.state = won ? 'won' : 'lost'; p.off?.(); worth += value(p);
    const f = p.f && !h.lost(p.f) ? p.f : null;
    for (const q of p.pals) if (!h.lost(q)) q.play(won ? 'cower' : 'laugh', won ? 'idle' : 'cheer');
    if (won) {
      pts += value(p) * (0.75 + 0.25 * clamp(p.fuse / p.max * 2));
      F.confetti(p.at, p.boss ? 2 : 1.1, GOLD); F.roar(p.at, 30); h.mood(0.02);
      h.sh.sound('cheer', 0.8); h.sh.sound('collect', 0.6); h.sh.feel(0.35, 150);
      h.sh.panel.callout(p.boss ? 'Solo cancelled!' : 'Kazoo silenced!', GOOD, '', true);
      if (f) { f.play('cower'); const away = h.on(clamp(p.s + 14, 0, h.path.length), 0); const q = h.kerb(away.s, 2)[0]; if (q && h.sh.s.sites.clearLine(f.p, q)) f.after(0.8, () => f.walk(() => q, 4, undefined, 'idle')); }
    } else {
      h.sh.burst('confetti', h.sh.s.ground(p.post, 3), { count: 120, scale: 1.8, color: RIVALS.shirt });
      h.sh.sound('horn_scooter', 0.8); h.sh.sound('ooh', 0.6); h.mood(-0.03);
      h.sh.panel.callout('Prank landed!', BAD, 'Purple glitter everywhere', true);
      f?.play('laugh', 'cheer');
    }
    if (!on().length) gap = 0.8;
  };
  const blast = () => {
    const p = nearest();
    if (!p || !reach(p) || p.cool > 0) return false;
    p.hits++; p.cool = 0.7; F.spray(0.6);
    if (p.hits >= p.need) settle(p, true);
    else { F.confetti(p.at, 0.5); h.sh.sound('checkpoint', 0.5); if (p.f && !h.lost(p.f)) p.f.act('flinch'); p.fuse = Math.min(p.max, p.fuse + 0.6); }
    return true;
  };

  return {
    prepare() {
      for (const p of pests) {
        if (h.seen(p.at) || h.sh.s.sites.onRoadway(p.at)) continue;
        p.f = h.person(p.at, kit.yawTo(p.at, p.post), castLook(kit.student(h.rng, { outfit: 'casual', shirt: RIVALS.shirt, backpack: false }), { role: 'prankster' }), 'idle', { role: 'foe', name: RIVALS.short, judge: () => true });
        p.f?.play('hands_on_hips', 'idle');
        for (const q of h.kerb(p.s, 8).filter((k) => dist(k, p.at) > 1 && dist(k, p.at) < 5).slice(0, (p.boss ? 3 : p.big ? 2 : 1) - (h.sh.low ? 1 : 0))) {
          const pal = h.person(q, kit.yawTo(q, p.post), castLook(kit.student(h.rng, { outfit: 'casual', shirt: RIVALS.shirt, backpack: false }), { role: 'prankster' }), 'idle', { role: 'foe', name: RIVALS.short, judge: () => true });
          if (pal) p.pals.push(pal);
        }
        const side = local(p.at, kit.yawTo(p.at, p.post), -1, 1.4);
        if (!h.sh.s.sites.blocked(side, 0.6) && !h.sh.s.sites.onRoadway(side)) h.model('supplies', side, p.s, { spare: 'box', thing: { judge: () => true } });
      }
      F.line(h.path, spot.s + 30, h.path.length - 4, pests.map((p) => p.at), undefined, 0.7);
    },
    begin() {
      h.hold(spot.s + 18);
      F.open(`${RIVALS.name[0].toUpperCase()}${RIVALS.name.slice(1)} crashed ${F.where}! Get close and blast them with confetti.`);
      start();
    },
    tick(dt) {
      if (F.tick(dt)) return;
      if (h.age > CAP) { finish(); return; }
      wave += dt;
      for (const p of on()) {
        p.fuse -= dt; p.cool -= dt;
        if (p.f && h.lost(p.f)) { settle(p, true); continue; }
        if (p.fuse <= 0) settle(p, false);
        else if (Math.floor(wave * 1.5) !== Math.floor((wave - dt) * 1.5)) h.sh.burst('confetti', h.sh.s.ground(p.at, 2.2), { count: 18, scale: 1, color: RIVALS.shirt });
      }
      if (!on().length && (gap -= dt) <= 0) start();
    },
    goal: () => (F.over ? `Enjoy the cheers at ${F.where}` : `Defend ${F.where} from ${RIVALS.name}`),
    hint: () => {
      if (F.over) return 'The crowd wants one more look at you';
      const p = nearest();
      if (!p) return 'Watch for the next prankster';
      return reach(p) ? `Blast them! [E] or [H]${p.need > 1 ? ` · ${p.need - p.hits} more` : ''}` : p.boss ? 'Rush the bandleader' : 'Get close to the prankster';
    },
    target: () => (F.over ? undefined : nearest()?.post),
    paint(fx) {
      if (F.over) return;
      for (const p of on()) {
        h.sh.beacon(p, p.post, 6, p.fuse < 2.5 ? BAD : RIVALS.shirt, 'street_race', true);
        fx.token(p.at[0], p.at[1], RIVALS.shirt, p.s, -1, 200);
        h.sh.cue(p.pals, p.at, RIVALS.shirt, 'street_race');
      }
    },
    bar: () => {
      const p = nearest();
      if (p && !F.over) return { label: p.boss ? 'Bandleader’s solo' : p.big ? 'Big prank winding up' : 'Prank winding up', value: p.fuse / p.max, color: p.fuse < 2.5 ? BAD : WARN, text: `${Math.ceil(p.fuse)} s`, urgent: p.fuse < 2.5 };
      return { label: 'Kazoos silenced', value: worth ? pts / worth : 0, color: GOOD };
    },
    act: () => { const p = nearest(); return !F.over && p && reach(p) ? { label: 'Confetti blast', run: blast } : undefined; },
    honk: () => !F.over && blast(),
    pilot() {
      const p = nearest();
      if (F.over || !p) return { goal: h.here, stop: true, keys: [] };
      const keys = reach(p) && p.cool <= 0 && (!sloppy() || p.s === pests[0].s) ? ['KeyE'] : [];
      const moment = w >= 1 && dist(h.here, p.post) < 25 ? 'stand' : undefined;
      if (dist(h.here, p.post) < 9) return { goal: h.here, stop: true, keys, moment };
      return { ...follow(h, h.path, h.pos, p.s, { cruise: 14, keys }), moment };
    },
  };
}
