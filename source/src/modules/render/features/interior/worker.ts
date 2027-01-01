import { Oven, type Ask } from './oven.ts';

const oven = new Oven(), post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = (e: MessageEvent<Ask>) => {
  try {
    const [a, t] = oven.run(e.data);
    if (a) post(a, t);
  } catch (err) { post({ id: e.data.id, err: String(err) }); }
};
