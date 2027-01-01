type G = CanvasRenderingContext2D;

export const SHEET = 1024;
export const TURF_X = 42, TURF_Z = 84;
export const YD = 0.9144, FW = (160 / 6) * YD, FL = 60 * YD, GL = 50 * YD;
export const SEAT_W = 12, SEAT_D = 12;

export type Tile = [number, number, number, number];
export const TILES = {
  field: [0, 0, 512, 1024],
  seats: [520, 8, 240, 240],
  club: [776, 8, 240, 240],
  plain: [536, 272, 32, 32],
  board: [520, 320, 496, 160],
  ribbon: [520, 496, 496, 48],
  glass: [520, 560, 496, 120],
  brick: [520, 696, 240, 120],
  lamps: [776, 696, 240, 120],
} satisfies Record<string, Tile>;

const ORANGE = '#e8642a', NAVY = '#13294b', WHITE = '#f1f0ea', TURF = '#3d6e31';

const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function say(g: G, text: string, x: number, y: number, size: number, c: string, most: number, style = 'bold') {
  g.font = `${style} ${size}px Arial, Helvetica, sans-serif`;
  g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, x, y, most);
}
function blockI(g: G, x: number, y: number, h: number, c: string) {
  const w = 0.36 * h, s = 0.17 * h, t = 0.5 * h, f = 0.18 * h;
  fill(g, c, x - w, y - t, 2 * w, f); fill(g, c, x - w, y + t - f, 2 * w, f); fill(g, c, x - s, y - t, 2 * s, 2 * t);
}
function within(g: G, [x, y, w, h]: Tile, back: string, draw: (w: number, h: number) => void) {
  fill(g, back, x - 8, y - 8, w + 16, h + 16);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore();
}
function turned(g: G, x: number, y: number, a: number, draw: () => void) { g.save(); g.translate(x, y); g.rotate(a); draw(); g.restore(); }

function field(g: G) {
  within(g, TILES.field, TURF, (w, h) => {
    g.translate(w / 2, h / 2); g.scale(w / (TURF_X * 20), h / (TURF_Z * 20));
    const X = FW * 10, Z = FL * 10, E = GL * 10, B = 18;
    for (let i = 0; i < 20; i++) if (i % 2) fill(g, '#376a2d', -X, -E + i * 50 * YD, 2 * X, 50 * YD);
    fill(g, WHITE, -X - B, -Z - B, 2 * (X + B), 2 * (Z + B));
    for (let i = 0; i < 20; i++) fill(g, i % 2 ? '#376a2d' : TURF, -X, -E + i * 50 * YD, 2 * X, 50 * YD + 0.5);
    for (let i = 0; i <= 20; i++) fill(g, WHITE, -X, -E + i * 50 * YD - 1.5, 2 * X, 3);
    for (let i = 1; i < 100; i++) if (i % 5) for (const x of [-61, 61]) fill(g, WHITE, x - 4, -E + i * 10 * YD - 1, 8, 2);
    for (const s of [-1, 1]) {
      fill(g, ORANGE, -X, s < 0 ? -Z : E, 2 * X, Z - E);
      turned(g, 0, (s * (Z + E)) / 2, s < 0 ? 0 : Math.PI, () => say(g, 'ILLINOIS', 0, 2, 78, NAVY, 440, 'italic 900'));
      fill(g, WHITE, s < 0 ? -X - B - 52 : X + B, -234, 52, 468);
      fill(g, ORANGE, s < 0 ? -X - B - 47 : X + B + 16, -229, 31, 458);
      for (let n = 1; n < 10; n++) turned(g, s * (X - 100), -E + n * 100 * YD, (s * Math.PI) / 2, () => say(g, `${Math.min(n, 10 - n)} 0`, 0, 0, 30, WHITE, 50));
    }
    fill(g, TURF, -70, -70, 140, 140);
    turned(g, 0, 0, Math.PI / 2, () => { blockI(g, 0, 0, 118, WHITE); blockI(g, 0, 0, 108, NAVY); blockI(g, 0, 0, 96, ORANGE); });
  });
}

function seats(g: G, tile: Tile, step: string, seat: string, edge: string, split: boolean) {
  within(g, tile, step, (w, h) => {
    const rows = 10, r = h / rows;
    for (let i = 0; i < rows; i++) {
      const y = i * r;
      fill(g, '#3c3d40', 0, y + r * 0.5, w, r * 0.5);
      fill(g, seat, 14, y + 2, w - 28, r * 0.5);
      fill(g, edge, 14, y + 2, w - 28, 2.5);
      if (split) for (let x = 14; x < w - 14; x += 11) fill(g, '#4a4c50', x, y + 2, 2, r * 0.5);
      fill(g, '#b9b7b0', 0, y, 12, r * 0.8); fill(g, '#b9b7b0', w - 12, y, 12, r * 0.8);
    }
  });
}

export function paintBowl(g: G) {
  fill(g, '#808080', 0, 0, SHEET, SHEET);
  field(g);
  seats(g, TILES.seats, '#66666a', '#8f949a', '#aeb1b5', false);
  seats(g, TILES.club, '#85837f', '#2c3f66', '#4a5f8a', true);
  within(g, TILES.plain, '#ffffff', (w, h) => fill(g, '#ffffff', 0, 0, w, h));
  within(g, TILES.board, '#141a2a', (w, h) => {
    fill(g, NAVY, 0, 0, w, h);
    fill(g, ORANGE, 0, 0, w, 26); fill(g, ORANGE, 0, h - 18, w, 18);
    say(g, 'GIES MEMORIAL STADIUM', w / 2, 14, 20, NAVY, w - 40, '900');
    blockI(g, w / 2, 84, 92, WHITE); blockI(g, w / 2, 84, 82, ORANGE);
    for (const [x, t] of [[110, 'ILLINOIS'], [w - 110, 'GUEST']] as const) { say(g, t, x, 56, 24, WHITE, 150); say(g, '0', x, 102, 56, '#ffb35c', 100); }
  });
  within(g, TILES.ribbon, '#141a2a', (w, h) => {
    fill(g, ORANGE, 0, 0, 70, h); fill(g, '#16336a', w - 70, 0, 70, h);
    say(g, 'FIGHTING ILLINI', w / 2, h / 2 + 2, 36, WHITE, w - 170, '900');
  });
  within(g, TILES.glass, '#d8d8d2', (w, h) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) fill(g, (i * 7 + j * 3) % 5 ? '#3f4f5e' : '#56697a', i * (w / 8) + 5, j * (h / 2) + 8, w / 8 - 10, h / 2 - 14);
  });
  within(g, TILES.brick, '#84503f', (w, h) => {
    for (let i = 0; i < 4; i++) { fill(g, '#cfc5ae', i * 60 + 14, 18, 32, 84); fill(g, '#3a3230', i * 60 + 19, 24, 22, 74); }
    fill(g, '#cfc5ae', 0, 0, w, 8);
  });
  within(g, TILES.lamps, '#30384a', (w, h) => {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) fill(g, '#f4f6ff', i * 40 + 5, j * 40 + 6, 30, 28);
  });
}
