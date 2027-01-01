import type { Events } from './events.ts';
import type { Pipelines } from './pipelines.ts';
import { curtainAt, resting } from './seamless/doors-rest.ts';
import { raiseWalls } from './seamless/outlook-arrival.ts';
import { cutDropped, cutSeen, frameLoop, warmBegan } from './seamless/tripflow-frame.ts';
import type { GameEvents } from './types.ts';

const CUTS = ['player:teleport', 'interior:floor', 'interior:exit'] as (keyof GameEvents)[];

export function drawLoop(events: Events, pipes: Pipelines, render: () => void): () => void {
  let cut = false, warming = false, inside = false;
  const once = () => { if (inside) render(); };
  for (const e of CUTS) events.on(e, () => { cut = true; cutSeen(); });
  cover.loop = true;
  frameLoop(prepareCovered);
  return () => {
    const full = ((cut && curtain > 0.8) || cover.want.length > 0) && !warming;
    if (cut && !full && !warming) cutDropped();
    cut = false;
    if (!full) { if (warming || !resting()) pipes.draw(render); return; }
    raiseWalls();
    const asked = cover.want.splice(0);
    warming = inside = true;
    try { warmBegan(pipes.warm(once).finally(() => { warming = false; asked.forEach((f) => f()); })); } finally { inside = false; }
  };
}

let curtain = 0;
export const setCurtain = (opacity: number) => { curtain = opacity; curtainAt(opacity); };
export const covered = () => curtain > 0.8;

const cover = { loop: false, want: [] as (() => void)[] };
export function prepareCovered(): Promise<boolean> {
  return cover.loop ? new Promise((ok) => cover.want.push(() => ok(true))) : Promise.resolve(false);
}
