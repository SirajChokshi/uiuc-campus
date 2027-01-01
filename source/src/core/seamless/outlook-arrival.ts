

interface Walls { readonly occupied: boolean; readonly enabled: boolean; work(all: boolean): void }

let entered: Walls | null = null;

export function enteredWalls(w: Walls) { entered = w; }

export function raiseWalls() { if (entered?.occupied && entered.enabled) entered.work(true); }
