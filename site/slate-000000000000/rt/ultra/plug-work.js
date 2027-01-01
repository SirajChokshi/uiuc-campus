/* boot bundle */
// ship-read.js
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const rotl = (x, r) => x << r | x >>> 32 - r;
const mix = (h) => {
	h = Math.imul(h ^ h >>> 16 | 0, 0x85ebca6b);
	h = Math.imul(h ^ h >>> 13 | 0, 0xc2b2ae35);
	return h ^ h >>> 16 | 0;
};
/** src/core/pack-slots.ts `checksum`. */
const PIECE = 16384, piece = new Int32Array(PIECE), pieceBytes = new Uint8Array(piece.buffer);
function checksum(u) {
	const len = u.byteLength, n = len >>> 2, whole = n & -4, off = u.byteOffset & 3, step = off ? PIECE : whole || 4;
	const w = off ? piece : new Int32Array(u.buffer, u.byteOffset, n);
	let a = 625341585 ^ len, c = 0x9e3779b9 ^ len, d = 0x7f4a7c15, e = 0x6a09e667, i = 0;
	for (; i < whole; i += step) {
		const m = Math.min(step, whole - i);
		if (off) pieceBytes.set(new Uint8Array(u.buffer, u.byteOffset + i * 4, m * 4));
		for (let k = 0; k < m; k += 4) {
			a = Math.imul(rotl(a + Math.imul(w[k], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			c = Math.imul(rotl(c + Math.imul(w[k + 1], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			d = Math.imul(rotl(d + Math.imul(w[k + 2], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			e = Math.imul(rotl(e + Math.imul(w[k + 3], 0x85ebca6b) | 0, 13), 0x9e3779b1);
		}
	}
	for (i = whole; i < n; i++) a = Math.imul(rotl(a + Math.imul(u[i * 4] | u[i * 4 + 1] << 8 | u[i * 4 + 2] << 16 | u[i * 4 + 3] << 24, 0x85ebca6b) | 0, 17), 668265263);
	for (let k = n * 4; k < len; k++) c = Math.imul(rotl(c + Math.imul(u[k], 374761393) | 0, 11), 0x9e3779b1);
	const x = mix(rotl(a, 1) + rotl(c, 7) + rotl(d, 12) + rotl(e, 18) | 0), y = mix(Math.imul(a ^ d, 0x85ebca6b) ^ Math.imul(c ^ e, 0xc2b2ae35) ^ x | 0);
	let s = "";
	for (let k = 0; k < 30; k += 6) s += ABC[x >>> k & 63] + ABC[y >>> k & 63];
	return s;
}
/** Where each top folder of a drop appears under the build. Decoders are modules and ship with the build. */
const MOUNTS = {
	data: "slate-000000000000/data/",
	cutover: "cutover/"
};
/** Folders under those that belong to the client build. */
const CLIENT = ["cutover/stall/", "cutover/boot/files.bin"];
const GAP = 131072, MOST = 16 << 20, KEEP = 48 << 20, WAIT = 8, STREAMS = 8;
const TYPES = {
	json: "application/json",
	webp: "image/webp",
	jpg: "image/jpeg",
	png: "image/png",
	js: "text/javascript",
	mjs: "text/javascript",
	txt: "text/plain"
};
/** A fault no retry mends. */
const fault = (why) => Object.assign(/* @__PURE__ */ new Error(`shipped scenery: ${why}`), {
	final: true,
	shipped: true
});
/** Gives back memory nobody reads any more. */
const free = (x) => {
	const b = x.buffer ?? x;
	if (b.byteLength && b.transfer) try {
		b.transfer(0);
	} catch {}
};
/** A Response holding `b`, which is the caller's alone. */
const reply = (b, init) => {
	const r = new Response(b, init);
	free(b);
	return r;
};
const inflate$1 = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const plain = async (u, codec, size) => {
	if (!codec) return u;
	if (codec !== "d" && codec !== "z") throw fault(`unknown codec ${codec}`);
	let b;
	try {
		b = await inflate$1(u);
	} catch {
		throw fault("a cell does not unpack");
	}
	if (size !== void 0 && b.length !== size) throw fault("short cell");
	return b;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tally = () => ({
	requests: 0,
	bytes: 0,
	peak: 0
});
async function range(get, url, lo, len, fresh, stats) {
	if (url.includes("#")) [get, url] = awayRange(get, url);
	for (let i = 0;; i++) {
		let wait = 200 * (i + 1);
		try {
			stats.requests++;
			const r = await get(url, {
				headers: { range: `bytes=${lo}-${lo + len - 1}` },
				...fresh && { cache: "reload" }
			});
			if (r.status === 429) wait = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3));
			if (!r.ok) throw Object.assign(/* @__PURE__ */ new Error(`${url}: ${r.status}`), { final: r.status < 500 && r.status !== 429 });
			const b = new Uint8Array(await r.arrayBuffer());
			stats.bytes += b.length;
			const out = r.status === 200 ? b.subarray(lo, lo + len) : b;
			if (out.length !== len) throw new Error(`${url}: short read`);
			return out;
		} catch (e) {
			if (e.final || i >= 4) throw e;
			await sleep(wait);
		}
	}
}
/** One checked download of [lo, hi) of a pack. `list`: [at, stored, sum, what]. */
async function checked(get, url, lo, hi, list, stats) {
	const bad = (b) => list.find(([at, n, sum]) => sum && checksum(b.subarray(at - lo, at - lo + n)) !== sum);
	let b = await range(get, url, lo, hi - lo, false, stats);
	if (!bad(b)) return b;
	free(b);
	b = await range(get, url, lo, hi - lo, true, stats);
	const x = bad(b);
	if (x) throw fault(`${x[3] ? `library file ${x[3]}` : url} holds other bytes; the release was replaced or the file changed`);
	return b;
}
/** Lets at most STREAMS downloads of this thread run at once. */
function gate(stats) {
	const later = [];
	let busy = 0;
	return async (job) => {
		if (busy >= STREAMS) await new Promise((ok) => later.push(ok));
		else busy++;
		stats.peak = Math.max(stats.peak ?? 0, busy);
		try {
			return await job();
		} finally {
			const next = later.shift();
			if (next) next();
			else busy--;
		}
	};
}
/**
* Reads stored cells. Cells asked for in the same moment, by any caller, travel together when they lie close;
* a cell already on its way is not asked for twice. Each cell is checked.
*/
function store(urls, get, stats, wait = 0, slot = gate(stats)) {
	const flying = /* @__PURE__ */ new Map();
	let queue = [], timer = null;
	const send = async (r) => {
		try {
			const b = await slot(() => checked(get, urls[r.u], r.lo, r.hi, r.m.map(({ c }) => [
				c[1],
				c[2],
				c[5]
			]), stats));
			const out = await Promise.all(r.m.map(({ c }) => plain(b.subarray(c[1] - r.lo, c[1] - r.lo + c[2]), c[4], c[3])));
			if (r.m.every(({ c }) => c[4])) free(b);
			r.m.forEach((q, i) => {
				flying.delete(q.k);
				q.ok(out[i]);
			});
		} catch (e) {
			for (const q of r.m) {
				flying.delete(q.k);
				q.no(e);
			}
		}
	};
	const flush = () => {
		timer = null;
		const list = queue.sort((p, q) => p.c[0] - q.c[0] || p.c[1] - q.c[1]);
		queue = [];
		const runs = [];
		let g = null;
		for (const q of list) {
			const [u, at, n] = q.c;
			if (g && g.u === u && at - g.hi <= GAP && at + n - g.lo <= MOST) {
				g.hi = Math.max(g.hi, at + n);
				g.m.push(q);
			} else runs.push(g = {
				u,
				lo: at,
				hi: at + n,
				m: [q]
			});
		}
		runs.forEach(send);
	};
	return (list) => {
		const all = list.map((c) => {
			const k = `${c[0]}:${c[1]}:${c[2]}`;
			let p = flying.get(k);
			if (!p) {
				p = new Promise((ok, no) => queue.push({
					k,
					c,
					ok,
					no
				}));
				flying.set(k, p);
			}
			return p;
		});
		if (queue.length && !timer) {
			if (wait) timer = setTimeout(flush, wait);
			else flush();
		}
		return Promise.all(all);
	};
}
const hrefOf = (input, root) => {
	try {
		const u = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url, root);
		return u.origin + u.pathname;
	} catch {
		return "";
	}
};
const mounted = (root) => {
	const mounts = Object.values(MOUNTS).map((m) => root + m), own = CLIENT.map((m) => root + m);
	return (href) => mounts.some((m) => href.startsWith(m)) && !own.some((m) => href.startsWith(m));
};
const rangeOf = (input, init) => /^bytes=(\d+)-(\d*)$/.exec(new Headers(init?.headers ?? (typeof input === "object" ? input.headers : void 0)).get("range") ?? "");
const CELL = 7, ROW = 4, SUMLEN = 10;
/** Whole numbers below 2^31 take four bytes; anything else takes eight. */
const column = (list) => list.every((v) => (v | 0) === v) ? Int32Array.from(list) : Float64Array.from(list);
const usual = (s) => typeof s === "string" && s.length === SUMLEN;
/** Checksums side by side in one string; unusual ones apart. */
function sumsOf(list) {
	const odd = {}, parts = new Array(list.length);
	for (let i = 0; i < list.length; i++) if (usual(list[i])) parts[i] = list[i];
	else {
		parts[i] = " ".repeat(SUMLEN);
		odd[i] = list[i];
	}
	return {
		text: parts.join(""),
		odd
	};
}
const sumAt = (S, i) => Object.hasOwn(S.odd, i) ? S.odd[i] : S.text.slice(i * SUMLEN, (i + 1) * SUMLEN);
/** `table` as `openShipped` builds it, in columns. */
function flatten({ root, urls, addrs, files, libs, outside }) {
	const names = Object.keys(files), keys = Object.keys(libs), codecs = [], codecOf = /* @__PURE__ */ new Map();
	const size = [], first = [0], cells = [], sums = [], lsize = [], lfirst = [0], rows = [], lsums = [];
	for (const f of names) {
		const [n, spans] = files[f];
		size.push(n);
		for (const s of spans) {
			let c = codecOf.get(s[5]);
			if (c === void 0) codecOf.set(s[5], c = codecs.push(s[5]) - 1);
			cells.push(s[0], s[1], s[2], s[3], s[4], c, s[7]);
			sums.push(s[6]);
		}
		first.push(sums.length);
	}
	for (const k of keys) {
		const [n, list] = libs[k];
		lsize.push(n);
		for (const r of list) {
			rows.push(r[0], r[1], r[2], r[3]);
			lsums.push(r[4]);
		}
		lfirst.push(lsums.length);
	}
	return {
		root,
		urls,
		addrs,
		outside,
		flat: {
			names,
			size: column(size),
			first: Int32Array.from(first),
			cells: column(cells),
			sums: sumsOf(sums),
			codecs,
			keys,
			lsize: column(lsize),
			lfirst: Int32Array.from(lfirst),
			rows: column(rows),
			lsums: sumsOf(lsums)
		}
	};
}
/** Reads a flattened table. */
function view(F) {
	const { names, size, first, cells: C, sums, codecs, keys, lsize, lfirst, rows: L, lsums } = F;
	const at = /* @__PURE__ */ new Map(), lat = /* @__PURE__ */ new Map();
	names.forEach((f, i) => at.set(f, i));
	keys.forEach((k, i) => lat.set(k, i));
	const cell = (i) => {
		const o = i * CELL;
		return [
			C[o],
			C[o + 1],
			C[o + 2],
			C[o + 3],
			C[o + 4],
			codecs[C[o + 5]],
			sumAt(sums, i),
			C[o + 6]
		];
	};
	const row = (i) => {
		const o = i * ROW;
		return [
			L[o],
			L[o + 1],
			L[o + 2],
			L[o + 3],
			sumAt(lsums, i)
		];
	};
	const list = (a, b, of) => {
		const out = [];
		for (let i = a; i < b; i++) out.push(of(i));
		return out;
	};
	/** The first cell of file `k` that ends past `lo`. */
	const find = (k, lo) => {
		let a = first[k], b = first[k + 1];
		while (a < b) {
			const m = a + b >> 1, o = m * CELL;
			if (C[o] + C[o + 4] <= lo) a = m + 1;
			else b = m;
		}
		return a;
	};
	return {
		has: (f) => at.has(f),
		size: (f) => size[at.get(f)],
		/** Cells of `f` that reach into [lo, hi). */
		span(f, lo, hi) {
			const k = at.get(f), out = [];
			for (let i = find(k, lo), e = first[k + 1]; i < e && C[i * CELL] < hi; i++) out.push(cell(i));
			return out;
		},
		/** [address, offset] of one plain cell holding all of [off, off + len), or null. */
		place(f, off, len) {
			const k = at.get(f);
			if (k === void 0 || !(len > 0)) return null;
			const i = find(k, off), o = i * CELL;
			if (i >= first[k + 1] || codecs[C[o + 5]] || off < C[o] || off + len > C[o] + C[o + 4]) return null;
			return [C[o + 6], C[o + 2] + off - C[o]];
		},
		/** Calls `file` and `lib` for every plain cell and library range, keeping no copy of them. */
		plain(file, lib) {
			for (let o = 0; o < C.length; o += CELL) if (!codecs[C[o + 5]]) file(C[o + 6], C[o + 2], C[o + 3]);
			for (let o = 0; o < L.length; o += ROW) lib(L[o + 2], L[o + 3], L[o + 1]);
		},
		lib(key) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			return k === void 0 ? null : [lsize[k], list(lfirst[k], lfirst[k + 1], row)];
		},
		/** [length, address, offset] of a recorded library range, or null. */
		libRange(key, inner, len) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			if (k === void 0) return null;
			const n = len > 0 ? len : lsize[k] - inner;
			for (let i = lfirst[k], e = lfirst[k + 1]; i < e; i++) {
				const o = i * ROW;
				if (L[o] === inner && L[o + 1] === n) return [
					n,
					L[o + 2],
					L[o + 3]
				];
			}
			return null;
		},
		file: (k) => [size[k], list(first[k], first[k + 1], cell)],
		/**
		* Per address, the plain cells and library ranges behind it in stored order: [at, len, sum, what, path, off].
		* The first claim on a stored range wins.
		*/
		back(n) {
			const by = Array.from({ length: n }, () => []), total = first[names.length];
			const owner = new Int32Array(total + lfirst[keys.length]);
			const A = (j) => j < total ? C[j * CELL + 2] : L[(j - total) * ROW + 3], N = (j) => j < total ? C[j * CELL + 3] : L[(j - total) * ROW + 1];
			for (let k = 0; k < names.length; k++) for (let i = first[k]; i < first[k + 1]; i++) if (!codecs[C[i * CELL + 5]]) {
				owner[i] = k;
				by[C[i * CELL + 6]].push(i);
			}
			for (let k = 0; k < keys.length; k++) for (let i = lfirst[k]; i < lfirst[k + 1]; i++) {
				owner[total + i] = k;
				by[L[i * ROW + 2]].push(total + i);
			}
			return by.map((l) => {
				l.sort((p, q) => A(p) - A(q) || N(p) - N(q));
				const ids = [];
				for (let i = 0; i < l.length; i++) if (!i || A(l[i]) !== A(l[i - 1]) || N(l[i]) !== N(l[i - 1])) ids.push(l[i]);
				const m = ids.length, K = C instanceof Int32Array && L instanceof Int32Array && ids.every((j) => (A(j) + N(j) | 0) === A(j) + N(j)) ? Int32Array : Float64Array;
				const from = new K(m), len = new K(m), reach = new K(m), who = Int32Array.from(ids);
				let far = 0;
				for (let i = 0; i < m; i++) {
					from[i] = A(ids[i]);
					len[i] = N(ids[i]);
					reach[i] = far = Math.max(far, from[i] + len[i]);
				}
				return {
					length: m,
					from,
					len,
					reach,
					lib: (i) => who[i] >= total && !!keys[owner[who[i]]],
					file: (i) => who[i] < total,
					get(i) {
						const j = who[i];
						return j < total ? [
							from[i],
							len[i],
							sumAt(sums, j),
							"",
							names[owner[j]],
							C[j * CELL]
						] : [
							from[i],
							len[i],
							sumAt(lsums, j - total),
							keys[owner[j]],
							null,
							0
						];
					}
				};
			});
		}
	};
}
/** The plain shape of a flattened table, built only for whoever looks inside. */
function shown(T, V) {
	const F = T.flat, files = {}, seen = /* @__PURE__ */ new Map();
	const file = (k) => {
		let e = seen.get(k);
		if (!e) seen.set(k, e = V.file(k));
		return e;
	};
	F.names.forEach((f, k) => Object.defineProperty(files, f, {
		enumerable: true,
		configurable: true,
		get: () => file(k)
	}));
	const out = {
		root: T.root,
		urls: T.urls,
		addrs: T.addrs,
		files,
		outside: T.outside
	};
	let libs = null;
	const all = () => {
		const l = {};
		for (const k of F.keys) Object.defineProperty(l, k, {
			enumerable: true,
			configurable: true,
			get: () => V.lib(k)
		});
		return l;
	};
	Object.defineProperty(out, "libs", {
		enumerable: true,
		configurable: true,
		get: () => libs ??= all()
	});
	Object.defineProperty(out, "plain", { value: V.plain });
	return out;
}
/** The flattened table behind each reader and each plain view of it. */
const packed = /* @__PURE__ */ new WeakMap();
/** A reader over a table `openShipped` made, plain or flattened. */
function serve(table, get = globalThis.fetch.bind(globalThis), stats = tally(), onFault = () => {}) {
	const T = table.flat ? table : packed.get(table) ?? flatten(table);
	const { root, urls, addrs, outside } = T, V = view(T.flat), slot = gate(stats), read = store(urls, get, stats, WAIT, slot);
	const mine = mounted(root), direct = root + "ship/", far = new Set(outside);
	const address = addrs.map((_, i) => direct + i);
	let back = null, held = 0, plainTable = null;
	const kept = /* @__PURE__ */ new Map();
	const id = (s) => `${s[1]}:${s[2]}`;
	async function bytes(f, lo, hi) {
		const want = V.span(f, lo, hi);
		const got = /* @__PURE__ */ new Map(), need = [];
		for (const s of want) {
			const k = id(s);
			if (kept.has(k)) got.set(k, kept.get(k));
			else need.push(s);
		}
		(await read(need.map((s) => s.slice(1, 7)))).forEach((c, i) => got.set(id(need[i]), c));
		const out = new Uint8Array(hi - lo);
		for (const s of want) {
			const c = got.get(id(s)), from = Math.max(lo, s[0]), to = Math.min(hi, s[0] + s[4]);
			out.set(c.subarray(from - s[0], to - s[0]), from - lo);
			if (to - from < s[4] && !kept.has(id(s))) {
				kept.set(id(s), c.byteLength === c.buffer.byteLength ? c : c.slice());
				held += c.length;
				for (const [k, v] of kept) {
					if (held <= KEEP) break;
					kept.delete(k);
					held -= v.length;
				}
			}
		}
		return out.buffer;
	}
	const name = (input) => {
		const href = hrefOf(input, root);
		if (href.startsWith(root)) {
			const f = decodeURIComponent(href.slice(root.length));
			if (mine(href) || far.has(f)) return f;
		}
		return null;
	};
	/**
	* For readers that merge ranges themselves: [address, offset] where one whole stored range lies, or null.
	* Reads at that address are checked like any other.
	*/
	function place(url, off, len) {
		const f = name(url), q = f !== null ? V.place(f, off, len) : null;
		return q && [address[q[0]], q[1]];
	}
	/** [address, offset, length] of a library range the bake recorded. */
	function lib(key, inner = 0, len) {
		const r = V.libRange(key, inner, len);
		if (!r) throw fault(`library range ${key}@${inner}+${len ?? "rest"} is not one this bake recorded`);
		return [
			address[r[1]],
			r[2],
			r[0]
		];
	}
	const number = (url) => typeof url === "string" && url.startsWith(direct) ? +url.slice(direct.length) : -1;
	const index = () => back ??= V.back(addrs.length);
	const under = (l, at) => {
		let a = 0, b = l.length;
		while (a < b) {
			const m = a + b >> 1;
			if (l.reach[m] <= at) a = m + 1;
			else b = m;
		}
		return a;
	};
	/** The reverse of `place`: [path under the build, offset]. */
	function origin(url, at) {
		const a = number(url);
		if (a < 0) return null;
		const l = index()[a];
		if (!l) return null;
		for (let i = under(l, at); i < l.length && l.from[i] <= at; i++) if (l.file(i) && at < l.from[i] + l.len[i]) {
			const x = l.get(i);
			return [x[4], x[5] + at - x[0]];
		}
		return null;
	}
	/** One span a caller planned is one download, widened to whole cells so that each can be checked. Only spans past MOST are split. */
	async function placed(a, lo, hi) {
		const l = index()[a];
		if (!l) throw fault(`no address ${a}`);
		const list = [];
		let from = lo, to = hi;
		for (let i = under(l, lo); i < l.length && l.from[i] < hi; i++) {
			const x0 = l.from[i], x1 = x0 + l.len[i];
			if (x1 <= lo) continue;
			if ((x0 < lo || x1 > hi) && l.lib(i)) continue;
			list.push(l.get(i));
			from = Math.min(from, x0);
			to = Math.max(to, x1);
		}
		const url = urls[addrs[a][0]];
		if (to - from <= MOST || list.length < 2) {
			const b = await slot(() => checked(get, url, from, to, list, stats));
			if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
			const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
			free(b);
			return out;
		}
		const runs = [];
		let g = null;
		for (const x of list) if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST)) {
			g.hi = Math.max(g.hi, x[0] + x[1]);
			g.list.push(x);
		} else runs.push(g = {
			lo: x[0],
			hi: x[0] + x[1],
			list: [x]
		});
		const out = new Uint8Array(hi - lo);
		await Promise.all(runs.map(async (r) => {
			const b = await slot(() => checked(get, url, r.lo, r.hi, r.list, stats)), s = Math.max(lo, r.lo), e = Math.min(hi, r.hi);
			out.set(b.subarray(s - r.lo, e - r.lo), s - lo);
			free(b);
		}));
		return out.buffer;
	}
	async function answer(input, init) {
		const a = number(input);
		if (a >= 0) {
			const m = rangeOf(input, init);
			if (!m || !m[2]) return new Response(null, { status: 400 });
			const lo = +m[1], hi = +m[2] + 1;
			return reply(await placed(a, lo, hi), {
				status: 206,
				headers: { "content-length": String(hi - lo) }
			});
		}
		const f = name(input);
		if (f === null || far.has(f) && !rangeOf(input, init)) return get(input, init);
		if (!V.has(f)) return new Response(null, { status: 404 });
		const size = V.size(f);
		const type = {
			"content-type": TYPES[f.slice(f.lastIndexOf(".") + 1)] ?? "application/octet-stream",
			"accept-ranges": "bytes"
		};
		const m = rangeOf(input, init);
		if (!m) return reply(await bytes(f, 0, size), {
			status: 200,
			headers: {
				...type,
				"content-length": String(size)
			}
		});
		const lo = +m[1], hi = Math.min(size, m[2] ? +m[2] + 1 : size);
		if (lo >= hi) return new Response(null, { status: 416 });
		return reply(await bytes(f, lo, hi), {
			status: 206,
			headers: {
				...type,
				"content-length": String(hi - lo),
				"content-range": `bytes ${lo}-${hi - 1}/${size}`
			}
		});
	}
	const told = (e) => {
		if (e?.shipped) onFault(e.message);
		throw e;
	};
	const fetch = (input, init) => answer(input, init).catch(told);
	/** Answers every fetch of this thread for shipped files. */
	function install(G = globalThis) {
		G.fetch = fetch;
		G.__shipped = api;
		return api;
	}
	const api = {
		get table() {
			if (!plainTable) packed.set(plainTable = shown(T, V), T);
			return plainTable;
		},
		fetch,
		bytes,
		install,
		stats,
		place,
		origin,
		lib: (k, i, n) => {
			try {
				return lib(k, i, n);
			} catch (e) {
				return told(e);
			}
		},
		has: (f) => V.has(f),
		apart: (url) => addrs[number(url)]?.[1] === 1
	};
	packed.set(api, T);
	return api;
}
/** Records the first fault of a page and announces it. */
function report(message, G = globalThis) {
	if (G.__shipFault) return;
	G.__shipFault = message;
	console.error(`[ship] ${message}`);
	if (typeof G.dispatchEvent === "function" && typeof CustomEvent === "function") G.dispatchEvent(new CustomEvent("shipfault", { detail: message }));
}
/** Workers that carry the listener in an unbundled engine. */
const WORKERS = ["load-plan.js", "boot-ahead.js"];
/** Hands the table to each worker started from here whose script `takes` accepts. */
function handOver(takes, G = globalThis, S = G.__shipped) {
	if (typeof G.Worker !== "function") return;
	if (G.__shippedWorkers) {
		G.__shippedWorkers.push(takes);
		return;
	}
	const all = G.__shippedWorkers = [takes];
	const here = G.location?.href ?? S.table.root, table = packed.get(S) ?? S.table;
	G.Worker = new Proxy(G.Worker, { construct(C, args, to) {
		const w = Reflect.construct(C, args, to);
		const href = hrefOf(String(args[0]), here);
		if (all.some((t) => t(href))) {
			w.addEventListener?.("message", (e) => {
				if (e.data?.shipFault) {
					e.stopImmediatePropagation();
					report(e.data.shipFault, G);
				}
			});
			w.postMessage({ shipped: table });
		}
		return w;
	} });
}
/**
* In a worker: takes the table the page sent ahead of every other message. Import this first. Other wrappers of
* fetch set up before the table arrives keep working, because the table is looked up on each call.
*/
function listen(takes = () => false, G = globalThis) {
	if (typeof G.addEventListener !== "function" || typeof document !== "undefined" || G.__shippedListen) return;
	G.__shippedListen = true;
	let inner = G.fetch.bind(G);
	if (G.fetch.beneath) inner.beneath = G.fetch.beneath;
	let S = null;
	G.fetch = (input, init) => S ? S.fetch(input, init) : inner(input, init);
	G.addEventListener("message", (e) => {
		if (!e.data?.shipped) return;
		e.stopImmediatePropagation();
		inner = awayThrough(e.data.shipped.urls, inner);
		S = serve(e.data.shipped, inner, tally(), (m) => G.postMessage({ shipFault: m }));
		G.__shipped = S;
		handOver(takes, G, S);
	});
}
const AWAY = "https://uiuc-assets.chokshi.org/";
const AWAY_NAME = /^p-[0-9a-f]{64}\.bin$/, AWAY_SLOT = "id-away-";
const LOCAL = [
	"localhost",
	"127.0.0.1",
	"[::1]"
], LOCAL_BASE = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/$/;
const ONE_RANGE = /^bytes=\d+-\d*$/;
const localBase = (at) => {
	const m = typeof at === "string" ? LOCAL_BASE.exec(at) : null;
	return !!m && +m[1] <= 65535;
};
const webAt = (href) => {
	try {
		const u = new URL(href ?? ""), o = u.protocol === "blob:" ? new URL(u.origin) : u;
		return o.protocol === "http:" || o.protocol === "https:" ? o : null;
	} catch {
		return null;
	}
};
/** Where away packs are read from. On loopback that is always loopback, and `awayAt` counts only there. */
function awayBase(awayAt, lib, href = globalThis.location?.href) {
	const page = webAt(href), u = page ?? webAt(lib);
	if (u && LOCAL.includes(u.hostname)) return localBase(awayAt) ? awayAt : `${u.origin}/__away/`;
	if (!page && href === void 0) {
		if (localBase(awayAt)) return awayAt;
		throw fault("away packs need a page or a loopback address");
	}
	return AWAY;
}
/** What an away request carries: one Range, and no cookies, referrer or other headers. */
function awayInit(init) {
	const out = {
		mode: "cors",
		credentials: "omit",
		referrerPolicy: "no-referrer"
	};
	const range = init?.headers ? new Headers(init.headers).get("range") : null;
	if (range !== null) {
		if (!ONE_RANGE.test(range)) throw new TypeError("away packs are read one range at a time");
		out.headers = { range };
	}
	if (init?.signal) out.signal = init.signal;
	if (init?.cache && init.cache !== "only-if-cached") out.cache = init.cache;
	if (init?.priority) out.priority = init.priority;
	return out;
}
/** A fetch of away packs: `to(url)` gives the away address of a site address, or nothing. */
function awayGet(get, to) {
	const wrap = (g) => (input, init) => {
		const req = typeof Request === "function" && input instanceof Request ? input : null;
		const at = to(req ? req.url : String(input));
		if (!at) return g(input, init);
		let o;
		try {
			o = awayInit(req ? {
				headers: req.headers,
				signal: req.signal,
				cache: req.cache,
				...init
			} : init);
		} catch (e) {
			return Promise.reject(e);
		}
		return g(at, o);
	};
	return typeof get.beneath === "function" ? get.beneath(wrap) : wrap(get);
}
/** The away address of pack `name`. */
const awayUrl = (name, awayAt, lib) => {
	if (!AWAY_NAME.test(name)) throw fault("not an away pack");
	return awayBase(awayAt, lib) + name;
};
const awayGets = /* @__PURE__ */ new WeakMap();
/** `get` with the away packs named in `map` (site address -> away address) translated. One per `get`. */
function awayUnder(get) {
	let A = awayGets.get(get);
	if (!A) {
		const map = /* @__PURE__ */ new Map();
		A = {
			map,
			get: awayGet(get, (u) => map.get(u) ?? (u.includes(AWAY_SLOT) ? map.get(hrefOf(u, globalThis.location?.href)) : void 0))
		};
		awayGets.set(get, A);
	}
	return A;
}
/** Learns the away pack a table address names and returns its site address. */
function learn(A, url) {
	const [at, name, awayAt] = url.split("#");
	if (!A.map.has(at)) A.map.set(at, awayUrl(name, awayAt, at));
	return at;
}
const marked = (url) => typeof url === "string" && url.includes("#") && url.includes(AWAY_SLOT);
/** [get, site address] for a read of `url`. */
function awayRange(get, url) {
	if (!marked(url)) return [get, url];
	const A = awayUnder(get);
	return [A.get, learn(A, url)];
}
/** `get` that also sends direct reads of a table's away packs away. */
function awayThrough(urls, get) {
	const list = (urls ?? []).filter(marked);
	if (!list.length) return get;
	const A = awayUnder(get);
	for (const u of list) learn(A, u);
	return A.get;
}
// ship-list.js
/** Worker modules, relative to rt/. Filled in by tools/cutover/boot/bundle.mjs. */
const LIST = [
	"boot-ahead.js",
	"load-work.js",
	"load-plan.js",
	"ultra/plug-work.js"
];
const names = new Set((Array.isArray(LIST) ? LIST : WORKERS).map((f) => new URL(f, new URL("../ship-list.js", import.meta.url).href).href));
const takes = (href) => names.has(href);
// ship-work.js
listen(takes);
// boot-serve.js
const G = globalThis, inner = G.fetch, waiting = /* @__PURE__ */ new Map();
let port = null, id = 0;
G.addEventListener("message", (e) => {
	if (!e.data?.bootPort) return;
	e.stopImmediatePropagation();
	port = e.data.bootPort;
	port.onmessage = ({ data }) => {
		const done = waiting.get(data.id);
		waiting.delete(data.id);
		done?.(data.b ?? null);
	};
});
G.fetch = function(input, init) {
	if (!port || !(typeof input === "string" || input instanceof URL)) return inner.call(G, input, init);
	const keys = init ? Object.keys(init) : [], h = init?.headers;
	const range = keys.length === 1 && h && Object.keys(h).length === 1 ? /^bytes=(\d+)-(\d+)$/.exec(h.range ?? h.Range ?? "") : null;
	if (keys.length && !range) return inner.call(G, input, init);
	const ask = {
		id: ++id,
		url: new URL(String(input), location.href).href
	};
	if (range) {
		ask.lo = +range[1];
		ask.hi = +range[2] + 1;
	}
	return new Promise((ok) => {
		waiting.set(ask.id, ok);
		port.postMessage(ask);
	}).then((b) => b ? new Response(b, {
		status: range ? 206 : 200,
		headers: { "content-type": ask.url.endsWith(".json") ? "application/json" : "application/octet-stream" }
	}) : inner.call(G, input, init));
};
// ultra/ycover.js
const COVER = {
	least: 14,
	margin: 2.5,
	stride: .7,
	keep: 24
}, AHEAD = 3, PAST = 4, OVER = 8, BLOCK = 8, NONE = -1e9;
const guess = (a, i, w) => {
	const x = i % w;
	if (i < w) return x ? a[i - 1] : 0;
	if (!x) return a[i - w];
	const l = a[i - 1], u = a[i - w], d = a[i - w - 1];
	return Math.max(Math.min(l, u), Math.min(Math.max(l, u), l + u - d));
};
/** Ground lattice and metres of solid cover per cell of one inflated shelter tile, of either version. */
function readCover(C, b) {
	const N = C.tiles.n, side = C.lat + 1, h = new Float32Array(N * N);
	if (C.version === 1) {
		const g = new Float32Array(b.slice(0, side * side * 4).buffer);
		for (let i = 0; i < h.length; i++) h[i] = b[side * side * 4 + i] * C.step;
		return {
			g,
			h
		};
	}
	const F = C.format, q = new Int32Array(side * side), g = new Float32Array(side * side), P = {};
	let at = 0;
	for (let i = 0; i < q.length; i++) {
		let v = 0, s = 0, c;
		do {
			c = b[at++];
			v |= (c & 127) << s;
			s += 7;
		} while (c & 128);
		q[i] = guess(q, i, side) + (v >>> 1 ^ -(v & 1));
		g[i] = q[i] / F.gq;
	}
	for (const k of Object.keys(F.f)) {
		const w = F.n / F.f[k], a = new Uint8Array(w * w), mode = b[at++];
		if (mode === 0) a.fill(b[at++]);
		else if (mode === 1) {
			a.set(b.subarray(at, at + a.length));
			at += a.length;
		} else {
			for (let i = 0; i < a.length; i++) a[i] = b[at + i] + guess(a, i, w) & 255;
			at += a.length;
		}
		P[k] = a;
		if (P.roof && P.solid) break;
	}
	const f = F.f.solid, w = N / f;
	for (let i = 0; i < h.length; i++) {
		if (!P.roof[i]) continue;
		const c = P.solid[((i / N | 0) / f | 0) * w + (i % N / f | 0)];
		h[i] = c <= 16 ? c : c <= 32 ? 16 + (c - 16) * 2 : 48 + (c - 32) * 4;
	}
	return {
		g,
		h
	};
}
const knowsCover = (C) => !!C?.tiles?.at && C.lat > 0 && (C.version === 1 ? C.step > 0 : C.version === 2 && C.format?.f?.roof === 1 && C.format.f.solid > 0 && C.format.n === C.tiles.n);
/** Absolute roof heights of a tile without trunks and posts, or null when nothing stands there. */
function roofs(C, { g, h }) {
	const N = C.tiles.n, L = C.lat, S = N / L, least = COVER.least / (C.cell * C.cell);
	const top = new Float32Array(N * N).fill(NONE), seen = new Uint8Array(N * N), list = new Int32Array(N * N);
	const B = Math.ceil(N / BLOCK), peak = new Float32Array(B * B).fill(NONE);
	let most = NONE;
	for (let s = 0; s < N * N; s++) {
		if (!h[s] || seen[s]) continue;
		let n = 0, edge = false;
		list[n++] = s;
		seen[s] = 1;
		for (let k = 0; k < n; k++) {
			const i = list[k], x = i % N, z = i / N | 0;
			if (!x || !z || x === N - 1 || z === N - 1) edge = true;
			for (let e = 0; e < 4; e++) {
				const j = e === 0 ? x ? i - 1 : -1 : e === 1 ? x < N - 1 ? i + 1 : -1 : e === 2 ? i - N : i + N;
				if (j >= 0 && j < N * N && h[j] && !seen[j]) {
					seen[j] = 1;
					list[n++] = j;
				}
			}
		}
		if (n < (edge ? least / 3 : least)) continue;
		for (let k = 0; k < n; k++) {
			const i = list[k], x = i % N, z = i / N | 0, gx = (x + .5) / S, gz = (z + .5) / S, a = Math.min(L - 1, gx | 0), b = Math.min(L - 1, gz | 0), u = gx - a, v = gz - b, o = b * (L + 1) + a;
			const y = (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + L + 1] * (1 - u) + g[o + L + 2] * u) * v + h[i];
			top[i] = y;
			const p = (z / BLOCK | 0) * B + (x / BLOCK | 0);
			if (y > peak[p]) peak[p] = y;
			if (y > most) most = y;
		}
	}
	return most > NONE ? {
		top,
		peak,
		B,
		most
	} : null;
}
/**
* Layouts of a tile record. `low` is the first of the two thickness bits lent; `stride` the words per record when
* more follow the cells, and `moved(tab, r, metres)` carries those along when a record's base drops.
* `stems` leaves the lowest thickness bit to ydapple.js, which marks trunk cells with it.
*/
const PLAIN$1 = { low: 8 }, STEMS = { low: 9 };
const bitsOf = (L) => [
	16,
	20,
	24,
	28,
	L.low,
	L.low + 1
];
const BITS = bitsOf(PLAIN$1), STEM_BITS = bitsOf(STEMS);
const bits = (L) => L.low === 9 ? STEM_BITS : BITS;
/** Thickness with the lent bits clear. */
const coarse = (th, L) => L.low === 9 ? Math.min(249, Math.max(8, th + 7 & -8)) | th & 1 : Math.min(252, th + 3 & -4);
/** Cell word `w` of a marked tile, carrying code `c` (0 none). */
function pack(w, c, L = PLAIN$1) {
	let th = w >> 8 & 255;
	if (!th) return w;
	th = coarse(th, L);
	let o = (w & 255 | th << 8) >>> 0;
	for (let s = 16; s < 32; s += 4) o = (o | Math.round((w >>> s & 15) * 7 / 15) << s + 1) >>> 0;
	const B = bits(L);
	for (let k = 0; k < 6; k++) if (c >> k & 1) o = (o | 1 << B[k]) >>> 0;
	return o;
}
/**
* Opens the shelter map beside the dapple map at `url`. `load` inflates a file or a range { url, off, len }.
* Resolves to null where there is none.
*/
async function openCover(M, url, load, L = PLAIN$1) {
	const at = (f) => new URL(`../r-wet/${f}`, url).href;
	let C;
	try {
		C = await (await fetch(at("cover.json"))).json();
	} catch {
		return null;
	}
	return knowsCover(C) ? cover(M, C, (r) => load({
		url: at(r[2] ?? C.tiles.file),
		off: r[0],
		len: r[1]
	}), L) : null;
}
function cover(M, C, read, L = PLAIN$1) {
	const N = C.tiles.n, span = N * C.cell, INFO = M.info, TM = M.tile * M.texel, CM = TM / INFO, STRIDE = 1 + INFO * INFO;
	const held = /* @__PURE__ */ new Map(), key = (i, j) => i * 65536 + j;
	const tile = (i, j) => {
		const k = key(i, j);
		let t = held.get(k);
		if (t) {
			held.delete(k);
			held.set(k, t);
			return t.p;
		}
		const r = C.tiles.at[`${i}_${j}`];
		if (!r) return null;
		t = { v: null };
		t.p = read(r).then((b) => t.v = roofs(C, readCover(C, b)), () => null);
		held.set(k, t);
		return t.p;
	};
	/** Marks the cells of composed block `c` (layout of chunkOf) whose beams cross a building. */
	async function apply(data, c, B) {
		const len = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true);
		const tab = new Uint32Array(data.buffer, data.byteOffset + 4, len / 4), tf = new Float32Array(tab.buffer, tab.byteOffset, tab.length);
		const [gw, gh] = c.grid, head = gw * gh, { X, Y, Z } = B;
		const list = [];
		let x0 = 1e400, z0 = 1e400, x1 = -1e400, z1 = -1e400;
		for (let q = 0; q < head; q++) {
			if (!tab[q]) continue;
			const r = head + (tab[q] - 1) * (L.stride ?? STRIDE), base = tf[r];
			let lo = 1e400, hi = -1e400;
			for (let k = 1; k < STRIDE; k++) {
				const w = tab[r + k], th = w >> 8 & 255;
				if (!th) continue;
				const f = base + (w & 255) * M.step;
				if (f < lo) lo = f;
				if (f + th * M.step > hi) hi = f + th * M.step;
			}
			if (lo > hi) continue;
			lo -= AHEAD;
			hi += PAST;
			const u = (c.origin[0] + q % gw) * TM, v = (c.origin[1] + (q / gw | 0)) * TM;
			const box = [
				1e400,
				-1e400,
				1e400,
				-1e400
			];
			let low = 1e400;
			for (let e = 0; e < 8; e++) {
				const a = u + (e & 1) * TM, b = v + (e >> 1 & 1) * TM, d = e & 4 ? hi : lo;
				const x = X[0] * a + Y[0] * b - Z[0] * d, y = X[1] * a + Y[1] * b - Z[1] * d, z = X[2] * a + Y[2] * b - Z[2] * d;
				box[0] = Math.min(box[0], x);
				box[1] = Math.max(box[1], x);
				box[2] = Math.min(box[2], z);
				box[3] = Math.max(box[3], z);
				low = Math.min(low, y);
			}
			x0 = Math.min(x0, box[0]);
			x1 = Math.max(x1, box[1]);
			z0 = Math.min(z0, box[2]);
			z1 = Math.max(z1, box[3]);
			list.push({
				r,
				base,
				u,
				v,
				box,
				low
			});
		}
		if (!list.length) return 0;
		const i0 = Math.floor((x0 - C.x0) / span), i1 = Math.floor((x1 - C.x0) / span), j0 = Math.floor((z0 - C.z0) / span), j1 = Math.floor((z1 - C.z0) / span);
		const W = i1 - i0 + 1, H = j1 - j0 + 1;
		if (W * H > 64) return 0;
		const near = await Promise.all(Array.from({ length: W * H }, (_, k) => tile(i0 + k % W, j0 + (k / W | 0))));
		for (const k of held.keys()) {
			if (held.size <= COVER.keep) break;
			held.delete(k);
		}
		if (!near.some(Boolean)) return 0;
		const inv = 1 / C.cell;
		/** Whether any roof in the box rises above y. */
		const rises = (box, y) => {
			const a0 = Math.floor((box[0] - C.x0) * inv), a1 = Math.floor((box[1] - C.x0) * inv), b0 = Math.floor((box[2] - C.z0) * inv), b1 = Math.floor((box[3] - C.z0) * inv);
			for (let b = Math.floor(b0 / BLOCK) * BLOCK; b <= b1; b += BLOCK) for (let a = Math.floor(a0 / BLOCK) * BLOCK; a <= a1; a += BLOCK) {
				const i = Math.floor(a / N), j = Math.floor(b / N), t = near[(j - j0) * W + i - i0];
				if (t && t.most > y && t.peak[((b - j * N) / BLOCK | 0) * t.B + ((a - i * N) / BLOCK | 0)] > y) return true;
			}
			return false;
		};
		const st = COVER.stride, sx = -Z[0] * st * inv, sy = -Z[1] * st, sz = -Z[2] * st * inv;
		const leave = (p, v, o) => v > 1e-9 ? (o + BLOCK - p) / v : v < -1e-9 ? (o - p) / v : 1e9;
		const first = (x, y, z, n) => {
			for (let k = 0; k <= n;) {
				const px = x + sx * k, py = y + sy * k, pz = z + sz * k, a = Math.floor(px), b = Math.floor(pz), i = Math.floor(a / N), j = Math.floor(b / N), t = near[(j - j0) * W + i - i0];
				const u = a - i * N, v = b - j * N, bu = u / BLOCK | 0, bv = v / BLOCK | 0;
				const m = Math.floor(Math.min(leave(px, sx, i * N + bu * BLOCK), leave(pz, sz, j * N + bv * BLOCK))) + 1;
				if (!t || t.peak[bv * t.B + bu] <= py + sy * m) {
					k += m;
					continue;
				}
				for (const e = Math.min(n, k + m - 1); k <= e; k++) {
					const c = Math.min(N - 1, Math.max(0, Math.floor(x + sx * k) - i * N)), r = Math.min(N - 1, Math.max(0, Math.floor(z + sz * k) - j * N));
					if (y + sy * k < t.top[r * N + c]) return k;
				}
			}
			return -1;
		};
		const codes = new Uint8Array(STRIDE);
		let marked = 0;
		for (const t of list) {
			if (!rises(t.box, t.low)) continue;
			let any = false, base = t.base, shift = 0;
			if (base === 0) {
				shift = 5;
				base = -5 * M.step;
			}
			codes.fill(0);
			for (let k = 1; k < STRIDE; k++) {
				const w = tab[t.r + k], th = w >> 8 & 255;
				if (!th) continue;
				const u = t.u + ((k - 1) % INFO + .5) * CM, v = t.v + (((k - 1) / INFO | 0) + .5) * CM;
				const d0 = t.base + (w & 255) * M.step - AHEAD;
				const hit = first((X[0] * u + Y[0] * v - Z[0] * d0 - C.x0) * inv, X[1] * u + Y[1] * v - Z[1] * d0, (X[2] * u + Y[2] * v - Z[2] * d0 - C.z0) * inv, (th * M.step + AHEAD + PAST) / st | 0);
				if (hit < 0) continue;
				const range = (coarse(th, L) & -2) * M.step + OVER;
				codes[k] = 1 + Math.min(62, Math.ceil(Math.max(0, hit * st - AHEAD + COVER.margin) / range * 62));
				any = true;
			}
			if (!any) continue;
			for (let k = 1; k < STRIDE; k++) {
				const w = tab[t.r + k];
				if (!(w >> 8 & 255)) continue;
				tab[t.r + k] = pack((w & -256 | Math.min(254, (w & 255) + shift)) >>> 0, codes[k], L);
			}
			if (shift) L.moved?.(tab, t.r, shift * M.step);
			tf[t.r] = base;
			tab[t.r] = (tab[t.r] | 1) >>> 0;
			marked++;
		}
		return marked;
	}
	return { apply };
}
// ultra/dtrees-stamps.js
const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit$1 = (a) => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [
		a[0] / l,
		a[1] / l,
		a[2] / l
	];
};
/** The light basis of the cascades. */
function basis(sun) {
	const Z = unit$1(sun);
	return ((X) => ({
		X,
		Y: cross(Z, X),
		Z
	}))(unit$1(cross(Math.abs(Z[1]) > .99 ? [
		0,
		0,
		1
	] : [
		0,
		1,
		0
	], Z)));
}
const RIM = 3;
const OUT = 1.2, IN = 1.6;
/** Two-pass chamfer distance, in cells, from the cells where `seed` holds. */
function chamfer(seed, w, h) {
	const d = new Float32Array(w * h);
	for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : 1e3;
	const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 1e3 : d[y * w + x];
	for (const k of [1, -1]) for (let n = 0; n < w * h; n++) {
		const i = k > 0 ? n : w * h - 1 - n, x = i % w, y = i / w | 0;
		if (d[i]) d[i] = Math.min(d[i], at(x - k, y) + 1, at(x, y - k) + 1, at(x - k, y - k) + 1.414, at(x + k, y - k) + 1.414);
	}
	return d;
}
/**
* How much of a stamp applies around its outline, on a grid RIM cells wider than its depth cells, with depth spans
* carried out into that border. The map hands over to the ordinary shadow across the rim.
*/
function rimOf(dep, cw, ch) {
	const w = cw + 6, h = ch + 6, n = w * h, has = new Uint8Array(n), span = new Uint16Array(n * 2);
	for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
		const o = (y * cw + x) * 2, i = (y + RIM) * w + x + RIM;
		if (dep[o + 1]) {
			has[i] = 1;
			span[i * 2] = dep[o];
			span[i * 2 + 1] = dep[o] + dep[o + 1];
		}
	}
	const open = new Uint8Array(n), todo = [0];
	open[0] = 1;
	while (todo.length) {
		const i = todo.pop(), x = i % w;
		for (const j of [
			x > 0 ? i - 1 : -1,
			x < w - 1 ? i + 1 : -1,
			i - w,
			i + w
		]) if (j >= 0 && j < n && !open[j] && !has[j]) {
			open[j] = 1;
			todo.push(j);
		}
	}
	const din = chamfer(open, w, h), dout = chamfer(open.map((v) => 1 - v), w, h);
	let most = 0;
	for (const v of din) most = Math.max(most, v);
	const inner = Math.min(IN, Math.max(.5, most * .6)), wt = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const t = Math.min(1, Math.max(0, ((open[i] ? .5 - dout[i] : din[i] - .5) + OUT) / (OUT + inner)));
		wt[i] = t * t * (3 - 2 * t);
	}
	let got = has;
	for (let pass = 0; pass < 9; pass++) {
		const next = got.slice();
		let grew = false;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (got[i]) continue;
			let a = 1e3, b = -1;
			for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
				const j = v * w + u;
				if (got[j]) {
					a = Math.min(a, span[j * 2]);
					b = Math.max(b, span[j * 2 + 1]);
				}
			}
			if (b >= 0) {
				span[i * 2] = a;
				span[i * 2 + 1] = b;
				next[i] = 1;
				grew = true;
			}
		}
		got = next;
		if (!grew) break;
	}
	return {
		w,
		h,
		wt,
		span
	};
}
/** Rim weight at (x, y) in the stamp's depth cells. */
function rimAt(R, x, y) {
	const fx = x + RIM - .5, fy = y + RIM - .5, i = Math.floor(fx), j = Math.floor(fy);
	if (i < 0 || j < 0 || i >= R.w - 1 || j >= R.h - 1) return 0;
	const u = fx - i, v = fy - j, o = j * R.w + i, W = R.wt;
	return (W[o] * (1 - u) + W[o + 1] * u) * (1 - v) + (W[o + R.w] * (1 - u) + W[o + R.w + 1] * u) * v;
}
/** Reads stamps.bin: per stamp a 4-bit distance map, then depth spans on a coarser grid. */
function readStamps(S, bytes) {
	return S.list.map(([u0, v0, w, h, off, lo]) => {
		const n = w * h, cw = Math.ceil(w / S.cell), ch = Math.ceil(h / S.cell), vis = new Uint8Array(n);
		for (let i = 0; i < n; i++) vis[i] = (bytes[off + (i >> 1)] >> (i & 1) * 4 & 15) * 17;
		const at = off + (n + 1 >> 1), dep = bytes.subarray(at, at + cw * ch * 2);
		return {
			u0,
			v0,
			w,
			h,
			cw,
			ch,
			vis,
			dep,
			lo,
			rim: rimOf(dep, cw, ch)
		};
	});
}
/** Places every tree's mask in the space of sun basis B. */
function place(M, stamps, recs, B) {
	const S = M.stamps, B0 = basis(M.sun), T = S.turns, dv = new DataView(recs.buffer, recs.byteOffset, recs.byteLength), out = [];
	const turn = Math.atan2(B0.Z[2], B0.Z[0]) - Math.atan2(B.Z[2], B.Z[0]);
	const ext = (b, r, h) => Math.hypot(h * b.Y[1], r * Math.hypot(b.Y[0], b.Y[2])), deep = (b, r, h) => Math.hypot(h * b.Z[1], r * Math.hypot(b.Z[0], b.Z[2]));
	for (let o = 0; o + 20 <= recs.byteLength; o += 20) {
		const m = dv.getUint16(o + 12, true), [cy, r, h] = S.models[m], yaw = dv.getUint16(o + 14, true) / 65536 * 2 * Math.PI;
		const sh = dv.getUint16(o + 16, true) / 4096, sv = dv.getUint16(o + 18, true) / 4096;
		const k = (Math.round((yaw - turn) / (2 * Math.PI) * T) % T + T) % T, s = stamps[m * T + k];
		const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true) + cy * sv, z = dv.getFloat32(o + 8, true);
		const R = r * sh, H = h * sv, kv = ext(B, R, H) / ext(B0, r, h), kd = deep(B, R, H) / deep(B0, r, h);
		const t = {
			s,
			su: S.texel * sh,
			sv: S.texel * kv,
			kd,
			d: -dot(B.Z, x, y, z),
			d0: -B0.Z[1] * cy
		};
		t.a = dot(B.X, x, y, z) + s.u0 * sh;
		t.b = dot(B.Y, x, y, z) + (s.v0 - B0.Y[1] * cy) * kv;
		t.A = t.a + s.w * t.su;
		t.B = t.b + s.h * t.sv;
		t.mu = RIM * S.cell * t.su;
		t.mv = RIM * S.cell * t.sv;
		out.push(t);
	}
	return out;
}
/**
* Returns tile(i, j) -> { rec, vis } or null. Each cell word holds front depth and thickness in its low bytes and,
* in its upper 16 bits, how much of the map applies at the cell's four corners. A corner that touches an empty
* cell is 0, so the map always fades out before it ends.
*/
function composer(M, trees) {
	const S = M.stamps, TILE = M.tile, INFO = M.info, TM = TILE * M.texel, STRIDE = 1 + INFO * INFO, bins = /* @__PURE__ */ new Map(), B = 8, CM = TM / INFO;
	for (const t of trees) for (let j = Math.floor((t.b - t.mv) / TM / B); j <= Math.floor((t.B + t.mv) / TM / B); j++) for (let k = Math.floor((t.a - t.mu) / TM / B); k <= Math.floor((t.A + t.mu) / TM / B); k++) {
		const q = key(k, j);
		let l = bins.get(q);
		if (!l) bins.set(q, l = []);
		l.push(t);
	}
	const G = INFO + 1, lo = new Float32Array(INFO * INFO), hi = new Float32Array(INFO * INFO), wt = new Uint8Array(G * G), own = new Uint8Array(G * G);
	return (i, j) => {
		const l = bins.get(key(Math.floor(i / B), Math.floor(j / B)));
		if (!l) return null;
		const u0 = i * TM, v0 = j * TM;
		let vis = null;
		for (const t of l) {
			if (t.A + t.mu <= u0 || t.a - t.mu >= u0 + TM || t.B + t.mv <= v0 || t.b - t.mv >= v0 + TM) continue;
			const s = t.s, R = s.rim, cu = S.cell * t.su, cv = S.cell * t.sv;
			let any = false;
			for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
				const q = Math.round(rimAt(R, ((i * INFO + x) * CM - t.a) / cu, ((j * INFO + y) * CM - t.b) / cv) * 15);
				own[y * G + x] = q;
				if (q) any = true;
			}
			if (!any) continue;
			if (!vis) {
				vis = new Float32Array(TILE * TILE).fill(1);
				lo.fill(1e9);
				hi.fill(-1e9);
				wt.fill(0);
			}
			for (let k = 0; k < G * G; k++) if (own[k] > wt[k]) wt[k] = own[k];
			for (let y = 0; y < INFO; y++) for (let x = 0; x < INFO; x++) {
				const k = y * G + x;
				if (!(own[k] | own[k + 1] | own[k + G] | own[k + G + 1])) continue;
				const cx0 = Math.floor(((i * INFO + x - .5) * CM - t.a) / cu) + RIM, cx1 = Math.floor(((i * INFO + x + 1.5) * CM - t.a) / cu) + RIM;
				const cy0 = Math.floor(((j * INFO + y - .5) * CM - t.b) / cv) + RIM, cy1 = Math.floor(((j * INFO + y + 1.5) * CM - t.b) / cv) + RIM;
				let a = 1e3, b = -1;
				for (let cy = Math.max(0, cy0); cy <= Math.min(R.h - 1, cy1); cy++) for (let cx = Math.max(0, cx0); cx <= Math.min(R.w - 1, cx1); cx++) {
					const o = (cy * R.w + cx) * 2;
					if (!R.span[o + 1]) continue;
					if (R.span[o] < a) a = R.span[o];
					if (R.span[o + 1] > b) b = R.span[o + 1];
				}
				if (b < 0) continue;
				const c = y * INFO + x, f = t.d + (s.lo + a * S.step - t.d0) * t.kd, g = t.d + (s.lo + b * S.step - t.d0) * t.kd;
				if (f < lo[c]) lo[c] = f;
				if (g > hi[c]) hi[c] = g;
			}
			const x0 = Math.max(0, Math.floor((t.a - u0) / M.texel)), x1 = Math.min(TILE - 1, Math.ceil((t.A - u0) / M.texel));
			const y0 = Math.max(0, Math.floor((t.b - v0) / M.texel)), y1 = Math.min(TILE - 1, Math.ceil((t.B - v0) / M.texel));
			for (let y = y0; y <= y1; y++) {
				const fy = (v0 + (y + .5) * M.texel - t.b) / t.sv - .5;
				if (fy < 0 || fy >= s.h - 1) continue;
				const Y = fy | 0, wy = fy - Y;
				for (let x = x0; x <= x1; x++) {
					const fx = (u0 + (x + .5) * M.texel - t.a) / t.su - .5;
					if (fx < 0 || fx >= s.w - 1) continue;
					const X = fx | 0, wx = fx - X, o = Y * s.w + X, V = s.vis;
					const v = ((V[o] * (1 - wx) + V[o + 1] * wx) * (1 - wy) + (V[o + s.w] * (1 - wx) + V[o + s.w + 1] * wx) * wy) / 255, q = y * TILE + x;
					if (v < vis[q]) vis[q] = v;
				}
			}
		}
		if (!vis) return null;
		const out = new Uint8Array(TILE * TILE);
		for (let q = 0; q < out.length; q++) out[q] = Math.round(vis[q] * 255);
		const rec = new Uint32Array(STRIDE), rf = new Float32Array(rec.buffer);
		let base = 1e9;
		for (const v of lo) base = Math.min(base, v);
		base = Math.floor(base) - 1;
		rf[0] = base;
		for (let c = 0; c < INFO * INFO; c++) {
			if (lo[c] > 1e8) continue;
			const e = Math.min(254, Math.max(0, Math.floor((lo[c] - base) / M.step))), th = Math.min(255, Math.max(1, Math.ceil((hi[c] - base) / M.step) - e));
			const k = (c / INFO | 0) * G + c % INFO;
			rec[1 + c] = (e | th << 8 | wt[k] << 16 | wt[k + 1] << 20 | wt[k + G] << 24 | wt[k + G + 1] << 28) >>> 0;
		}
		return {
			rec,
			vis: out
		};
	};
}
/** Builds block `c` ({ origin, grid, slots }) in the layout of a baked chunk. Tiles beyond `slots` are left out. */
function chunkOf(M, tile, c) {
	const TILE = M.tile, PAD = M.pad, CELL = TILE + 2 * PAD, STRIDE = 1 + M.info * M.info, [w, h] = c.grid, head = w * h;
	const cache = /* @__PURE__ */ new Map(), at = (i, j) => {
		const k = key(i, j);
		if (!cache.has(k)) cache.set(k, tile(i, j));
		return cache.get(k);
	};
	const list = [];
	for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
		const t = at(c.origin[0] + i, c.origin[1] + j);
		if (t && list.length < c.slots) list.push([
			i,
			j,
			t
		]);
	}
	const nb = (head + c.slots * STRIDE) * 4, out = new Uint8Array(4 + nb + c.slots * CELL * CELL).fill(255);
	out.fill(0, 0, 4 + nb);
	new DataView(out.buffer).setUint32(0, nb, true);
	const tab = new Uint32Array(out.buffer, 4, nb / 4), px = out.subarray(4 + nb);
	list.forEach(([i, j, t], s) => {
		tab[j * w + i] = s + 1;
		tab.set(t.rec, head + s * STRIDE);
		const o = s * CELL * CELL, I = c.origin[0] + i, J = c.origin[1] + j;
		for (let y = 0; y < TILE; y++) px.set(t.vis.subarray(y * TILE, y * TILE + TILE), o + (y + PAD) * CELL + PAD);
		for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
			if (y >= PAD && y < PAD + TILE && x === PAD) x = PAD + TILE;
			const X = x - PAD, Y = y - PAD, di = X < 0 ? -1 : X >= TILE ? 1 : 0, dj = Y < 0 ? -1 : Y >= TILE ? 1 : 0, n = at(I + di, J + dj);
			if (n) px[o + y * CELL + x] = n.vis[(Y - dj * TILE) * TILE + X - di * TILE];
		}
	});
	return out;
}
const held = /* @__PURE__ */ new Map();
/** Worker entry: fetches masks and trees once per worker and composes block `c` for `sun`. */
async function stamped({ url, sun, c }, load) {
	if (!held.has(url)) held.set(url, (async () => {
		const m = await (await fetch(url)).json(), at = (f) => new URL(f, url).href;
		const walls = openCover(m, url, load);
		const [a, recs] = await Promise.all([load(at(m.stamps.file)), load(at(m.stamps.trees))]);
		const H0 = {
			m,
			recs,
			stamps: readStamps(m.stamps, a),
			sun: "",
			tile: null
		};
		H0.walls = await walls;
		return H0;
	})());
	const H = await held.get(url), k = sun.join();
	if (H.sun !== k) {
		H.sun = k;
		H.tile = composer(H.m, place(H.m, H.stamps, H.recs, basis(sun)));
	}
	const data = chunkOf(H.m, H.tile, c);
	if (H.walls) await H.walls.apply(data, c, basis(sun));
	return { data };
}
// load-bc7.js
const ENC$3 = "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";
const AID = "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";
// load-tex.js
const LIN$3 = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
Float32Array.from({ length: 256 }, (_, i) => i / 255);
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => {
	const v = i / 4096;
	return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
Uint8Array.from({ length: 4097 }, (_, i) => Math.round(i / 4096 * 255));
const STRIP = 1 << 19;
function kernel(code) {
	const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
	const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
	const base = x.heap(), to = base + STRIP;
	const need = to + STRIP - x.memory.buffer.byteLength;
	if (need > 0) x.memory.grow(Math.ceil(need / 65536));
	return {
		x,
		base,
		to,
		mem: new Uint8Array(x.memory.buffer)
	};
}
let enc$1, aid;
function kernels() {
	if (aid !== void 0) return;
	try {
		enc$1 = kernel(ENC$3);
		aid = kernel(AID);
		new Float64Array(aid.x.memory.buffer, aid.x.lin(), 256).set(LIN$3);
		new Uint8Array(aid.x.memory.buffer, aid.x.enc(), 4097).set(SRGB);
	} catch {
		enc$1 = aid = null;
	}
}
/** Runs f over strips of `step` input rows, each step giving `per` bytes. */
function strips(k, src, line, rows, step, per, out, f) {
	const band = Math.min(rows, Math.max(step, Math.floor(STRIP / Math.max(line, per / step) / step) * step));
	for (let y = 0, o = 0; y < rows; y += band) {
		const n = Math.min(band, rows - y), len = Math.min(Math.ceil(n / step) * per, out.length - o);
		k.mem.set(src.subarray(y * line, (y + n) * line), k.base);
		f(k.base, n, k.to);
		out.set(k.mem.subarray(k.to, k.to + len), o);
		o += len;
	}
	return out;
}
function encodeBC7(d, w, h, apart, out) {
	kernels();
	const per = Math.max(1, w >> 2) * 16;
	return strips(enc$1, d, w * 4, h, 4, per, out ?? new Uint8Array(per * Math.ceil(h / 4)), (a, n, o) => enc$1.x.encode(apart ? 1 : 0, a, w, n, o));
}
// ultra/gi-walls-codec.js
/** Places bricks of each level in the atlas after the index. */
function layout(M) {
	const [TW, TH] = M.size;
	let z = Math.ceil(M.grid.words / (TW * TH));
	return {
		shapes: M.shapes.map((S) => {
			const d = S.n.map((v) => v + 1), ax = Math.floor(TW / d[0]), ay = Math.floor(TH / d[1]);
			const L = {
				n: S.n,
				d,
				ax,
				ay,
				z,
				count: S.count
			};
			z += Math.ceil(S.count / (ax * ay)) * d[2];
			return L;
		}),
		depth: Math.max(1, z)
	};
}
const origin = (L, slot) => [
	slot % L.ax * L.d[0],
	Math.floor(slot / L.ax) % L.ay * L.d[1],
	L.z + Math.floor(slot / (L.ax * L.ay)) * L.d[2]
];
/** Prediction of voxel (a, b, c) in channel q from voxels already decoded in the brick. */
function predict(v, k, a, b, c, sx, sxy, q) {
	let s = 0, n = 0;
	if (a) {
		s += v[(k - 1) * 4 + q];
		n++;
	}
	if (b) {
		s += v[(k - sx) * 4 + q];
		n++;
	}
	if (c) {
		s += v[(k - sxy) * 4 + q];
		n++;
	}
	return n ? (s + (n >> 1)) / n | 0 : 64 >> (q >> 1);
}
/** `each(img, origin, L, d)`, when given, sees every brick once decoded, with its facing d. */
function expand(M, src, each) {
	const [TW, TH, TD] = M.size, img = new Uint8Array(TW * TH * TD * 4), U = new Uint32Array(img.buffer);
	const { shapes } = layout(M), used = shapes.map(() => 0), [nx, ny, nz] = M.grid.n;
	const dirs = shapes.map((L) => new Uint8Array(L.count));
	let at = 0, key = -1, next = nx * ny * nz * 6;
	for (let i = 0; i < M.cells; i++) {
		let d = 0, m = 1, b;
		do {
			b = src[at++];
			d += (b & 127) * m;
			m *= 128;
		} while (b & 128);
		key += d;
		const top = Math.floor(key / 64), s = src[at++];
		if (!U[top]) {
			U[top] = next;
			next += 64;
		}
		dirs[s][used[s]] = Math.floor(top / (nx * ny * nz));
		U[U[top] + key % 64] = (s + 1 << 24 | used[s]++) >>> 0;
	}
	const lut = M.quant.map((st) => Uint8Array.from({ length: 256 }, (_, i) => Math.min(255, i * st)));
	const planes = [
		0,
		1,
		2,
		3
	].map((q) => at + q * M.voxels);
	const v = new Int16Array(Math.max(...shapes.map((L) => L.d[0] * L.d[1] * L.d[2])) * 4);
	for (const [li, L] of shapes.entries()) {
		const [sx, sy, sz] = L.d, sxy = sx * sy;
		for (let i = 0; i < L.count; i++) {
			const [bx, by, bz] = origin(L, i);
			let k = 0;
			for (let c = 0; c < sz; c++) for (let b = 0; b < sy; b++) {
				let o = (((bz + c) * TH + by + b) * TW + bx) * 4;
				for (let a = 0; a < sx; a++, k++, o += 4) for (let q = 0; q < 4; q++) {
					const r = src[planes[q]++], x = predict(v, k, a, b, c, sx, sxy, q) + (r & 1 ? -(r + 1 >> 1) : r >> 1);
					v[k * 4 + q] = x;
					img[o + q] = lut[q][x & 255];
				}
			}
			each?.(img, [
				bx,
				by,
				bz
			], L, dirs[li][i]);
		}
	}
	return img;
}
/**
* Shaping of local contrast at depth 1.
* lift: share of broad brightening kept on open faces, none below openness liftFrom.
* broad, dark, bright: extra gain on broad darkening, local darkening and local brightening.
* calm: share of that extra gain left on fully open faces.
* crease, under: stops taken from enclosed spots, and more under ledges, over enclosure from..to.
* raise: stops given back to open faces, which holds the overall level.
*/
const SHAPE = {
	lift: .4,
	liftFrom: .6,
	liftTo: .95,
	broad: .25,
	dark: 1.2,
	bright: .5,
	calm: .3,
	crease: 1.6,
	under: .3,
	from: .1,
	to: .6,
	raise: .1,
	floor: -3,
	knee: -1.2
};
const ss = (a, b, x) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};
/** Shaped ratio in stops. depth 0 returns the traced ratio. */
function shape$1(b, l, open, depth, down = 0) {
	const S = SHAPE, k = Math.min(1, depth), shut = 1 - open;
	const keep = S.lift * ss(S.liftFrom, S.liftTo, open);
	const B = b > 0 ? b * (1 + (keep - 1) * k) : b * (1 + S.broad * depth);
	const g = S.calm + (1 - S.calm) * ss(.03, .25, shut);
	const Lc = l * (1 + (l < 0 ? S.dark : S.bright) * depth * g);
	const crease = depth * (S.crease + S.under * down) * ss(S.from, S.to, shut);
	const L = B + Lc - crease + depth * S.raise * ss(.8, 1, open);
	if (L >= S.knee || depth <= 0) return Math.max(S.floor, L);
	const r = S.knee - S.floor, soft = S.knee - r * (1 - Math.exp((L - S.knee) / r));
	return Math.max(S.floor, L + (soft - L) * k);
}
/** Stops held in the red channel of the runtime atlas. */
const SPAN = [-3, 2.5];
/**
* The atlas as the runtime reads it: shaping baked in (r shaped stops, g warmth, b openness) and each entry
* holding its brick's corner (x 8 bits, y 8, z 12, level 4).
*/
function ready(M, src, depth = 1) {
	const [TW, TH] = M.size, { shapes } = layout(M);
	const br = Float32Array.from({ length: 256 }, (_, i) => M.broad[0] + i / 254 * (M.broad[1] - M.broad[0]));
	const lc = Float32Array.from({ length: 256 }, (_, i) => (i - 126) / 126 * M.local);
	const k = 255 / (SPAN[1] - SPAN[0]);
	const seen = new Int16Array(1 << 20).fill(-1);
	const img = expand(M, src, (img, [bx, by, bz], L, d) => {
		const down = d === 3 ? 1 : 0;
		for (let c = 0; c < L.d[2]; c++) for (let b = 0; b < L.d[1]; b++) {
			let o = (((bz + c) * TH + by + b) * TW + bx) * 4;
			for (let a = 0; a < L.d[0]; a++, o += 4) {
				const r = img[o] >> 1, l = img[o + 1] >> 1, a = img[o + 3] >> 3, key = ((down * 128 + r) * 128 + l) * 32 + a;
				let v = seen[key];
				if (v < 0) {
					v = Math.round((shape$1(br[r * 2], lc[l * 2], Math.min(1, a * 8 / 252), depth, down) - SPAN[0]) * k);
					seen[key] = v = v < 0 ? 0 : v > 255 ? 255 : v;
				}
				img[o] = v;
				img[o + 1] = img[o + 2];
				img[o + 2] = Math.min(255, img[o + 3]);
			}
		}
	});
	const U = new Uint32Array(img.buffer), [nx, ny, nz] = M.grid.n;
	for (let i = nx * ny * nz * 6; i < M.grid.words; i++) {
		const e = U[i];
		if (!e) continue;
		const l = (e >>> 24) - 1, [x, y, z] = origin(shapes[l], e & 0xffffff);
		U[i] = (x | y << 8 | z << 16 | l + 1 << 28) >>> 0;
	}
	return img;
}
// ultra/gi-relief-field.js
/** Largest component the texels hold. */
const RANGE = 1.25;
const LIN$2 = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const srgb = (v) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
const ENC$2 = Uint8Array.from({ length: 2049 }, (_, i) => srgb(i / 2048));
const enc = (v) => ENC$2[Math.round(Math.min(1, Math.max(0, v / RANGE * .5 + .5)) * 2048)];
/**
* Gradient of luminance over direction, (E+ - E-) / 2 per axis, divided by the brightest axis mean.
* `f` holds the luminance of the six faces +x -x +y -y +z -z.
*/
function gradient(f, out = [
	0,
	0,
	0
]) {
	const top = Math.max(f[0] + f[1], f[2] + f[3], f[4] + f[5], 1e-5);
	for (let a = 0; a < 3; a++) out[a] = (f[a * 2] - f[a * 2 + 1]) / top;
	return out;
}
/** Unpacks relief.bin: mean facing per probe in -1..1. */
function facings(b, nx) {
	const n = b.length / 3, o = new Float32Array(n * 3);
	for (let k = 0; k < 3; k++) {
		let v = 0;
		for (let i = 0; i < n; i++) {
			if (i % nx === 0) v = 0;
			v = v + b[k * n + i] & 255;
			o[i * 3 + k] = (v - 32) / 31;
		}
	}
	return o;
}
const B3 = [
	0,
	0,
	0
];
/** Mean of the gradients of luminance and of sky visibility, so that both bounce and open sky steer it. */
function traced(f, v, out = [
	0,
	0,
	0
]) {
	const b = gradient(v, B3);
	gradient(f, out);
	for (let a = 0; a < 3; a++) out[a] = .5 * (out[a] + b[a]);
	return out;
}
/** Traced directions over the whole first tier, eased between neighbours so that broad walls stay even. */
function directions(M, vol) {
	const [W, H] = M.vol.size, t = M.tiers[0], [nx, ny, nz] = t.n, slab = ny * W * H * 4, f = /* @__PURE__ */ new Float32Array(6), v = /* @__PURE__ */ new Float32Array(6), g = [
		0,
		0,
		0
	];
	let A = new Float32Array(nx * ny * nz * 3);
	for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
		const row = ((t.slab + y) * H + z) * W * 4;
		for (let x = 0; x < nx; x++) {
			for (let k = 0; k < 6; k++) {
				const s = row + x * 4 + k * slab;
				f[k] = .2126 * LIN$2[vol[s]] + .7152 * LIN$2[vol[s + 1]] + .0722 * LIN$2[vol[s + 2]];
				v[k] = vol[s + 3] / 255;
			}
			traced(f, v, g);
			const o = ((y * nz + z) * nx + x) * 3;
			A[o] = g[0];
			A[o + 1] = g[1];
			A[o + 2] = g[2];
		}
	}
	for (const [stride, len] of [[1, nx], [nx, nz]]) {
		const B = new Float32Array(A.length), n = nx * ny * nz;
		for (let i = 0; i < n; i++) {
			const c = (i / stride | 0) % len, l = (c > 0 ? i - stride : i) * 3, r = (c < len - 1 ? i + stride : i) * 3, o = i * 3;
			for (let k = 0; k < 3; k++) B[o + k] = .5 * A[o + k] + .25 * (A[l + k] + A[r + k]);
		}
		A = B;
	}
	return A;
}
/**
* Writes per probe the direction the form is lit from (rgb) and how far the prevailing facing leans into it (a).
* `shape(d)` turns the traced direction into the one used; `ref(r)` settles the prevailing facing.
*/
function fill(M, vol, R, face, shape, ref) {
	const [W, H] = M.vol.size, [nx, ny, nz] = M.tiers[0].n, D = directions(M, vol), g = [
		0,
		0,
		0
	], q3 = [
		0,
		0,
		0
	];
	for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
		const i = ((y * nz + z) * nx + x) * 3;
		for (let k = 0; k < 3; k++) {
			g[k] = D[i + k];
			q3[k] = face[i + k];
		}
		shape(g);
		ref(q3);
		const c = g[0] * q3[0] + g[1] * q3[1] + g[2] * q3[2];
		const r = enc(g[0]), gg = enc(g[1]), b = enc(g[2]), a = Math.round(Math.min(1, Math.max(0, c / RANGE * .5 + .5)) * 255);
		const p = Math.min(R.pieces - 1, Math.floor(x / R.span));
		for (let q = x > 0 && x === p * R.span ? p - 1 : p; q <= p; q++) {
			const d = (((R.top + q * ny + y) * H + z) * W + R.left + x - q * R.span) * 4;
			vol[d] = r;
			vol[d + 1] = gg;
			vol[d + 2] = b;
			vol[d + 3] = a;
		}
	}
}
new Uint32Array((/* @__PURE__ */ new Float32Array(1)).buffer);
// ultra/gi-relief.js
const LOOK = {
	stops: 3.36,
	lift: .3,
	range: [1.4, .4],
	level: .13,
	kerb: .35,
	bump: .4,
	turned: [.5, .3],
	over: [.5, .65],
	reach: [.05, .076],
	low: [.025, .038]
};
const unit = (v, least) => {
	const k = 1 / Math.max(Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), least);
	v[0] *= k;
	v[1] *= k;
	v[2] *= k;
	return v;
};
/** The direction the form is lit from, given the traced one. */
const shape = (d) => {
	d[1] = Math.max(d[1], 0) + LOOK.lift;
	return unit(d, .4);
};
/** The facing that keeps its level. Where facings cancel, as on a free-standing post, it stays short. */
const facing = (r) => unit(r, .3);
// ultra/r-refl-src-grid.js
const GRID = {
	rev: 2,
	tile: 128,
	cell: 8,
	m: .25,
	low: 10,
	mid: 26,
	high: 66,
	foot: 1,
	cols: 4,
	chunk: 256,
	ground: 1,
	range: 1.5,
	reach: 3
};
const N = GRID.tile / GRID.cell;
GRID.cell / GRID.m / GRID.cols;
GRID.low / GRID.m + (GRID.mid - GRID.low) / (GRID.m * 2) + (GRID.high - GRID.mid) / (GRID.m * 4);
GRID.tile / GRID.ground;
N * N * 14 + 2048;
// ultra/r-refl-src-pack.js
const LIN$1 = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const ENC$1 = Uint8Array.from({ length: 4097 }, (_, i) => {
	const v = i / 4096;
	return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
async function pixels$1(blob, w, h) {
	const b = await createImageBitmap(blob, {
		premultiplyAlpha: "none",
		colorSpaceConversion: "none"
	});
	w ??= b.width;
	h ??= b.height;
	const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
	g.drawImage(b, 0, 0, w, h);
	b.close();
	return new Uint8Array(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data.buffer);
}
function halve$1(d, w, h) {
	const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 4);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const i = (y * 2 * w + x * 2) * 4, j = i + w * 4, k = (y * W + x) * 4;
		for (let c = 0; c < 3; c++) o[k + c] = ENC$1[(LIN$1[d[i + c]] + LIN$1[d[i + 4 + c]] + LIN$1[d[j + c]] + LIN$1[d[j + 4 + c]]) * 1024 | 0];
		o[k + 3] = d[i + 3] + d[i + 7] + d[j + 3] + d[j + 7] + 2 >> 2;
	}
	return o;
}
/** Decodes one tile of the district grid: its cell table and mip chains for its atlas chunks, then for its relight maps. */
async function packTile(b, { n, skip, mips, bc, emit }) {
	if (emit) return packEmit(b, {
		skip,
		mips,
		bc
	});
	const L = new Uint32Array(b, 0, 4), size = GRID.chunk, W = Math.min(n, 8) * size, H = Math.ceil(n / 8) * size;
	const part = (i) => new Blob([new Uint8Array(b, 16 + L.slice(0, i).reduce((s, v) => s + v, 0), L[i])], i ? { type: "image/webp" } : {});
	const [tab, px, cov, aux] = await Promise.all([
		new Response(part(0).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer(),
		pixels$1(part(1)),
		pixels$1(part(2), W, H),
		pixels$1(part(3))
	]);
	const chunks = [];
	const chain = (d) => {
		let w = size;
		for (let s = 0; s < skip; s++) {
			d = halve$1(d, w, w);
			w >>= 1;
		}
		const levels = [];
		for (let m = 0; m < mips; m++) {
			levels.push({
				w,
				data: bc ? encodeBC7(d, w, w, false) : d
			});
			if (m + 1 < mips) {
				d = halve$1(d, w, w);
				w >>= 1;
			}
		}
		chunks.push(levels);
	};
	for (let k = 0; k < n; k++) {
		const d = new Uint8Array(size * size * 4), ox = k % 8 * size, oy = Math.floor(k / 8) * size;
		for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
			const i = ((oy + y) * W + ox + x) * 4, q = (y * size + x) * 4;
			const top = Math.max(px[i], px[i + 1], px[i + 2]), v = cov[i];
			const a = top < 6 && v < 200 ? 0 : v < 40 && top < 24 ? 0 : v > 200 || v > 90 && top > 40 ? 255 : Math.max(v, top > 24 ? 128 : 0);
			if (a) {
				d[q] = px[i];
				d[q + 1] = px[i + 1];
				d[q + 2] = px[i + 2];
				d[q + 3] = a;
			}
		}
		chain(d);
	}
	const A = size / 4, AW = W / 4;
	for (let g = 0; g < n; g += 16) {
		const d = new Uint8Array(size * size * 4).fill(255);
		for (let k = g; k < Math.min(n, g + 16); k++) {
			const sx = k % 8 * A, sy = Math.floor(k / 8) * A, j = k - g, tx = j % 4 * A, ty = Math.floor(j / 4) * A;
			for (let y = 0; y < A; y++) d.set(aux.subarray(((sy + y) * AW + sx) * 4, ((sy + y) * AW + sx + A) * 4), ((ty + y) * size + tx) * 4);
		}
		chain(d);
	}
	return {
		tab: new Uint32Array(tab),
		chunks
	};
}
/** Decodes the night emission of one tile: four chunks to an atlas layer, and the chunk each quarter holds. */
async function packEmit(b, { skip, mips, bc }) {
	const n = new Uint32Array(b, 0, 1)[0], which = Array.from(new Uint32Array(b, 4, n));
	const px = await pixels$1(new Blob([new Uint8Array(b, 4 + n * 4)], { type: "image/webp" }));
	const size = GRID.chunk, A = size / 2, W = Math.min(n, 8) * A, chunks = [];
	for (let g = 0; g < n; g += 4) {
		let d = new Uint8Array(size * size * 4), w = size;
		for (let i = 3; i < d.length; i += 4) d[i] = 255;
		for (let k = g; k < Math.min(n, g + 4); k++) {
			const sx = k % 8 * A, sy = Math.floor(k / 8) * A, j = k - g, tx = (j & 1) * A, ty = (j >> 1) * A;
			for (let y = 0; y < A; y++) d.set(px.subarray(((sy + y) * W + sx) * 4, ((sy + y) * W + sx + A) * 4), ((ty + y) * size + tx) * 4);
		}
		for (let s = 0; s < skip; s++) {
			d = halve$1(d, w, w);
			w >>= 1;
		}
		const levels = [];
		for (let m = 0; m < mips; m++) {
			levels.push({
				w,
				data: bc ? encodeBC7(d, w, w, false) : d
			});
			if (m + 1 < mips) {
				d = halve$1(d, w, w);
				w >>= 1;
			}
		}
		chunks.push(levels);
	}
	return {
		which,
		chunks
	};
}
function decode(b, w, h) {
	const per = w * h, k = per * 20;
	if (b.length !== k * 2) throw new Error(`wshade: tile holds ${b.length} bytes, not ${k * 2}`);
	const v = new Uint16Array(k);
	let q = 0;
	for (let l = 0; l < 5; l++) for (let c = 0; c < 4; c++) {
		const o = l * per * 4 + c;
		for (let y = 0, t = o; y < h; y++) for (let x = 0; x < w; x++, t += 4, q++) v[t] = (b[q] << 8 | b[k + q]) + (y ? v[t - w * 4] : x ? v[t - 4] : 0) & 65535;
	}
	return v;
}
/** Worker side: decodes the tiles [off, len, w, h] inside one range. */
async function unpack({ r, list }, get, inflate) {
	const b = await get(r);
	return { tiles: await Promise.all(list.map(async ([off, len, w, h]) => decode(await inflate(b.slice(off, off + len)), w, h))) };
}
// ultra/plug-work.js
let fetched = 0, reads = 0;
async function get(r) {
	const ranged = r.len > 0;
	const res = await fetch(r.url ?? r, ranged ? { headers: { range: `bytes=${r.off}-${r.off + r.len - 1}` } } : {});
	if (!res.ok) throw new Error(`${r.url ?? r}: ${res.status}`);
	let b = await res.arrayBuffer();
	if (ranged && res.status === 200) b = b.slice(r.off, r.off + r.len);
	fetched += b.byteLength;
	reads++;
	return b;
}
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const raw = async (r) => r ? inflate(await get(r)) : null;
/** Channel planes of running sums, as vol.bin stores them. */
function planes(b) {
	const n = b.length >> 2, o = new Uint8Array(b.length);
	for (let c = 0; c < 4; c++) {
		let v = 0;
		const s = c * n;
		for (let i = 0; i < n; i++) {
			v = v + b[s + i] & 255;
			o[i * 4 + c] = v;
		}
	}
	return o;
}
function halve(d, w, h, layers = 1, srgb = false) {
	const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Uint8Array(W * H * 4 * layers), r = w * 4;
	for (let l = 0; l < layers; l++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const s = ((l * h + y * 2) * w + x * 2) * 4, t = ((l * H + y) * W + x) * 4;
		for (let c = 0; c < 3; c++) o[t + c] = srgb ? ENC[(LIN[d[s + c]] + LIN[d[s + 4 + c]] + LIN[d[s + r + c]] + LIN[d[s + r + 4 + c]]) * 1024 + .5 | 0] : d[s + c] + d[s + 4 + c] + d[s + r + c] + d[s + r + 4 + c] + 2 >> 2;
		o[t + 3] = d[s + 3] + d[s + 7] + d[s + r + 3] + d[s + r + 7] + 2 >> 2;
	}
	return o;
}
const LIN = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => {
	const v = i / 4096;
	return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
async function pixels(url) {
	const b = await createImageBitmap(new Blob([await get(url)]), {
		premultiplyAlpha: "none",
		colorSpaceConversion: "none"
	});
	const g = new OffscreenCanvas(b.width, b.height).getContext("2d", { willReadFrequently: true });
	g.drawImage(b, 0, 0);
	const out = {
		w: b.width,
		h: b.height,
		d: new Uint8Array(g.getImageData(0, 0, b.width, b.height).data.buffer)
	};
	b.close();
	return out;
}
function chain(px, w, h, mips, skip, bc, srgb) {
	const parts = [], offs = [0];
	for (let m = 0; m < mips; m++) {
		if (m >= skip) {
			const p = bc ? encodeBC7(px, w, h, !srgb) : px;
			parts.push(p);
			offs.push(offs.at(-1) + p.length);
		}
		if (m + 1 < mips) {
			px = halve(px, w, h, 1, srgb);
			w >>= 1;
			h >>= 1;
		}
	}
	const out = new Uint8Array(offs.at(-1));
	parts.forEach((p, i) => out.set(p, offs[i]));
	return {
		buf: out.buffer,
		offs
	};
}
const OPS = {
	async raw({ r }) {
		return { data: await raw(r) };
	},
	dapple: (a) => stamped(a, raw),
	wshade: (a) => unpack(a, get, inflate),
	async vol({ r }) {
		return { data: planes(await raw(r)) };
	},
	async gi({ vol, wall, relief, n, ny }) {
		const [v, w, f] = await Promise.all([
			raw(vol),
			raw(wall),
			raw(relief)
		]);
		let data = planes(v);
		if (f) {
			const M = {
				tiers: [{
					n: [
						n,
						ny,
						n
					],
					slab: 0
				}],
				vol: { size: [
					n,
					n,
					ny * 7
				] }
			}, all = new Uint8Array(n * n * ny * 7 * 4);
			all.set(data);
			fill(M, all, {
				left: 0,
				top: ny * 6,
				span: n,
				pieces: 1,
				ny
			}, facings(f, n), shape, facing);
			data = all;
		}
		return {
			data,
			wall: w && planes(w)
		};
	},
	async refl({ r, ...o }) {
		return packTile(await get(r), o);
	},
	async walls({ r, M, depth }) {
		return { data: ready(M, await raw(r), depth) };
	},
	async chain({ rgb, a, srgb, w, h, mips, skip, bc }) {
		const [c, al] = await Promise.all([pixels(rgb), a ? pixels(a) : null]);
		if (c.w !== w || c.h !== h) throw new Error(`${rgb} is ${c.w}x${c.h}, not ${w}x${h}`);
		for (let i = 0; i < c.d.length; i += 4) c.d[i + 3] = al ? al.d[i] : 255;
		return chain(c.d, w, h, mips, skip, bc, srgb);
	}
};
function buffers(o, out = /* @__PURE__ */ new Set()) {
	if (o instanceof ArrayBuffer) out.add(o);
	else if (ArrayBuffer.isView(o)) out.add(o.buffer);
	else if (o && typeof o === "object") for (const v of Object.values(o)) buffers(v, out);
	return out;
}
onmessage = async ({ data: { id, op, arg } }) => {
	try {
		const out = await OPS[op](arg);
		out.fetched = fetched;
		out.reads = reads;
		fetched = reads = 0;
		postMessage({
			id,
			out
		}, [...buffers(out)]);
	} catch (e) {
		postMessage({
			id,
			error: String(e?.message ?? e)
		});
	}
};
