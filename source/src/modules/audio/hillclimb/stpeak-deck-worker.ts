import { Vorbis } from '../adaptive/vorbis.ts';
import { Decks, type Ask } from './stpeak-deck.ts';

const decks = new Decks((b) => Vorbis.open(b));

self.onmessage = (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data, w = self as unknown as Worker;
  try {
    const out = decks.handle(ask);
    w.postMessage({ id, out }, Array.isArray(out) ? out.map((c) => c.buffer as ArrayBuffer) : []);
  } catch { w.postMessage({ id, out: null }); }
};
