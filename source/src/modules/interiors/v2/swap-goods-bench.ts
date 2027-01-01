import { shade } from '../mesher.ts';
import type { Cell } from './swap-goods-art.ts';
import type { Pen, V } from './swap-goods-pen.ts';

const STEEL = 0xa8adb2, INK = 0x2a2c30, RED = 0xb0342a, YELLOW = 0xd8a81c, BLUE = 0x2e5a96, PINE = 0xcfae80;
const KRAFT: Cell[] = ['card', 'card2', 'card3', 'card4'];

type Thing = [w: number, d: number, draw: (P: Pen, y: number) => void];

const T = {
  toolbox: [0.5, 0.24, (P, y) => {
    const c = P.of([RED, RED, BLUE, 0x3a3d42]);
    P.soft(c, 0, y, 0, 0.48, 0.17, 0.22, 0.015, 'gloss');
    P.box(shade(c, 0.7), 0, y + 0.13, 0, 0.485, 0.008, 0.225);
    P.soft(shade(c, 1.08), 0, y + 0.17, 0, 0.46, 0.04, 0.18, 0.015, 'gloss');
    for (const s of [-1, 1]) { P.box(STEEL, s * 0.1, y + 0.21, 0, 0.015, 0.04, 0.02, 'metal'); P.box(STEEL, s * 0.15, y + 0.11, -0.113, 0.03, 0.045, 0.008, 'metal'); }
    P.box(INK, 0, y + 0.245, 0, 0.23, 0.025, 0.03);
  }],
  drill: [0.24, 0.12, (P, y) => {
    const c = P.of([YELLOW, 0x1e7a78, RED]);
    P.soft(INK, 0.02, y, 0, 0.12, 0.06, 0.075, 0.012);
    P.rod(c, [0.02, y + 0.05, 0], [0, y + 0.17, 0], 0.042);
    P.roll(c, 0.01, y + 0.19, 0, 0.032, 0.15, 10);
    P.roll(INK, -0.09, y + 0.19, 0, 0.022, 0.05, 8);
    P.rod(STEEL, [-0.11, y + 0.19, 0], [-0.17, y + 0.19, 0], 0.007, 'metal');
  }],
  hammer: [0.34, 0.13, (P, y) => { P.box(0xb88a58, 0.02, y, 0, 0.3, 0.028, 0.032, 'wood'); P.box(0x6a6e72, -0.14, y, 0, 0.035, 0.035, 0.12, 'metal'); P.box(INK, 0.11, y, 0, 0.12, 0.032, 0.036); }],
  wrench: [0.26, 0.16, (P, y) => {
    for (let i = 0; i < 3; i++) { const L = 0.24 - i * 0.05, z = (i - 1) * 0.05; P.box(STEEL, 0, y, z, L, 0.01, 0.02, 'metal'); P.cyl(STEEL, -L / 2, y, z, 0.022, 0.012, 0.022, 8, 'metal'); P.cyl(STEEL, L / 2, y, z, 0.018, 0.012, 0.018, 8, 'metal'); }
  }],
  drivers: [0.22, 0.14, (P, y) => { for (let i = 0; i < 3; i++) { const z = (i - 1) * 0.045; P.roll([RED, YELLOW, BLUE][i], 0.05, y + 0.015, z, 0.015, 0.1, 6); P.rod(STEEL, [0, y + 0.012, z], [-0.1, y + 0.006, z], 0.007, 'metal'); } }],
  tape: [0.1, 0.08, (P, y) => { P.soft(YELLOW, 0, y, 0, 0.08, 0.08, 0.045, 0.015); P.box(INK, 0, y + 0.02, -0.024, 0.04, 0.04, 0.004); P.box(YELLOW, -0.1, y, 0, 0.14, 0.003, 0.025); }],
  organizer: [0.42, 0.3, (P, y) => { P.box(P.of([0x3a3d42, BLUE, RED]), 0, y, 0, 0.4, 0.06, 0.28); P.top('open', 0, y + 0.062, 0, 0.38, 0.26); }],
  bins: [0.5, 0.26, (P, y) => {
    const c = P.of([BLUE, RED, YELLOW, 0x6a7078]);
    for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.165; P.box(c, x, y, 0, 0.15, 0.12, 0.24); P.top('open', x, y + 0.122, 0, 0.12, 0.2); P.box(0xeeeeea, x, y + 0.03, -0.122, 0.08, 0.04, 0.004); }
  }],
  vise: [0.26, 0.3, (P, y) => {
    const c = 0x3c5a78;
    P.cyl(c, 0, y, 0, 0.09, 0.03, 0.08, 10); P.box(c, 0, y + 0.03, 0, 0.08, 0.07, 0.24);
    for (const z of [-0.08, 0.02]) { P.box(c, 0, y + 0.08, z, 0.15, 0.07, 0.05); P.box(STEEL, 0, y + 0.12, z + (z < 0 ? 0.028 : -0.028), 0.15, 0.03, 0.008, 'metal'); }
    P.rod(STEEL, [0, y + 0.08, -0.1], [0, y + 0.08, -0.16], 0.02, 'metal'); P.rod(STEEL, [-0.08, y + 0.03, -0.16], [0.08, y + 0.13, -0.16], 0.012, 'metal');
  }],
  clipboard: [0.24, 0.32, (P, y) => { P.box(0x8a6a48, 0, y, 0, 0.23, 0.006, 0.32); P.top('paper', 0, y + 0.008, -0.01, 0.21, 0.28); P.box(STEEL, 0, y + 0.006, 0.14, 0.1, 0.015, 0.03, 'metal'); }],
  drawing: [0.6, 0.42, (P, y) => { P.top('plan', 0, y + 0.004, 0, 0.6, 0.42); P.rod(YELLOW, [0.1, y + 0.01, -0.1], [0.24, y + 0.01, -0.02], 0.008); }],
  mug: [0.1, 0.1, (P, y) => { const c = P.of([0xe8e4da, RED, BLUE, 0x3a6a48]); P.cyl(c, 0, y, 0, 0.04, 0.1, 0.042, 10, 'gloss'); P.cyl(0x3a2416, 0, y + 0.1, 0, 0.035, 0.002, 0.035, 10); P.box(c, 0.052, y + 0.03, 0, 0.025, 0.045, 0.012); }],
  spray: [0.16, 0.08, (P, y) => { for (const s of [-1, 1]) { P.cyl(s < 0 ? BLUE : 0xd8d8d0, s * 0.04, y, 0, 0.033, 0.17, 0.033, 8, 'gloss'); P.cyl(s < 0 ? YELLOW : RED, s * 0.04, y + 0.17, 0, 0.03, 0.04, 0.028, 8); } }],
  planks: [0.8, 0.36, (P, y) => {
    for (let i = 0; i < 3; i++) P.box(shade(PINE, 0.92 + i * 0.06), (i - 1) * 0.04, y + (i === 2 ? 0.04 : 0), i === 2 ? 0 : (i - 0.5) * 0.16, 0.72 - i * 0.12, 0.04, 0.09 + (i % 2) * 0.05, 'wood');
  }],
  frame: [0.6, 0.42, (P, y) => {
    for (const s of [-1, 1]) { P.box(PINE, 0, y, s * 0.18, 0.58, 0.04, 0.06, 'wood'); P.box(shade(PINE, 0.95), s * 0.26, y, 0, 0.06, 0.04, 0.3, 'wood'); }
    P.box(PINE, 0, y, 0, 0.05, 0.04, 0.3, 'wood');
    for (const x of [-0.15, 0.15]) { P.box(INK, x, y + 0.04, 0, 0.015, 0.02, 0.5); for (const s of [-1, 1]) P.box(0xd86a1c, x, y, s * 0.23, 0.03, 0.07, 0.04); }
  }],
  cabinet: [0.5, 0.4, (P, y) => {
    for (const s of [-1, 1]) { P.box(PINE, s * 0.23, y, 0, 0.02, 0.36, 0.36, 'wood'); P.box(shade(PINE, 1.05), 0, y + (s < 0 ? 0 : 0.34), 0, 0.44, 0.02, 0.36, 'wood'); }
    P.box(shade(PINE, 0.85), 0, y + 0.02, 0.17, 0.44, 0.32, 0.01, 'wood');
  }],
  saw: [0.5, 0.14, (P, y) => { P.box(0xb8bcc0, -0.06, y, 0, 0.38, 0.004, 0.1, 'metal'); P.box(0x8a4a2a, 0.18, y, 0, 0.12, 0.025, 0.12, 'wood'); }],
  cans: [0.36, 0.18, (P, y) => { for (const s of [-1, 1]) { P.cyl(0xd8d8d4, s * 0.09, y, 0, 0.082, 0.19, 0.082, 12, 'metal'); P.cyl(s < 0 ? 0x3a6a8a : 0xa84a3a, s * 0.09, y + 0.03, 0, 0.084, 0.12, 0.084, 12); } }],
  motor: [0.4, 0.28, (P, y) => {
    const c = P.of([0x4a6a5a, 0x3a5a7a, 0x6a6e72]);
    P.box(c, 0, y, 0, 0.22, 0.04, 0.22); P.roll(c, 0, y + 0.14, 0, 0.11, 0.26, 12);
    if (P.fine) for (let i = 0; i < 5; i++) P.roll(shade(c, 0.8), -0.1 + i * 0.05, y + 0.14, 0, 0.118, 0.012, 12);
    P.roll(STEEL, -0.17, y + 0.14, 0, 0.018, 0.08, 8, STEEL, 'metal'); P.box(c, 0.02, y + 0.24, 0, 0.08, 0.05, 0.08);
  }],
  pipes: [0.7, 0.26, (P, y) => {
    for (let i = 0; i < 3; i++) P.roll(i === 1 ? 0xb87333 : STEEL, (i - 1) * 0.03, y + 0.025, (i - 1) * 0.07, 0.025, 0.64 - i * 0.08, 8, 0x3a3a3a, 'metal');
    P.roll(STEEL, 0, y + 0.068, -0.035, 0.025, 0.5, 8, 0x3a3a3a, 'metal');
  }],
  gears: [0.36, 0.24, (P, y) => {
    P.box(0x8a9096, 0, y, 0, 0.34, 0.02, 0.22, 'metal');
    P.cyl(0xb0b4b8, -0.07, y + 0.02, 0, 0.08, 0.03, 0.08, 14, 'metal'); P.cyl(0x55595e, -0.07, y + 0.05, 0, 0.03, 0.03, 0.03, 8, 'metal');
    P.cyl(0xb89a50, 0.09, y + 0.02, 0.03, 0.05, 0.04, 0.05, 12, 'metal'); P.cyl(STEEL, 0.1, y + 0.02, -0.07, 0.02, 0.08, 0.02, 8, 'metal');
  }],
  grinder: [0.32, 0.14, (P, y) => { P.roll(0x2a6a8a, 0.04, y + 0.06, 0, 0.035, 0.2, 8); P.box(0x9a9ea2, -0.09, y + 0.03, 0, 0.07, 0.06, 0.07, 'metal'); P.cyl(0x3a3a3a, -0.1, y + 0.015, 0, 0.06, 0.008, 0.06, 12); }],
  scope: [0.36, 0.18, (P, y) => {
    P.soft(0xd8d6cc, 0, y, 0, 0.34, 0.18, 0.15, 0.015); P.front('screen', 0.06, y + 0.03, -0.078, 0.17, 0.12, 0xffffff, 1);
    for (let i = 0; i < 4; i++) P.box(0x4a4e54, -0.07 - (i % 2) * 0.05, y + 0.05 + (i >> 1) * 0.06, -0.08, 0.025, 0.025, 0.015);
  }],
  supply: [0.24, 0.26, (P, y) => { P.box(0xc8c6bc, 0, y, 0, 0.22, 0.15, 0.25); P.front('gauge', 0, y + 0.005, -0.128, 0.21, 0.14, 0xffffff, 1); }],
  circuit: [0.5, 0.36, (P, y) => {
    P.box(0x4a7a9a, 0, y, 0, 0.5, 0.004, 0.36); P.box(0x1e6a40, -0.06, y + 0.004, 0, 0.2, 0.006, 0.15); P.top('pcb', -0.06, y + 0.012, 0, 0.2, 0.15);
    P.box(INK, -0.06, y + 0.012, 0, 0.05, 0.008, 0.05); P.box(0xe8e6dc, 0.14, y + 0.004, 0.05, 0.16, 0.012, 0.06);
    P.box(YELLOW, 0.15, y + 0.004, -0.08, 0.08, 0.035, 0.15); P.box(0x9aa890, 0.15, y + 0.039, -0.04, 0.06, 0.003, 0.04);
    P.rod(RED, [0.04, y + 0.012, -0.03], [0.12, y + 0.02, -0.1], 0.006); P.rod(INK, [0.04, y + 0.012, 0.04], [0.08, y + 0.02, 0.05], 0.006);
  }],
  solder: [0.2, 0.2, (P, y) => { P.soft(BLUE, 0, y, 0.03, 0.13, 0.09, 0.14, 0.01); P.box(YELLOW, 0.0, y + 0.09, -0.06, 0.06, 0.01, 0.05); P.rod(INK, [0.08, y + 0.02, -0.08], [0.08, y + 0.1, 0.06], 0.02); P.cyl(0xc0c4c8, -0.09, y, -0.05, 0.025, 0.04, 0.025, 8, 'metal'); }],
  laptop: [0.34, 0.26, (P, y) => {
    P.box(0xa8acb0, 0, y, 0, 0.33, 0.016, 0.23, 'metal'); P.top('keys', 0, y + 0.018, 0, 0.32, 0.22);
    P.M.quad('metal', 0x8a8e92, [-0.165, y + 0.016, 0.118], [0.33, 0, 0], [0, 0.21, 0.05]);
    P.pic('laptop', [0.165, y + 0.016, 0.114], [-0.33, 0, 0], [0, 0.21, 0.05], 0xffffff, 1);
  }],
  rover: [0.5, 0.4, (P, y) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) P.at(a * 0.15, b * 0.16, Math.PI / 2, () => { P.roll(INK, 0, y + 0.07, 0, 0.07, 0.05, 12); P.roll(0xd8d8d0, 0, y + 0.07, 0, 0.035, 0.056, 8); });
    P.box(0xc0c4c8, 0, y + 0.06, 0, 0.44, 0.02, 0.26, 'metal', '');
    P.box(0x2e5a96, 0.08, y + 0.08, 0, 0.14, 0.06, 0.08); P.top('pcb', -0.1, y + 0.083, 0, 0.14, 0.12);
    P.rod(STEEL, [-0.18, y + 0.08, 0], [-0.18, y + 0.3, 0], 0.02, 'metal'); P.box(INK, -0.18, y + 0.3, 0, 0.05, 0.05, 0.12);
  }],
  rig: [0.46, 0.4, (P, y) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(0xb8bcc0, a * 0.2, y, b * 0.17, 0.03, 0.4, 0.03, 'metal');
    for (const Y of [0, 0.37]) for (const b of [-1, 1]) { P.box(0xb8bcc0, 0, y + Y, b * 0.17, 0.4, 0.03, 0.03, 'metal'); P.box(0xb8bcc0, b * 0.2, y + Y, 0, 0.03, 0.03, 0.34, 'metal'); }
    P.box(0xd86a1c, 0, y + 0.03, 0, 0.2, 0.03, 0.2); P.box(INK, 0, y + 0.3, 0, 0.08, 0.08, 0.08); P.box(0xb8bcc0, 0, y + 0.33, 0, 0.4, 0.02, 0.02, 'metal');
  }],
  cutmat: [0.6, 0.45, (P, y) => {
    P.top('mat', 0, y + 0.004, 0, 0.6, 0.45);
    P.box(0xf0eee8, -0.1, y + 0.004, 0.02, 0.24, 0.1, 0.18); P.box(0xe4e0d8, -0.14, y + 0.104, 0.04, 0.14, 0.1, 0.12);
    P.box(STEEL, 0.05, y + 0.004, -0.15, 0.36, 0.004, 0.03, 'metal'); P.box(YELLOW, 0.16, y + 0.004, 0.05, 0.14, 0.015, 0.025);
  }],
  spools: [0.3, 0.14, (P, y) => { for (const s of [-1, 1]) { const x = s * 0.075; P.cyl(INK, x, y, 0, 0.065, 0.01, 0.065, 12); P.cyl(s < 0 ? 0xd86a1c : 0x3a8a6a, x, y + 0.01, 0, 0.055, 0.05, 0.055, 12); P.cyl(INK, x, y + 0.06, 0, 0.065, 0.01, 0.065, 12); } }],
  parcel: [0.42, 0.34, (P, y) => { const h = P.in(0.18, 0.3); P.pack(P.of(KRAFT), 0, y, 0, 0.4, h, 0.32); if (P.r() < 0.5) P.pack(P.of(KRAFT), 0.03, y + h, 0, 0.26, 0.16, 0.22); }],
  opened: [0.56, 0.48, (P, y) => {
    P.pack('card2', 0, y, 0, 0.4, 0.26, 0.32, 'inside');
    const flap = (o: V, e: V, f: V) => { P.M.quad('paint', 0xb08a5c, o, e, f); P.M.quad('paint', 0xa07a50, o, f, e); };
    for (const s of [-1, 1]) { flap([s * 0.2, y + 0.26, -0.16], [0, 0, 0.32], [s * 0.08, 0.1, 0]); flap([-0.2, y + 0.26, s * 0.16], [0.4, 0, 0], [0, 0.1, s * 0.08]); }
  }],
  gun: [0.16, 0.1, (P, y) => { P.rod(RED, [0, y, 0], [0.02, y + 0.12, 0], 0.035); P.at(0.02, 0, Math.PI / 2, () => P.roll(0xc8a878, 0, y + 0.15, 0, 0.055, 0.05, 10, 0x8a6a48)); }],
  wraproll: [0.5, 0.14, (P, y) => { P.roll(0xd8dce0, 0, y + 0.06, 0, 0.06, 0.45, 10, 0x8a6a48); }],
  scale: [0.34, 0.36, (P, y) => { P.box(0xd8d8d4, 0, y, 0, 0.3, 0.07, 0.34); P.box(STEEL, 0, y + 0.07, 0.03, 0.3, 0.012, 0.26, 'metal'); P.box(0x2a3a2a, 0, y + 0.03, -0.172, 0.1, 0.03, 0.004); }],
  mailers: [0.34, 0.26, (P, y) => { for (let i = 0; i < 4; i++) P.box(i % 2 ? 0xd8b878 : 0xe8e8e4, (i % 2) * 0.015, y + i * 0.025, 0, 0.3, 0.025, 0.23); P.top('paper', 0, y + 0.102, 0, 0.12, 0.09); }],
  tote: [0.56, 0.4, (P, y) => { const c = P.of([0x4a6a94, 0x8a9096, 0x5a7a64]); P.sides('tote', 0, y, 0, 0.55, 0.28, 0.38, 1, 1, 1, c); P.box(shade(c, 0.35), 0, y + 0.26, 0, 0.55, 0.021, 0.38); P.pack('card', -0.1, y + 0.28, 0, 0.24, 0.08, 0.2); P.pack('white', 0.13, y + 0.28, 0.02, 0.18, 0.06, 0.22, 'film'); }],
  cases: [0.44, 0.34, (P, y) => { const c = P.of<Cell>(['case1', 'case2', 'case3', 'case4']); P.pack(c, 0, y, 0, 0.4, 0.25, 0.3); P.pack(c, 0.02, y + 0.25, 0, 0.36, 0.2, 0.28); }],
  tins: [0.3, 0.2, (P, y) => { const c = P.of([RED, 0x3a7a48, YELLOW]); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { P.cyl(c, (i - 1) * 0.095, y, (j - 0.5) * 0.095, 0.042, 0.11, 0.042, 8); P.cyl(STEEL, (i - 1) * 0.095, y + 0.11, (j - 0.5) * 0.095, 0.042, 0.004, 0.042, 8, 'metal'); } }],
  jugs: [0.32, 0.18, (P, y) => { for (const s of [-1, 1]) { P.soft(0xe8e8e0, s * 0.08, y, 0, 0.14, 0.22, 0.14, 0.03); P.cyl(0xe8e8e0, s * 0.08, y + 0.22, 0, 0.06, 0.05, 0.025, 8); P.cyl(BLUE, s * 0.08, y + 0.27, 0, 0.026, 0.025, 0.026, 8); } }],
  sack: [0.6, 0.4, (P, y) => { P.sack(P.of<Cell>(['sack', 'sack2', 'sack3']), 0, y, 0, 0.58, 0.15, 0.38); }],
  books: [0.5, 0.3, (P, y) => {
    const C = [0x7a2e2a, 0x2e4a6a, 0x3e5e44, 0x8a6a3a, 0x4a3a5a];
    for (const s of [-1, 1]) for (let i = 0; i < (s < 0 ? 5 : 3); i++) { P.box(C[(i + (s > 0 ? 2 : 0)) % 5], s * 0.12, y + i * 0.04, 0, 0.22, 0.04, 0.28); P.box(0xece6d6, s * 0.12 + 0.004, y + i * 0.04 + 0.005, -0.004, 0.216, 0.03, 0.276); }
  }],
  file: [0.4, 0.34, (P, y) => { P.pack('archive', 0, y, 0, 0.38, 0.26, 0.32, 'film', 0xe8e0d0); }],
  core: [0.9, 0.4, (P, y) => { P.box(0xb8a480, 0, y, 0, 0.9, 0.04, 0.4); for (let i = 0; i < 5; i++) P.roll([0x8a8478, 0xa89a80, 0x6e6a64, 0x9a7a60, 0x7e8280][i], 0, y + 0.07, (i - 2) * 0.078, 0.032, 0.84 - (i % 2) * 0.1, 8); }],
  linens: [0.4, 0.32, (P, y) => { for (let i = 0; i < 5; i++) P.soft(i % 2 ? 0xe8e6e0 : 0xd4dce4, 0, y + i * 0.05, 0, 0.38, 0.05, 0.3, 0.02, 'fabric'); }],
  medkit: [0.4, 0.3, (P, y) => { P.pack('white2', 0, y, 0, 0.38, 0.24, 0.28, 'film'); }],
  balls: [0.5, 0.26, (P, y) => { for (let i = 0; i < 2; i++) P.ball(i ? 0xc8642a : 0x7a4a2a, (i - 0.5) * 0.26, y + 0.11, 0, i ? 0.12 : 0.14, i ? 0.12 : 0.085, i ? 0.12 : 0.085, 10); }],
  cones: [0.24, 0.24, (P, y) => { P.box(0xe8641c, 0, y, 0, 0.22, 0.02, 0.22); for (let i = 0; i < 3; i++) P.cyl(0xe8641c, 0, y + 0.02 + i * 0.03, 0, 0.08, 0.28, 0.02, 10); }],
  helmet: [0.3, 0.26, (P, y) => { const c = P.of([YELLOW, 0xe8e8e4, 0xd86a1c]); P.cyl(c, 0, y, 0, 0.14, 0.012, 0.14, 12); P.cyl(c, 0, y + 0.012, 0, 0.11, 0.08, 0.1, 12, 'gloss'); P.cyl(c, 0, y + 0.092, 0, 0.1, 0.05, 0.05, 12, 'gloss'); }],
  coil: [0.32, 0.32, (P, y) => { const c = P.of([0xd86a1c, INK, 0x3a6a48]); P.cyl(c, 0, y, 0, 0.15, 0.07, 0.14, 14); P.cyl(0x6a5038, 0, y + 0.07, 0, 0.08, 0.003, 0.08, 12); }],
  monitor: [0.56, 0.4, (P, y) => {
    P.box(INK, 0, y, 0.1, 0.2, 0.015, 0.16); P.box(INK, 0, y, 0.12, 0.05, 0.2, 0.03); P.box(INK, 0, y + 0.12, 0.1, 0.54, 0.33, 0.03, 'paint', '');
    P.front('monitor', 0, y + 0.13, 0.082, 0.52, 0.31, 0xffffff, 1); P.box(0x3a3d42, 0, y, -0.12, 0.4, 0.02, 0.13); P.top('keys', 0, y + 0.022, -0.12, 0.38, 0.12);
  }],
  printer: [0.44, 0.44, (P, y) => {
    P.box(INK, 0, y, 0, 0.4, 0.06, 0.4);
    for (const s of [-1, 1]) P.box(0x3a3d42, s * 0.18, y + 0.06, 0.05, 0.03, 0.38, 0.04);
    P.box(0x3a3d42, 0, y + 0.42, 0.05, 0.39, 0.03, 0.04); P.box(0x3a3d42, 0, y + 0.22, 0.03, 0.36, 0.025, 0.03);
    P.box(0xd86a1c, 0.03, y + 0.19, 0, 0.07, 0.08, 0.06); P.box(0x55595e, 0, y + 0.08, -0.02, 0.26, 0.01, 0.26);
    P.cyl(0x3aa0c8, 0.03, y + 0.09, -0.02, 0.05, 0.08, 0.035, 10); P.roll(0x3aa0c8, 0, y + 0.53, 0.05, 0.08, 0.07, 12, INK);
  }],
  drone: [0.5, 0.5, (P, y) => {
    for (const a of [Math.PI / 4, -Math.PI / 4]) P.at(0, 0, a, () => {
      P.box(INK, 0, y + 0.06, 0, 0.56, 0.02, 0.03, 'paint', '');
      for (const s of [-1, 1]) { P.cyl(0x8a8e92, s * 0.27, y + 0.08, 0, 0.02, 0.03, 0.02, 8, 'metal'); P.box(0xd86a1c, s * 0.27, y + 0.11, 0, 0.2, 0.005, 0.025); P.box(INK, s * 0.2, y, 0, 0.015, 0.06, 0.015); }
    });
    P.soft(0xe4e4e0, 0, y + 0.05, 0, 0.16, 0.06, 0.12, 0.02); P.box(BLUE, 0, y + 0.11, 0, 0.1, 0.03, 0.05);
  }],
  chassis: [0.8, 0.5, (P, y) => {
    P.box(0x8a9096, 0, y, 0, 0.76, 0.03, 0.46, 'metal');
    for (const s of [-1, 1]) { P.rod(0x5a6068, [-0.36, y + 0.05, s * 0.2], [0.36, y + 0.05, s * 0.2], 0.04, 'metal'); P.rod(0x5a6068, [s * 0.3, y + 0.05, -0.2], [s * 0.3, y + 0.3, 0], 0.035, 'metal'); P.rod(0x5a6068, [s * 0.3, y + 0.05, 0.2], [s * 0.3, y + 0.3, 0], 0.035, 'metal'); }
    P.rod(0x5a6068, [-0.32, y + 0.3, 0], [0.32, y + 0.3, 0], 0.04, 'metal');
    P.box(0x4a6a5a, 0, y + 0.03, 0, 0.24, 0.05, 0.2); P.roll(0x4a6a5a, 0, y + 0.14, 0, 0.1, 0.3, 12); P.roll(STEEL, 0, y + 0.14, 0, 0.02, 0.6, 8, STEEL, 'metal');
  }],
  shelfunit: [0.8, 0.4, (P, y) => {
    for (const s of [-1, 1]) P.box(PINE, s * 0.38, y, 0, 0.025, 0.5, 0.32, 'wood');
    for (const Y of [0, 0.24, 0.48]) P.box(shade(PINE, 1.05), 0, y + Y, 0, 0.74, 0.022, 0.32, 'wood', '');
    P.box(shade(PINE, 0.85), 0, y, 0.155, 0.74, 0.5, 0.01, 'wood');
  }],
  plywood: [0.9, 0.6, (P, y) => { P.box(0xd4b48a, 0, y, 0, 0.9, 0.018, 0.6, 'wood'); P.box(STEEL, 0.1, y + 0.018, 0, 0.04, 0.004, 0.6, 'metal'); P.box(YELLOW, 0.1, y + 0.018, -0.29, 0.3, 0.015, 0.03); P.box(PINE, -0.25, y + 0.018, 0.05, 0.3, 0.04, 0.09, 'wood'); P.box(PINE, -0.25, y + 0.058, 0.05, 0.3, 0.04, 0.09, 'wood'); }],
  lamp: [0.2, 0.3, (P, y) => { P.cyl(INK, 0, y, 0.08, 0.08, 0.025, 0.07, 10); P.rod(INK, [0, y, 0.08], [0, y + 0.3, 0.14], 0.015); P.rod(INK, [0, y + 0.3, 0.14], [0, y + 0.42, -0.06], 0.015); P.cyl(0x3a6a5a, 0, y + 0.36, -0.08, 0.08, 0.08, 0.03, 10); }],
  pile: [0.8, 0.45, (P, y) => { P.pack('card', -0.18, y, 0, 0.42, 0.3, 0.4); P.pack('card4', 0.22, y, 0.02, 0.34, 0.24, 0.32); P.pack('card2', -0.16, y + 0.3, 0.02, 0.32, 0.2, 0.28); }],
  sacks2: [0.62, 0.42, (P, y) => { const c = P.of<Cell>(['sack', 'sack2', 'sack3']); P.sack(c, 0, y, 0, 0.6, 0.15, 0.4); P.sack(c, 0.02, y + 0.13, 0, 0.56, 0.14, 0.38); }],
  files2: [0.8, 0.36, (P, y) => { for (const s of [-1, 1]) P.pack('archive', s * 0.2, y, 0, 0.38, 0.26, 0.32, 'film', 0xe8e0d0); }],
  gloves: [0.24, 0.2, (P, y) => { for (const s of [-1, 1]) P.soft(0xc8a060, s * 0.06, y, 0, 0.1, 0.025, 0.2, 0.01, 'fabric'); }],
  panes: [0.9, 0.6, (P, y) => {
    P.box(0x4a4e52, 0, y, 0, 0.9, 0.008, 0.6, 'fabric');
    P.box(0x9cc4c0, -0.08, y + 0.008, 0, 0.7, 0.008, 0.5, 'gloss'); P.box(0x4e8a80, -0.08, y + 0.008, -0.252, 0.7, 0.008, 0.004);
    P.box(0xb4d4d0, -0.14, y + 0.016, 0.04, 0.46, 0.008, 0.34, 'gloss'); P.box(0x4e8a80, -0.14, y + 0.016, -0.132, 0.46, 0.008, 0.004);
    P.box(STEEL, 0.12, y + 0.016, 0, 0.035, 0.004, 0.5, 'metal'); P.rod(RED, [-0.2, y + 0.032, -0.05], [-0.08, y + 0.032, 0.02], 0.014);
    for (const z of [-0.1, 0.1]) { P.cyl(INK, 0.36, y + 0.008, z, 0.06, 0.02, 0.03, 10); P.box(0xd86a1c, 0.36, y + 0.028, z, 0.03, 0.04, 0.03); }
    P.box(0xd86a1c, 0.36, y + 0.065, 0, 0.03, 0.025, 0.24);
  }],
  window: [0.8, 0.55, (P, y) => {
    for (const s of [-1, 1]) { P.box(0xe8e8e4, 0, y, s * 0.25, 0.8, 0.05, 0.05); P.box(0xe8e8e4, s * 0.375, y, 0, 0.05, 0.05, 0.45); }
    P.box(0xe8e8e4, 0, y, 0, 0.04, 0.05, 0.45); P.box(0x8ab0b4, 0, y + 0.02, 0, 0.7, 0.008, 0.45, 'gloss');
  }],
  caulk: [0.4, 0.12, (P, y) => { P.roll(0xe8e6e0, 0, y + 0.026, 0, 0.026, 0.22, 8); P.rod(0xe8e6e0, [-0.11, y + 0.026, 0], [-0.19, y + 0.02, 0], 0.012); P.rod(STEEL, [0.11, y + 0.02, 0], [0.2, y + 0.02, 0], 0.008, 'metal'); P.box(RED, 0.12, y, 0.05, 0.12, 0.03, 0.03); }],
  reels: [0.5, 0.3, (P, y) => {
    for (const s of [-1, 1]) { P.box(0x5a6068, s * 0.23, y, 0, 0.02, 0.2, 0.24); }
    P.roll(STEEL, 0, y + 0.16, 0, 0.012, 0.48, 6, STEEL, 'metal');
    [INK, 0xe8e8e4, RED, 0x3a7a48].forEach((c, i) => { const x = -0.15 + i * 0.1; P.roll(c, x, y + 0.16, 0, 0.09, 0.06, 12); P.roll(0x8a8e92, x, y + 0.16, 0, 0.12, 0.012, 12); });
  }],
  panel: [0.56, 0.42, (P, y) => {
    P.box(0x8a9096, 0, y, 0, 0.54, 0.1, 0.4, 'metal'); P.top('open', 0, y + 0.102, 0, 0.46, 0.32);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) P.box(INK, -0.15 + i * 0.06, y + 0.1, s * 0.07, 0.045, 0.03, 0.09);
    P.rod(RED, [0.1, y + 0.11, 0], [0.27, y + 0.11, 0.15], 0.01); P.rod(INK, [0.1, y + 0.11, 0.02], [0.27, y + 0.11, 0.18], 0.01);
  }],
  conduit: [0.9, 0.24, (P, y) => { for (let i = 0; i < 5; i++) P.roll(0xb4b8bc, (i % 2) * 0.04, y + 0.012 + (i > 3 ? 0.022 : 0), (i > 3 ? -0.5 : i - 1.5) * 0.04, 0.012, 0.84, 6, 0x3a3a3a, 'metal'); P.box(0x9aa0a6, 0.2, y, 0.09, 0.1, 0.05, 0.06, 'metal'); }],
  meter: [0.24, 0.2, (P, y) => { P.soft(YELLOW, -0.04, y, 0, 0.09, 0.04, 0.17, 0.01); P.box(0x9aa890, -0.04, y + 0.04, 0.04, 0.06, 0.003, 0.045); P.cyl(INK, -0.04, y + 0.04, -0.02, 0.02, 0.008, 0.02, 8); P.rod(RED, [0.04, y + 0.008, -0.08], [0.08, y + 0.008, 0.06], 0.012); P.rod(INK, [0.08, y + 0.008, -0.08], [0.11, y + 0.008, 0.06], 0.012); }],
  bricks: [0.7, 0.4, (P, y) => {
    P.box(0xa89070, 0, y, 0, 0.7, 0.015, 0.4, 'wood');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - (j === 2 ? 1 : 0); i++) P.box(shade(0x9a4a38, 0.9 + ((i + j) % 3) * 0.08), -0.22 + i * 0.21 + (j % 2) * 0.05, y + 0.015 + j * 0.07, 0.05, 0.2, 0.06, 0.1);
    P.box(0xa8a49a, 0.02, y + 0.015, 0.05, 0.56, 0.14, 0.09);
    P.box(STEEL, 0.15, y + 0.015, -0.12, 0.18, 0.004, 0.08, 'metal'); P.roll(0x8a5a3a, 0.02, y + 0.05, -0.12, 0.015, 0.11, 6);
  }],
  blocks: [0.5, 0.45, (P, y) => { for (const [z, Y] of [[-0.11, 0], [0.11, 0], [0, 0.2]]) { P.box(0xa8a6a0, 0, y + Y, z, 0.4, 0.2, 0.2, 'concrete'); for (const s of [-1, 1]) P.box(0x3a3a38, s * 0.09, y + Y + 0.2, z, 0.12, 0.002, 0.13); } }],
  bucket: [0.34, 0.34, (P, y) => { P.cyl(0xd86a20, 0, y, 0, 0.13, 0.34, 0.15, 12); P.cyl(0x8a8880, 0, y + 0.34, 0, 0.135, 0.003, 0.135, 12); }],
  hardcase: [0.56, 0.44, (P, y) => {
    const c = P.of([0x2e3034, 0xd8a81c, 0x5a6248, 0x6a6e72]);
    P.soft(c, 0, y, 0, 0.54, 0.22, 0.4, 0.025); P.box(shade(c, 0.6), 0, y + 0.13, 0, 0.545, 0.01, 0.405);
    for (const s of [-1, 1]) P.box(0x1e1e20, s * 0.16, y + 0.1, -0.205, 0.05, 0.07, 0.015);
    P.box(0x1e1e20, 0, y + 0.1, -0.215, 0.14, 0.03, 0.02);
    if (P.r() < 0.5) P.soft(c === 0x2e3034 ? 0x6a6e72 : 0x2e3034, 0.03, y + 0.22, 0, 0.4, 0.16, 0.3, 0.02);
  }],
  tripod: [0.8, 0.2, (P, y) => { for (const [z, Y] of [[-0.03, 0.02], [0.03, 0.02], [0, 0.055]]) P.roll(0xd8a81c, 0, y + Y, z, 0.018, 0.7, 6, INK); P.box(INK, -0.37, y, 0, 0.06, 0.09, 0.12); }],
  cooler: [0.6, 0.38, (P, y) => { const c = P.of([0x2e5a96, 0xa83a30, 0x3e6a50]); P.soft(c, 0, y, 0, 0.58, 0.3, 0.36, 0.03); P.soft(0xe8e8e4, 0, y + 0.3, 0, 0.59, 0.07, 0.37, 0.02); P.box(0xe8e8e4, 0, y + 0.22, -0.185, 0.12, 0.05, 0.012); }],
  specimens: [0.56, 0.42, (P, y) => {
    P.box(0xc8b898, 0, y, 0, 0.54, 0.04, 0.4); P.box(0xe8e4da, 0, y + 0.04, 0, 0.5, 0.003, 0.36);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const r = P.in(0.025, 0.045); P.ball(P.of([0x8a8478, 0xa88a68, 0x6e6a64, 0xb8a888, 0x5a4a40]), -0.18 + i * 0.12, y + 0.04 + r * 0.6, (j - 1) * 0.11, r * 1.2, r * 0.7, r, 6); }
  }],
  towels: [0.7, 0.36, (P, y) => { for (const s of [-1, 1]) for (let i = 0; i < (s < 0 ? 5 : 3); i++) P.soft(i % 2 ? 0xeceae4 : 0xe0ded6, s * 0.18, y + i * 0.05, 0, 0.32, 0.05, 0.32, 0.02, 'fabric'); }],
} satisfies Record<string, Thing>;
type Id = keyof typeof T;

export type Trade = 'general' | 'wood' | 'metal' | 'maker' | 'packing' | 'food' | 'farm' | 'archive' | 'cores' | 'care' | 'sport' | 'gear' | 'chem' | 'museum' | 'linen' | 'electric' | 'glass' | 'masonry';

const SETS: Record<Trade, Id[][]> = {
  general: [['chassis', 'toolbox', 'wrench', 'organizer', 'spray', 'gloves'], ['motor', 'vise', 'drill', 'clipboard', 'bins', 'gears', 'drawing', 'coil'], ['pipes', 'toolbox', 'hammer', 'tape', 'gears', 'helmet', 'organizer'], ['hardcase', 'drawing', 'drill', 'vise', 'cans', 'wrench'], ['conduit', 'panel', 'toolbox', 'meter', 'clipboard'], ['frame', 'drill', 'drivers', 'drawing', 'planks', 'mug']],
  wood: [['frame', 'plywood', 'drill', 'tape', 'hammer'], ['shelfunit', 'planks', 'saw', 'organizer', 'drawing'], ['cabinet', 'planks', 'cans', 'drivers', 'clipboard', 'drill']],
  metal: [['chassis', 'wrench', 'gears', 'toolbox', 'clipboard'], ['pipes', 'motor', 'grinder', 'vise', 'bins', 'spray'], ['gears', 'drawing', 'motor', 'drivers', 'organizer', 'helmet', 'toolbox']],
  maker: [['rover', 'monitor', 'laptop', 'organizer', 'drivers', 'mug'], ['circuit', 'scope', 'printer', 'solder', 'supply', 'spools'], ['rig', 'drawing', 'drone', 'drill', 'bins'], ['cutmat', 'monitor', 'rover', 'spools', 'clipboard']],
  packing: [['opened', 'pile', 'gun', 'clipboard', 'mailers', 'parcel'], ['pile', 'scale', 'wraproll', 'gun', 'clipboard', 'parcel'], ['tote', 'opened', 'mailers', 'parcel', 'mug', 'wraproll']],
  food: [['cases', 'tins', 'clipboard', 'scale', 'jugs', 'cases'], ['opened', 'jugs', 'tins', 'cases', 'sack'], ['tote', 'cases', 'clipboard', 'tins', 'parcel']],
  farm: [['sacks2', 'jugs', 'clipboard', 'coil', 'cans'], ['sack', 'toolbox', 'wrench', 'spray', 'tote', 'gloves'], ['tote', 'sacks2', 'mug', 'clipboard', 'coil']],
  archive: [['books', 'files2', 'clipboard', 'laptop', 'lamp'], ['file', 'books', 'drawing', 'books', 'lamp'], ['books', 'tote', 'clipboard', 'file']],
  cores: [['core', 'clipboard', 'drawing', 'core'], ['core', 'laptop', 'mug', 'lamp', 'organizer'], ['core', 'core', 'organizer', 'clipboard']],
  care: [['medkit', 'linens', 'clipboard', 'jugs', 'medkit', 'linens'], ['tote', 'medkit', 'linens', 'scale', 'clipboard'], ['linens', 'medkit', 'scale', 'clipboard', 'tote']],
  gear: [['hardcase', 'tripod', 'clipboard', 'organizer', 'coil'], ['cooler', 'hardcase', 'drawing', 'meter', 'spray'], ['tripod', 'tote', 'hardcase', 'clipboard', 'helmet', 'wrench']],
  chem: [['jugs', 'cans', 'clipboard', 'gloves', 'spray', 'tote'], ['scale', 'jugs', 'cans', 'clipboard', 'gloves'], ['tote', 'spray', 'jugs', 'gloves', 'clipboard']],
  museum: [['specimens', 'file', 'clipboard', 'lamp', 'gloves'], ['files2', 'specimens', 'gloves', 'clipboard'], ['specimens', 'specimens', 'laptop', 'lamp', 'file']],
  linen: [['towels', 'linens', 'clipboard', 'jugs'], ['tote', 'towels', 'spray', 'clipboard'], ['linens', 'towels', 'jugs', 'spray', 'mug']],
  electric: [['panel', 'reels', 'meter', 'drivers', 'drawing'], ['conduit', 'toolbox', 'meter', 'organizer', 'drill'], ['reels', 'panel', 'coil', 'clipboard', 'bins']],
  glass: [['panes', 'caulk', 'tape', 'gloves', 'clipboard'], ['window', 'panes', 'caulk', 'drawing'], ['window', 'caulk', 'toolbox', 'tape', 'spray', 'gloves']],
  masonry: [['bricks', 'bucket', 'tape', 'gloves', 'drawing'], ['blocks', 'bricks', 'hammer', 'clipboard'], ['bucket', 'blocks', 'sack', 'tape', 'helmet', 'gloves']],
  sport: [['balls', 'cones', 'clipboard', 'jugs', 'tote', 'balls'], ['tote', 'balls', 'cones', 'cooler', 'clipboard'], ['cooler', 'balls', 'cones', 'clipboard', 'hardcase']],
};

const BACKED = new Set<Id>(['monitor', 'scope', 'supply', 'printer', 'bins', 'lamp']);

export function dress(P: Pen, trade: Trade, v: number, y: number, w: number, d: number, cx = 0, cz = 0) {
  const sets = SETS[trade], set = sets[v % sets.length], taken: number[][] = [], flipAll = v % 2 ? -1 : 1;
  set.forEach((id, n) => {
    const [tw, td, draw] = T[id] as Thing;
    if (tw > w || td > d) return;
    const spots: number[][] = [];
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 4; j++) spots.push([(i / 12 - 0.5) * (w - tw), (j / 4 - 0.5) * (d - td)]);
    const gx = n === 0 ? flipAll * w * 0.2 : P.in(-w / 2, w / 2), gz = BACKED.has(id) ? d / 2 : n === 0 ? 0.05 : P.in(-d / 2, d / 2);
    spots.sort((a, b) => Math.hypot(a[0] - gx, a[1] - gz) - Math.hypot(b[0] - gx, b[1] - gz));
    const at = spots.find(([x, z]) => !taken.some(([X, Z, W, D]) => Math.abs(x - X) < (tw + W) / 2 + 0.05 && Math.abs(z - Z) < (td + D) / 2 + 0.05));
    if (!at) return;
    taken.push([at[0], at[1], tw, td]);
    const back = !BACKED.has(id) && d > 0.8 && at[1] > 0.15 && tw < 0.45 ? Math.PI : 0;
    P.at(cx + at[0], cz + at[1], back + (P.r() - 0.5) * (tw > 0.55 ? 0.06 : 0.3), () => draw(P, y));
  });
}

export function under(P: Pen, trade: Trade, x: number, y: number, room: number) {
  const k = P.r();
  if (trade === 'gear' || trade === 'electric') P.at(x, 0, 0, () => T.hardcase[2](P, y));
  else if (trade === 'masonry') P.sack('sack3', x, y, 0, 0.6, 0.16, 0.4);
  else if (trade === 'archive' || trade === 'museum') { P.pack('archive', x, y, 0, 0.38, 0.26, 0.32, 'film', 0xe8e0d0); P.pack('archive', x + 0.45, y, 0, 0.38, 0.26, 0.32, 'film', 0xe8e0d0); }
  else if (trade === 'farm' || (trade === 'food' && k < 0.4)) P.sack('sack3', x, y, 0, 0.6, 0.16, 0.4);
  else if (k < 0.4 || trade === 'linen' || trade === 'glass') { const c = P.of([0x3a6aa8, 0x8a9096, 0x4a4e54]); P.pack('tote', x, y, 0, 0.55, 0.3, Math.min(0.4, room), 'tote', c); }
  else if (k < 0.75) { P.pack(trade === 'care' ? 'white2' : P.of(KRAFT), x, y, 0, 0.5, 0.32, Math.min(0.4, room)); P.pack(trade === 'care' ? 'white2' : 'card4', x + 0.5, y, 0.03, 0.36, 0.26, 0.3); }
  else for (const s of [0, 1]) { P.cyl(0xe4e2dc, x + s * 0.36, y, 0, 0.13, 0.34, 0.15, 10); P.cyl(s ? BLUE : RED, x + s * 0.36, y + 0.33, 0, 0.156, 0.035, 0.156, 10); }
}
