

export function direct(app, C) {
  if (!C || !app.solo?.direct || C.cur === C.home) return null;
  const v = C.views.get(C.cur);
  return v ? { view: C.cur, t: v.tex, direct: true } : null;
}
