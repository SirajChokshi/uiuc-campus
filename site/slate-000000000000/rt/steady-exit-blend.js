// Whether a landmark may blend the picture. The temporal blend carries the old picture along, and where a lamp post
// moved aside it left a copy of the post on the landmark. Only the depth repair of app.edgeDepth rejects that
// history. Without it, a landmark dithers or climbs in steps.

import { GH, GW } from './steady-cover-fade-blend.js';

/** Whether the depth repair runs on this grid. It can report that it runs while it leaves a grid of another shape alone. */
export function depthGuarded(app) {
  const B = app.coverFadeBlend;
  if (B?.grid?.length !== GW * GH * 4 || typeof B.clear !== 'function' || typeof B.mark !== 'function' || typeof B.send !== 'function') return false;
  const d = app.edgeDepth?.stats?.();
  return !!d && d.on === true && d.patched > 0 && d.runs > 0;
}

/** Keeps the blend of landmark pieces to the guarded one. `mine(id)`: whether piece id belongs to a landmark. */
export function landmarkBlend(app, mine) {
  const F = app.coverFade;
  if (!F) return;
  // A handover ended from outside may be finished in the blend before the fade engine says whose it is.
  const ours = new Map();
  let ending = null;
  F.mayBlend = (id, B = app.coverFadeBlend) => !(ending ?? mine(id)) || (B === app.coverFadeBlend && depthGuarded(app));
  F.landmark = mine;
  const within = (landmark, go) => {
    const was = ending;
    ending = landmark;
    try { return go(); } finally { ending = was; }
  };
  const guardCut = () => {
    const edges = app.coverFadeSetup?.edges;
    if (!edges?.cut || edges.cut.landmarks) return;
    const cut = edges.cut;
    edges.cut = function (boxes, ...rest) {
      if (ending && !depthGuarded(app)) return;
      return cut.call(this, boxes, ...rest);
    };
    Object.assign(edges.cut, cut);
    edges.cut.landmarks = true;
  };
  guardCut();
  if (F.hand && F.end) {
    const hand = F.hand, end = F.end;
    F.hand = function (inList = [], outList = [], ...rest) {
      guardCut();
      const piece = [...(inList ?? []), ...(outList ?? [])].find((e) => mine(e.piece))?.piece;
      const id = within(piece !== undefined, () => hand.call(this, inList, outList, ...rest));
      if (piece !== undefined) {
        for (const [k, p] of ours) if (!F.busy(p)) ours.delete(k);
        ours.set(id, piece);
      }
      return id;
    };
    F.end = function (id, ...rest) {
      const landmark = ours.delete(id);
      return within(landmark, () => end.call(this, id, ...rest));
    };
  }
  const A = app.coverFadeSetup?.api, dropping = A?.dropping;
  if (dropping) A.dropping = function (id, ...rest) { return within(mine(id), () => dropping.call(this, id, ...rest)); };
}
