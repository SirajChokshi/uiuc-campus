import type { Ctx } from '../../../core/types.ts';
import { fillPronouns, genderOf, voiceOf, type Gender, type GenderVoice } from '../../characters/api.ts';
import type { Agent } from '../../pedestrians/agent.ts';

interface Said { text?: string; ped?: Agent; gender?: Gender; voice?: GenderVoice }
function voiceFor(e: Said | undefined): { gender: Gender; voice: GenderVoice } | null {
  const a = e?.ped;
  if (!a?.npc?.indoor) return null;
  const gender = genderOf(a as Parameters<typeof genderOf>[0]) ?? genderOf(a.look);
  if (!gender) return null;
  const v = (a as { voice?: GenderVoice }).voice;
  return { gender, voice: v?.gender === gender ? v : voiceOf(gender, a.look?.seed ?? a.id) };
}

const fitted = new WeakSet<object>();
export function hookVoices(ctx: Ctx) {
  const ev = ctx.events;
  if (!ev?.emit || fitted.has(ev)) return;
  fitted.add(ev);
  const emit = ev.emit.bind(ev);
  ev.emit = ((k: string, e: Said) => {
    const w = k === 'ped:say' && e ? voiceFor(e) : null;
    if (w) { e.gender = w.gender; e.voice = w.voice; if (e.text) e.text = fillPronouns(e.text, w.gender); }
    return (emit as (k: string, e: Said) => void)(k, e);
  }) as typeof ev.emit;
}

const turns = new WeakMap<object, number>();
const talking = new WeakSet<object>();
export function hookHostTalk(sim: object | null) {
  if (!sim || talking.has(sim)) return;
  const s = sim as { npcLine?: (a: Agent) => string };
  if (!s.npcLine) return;
  talking.add(sim);
  const line = s.npcLine.bind(sim);
  s.npcLine = (a) => {
    const l = a.npc?.opts.lines;
    if (!l?.length || a.look.role !== 'wcs_stand') return line(a);
    const n = turns.get(a) ?? 0;
    turns.set(a, n + 1);
    return l[n % l.length];
  };
}
