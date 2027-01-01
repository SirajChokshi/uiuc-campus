


export const NAME = 'steady-nground-mirror';

export function heldSize(app) {
  const sw = app.switch?.(NAME) ?? { on: !app.off?.has?.(NAME) };
  if (!sw.on) return null;
  return {
    w: 1, h: 1,
    drew(w, h) { this.w = w; this.h = h; },
  };
}
