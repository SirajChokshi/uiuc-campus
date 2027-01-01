import { core } from './r-tod-gi-core.js';

const handle = core();
onmessage = ({ data: m }) => {
  if (m.op === 'hello') { postMessage({ hello: true }); return; }
  handle(m).then((r) => { if (m.n) postMessage({ n: m.n, ...(r?.[0] ?? {}) }, r?.[1] ?? []); },
    (e) => { if (m.n) postMessage({ n: m.n, error: String(e?.message ?? e) }); });
};
