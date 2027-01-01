
import type { Part, Pending, Stage } from '../action/stage.ts';
import { SOUNDS } from '../catalog.ts';
import type { PlayOpts } from '../mixer.ts';
import { Arbiter } from './arbiter.ts';
import { CUES, VOLUME, soundOf, type Cue } from './cues.ts';

const BY_NAME = new Map<string, Cue>(CUES.map((c) => [soundOf(c), c]));
const MENU: Record<string, Cue> = { phone_open: 'open', phone_close: 'lock', back: 'back', hover: 'move', click: 'tap', tab: 'toggle' };
const AUTO = new Set(['click', 'open', 'close', 'phone_open', 'phone_close']);
const AHEAD: Cue[] = ['receive', 'notify', 'open', 'lock', 'tap', 'move', 'send', 'pay', 'success'];
const PAID = 0.4;

const drop = (list: Pending[], f: (q: Pending) => boolean) => {
  for (let i = list.length - 1; i >= 0; i--) if (f(list[i])) list.splice(i, 1);
};

const spends = (q: Pending) => q.fam === 'money' && q.def.name === 'pay' && !q.o.at;
const isMoney = (q: Pending) => q.fam === 'money';

export function phoneSounds({ ctx, m }: Pick<Stage, 'ctx' | 'm'>): Part {
  const arbiter = new Arbiter();
  let asked: { cue: Cue; o: PlayOpts; menu?: Pending }[] = [];
  let warmed = false, paidAt = -Infinity, spentAt = -Infinity;

  return {
    request(def, o) {
      if (o.at) return false;
      const cue = BY_NAME.get(def.name);
      if (cue) { asked.push({ cue, o }); return true; }
      if (!Object.hasOwn(MENU, def.name)) return false;
      const phone = ctx.services?.phone;
      if (!phone || (def.name !== 'phone_open' && (!phone.isOpen || ctx.state?.paused))) return false;
      asked.push({ cue: MENU[def.name], o: { volume: VOLUME }, menu: { fam: 'ui', def, o } });
      return true;
    },
    settle(queue, held) {
      const phone = ctx.services?.phone;
      if (!phone && !asked.length) return;
      if (!warmed) { warmed = true; m.prewarm?.(AHEAD.map((c) => SOUNDS.get(soundOf(c))!)); }
      const now = m.ac.currentTime, on = phone?.prefs?.sounds !== false;
      if (now - spentAt < PAID) drop(queue, spends);
      if (!on && phone?.isOpen && !ctx.state?.paused) drop(queue, (q) => q.fam === 'ui' && q.def.name === 'click');
      let list = asked;
      if (list.length) asked = [];
      if (list.length && !phone?.isOpen && !list.some((a) => a.menu?.def.name === 'phone_close')) {
        for (const a of list) if (a.menu) held.push(a.menu);
        list = list.filter((a) => !a.menu);
      }
      if (list.length) {
        drop(queue, (q) => q.fam === 'ui' && AUTO.has(q.def.name));
        drop(held, (q) => q.fam === 'ui' && q.def.name === 'click');
        const elsewhere = held.some((q) => q.fam === 'ui') || queue.some((q) => q.fam === 'stinger' || q.fam === 'ui');
        const cues: Cue[] = [];
        for (const { cue, menu } of list) {
          if (menu && !on) continue;
          if (elsewhere && (cue === 'tap' || (menu && (cue === 'open' || cue === 'lock')))) continue;
          if (cue === 'pay') {
            const other = (q: Pending) => isMoney(q) && !spends(q);
            if (now - paidAt < PAID || queue.some(other) || held.some(other)) continue;
            drop(queue, spends); drop(held, spends);
            spentAt = now;
          }
          cues.push(cue);
        }
        for (const h of arbiter.choose(cues, now)) {
          const o = list.find((a) => a.cue === h.cue)!.o;
          m.play(SOUNDS.get(soundOf(h.cue))!, { ...o, volume: (o.volume ?? VOLUME) * h.level, ...(h.delay > 0 && { delay: h.delay }) });
        }
      }
      if (queue.some(isMoney) || held.some(isMoney)) paidAt = now;
    },
  };
}
