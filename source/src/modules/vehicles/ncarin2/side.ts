const FIRM = 0.5;

export function askedSide(input: { axis(neg: 'right', pos: 'left'): number }) {
  const left = input.axis('right', 'left');
  return Math.abs(left) >= FIRM ? -Math.sign(left) : 0;
}
