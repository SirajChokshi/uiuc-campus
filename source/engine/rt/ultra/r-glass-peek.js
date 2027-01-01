

export function yieldToPeek(code) {
  const hook = 'fn rglNear() -> f32 { return 1.0; }';
  if (!code.includes(hook) || !/\bfn peekAt\(/.test(code) || !/var<private> peekThin\b/.test(code)) return code;
  return code.replace(hook, 'fn rglNear() -> f32 { let k = peekAt(rglP, rglN, 2.0); return 1.0 - saturate(k * peekThin); }');
}

export function watchPeek(ctx) {
  const E = ctx.engine;
  if (!E?.draw) return;
  const draw = E.draw;
  E.draw = (shade, src, L) => draw(typeof shade === 'string' ? yieldToPeek(shade) : shade, src, L);
}
