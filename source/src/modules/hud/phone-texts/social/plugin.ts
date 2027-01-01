import { inTransit } from '../../../../core/seamless/lock.ts';
import type { ActivitiesService } from '../../../activities/api.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { surveyor } from './around.ts';
import { PREFIX } from './cast.ts';
import { Chat } from './chat.ts';
import { LINES } from './lines.ts';
import { picker } from './picker.ts';
import { Scheduler, veteran, type Saved } from './scheduler.ts';
import { watch } from './watch.ts';

const KEY = 'life';

export default plugin({
  order: 80,
  install({ os }) {
    const { ctx, phone } = os, S = ctx.services, M = phone.messages, q = ctx.config.params;
    const acts = () => S.activities as (ActivitiesService & { enRoute?: boolean; introAt?: number }) | undefined;
    const flag = (k: string) => Number(ctx.state.flags[k]) || 0;
    const pick = picker(os);
    pick.hook();

    const arts = (M as { arts?: unknown }).arts;
    const moods = () => {
      const h = phone.hour(), w = S.env?.weather, out: string[] = [];
      if (h >= 23 || h < 5) out.push('night');
      if (w === 'rain' || w === 'storm') out.push('rain');
      else if ((w === 'clear' || w === 'cloudy') && h >= 10 && h < 18) out.push('sunny');
      return out;
    };
    const chat = new Chat({
      messages: M,
      photos: () => phone.photos.list,
      photo: (id) => phone.photos.get(id),
      around: surveyor(ctx),
      moods,
      drawn: (art) => !(arts instanceof Map) || arts.has(art),
      canChoose: pick.can, choose: pick.open,
      rand: Math.random,
    }, LINES);

    let ahead = 0;
    const now = () => phone.played + ahead;
    const engaged = () => { const A = acts(); return !!A?.objective && !A.enRoute; };
    const sched = new Scheduler({
      now,
      free: () => phone.idle && !phone.isOpen && !S.homes?.busy && !inTransit(ctx) && !S.player?.melee?.hostile?.length && !((S.police?.level ?? 0) > 0),
      intro: () => { const A = acts(); return A?.active?.kind === 'intro' || (typeof A?.introAt === 'number' && A.introAt >= 0); },
      open: (who, idle) => chat.open(who, idle),
      moods: () => (phone.prefs.quiet ? null : moods()),
      send: (x, vars) => chat.start(x, vars),
      save: (s) => phone.store(KEY, s),
      rand: Math.random,
    }, LINES, phone.load<Saved | null>(KEY, null), veteran(phone.played, flag('hud.completed'), S.activities?.reputation?.level ?? 1));
    chat.sched = sched;
    chat.register();
    chat.resume();

    for (const t of M.threads) {
      if (t.contact.id.startsWith(PREFIX)) continue;
      const m = t.messages.findLast((x) => !x.mine);
      if (m) sched.other(m.at);
    }
    ctx.events.on('phone:message', (e) => { if (!e.contact.startsWith(PREFIX)) sched.other(); });
    ctx.events.on('phone:open', pick.hook);
    M.onChange((id) => chat.watch(id));

    const live = !ctx.config.capture || q.has('social');
    if (q.has('social')) (globalThis as { lifeSocial?: unknown }).lifeSocial = {
      chat, sched, lines: LINES, skip(s: number) { for (let i = 0; i < s; i++) { ahead++; step(1); } },
    };
    const look = live ? watch({
      on: (k, f) => ctx.events.on(k, f),
      hour: () => phone.hour(),
      weather: () => S.env?.weather ?? 'clear',
      out: () => !S.homes?.current,
      busy: engaged,
      money: (v) => phone.fmt.money(v),
    }, (e) => sched.note(e)) : () => {};
    const step = (dt: number) => { look(dt); sched.tick(dt); };

    let acc = 0;
    return live ? { tick(dt: number) { if ((acc += dt) < 1) return; step(acc); acc = 0; } } : undefined;
  },
});
