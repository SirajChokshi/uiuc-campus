
interface Draws<T> { draw(target: T): void }

export function afterNextDraw<T>(E: Draws<T>, then: () => void) {
  const draw = E.draw;
  let done = false;
  const once = (t: T) => {
    if (done) { draw.call(E, t); return; }
    done = true;
    if (E.draw === once) E.draw = draw;
    draw.call(E, t);
    then();
  };
  E.draw = once;
}
