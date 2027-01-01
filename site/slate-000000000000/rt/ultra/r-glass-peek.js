// Where rt/peek.js opens a window onto an authored interior, its thinning of clear glass wins over the close look
// of r-glass-balance.js, so the two never add up. Glass peek leaves alone keeps the close look. Stand-in rooms that
// peek removes are not drawn at all; the others keep the light of r-glass-inside.js.

/** Gives up the close look of clear glass as far as peek thins it. Code without peek comes back unchanged. */
export function yieldToPeek(code) {
  const hook = 'fn rglNear() -> f32 { return 1.0; }';
  if (!code.includes(hook) || !/\bfn peekAt\(/.test(code) || !/var<private> peekThin\b/.test(code)) return code;
  return code.replace(hook, 'fn rglNear() -> f32 { let k = peekAt(rglP, rglN, 2.0); return 1.0 - saturate(k * peekThin); }');
}

/** Call before peek wraps engine.draw, so that its joined shader passes through here. */
export function watchPeek(ctx) {
  const E = ctx.engine;
  if (!E?.draw) return;
  const draw = E.draw;
  E.draw = (shade, src, L) => draw(typeof shade === 'string' ? yieldToPeek(shade) : shade, src, L);
}
