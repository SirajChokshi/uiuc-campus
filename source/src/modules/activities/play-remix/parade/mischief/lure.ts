import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { GOOD } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { GOLD, kind, MARSHAL, RIVALS, type PlaceKind } from '../api.ts';
import { onRoute } from '../route.ts';
import { alive, fan, foiled, grudge, halt, landed, order, pavement, puff, PURPLE, rival, scurry, skip, stroll, tap, timed, toot, tries } from './common.ts';

type Lure = 'concert' | 'piper' | 'freebies';
const LURE: Record<Lure, PlaceKind[]> = { concert: ['arts', 'quad', 'greek', 'sports'], piper: ['class', 'library', 'engineering', 'street'], freebies: ['food', 'shops', 'dorm'] };
const TEXT: Record<Lure, { alarm: string; cry: string; taunt: string; goal: string; act: string; icon: Icon; won: string; say: string; lost: string }> = {
  concert: { alarm: 'Rival concert!', cry: 'They’re staging a kazoo concert by %!', taunt: 'Free kazoo symphony! All twelve notes!', goal: 'Outshine the kazoo concert', act: 'Rally the crowd', icon: 'music', won: 'Crowd won back!', say: 'Nobody out-parties this parade.', lost: 'The crowd chose kazoos' },
  piper: { alarm: 'Pied piper!', cry: 'A kazoo piper is leading our fans away from %!', taunt: 'Follow the kazoo! Bzz bzz bzzz!', goal: 'Stop the kazoo piper', act: 'Call the fans back', icon: 'music', won: 'Piper stopped!', say: 'That piper can march himself home.', lost: 'The fans followed the piper' },
  freebies: { alarm: 'Free snacks?!', cry: 'They’re bribing our crowd with free snacks by %!', taunt: 'Free pretzels! Only slightly purple!', goal: 'Break up the snack bribe', act: 'Hand out parade stickers', icon: 'food', won: 'Bribe beaten!', say: 'Stickers beat pretzels. Science.', lost: 'Pretzels won the crowd' },
};

interface Plan { walk: XZ[]; side: number }

export const lure = kind<Plan>({
  id: 'lure', variants: ['concert', 'piper', 'freebies'], lead: 140,
  plan(p) {
    const here = p.place(p.on((p.from + p.to) / 2).at).kind;
    const v = order(p, LURE, here)[0];
    if (!v) return null;
    for (const s of tries(p, 50)) for (const side of p.rng() < 0.5 ? [1, -1] : [-1, 1]) {
      const walk = pavement(p, p.path, s, v === 'piper' ? 45 : 25, side);
      if (!walk || p.taken.some((t) => dist(t, walk[0]) < 40)) continue;
      const at = p.on(s + 10).at;
      return { s: s + 10, at, place: p.place(at), variant: v, seconds: 20, data: { walk, side } };
    }
    return null;
  },
  make(h, spot) {
    const v = spot.variant as Lure, T = TEXT[v], sh = h.sh, { walk, side } = spot.data;
    const q = onRoute(h.path, spot.s), out = (p: XZ, fwd: number, o: number) => local(p, q.yaw, fwd, side * o);
    const foes: (Figure | null)[] = [], fans: { f: Figure; home: XZ; lured: boolean }[] = [];
    let won = 0, drift = 0, last = -9, beat = 0, hits = 0, misses = 0, knocked = 0, stand: XZ = walk[walk.length - 1];
    const span = mix(40, 32, h.hard);
    const focus = () => (v === 'piper' && foes[0] ? foes[0].p : v === 'concert' ? walk[2] : walk[3]);
    const road = (): XZ => h.on(h.path.project(focus(), spot.s - 30, spot.s + 60).s).at;
    const close = () => dist(h.here, focus()) < 26;
    const onBeat = () => beat % 1.6 < mix(0.75, 0.55, h.hard);

    const lure1 = (i: number) => {
      const m = fans[i];
      if (!m || m.lured || h.lost(m.f)) return;
      m.lured = true;
      if (v === 'piper') stroll(m.f, walk.slice(1).map((p) => out(p, -2 - i * 1.3, 0.4 + (i % 2) * 0.8)), 1.7, undefined, 'cheer');
      else { const to = out(stand, -3 + (i % 4) * 1.6, 1 + (i >> 2)); if (h.roads.sites.clearLine(m.f.p, to)) m.f.walk(() => to, 1.5, () => m.f.face(stand), 'cheer'); }
    };
    const win = (n: number) => {
      won = Math.min(1, won + n);
      const keep = Math.round(fans.length * (1 - won) * Math.min(1, drift * 2 + 0.3));
      fans.filter((m) => m.lured).slice(keep).forEach((m) => { m.lured = false; if (!h.lost(m.f)) m.f.walk(() => m.home, 2.2, () => m.f.face(spot.at), 'cheer'); });
      sh.sound('cheer', 0.5); puff(h, h.here, GOLD, 40);
    };
    const push = (loud: boolean) => {
      if (h.age - last < 0.8) return;
      last = h.age;
      if (v === 'concert') {
        if (loud) {
          if (onBeat()) { hits++; win(0.26); sh.panel.callout('Right on the beat!', GOOD, '', true); }
          else { misses++; sh.panel.callout('Off the beat', PURPLE, 'Honk when the bar flashes', true); win(0.06); }
        } else win(0.13);
      } else win(loud ? 0.15 : 0.18);
    };

    return {
      prepare() {
        const S = h.roads.sites, ok = (p: XZ) => !S.blocked(p, 0.5) && !S.onRoadway(p);
        const hit = (k: number) => { if (k > 0.25) { knocked = Math.max(knocked, k); sh.chat(RIVALS.short, k > 0.6 ? 'Okay! Okay! We’re leaving!' : 'Hey, watch the kazoo!', -2); } else won = Math.min(1, won + 0.1); };
        if (v === 'piper') foes.push(rival(h, walk[0], walk[1], 'dance', hit));
        else {
          stand = v === 'concert' ? walk[2] : walk[4];
          for (let i = 0; i < 3; i++) { const p = out(stand, i * 1.4 - 1.4, 2.2); if (ok(p)) foes.push(rival(h, p, spot.at, v === 'concert' ? 'dance' : 'wave', hit)); }
          const back = out(stand, 3.5, 2.5);
          if (ok(back)) {
            if (v === 'freebies') h.model('table', back, q.yaw, { spare: 'balloons' });
            else h.prop('balloons', back, 0);
          }
          const sign = out(stand, -3, 0.3);
          if (ok(sign)) h.model('sign', sign, q.yaw);
        }
        const n = sh.low ? 5 : 8;
        for (let i = 0; i < n; i++) {
          const p = v === 'piper' ? out(walk[0], -1.5 - i * 1.2, 0.6 + (i % 2)) : out(walk[v === 'concert' ? 4 : 0], (i % 4) * 1.3 - 2, 0.2 + (i >> 2) * 1.1);
          if (!ok(p)) continue;
          const f = fan(h, p, spot.at, i, (k) => { won = Math.max(0, won - 0.2 * k); });
          if (f) fans.push({ f, home: p, lured: false });
        }
      },
      begin() {
        if (!foes.some(Boolean)) return;
        h.hold(spot.s - 35);
        sh.alarm(T.alarm, spot.place.name, 'notify'); toot(h, focus());
        sh.say(MARSHAL, `${grudge(h, 'Trouble ahead!')} ${T.cry.replace('%', spot.place.name)}`);
        sh.also(RIVALS.short, T.taunt);
        if (v === 'piper' && foes[0]) stroll(foes[0], walk.slice(1), 1.6, undefined, 'cheer');
      },
      tick(dt) {
        if (!foes.some(Boolean)) { skip(h); return; }
        const before = Math.floor(beat / 1.6); beat += dt;
        if (Math.floor(beat / 1.6) !== before && dist(h.here, focus()) < 70) toot(h, focus(), 0.4);
        drift += dt / span;
        const want = Math.ceil(fans.length * clamp(drift * 2.2 + 0.2) * (1 - won));
        let have = fans.filter((m) => m.lured).length;
        for (let i = 0; i < fans.length && have < want; i++) if (!fans[i].lured && !fans[i].f.moving && !h.lost(fans[i].f)) { lure1(i); have++; }
        if (knocked || !alive(h, foes).length) won = 1;
        if (won >= 1) {
          const s = clamp(timed(h.age, 22, span, 0.6) - misses * 0.04 - knocked * 0.5, 0.5, 1);
          h.done(foiled(s, T.won, knocked > 0.6 ? 'Rather rough' : knocked ? 'A bit rough' : hits >= 2 ? 'Perfect rhythm' : 'The fans stayed', T.say));
        } else if (drift >= 1) h.done(landed(T.lost, `Near ${spot.place.name}`, 'They’ll be back. Kazoos only have one volume.', 0.1 + won * 0.2));
      },
      goal: () => `${T.goal} by ${spot.place.name}`,
      hint() {
        if (!close()) return 'Drive up to the crowd';
        if (v === 'concert') return onBeat() ? 'NOW! Honk [H] on the beat' : 'Wait for the beat to honk [H], or rally steadily with [E]';
        return `[E] ${T.act} or honk [H]`;
      },
      target: road,
      paint() {
        sh.beacon(spot, road(), 7, close() ? GOOD : PURPLE, T.icon);
        if (foes[0]) sh.cue(foes[0], foes[0].p, PURPLE, T.icon);
      },
      bar: () => (close() || won > 0 ? { label: v === 'concert' ? (onBeat() ? 'BEAT! Honk now' : 'Winning the crowd') : 'Winning the crowd', value: won, color: v === 'concert' && onBeat() ? GOLD : GOOD, urgent: v === 'concert' && onBeat() }
        : { label: 'Crowd drifting off', value: 1 - drift, color: PURPLE, urgent: drift > 0.6 }),
      act: () => (close() ? { label: T.act, run: () => push(false) } : undefined),
      honk: () => (close() ? (push(true), true) : false),
      pilot: () => h.drive(road(), { cruise: 18, keys: v === 'concert' ? tap(h, 'KeyH', close() && onBeat()) : tap(h, 'KeyE', close()) }),
      end(r) {
        if (!r) return;
        const good = r.score >= 0.35;
        for (const f of alive(h, foes)) { if (good) scurry(h, f); else halt(f, 'cheer'); }
        for (const m of fans) if (!h.lost(m.f)) { if (good) m.f.walk(() => m.home, 2, () => m.f.face(spot.at), 'cheer'); else halt(m.f, 'cheer'); }
      },
    };
  },
});
