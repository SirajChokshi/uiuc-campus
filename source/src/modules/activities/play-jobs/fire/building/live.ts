import { lower } from '../hard-play-firesweep/words.ts';
import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import type { Anim } from '../../../../characters/api.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import type { Behaviour, Crew, SimEvent, Spot, Threat, V3 } from '../api.ts';
import { atEase, rejoice } from './hard-fire-building/caller.ts';
import { scriptOf, VARIANTS } from './lines.ts';

const above = (p: V3, dy: number): V3 => ({ x: p.x, y: p.y + dy, z: p.z });

export function pressing(crew: Pick<Crew, 'sim'>, keep = -1): { t: Threat; at: number } | null {
  const sim = crew.sim;
  const open: { t: Threat; at: number; slack: number }[] = [];
  for (const t of sim.threats()) {
    let at = t.at, cost = t.cost * 0.5;
    if (t.what === 'hazard') {
      const h = sim.hazards.find((q) => q.at === t.at);
      if (h && sim.cost(h.source) < t.left - (keep === h.source ? 0 : 0.5)) { at = h.source; cost = sim.cost(h.source); } else cost = t.cost * 0.3;
    } else if (t.what === 'spread') {
      const k = sim.chains.find((q) => q.next === t.at);
      if (k && k.row.reduce((n, i) => n + (sim.cells[i].lit ? sim.cost(i) : 0), 0) < t.left - 1) continue;
      cost = 0;
    } else if (t.what === 'surge') {
      if (t.left > 3) continue;
    }
    open.push({ t, at, slack: t.left - cost });
  }
  open.sort((x, y) => x.slack - y.slack);
  const held = open.find((o) => o.at === keep);
  if (held && !open.some((o) => o.at !== keep && o.slack < sim.cost(keep) + 0.3 && o.slack < held.slack - 1)) return held;
  return open[0] ?? null;
}

export function live(crew: Crew): Behaviour {
  const v = VARIANTS.find((q) => q === crew.call.variant);
  if (!v) return {};
  const { sim, shift, call } = crew, who = call.lines.who, S = scriptOf(v, call.place, who);
  const spot = (i: number): Spot => crew.spots[i];
  const name = (i: number) => lower(sim.cells[i].label);

  const stand = call.extra?.caller as XZ | undefined;
  const caller: Figure | null = stand ? crew.actor(stand, yawFromDir(call.place.center[0] - stand[0], call.place.center[1] - stand[1]), 'cower', S.look) : null;
  const react = (a: Anim, rest: Anim = 'cower') => {
    if (!caller || shift.closing || !atEase(caller, crew.ctx)) return;
    caller.callOff();
    caller.face(call.place.center);
    if (!caller.act(a)) { caller.play(a === 'gasp' ? 'cower' : 'cheer', rest); caller.after(1.6, () => { if (!shift.closing) caller.play(rest, 'idle'); }); }
  };

  const keys = new Map<string, object>();
  const key = (k: string) => { let o = keys.get(k); if (!o) keys.set(k, (o = {})); return o; };
  let linger = 0, nudged = false, cooled = false, calm = 0, ember = 0, told = -1, now: ReturnType<typeof pressing> = null, look = 0;

  const paid = new Set<string>();
  const win = (text: string, note: string) => {
    shift.sound('splash_big', 0.6);
    if (paid.has(text + note)) { shift.panel.callout(text, GOOD, note, true); return; }
    paid.add(text + note);
    shift.award(shift.c.pay * 0.03, text, GOOD, note);
    if (sim.burning && !sim.setbacks) { shift.chat(who, S.good, 1); react('cheer_pump', 'idle'); }
  };
  const lose = (text: string, note: string, at: number, sound = 'wreck_ignite') => {
    shift.alarm(text, note, sound);
    shift.sound(sound === 'wreck_ignite' ? 'wood_break' : sound, 0.7, spot(at).src);
    shift.chat(who, S.bad, -1);
    react('gasp');
  };
  const fallout = (i: number, from: number) =>
    sim.stakes.some((s) => s.catches === i && s.at === from && s.state === 'lost') || sim.hazards.some((h) => h.catches === i && h.at === from && h.state === 'blown')
    || sim.surges.some((g) => g.at === from && g.catches.includes(i));

  const advice = (p: { t: Threat; at: number }) => {
    const { t, at } = p;
    switch (t.what) {
      case 'spread': return `Soak the ${name(at)} to cut off the fire`;
      case 'hazard': return at === t.at ? `Cool the ${name(at)}` : `Douse the ${name(at)} by the ${name(t.at)}`;
      case 'surge': return `Keep water on the ${name(at)}`;
      case 'stakes': case 'victim': return `Douse the ${name(at)} first`;
      default: { const never: never = t.what; return never; }
    }
  };

  return {
    arrive() { if (caller) { caller.face(crew.here); caller.act('point'); } },

    tick(dt) {
      if ((look -= dt) <= 0) { look = 0.2; now = pressing(crew, now?.at ?? -1); }
      if (sim.t <= 0) return;
      const wrong = !!now && now.at !== 0 && crew.dousing && crew.aim?.i === 0;
      linger = wrong ? linger + dt : Math.max(0, linger - dt);
      if (!nudged && linger > 1.2 && sim.setbacks === 0) { nudged = true; if (caller && now) { caller.face(spot(now.at).at); caller.act('point'); } }


      if ((ember -= dt) <= 0) {
        ember = shift.low ? 0.9 : 0.5;
        for (const t of sim.threats()) {
          const [from, to] = path(t);
          if (from < 0 || to < 0 || t.share > 0.85) continue;
          const a = spot(from).src, b = spot(to).src, k = 0.2 + 0.6 * ((crew.onScene * 0.37 + to * 0.21) % 1);
          const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
          shift.burst('sparks', { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + 0.6, z: a.z + (b.z - a.z) * k },
            { count: 6, scale: 1.2, dir: { x: (b.x - a.x) / d, y: (b.y - a.y) / d + 0.4, z: (b.z - a.z) / d } });
        }
      }
    },

    on(e: SimEvent) {
      look = 0;
      switch (e.type) {
        case 'out': {
          if (sim.over) { rejoice(caller, crew.here); return false; }
          const safe = sim.hazards.find((h) => h.source === e.at && h.state === 'safe');
          if (safe && sim.burning && !cooled) { win(`${sim.cells[safe.at].label} safe`, sim.cells[e.at].label); return true; }
          return false;
        }
        case 'caught': {
          if (fallout(e.at, e.from)) return true;
          const s = spot(e.at);
          if (s.spec.form === 'window') shift.sound('glass_break', 0.5, s.src);
          lose(s.spec.form === 'roof' ? 'Fire on the roof!' : S.spread, s.spec.label, e.at);
          return true;
        }
        case 'soaked': win(v === 'dorm' ? S.won : 'Spread cut off', `${sim.cells[e.at].label} soaked`); return true;
        case 'cooled': cooled = true; win(S.won, `Now douse the ${name(sim.hazards.find((h) => h.at === e.at)?.source ?? 0)}`); return true;
        case 'blown': lose(S.lost, sim.cells[e.at].label, e.at, 'backfire'); shift.accent(3); return true;
        case 'saved': win(S.won, sim.cells[e.at].label); return true;
        case 'lost': lose(S.lost, sim.cells[sim.stakes.find((s) => s.at === e.at)?.catches ?? e.at].label, e.at); return true;
        case 'warn':
          if (e.what !== 'surge') return false;
          if (told === e.at && crew.dousing && crew.aim?.i === e.at) return true;
          told = e.at;
          shift.panel.callout('Reaction spiking!', WARN, `Water on the ${name(e.at)}`);
          shift.sound('gust', 0.7, spot(e.at).src);
          shift.burst('smoke', spot(e.at).src, { scale: 2.5, color: '#7fd36a' });
          return true;
        case 'held':
          if (sim.stakes.some((s) => s.at === e.at && s.state === 'live') && sim.cost(e.at) < 1.5) return true;
          win('Spike smothered', sim.cells[e.at].label); return true;
        case 'burst':
          shift.burst('smoke', spot(e.at).src, { scale: 3.5, color: '#7fd36a', count: 16 });
          lose('Reaction spiked!', sim.cells[e.at].label, e.at, 'backfire');
          return true;
        case 'freed': case 'fled': case 'wave': return false;
        default: { const never: never = e; return never; }
      }
    },

    goal() {
      if (sim.t <= 0 || !sim.burning) return undefined;
      if (now || sim.threats().some((t) => t.what !== 'spread')) calm = sim.t;
      if (sim.t - calm < 1) return undefined;
      return sim.burning === 1 && sim.cells[0].lit ? S.clear : 'Put out the remaining fires';
    },

    hint() {
      if (!crew.aim || !now) return undefined;
      const on = crew.aim.i;
      if (!sim.cells[on].lit) return 'Hold [E] until it’s soaked through';
      if (on === now.at || sim.threats().some((t) => t.at === on || (t.what === 'hazard' && sim.hazards.some((h) => h.at === t.at && h.source === on)))) return undefined;
      return `[H] Switch target · ${advice(now)}`;
    },

    bars(bars) {
      const out: Bar[] = [];
      const spiking = sim.surges.filter((g) => sim.cells[g.at].lit);
      for (const b of bars) {
        if (b.label === 'Next surge') {
          if (spiking.some((g) => sim.stakes.some((s) => s.at === g.at && s.state === 'live'))) continue;
          out.push({ ...b, label: 'Next spike' });
        } else out.push(b);
      }
      if (out.length < 5) {
        const k = sim.chains.find((c) => c.next < 0 && c.row.some((i) => sim.cells[i].lit) && c.row.some((i) => sim.cells[i].soaked > 0));
        const wet = k && sim.cells[k.row.find((i) => sim.cells[i].soaked > 0)!];
        if (k && wet) out.push({ label: `Firebreak: ${wet.label}`, value: clamp(wet.soaked / k.hold), color: COOL, text: `${Math.ceil(wet.soaked)}s` });
      }
      return out;
    },

    paint(fx) {
      if (sim.t <= 0 && crew.onScene < 1) return;
      for (const s of sim.stakes) if (s.state === 'live' && s.catches !== undefined && sim.cells[s.at].lit && !sim.cells[s.catches].burned) crew.mark(key(`s${s.catches}`), above(spot(s.catches).src, 2.2), 'shield');
      if (now && crew.aim && crew.aim.i !== now.at && sim.t > 0) {
        const s = spot(now.at), pulse = 1.7 + 0.25 * Math.sin(crew.onScene * 8);
        fx.frame(s.src.x, s.src.y + 0.8, s.src.z, pulse, now.t.share < 0.4 ? BAD : WARN, false);
      }
    },
  };

  function path(t: Threat): [number, number] {
    if (t.what === 'spread') return [sim.chains.find((k) => k.next === t.at)?.from ?? -1, t.at];
    if (t.what === 'hazard') return [sim.hazards.find((h) => h.at === t.at)?.source ?? -1, t.at];
    if (t.what === 'stakes') return [t.at, sim.stakes.find((s) => s.at === t.at)?.catches ?? -1];
    return [-1, -1];
  }
}
