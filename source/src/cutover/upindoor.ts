

type Any = any;

export const upscaledIndoors = (app: Any): boolean => {
  const u = app?.up2;
  return !!u && !!(typeof u.composed === 'boolean' ? u.composed : u.active);
};

export function configure(app: Any, spec: string | null): boolean {
  if (!app?.up2) return false;
  if ((spec === 'off' || spec === '0') && 'rests' in app.up2) app.up2.rests = false;
  return true;
}
