export function withFoot(car: number, foot = 0) {
  return car < 0 && foot > 0 ? car + Math.min(foot, -car) * 0.25 : car + foot;
}
