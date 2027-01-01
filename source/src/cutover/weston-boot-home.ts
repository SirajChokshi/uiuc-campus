

interface BootHome { model?: unknown; prepare?(): unknown; detail?: { stages?: unknown; full?: boolean; sharp?: boolean } }

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const small = (home: BootHome) => !!home.detail?.stages && !(home.detail.full && home.detail.sharp);

export function prepareBoot(home: BootHome): Promise<void> | null {
  if (home.model && !small(home)) return null;
  return (async () => {
    try {
      await home.prepare?.();
      for (let n = 0; n < 200 && home.model && small(home); n++) await nap(20);
    } catch {   }
  })();
}
