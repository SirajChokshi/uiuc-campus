import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { onTrip, samples } from '../../../core/seamless/tripcalm.ts';
import type { Ctx } from '../../../core/types.ts';
import { aura, basketballs, courtLines, disc, football, goalposts, hoop, pennant, Props, rack, Scoreboard, tee, trail, volleyball, volleyNet } from '../packs/pastimes/props.ts';
import { DISC, HOOPS } from '../packs/pastimes/rules.ts';
import { reachOf } from '../play-world/sight.ts';



export interface Near { kind: string; at: XZ; net?: { span: number; hw: number; own: boolean } }

const WALK = 60;

type Make = (P: Props) => unknown;
const board: Make = (P) => new Scoreboard(P, P.root, 'Score').show('0', '', '');
const lines: Make = (P) => courtLines(P, P.root, () => 0, 3, 2);
const glow: Make = (P) => { aura(P, 1); trail(P, 2, 0xffffff); };

function makers(g: Near): Make[] {
  switch (g.kind) {
    case 'basketball': return [
      (P) => hoop(P, P.root),
      (P) => { const b = basketballs(P); b.one(false); b.many(false, 2, P.root); },
      (P) => rack(P, HOOPS.perRack, P.parts(), 0, 0, 0, 0),
      (P) => P.halo(0.8, 0xffffff, 0.1, P.root, 0.25),
      board, lines,
    ];
    case 'field_goals': return [
      (P) => goalposts(P, P.root), (P) => { football(P); tee(P); pennant(P); },
      (P) => P.halo(1.1, 0xffffff, 0.1), board, lines,
    ];
    case 'disc_catch': return [
      (P) => { disc(P).visible = true; pennant(P); }, glow,
      (P) => { P.halo(DISC.reach, 0xffffff, 0.14, P.root, 0.16); P.halo(1, 0xffffff, 0.05, P.root, 0); },
      board, lines,
    ];
    case 'volleyball': {
      const n = g.net;
      return [
        (P) => { if (n) volleyNet(P, P.root, n.span, Math.min(n.hw, n.span - 0.8), !n.own); },
        (P) => { volleyball(P, 0.17); pennant(P); }, glow,
        (P) => { P.halo(1.3, 0xffffff, 0.13, P.root, 0.25); P.halo(1.3, 0xffffff, 0.09, P.root, 0); P.halo(0.6, 0xffffff, 0.1, P.root, 0.2); P.halo(0.55, 0xffffff, 0.08, P.root, 0); },
        board, lines,
      ];
    }
    default: return [];
  }
}

const made = new Set<string>();
let sample: Props | null = null;

export const dropSample = () => {
  if (!sample) return;
  samples.delete(sample.root);
  sample.dispose();
  sample = null;
};

export function gearAhead(ctx: Ctx, list: readonly Near[], x: number, z: number) {
  const reach = reachOf(ctx).load + WALK;
  const due = list.filter((g) => !made.has(g.kind) && Math.hypot(g.at[0] - x, g.at[1] - z) < reach);
  if (!due.length) return null;
  const todo: Make[] = due.flatMap((g) => [...makers(g), () => made.add(g.kind)]);
  const P = (sample ??= new Props(ctx.config.quality));
  return (ms: number) => {
    const end = performance.now() + ms;
    while (todo.length && performance.now() < end) todo.shift()!(P);
    P.root.traverse((o: THREE.Object3D) => {
      const geo = (o as THREE.Mesh).geometry;
      if (geo && !geo.boundingSphere) geo.computeBoundingSphere();
      if (geo && !geo.boundingBox) geo.computeBoundingBox();
    });
    P.hush();
    samples.add(P.root);
    return todo.length > 0;
  };
}

let games: () => Near[] = () => [];
let joined = false;
export function prepareGear(ctx: Ctx, list: () => Near[]) {
  games = list;
  if (joined) return;
  joined = true;
  onTrip((t) => gearAhead(ctx, games(), t.x, t.z), dropSample);
}
