import type { Clip } from '../../anims.ts';
import { clamp } from '../../motionfx/pose.ts';

export const isReact = (n: string) => n.startsWith('react_');

const SLOTS = ['punch', 'punch2', 'guard', 'hit', 'down', 'get_up', 'cower', 'stagger', 'startle', 'flinch', 'duck', 'shove', 'gasp', 'stumble'];
export const ALTS: Record<string, readonly string[]> = {
  stagger: ['react_guard_hit'],
  punch: ['react_swing', 'react_chain'],
  punch2: ['react_swing2', 'react_chain2'],
};

export const WAYS: Record<string, readonly string[]> = {
  hit: ['react_hit_fwd', 'react_hit2', 'react_hit3'],
  react_guard_hit: ['react_guard_hit_left', 'react_guard_hit_right'],
  down: ['react_down_fwd'],
  get_up: ['react_get_up_fwd'],
};
export const VARIED = new WeakMap<Clip['pose'], Clip[]>();

export const TAKEN = new WeakSet<Clip['pose']>();

type Take = { clip: Clip; meta: Readonly<Record<string, unknown>> };

function fit(t: Take, like: Clip, name = like.name): Clip {
  const c = t.clip, dur = like.dur;
  TAKEN.add(c.pose);
  const frames = Math.round(clamp(dur * (like.loop ? 12 : like.name === 'get_up' || like.name.startsWith('punch') ? 40 : 30), 12, like.loop ? 24 : 48));
  return { ...like, name, dur, frames, pose: c.pose };
}

export function reactTakes(list: Clip[], got: ReadonlyMap<string, Take>): Clip[] {
  const out = new Map(list.map((c) => [c.name, c]));
  const pair = got.has('react_down') && got.has('react_get_up');
  const ahead = got.has('react_down_fwd') && got.has('react_get_up_fwd');
  const vary = (c: Clip, like: Clip) => {
    if (!ahead && (c.name === 'down' || c.name === 'get_up')) return;
    const more = (WAYS[c.name] ?? []).flatMap((v) => { const x = got.get(v); return x ? [fit(x, like, v)] : []; });
    if (more.length) VARIED.set(c.pose, more);
  };
  for (const s of SLOTS) {
    const t = got.get(`react_${s}`), like = out.get(s);
    if (!t || !like || ((s === 'down' || s === 'get_up') && !pair)) continue;
    const c = fit(t, like);
    out.set(s, c); vary(c, like);
    for (const a of ALTS[s] ?? []) { const alt = got.get(a); if (alt) { const x = fit(alt, like, a); out.set(a, x); vary(x, like); } }
  }
  const dodge = got.get('react_dodge');
  if (dodge) out.set('react_dodge', fit(dodge, { name: 'react_dodge', dur: 0.75, loop: false, fade: 0.18, upper: true, pose: dodge.clip.pose }));
  return [...out.values()];
}
