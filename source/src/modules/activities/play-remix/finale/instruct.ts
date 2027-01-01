import { linger, readTime } from '../../nstory/flow.ts';
import { parseLine, type Line } from '../../packs/story/cast.ts';
import { lineTime } from '../../packs/story/rules.ts';
import type { Stage } from '../../packs/story/stage.ts';

interface Voice { queue: [string, string][]; filler: boolean; left: number; full: number; banterAt: number }

const NOTICE = 9;

const held = new WeakMap<object, { until: number; text: string }>();
const voice = (st: Stage) => { const v = st as unknown as Voice; return Array.isArray(v.queue) ? v : null; };

export const instructing = (st: Stage) => (held.get(st)?.until ?? -1) > st.s.elapsed;

export const noticeFor = (speed: number) => Math.min(260, Math.max(130, Math.abs(speed) * NOTICE));

export function instruct(st: Stage, line: Line | undefined, keep = false, slack = 0) {
  if (!line) return;
  const v = voice(st);
  if (!v) { if (keep) st.carry([line]); else st.chat([line]); return; }
  const l = parseLine(line), now = st.s.elapsed, was = held.get(st);
  if (was && was.until - now > 1.5 && keep && !v.filler) {
    const at = v.queue.findIndex((q) => q[1] === was.text) + 1;
    v.queue.splice(at, 0, l);
    guard(st, v, was.until + lineTime(l[1]), l[1]);
    return;
  }
  const rest = keep && !v.filler ? v.queue.slice(0, 2) : [];
  const least = v.filler ? linger(v.full, v.left) : Math.max(0, Math.min(v.left, Math.max(readTime(v.full), 2.2) - (v.full - v.left)));
  v.left = v.left <= slack ? Math.max(0, v.left) : Math.max(least, Math.min(v.left, slack));
  v.queue = [l, ...rest];
  guard(st, v, now + v.left + lineTime(l[1]), l[1]);
}

function guard(st: Stage, v: Voice, until: number, text: string) {
  v.filler = false;
  v.banterAt = Math.max(v.banterAt, until);
  held.set(st, { until, text });
}

export function remark(st: Stage, line: Line | undefined, follow = false) {
  if (!line) return;
  const v = voice(st);
  if (!v || !instructing(st)) { st.chat([line]); return; }
  if (follow && v.queue.length < 2) v.queue.push(parseLine(line));
}

export function unsay(st: Stage, line: Line | undefined) {
  const v = voice(st);
  if (!v || !line) return false;
  const text = parseLine(line)[1], i = v.queue.findIndex((q) => q[1] === text);
  if (i < 0) return false;
  v.queue.splice(i, 1);
  const was = held.get(st);
  if (was) was.until -= lineTime(text);
  return true;
}
