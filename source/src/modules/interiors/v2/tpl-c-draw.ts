import type { Atlas } from '../atlas.ts';
import type { Side } from '../looks/site.ts';
import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';
import { Face } from '../ornament.ts';

type G = CanvasRenderingContext2D;
const W = 240, H = 180;

const rect = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const oval = (g: G, c: string, x: number, y: number, rx: number, ry = rx) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
const ring = (g: G, c: string, x: number, y: number, rx: number, ry = rx, lw = 2) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.stroke(); };
const path = (g: G, c: string, lw: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const text = (g: G, s: string, x: number, y: number, size: number, c: string, align: CanvasTextAlign = 'center', font = 'bold #px Helvetica, Arial, sans-serif') => {
  g.fillStyle = c; g.font = font.replace('#', String(size)); g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
};
const SERIF = 'bold #px Georgia, serif', MONO = '#px Courier New, monospace', HAND = 'italic #px Georgia, serif';
const rows = (g: G, x: number, y: number, w: number, n: number, c = '#a8a8a4') => { for (let i = 0; i < n; i++) rect(g, c, x, y + i * 9, w * (i % 4 === 3 ? 0.55 : 1), 3); };
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const HUES = ['#c8553d', '#e0a030', '#4f8a5b', '#3f6fa8', '#8a5a9a', '#3f9a9a'];

function sheet(g: G, title: string, c: string, bg = '#f6f4ee') {
  rect(g, bg, -2, -2, W + 4, H + 4); rect(g, c, -2, -2, W + 4, 32); text(g, title, W / 2, 16, 17, '#fff');
}
function list(title: string, c: string, items: string, dark = false) {
  return (g: G) => {
    sheet(g, title, c, dark ? '#26302c' : '#f6f4ee');
    const l = items.split('|');
    l.forEach((s, i) => {
      const [a, b = ''] = s.split('='), y = 50 + i * (124 / l.length);
      text(g, a, 18, y, 15, dark ? '#eee8d8' : '#333', 'left', dark ? HAND : '15px Helvetica, Arial, sans-serif');
      text(g, b, W - 18, y, 15, dark ? '#e8c070' : c, 'right');
      rect(g, dark ? '#3c4842' : '#dcdad4', 14, y + 11, W - 28, 1);
    });
  };
}
function crest(g: G, title: string, c: string, mark: (x: number, y: number) => void) {
  rect(g, c, -2, -2, W + 4, H + 4);
  oval(g, '#d8b860', W / 2, 78, 54); oval(g, c, W / 2, 78, 46); mark(W / 2, 78);
  text(g, title, W / 2, 156, 18, '#f0e6c8', 'center', SERIF);
}

const CHARTS = {
  rates: list("TODAY'S RATES", '#1f3a5a', 'Savings=3.10%|12-month CD=4.05%|Auto loan=5.49%|Home equity=6.75%|30-yr mortgage=6.20%'),
  service: list('SERVICE MENU', '#a8322a', 'Oil change=$49|Tire rotation=$25|Brake service=$149|Alignment=$99|Battery test=Free'),
  salon: list('SERVICES', '#8a4a6a', 'Cut & style=$55|Colour=$110|Blowout=$40|Manicure=$30|Facial=$85'),
  classes: list('CLASS SCHEDULE', '#1f4a7a', 'Spin=6:00|Strength=9:00|Yoga=12:00|Circuit=5:30|Mobility=7:00'),
  worship: list('THIS WEEK', '#5a3a4a', 'Morning gathering=9:00|Main gathering=10:30|Study group=Wed 7:00|Volunteers=Thu 7:30|Community meal=Sat 12:00'),
  directory: list('DIRECTORY', '#1f3a5a', 'Information=100|Records=110|Permits=120|Payments=130|Hearing room=200'),
  shipping: list('SHIPPING TODAY', '#5a4a2a', 'Dock 1 · inbound=8:30|Dock 2 · outbound=10:00|Dock 3 · inbound=11:30|Dock 4 · outbound=2:00|Last pickup=4:30'),
  postage: list('POSTAL RATES', '#2a3f7a', 'Letter=$0.78|Postcard=$0.61|Flat rate box=$10.40|Priority=$9.85|International=$1.70'),
  prints: list('PRINT SERVICES', '#2c5a8a', 'Copies=$0.12|Colour copies=$0.59|Posters=$18|Binding=$6|Business cards=$25'),
  specials: list('WEEKLY SPECIALS', '#3a6a2a', 'Apples=$1.49/lb|Tomatoes=$1.99/lb|Fresh bread=$3.49|Eggs=$2.99|Rice 10 lb=$8.99'),
  menu: list("TONIGHT'S MENU", '#7a2a20', 'Soup of the day=8|Garden salad=11|Roast chicken=22|Catch of the day=26|House dessert=9', true),
  coffee: list('COFFEE', '#5a3a24', 'Espresso=3.00|Americano=3.50|Cappuccino=4.50|Latte=4.75|Cold brew=4.25', true),
  taps: list('ON TAP', '#4a2a1a', 'Prairie Lager=6|Harvest Ale=7|Hazy IPA=8|Oatmeal Stout=7|House Red=9', true),
  fireroster: list('SHIFT ROSTER', '#9a2a20', 'Engine 1 · Capt. Reyes=A|Engine 1 · Ortiz=A|Truck 3 · Kim=A|Medic 2 · Bauer=A|Training drill=14:00'),
  shelflist: list('NEW THIS MONTH', '#6a3a2a', 'Fiction=Aisle 1|History=Aisle 2|Science=Aisle 3|Children=Aisle 4|Author talk=Thu 7pm'),

  growth(g: G) {
    sheet(g, 'QUARTERLY RESULTS', '#24483c');
    path(g, '#888', 2, 30, 44, 30, 160, 224, 160);
    for (let i = 0; i < 7; i++) { const h = 30 + i * 11 + rnd(i) * 18; rect(g, '#6f9a88', 42 + i * 26, 160 - h, 16, h); }
    path(g, '#c8553d', 3, 50, 118, 76, 110, 102, 92, 128, 96, 154, 74, 180, 66, 206, 50);
  },
  diploma(g: G) {
    rect(g, '#f4eedc', -2, -2, W + 4, H + 4);
    path(g, '#8a7040', 3, 12, 12, 228, 12, 228, 168, 12, 168, 12, 12);
    text(g, 'Certificate', W / 2, 44, 26, '#3a2e20', 'center', SERIF);
    text(g, 'This is to certify that', W / 2, 74, 11, '#6a5a44', 'center', HAND);
    text(g, 'A. M. Whitfield', W / 2, 96, 18, '#3a2e20', 'center', HAND);
    rows(g, 60, 116, 120, 2, '#b8aa90'); oval(g, '#b8902e', 190, 142, 15); path(g, '#555', 1.5, 36, 146, 90, 146);
  },
  justice(g: G) {
    crest(g, 'COUNSELORS AT LAW', '#4a2020', (x, y) => {
      path(g, '#d8b860', 4, x, y - 30, x, y + 28); path(g, '#d8b860', 4, x - 28, y - 18, x + 28, y - 18); path(g, '#d8b860', 5, x - 14, y + 28, x + 14, y + 28);
      for (const d of [-26, 26]) { path(g, '#d8b860', 2, x + d - 10, y + 6, x + d, y - 18, x + d + 10, y + 6); oval(g, '#d8b860', x + d, y + 8, 12, 5); }
    });
  },
  listings(g: G) {
    sheet(g, 'AVAILABLE NOW', '#34506a');
    for (let i = 0; i < 6; i++) {
      const x = 14 + (i % 3) * 74, y = 40 + Math.floor(i / 3) * 70;
      rect(g, '#a8c8e0', x, y, 64, 44); rect(g, '#7a9a5a', x, y + 34, 64, 10); rect(g, ['#e8dcc0', '#b86a50', '#d0d4d8'][i % 3], x + 16, y + 18, 32, 20);
      g.fillStyle = '#5a4a44'; g.beginPath(); g.moveTo(x + 12, y + 19); g.lineTo(x + 32, y + 6); g.lineTo(x + 52, y + 19); g.fill();
      rect(g, '#5a4a44', x + 29, y + 27, 7, 11); rows(g, x, y + 50, 60, 2);
    }
  },
  floorplan(g: G) {
    rect(g, '#24508a', -2, -2, W + 4, H + 4);
    for (let i = 0; i < W; i += 15) rect(g, '#2f5c98', i, 0, 1, H);
    for (let i = 0; i < H; i += 15) rect(g, '#2f5c98', 0, i, W, 1);
    path(g, '#e8f0fa', 3, 30, 25, 210, 25, 210, 140, 30, 140, 30, 25);
    path(g, '#e8f0fa', 2, 100, 25, 100, 90, 30, 90); path(g, '#e8f0fa', 2, 150, 25, 150, 70, 210, 70); path(g, '#e8f0fa', 2, 120, 140, 120, 105, 210, 105);
    path(g, '#e8f0fa', 1, 30, 152, 210, 152); text(g, 'FLOOR PLAN  1:100', 210, 166, 11, '#e8f0fa', 'right');
  },
  code(g: G) {
    rect(g, '#1e222c', -2, -2, W + 4, H + 4);
    ['def train(model, data):', '  for epoch in range(50):', '    loss = model.step(data)', '    if loss < 0.01: break', '  return model', '', 'serve(app, port=8080)', '# deploy on green'].forEach((s, i) => text(g, s, 14, 22 + i * 19, 13, ['#c792ea', '#c792ea', '#d0d8e0', '#f0a060', '#c792ea', '#fff', '#82c0f0', '#6a9955'][i], 'left', MONO));
  },
  network(g: G) {
    sheet(g, 'SYSTEM STATUS', '#2a3f66', '#161c28');
    const P = Array.from({ length: 9 }, (_, i) => [30 + (i % 3) * 50 + rnd(i) * 16, 56 + Math.floor(i / 3) * 48 + rnd(i + 9) * 10]);
    P.forEach(([x, y], i) => { const [u, v] = P[(i * 4 + 1) % 9]; path(g, '#4a6a9a', 1.5, x, y, u, v); });
    P.forEach(([x, y], i) => oval(g, i === 4 ? '#e0a030' : '#5ac08a', x, y, 7));
    for (let i = 0; i < 6; i++) rect(g, '#5aa0e0', 180, 50 + i * 20, 20 + rnd(i + 3) * 30, 10);
  },
  swatches(g: G) {
    sheet(g, 'COLOUR & MATERIAL', '#3a3a3c');
    for (let i = 0; i < 18; i++) rect(g, `hsl(${(i % 6) * 55 + 10},${45 - Math.floor(i / 6) * 8}%,${40 + Math.floor(i / 6) * 17}%)`, 14 + (i % 6) * 36, 42 + Math.floor(i / 6) * 44, 32, 38);
  },
  onair(g: G) {
    rect(g, '#1a1414', -2, -2, W + 4, H + 4); path(g, '#e03a2a', 5, 16, 40, 224, 40, 224, 140, 16, 140, 16, 40); text(g, 'ON AIR', W / 2, 92, 52, '#ff4a36');
  },
  playbill(g: G) {
    rect(g, '#e8b84a', -2, -2, W + 4, H + 4); oval(g, '#b8402a', 70, 96, 52); oval(g, '#2a2a3a', 92, 110, 30);
    text(g, 'SEASON', 180, 50, 24, '#2a2a3a', 'center', SERIF); text(g, '2026', 180, 80, 24, '#b8402a', 'center', SERIF); rows(g, 140, 108, 80, 5, '#5a4a2a');
  },
  calendar(g: G) {
    sheet(g, 'THIS MONTH', '#3f5a7a');
    for (let i = 0; i < 35; i++) { const x = 15 + (i % 7) * 30, y = 40 + Math.floor(i / 7) * 27; rect(g, rnd(i) > 0.72 ? HUES[i % 6] : '#e6e4de', x, y, 27, 24); }
  },
  timeline(g: G) {
    sheet(g, 'A TIMELINE', '#6a3a2a', '#f2e8d4'); path(g, '#6a3a2a', 3, 16, 104, 224, 104);
    ['1450', '1600', '1776', '1865', '1945'].forEach((s, i) => { const x = 36 + i * 42, d = i % 2 ? 1 : -1; oval(g, '#a8402a', x, 104, 6); text(g, s, x, 104 + d * 20, 13, '#3a2a20', 'center', SERIF); rows(g, x - 16, d > 0 ? 134 : 50, 32, 3, '#b0a088'); });
  },
  worldmap(g: G) {
    rect(g, '#a9cbe0', -2, -2, W + 4, H + 4);
    for (let i = 20; i < W; i += 40) rect(g, 'rgba(255,255,255,.45)', i, 0, 1, H);
    for (let i = 30; i < H; i += 30) rect(g, 'rgba(255,255,255,.45)', 0, i, W, 1);
    const land = (c: string, ...q: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.fill(); };
    land('#d9c58e', 14, 40, 40, 30, 70, 34, 84, 48, 70, 62, 62, 80, 70, 92, 60, 90, 44, 72, 30, 56);
    land('#c4cf9a', 66, 94, 86, 100, 98, 114, 84, 134, 76, 160, 70, 150, 70, 122);
    land('#e2b98e', 112, 62, 116, 44, 130, 32, 142, 40, 140, 60, 124, 66);
    land('#d9c58e', 112, 72, 136, 70, 150, 92, 142, 108, 134, 134, 124, 132, 120, 104, 108, 92);
    land('#c4cf9a', 142, 36, 180, 30, 222, 38, 214, 56, 196, 70, 190, 96, 180, 84, 170, 100, 160, 80, 146, 82, 140, 62);
    land('#e2b98e', 186, 124, 204, 118, 218, 132, 212, 146, 188, 142);
  },
  sums(g: G) {
    rect(g, '#2c3a34', -2, -2, W + 4, H + 4);
    ['e^(iπ) + 1 = 0', '∫ f(x) dx = F(b) − F(a)', '∇·E = ρ/ε₀', 'lim x→0  sin x / x = 1'].forEach((s, i) => text(g, s, 18, 34 + i * 38, 18, '#e8e8e0', 'left', HAND));
  },
  orbits(g: G) {
    rect(g, '#10162c', -2, -2, W + 4, H + 4);
    for (let i = 0; i < 50; i++) rect(g, '#cfd8f0', rnd(i) * W, rnd(i + 60) * H, 1.5, 1.5);
    oval(g, '#f0b040', 120, 90, 14);
    for (let i = 0; i < 4; i++) { const r = 32 + i * 24, a = i * 1.9 + 0.5; ring(g, '#4a5a8a', 120, 90, r, r * 0.7, 1.2); oval(g, HUES[(i * 2) % 6], 120 + Math.cos(a) * r, 90 + Math.sin(a) * r * 0.7, 5 + i); }
  },
  periodic(g: G) {
    sheet(g, 'PERIODIC TABLE', '#2f5f6f');
    for (let j = 0; j < 7; j++) for (let i = 0; i < 18; i++) {
      if ((j === 0 && i > 0 && i < 17) || (j > 0 && j < 3 && i > 1 && i < 12)) continue;
      rect(g, i < 2 ? '#e08a70' : i < 12 ? '#e8c880' : i < 17 ? '#90c0a0' : '#90a8d8', 12 + i * 12, 50 + j * 15, 11, 14);
    }
  },
  molecule(g: G) {
    sheet(g, 'REACTION SCHEME', '#2f5f6f');
    for (const cx of [62, 178]) {
      const p: number[] = []; for (let i = 0; i <= 6; i++) p.push(cx + Math.cos(i * 1.047) * 28, 105 + Math.sin(i * 1.047) * 28);
      path(g, '#333', 3, ...p); ring(g, '#333', cx, 105, 15);
    }
    path(g, '#c8553d', 3, 104, 105, 136, 105, 128, 99); path(g, '#333', 3, 192, 81, 208, 54); text(g, 'OH', 212, 46, 14, '#c8553d');
  },
  helix(g: G) {
    sheet(g, 'GENOME RESEARCH', '#2f6a50');
    for (let i = 0; i <= 40; i++) {
      const x = 20 + i * 5, d = Math.sin(i / 4) * 36;
      if (i % 2 === 0) path(g, HUES[(i / 2) % 4], 3, x, 105 - d, x, 105 + d);
      oval(g, '#2f5a8a', x, 105 + d, 3.5); oval(g, '#2f8a60', x, 105 - d, 3.5);
    }
  },
  poster(g: G) {
    sheet(g, 'RESEARCH FINDINGS', '#3a4a7a');
    for (let c = 0; c < 3; c++) {
      const x = 12 + c * 75; rect(g, '#3a4a7a', x, 40, 50, 5); rows(g, x, 52, 66, 4);
      rect(g, '#e8ecf4', x, 92, 66, 50);
      for (let i = 0; i < 5; i++) { const h = 10 + rnd(i + c * 7) * 34; rect(g, HUES[(c + i) % 6], x + 6 + i * 12, 138 - h, 8, h); }
      rows(g, x, 150, 66, 3);
    }
  },
  fields(g: G) {
    sheet(g, 'FIELD TRIAL PLOTS', '#4a6a2a', '#efe8d4');
    for (let i = 0; i < 24; i++) { const x = 16 + (i % 6) * 35, y = 42 + Math.floor(i / 6) * 33; rect(g, ['#8aa85a', '#c8b060', '#a88a5a', '#6a9a5a'][Math.floor(rnd(i) * 4)], x, y, 32, 30); for (let k = 4; k < 30; k += 6) rect(g, 'rgba(0,0,0,.12)', x + k, y, 2, 30); }
  },
  topo(g: G) {
    rect(g, '#ece6d2', -2, -2, W + 4, H + 4);
    for (let i = 1; i < 8; i++) { ring(g, '#b08a5a', 80, 80, i * 13, i * 10, i % 4 ? 1 : 2); ring(g, '#b08a5a', 185, 120, i * 10, i * 12, 1); }
    path(g, '#4a8ac0', 4, 130, 0, 140, 50, 125, 100, 140, 140, 120, 180); path(g, '#b84a3a', 2, 0, 150, 90, 140, 240, 60);
  },
  strata(g: G) {
    sheet(g, 'GEOLOGIC SECTION', '#5a4a32');
    ['#8a6a4a', '#c8a870', '#a0a098', '#d8c8a0', '#8a5a48', '#707880'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 50 + i * 22); g.lineTo(W, 40 + i * 25); g.lineTo(W, H + 2); g.lineTo(0, H + 2); g.fill(); });
  },
  circuit(g: G) {
    sheet(g, 'CONTROL SCHEMATIC', '#8a3a1c');
    path(g, '#333', 2.5, 30, 60, 100, 60, 100, 150, 30, 150, 30, 60); path(g, '#333', 2.5, 100, 105, 210, 105, 210, 60, 150, 60, 150, 150, 210, 150, 210, 105);
    for (const [x, y] of [[50, 52], [22, 92], [165, 97], [140, 120]]) rect(g, '#c8784a', x, y, 30, 16);
  },
  abc(g: G) {
    rect(g, '#fff8e8', -2, -2, W + 4, H + 4);
    [...'ABCDEFGHIJKL'].forEach((s, i) => text(g, s, 40 + (i % 4) * 53, 36 + Math.floor(i / 4) * 55, 42, HUES[i % 6]));
  },
  drawings(g: G) {
    rect(g, '#c8a070', -2, -2, W + 4, H + 4);
    for (let i = 0; i < 6; i++) {
      const x = 12 + (i % 3) * 75, y = 14 + Math.floor(i / 3) * 82; rect(g, '#fff', x, y, 66, 70); oval(g, '#f0c030', x + 50, y + 16, 9);
      if (i % 2) { rect(g, HUES[i], x + 14, y + 36, 26, 24); path(g, '#a33', 4, x + 10, y + 38, x + 27, y + 22, x + 44, y + 38); } else { oval(g, HUES[(i + 2) % 6], x + 26, y + 40, 14); path(g, '#4a4', 3, x + 26, y + 50, x + 26, y + 66); }
    }
  },
  score(g: G) {
    rect(g, '#f6f0e0', -2, -2, W + 4, H + 4); text(g, 'Sonata in G', W / 2, 20, 18, '#222', 'center', SERIF);
    for (let k = 0; k < 3; k++) {
      const y = 48 + k * 44; for (let i = 0; i < 5; i++) rect(g, '#555', 16, y + i * 6, 208, 1);
      for (let i = 0; i < 11; i++) { const x = 30 + i * 18, n = y + Math.floor(rnd(i + k * 20) * 8) * 3; oval(g, '#222', x, n, 4.5, 3.5); rect(g, '#222', x + 3.5, n - 18, 1.5, 18); }
    }
  },
  body(g: G) {
    sheet(g, 'HUMAN ANATOMY', '#2f6f86');
    const x = 80; rect(g, '#dcae94', x - 5, 60, 10, 12); oval(g, '#dcae94', x, 52, 11, 13); oval(g, '#d08a78', x, 96, 20, 32); rect(g, '#d08a78', x - 22, 70, 44, 14);
    rect(g, '#dcae94', x - 30, 72, 9, 52); rect(g, '#dcae94', x + 21, 72, 9, 52); rect(g, '#dcae94', x - 14, 118, 11, 54); rect(g, '#dcae94', x + 3, 118, 11, 54);
    oval(g, '#f0b0b0', x - 8, 84, 6, 11); oval(g, '#f0b0b0', x + 8, 84, 6, 11); oval(g, '#b02030', x + 2, 92, 5, 6); oval(g, '#e8b888', x, 110, 11, 7);
    rows(g, 136, 52, 84, 13);
  },
  health(g: G) {
    sheet(g, 'STAY HEALTHY', '#4f7f6a'); oval(g, '#dcebe2', 66, 104, 44); rect(g, '#4f7f6a', 56, 76, 20, 56); rect(g, '#4f7f6a', 38, 94, 56, 20); rows(g, 130, 60, 90, 11);
  },
  teeth(g: G) {
    sheet(g, 'DENTAL HEALTH', '#2f8a8a');
    g.fillStyle = '#fffdf6'; g.strokeStyle = '#8a8070'; g.lineWidth = 2.5; g.beginPath();
    g.moveTo(72, 62); g.bezierCurveTo(40, 44, 34, 80, 46, 104); g.bezierCurveTo(52, 120, 50, 160, 60, 160); g.bezierCurveTo(68, 160, 66, 120, 72, 120);
    g.bezierCurveTo(78, 120, 76, 160, 84, 160); g.bezierCurveTo(94, 160, 92, 120, 98, 104); g.bezierCurveTo(110, 80, 104, 44, 72, 62); g.fill(); g.stroke();
    path(g, '#d07070', 4, 60, 146, 62, 96, 72, 90, 82, 96, 84, 146);
    rows(g, 136, 60, 86, 11);
  },
  eye(g: G) {
    rect(g, '#fbfaf6', -2, -2, W + 4, H + 4);
    ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D', 'E D F C Z P'].forEach((s, i) => text(g, s, W / 2, [30, 70, 98, 120, 139, 156][i], [44, 28, 20, 15, 12, 10][i], '#111'));
  },
  paw(g: G) {
    sheet(g, 'PET WELLNESS', '#4a6a3a'); oval(g, '#6a4a30', 70, 120, 26, 22);
    for (const [x, y] of [[38, 92], [58, 74], [82, 74], [102, 92]]) oval(g, '#6a4a30', x, y, 10, 13);
    rows(g, 136, 60, 86, 11);
  },
  court(g: G) {
    rect(g, '#f8f8f6', -2, -2, W + 4, H + 4);
    path(g, '#333', 2.5, 16, 24, 224, 24, 224, 156, 16, 156, 16, 24); path(g, '#333', 2.5, 120, 24, 120, 156); ring(g, '#333', 120, 90, 20, 20, 2.5);
    path(g, '#333', 2.5, 16, 64, 56, 64, 56, 116, 16, 116); path(g, '#333', 2.5, 224, 64, 184, 64, 184, 116, 224, 116);
    for (let i = 0; i < 5; i++) { const x = 70 + rnd(i) * 100, y = 40 + i * 24; ring(g, '#2a5ab0', x, y, 6); path(g, '#c83a2a', 2.5, x + 14, y - 6, x + 26, y + 6); path(g, '#c83a2a', 2.5, x + 26, y - 6, x + 14, y + 6); }
  },
  seal(g: G) { crest(g, 'PUBLIC SERVICE', '#1f3a5a', (x, y) => { for (let i = -2; i <= 2; i++) rect(g, '#d8b860', x + i * 11 - 3, y - 10, 6, 30); g.fillStyle = '#d8b860'; g.beginPath(); g.moveTo(x - 32, y - 12); g.lineTo(x, y - 32); g.lineTo(x + 32, y - 12); g.fill(); rect(g, '#d8b860', x - 32, y + 22, 64, 6); }); },
  badge(g: G) {
    crest(g, 'POLICE DEPARTMENT', '#1a2a48', (x, y) => { g.fillStyle = '#d8b860'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 15 : 36, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); });
  },
  safety(g: G) {
    sheet(g, 'SAFETY FIRST', '#c88a00', '#f4f0e0');
    g.fillStyle = '#f0b800'; g.beginPath(); g.moveTo(66, 52); g.lineTo(116, 146); g.lineTo(16, 146); g.fill(); text(g, '!', 66, 112, 56, '#222');
    text(g, '412', 176, 84, 44, '#2a6a3a'); text(g, 'DAYS WITHOUT', 176, 122, 13, '#333'); text(g, 'AN INCIDENT', 176, 140, 13, '#333');
  },
  pipes(g: G) {
    sheet(g, 'PLANT SCHEMATIC', '#5a4a2a', '#1c2428');
    path(g, '#4aa0e0', 5, 20, 70, 220, 70); path(g, '#e0604a', 5, 20, 140, 220, 140);
    for (const x of [60, 120, 180]) { path(g, '#8aa', 3, x, 70, x, 140); rect(g, '#5a6a70', x - 16, 90, 32, 30); oval(g, '#5ac08a', x, 105, 8); }
  },
  composite(g: G) {
    rect(g, '#f2ecdc', -2, -2, W + 4, H + 4); text(g, 'CHAPTER', W / 2, 14, 13, '#4a2a2a', 'center', SERIF);
    for (let i = 0; i < 40; i++) {
      const x = 20 + (i % 10) * 22.2, y = 40 + Math.floor(i / 10) * 37;
      rect(g, '#8a94a0', x - 9, y - 13, 18, 26); rect(g, ['#2a3040', '#5a2a30', '#3a3a3a', '#e0dcd4'][Math.floor(rnd(i) * 4)], x - 8, y + 5, 16, 8);
      oval(g, ['#e8c0a0', '#c89070', '#8a5a40', '#f0d0b8'][Math.floor(rnd(i + 50) * 4)], x, y - 2, 5, 6.5); oval(g, ['#3a2a20', '#1a1410', '#b08850'][Math.floor(rnd(i + 90) * 3)], x, y - 7, 5.2, 3);
    }
  },
  crest(g: G) {
    rect(g, '#6a1f2a', -2, -2, W + 4, H + 4);
    g.fillStyle = '#d8b860'; g.beginPath(); g.moveTo(80, 30); g.lineTo(160, 30); g.lineTo(160, 95); g.quadraticCurveTo(160, 135, 120, 155); g.quadraticCurveTo(80, 135, 80, 95); g.fill();
    rect(g, '#1f2f5a', 90, 40, 28, 45); rect(g, '#1f2f5a', 122, 89, 28, 30); oval(g, '#6a1f2a', 136, 62, 10); oval(g, '#6a1f2a', 104, 104, 10);
  },
  gems(g: G) {
    rect(g, '#1e2230', -2, -2, W + 4, H + 4);
    path(g, '#d8e8f4', 3, 80, 40, 160, 40, 186, 70, 120, 140, 54, 70, 80, 40); path(g, '#d8e8f4', 2, 54, 70, 186, 70); path(g, '#d8e8f4', 2, 100, 40, 92, 70, 120, 140, 148, 70, 140, 40);
    text(g, 'FINE JEWELRY', W / 2, 162, 15, '#d8b860', 'center', SERIF);
  },
} satisfies Record<string, (g: G) => void>;

export type Chart = keyof typeof CHARTS;

export interface Mark { s: Side; t: number; y: number; w: number; h: number; chart?: Chart; sign?: string; ink: number; off: number }

const art = (A: Atlas, k: Chart): UV => A.add(`tplc|${k}`, W, H, (g) => CHARTS[k](g));

export function drawMarks(st: Stage, marks: Mark[]) {
  if (!st.atlas) return;
  for (const m of marks) {
    const w = m.s.w, sg = m.s.n[0] * -w.dz + m.s.n[1] * w.dx > 0 ? 1 : -1;
    st.M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    const F = new Face(st.M, sg * m.s.off, sg), a = m.t - m.w / 2, b = m.t + m.w / 2, e = m.sign ? 0.02 : 0.035;
    F.bar('paint', m.sign ? m.ink : 0x3e3832, a - e, b + e, m.y - e, m.h + 2 * e, 0.025, m.off);
    const uv = m.chart ? art(st.atlas, m.chart) : st.atlas.label(m.sign ?? '', m.ink, 0xf6f2ea, Math.round((m.w / m.h) * 2) / 2);
    F.flat('sign', 0xffffff, a, b, m.y, m.y + m.h, m.off + 0.03, 1, 1, uv);
  }
  st.M.place();
}
