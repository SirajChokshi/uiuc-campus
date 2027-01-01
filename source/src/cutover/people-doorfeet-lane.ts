

import { sides } from '../core/hillclimb/walkin-cam-sides.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { along } from './door-geom.ts';
import { doorprep } from './doorprep.ts';
import { isInside } from './doorprep-people.ts';

export const NAME = 'people-doorfeet';

export const doorFeetAsked = (q: URLSearchParams | null | undefined) =>
  !q || (q.get(NAME) !== '0' && !(new URLSearchParams(q.get('eng') ?? '').get('off') ?? '').split(/[+.,\s]+/).includes(NAME));

export function outdoorsAt(v: Any, x: number, y: number, z: number) {
  if (sides.among?.(x, y + 1, z)) return false;
  if (v.holds) return !v.holds(x, y + 1, z);
  const o = v.spec?.openings?.[0];
  return !o || along(o, x, z) >= -(o.deep ?? 0);
}

const drawnOut = (V: Any, root: Any) => V.routes(root) || (!!V.routing && !!V.F?.shared?.(root));

function indoorRoot(V: Any, root: Any) {
  if (isInside(root)) return true;
  const v = V.shown, k = v.spec?.side?.(root, root, false) ?? V.sideOf(root);
  return k === 'inside' || k === 'none';
}

function streetOf(V: Any, root: Any) {
  return indoorRoot(V, root) ? 0 : drawnOut(V, root) ? 2 : 1;
}
let frame: Any = null, crowdRoot: Any = null, crowdIs = 0;
function cached(V: Any, root: Any) {
  if (frame !== V.F || !frame || crowdRoot !== root) { frame = V.F; crowdRoot = root; crowdIs = streetOf(V, root); }
  return crowdIs;
}

export function takesBlob(V: Any, root: Any, x: number, y: number, z: number) {
  return !!V.shown && cached(V, root) === 2 && outdoorsAt(V.shown, x, y, z);
}

const took = (B: number[], s: Any) => {
  for (let i = 0; i < B.length; i += 4) if (Math.abs(B[i] - s.x) < 0.01 && Math.abs(B[i + 2] - s.z) < 0.01) return true;
  return false;
};

export function keepsPose(V: Any, s: Any, scene: Any, crowd: Any, blobs: number[]) {
  if (!V.shown) return false;
  const b = s.who;
  let root = b?.object ?? crowd;
  if (!root) return false;
  while (root.parent && root.parent !== scene) root = root.parent;

  if (!s.hero && crowd && cached(V, crowd) !== 2) return false;
  if (root !== crowd && !b?.shared && streetOf(V, root) !== 2) return false;
  if (root !== crowd && b?.shared && (!crowd || isInside(root)) && indoorRoot(V, root)) return false;
  if (!s.hero && took(blobs, s)) return true;
  if (!s.hero && blobs.length >= 4 * 24) return false;
  return outdoorsAt(V.shown, s.x, s.y, s.z);
}

export const lane: Lane = {
  start(ctx: Ctx) {
    const q = ctx.config.params;
    if (!doorFeetAsked(q) || !doorprep.usable) return;
    const sw = cut.engine?.app?.switch?.(NAME);
    const S: Any = ctx.services;
    let crowd: Any = null;
    doorprep.feet = {
      on: () => sw?.on !== false,
      blob: takesBlob,
      pose: (V, s, blobs) => keepsPose(V, s, ctx.scene, (crowd ??= S.characters?.drawn?.()?.crowds?.root), blobs),
    };
  },
};
