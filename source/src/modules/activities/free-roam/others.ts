import { roaming, safely, wrap, type Loose } from './follow-rules.ts';

const cars = new Set<Loose>(), stopped = new WeakSet<object>();
const fairs = new Set<Loose>();

export function guardRover(proto: Loose) {
  wrap(proto, 'trot', (f) => function (this: Loose, ...a: Loose[]) {
    if (roaming()) { if (this.brain) this.brain.speed = 0; return; }
    return f().apply(this, a);
  });
}
export function guardErrandStage(proto: Loose) {
  for (const k of ['start', 'tick']) wrap(proto, k, (f) => function (this: Loose, ...a: Loose[]) {
    for (let p = Object.getPrototypeOf(this); p && p !== proto; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'trot')) guardRover(p);
    return f().apply(this, a);
  });
  wrap(proto, 'attend', (f) => function (this: Loose, ...a: Loose[]) { if (!roaming()) return f().apply(this, a); });
}

export function guardCars(proto: Loose) {
  wrap(proto, 'update', (f) => function (this: Loose, ...a: Loose[]) {
    if (roaming()) { stopCar(this); return; }
    stopped.delete(this);
    cars.add(this);
    return f().apply(this, a);
  });
  wrap(proto, 'stop', (f) => function (this: Loose, ...a: Loose[]) {
    stopped.add(this);
    cars.delete(this);
    return f().apply(this, a);
  });
}
function stopCar(c: Loose) {
  cars.delete(c);
  if (stopped.has(c)) return;
  stopped.add(c);
  if (c.car?.driver !== 'player') safely(() => c.stop());
}

export function guardVan(proto: Loose) {
  wrap(proto, 'follow', (f) => function (this: Loose, ...a: Loose[]) { if (!roaming()) return f().apply(this, a); });
  wrap(proto, 'tick', (f) => function (this: Loose, ...a: Loose[]) {
    if (roaming() && this.tailing) safely(() => this.leave());
    return f().apply(this, a);
  });
}

function dropTrain(r: Loose) {
  for (const v of r.train ?? []) if (v.state === 'follow') { v.state = 'away'; v.wait = 2; v.v = 0; }
  if (Array.isArray(r.train)) r.train.length = 0;
  for (const v of r.crowd ?? []) if (v.state === 'follow') { v.state = 'away'; v.wait = 2; v.v = 0; }
}
export function guardFair(proto: Loose) {
  wrap(proto, 'tick', (f) => function (this: Loose, ...a: Loose[]) {
    if (roaming()) { dropTrain(this); return; }
    fairs.add(this);
    return f().apply(this, a);
  });
}

export function guardMedics(proto: Loose) {
  wrap(proto, 'escort', (f) => function (this: Loose, ...a: Loose[]) {
    if (!roaming()) return f().apply(this, a);
    const p = a[0];
    if (p) { p.escorting = 0; safely(() => p.actor?.stop?.()); }
  });
}

export function guardApproach(proto: Loose) {
  wrap(proto, 'tick', (f) => function (this: Loose, ...a: Loose[]) {
    if (!roaming()) return f().apply(this, a);
    if (this.goal) { this.goal = undefined; safely(() => this.a?.stop?.()); }
  });
}

export function settleOthers() {
  if (!roaming()) return;
  for (const c of [...cars]) stopCar(c);
  for (const r of fairs) dropTrain(r);
  fairs.clear();
}
