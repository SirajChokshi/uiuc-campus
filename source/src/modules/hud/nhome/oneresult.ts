
export interface Outcome { title: string; sub: string; pay?: number }

let armed = false, taken: Outcome | undefined, owed: (() => void) | undefined;

export function expectCard() {
  armed = true; taken = owed = undefined;
  queueMicrotask(() => {
    armed = false;
    const show = owed;
    owed = undefined;
    if (show) { taken = undefined; show(); }
  });
}

export function confirmCard(pay: number) {
  armed = false; owed = undefined;
  if (taken) taken.pay = pay;
}

export function takeOutcome() { const o = taken; taken = undefined; return o; }

interface Banners { banner(title: string, sub?: string, tone?: string): unknown }

export function yieldToCards(o: Banners) {
  const show = o.banner.bind(o);
  o.banner = (title, sub, tone) => {
    if (!armed || !title) return show(title, sub, tone);
    armed = false;
    taken = { title: String(title), sub: String(sub ?? '') };
    owed = () => { show(title, sub, tone); };
    return undefined;
  };
}
