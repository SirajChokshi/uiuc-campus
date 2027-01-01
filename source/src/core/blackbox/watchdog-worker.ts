import { forget, note } from './watch.ts';

const TICK = 1000, HUNG = 8000, AGAIN = 5000;
const ctx = self as unknown as Worker;
let session = '', on = false, last = Date.now(), ticked = last, wrote = 0;

ctx.onmessage = ({ data }: MessageEvent<{ session?: string; on?: boolean }>) => {
  if (data.session) session = data.session;
  if (data.on !== undefined) on = data.on;
  last = Date.now();
  if (wrote) { wrote = 0; void forget(session); }
};

setInterval(() => {
  const now = Date.now(), gap = now - ticked;
  ticked = now;
  if (gap > TICK * 4 || gap < 0) { if (!wrote) last = now; return; }
  if (!on || !session || now - last < HUNG || (wrote && now - wrote < AGAIN)) return;
  wrote = now;
  void note({ session, ms: now - last, at: now });
}, TICK);
