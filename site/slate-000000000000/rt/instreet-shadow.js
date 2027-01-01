// instreet `shadow`: while the view turns indoors, a sun cascade that must be redrawn is laid out ahead of the
// turn, so that it serves longer before the view leaves it. Held cascades are also refreshed less often, since
// nothing new streams in around a player standing in a room. gc-sun keeps deciding when a cascade is due.

const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;

/** Box of the slice [n, fr] of view `v` along the light axes, as r-shadow fits it. */
export function slice(B, v, eye, tx, ty, n, fr, X, Y, Z) {
  const A = [X, Y, Z];
  for (let k = 0; k < 3; k++) {
    const a = A[k], o = dot(a, eye[0], eye[1], eye[2]), w = -dot(a, v[2], v[6], v[10]);
    const e = Math.abs(dot(a, v[0], v[4], v[8]) * tx) + Math.abs(dot(a, v[1], v[5], v[9]) * ty);
    B[k * 2] = o + Math.min((w - e) * n, (w - e) * fr); B[k * 2 + 1] = o + Math.max((w + e) * n, (w + e) * fr);
  }
  return B;
}

/** View matrix `v` turned by `a` radians about the world's up axis, around the eye. */
export function turned(v, eye, a, o) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let r = 0; r < 3; r++) {
    const x = v[r], y = v[4 + r], z = v[8 + r];
    // The camera turns by +a about +y, so its axes do too.
    const X = x * c + z * s, Z = -x * s + z * c;
    o[r] = X; o[4 + r] = y; o[8 + r] = Z;
    o[12 + r] = -(X * eye[0] + y * eye[1] + Z * eye[2]);
  }
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}

/**
 * Widens box B toward where the view will be. `grow` is how much larger than B's own size the box may become.
 * Returns the box to fit.
 */
export function ahead(B, v, eye, tx, ty, n, fr, X, Y, Z, lead, grow, T = new Float64Array(6), W = new Float64Array(16)) {
  if (!lead) return B;
  const x0 = B[0], x1 = B[1], y0 = B[2], y1 = B[3];
  const mx = (x1 - x0) * grow, my = (y1 - y0) * grow;
  for (let k = 1; k <= 3; k++) {
    slice(T, turned(v, eye, (lead * k) / 3, W), eye, tx, ty, n, fr, X, Y, Z);
    const a = Math.min(B[0], T[0]), b = Math.max(B[1], T[1]), c = Math.min(B[2], T[2]), d = Math.max(B[3], T[3]);
    if (b - a > mx || d - c > my) {
      // Take the share of this step that still fits.
      const f = Math.max(0, Math.min(1, (mx - (B[1] - B[0])) / Math.max(b - a - (B[1] - B[0]), 1e-6), (my - (B[3] - B[2])) / Math.max(d - c - (B[3] - B[2]), 1e-6)));
      B[0] += (a - B[0]) * f; B[1] += (b - B[1]) * f; B[2] += (c - B[2]) * f; B[3] += (d - B[3]) * f;
      break;
    }
    B[0] = a; B[1] = b; B[2] = c; B[3] = d;
    B[4] = Math.min(B[4], T[4]); B[5] = Math.max(B[5], T[5]);
  }
  return B;
}

export function shadows(S, Mover) {
  const { ctx, tune } = S, csm = ctx.csm;
  if (!csm?.rsh) throw new Error('cascades are not placed by r-shadow');
  const T = new Float64Array(6), W = new Float64Array(16);
  let yaw = NaN, rate = 0, lead = 0;

  const H = {
    /** Multiplier of the ages after which held cascades are refreshed. */
    get age() { return S.is('shadow') ? tune.age : 1; },
    fit(i, B, f, X, Y, Z) {
      if (!lead || !S.is('shadow')) return;
      const s = csm.slots[i];
      ahead(B, f.view, f.eye, 1 / f.proj[0], 1 / f.proj[5], i === 0 ? 0 : s.near, s.far, X, Y, Z, lead, 1 + tune.lead, T, W);
    },
  };
  csm.instreet = H;

  // r-tod's moving cascades fit their own box.
  const P = Mover?.prototype;
  if (P && typeof P.box === 'function' && typeof P.place === 'function' && !P.instreet) {
    const box = P.box, place = P.place;
    P.instreet = true;
    P.place = function (i, f) {
      const h = this.csm?.instreet;
      if (!h || !this.gcHeld || !this.fit) return place.call(this, i, f);
      this.instreetFit = true;
      try { return place.call(this, i, f); } finally { this.instreetFit = false; }
    };
    P.box = function (i, f, X, Y, Z) { const B = box.call(this, i, f, X, Y, Z); if (this.instreetFit) this.csm.instreet.fit(i, B, f, X, Y, Z); return B; };
  }

  return {
    frame(f) {
      const v = f.view, now = Math.atan2(v[2], v[10]), dt = f.dt || 0;
      if (dt > 0) {
        let a = now - yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
        const r = Number.isFinite(a) && Math.abs(a) < 0.5 ? a / dt : 0;
        rate += (r - rate) * Math.min(1, dt * 8);
        yaw = now;
      }
      lead = Math.abs(rate) > 0.15 ? Math.max(-0.6, Math.min(0.6, rate * 0.6)) : 0;
    },
    rest() { yaw = NaN; rate = 0; lead = 0; },
    get lead() { return lead; },
  };
}
