




const page = () => (globalThis.location ? new URLSearchParams(location.search) : null);
let asked = null;

const opt = (k) => (asked?.has(k) ? asked.get(k) : page()?.get(k)) ?? null;

export function askHangqueue(Q) { asked = Q ?? null; }

export const hangqueueOn = () => opt('hangqueue') !== '0';
export const forcedSurvey = () => opt('hangsurvey') || '';

export function spoil(s) {
  const how = forcedSurvey();
  if (!how) return s;
  if (how === 'none' || how === 'blind' || !s?.layers) return null;
  const hit = new Set(how.split(','));
  const layers = {};
  for (const [n, l] of Object.entries(s.layers)) layers[n] = how === 'stale' || hit.has(n) ? l.map((r) => ({ ...r, key: 'stale' })) : l;
  return { ...s, layers };
}
