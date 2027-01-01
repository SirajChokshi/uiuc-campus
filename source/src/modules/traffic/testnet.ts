import type { Prop, Road, RoadKind, XZ } from '../../core/data.ts';

export function testNet(cols = 26, rows = 32, block = 120) {
  const roads: Road[] = [], props: Prop[] = [];
  const X = (i: number) => (i - cols / 2) * block, Z = (j: number) => (j - rows / 2) * block;
  const at = (i: number, j: number): XZ => [Math.round((X(i) + 6 * Math.sin(j * 0.7 + i)) * 100) / 100, Math.round((Z(j) + 5 * Math.cos(i * 0.5 + j)) * 100) / 100];
  const kindOf = (i: number): RoadKind => (i % 8 === 4 ? 'primary' : i % 4 === 0 ? 'secondary' : i % 3 === 1 ? 'tertiary' : 'residential');
  const spec: Record<string, [number, number, number]> = { primary: [17, 4, 17.9], secondary: [14, 4, 15.6], tertiary: [10, 2, 13.4], residential: [9, 2, 11.2] };
  const key = (i: number, j: number) => `n${i}_${j}`;
  const one = (j: number) => j % 8 === 2 || j % 8 === 3;

  const add = (kind: RoadKind, points: XZ[], extra: Partial<Road> = {}) => {
    const [width, lanes, speedLimit] = spec[kind] ?? [5, 1, 6.7];
    roads.push({ id: `t${roads.length}`, kind, points, width, lanes, oneway: false, speedLimit, ...extra });
  };
  for (let i = 0; i <= cols; i++) {
    const kind = kindOf(i);
    if (i % 2) add(kind, Array.from({ length: rows + 1 }, (_, j) => at(i, j)), { name: `St ${i}`, bikeLane: kind === 'tertiary' });
    else for (let j = 0; j < rows; j++) add(kind, [at(i, j), at(i, j + 1)], { name: `St ${i}`, from: key(i, j), to: key(i, j + 1), bikeLane: kind === 'secondary' });
  }
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) {
    const kind = kindOf(j);
    if (kind === 'residential' && (i * 7 + j * 3) % 11 === 0) continue;
    const rev = j % 8 === 3, [a, b] = rev ? [i + 1, i] : [i, i + 1];
    const extra: Partial<Road> = { name: `Ave ${j}`, from: key(a, j), to: key(b, j) };
    if (one(j)) Object.assign(extra, { oneway: true, lanes: 2, width: 8, kind: 'tertiary' });
    add(kind, [at(a, j), at(b, j)], extra);
  }
  for (let i = 0; i < cols; i += 3) for (let j = 1; j < rows; j += 3) {
    const a = at(i, j), b = at(i + 1, j), m: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    add('residential', [m, [m[0], m[1] + 50]]);
    add('service', [a.map((v, k) => v + (b[k] - v) * 0.2) as XZ, [a[0] + block * 0.2, a[1] - 30]], { tags: { service: 'driveway' } });
  }
  const hz = Z(rows) + 200;
  for (const dx of [-7, 7]) add('primary', dx < 0 ? [[X(0), hz + dx], [X(cols), hz + dx]] : [[X(cols), hz + dx], [X(0), hz + dx]], { name: 'Highway', oneway: true, lanes: 2, width: 8 });
  for (let i = 0; i <= cols; i += 4) {
    const p = at(i, rows);
    add('secondary', [p, [p[0], hz + 7], [p[0], hz + 150]], { name: `St ${i}` });
    props.push({ id: `h${i}`, kind: 'signal', at: [p[0], hz] });
  }
  add('secondary', [at(0, 1), at(cols, rows - 3)].map(([x, z]) => [x, z] as XZ), { name: 'Diagonal' });
  const cx = X(0) - 200, cz = at(0, 8)[1], ring: XZ[] = [];
  for (let k = 0; k <= 16; k++) ring.push([cx + 22 * Math.cos((k / 16) * 2 * Math.PI), cz - 22 * Math.sin((k / 16) * 2 * Math.PI)]);
  ring[16] = ring[0];
  add('tertiary', ring, { oneway: true, lanes: 1, width: 6, tags: { junction: 'roundabout' } });
  add('secondary', [at(0, 8), ring[0]]);
  add('residential', [ring[4], [cx, cz - 200], [cx - 200, cz - 200], [cx - 200, cz], ring[8]]);
  add('cycleway', Array.from({ length: rows - 2 }, (_, j) => [at(5, j + 1), at(6, j + 1)]).map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as XZ));

  for (let i = 1; i < cols; i++) for (let j = 1; j < rows; j++) {
    const major = (k: RoadKind) => k !== 'residential';
    const p = at(i, j);
    if (major(kindOf(i)) && (major(kindOf(j)) || one(j))) props.push({ id: `g${i}_${j}`, kind: 'signal', at: p });
    else if (major(kindOf(i)) !== major(kindOf(j))) {
      if (major(kindOf(i))) for (const s of [-1, 1]) props.push({ id: `s${i}_${j}_${s}`, kind: 'stop_sign', at: [p[0] + 12 * s, p[1] - 6 * s] });
      else for (const s of [-1, 1]) props.push({ id: `s${i}_${j}_${s}`, kind: 'stop_sign', at: [p[0] + 6 * s, p[1] + 12 * s] });
    } else if (!major(kindOf(i))) props.push({ id: `s${i}_${j}`, kind: 'stop', at: p });
  }
  return { roads, props };
}
