// Column-major matrices, WebGPU clip depth 0..1.
export function perspective(fovy, aspect, near, far, o = new Float32Array(16)) {
  const f = 1 / Math.tan(fovy / 2);
  o.fill(0); o[0] = f / aspect; o[5] = f; o[10] = far / (near - far); o[11] = -1; o[14] = (near * far) / (near - far);
  return o;
}
export function mul(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
/** View matrix from eye position and unit quaternion. */
export function viewFrom(p, q, o = new Float32Array(16)) {
  const [x, y, z, w] = q;
  const r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  for (let i = 0; i < 3; i++) { o[i] = r[i * 3]; o[4 + i] = r[i * 3 + 1]; o[8 + i] = r[i * 3 + 2]; o[12 + i] = -(r[i * 3] * p[0] + r[i * 3 + 1] * p[1] + r[i * 3 + 2] * p[2]); }
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}
export function invert(m, o = new Float32Array(16)) {
  const a = m, b = new Float64Array(16);
  b[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  b[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  b[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  b[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  b[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  b[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  b[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  b[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  b[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  b[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  b[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  b[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  b[3] = -a[1] * a[6] * a[11] + a[1] * a[10] * a[7] + a[5] * a[2] * a[11] - a[5] * a[10] * a[3] - a[9] * a[2] * a[7] + a[9] * a[6] * a[3];
  b[7] = a[0] * a[6] * a[11] - a[0] * a[10] * a[7] - a[4] * a[2] * a[11] + a[4] * a[10] * a[3] + a[8] * a[2] * a[7] - a[8] * a[6] * a[3];
  b[11] = -a[0] * a[5] * a[11] + a[0] * a[10] * a[7] + a[4] * a[1] * a[11] - a[4] * a[10] * a[3] - a[8] * a[1] * a[7] + a[8] * a[6] * a[3];
  b[15] = a[0] * a[5] * a[10] - a[0] * a[9] * a[6] - a[4] * a[1] * a[10] + a[4] * a[9] * a[2] + a[8] * a[1] * a[6] - a[8] * a[5] * a[2];
  const d = 1 / (a[0] * b[0] + a[1] * b[4] + a[2] * b[8] + a[3] * b[12]);
  for (let i = 0; i < 16; i++) o[i] = b[i] * d;
  return o;
}
