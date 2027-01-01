

export const FRAME_MS = 800;
export const COMPILE_MS = 250;

export const frameStats = { waited: 0, joined: 0, late: 0, ms: 0 };

export const frameRules: {
  most?: number; grace?: number;
  after?: () => Promise<unknown>;
  afterMs?: number;
} = {};

export const besideRules: { ms: number; run?: (live: () => boolean) => Promise<unknown> | null } = { ms: 0 };

export function withBeside(wait: Promise<void> | null, going: () => boolean): Promise<void> | null {
  const run = besideRules.run;
  if (!run) return wait;
  const rest = () => new Promise<void>((ok) => {
    let live = true, job: Promise<unknown> | null = null;
    const end = () => { live = false; clearTimeout(t); ok(); };
    const t = setTimeout(end, besideRules.ms + 100);
    try { if (going()) job = run(() => live && going()); } catch {   }
    if (job) job.then(end, end); else end();
  });
  return wait ? wait.then(rest) : rest();
}

export interface Beside { ms: number; run(redraw: () => Promise<boolean>, live: () => boolean): Promise<unknown> }

let ask: (() => Promise<boolean>) | null = null;
let owed = false;
let warming: Promise<unknown> | null = null;
let drawn: (() => void) | null = null;
let frames = 0;

export function frameLoop(f: (() => Promise<boolean>) | null) { ask = f; owed = false; warming = null; }

export function cutSeen() { owed = true; }
export function cutDropped() { owed = false; }
export function tripBegins() { owed = false; }

export function warmBegan(done: Promise<unknown>) {
  owed = false; warming = done; frames++;
  drawn?.(); drawn = null;
  const end = () => { if (warming === done) warming = null; };
  done.then(end, end);
}

export const framesBegun = () => frames;

export function firstFrame(since = -1, most = frameRules.most ?? FRAME_MS, grace = frameRules.grace ?? COMPILE_MS, beside?: Beside): Promise<void> | null {
  if (!ask) return null;
  const draw = ask, first = drawnFrame(draw, since, most, grace), after = frameRules.after;
  if ((!after && !beside) || (!first && since < 0)) return first;
  const rest = () => new Promise<void>((ok) => {
    let live = true;
    const end = () => { live = false; clearTimeout(t); ok(); };
    const t = setTimeout(() => { frameStats.late++; end(); }, Math.max(after ? frameRules.afterMs ?? COMPILE_MS : 0, beside?.ms ?? 0));
    const jobs: Promise<unknown>[] = [];
    try { if (after) jobs.push(after().catch(() => {})); } catch {   }
    try { if (beside) jobs.push(beside.run(() => draw(), () => live).catch(() => {})); } catch {   }
    void Promise.all(jobs).then(end);
  });
  return first ? first.then(rest) : rest();
}

function drawnFrame(ask: () => Promise<boolean>, since: number, most: number, grace: number): Promise<void> | null {
  let wait: Promise<unknown>;
  if (owed || frames === since) { wait = ask(); frameStats.waited++; }
  else if (warming) { wait = warming; frameStats.joined++; }
  else return null;
  const t0 = performance.now();
  return new Promise<void>((ok) => {
    let over = false;
    const end = () => { if (over) return; over = true; clearTimeout(t); if (drawn === shorten) drawn = null; frameStats.ms += performance.now() - t0; ok(); };
    const late = () => { if (!over) { frameStats.late++; end(); } };
    let t = setTimeout(late, most);
    const shorten = () => { if (over) return; clearTimeout(t); t = setTimeout(late, grace); };
    if (warming === wait) shorten(); else drawn = shorten;
    wait.then(end, end);
  });
}
