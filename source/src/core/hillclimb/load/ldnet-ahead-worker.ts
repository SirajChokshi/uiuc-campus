import { Queue, type Order } from './ldnet-ahead-queue.ts';

const scope = self as unknown as Worker;
const queue = new Queue((id, buf) => scope.postMessage({ id, buf }, buf ? [buf] : []));
scope.onmessage = ({ data }: MessageEvent<Order>) => queue.take(data);
