import { Engine, type Ask } from './engine.ts';
import { Vorbis } from './vorbis.ts';

let engine: Engine | null = null;
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = (e: MessageEvent<{ id: number; rate: number; ask: Ask }>) => {
  const { id, rate, ask } = e.data;
  try {
    engine ??= new Engine(rate, Vorbis.open);
    const out = engine.handle(ask);
    const ch = Array.isArray(out) ? out : out && typeof out === 'object' && 'ch' in out ? out.ch : [];
    post({ id, out }, ch.map((c) => c.buffer as ArrayBuffer));
  } catch (err) { post({ id, error: String(err) }); }
};
