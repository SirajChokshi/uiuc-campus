import { Shop, type Message } from './shop.ts';

const S = new Shop(), post = self as unknown as Worker;
const EVERY = 60;
let since = 0, running = false;

function flush() {
  const b = S.flush();
  if (!b) return;
  since = performance.now();
  const moved: ArrayBuffer[] = [];
  for (const f of [...(b.made ?? []).map((m) => m.fit), ...(b.shared ?? []).map((q) => q.s.fit)]) moved.push(f.row.buffer as ArrayBuffer, f.local.buffer as ArrayBuffer);
  post.postMessage(b, moved);
}
const turn = new MessageChannel();
turn.port1.onmessage = () => {
  S.step();
  if (S.urgent || S.idle || performance.now() - since > EVERY) flush();
  if (S.idle) running = false; else turn.port2.postMessage(0);
};
self.onmessage = (e: MessageEvent<Message>) => {
  S.hear(e.data);
  if (S.urgent || S.idle) flush();
  if (!running && !S.idle) { running = true; turn.port2.postMessage(0); }
};
