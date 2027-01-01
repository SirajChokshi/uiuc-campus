let ch = null;
const post = (m) => { try { (ch ??= new BroadcastChannel('first2-enc')).postMessage(m); } catch {} };
let t0 = 0;
export const encBegin = () => { t0 = performance.now(); post({ busy: 1 }); };
export const encEnd = (n) => post({ busy: 0, ms: performance.now() - t0, n });
