import { serveField, type FieldMsg, type FieldReply } from './ground-field-serve.ts';

const ctx = self as unknown as Worker, serve = serveField();
ctx.onmessage = ({ data }: MessageEvent<FieldMsg>) => {
  try {
    const page = serve(data);
    if (page) ctx.postMessage(page satisfies FieldReply);
  } catch (err) { ctx.postMessage({ err: String((err as Error)?.stack ?? err) } satisfies FieldReply); }
};
