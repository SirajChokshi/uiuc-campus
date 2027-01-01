import { dist } from '../../../graph.ts';
import type { Duel } from '../../../nstory/duel.ts';
import { drive, driveRate, footRate, go } from '../../../packs/story/beats.ts';
import type { Line } from '../../../packs/story/cast.ts';
import type { Cue, EnRoute } from '../../../packs/story/enroute.ts';
import { anim, attempt } from '../../../packs/story/hooks.ts';
import type { Stage } from '../../../packs/story/stage.ts';
import type { Arrival, Fair } from '../contract.ts';
import { also, heard, raceChip } from '../kit.ts';
import { dress, dressedFor, idle, type Visitor } from './dress.ts';
import { curtainFor, ROAD, roadFor, walkFor } from './lines.ts';
import { shapeOf, verdict } from './shape.ts';

function greet(f: Fair, v: Visitor, cheer: boolean) {
  v.greeted = true;
  if (!idle(f, v)) return;
  if (v.pose !== 'sit_ground') { v.p.face(f.st.here); if (cheer) v.p.gesture(anim(f.st.ctx, 'cheer_jump', 'cheer'), 2.5); }
  if (v.say) v.p.bark(v.say);
}

export const arrival: Arrival = {
  par: { drive: 30, walk: 10 },
  dress(f) { attempt(() => dress(f)); },

  drive(f) {
    const st = f.st, s = shapeOf(f), r = roadFor(f, s), route = st.route(st.here, f.gate.lane);
    const ok = (l: Line[] = []) => heard(st, l);
    const intro: Partial<Record<Cue, Line>> = {};
    for (const [c, l] of Object.entries(r.way.intro ?? {}) as [Cue, Line][]) if (ok([l]).length) intro[c] = l;
    const way = f.boost({ ...r.way, intro, miss: ok(r.way.miss), praise: Object.fromEntries(Object.entries(r.way.praise ?? {}).map(([c, l]) => [c, ok(l)])) });
    let laid: EnRoute | null = null, duel: Duel | null = null, got = 0, of = 0;

    const step = also(drive({
      to: f.gate, rush: true, par: driveRate(route), text: r.text, way, stunts: r.stunts,
      lines: ok([...r.lines, ...(r.rival.open && route.length >= 300 ? [r.rival.open] : [])]), then: ok(r.then), calls: r.calls.map(([k, l]): [number, Line[]] => [k, ok(l)]).filter(([, l]) => l.length),
      enter: (g) => { laid = duel = null; got = of = 0; g.s.data.duel = undefined; g.sound('race_start', 0.6); g.feel(0.3); },
    }), {
      tick: (g) => {
        const l = g.s.data.laid as { way: EnRoute | null } | undefined;
        if (l) laid = l.way;
        if (laid) { got = laid.got; of = laid.scored; }
      },
    });
    const raced = raceChip(f, step, { ...r.rival, open: undefined }, s.edge);
    return also(raced, {
      tick: (g: Stage) => {
        const d = g.s.data.duel as Duel | undefined;
        if (!d || d === duel) return;
        duel = d;
        if (r.toast) g.after(3.2, () => { if (g.s.data.duel === d && !d.over) g.s.hud.toast(r.toast, 3); });
      },
      done: (g) => {
        const v = verdict(f.ledger.arrival?.won ?? true, got, of, !!duel);
        f.ledger.arrival = v;
        g.s.note = `${f.theme.name} · ${v.note}`;
        if (v.choice === 'showboat') g.burst(g.here, 50);
      },
    });
  },

  walk(f) {
    const w = walkFor(f), set = dressedFor(f), tier = shapeOf(f).tier;
    let welcomed = false, hush = 0, talk: Line[] = [], t = 0;
    return also(go({
      at: f.lawn, with: [...f.riders, 'chip', f.last], radius: 5, par: footRate(dist(f.gate.lane, f.lawn), 1), text: w.text,
      icon: ROAD[f.host].look.icon ?? 'delivery', 
    }), {
      enter: (st) => {
        if (st.s.time !== undefined) { st.s.time += 15; st.s.data.given = (st.s.data.given || 0) + 15; }
        welcomed = false; hush = t = 0; talk = [w.set, ...w.later.map(([, l]) => l)]; },
      tick: (st, dt) => {
        if (!st.onFoot) return;
        hush -= dt; t += dt;
        if (talk.length && t > 0.5 && !st.busy && st.d(f.lawn) > 22) st.chat([talk.shift()!]);
        if (!set) return;
        for (const v of set.greeters) if (!v.greeted && st.d(v.p.at) < 13) { greet(f, v, true); st.burst(v.p.at, 10 + tier * 8); }
        if (!welcomed && st.d(f.lawn) < 24) {
          welcomed = true;
          st.sound('cheer', 0.4 + tier * 0.2, f.lawn);
          for (const v of set.guests) if (idle(f, v) && v.pose !== 'sit_ground' && v.pose !== 'dance') v.p.gesture('cheer', 2);
        }
        if (welcomed && hush <= 0) {
          const v = set.guests.find((q) => !q.greeted && q.say && st.d(q.p.at) < 16);
          if (v) { greet(f, v, false); hush = 1.5; }
        }
      },
      done: (st) => {
        st.sound(ROAD[f.host].sound, 0.6);
        if (set?.sign) st.burst(set.sign, 20 + tier * 20);
        for (const v of set?.greeters ?? []) if (idle(f, v)) v.p.stand('idle', f.lawn);
        set?.arrived?.();
      },
    });
  },

  curtain: (f) => curtainFor(f),
};
