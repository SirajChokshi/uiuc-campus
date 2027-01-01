import type { Ctx } from '../../../core/types.ts';
import { fightCall, fighting as marked } from '../../police/entry-after/callout.ts';
import type { Notice } from '../entry-cues/notices.ts';
import { MOST, wrestleOf, type Wrestle } from '../entry-struggle/wrestle.ts';

const taken = new WeakSet<object>();
let fights = 0;

export const grabEcho = (t: string) => fights > 0 && t === 'Break free! Keep running!';

export const grabTaken = (status: object) => taken.has(status);

interface Foe { readonly body?: { officer?: boolean } }
interface Fight { readonly hostile?: readonly Foe[] }

export function watchGrab(ctx: Ctx, melee: Fight, show: (n: Notice) => () => void) {
  let on = false, status: object | null = null, off: (() => void) | null = null, shown = '';
  let hold: Wrestle | null = null;
  const fighting = () => !!melee.hostile?.some((f) => f.body?.officer);
  const hide = () => { off?.(); off = null; shown = ''; };
  const release = () => { on = false; hold = null; if (status) { taken.delete(status); fights--; } status = null; hide(); };
  const step = () => {
    const P = ctx.services.police, s = P?.status, now = ctx.time;
    const w = wrestleOf(melee);
    if (w?.on && w !== hold) {
      hold = w;
      const steps: [number, number] = [0, w.need];
      show({ id: 'wrestle', title: 'Break free', hint: 'Tap fast', key: 'jump', tone: 'danger', while: () => w.on && wrestleOf(melee) === w,
        fill: () => 1 - w.t / MOST, steps: () => { steps[0] = w.got; return steps; } });
    }
    if (!P || !s || !(fighting() || marked(s, now) || w?.on)) { release(); return; }
    if (s !== status) { if (status) taken.delete(status); else fights++; taken.add((status = s)); }
    const arrest = P.arrest ?? 0;
    let c: Pick<Notice, 'title' | 'hint' | 'key' | 'tone'> & { id: string } | null = null;
    if (!P.searching && !w?.on) {
      const k = fightCall(s, now, arrest);
      if (k) c = k;
      else if (k === undefined && arrest >= (shown === 'grab' ? 0.01 : 0.08)) c = { id: 'grab', title: 'Break free!', hint: 'Keep running', key: 'sprint', tone: 'danger' };
    }
    if ((c?.id ?? '') === shown) return;
    hide();
    if (!c) return;
    const id = (shown = c.id);
    off = show({ id: 'grab', title: c.title, hint: c.hint, key: c.key, tone: c.tone, while: () => shown === id, ...(c.tone === 'danger' ? { fill: () => P.arrest ?? 0 } : {}) });
  };
  ctx.events.on('melee:engage', (e) => { if ((e.fighter as Foe | undefined)?.body?.officer) { on = true; step(); } });
  for (const k of ['player:died', 'player:teleport', 'police:busted'] as const) ctx.events.on(k, release);
  return () => { if (on) step(); };
}
