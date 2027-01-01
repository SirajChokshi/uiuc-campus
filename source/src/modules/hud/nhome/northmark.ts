

const N = [-2.65, -3.85, -0.77, -3.85, 0.9, 1.33, 0.9, -3.85, 2.65, -3.85, 2.65, 4.95, 0.78, 4.95, -0.9, -0.21, -0.9, 4.95, -2.65, 4.95];

export function northMark(g: CanvasRenderingContext2D, x: number, y: number, u: number, ink: string) {
  g.beginPath(); g.arc(x, y, 8.5 * u, 0, Math.PI * 2);
  g.fillStyle = '#f2f5fa'; g.fill();
  g.lineWidth = 1.5; g.strokeStyle = ink; g.stroke();
  g.beginPath();
  g.moveTo(x + N[0] * u, y + N[1] * u);
  for (let i = 2; i < N.length; i += 2) g.lineTo(x + N[i] * u, y + N[i + 1] * u);
  g.closePath();
  g.fillStyle = '#101827'; g.fill();
}
