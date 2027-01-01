

export const LAPSE = 2500, MOST = 6000;
const ALIVE = 1000;

export function encHold(Channel = globalThis.BroadcastChannel, now = () => performance.now()) {
  let until = 0, wake = null, since = 0, ch = null, running = false, asked = false;
  try {
    ch = Channel ? new Channel('stall-enc') : null;
    ch?.unref?.();
    if (ch) ch.onmessage = ({ data: m }) => {
      if (!m || m.hold === undefined) return;
      until = m.hold ? now() + LAPSE : 0;
      if (!m.hold) { since = 0; wake?.(); }
      else if (m.ask) { asked = running; ch.postMessage({ ack: m.ask, busy: running ? 1 : 0 }); }
    };
  } catch {}
  return {
    get held() { return now() < until; },
    set running(v) { running = v; if (!v && asked) { asked = false; ch?.postMessage({ idle: 1 }); } },
    close() { ch?.close(); },
    async turn(alive) {
      while (now() < until) {
        since ||= now();
        const left = Math.min(until, since + MOST) - now();
        if (left <= 0) return;
        alive?.();
        await new Promise((r) => { const t = setTimeout(r, Math.min(left, ALIVE)); wake = () => { clearTimeout(t); r(); }; });
        wake = null;
      }
    },
  };
}
