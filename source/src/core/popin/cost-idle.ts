
type Any = any;

export function whenLost(ro: Any, lost: (ro: Any) => void) {
  const gone = ro.onDispose, g = ro.geometry;
  if (typeof gone !== 'function' || ro._fadeWatched) return;
  ro._fadeWatched = true;
  const once = () => { g?.removeEventListener('dispose', once); lost(ro); };
  ro.onDispose = () => { gone.call(ro); once(); };
  g?.addEventListener('dispose', once);
}
