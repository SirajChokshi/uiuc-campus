import { breathOf } from '../../player/bugwalk/breath.ts';
import { cap, device, h, set, show } from '../dom.ts';
import './breathcue.css';

const LESSONS = 3;

interface Cue { bars: HTMLElement; mark: HTMLElement; tag: HTMLElement; goal: number; key: string; taught: number }
const cues = new WeakMap<HTMLElement, Cue>();

function make(fill: HTMLElement): Cue {
  const bar = fill.parentElement!, bars = bar.parentElement!;
  const mark = h('u', 'gc-breath-mark'), tag = h('div', 'gc-breath');
  bar.append(mark); bars.append(tag);
  const c = { bars, mark, tag, goal: 0, key: '', taught: 0 };
  cues.set(fill, c);
  return c;
}

export function breathCue(fill: HTMLElement, player: object | undefined) {
  const b = breathOf(player), goal = b?.goal ?? 0;
  let c = cues.get(fill);
  if (!c) { if (!goal) return; c = make(fill); }
  if (c.goal !== goal) {
    if (!goal && c.key && c.key !== 'wait') c.taught++;
    if (!goal) c.key = '';
    c.goal = goal;
    c.bars.classList.toggle('winded', goal > 0);
    show(c.tag, goal > 0);
    c.mark.style.left = `${goal}%`;
  }
  if (!goal) return;
  const key = b!.ready && c.taught < LESSONS ? (device.pad ? 'pad' : 'keys') : 'wait';
  if (key === c.key) return;
  c.key = key;
  c.tag.classList.toggle('ready', key !== 'wait');
  if (key === 'wait') set(c.tag, 'Out of breath');
  else c.tag.replaceChildren('Press', cap('sprint'), 'again to sprint');
}
