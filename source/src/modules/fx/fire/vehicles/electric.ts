import { cabin, rear } from './car.ts';
import { Kit, clamp, type Fit } from './kit.ts';

export function electricPatches(f: Fit) {
  const k = new Kit(f), { H } = f, first = f.bias < 0 ? -1 : 1;
  const a = H.wheels[0].z + H.wheels[0].r + 0.2, b = H.wheels[H.wheels.length - 1].z - H.wheels[H.wheels.length - 1].r - 0.2;
  for (const s of [first, -first]) for (let i = 0; i < 2; i++) {
    const worst = (i === 1) === (s > 0), t = 0.3 + i * 0.4;
    const j = k.jet(s, a + (b - a) * t, worst ? (s === first ? 0 : 0.04) : 0.1, 2, worst ? 1 : 0.8, 0.8);
    j.width = (b - a) * 0.4;
    j.out!.z = j.aim!.z = (t - 0.5) * 0.5;
    k.licks(j, worst && s === first ? 0 : clamp((worst ? 0.2 : 0.5) + (s === first ? 0 : 0.2), 0.1, 0.9));
  }
  cabin(k);
  const lip = H.nose + 0.12, cowl = H.cowl - 0.06;
  if (cowl - lip > 0.45) k.area('bay', 0, (cowl + lip) / 2, f.v.size.x * 0.65, (cowl - lip) * 0.95, 0.38, 0.8, 0, 0.9);
  rear(k);
}
