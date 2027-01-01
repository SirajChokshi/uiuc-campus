import { Surveyor, buffersOf, decoderReady, type Question } from './surveyor.ts';

const S = new Surveyor(), post = self as unknown as Worker;
const answer = (q: Question) => { const r = S.ask(q); if (r) post.postMessage(r, buffersOf(r.space)); };
let waiting: Question[] | null = [];
void decoderReady.then(() => { const all = waiting!; waiting = null; all.forEach(answer); });
self.onmessage = (e: MessageEvent<Question>) => { if (waiting) waiting.push(e.data); else answer(e.data); };
