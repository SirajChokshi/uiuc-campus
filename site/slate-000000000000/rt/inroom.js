// While the game composes the frame itself (`app.solo`) and its 'late' hook only reads the image (`solo.direct`),
// that hook is given the image in whichever target the last stage left it, so the engine need not copy it home.

/** The target to hand a direct 'late' hook, or null to bring the image home as usual. */
export function direct(app, C) {
  if (!C || !app.solo?.direct || C.cur === C.home) return null;
  const v = C.views.get(C.cur);
  return v ? { view: C.cur, t: v.tex, direct: true } : null;
}
