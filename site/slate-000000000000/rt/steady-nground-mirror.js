// Keeps the screen reflection on still water (ultra/wpond2-ssr.js) across a change of frame size.
// The trace lives in a texture of fixed size that survives a resize, and water reads it back by world position.
// Dropping it on resize showed one frame of the coarser grid reflection each time dynamic resolution stepped.
// Here the frame after a resize reads the last trace at the size it was drawn.
// ?off=steady-nground-mirror (eng=off%3Dsteady-nground-mirror) at load drops it as before.

export const NAME = 'steady-nground-mirror';

/** Remembers the size of the last trace. Returns null when switched off. */
export function heldSize(app) {
  const sw = app.switch?.(NAME) ?? { on: !app.off?.has?.(NAME) };
  if (!sw.on) return null;
  return {
    w: 1, h: 1,
    drew(w, h) { this.w = w; this.h = h; },
  };
}
