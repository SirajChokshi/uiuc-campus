import { FONT, label } from '../draw.ts';
import { shownGoal } from '../peaceful-hud/block.ts';
import { companyOf, tagLines, type Accompanied } from './words.ts';

type Acts = Parameters<typeof shownGoal>[0];

export function goalTag(g: CanvasRenderingContext2D, A: Acts, title: string, x: number, y: number, box: readonly [number, number, number, number], color: string, width: (t: string) => number) {
  const o = shownGoal(A) as Accompanied | null | undefined;
  const lines = tagLines(title, companyOf(o, A?.active), x, y, box, width);
  const half = Math.max(0, ...lines.map((l) => width(l.text))) / 2 + 4;
  const room: [number, number, number, number] = [lines[0].x - half, lines[0].y - 9, lines[0].x + half, lines[lines.length - 1].y + 9];
  return {
    room,
    draw: () => {
      if (lines.some((l) => !l.first)) {
        g.beginPath(); g.roundRect(room[0] - 4, room[1] - 2, room[2] - room[0] + 8, room[3] - room[1] + 4, 4);
        g.fillStyle = 'rgba(9,13,21,.9)'; g.fill(); g.lineWidth = 1; g.strokeStyle = color; g.stroke();
      }
      for (const l of lines) label(g, l.text, l.x, l.y, 600, 12, l.first ? color : '#fff');
    },
  };
}

export function planTag(g: CanvasRenderingContext2D, title: string, company: readonly string[], x: number, y: number, box: readonly [number, number, number, number], color: string, width: (t: string) => number) {
  const lines = tagLines(title, company, x, y, box, width, 16);
  const half = Math.max(0, ...lines.map((l) => width(l.text))) / 2 + 8;
  const room: [number, number, number, number] = [lines[0].x - half, lines[0].y - 11, lines[0].x + half, lines[lines.length - 1].y + 11];
  return {
    room,
    draw: () => {
      g.beginPath(); g.roundRect(room[0], room[1], room[2] - room[0], room[3] - room[1], 4);
      g.fillStyle = 'rgba(9,13,21,.9)'; g.fill(); g.lineWidth = 1; g.strokeStyle = color; g.stroke();
      g.font = `600 12.5px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const l of lines) { g.fillStyle = l.first ? color : '#fff'; g.fillText(l.text, l.x, l.y + 0.5); }
    },
  };
}
