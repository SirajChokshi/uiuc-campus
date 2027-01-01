// Keeps scenery pipelines split and of usual size when the survey they are planned from is stale or missing
// (ultra/hangqueue-plan.js, ultra/hangqueue-blend.js).
// Switches, on the page or in the engine's query:
//   ?hangqueue=0            the earlier fallback, which builds the full scenery shader
//   ?hangsurvey=none        tests: ignore the survey
//   ?hangsurvey=stale       tests: every layer's record is out of date
//   ?hangsurvey=<layer>,..  tests: those layers' records are out of date
//   ?hangsurvey=blind       tests: ignore the survey and what the engine remembers of earlier ones

const page = () => (globalThis.location ? new URLSearchParams(location.search) : null);
let asked = null;

const opt = (k) => (asked?.has(k) ? asked.get(k) : page()?.get(k)) ?? null;

/** Called once with the engine's query. */
export function askHangqueue(Q) { asked = Q ?? null; }

export const hangqueueOn = () => opt('hangqueue') !== '0';
export const forcedSurvey = () => opt('hangsurvey') || '';

/** The survey `s` as a test asks to see it. */
export function spoil(s) {
  const how = forcedSurvey();
  if (!how) return s;
  if (how === 'none' || how === 'blind' || !s?.layers) return null;
  const hit = new Set(how.split(','));
  const layers = {};
  for (const [n, l] of Object.entries(s.layers)) layers[n] = how === 'stale' || hit.has(n) ? l.map((r) => ({ ...r, key: 'stale' })) : l;
  return { ...s, layers };
}
