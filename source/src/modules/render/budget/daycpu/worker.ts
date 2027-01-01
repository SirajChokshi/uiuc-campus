import { answerer, buffersOf, type Parcel } from './parcel.ts';

const answer = answerer(), post = self as unknown as Worker;
self.onmessage = (e: MessageEvent<Parcel>) => { const p = answer(e.data); post.postMessage(p, buffersOf(p)); };
