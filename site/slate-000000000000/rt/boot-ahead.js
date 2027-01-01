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
const PIECE$1 = 16384, piece = new Int32Array(PIECE$1), pieceBytes = new Uint8Array(piece.buffer);
function checksum(u) {
	const len = u.byteLength, n = len >>> 2, whole = n & -4, off = u.byteOffset & 3, step = off ? PIECE$1 : whole || 4;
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
const GAP$2 = 131072, MOST$2 = 16 << 20, KEEP$1 = 48 << 20, WAIT = 8, STREAMS = 8;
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
const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const plain = async (u, codec, size) => {
	if (!codec) return u;
	if (codec !== "d" && codec !== "z") throw fault(`unknown codec ${codec}`);
	let b;
	try {
		b = await inflate(u);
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
			if (g && g.u === u && at - g.hi <= GAP$2 && at + n - g.lo <= MOST$2) {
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
					if (held <= KEEP$1) break;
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
		if (to - from <= MOST$2 || list.length < 2) {
			const b = await slot(() => checked(get, url, from, to, list, stats));
			if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
			const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
			free(b);
			return out;
		}
		const runs = [];
		let g = null;
		for (const x of list) if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST$2)) {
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
function listen$1(takes = () => false, G = globalThis) {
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
const names = new Set((Array.isArray(LIST) ? LIST : WORKERS).map((f) => new URL(f, new URL("./ship-list.js", import.meta.url).href).href));
const takes = (href) => names.has(href);
// ship-work.js
listen$1(takes);
// scale-survey.js
const I$3 = 7;
/** Steps per unit of each packed instance column. */
const STEPS = [
	1,
	10,
	10,
	10,
	100,
	1e3,
	1e3
];
function unpackInsts(q) {
	const n = q[0].length, a = new Float64Array(n * I$3);
	for (let k = 0; k < I$3; k++) {
		const col = q[k], s = STEPS[k];
		let v = 0;
		for (let j = 0; j < n; j++) {
			v += col[j];
			a[j * I$3 + k] = v / s;
		}
	}
	return a;
}
const read = (b) => JSON.parse(new TextDecoder().decode(b));
/** Reads the regions handed on with `index` into its `cells` and `exact`. */
function open(index) {
	if (!index.parts) return index;
	index.cells = { ...index.cells };
	index.exact = { ...index.exact };
	for (const b of index.parts) {
		const R = read(b);
		for (const k in R.cells) {
			const c = R.cells[k];
			if (c.q) {
				c.i = unpackInsts(c.q);
				delete c.q;
			}
			index.cells[k] = c;
		}
		Object.assign(index.exact, R.exact);
	}
	index.parts = null;
	return index;
}
function boxOf(c) {
	if (c.ibox) return c.ibox;
	const a = c.s.i, b = [
		1e400,
		1e400,
		-1e400,
		-1e400
	];
	for (let i = 0; i < a.length; i += I$3) {
		const x = a[i + 1], z = a[i + 3];
		if (x < b[0]) b[0] = x;
		if (x > b[2]) b[2] = x;
		if (z < b[1]) b[1] = z;
		if (z > b[3]) b[3] = z;
	}
	return c.ibox = b;
}
/** A number standing for a spot. Spots that share one are told apart by their coordinates. */
const hashOf = (base, x, y, z) => Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791) ^ Math.imul(base, 0x9e3779b1) | 0;
/**
* Instances grouped by layer and place, as lists [cell, i, ...], for every place some live cell uses. Lists and
* their order are those of one pass over all cells.
*/
function spotsFor(cells, open) {
	const want = /* @__PURE__ */ new Set(), area = /* @__PURE__ */ new Map();
	for (const c of open) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const b = boxOf(c), u = area.get(c.modelBase);
		if (u) {
			u[0] = Math.min(u[0], b[0]);
			u[1] = Math.min(u[1], b[1]);
			u[2] = Math.max(u[2], b[2]);
			u[3] = Math.max(u[3], b[3]);
		} else area.set(c.modelBase, b.slice());
		for (let i = 0; i < a.length; i += I$3) want.add(hashOf(c.modelBase, a[i + 1], a[i + 2], a[i + 3]));
	}
	const out = [];
	if (!want.size) return out;
	const at = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const u = area.get(c.modelBase), live = open.has(c);
		if (!u) continue;
		if (!live) {
			const b = boxOf(c);
			if (b[0] > u[2] || b[2] < u[0] || b[1] > u[3] || b[3] < u[1]) continue;
		}
		for (let i = 0; i < a.length; i += I$3) {
			const x = a[i + 1], y = a[i + 2], z = a[i + 3];
			if (!live && (x < u[0] || x > u[2] || z < u[1] || z > u[3])) continue;
			const h = hashOf(c.modelBase, x, y, z);
			if (!live && !want.has(h)) continue;
			let l = at.get(h), head = l;
			while (l) {
				const q = l[0].s.i, j = l[1];
				if (l[0].modelBase === c.modelBase && q[j + 1] === x && q[j + 2] === y && q[j + 3] === z) break;
				l = l.other;
			}
			if (!l) {
				l = [c, i];
				l.live = live;
				if (head) l.other = head;
				at.set(h, l);
				out.push(l);
			} else {
				l.push(c, i);
				if (live) l.live = true;
			}
		}
	}
	return out.filter((l) => l.live);
}
// steady-latefade-walls-first.js
const WALL = {
	far: -.3,
	mid: -.3,
	near: -.2,
	full: -.1
};
/** Shift of a cell's rank, lower first. */
function wallShift(layer, tier) {
	if (/^(u-)?facade$|^u-shops-hero$/.test(layer ?? "")) return WALL[tier] ?? (tier === "roof" ? .3 : 0);
	return /^u-(r-dayfront|shops-signs)$/.test(layer ?? "") ? .3 : 0;
}
// near-walls-table.js
const HULLS = {
	"athletics_bielfeldt": [
		-422.4,
		1259.2,
		-464,
		1248,
		-462,
		1238,
		-431,
		1221,
		-425,
		1221,
		-402,
		1231,
		-402,
		1292,
		-422,
		1297,
		-435,
		1297
	],
	"athletics_demirjian": [
		-120.9,
		1370.5,
		-148,
		1298,
		-135,
		1298,
		-106,
		1336,
		-106,
		1400,
		-121,
		1416,
		-133,
		1416,
		-148,
		1400
	],
	"athletics_irwin": [
		-599.9,
		759,
		-638,
		745,
		-635,
		722,
		-629,
		708,
		-601,
		703,
		-589,
		703,
		-561,
		706,
		-560,
		814,
		-627,
		816,
		-628,
		815,
		-638,
		796
	],
	"burnham_310": [
		-643.5,
		-613.4,
		-687,
		-629,
		-686,
		-640,
		-668,
		-640,
		-600,
		-604,
		-600,
		-588,
		-604,
		-587,
		-650,
		-585,
		-671,
		-588,
		-678,
		-591,
		-686,
		-596,
		-687,
		-604
	],
	"c7_garage": [
		-309.1,
		-142.1,
		-335,
		-161,
		-298,
		-162,
		-292,
		-162,
		-283,
		-155,
		-283,
		-122,
		-335,
		-122
	],
	"campus_circle": [
		394.7,
		-1054.7,
		313,
		-1062,
		320,
		-1101,
		324,
		-1105,
		333,
		-1105,
		359,
		-1101,
		404,
		-1085,
		474,
		-1052,
		478,
		-1036,
		478,
		-1004,
		456,
		-1004,
		423,
		-1005,
		324,
		-1043,
		321,
		-1045,
		313,
		-1058
	],
	"campustown_north_bay_court": [
		-504.9,
		-475.4,
		-528,
		-494,
		-525,
		-496,
		-502,
		-497,
		-485,
		-497,
		-482,
		-494,
		-481,
		-476,
		-482,
		-457,
		-485,
		-454,
		-503,
		-453,
		-525,
		-454,
		-528,
		-456
	],
	"campustown_north_red_hoods": [
		-444.8,
		-469,
		-460,
		-480,
		-430,
		-480,
		-427,
		-458,
		-430,
		-455,
		-457,
		-457,
		-460,
		-458
	],
	"campustown_north_wolfe_school": [
		-509,
		-412.9,
		-524,
		-424,
		-520,
		-425,
		-495,
		-425,
		-494,
		-401,
		-523,
		-401
	],
	"carle_north": [
		999.5,
		-1098.4,
		921,
		-1131,
		983,
		-1187,
		988,
		-1190,
		998,
		-1190,
		1076,
		-1188,
		1078,
		-1120,
		1073,
		-1044,
		1069,
		-1014,
		1065,
		-1009,
		1036,
		-1006,
		996,
		-1008,
		992,
		-1013,
		931,
		-1108,
		921,
		-1127
	],
	"carle_pavilion": [
		1360.9,
		397,
		1356,
		393,
		1359,
		387,
		1362,
		387,
		1366,
		393,
		1366,
		401,
		1362,
		407,
		1359,
		407,
		1356,
		401
	],
	"cattle_bank": [
		-971.5,
		-997.8,
		-976,
		-1004,
		-968,
		-1005,
		-961,
		-1005,
		-961,
		-992,
		-976,
		-991
	],
	"champaign_city_building": [
		-1352.6,
		-998.8,
		-1382,
		-992,
		-1380,
		-1008,
		-1376,
		-1010,
		-1361,
		-1010,
		-1328,
		-999,
		-1324,
		-996,
		-1327,
		-990,
		-1334,
		-988,
		-1376,
		-987,
		-1381,
		-988
	],
	"chateau_east": [
		-499,
		-740.5,
		-507,
		-752,
		-494,
		-753,
		-491,
		-753,
		-491,
		-728,
		-507,
		-728
	],
	"chateau_west": [
		-518.7,
		-739.9,
		-527,
		-736,
		-526,
		-752,
		-511,
		-752,
		-511,
		-728,
		-527,
		-727
	],
	"christ_scientist_church": [
		1183.9,
		32,
		1178,
		18,
		1188,
		11,
		1190,
		11,
		1193,
		42,
		1193,
		43,
		1189,
		46,
		1179,
		46
	],
	"csl": [
		37.8,
		-825.2,
		4,
		-829,
		23,
		-864,
		52,
		-864,
		53,
		-828,
		53,
		-787,
		23,
		-786,
		4,
		-821
	],
	"delta_upsilon": [
		-570,
		198.1,
		-581,
		204,
		-580,
		187,
		-574,
		186,
		-562,
		186,
		-559,
		193,
		-559,
		205,
		-564,
		210,
		-579,
		210
	],
	"demirjian_golf": [
		-83.2,
		1532.1,
		-108,
		1559,
		-100,
		1497,
		-96,
		1489,
		-76,
		1479,
		-73,
		1479,
		-59,
		1491,
		-57,
		1497,
		-57,
		1502,
		-72,
		1535,
		-101,
		1584,
		-108,
		1581
	],
	"europa_house_north": [
		778.5,
		-47.2,
		763,
		-56,
		798,
		-56,
		798,
		-55,
		797,
		-39,
		763,
		-39
	],
	"fiesta_cafe": [
		-961.5,
		-807.5,
		-975,
		-814,
		-973,
		-817,
		-950,
		-817,
		-948,
		-814,
		-948,
		-801,
		-950,
		-798,
		-974,
		-798,
		-975,
		-801
	],
	"hampton_inn": [
		211.6,
		-1063.6,
		177,
		-1083,
		204,
		-1083,
		246,
		-1065,
		246,
		-1044,
		205,
		-1032,
		190,
		-1032,
		178,
		-1042,
		177,
		-1044
	],
	"hero_alma_mater": [
		-102.1,
		-268.3,
		-106,
		-269,
		-102,
		-272,
		-101,
		-272,
		-99,
		-269,
		-103,
		-265,
		-104,
		-266
	],
	"hero_altgeld": [
		-101.2,
		-201.5,
		-127,
		-225,
		-104,
		-233,
		-98,
		-233,
		-86,
		-231,
		-76,
		-223,
		-76,
		-209,
		-77,
		-184,
		-81,
		-172,
		-120,
		-172,
		-127,
		-210
	],
	"hero_alumni_center": [
		621.4,
		-54.2,
		581,
		-68,
		612,
		-92,
		625,
		-92,
		653,
		-71,
		654,
		-51,
		644,
		-26,
		632,
		-24,
		610,
		-27,
		581,
		-53
	],
	"hero_arc": [
		-754.5,
		746.1,
		-859,
		737,
		-855,
		725,
		-822,
		688,
		-816,
		686,
		-763,
		677,
		-738,
		677,
		-680,
		684,
		-652,
		690,
		-649,
		694,
		-649,
		768,
		-651,
		800,
		-655,
		802,
		-854,
		802
	],
	"hero_armory": [
		-405.1,
		304,
		-484,
		290,
		-480,
		261,
		-477,
		257,
		-400,
		257,
		-340,
		258,
		-333,
		260,
		-331,
		302,
		-332,
		347,
		-344,
		349,
		-470,
		350,
		-477,
		348,
		-484,
		318
	],
	"hero_beckman": [
		-28.2,
		-910.5,
		-102,
		-916,
		-91,
		-929,
		-72,
		-945,
		-12,
		-950,
		73,
		-948,
		76,
		-916,
		5,
		-853,
		-29,
		-852,
		-98,
		-879,
		-102,
		-897
	],
	"hero_bif": [
		-320.2,
		434.9,
		-360,
		462,
		-357,
		388,
		-280,
		388,
		-278,
		403,
		-275,
		426,
		-278,
		480,
		-293,
		480,
		-350,
		476,
		-355,
		474,
		-358,
		470
	],
	"hero_black_dog": [
		-1113.6,
		-1159.4,
		-1130,
		-1134,
		-1126,
		-1149,
		-1117,
		-1175,
		-1105,
		-1201,
		-1094,
		-1197,
		-1094,
		-1185,
		-1102,
		-1162,
		-1115,
		-1127,
		-1121,
		-1120,
		-1123,
		-1120
	],
	"hero_brewlab": [
		-400.5,
		-345.8,
		-407,
		-349,
		-405,
		-355,
		-391,
		-354,
		-390,
		-348,
		-390,
		-344,
		-394,
		-343,
		-405,
		-343,
		-406,
		-344
	],
	"hero_busey_hall": [
		387.4,
		208.8,
		360,
		193,
		373,
		187,
		400,
		187,
		413,
		193,
		418,
		198,
		418,
		201,
		409,
		222,
		405,
		226,
		368,
		226,
		364,
		222,
		360,
		205
	],
	"hero_caffe_paradiso": [
		654,
		205,
		636,
		209,
		655,
		184,
		666,
		184,
		671,
		188,
		672,
		196,
		671,
		221,
		649,
		222,
		637,
		221
	],
	"hero_chipotle": [
		-297,
		-323.6,
		-300,
		-339,
		-293,
		-339,
		-293,
		-319,
		-299,
		-319,
		-300,
		-320
	],
	"hero_cif": [
		-91.8,
		-551,
		-135,
		-570,
		-126,
		-571,
		-52,
		-572,
		-52,
		-542,
		-56,
		-534,
		-60,
		-532,
		-124,
		-531,
		-135,
		-531
	],
	"hero_davenport": [
		85.2,
		31.6,
		52,
		13,
		54,
		-4,
		87,
		-27,
		103,
		-27,
		116,
		14,
		116,
		52,
		103,
		91,
		87,
		91,
		54,
		71,
		52,
		37
	],
	"hero_david_kinley": [
		-102.7,
		431.7,
		-118,
		424,
		-107,
		384,
		-89,
		384,
		-84,
		391,
		-82,
		429,
		-82,
		434,
		-85,
		472,
		-88,
		479,
		-106,
		479,
		-118,
		439
	],
	"hero_dunkin": [
		-235.4,
		-289.6,
		-242,
		-301,
		-236,
		-303,
		-229,
		-303,
		-228,
		-277,
		-242,
		-277
	],
	"hero_eceb": [
		-88.8,
		-825.3,
		-144,
		-829,
		-135,
		-859,
		-131,
		-862,
		-45,
		-863,
		-40,
		-860,
		-30,
		-830,
		-29,
		-821,
		-39,
		-775,
		-59,
		-774,
		-123,
		-772,
		-137,
		-773,
		-144,
		-809
	],
	"hero_engineering_hall": [
		18.8,
		-378.3,
		-12,
		-382,
		7,
		-401,
		32,
		-401,
		51,
		-381,
		55,
		-360,
		51,
		-356,
		21,
		-352,
		17,
		-352,
		-12,
		-356
	],
	"hero_english_building": [
		-81.6,
		-6.5,
		-131,
		-27,
		-111,
		-38,
		-56,
		-40,
		-51,
		-28,
		-50,
		10,
		-55,
		23,
		-87,
		29,
		-101,
		29,
		-106,
		25,
		-117,
		8,
		-131,
		-23
	],
	"hero_everitt": [
		-90.2,
		-378.6,
		-126,
		-364,
		-123,
		-402,
		-115,
		-405,
		-93,
		-406,
		-60,
		-404,
		-50,
		-395,
		-55,
		-361,
		-57,
		-354,
		-92,
		-351,
		-123,
		-354
	],
	"hero_foellinger": [
		2,
		171.1,
		-35,
		181,
		-33,
		167,
		-27,
		134,
		-25,
		132,
		-4,
		122,
		7,
		122,
		28,
		132,
		29,
		174,
		24,
		195,
		16,
		212,
		-30,
		222,
		-32,
		222,
		-35,
		211
	],
	"hero_funk_library": [
		176.3,
		517.9,
		145,
		515,
		148,
		506,
		172,
		494,
		180,
		494,
		185,
		497,
		213,
		525,
		214,
		541,
		172,
		542,
		148,
		530,
		146,
		523
	],
	"hero_gameday": [
		-290.1,
		-290.6,
		-302,
		-291,
		-297,
		-300,
		-291,
		-301,
		-284,
		-300,
		-283,
		-299,
		-284,
		-280,
		-293,
		-277,
		-302,
		-277
	],
	"hero_grainger": [
		28.8,
		-548.8,
		-20,
		-562,
		-18,
		-566,
		34,
		-566,
		78,
		-562,
		81,
		-550,
		81,
		-543,
		78,
		-531,
		-20,
		-531
	],
	"hero_gregory_hall": [
		-77.1,
		201.4,
		-125,
		208,
		-111,
		180,
		-102,
		178,
		-42,
		180,
		-39,
		183,
		-28,
		208,
		-28,
		211,
		-42,
		224,
		-63,
		227,
		-91,
		227,
		-124,
		226
	],
	"hero_harker_hall": [
		45.3,
		-188.6,
		30,
		-194,
		33,
		-207,
		40,
		-209,
		51,
		-209,
		58,
		-207,
		70,
		-160,
		67,
		-156,
		60,
		-152,
		32,
		-152
	],
	"hero_henry_admin": [
		-88.4,
		-97.7,
		-130,
		-107,
		-122,
		-127,
		-59,
		-129,
		-45,
		-110,
		-45,
		-99,
		-54,
		-68,
		-65,
		-66,
		-111,
		-65,
		-122,
		-67,
		-130,
		-99
	],
	"hero_huff_hall": [
		-474.2,
		436.6,
		-516,
		438,
		-505,
		391,
		-453,
		389,
		-443,
		390,
		-436,
		470,
		-436,
		474,
		-443,
		480,
		-454,
		482,
		-494,
		483,
		-506,
		480
	],
	"hero_ice_arena": [
		-455,
		181.3,
		-484,
		186,
		-483,
		181,
		-468,
		151,
		-466,
		150,
		-456,
		149,
		-425,
		150,
		-423,
		158,
		-423,
		206,
		-425,
		213,
		-471,
		220,
		-482,
		220,
		-483,
		212
	],
	"hero_igb": [
		198.1,
		301.3,
		170,
		332,
		192,
		249,
		214,
		249,
		226,
		280,
		227,
		301,
		227,
		344,
		212,
		353,
		170,
		353
	],
	"hero_ikenberry": [
		-683.2,
		430.5,
		-743,
		423,
		-737,
		389,
		-639,
		382,
		-625,
		382,
		-623,
		390,
		-622,
		401,
		-623,
		457,
		-626,
		467,
		-699,
		471,
		-716,
		470,
		-742,
		446,
		-743,
		443
	],
	"hero_illini_pantry": [
		-255,
		-394,
		-264,
		-400,
		-247,
		-400,
		-246,
		-398,
		-246,
		-391,
		-247,
		-388,
		-262,
		-387,
		-264,
		-388
	],
	"hero_illini_tower": [
		-440,
		116.6,
		-470,
		85,
		-455,
		84,
		-430,
		84,
		-419,
		93,
		-418,
		99,
		-419,
		139,
		-435,
		145,
		-454,
		145,
		-466,
		136,
		-470,
		112
	],
	"hero_illini_union": [
		-4.5,
		-210.9,
		-51,
		-248,
		-46,
		-263,
		-23,
		-268,
		19,
		-270,
		42,
		-264,
		45,
		-262,
		46,
		-228,
		26,
		-158,
		23,
		-149,
		-26,
		-149,
		-44,
		-156,
		-51,
		-239
	],
	"hero_illinois_terminal": [
		-1188.8,
		-922,
		-1212,
		-893,
		-1210,
		-922,
		-1206,
		-934,
		-1195,
		-952,
		-1188,
		-954,
		-1172,
		-950,
		-1168,
		-944,
		-1166,
		-907,
		-1169,
		-899,
		-1193,
		-887
	],
	"hero_japan_house": [
		789.3,
		1632.8,
		775,
		1626,
		780,
		1613,
		782,
		1612,
		790,
		1616,
		802,
		1642,
		796,
		1649,
		792,
		1650,
		788,
		1649,
		784,
		1643
	],
	"hero_jupiters": [
		-1206.5,
		-1153.8,
		-1216,
		-1139,
		-1206,
		-1172,
		-1204,
		-1172,
		-1196,
		-1170,
		-1196,
		-1169,
		-1207,
		-1136,
		-1208,
		-1134,
		-1216,
		-1137
	],
	"hero_kams": [
		-944,
		-326,
		-955,
		-339,
		-934,
		-339,
		-933,
		-338,
		-933,
		-312,
		-953,
		-312,
		-955,
		-314
	],
	"hero_krannert": [
		379.8,
		-57.8,
		300,
		-80,
		304,
		-143,
		368,
		-159,
		408,
		-159,
		460,
		-143,
		468,
		-82,
		468,
		-33,
		460,
		30,
		400,
		44,
		375,
		44,
		304,
		30,
		300,
		-32
	],
	"hero_lclb": [
		87.4,
		135.4,
		49,
		161,
		52,
		118,
		73,
		103,
		82,
		102,
		130,
		117,
		131,
		159,
		124,
		160,
		53,
		162
	],
	"hero_legends": [
		-340.7,
		-339.8,
		-349,
		-361,
		-348,
		-366,
		-341,
		-370,
		-334,
		-366,
		-333,
		-319,
		-348,
		-318,
		-349,
		-319
	],
	"hero_lincoln_hall": [
		-83.7,
		98.8,
		-124,
		99,
		-116,
		62,
		-67,
		51,
		-63,
		51,
		-52,
		61,
		-38,
		84,
		-36,
		114,
		-51,
		135,
		-61,
		139,
		-66,
		139,
		-115,
		136
	],
	"hero_main_library": [
		-152.4,
		308.7,
		-217,
		312,
		-215,
		292,
		-178,
		264,
		-138,
		260,
		-84,
		261,
		-84,
		360,
		-141,
		360,
		-183,
		354,
		-215,
		328
	],
	"hero_mcdonalds": [
		-221.5,
		-325.6,
		-227,
		-332,
		-192,
		-333,
		-189,
		-332,
		-188,
		-320,
		-222,
		-319,
		-225,
		-319,
		-227,
		-320
	],
	"hero_mcfarland": [
		.8,
		518.5,
		-10,
		509,
		-2,
		501,
		3,
		501,
		11,
		510,
		11,
		526,
		3,
		534,
		-2,
		534,
		-10,
		526
	],
	"hero_memorial_stadium": [
		-747,
		914.4,
		-856,
		866,
		-855,
		831,
		-813,
		817,
		-788,
		812,
		-668,
		809,
		-651,
		810,
		-644,
		858,
		-642,
		961,
		-649,
		994,
		-705,
		1023,
		-734,
		1028,
		-785,
		1024,
		-852,
		995,
		-854,
		955
	],
	"hero_mia_zas": [
		-172.8,
		-293.5,
		-176,
		-302,
		-170,
		-302,
		-169,
		-301,
		-169,
		-284,
		-176,
		-284
	],
	"hero_murphys": [
		-248.4,
		-321.3,
		-265,
		-323,
		-256,
		-343,
		-248,
		-349,
		-244,
		-349,
		-234,
		-342,
		-233,
		-320,
		-234,
		-318,
		-265,
		-318
	],
	"hero_natural_history": [
		99.8,
		-221.2,
		66,
		-221,
		79,
		-263,
		95,
		-267,
		105,
		-267,
		121,
		-263,
		129,
		-247,
		129,
		-234,
		123,
		-179,
		99,
		-173,
		92,
		-173,
		80,
		-178,
		66,
		-209
	],
	"hero_noodles": [
		-287.1,
		-328.7,
		-293,
		-341,
		-284,
		-346,
		-283,
		-345,
		-282,
		-324,
		-288,
		-318,
		-292,
		-319,
		-293,
		-320
	],
	"hero_noyes": [
		94.6,
		-103.8,
		50,
		-110,
		62,
		-140,
		72,
		-147,
		113,
		-147,
		126,
		-140,
		128,
		-102,
		126,
		-68,
		113,
		-62,
		72,
		-62,
		62,
		-68,
		50,
		-98
	],
	"hero_observatory": [
		97.7,
		257.1,
		78,
		251,
		80,
		248,
		95,
		242,
		115,
		245,
		117,
		266,
		115,
		270,
		103,
		270,
		80,
		262
	],
	"hero_psychology": [
		-234.9,
		2.6,
		-259,
		-14,
		-257,
		-41,
		-228,
		-43,
		-216,
		-42,
		-214,
		25,
		-242,
		27,
		-255,
		25,
		-258,
		13
	],
	"hero_round_barns": [
		200.4,
		1506.8,
		187,
		1491,
		200,
		1488,
		317,
		1478,
		325,
		1501,
		325,
		1508,
		319,
		1514,
		262,
		1534,
		260,
		1534,
		193,
		1520,
		187,
		1514
	],
	"hero_siebel_cs": [
		203.1,
		-725.2,
		140,
		-710,
		146,
		-759,
		148,
		-770,
		254,
		-771,
		261,
		-716,
		254,
		-682,
		243,
		-680,
		140,
		-682
	],
	"hero_siebel_design": [
		-449.6,
		530.3,
		-511,
		507,
		-495,
		498,
		-437,
		498,
		-399,
		508,
		-396,
		514,
		-394,
		540,
		-408,
		556,
		-490,
		559,
		-499,
		559,
		-506,
		554,
		-511,
		527
	],
	"hero_smith_hall": [
		92.8,
		198.3,
		60,
		186,
		76,
		178,
		116,
		174,
		124,
		175,
		129,
		192,
		129,
		205,
		124,
		221,
		121,
		226,
		109,
		225,
		76,
		219,
		60,
		208
	],
	"hero_spurlock": [
		546.9,
		-13.9,
		522,
		-3,
		523,
		-17,
		534,
		-37,
		540,
		-44,
		564,
		-44,
		572,
		-27,
		572,
		0,
		548,
		17,
		529,
		17
	],
	"hero_state_farm_center": [
		-742.2,
		1244.6,
		-845,
		1232,
		-790,
		1193,
		-757,
		1178,
		-727,
		1178,
		-694,
		1193,
		-664,
		1216,
		-642,
		1244,
		-642,
		1254,
		-664,
		1281,
		-693,
		1304,
		-727,
		1319,
		-757,
		1319,
		-798,
		1299,
		-845,
		1264
	],
	"hero_taco_bell": [
		-363,
		-340,
		-371,
		-361,
		-369,
		-364,
		-361,
		-366,
		-356,
		-364,
		-355,
		-361,
		-355,
		-320,
		-365,
		-318,
		-371,
		-319
	],
	"hero_target": [
		-252.7,
		-283.2,
		-264,
		-286,
		-263,
		-299,
		-262,
		-300,
		-244,
		-302,
		-243,
		-298,
		-242,
		-263,
		-262,
		-262,
		-264,
		-263
	],
	"hero_the_dean": [
		-246.9,
		-261.5,
		-264,
		-301,
		-242,
		-300,
		-232,
		-276,
		-231,
		-269,
		-231,
		-223,
		-245,
		-222,
		-262,
		-225,
		-263,
		-226
	],
	"hero_tower_at_third": [
		-653.4,
		-201.7,
		-688,
		-218,
		-654,
		-224,
		-651,
		-223,
		-638,
		-213,
		-634,
		-202,
		-638,
		-191,
		-644,
		-181,
		-688,
		-180
	],
	"hero_underground_library": [
		2.5,
		310,
		-41,
		293,
		-39,
		277,
		-19,
		269,
		22,
		269,
		34,
		277,
		42,
		296,
		41,
		323,
		34,
		343,
		22,
		350,
		-19,
		350,
		-39,
		343,
		-41,
		326
	],
	"hero_uni_high": [
		165.3,
		-625.9,
		153,
		-629,
		154,
		-646,
		157,
		-653,
		163,
		-658,
		167,
		-658,
		173,
		-654,
		175,
		-648,
		175,
		-603,
		174,
		-599,
		168,
		-594,
		163,
		-594,
		157,
		-599,
		154,
		-603
	],
	"hero_vinnys": [
		-1091,
		-335,
		-1100,
		-325,
		-1096,
		-344,
		-1087,
		-345,
		-1085,
		-344,
		-1083,
		-326,
		-1084,
		-324,
		-1092,
		-322,
		-1096,
		-322
	],
	"hero_virginia_theater": [
		-1563.9,
		-1054.7,
		-1585,
		-1074,
		-1566,
		-1079,
		-1549,
		-1078,
		-1542,
		-1075,
		-1541,
		-1072,
		-1542,
		-1038,
		-1543,
		-1035,
		-1582,
		-1035,
		-1585,
		-1060
	],
	"hero_watsons_neil": [
		-1424,
		-1137,
		-1444,
		-1136,
		-1442,
		-1140,
		-1418,
		-1143,
		-1406,
		-1143,
		-1404,
		-1141,
		-1403,
		-1135,
		-1404,
		-1133,
		-1442,
		-1134
	],
	"hero_wesley": [
		193.7,
		-261,
		159,
		-280,
		164,
		-292,
		172,
		-294,
		188,
		-292,
		226,
		-280,
		227,
		-267,
		182,
		-235,
		169,
		-235,
		162,
		-242,
		159,
		-249
	],
	"hero_wymer": [
		-395,
		440.3,
		-414,
		412,
		-389,
		400,
		-376,
		400,
		-372,
		455,
		-372,
		465,
		-375,
		472,
		-380,
		479,
		-386,
		482,
		-414,
		477
	],
	"ihotel": [
		-817.4,
		1535.4,
		-912,
		1502,
		-833,
		1476,
		-826,
		1476,
		-733,
		1534,
		-725,
		1565,
		-788,
		1582,
		-894,
		1582,
		-904,
		1565,
		-907,
		1557
	],
	"lake_house": [
		1454.2,
		-1197.4,
		1445,
		-1210,
		1453,
		-1214,
		1460,
		-1212,
		1463,
		-1206,
		1465,
		-1190,
		1464,
		-1184,
		1454,
		-1186,
		1449,
		-1192
	],
	"lar_lounge": [
		609,
		373.4,
		591,
		364,
		610,
		357,
		623,
		354,
		627,
		355,
		628,
		372,
		627,
		392,
		610,
		391,
		591,
		383
	],
	"lofts_54": [
		-1084.9,
		68.7,
		-1104,
		44,
		-1066,
		44,
		-1064,
		57,
		-1064,
		75,
		-1066,
		93,
		-1102,
		93,
		-1104,
		58
	],
	"morrow_plots": [
		90.9,
		317.8,
		61,
		279,
		63,
		278,
		120,
		278,
		121,
		280,
		121,
		356,
		117,
		358,
		61,
		358
	],
	"ncsa": [
		187.3,
		-813.5,
		144,
		-837,
		198,
		-838,
		229,
		-838,
		230,
		-803,
		169,
		-789,
		145,
		-789
	],
	"neil_abbott_plant": [
		-1271.1,
		308.3,
		-1332,
		360,
		-1320,
		286,
		-1306,
		244,
		-1304,
		243,
		-1249,
		240,
		-1238,
		243,
		-1237,
		260,
		-1236,
		337,
		-1236,
		362,
		-1253,
		374,
		-1274,
		374,
		-1330,
		370
	],
	"neil_champaign_library": [
		-1595.1,
		-420.8,
		-1642,
		-425,
		-1639,
		-449,
		-1577,
		-449,
		-1553,
		-427,
		-1550,
		-416,
		-1550,
		-404,
		-1552,
		-402,
		-1577,
		-388,
		-1614,
		-388,
		-1641,
		-392
	],
	"neil_ncsa_petascale": [
		-1264.5,
		1359.2,
		-1284,
		1305,
		-1245,
		1304,
		-1240,
		1402,
		-1241,
		1418,
		-1255,
		1418,
		-1284,
		1414
	],
	"neil_thirty_two_green": [
		-1156.1,
		-332.8,
		-1186,
		-355,
		-1126,
		-355,
		-1126,
		-322,
		-1127,
		-310,
		-1185,
		-310,
		-1186,
		-322
	],
	"old_sipyard": [
		1540,
		-578.5,
		1535,
		-594,
		1541,
		-594,
		1542,
		-561,
		1541,
		-560,
		1536,
		-560
	],
	"orpheum_champaign": [
		-1308.7,
		-1331.6,
		-1339,
		-1332,
		-1330,
		-1349,
		-1295,
		-1339,
		-1282,
		-1332,
		-1288,
		-1314,
		-1292,
		-1314,
		-1301,
		-1316,
		-1336,
		-1327
	],
	"residence_halls_alpha_tau_omega": [
		403,
		822.7,
		378,
		808,
		402,
		801,
		411,
		802,
		419,
		808,
		419,
		815,
		410,
		839,
		390,
		839,
		378,
		826
	],
	"residence_halls_gregory_102": [
		-931.4,
		361,
		-961,
		356,
		-902,
		356,
		-902,
		367,
		-961,
		367
	],
	"residence_halls_illini_grove_shelter": [
		602.6,
		721.3,
		597,
		716,
		608,
		716,
		608,
		729,
		598,
		729
	],
	"sidney_lu_meb": [
		210.6,
		-389.2,
		158,
		-421,
		201,
		-422,
		262,
		-382,
		264,
		-372,
		264,
		-355,
		246,
		-354,
		165,
		-356,
		162,
		-357,
		159,
		-388
	],
	"sigma_alpha_epsilon": [
		-723,
		-17.1,
		-735,
		-18,
		-734,
		-26,
		-724,
		-33,
		-722,
		-33,
		-712,
		-26,
		-711,
		-18,
		-717,
		-4,
		-729,
		-4
	],
	"st_johns_chapel": [
		-242.2,
		192.1,
		-253,
		177,
		-248,
		172,
		-236,
		172,
		-232,
		178,
		-231,
		209,
		-237,
		217,
		-247,
		217,
		-252,
		209
	],
	"st_patrick_urbana": [
		873.5,
		-798.3,
		844,
		-782,
		845,
		-815,
		846,
		-816,
		863,
		-815,
		892,
		-808,
		899,
		-805,
		904,
		-800,
		904,
		-797,
		898,
		-790,
		855,
		-778,
		846,
		-779
	],
	"swanlund": [
		-241.9,
		-147.6,
		-254,
		-160,
		-230,
		-160,
		-229,
		-138,
		-236,
		-137,
		-254,
		-137
	],
	"talbot_lab": [
		-91.8,
		-482.3,
		-128,
		-488,
		-124,
		-515,
		-59,
		-515,
		-57,
		-496,
		-56,
		-483,
		-59,
		-457,
		-64,
		-448,
		-73,
		-449,
		-124,
		-457,
		-128,
		-483
	],
	"unitarian_universalist_urbana": [
		1349.3,
		-326.2,
		1324,
		-323,
		1328,
		-341,
		1334,
		-342,
		1371,
		-337,
		1373,
		-331,
		1373,
		-317,
		1369,
		-311,
		1339,
		-311,
		1325,
		-312
	],
	"urbana_first_methodist": [
		1597.6,
		-313.7,
		1574,
		-323,
		1575,
		-324,
		1608,
		-346,
		1622,
		-346,
		1622,
		-282,
		1621,
		-281,
		1606,
		-281,
		1574,
		-309
	],
	"urbana_free_library": [
		1510.6,
		-423,
		1474,
		-439,
		1544,
		-440,
		1547,
		-438,
		1548,
		-423,
		1547,
		-413,
		1526,
		-400,
		1520,
		-399,
		1474,
		-409
	]
};
const WAS = {
	"athletics_bielfeldt": [43.2],
	"athletics_demirjian": [
		47.2,
		-142,
		1350,
		-114,
		1368,
		-127,
		1414
	],
	"athletics_irwin": [68.6],
	"burnham_310": [51.5],
	"c7_garage": [32.6],
	"campus_circle": [
		95.8,
		458,
		-1005,
		458,
		-1005
	],
	"campustown_north_bay_court": [30.1],
	"campustown_north_red_hoods": [27],
	"campustown_north_wolfe_school": [
		21.1,
		-509,
		-424,
		-509,
		-424
	],
	"carle_north": [
		121.5,
		992,
		-1048,
		1030,
		-1073
	],
	"carle_pavilion": [10],
	"cattle_bank": [
		7.2,
		-975,
		-996,
		-975,
		-996
	],
	"champaign_city_building": [
		52.4,
		-1355,
		-992,
		-1355,
		-992
	],
	"chateau_east": [14.3],
	"chateau_west": [15.8],
	"christ_scientist_church": [
		15.8,
		1184,
		15,
		1192,
		42
	],
	"csl": [
		41.5,
		23,
		-826,
		23,
		-826
	],
	"delta_upsilon": [17.2],
	"demirjian_golf": [57.2],
	"europa_house_north": [18.6],
	"fiesta_cafe": [15.8],
	"hampton_inn": [
		39.5,
		200,
		-1032,
		200,
		-1032
	],
	"hero_alma_mater": [
		0,
		-102,
		-269,
		-102,
		-268
	],
	"hero_altgeld": [
		39,
		-119,
		-227,
		-101,
		-231,
		-90,
		-227,
		-79,
		-216,
		-78,
		-213,
		-79,
		-185,
		-91,
		-172,
		-102,
		-172,
		-115,
		-174,
		-116,
		-181,
		-119,
		-216
	],
	"hero_alumni_center": [
		30,
		583,
		-64,
		618,
		-84,
		621,
		-85,
		628,
		-85,
		647,
		-66,
		649,
		-60,
		632,
		-38,
		626,
		-32,
		620,
		-32,
		587,
		-60
	],
	"hero_arc": [
		114,
		-854,
		752,
		-846,
		734,
		-832,
		712,
		-814,
		693,
		-811,
		690,
		-803,
		687,
		-759,
		680,
		-747,
		680,
		-683,
		685,
		-651,
		693,
		-651,
		758,
		-652,
		783,
		-669,
		798,
		-694,
		802,
		-836,
		802,
		-854,
		786
	],
	"hero_armory": [
		85,
		-478,
		304,
		-471,
		269,
		-469,
		261,
		-342,
		260,
		-333,
		281,
		-332,
		303,
		-332,
		328,
		-342,
		347,
		-468,
		348,
		-470,
		340
	],
	"hero_beckman": [
		83,
		-100,
		-899,
		-99,
		-915,
		-98,
		-918,
		-67,
		-945,
		-26,
		-947,
		-12,
		-947,
		28,
		-946,
		42,
		-944,
		55,
		-938,
		72,
		-929,
		74,
		-923,
		-1,
		-858,
		-22,
		-858,
		-93,
		-889,
		-99,
		-893
	],
	"hero_bif": [
		61,
		-357,
		416,
		-355,
		395,
		-347,
		390,
		-327,
		389,
		-291,
		391,
		-281,
		395,
		-280,
		397,
		-276,
		406,
		-276,
		424,
		-280,
		466,
		-286,
		475,
		-348,
		471,
		-357,
		467
	],
	"hero_black_dog": [
		31,
		-1128,
		-1135,
		-1125,
		-1150,
		-1122,
		-1159,
		-1108,
		-1193,
		-1104,
		-1200,
		-1100,
		-1192,
		-1098,
		-1184,
		-1097,
		-1177,
		-1101,
		-1166,
		-1116,
		-1132,
		-1122,
		-1125
	],
	"hero_brewlab": [
		101,
		-406,
		-348,
		-405,
		-354,
		-396,
		-352,
		-397,
		-349,
		-400,
		-344,
		-406,
		-344
	],
	"hero_busey_hall": [
		33,
		365,
		215,
		367,
		198,
		375,
		190,
		389,
		190,
		400,
		191,
		417,
		198,
		405,
		213,
		396,
		216
	],
	"hero_caffe_paradiso": [
		19,
		637,
		215,
		654,
		187,
		664,
		183,
		670,
		194,
		672,
		199,
		670,
		217,
		646,
		217
	],
	"hero_chipotle": [
		0,
		-299,
		-330,
		-297,
		-337,
		-296,
		-337,
		-296,
		-319,
		-298,
		-320
	],
	"hero_cif": [
		42,
		-126,
		-558,
		-120,
		-567,
		-92,
		-568,
		-59,
		-567,
		-55,
		-549,
		-63,
		-538,
		-70,
		-533,
		-100,
		-533,
		-118,
		-537,
		-126,
		-549
	],
	"hero_davenport": [
		57,
		55,
		11,
		56,
		-1,
		57,
		-2,
		88,
		-23,
		103,
		-21,
		113,
		15,
		116,
		26,
		116,
		35,
		115,
		51,
		103,
		88,
		95,
		91,
		56,
		70,
		55,
		35
	],
	"hero_david_kinley": [
		49,
		-116,
		427,
		-115,
		424,
		-106,
		402,
		-101,
		391,
		-93,
		389,
		-87,
		391,
		-85,
		438,
		-87,
		469,
		-89,
		472,
		-93,
		473,
		-101,
		473,
		-116,
		438
	],
	"hero_dunkin": [
		10,
		-242,
		-300,
		-235,
		-302,
		-232,
		-302,
		-232,
		-300,
		-234,
		-278,
		-240,
		-278,
		-241,
		-287
	],
	"hero_eceb": [
		54,
		-136,
		-779,
		-135,
		-819,
		-130,
		-858,
		-120,
		-861,
		-55,
		-861,
		-48,
		-859,
		-43,
		-854,
		-36,
		-816,
		-40,
		-775,
		-101,
		-775,
		-122,
		-777
	],
	"hero_engineering_hall": [
		38,
		-22,
		-358,
		-13,
		-375,
		15,
		-392,
		24,
		-392,
		53,
		-374,
		51,
		-358,
		48,
		-352,
		5,
		-352
	],
	"hero_english_building": [
		41,
		-112,
		-23,
		-104,
		-33,
		-93,
		-37,
		-70,
		-39,
		-65,
		-39,
		-51,
		-33,
		-46,
		-10,
		-52,
		8,
		-65,
		23,
		-89,
		22,
		-99,
		20,
		-109,
		17
	],
	"hero_everitt": [
		40,
		-123,
		-364,
		-122,
		-395,
		-117,
		-403,
		-98,
		-404,
		-90,
		-404,
		-63,
		-403,
		-62,
		-402,
		-57,
		-394,
		-56,
		-389,
		-56,
		-364,
		-65,
		-355,
		-77,
		-351,
		-105,
		-351
	],
	"hero_foellinger": [
		40,
		-33,
		209,
		-32,
		170,
		-18,
		134,
		-11,
		128,
		-4,
		126,
		6,
		124,
		19,
		132,
		21,
		134,
		22,
		154,
		19,
		180,
		18,
		187,
		17,
		192,
		16,
		195,
		13,
		199,
		-27,
		218
	],
	"hero_funk_library": [
		22,
		156,
		518,
		158,
		507,
		164,
		502,
		168,
		501,
		177,
		499,
		190,
		504,
		194,
		508,
		204,
		519,
		210,
		526,
		213,
		535,
		182,
		537,
		169,
		535,
		164,
		534,
		158,
		529
	],
	"hero_gameday": [
		13,
		-297,
		-285,
		-295,
		-294,
		-292,
		-301,
		-290,
		-301,
		-283,
		-298,
		-283,
		-290,
		-284,
		-284,
		-285,
		-283,
		-292,
		-282,
		-294,
		-283
	],
	"hero_grainger": [
		52,
		-23,
		-541,
		-22,
		-551,
		-19,
		-561,
		-18,
		-564,
		22,
		-565,
		34,
		-565,
		69,
		-562,
		77,
		-561,
		79,
		-548,
		71,
		-531,
		65,
		-531,
		-10,
		-532,
		-17,
		-533,
		-19,
		-534
	],
	"hero_gregory_hall": [
		41,
		-113,
		203,
		-112,
		199,
		-103,
		191,
		-76,
		185,
		-41,
		189,
		-40,
		207,
		-41,
		213,
		-59,
		221,
		-73,
		226,
		-83,
		226,
		-113,
		224
	],
	"hero_harker_hall": [
		10,
		32,
		-194,
		41,
		-208,
		45,
		-209,
		50,
		-209,
		54,
		-201,
		67,
		-156,
		58,
		-154,
		41,
		-154,
		40,
		-157
	],
	"hero_henry_admin": [
		30,
		-122,
		-118,
		-103,
		-124,
		-68,
		-128,
		-59,
		-119,
		-47,
		-104,
		-59,
		-76,
		-66,
		-69,
		-107,
		-68,
		-122,
		-75
	],
	"hero_huff_hall": [
		55,
		-510,
		437,
		-502,
		399,
		-500,
		396,
		-486,
		391,
		-476,
		391,
		-456,
		392,
		-444,
		397,
		-443,
		399,
		-440,
		472,
		-447,
		480,
		-462,
		482,
		-483,
		482,
		-500,
		480,
		-505,
		472
	],
	"hero_ice_arena": [
		43,
		-484,
		187,
		-483,
		185,
		-467,
		157,
		-465,
		155,
		-457,
		150,
		-437,
		151,
		-426,
		155,
		-424,
		157,
		-424,
		199,
		-426,
		211,
		-440,
		213,
		-473,
		217,
		-481,
		217
	],
	"hero_igb": [
		44,
		170,
		332,
		193,
		261,
		203,
		249,
		214,
		249,
		226,
		286,
		227,
		302,
		227,
		339,
		225,
		342,
		209,
		353,
		172,
		353,
		170,
		343
	],
	"hero_ikenberry": [
		68,
		-738,
		435,
		-737,
		397,
		-725,
		392,
		-632,
		384,
		-624,
		390,
		-623,
		402,
		-623,
		452,
		-624,
		461,
		-626,
		465,
		-696,
		469,
		-712,
		468,
		-727,
		457,
		-734,
		446,
		-738,
		437
	],
	"hero_illini_pantry": [
		102,
		-264,
		-400,
		-250,
		-400,
		-246,
		-395,
		-246,
		-391,
		-264,
		-388
	],
	"hero_illini_tower": [
		33,
		-468,
		104,
		-465,
		91,
		-458,
		90,
		-443,
		89,
		-432,
		90,
		-426,
		91,
		-421,
		118,
		-421,
		131,
		-429,
		136,
		-444,
		145,
		-459,
		136,
		-468,
		121
	],
	"hero_illini_union": [
		70,
		-50,
		-244,
		-39,
		-259,
		-37,
		-261,
		-19,
		-263,
		13,
		-263,
		33,
		-262,
		37,
		-260,
		42,
		-248,
		42,
		-245,
		23,
		-166,
		19,
		-161,
		11,
		-153,
		-5,
		-153,
		-29,
		-157,
		-38,
		-159,
		-41,
		-173
	],
	"hero_illinois_terminal": [
		37,
		-1208,
		-903,
		-1205,
		-924,
		-1203,
		-931,
		-1192,
		-950,
		-1189,
		-951,
		-1178,
		-949,
		-1173,
		-945,
		-1171,
		-936,
		-1168,
		-904,
		-1168,
		-903,
		-1195,
		-890,
		-1205,
		-893
	],
	"hero_japan_house": [
		0,
		780,
		1623,
		782,
		1615,
		793,
		1626,
		801,
		1641,
		797,
		1649,
		792,
		1648,
		782,
		1636,
		780,
		1627
	],
	"hero_jupiters": [
		15,
		-1216,
		-1139,
		-1205,
		-1172,
		-1199,
		-1171,
		-1198,
		-1170,
		-1197,
		-1168,
		-1197,
		-1167,
		-1207,
		-1136,
		-1210,
		-1135,
		-1211,
		-1135,
		-1216,
		-1138
	],
	"hero_kams": [
		17,
		-952,
		-336,
		-949,
		-339,
		-938,
		-339,
		-933,
		-329,
		-937,
		-313,
		-941,
		-312,
		-951,
		-313,
		-952,
		-326
	],
	"hero_krannert": [
		105,
		303,
		-67,
		317,
		-100,
		327,
		-111,
		374,
		-152,
		400,
		-152,
		435,
		-131,
		462,
		-112,
		462,
		-45,
		448,
		6,
		434,
		16,
		393,
		37,
		380,
		37,
		328,
		14,
		314,
		1,
		303,
		-44
	],
	"hero_lclb": [
		29,
		51,
		161,
		53,
		127,
		76,
		108,
		81,
		104,
		120,
		124,
		130,
		139,
		130,
		151,
		121,
		155,
		102,
		163,
		51,
		163
	],
	"hero_legends": [
		0,
		-344,
		-361,
		-342,
		-369,
		-335,
		-361,
		-334,
		-357,
		-333,
		-321,
		-336,
		-319,
		-343,
		-319,
		-344,
		-320
	],
	"hero_lincoln_hall": [
		49,
		-116,
		90,
		-115,
		72,
		-113,
		64,
		-100,
		63,
		-55,
		63,
		-53,
		72,
		-52,
		88,
		-52,
		114,
		-54,
		131,
		-59,
		132,
		-72,
		134,
		-102,
		135,
		-112,
		135,
		-114,
		133,
		-116,
		104
	],
	"hero_main_library": [
		77,
		-216,
		310,
		-215,
		304,
		-178,
		274,
		-168,
		268,
		-160,
		265,
		-135,
		263,
		-85,
		261,
		-85,
		359,
		-146,
		359,
		-169,
		354,
		-215,
		325
	],
	"hero_mcdonalds": [
		29,
		-226,
		-321,
		-225,
		-327,
		-219,
		-329,
		-191,
		-329,
		-191,
		-321,
		-200,
		-320,
		-219,
		-319,
		-226,
		-320
	],
	"hero_mcfarland": [
		0,
		-4,
		505,
		5,
		506,
		6,
		517,
		3,
		530,
		-4,
		528
	],
	"hero_memorial_stadium": [
		142,
		-846,
		857,
		-844,
		839,
		-842,
		829,
		-810,
		819,
		-781,
		812,
		-726,
		811,
		-658,
		810,
		-653,
		817,
		-650,
		854,
		-649,
		888,
		-648,
		946,
		-648,
		967,
		-650,
		984,
		-662,
		994,
		-715,
		1024,
		-745,
		1026,
		-753,
		1026,
		-827,
		997,
		-842,
		987,
		-844,
		968,
		-845,
		920
	],
	"hero_mia_zas": [
		0,
		-176,
		-301,
		-175,
		-302,
		-173,
		-302,
		-173,
		-287,
		-176,
		-295
	],
	"hero_murphys": [
		106,
		-263,
		-321,
		-249,
		-341,
		-237,
		-336,
		-234,
		-320,
		-235,
		-318,
		-255,
		-318,
		-260,
		-319
	],
	"hero_natural_history": [
		47,
		72,
		-210,
		79,
		-257,
		87,
		-262,
		103,
		-262,
		117,
		-258,
		122,
		-248,
		124,
		-224,
		124,
		-220,
		123,
		-199,
		117,
		-183,
		113,
		-179,
		96,
		-176,
		91,
		-179,
		80,
		-190
	],
	"hero_noodles": [
		104,
		-291,
		-339,
		-284,
		-341,
		-284,
		-324,
		-285,
		-322,
		-288,
		-319,
		-290,
		-319,
		-291,
		-320
	],
	"hero_noyes": [
		47,
		60,
		-104,
		63,
		-132,
		73,
		-140,
		112,
		-140,
		120,
		-132,
		127,
		-104,
		113,
		-76,
		112,
		-75,
		98,
		-69,
		73,
		-68,
		63,
		-76
	],
	"hero_observatory": [
		6,
		79,
		252,
		88,
		249,
		105,
		249,
		115,
		252,
		116,
		265,
		113,
		265,
		92,
		263,
		88,
		260
	],
	"hero_psychology": [
		46,
		-256,
		-37,
		-219,
		-39,
		-216,
		-23,
		-215,
		0,
		-215,
		11,
		-216,
		18,
		-221,
		22,
		-228,
		25,
		-240,
		25,
		-247,
		20,
		-255,
		12,
		-256,
		-15
	],
	"hero_round_barns": [
		111,
		187,
		1502,
		188,
		1485,
		315,
		1479,
		322,
		1492,
		323,
		1500,
		323,
		1509,
		316,
		1513,
		263,
		1528,
		254,
		1529,
		189,
		1520
	],
	"hero_siebel_cs": [
		64,
		142,
		-702,
		149,
		-745,
		151,
		-755,
		157,
		-762,
		254,
		-754,
		257,
		-718,
		247,
		-697,
		236,
		-686,
		154,
		-685,
		144,
		-685,
		142,
		-701
	],
	"hero_siebel_design": [
		55,
		-505,
		510,
		-468,
		503,
		-454,
		503,
		-440,
		504,
		-425,
		509,
		-408,
		518,
		-400,
		524,
		-404,
		547,
		-411,
		548,
		-487,
		551,
		-501,
		546
	],
	"hero_smith_hall": [
		22,
		59,
		198,
		63,
		188,
		79,
		181,
		119,
		175,
		129,
		198,
		118,
		225,
		110,
		225,
		80,
		220
	],
	"hero_spurlock": [
		29,
		523,
		-12,
		534,
		-37,
		552,
		-37,
		564,
		-36,
		567,
		-13,
		564,
		1,
		552,
		6,
		539,
		9,
		524,
		10,
		523,
		-7
	],
	"hero_state_farm_center": [
		104,
		-839,
		1236,
		-805,
		1204,
		-791,
		1196,
		-760,
		1181,
		-753,
		1180,
		-729,
		1181,
		-723,
		1182,
		-716,
		1185,
		-686,
		1199,
		-670,
		1212,
		-669,
		1213,
		-660,
		1232,
		-652,
		1249,
		-668,
		1284,
		-669,
		1285,
		-686,
		1299,
		-717,
		1313,
		-724,
		1316,
		-729,
		1317,
		-753,
		1316,
		-762,
		1315,
		-767,
		1313,
		-801,
		1297,
		-839,
		1255
	],
	"hero_taco_bell": [
		18,
		-371,
		-356,
		-369,
		-370,
		-366,
		-370,
		-358,
		-364,
		-355,
		-331,
		-357,
		-320,
		-362,
		-319,
		-369,
		-319,
		-371,
		-322
	],
	"hero_target": [
		18,
		-263,
		-287,
		-261,
		-295,
		-253,
		-300,
		-250,
		-301,
		-243,
		-301,
		-250,
		-267,
		-262,
		-266,
		-263,
		-266
	],
	"hero_the_dean": [
		42,
		-262,
		-300,
		-248,
		-300,
		-237,
		-276,
		-232,
		-263,
		-236,
		-223,
		-239,
		-223,
		-245,
		-224,
		-249,
		-225,
		-257,
		-228,
		-261,
		-234,
		-262,
		-262
	],
	"hero_tower_at_third": [
		27,
		-686,
		-197,
		-683,
		-208,
		-681,
		-213,
		-652,
		-215,
		-648,
		-215,
		-640,
		-212,
		-638,
		-208,
		-637,
		-202,
		-640,
		-191,
		-650,
		-183,
		-653,
		-182,
		-665,
		-182,
		-682,
		-186
	],
	"hero_underground_library": [
		56,
		-40,
		301,
		-32,
		282,
		-18,
		270,
		20,
		271,
		33,
		283,
		41,
		308,
		38,
		324,
		34,
		339,
		19,
		348,
		-13,
		346,
		-25,
		342,
		-32,
		338,
		-40,
		328
	],
	"hero_uni_high": [
		33,
		155,
		-647,
		165,
		-656,
		174,
		-651,
		174,
		-601,
		166,
		-599,
		165,
		-599,
		156,
		-601,
		155,
		-624
	],
	"hero_vinnys": [
		9,
		-1097,
		-326,
		-1091,
		-344,
		-1087,
		-344,
		-1085,
		-327,
		-1085,
		-325,
		-1094,
		-325
	],
	"hero_virginia_theater": [
		29,
		-1582,
		-1074,
		-1561,
		-1077,
		-1560,
		-1077,
		-1546,
		-1074,
		-1543,
		-1070,
		-1543,
		-1047,
		-1545,
		-1039,
		-1579,
		-1039,
		-1582,
		-1051
	],
	"hero_watsons_neil": [
		15,
		-1443,
		-1135,
		-1442,
		-1137,
		-1433,
		-1140,
		-1416,
		-1141,
		-1414,
		-1141,
		-1405,
		-1140,
		-1404,
		-1137,
		-1404,
		-1134,
		-1405,
		-1133,
		-1442,
		-1134
	],
	"hero_wesley": [
		38,
		159,
		-272,
		168,
		-290,
		178,
		-291,
		216,
		-279,
		226,
		-274,
		225,
		-271,
		224,
		-270,
		181,
		-239,
		173,
		-238,
		160,
		-253
	],
	"hero_wymer": [
		30,
		-414,
		431,
		-412,
		422,
		-409,
		415,
		-388,
		400,
		-381,
		400,
		-376,
		407,
		-375,
		456,
		-378,
		471,
		-379,
		472,
		-388,
		478,
		-404,
		479,
		-407,
		477,
		-414,
		447
	],
	"ihotel": [
		104.3,
		-823,
		1495,
		-763,
		1542
	],
	"lake_house": [17.2],
	"lar_lounge": [26],
	"lofts_54": [
		31.2,
		-1101,
		69,
		-1101,
		69
	],
	"morrow_plots": [
		49.8,
		63,
		279,
		117,
		279,
		111,
		358
	],
	"ncsa": [45.3],
	"neil_abbott_plant": [74.3],
	"neil_champaign_library": [52.4],
	"neil_ncsa_petascale": [58.6],
	"neil_thirty_two_green": [
		36.3,
		-1133,
		-310,
		-1133,
		-310
	],
	"old_sipyard": [5.8],
	"orpheum_champaign": [
		32,
		-1337,
		-1331,
		-1310,
		-1324
	],
	"residence_halls_alpha_tau_omega": [22.2],
	"residence_halls_gregory_102": [30.2],
	"residence_halls_illini_grove_shelter": [11.5],
	"sidney_lu_meb": [
		62.9,
		208,
		-357,
		208,
		-357
	],
	"sigma_alpha_epsilon": [18.6],
	"st_johns_chapel": [31.8],
	"st_patrick_urbana": [37],
	"swanlund": [29.9],
	"talbot_lab": [
		46.6,
		-59,
		-485,
		-59,
		-485
	],
	"unitarian_universalist_urbana": [28.3],
	"urbana_first_methodist": [
		39.9,
		1600,
		-327,
		1600,
		-327
	],
	"urbana_free_library": [
		40,
		1523,
		-417,
		1523,
		-417
	]
};
// near-walls-shape.js
/** Metres from its center beyond which a texture spot of a landmark is ignored. */
const MOST$1 = 150;
/** Metres beyond its farthest wall that the finest level of a hero reaches. */
const BEYOND = 90;
/** Share of the radius of a code-built landmark that its reaches hold. */
const MARK = .7, 
/** Farthest reach of a code-built landmark: metres per metre of its size, and the least and most of that part. */
LOW = 1260, HIGH = 3360;
/** Share of the estimated radius that a guessed circle takes. */
const ROUND = .75;
/** Share of the radius of a texture spot that a guess covers around it, and the directions it is measured in. */
const SPREAD$1 = .5, DIRS = 32;
/** Metres a texture spot or the estimated radius must move out before an outline is widened. */
const GREW = 2;
/** Most metres an outline is widened. */
const GROWTH = 60;
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/** Convex hull of flat points, counterclockwise. Fewer than three corners when they lie on one line. */
function convex(flat) {
	const p = [];
	for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
	p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (p.length < 3) return p.flat();
	const lo = [], up = [];
	for (const q of p) {
		while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
		lo.push(q);
	}
	for (let i = p.length - 1; i >= 0; i--) {
		const q = p[i];
		while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
		up.push(q);
	}
	lo.pop();
	up.pop();
	return lo.concat(up).flat();
}
/** Convex outline of a row [cx, cz, x1, z1, ...], or null when the row is unusable. */
function outlineOf(row) {
	if (!Array.isArray(row) || row.length < 8 || row.length % 2) return null;
	for (const v of row) if (!Number.isFinite(v)) return null;
	const h = convex(row.slice(2));
	return h.length >= 6 ? h : null;
}
/** Metres from (x, z) to a convex outline of any winding, 0 inside it. Takes outlines of one or two corners. */
function gapTo(h, x, z) {
	let best = 1e400, pos = false, neg = false;
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
		const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
		const side = dx * pz - dz * px;
		if (side > 0) pos = true;
		else if (side < 0) neg = true;
		const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
		best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
	}
	return h.length < 6 || pos && neg ? best : 0;
}
/** Whether (x, z) lies in a counterclockwise convex outline. */
function within(h, x, z) {
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) if ((h[i] - h[j]) * (z - h[j + 1]) - (h[i + 1] - h[j + 1]) * (x - h[j]) < 0) return false;
	return true;
}
/** Centers of the spots of textures that only this landmark uses, flat. */
function ownSpots(g, L, users, radii = null) {
	const out = [], seen = /* @__PURE__ */ new Set();
	for (const t of g.tex) {
		if (users.get(t) !== 1) continue;
		const w = L.textures?.[t]?.where;
		if (!Array.isArray(w) || !Array.isArray(w[0])) continue;
		for (const s of w) {
			if (!Array.isArray(s) || !Number.isFinite(s[0]) || !Number.isFinite(s[2])) continue;
			if (Math.hypot(s[0] - g.cx, s[2] - g.cz) >= MOST$1) continue;
			const k = `${s[0]},${s[2]},${s[3]}`;
			if (seen.has(k)) continue;
			seen.add(k);
			out.push(s[0], s[2]);
			radii?.push(Number.isFinite(s[3]) ? Math.max(0, s[3]) : 0);
		}
	}
	return out;
}
/** Whether the baker built this landmark from code. */
const codeBuilt = (g) => !/^hero_/.test(g.id) && !g.list.some((e) => /^(o:)?h:hero_/.test(e.objects?.[0]?.[0] ?? ""));
/** Radius of a landmark that its baked reaches tell. */
function reachRadius(g) {
	const far = g.far;
	if (codeBuilt(g) && far >= LOW && far <= 3465) {
		const r = far < 1288 ? (far - LOW) / MARK : far > 3374 ? (far - HIGH) / MARK : far / 63.7;
		return Math.min(MOST$1, Math.max(0, r));
	}
	return Math.min(MOST$1, Math.max(0, g.reach - BEYOND));
}
/** { shape, r } of a landmark without an outline. `shape` is a convex outline or null. */
function guess(g, L, users) {
	const radii = [], spots = ownSpots(g, L, users, radii);
	let r = 0, top = 0;
	for (let i = 0; i < spots.length; i += 2) {
		const d = Math.hypot(spots[i] - g.cx, spots[i + 1] - g.cz);
		if (d > r) {
			r = d;
			top = i;
		}
	}
	const told = reachRadius(g);
	if (codeBuilt(g)) {
		let far = 0;
		for (let i = 0; i < radii.length; i++) far = Math.max(far, Math.hypot(spots[i * 2] - g.cx, spots[i * 2 + 1] - g.cz) + radii[i] * SPREAD$1);
		return {
			shape: null,
			r: Math.min(MOST$1, Math.max(far, told * ROUND))
		};
	}
	if (!(r > 0)) return {
		shape: null,
		r: told * ROUND
	};
	const out = [g.cx, g.cz];
	for (let k = 0; k < DIRS; k++) {
		const dx = Math.cos(2 * Math.PI * k / DIRS), dz = Math.sin(2 * Math.PI * k / DIRS);
		let best = -1e400, bx = 0, bz = 0;
		for (let i = 0; i < radii.length; i++) {
			const x = spots[i * 2] - g.cx, z = spots[i * 2 + 1] - g.cz, e = radii[i] * SPREAD$1;
			let u = x + dx * e, v = z + dz * e;
			const l = Math.sqrt(u * u + v * v);
			if (l > r) {
				u *= r / l;
				v *= r / l;
			}
			const d = u * dx + v * dz;
			if (d > best) {
				best = d;
				bx = u;
				bz = v;
			}
		}
		out.push(g.cx + bx, g.cz + bz);
	}
	out.push(spots[top], spots[top + 1]);
	return {
		shape: convex(out),
		r
	};
}
/** `h` pushed out by `d` metres. */
function push(h, d) {
	const out = [];
	for (let i = 0; i < h.length; i += 2) for (let k = 0; k < 8; k++) {
		const a = k * Math.PI / 4, e = d / Math.cos(Math.PI / 8);
		out.push(h[i] + Math.cos(a) * e, h[i + 1] + Math.sin(a) * e);
	}
	return convex(out);
}
/**
* `h` widened over what a later bake added. `was` is [radius the reaches told, ...outline of the texture spots] of the
* bake that `h` was made from.
*/
function widen(h, was, g, L, users) {
	if (!was) return h;
	const spots = ownSpots(g, L, users), more = [];
	let before = null;
	for (let i = 0; i < spots.length; i += 2) {
		if (within(h, spots[i], spots[i + 1])) continue;
		before ??= convex(h.concat(was.slice(1)));
		const d = gapTo(before, spots[i], spots[i + 1]);
		if (d > GREW && d <= GROWTH) more.push(spots[i], spots[i + 1]);
	}
	const out = more.length ? convex(h.concat(more)) : h;
	const grew = reachRadius(g) - was[0];
	return grew > GREW && grew <= GROWTH && !more.length ? push(out, grew) : out;
}
// near-walls.js
const LANDMARK$2 = /hero|landmark/;
/** Metres the baked center may move before the outline of a landmark is no longer trusted. */
const MOVED = 3;
const LEVEL = {
	full: 0,
	close: 1,
	near: 2,
	mid: 3,
	middle: 3,
	far: 4,
	distant: 5
};
const square$1 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
/** Metres from (x, z) to a convex outline [x1, z1, x2, z2, ...], 0 inside it. */
function outlineGap(h, x, z) {
	let best = 1e400, pos = false, neg = false;
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
		const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
		const side = dx * pz - dz * px;
		if (side > 0) pos = true;
		else if (side < 0) neg = true;
		const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
		best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
	}
	return pos && neg ? best : 0;
}
/** Metres from (x, z) to the walls of the landmark that cell `c` belongs to, or to the edge of any other cell. */
function wallGap(c, x, z) {
	const w = c.walls, d = square$1(c, x, z);
	if (!w) return d;
	if (w.x === x && w.z === z) return Math.min(d, w.d);
	w.x = x;
	w.z = z;
	w.d = w.hull ? outlineGap(w.hull, x, z) : w.guess ? gapTo(w.guess, x, z) : Math.max(0, Math.hypot(w.cx - x, w.cz - z) - w.r);
	return Math.min(d, w.d);
}
const stemOf$1 = (e) => /^(.+)\.[^.]+$/.exec(String(e.id ?? ""))?.[1] ?? String(e.id ?? "");
const rowOf = (t, id) => t && Object.hasOwn(t, id) ? t[id] : null;
/** The outline baked with the landmark, else the one of the table widened over later growth, else null. */
function outline(g, L, users) {
	const baked = rowOf(L.outlines, g.id), own = outlineOf(baked);
	if (own && (Math.hypot(baked[0] - g.cx, baked[1] - g.cz) <= MOVED || outlineGap(own, g.cx, g.cz) <= MOVED)) return own;
	const row = rowOf(HULLS, g.id);
	if (!row || !(Math.hypot(row[0] - g.cx, row[1] - g.cz) <= MOVED)) return null;
	const h = outlineOf(row);
	return h && widen(h, rowOf(WAS, g.id), g, L, users);
}
/**
* Gives every landmark cell `walls` and `wallsRank`, 0 for the finest level. `cells` are the loader's, in the order
* of the layers. Returns the landmarks: { id, levels: [[cell, ...], ...] } with the finest level first.
*/
function markLandmarkWalls(layers, cells) {
	const out = [];
	let i = 0;
	for (const L of layers ?? []) {
		const groups = /* @__PURE__ */ new Map(), users = /* @__PURE__ */ new Map();
		for (const e of L.cells ?? []) {
			if (!(e.len > 0)) continue;
			const c = cells[i++];
			if (!c || !LANDMARK$2.test(L.name ?? "") || e.id === void 0) continue;
			const id = stemOf$1(e);
			let g = groups.get(id);
			if (!g) groups.set(id, g = {
				id,
				cx: c.x,
				cz: c.z0,
				list: [],
				cells: [],
				tex: /* @__PURE__ */ new Set(),
				reach: 1e400,
				far: 0
			});
			g.list.push(e);
			g.cells.push(c);
			if (e.tier in LEVEL) {
				g.reach = Math.min(g.reach, e.reach ?? 400);
				g.far = Math.max(g.far, e.reach ?? 400);
			}
			for (const t of e.tex ?? []) if (!g.tex.has(t)) {
				g.tex.add(t);
				users.set(t, (users.get(t) ?? 0) + 1);
			}
		}
		for (const g of groups.values()) {
			const hull = outline(g, L, users), guess0 = hull ? null : guess(g, L, users);
			const walls = {
				id: g.id,
				cx: g.cx,
				cz: g.cz,
				hull,
				guess: guess0?.shape ?? null,
				r: guess0?.r ?? 0,
				x: NaN,
				z: NaN,
				d: 0
			};
			const tiers = [...new Set(g.list.map((e) => LEVEL[e.tier]).filter((v) => v !== void 0))].sort((a, b) => a - b);
			const levels = tiers.map(() => []);
			walls.levels = tiers.length;
			g.cells.forEach((c, k) => {
				c.walls = walls;
				c.wallsRank = tiers.indexOf(LEVEL[g.list[k].tier]);
				if (c.wallsRank >= 0) levels[c.wallsRank].push(c);
			});
			out.push({
				id: g.id,
				walls,
				levels
			});
		}
	}
	return out;
}
/** Metres from the walls within which nearby road goes first. */
const STREET$1 = 40;
/** Priority of close buildings, ahead of every read of the governor (-20.02). */
const FIRST$1 = -20.9;
const G$1 = 16, SEEN$1 = 1;
const BUILDINGS$1 = /facade|hero|landmark|bldg|build/;
const HANGS = /furn|sign|prop|detail|dayfront/;
const RANK = {
	full: 0,
	close: 1,
	near: 2,
	mid: 3,
	middle: 3,
	far: 4,
	distant: 5,
	impostor: 6
};
const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs((c.z0 ?? c.z) - z) - c.half, 0));
const isBuilding = (L) => !!L && !HANGS.test(L.name ?? "") && (!!L.bldg || BUILDINGS$1.test(L.name ?? ""));
const keysOf = (e) => [...new Set([...e.objects ?? [], ...e.iobjects ?? []].map(([k]) => String(k).replace(/^o:/, "")))];
/** Boxes [x0, z0, x1, z1, ...] of what a surveyed cell shows. */
function boxesOf(s) {
	const g = s?.g ?? [], out = [];
	for (let o = 0; o < g.length; o += G$1) if (g[o + 12] & SEEN$1) out.push(g[o + 6], g[o + 8], g[o + 9], g[o + 11]);
	return out.length ? out : null;
}
/** Marks the cells of `scene` (boot-pick.js) and returns the buildings they hold. */
function bootWalls(layers, scene) {
	const list = scene.cells.map((c) => ({
		x: c.x,
		z0: c.z,
		half: c.half
	}));
	const marks = markLandmarkWalls(layers, list);
	const by = new Map(list.map((w, i) => [w, scene.cells[i]]));
	const units = [];
	list.forEach((w, i) => {
		if (w.walls) {
			scene.cells[i].walls = w.walls;
			scene.cells[i].wallsRank = w.wallsRank;
		}
	});
	for (const m of marks) {
		const levels = m.levels.map((l) => l.map((w) => by.get(w)));
		if (levels.length) units.push({
			landmark: true,
			cell: levels[0][0],
			levels
		});
	}
	const groups = /* @__PURE__ */ new Map();
	for (const c of scene.cells) {
		if (c.walls || !isBuilding(c.L) || !(c.e?.tier in RANK)) continue;
		const keys = keysOf(c.e);
		if (!keys.length) continue;
		c.wallBoxes = boxesOf(c.s);
		for (const k of keys) {
			const id = `${c.L.name}|${k}`;
			let u = groups.get(id);
			if (!u) groups.set(id, u = /* @__PURE__ */ new Map());
			const r = RANK[c.e.tier];
			if (!u.has(r)) u.set(r, []);
			u.get(r).push(c);
		}
	}
	for (const u of groups.values()) {
		const levels = [...u.keys()].sort((a, b) => a - b).map((r) => u.get(r));
		units.push({
			landmark: false,
			cell: levels[0][0],
			levels
		});
	}
	scene.wallUnits = units;
	return units;
}
/** Metres to the walls of the buildings in cell `c`, or to the edge of any other cell. `c` is a loader or scene cell. */
function bootGap(c, x, z) {
	if (c.walls) return wallGap(c.z0 === void 0 ? {
		x: c.x,
		z0: c.z,
		half: c.half,
		walls: c.walls
	} : c, x, z);
	const b = c.wallBoxes ?? c.sc?.wallBoxes;
	if (!b) return square(c, x, z);
	let d = 1e400;
	for (let i = 0; i < b.length; i += 4) {
		const e = Math.hypot(Math.max(b[i] - x, 0, x - b[i + 2]), Math.max(b[i + 1] - z, 0, z - b[i + 3]));
		if (e < d) d = e;
		if (!d) break;
	}
	return d;
}
/** Whether the baked band of cell `c` can show from (x, z). The renderer measures that band from the center. */
function shows(c, x, z, lod) {
	const g = c.s?.g;
	if (!g?.length) return true;
	for (let o = 0; o < g.length; o += G$1) {
		if (!(g[o + 12] & SEEN$1)) continue;
		const d = Math.hypot(Math.max(g[o] - x, 0, x - g[o + 2]), Math.max(g[o + 1] - z, 0, z - g[o + 3])) * lod;
		if (Math.hypot(Math.max(Math.abs(x - g[o]), Math.abs(x - g[o + 2])), Math.max(Math.abs(z - g[o + 1]), Math.abs(z - g[o + 3]))) * lod >= g[o + 4] && (d < g[o + 5] || !(g[o + 5] > 0))) return true;
	}
	return false;
}
/**
* The cells of the finest level that shows from (x, z) of every building whose walls are within `close` metres.
* Returns Map(cell -> metres to the walls).
*/
function closeWalls(units, x, z, lod = 1, close = 50) {
	const out = /* @__PURE__ */ new Map();
	for (const u of units) {
		const d = Math.min(...u.levels[0].map((c) => bootGap(c, x, z)));
		if (d > close) continue;
		const l = u.levels.find((q) => q.some((c) => shows(c, x, z, lod)));
		if (!l) continue;
		for (const c of l) if (!(out.get(c) <= d)) out.set(c, d);
	}
	return out;
}
/** Priority of a close building cell. */
const closePrio = (d) => -20.599999999999998 + .4 * Math.min(d, 50) / 50;
/** Priority of nearby road, ahead of close buildings, or null. */
function streetPrio(c, x, z) {
	const L = c.L ?? c.sc?.L;
	if (!L || !(L.ground || /road|ground/.test(L.name ?? ""))) return null;
	const d = square(c, x, z);
	return d <= STREET$1 ? FIRST$1 + .2 * d / STREET$1 : null;
}
const SEEN = 1, CASTS = 2, FADES = 4, INF$1 = 1e9;
/** Metres the eye may stray from a planned position. */
const SLACK$3 = 4;
/** Everything this close loads whichever way the view faces. */
const AROUND$1 = 24;
/** Extra angle either side of the view. */
const TURN = .2;
/** Within this distance fine levels are kept whatever the budget. */
const KEEP = 8;
/** Nearer than this a stand-in is at most one level coarser. */
const HOP = 60;
/** Unreplaceable content beyond SCRAP_FROM metres and under SCRAP bytes may wait for the fill. */
const SCRAP_FROM = 120, SCRAP = 6e3;
/** Longest shadow followed from a caster outside the view. */
const SHADE$1 = 160;
const farOf$1 = (v) => v > 0 && v < 1e8 ? v : INF$1;
const gap$4 = (e, x0, y0, z0, x1, y1, z1) => Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(y0 - e.y, 0, e.y - y1), Math.max(z0 - e.z, 0, e.z - z1));
const same = (a, b) => Math.abs(a - b) < .05;
const eyes0 = (view, i) => view.eyes[0]?.[i] ?? 1e400;
function sight$1(view) {
	const lod = view.lod || 1, fade = view.fade ?? .1, fadeAll = !!view.fadeAll;
	const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => {
		const n = Math.hypot(dx, dz) || 1;
		return {
			x,
			y,
			z,
			dx: dx / n,
			dz: dz / n,
			half: half + TURN,
			all: half >= Math.PI
		};
	});
	const s = view.sun ?? [
		0,
		1,
		0
	], sh = Math.hypot(s[0], s[2]);
	const lean = sh > .001 && s[1] > .05 ? sh / s[1] : 0, sx = sh > .001 ? -s[0] / sh : 0, sz = sh > .001 ? -s[2] / sh : 0;
	const faces = (e, x, z, r) => {
		const ox = x - e.x, oz = z - e.z, d = Math.hypot(ox, oz);
		if (e.all || d < r + AROUND$1) return true;
		const c = (ox * e.dx + oz * e.dz) / d;
		return Math.acos(Math.max(-1, Math.min(1, c))) < e.half + Math.asin(Math.min(1, (r + SLACK$3) / d));
	};
	/** Distance range from eye e to the rectangle of group points. */
	const span = (e, x0, z0, x1, z1) => {
		const nx = Math.max(x0 - e.x, 0, e.x - x1), nz = Math.max(z0 - e.z, 0, e.z - z1);
		const fx = Math.max(Math.abs(e.x - x0), Math.abs(e.x - x1)), fz = Math.max(Math.abs(e.z - z0), Math.abs(e.z - z1));
		return [Math.hypot(nx, nz) * lod, Math.hypot(fx, fz) * lod];
	};
	const inBand = (lo, hi, near, far, flags) => {
		const w = fadeAll || flags & FADES ? fade : 0;
		return hi + SLACK$3 >= near * (1 - w) && lo - SLACK$3 < far * (1 + w);
	};
	return {
		eyes,
		span,
		inBand,
		/** 2 seen, 1 only its shadow may be seen, 0 neither. */
		sees(e, x0, y0, z0, x1, y1, z1, flags) {
			const x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2;
			if (flags & SEEN && faces(e, x, z, r)) return 2;
			if (!(flags & CASTS) || !lean) return 0;
			const len = Math.min(SHADE$1, Math.max(2, y1 - y0) * lean);
			for (let t = 0; t <= len + 1e-6; t += Math.max(8, len / 6)) if (faces(e, x + sx * t, z + sz * t, r)) return 1;
			return 0;
		}
	};
}
/**
* scene: { cells: [{ len, x, z, half, reach, s }], models: [{ levels: [{ len, near, far, s }] }], base: per cell }
* Each cell.s is a survey entry; cell.modelBase indexes scene.models.
* Returns { cells: Map(cell -> { models: Set, stand: [] }), levels: Map(model -> Set(level)), stands, bytes }.
*/
function pick(scene, view) {
	const V = sight$1(view), budget = view.budget ?? 15e6, margin = view.margin ?? 16;
	const live = [], byId = /* @__PURE__ */ new Map();
	const near = (c) => V.eyes.some((e) => Math.hypot(Math.max(Math.abs(e.x - c.x) - c.half, 0), Math.max(Math.abs(e.z - c.z) - c.half, 0)) < c.reach + margin);
	for (const c of scene.cells) {
		for (let o = 0; c.s && o < c.s.g.length; o += 16) if (c.s.g[o + 14] >= 0) byId.set(c.s.g[o + 14], {
			c,
			o
		});
		if (near(c)) live.push(c);
	}
	const want = /* @__PURE__ */ new Set(), opts = /* @__PURE__ */ new Map();
	const need = (c) => want.add(c);
	const at = view.close ?? view.near ?? [eyes0(view, 0), eyes0(view, 2)];
	const close = closeWalls(scene.wallUnits ?? [], at[0], at[1], view.lod > 1 ? view.lod : view.closeLod || 1);
	for (const c of close.keys()) need(c);
	for (const c of live) {
		if (!c.s) {
			need(c);
			continue;
		}
		if (close.has(c)) continue;
		const g = c.s.g;
		let scrap = 0;
		if (c.s.i) {
			if (c.len < 2e5 || !g.length) need(c);
		}
		for (let o = 0; o < g.length; o += 16) {
			let how = 0, d = 1e400;
			const far = farOf$1(g[o + 5]);
			for (const e of V.eyes) {
				const [lo, hi] = V.span(e, g[o], g[o + 1], g[o + 2], g[o + 3]);
				if (!V.inBand(lo, hi, g[o + 4], far, g[o + 12])) continue;
				const h = V.sees(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11], g[o + 12]);
				if (h) {
					how = Math.max(how, h);
					d = Math.min(d, gap$4(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11]));
				}
			}
			if (!how) continue;
			const edge = d;
			if (g[o + 15] >= 0 && byId.has(g[o + 15]) && edge > KEEP) {
				let q = opts.get(c);
				if (!q) opts.set(c, q = {
					c,
					cost: c.len,
					d: 1e400,
					groups: []
				});
				q.d = Math.min(q.d, how === 2 ? edge : edge + 400);
				q.groups.push(o);
			} else if (view.walls && edge < 600 && wallShift(c.L?.name, c.e?.tier) < -.25) need(c);
			else if (edge > SCRAP_FROM) scrap += g[o + 13];
			else need(c);
		}
		if (scrap > 0 && (scrap > SCRAP || scrap > c.len * .05)) need(c);
	}
	const chains = [];
	const open = new Set(live);
	for (const list of spotsFor(scene.cells, open)) {
		const steps = [];
		for (let j = 0; j < list.length; j += 2) {
			const c = list[j], i = list[j + 1], a = c.s.i;
			const m = scene.models[c.modelBase + a[i]];
			if (!m || a[i] >= c.nModel) continue;
			m.levels.forEach((l, k) => {
				const n0 = Math.max(a[i + 5], l.near), f0 = Math.min(farOf$1(a[i + 6]), farOf$1(l.far));
				if (f0 > n0) steps.push({
					c,
					m,
					k,
					l,
					near: n0,
					far: f0,
					i,
					seen: (l.s?.[6] ?? 3) & SEEN
				});
			});
		}
		if (steps.length > 1) {
			steps.sort((p, q) => p.near - q.near);
			for (const st of steps) {
				if (st.far >= INF$1) continue;
				let next = null, n = 0, twins = 0;
				for (const q of steps) {
					if (q.seen !== st.seen) continue;
					if (q !== st && same(q.near, st.far)) {
						next = q;
						n++;
					}
					if (same(q.far, st.far)) twins++;
				}
				if (n === 1 && twins === 1 && next.l.len < st.l.len * .7 && st.l.s && next.l.s) st.next = next;
			}
		}
		chains.push({ steps });
	}
	const lv = /* @__PURE__ */ new Map();
	for (const ch of chains) for (const st of ch.steps) {
		if (!open.has(st.c)) continue;
		const a = st.c.s.i, i = st.i, b = st.l.s ?? [
			-5,
			0,
			-5,
			5,
			10,
			5,
			3
		], s = a[i + 4];
		const r = Math.max(Math.abs(b[0]), Math.abs(b[2]), Math.abs(b[3]), Math.abs(b[5])) * s;
		let how = 0, d = 1e400;
		for (const e of V.eyes) {
			const q = Math.hypot(a[i + 1] - e.x, a[i + 3] - e.z) * (view.lod || 1);
			if (!V.inBand(q, q, st.near, st.far, b[6])) continue;
			const box = [
				a[i + 1] - r,
				a[i + 2] + b[1] * s,
				a[i + 3] - r,
				a[i + 1] + r,
				a[i + 2] + b[4] * s,
				a[i + 3] + r
			];
			const h = V.sees(e, ...box, b[6]);
			if (h) {
				how = Math.max(how, h);
				d = Math.min(d, Math.max(q * .5, gap$4(e, ...box)));
			}
		}
		if (!how) continue;
		let u = lv.get(st.l);
		if (!u) lv.set(st.l, u = {
			st,
			cost: st.l.len,
			d: 1e400,
			must: false,
			uses: []
		});
		u.uses.push({
			ch,
			st
		});
		u.d = Math.min(u.d, how === 2 ? d : d + 400);
		if (!st.next || d < KEEP || (st.l.raw ?? st.l.len * 2) < 5e4) u.must = true;
	}
	let bytes = 0;
	const taken = /* @__PURE__ */ new Set();
	const take = (u) => {
		if (!taken.has(u)) {
			taken.add(u);
			bytes += u.cost;
		}
	};
	for (const c of want) bytes += c.len;
	for (const u of lv.values()) if (u.must) take(u);
	const all = [...[...opts.values()].filter((q) => !want.has(q.c)), ...[...lv.values()].filter((u) => !u.must)];
	const had = view.had, cap = bytes + (view.total ? Math.max(Math.min(budget, 4e6), Math.min(budget, view.total - bytes)) : budget);
	for (const q of all) if (had && (q.c ? had.cells.has(q.c.key) : had.levels.has(q.st.l.key))) take(q);
	const rank = (q) => (q.d + 10) * Math.sqrt(q.cost / 1e5 + 1) * (view.walls && q.c ? 1 + wallShift(q.c.L?.name, q.c.e?.tier) : 1);
	all.sort((p, q) => rank(p) - rank(q));
	for (const q of all) if (!taken.has(q) && bytes + q.cost <= cap) take(q);
	const cells = /* @__PURE__ */ new Map(), levels = /* @__PURE__ */ new Map(), stands = [];
	const cellOf = (c) => cells.get(c) ?? cells.set(c, { models: /* @__PURE__ */ new Set() }).get(c);
	const useLevel = (c, m, k) => {
		cellOf(c).models.add(m);
		(levels.get(m) ?? levels.set(m, /* @__PURE__ */ new Set()).get(m)).add(k);
	};
	for (const c of want) cellOf(c);
	for (const q of opts.values()) {
		if (want.has(q.c) || taken.has(q)) {
			cellOf(q.c);
			continue;
		}
		for (const o of q.groups) {
			const g = q.c.s.g;
			let id = g[o + 15], n = byId.get(id);
			for (let hop = 0; hop < 1 && q.d > HOP; hop++) {
				const h = opts.get(n.c), more = n.c.s.g[n.o + 15];
				if (!h || taken.has(h) || want.has(n.c) || !byId.has(more)) break;
				id = more;
				n = byId.get(more);
			}
			cellOf(n.c);
			stands.push({
				kind: "group",
				fine: q.c,
				coarse: n.c,
				id,
				seen: !!(g[o + 12] & SEEN),
				near: g[o + 4]
			});
		}
	}
	const extra = /* @__PURE__ */ new Set();
	for (const u of lv.values()) {
		if (taken.has(u)) {
			for (const { ch, st } of u.uses) useLevel(st.c, st.m, st.k);
			continue;
		}
		for (const { ch, st } of u.uses) {
			let n = st.next;
			const held = (l) => taken.has(lv.get(l));
			if (!held(n.l) && n.next && u.d > HOP && n.l.len > 1e5 && !extra.has(n.l)) n = n.next;
			if (!held(n.l) && !extra.has(n.l)) {
				extra.add(n.l);
				bytes += n.l.len;
			}
			useLevel(st.c, n.m, n.k);
			stands.push({
				kind: "inst",
				c: st.c,
				i: st.i / 7,
				fine: st,
				coarse: n
			});
		}
	}
	return {
		cells,
		levels,
		stands: stands.filter((t) => t.kind !== "group" || !cells.has(t.fine)),
		bytes,
		close
	};
}
/** Keys under which the survey may hold a coarse copy of texture entry `e`. */
function texKeys(K, L, e) {
	const keys = [];
	if (Array.isArray(e.lib) && (e.src === void 0 || e.src[0] === "/")) keys.push(`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`);
	if (e.src !== void 0 || !keys.length) keys.push(K.of(L, e).key);
	return keys;
}
function coarseOf(index, K, L, e) {
	for (const k of texKeys(K, L, e)) if (index.tex[k]) return index.tex[k];
	return null;
}
/** Key of a range in the survey: its file relative to the data root. */
function keyer(base, moved) {
	const root = decodeURI(new URL(base).pathname);
	const rel = (url) => {
		const p = decodeURI(new URL(url).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const S = globalThis.__shipped;
	/** Where a range is stored. Shipped scenery moves ranges; their keys stay. */
	const place = (url, off, len) => {
		const q = S?.place(url, off, len);
		return q ? {
			url: q[0],
			off: q[1]
		} : {
			url,
			off
		};
	};
	return {
		rel,
		at: place,
		key(url, off, len) {
			const q = S?.origin(url, off);
			return q ? `${rel(new URL(q[0], S.table.root).href)}:${q[1]}:${len}` : `${rel(url)}:${off}:${len}`;
		},
		of(L, e) {
			const src = e.src ?? L.pack ?? "pack.bin", at = moved && src[0] === "/" ? moved.at[`${src}:${e.off ?? 0}:${e.len ?? -1}`] : void 0;
			const url = at === void 0 ? new URL(src, L.dir).href : moved.url, off = at ?? e.off ?? 0, key = `${rel(url)}:${off}:${e.len}`;
			if (!S) return {
				url,
				off,
				key
			};
			if (Array.isArray(e.lib) && typeof e.lib[0] === "string" && e.lib[0]) {
				const q = S.lib(e.lib[0], e.lib[1] ?? 0, e.len);
				return {
					url: q[0],
					off: q[1],
					key
				};
			}
			return {
				...place(url, off, e.len),
				key
			};
		}
	};
}
/** The scene `pick` reads, from layer descriptions. */
function sceneOf(layers, index, K) {
	open(index);
	const cells = [], models = [];
	for (const L of layers) {
		const modelBase = models.length, nModel = L.models?.length ?? 0;
		for (const m of L.models ?? []) models.push({
			L,
			levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => {
				const k = K.of(L, l);
				return {
					...k,
					len: l.len,
					raw: l.raw,
					near: l.near ?? 0,
					far: l.far ?? 1e9,
					s: index.levels[k.key]
				};
			})
		});
		for (const c of L.cells ?? []) if (c.len > 0) {
			const k = K.of(L, c);
			cells.push({
				...k,
				L,
				e: c,
				len: c.len,
				x: c.x,
				z: c.cz ?? c.z,
				half: (c.size ?? 128) / 2,
				reach: c.reach ?? 400,
				modelBase,
				nModel,
				s: index.cells[k.key]
			});
		}
	}
	const scene = {
		cells,
		models
	};
	bootWalls(layers, scene);
	return scene;
}
Object.freeze([]);
/** What the planner was told, kept for every guard made later. */
const heard = {
	led: false,
	chose: -1,
	worker: false,
	init: false,
	staged: false,
	scaled: false,
	released: false,
	booting: true,
	playing: false,
	x: 0,
	z: 0,
	t: -1,
	vx: 0,
	vz: 0
};
function moved(x, z, t, jump) {
	const dt = t - heard.t, d = Math.hypot(x - heard.x, z - heard.z);
	if (jump || heard.t < 0 || d > 60) heard.vx = heard.vz = 0;
	else if (dt > .01) {
		const k = 1 - Math.exp(-dt / .4);
		heard.vx += ((x - heard.x) / dt - heard.vx) * k;
		heard.vz += ((z - heard.z) / dt - heard.vz) * k;
	}
	heard.x = x;
	heard.z = z;
	heard.t = t;
}
function hear(m) {
	if (!m || typeof m !== "object") return;
	if (m.op === "init") Object.assign(heard, {
		init: true,
		staged: !!m.cfg?.opening && !m.cfg.opening.only,
		scaled: !!m.cfg?.preset,
		released: false,
		booting: true,
		playing: false,
		x: m.x,
		z: m.z,
		t: m.t ?? 0,
		vx: 0,
		vz: 0
	});
	else if (m.op === "boot-release") {
		heard.released = true;
		if (!heard.booting) heard.playing = true;
	} else if (m.op === "boot") {
		heard.booting = !!m.on;
		heard.playing = !heard.booting && (heard.released || !heard.staged);
	} else if (m.op === "eye") {
		moved(m.x, m.z, m.t, m.jump || m.hop);
		if (!heard.playing) return;
	} else return;
}
/** The planner's messages are read before it acts on them, so that a plan sees the new place. */
function listen() {
	if (typeof globalThis.addEventListener !== "function" || typeof globalThis.document !== "undefined") return;
	globalThis.addEventListener("message", (e) => {
		if (e.data?.op === "init" && e.data.cfg) heard.worker = true;
		if (heard.worker) hear(e.data);
	});
}
listen();
// boot-read.js
/** Requests in the last minute between which this reader trades bytes and waiting for fewer requests. */
const K = 1024;
/** Spans planned ahead. A few megabytes of bridged gaps buy back many requests, and most of what is bridged
* for the opening view is read by the fill anyway. */
const HOLD = {
	gap: 256 * K,
	most: 8e6,
	span: 6 << 20
};
/** The same over a scenery laid out by need, where gaps hold mostly what the fill reads next. */
const HOLD_LAID = {
	gap: 768 * K,
	most: 8e6,
	span: 8 << 20,
	credit: .8,
	early: 12e6,
	reach: 2 << 20
};
const order = (p, q) => p.f < q.f ? -1 : p.f > q.f ? 1 : p.off - q.off;
/**
* Groups ranges into spans. `list`: [{ f, off, len, rank }]. The narrowest gaps are bridged first, each up to
* `gap` and all together up to `most` bytes.
* `later`: ranges that will be read after these. Their bytes inside a gap cost only `1 - credit` of their size,
* and at most `early` of them are taken ahead of time.
* Entries marked `maybe` join a span beside real reads but never make one of their own.
*/
function spansOf(list, { gap, most = 1e400, least = 16 * K, span = 6 << 20, later = null, credit = .8, early = 1e400, reach = gap }) {
	const a = list.slice().sort(order);
	if (later || a.some((e) => e.maybe)) return spansAhead(a, {
		gap,
		most,
		least,
		span,
		later: later ?? [],
		credit,
		early,
		reach
	});
	let cut = gap;
	if (most < 1e400) {
		const gaps = [];
		let hi = 0;
		for (let i = 0; i < a.length; i++) if (i && a[i].f === a[i - 1].f) {
			const g = a[i].off - hi;
			if (g > least && g <= gap) gaps.push(g);
			hi = Math.max(hi, a[i].off + a[i].len);
		} else hi = a[i].off + a[i].len;
		gaps.sort((p, q) => p - q);
		cut = least;
		let spent = 0;
		for (const g of gaps) {
			if ((spent += g) > most) break;
			cut = g;
		}
	}
	const out = [];
	let s = null;
	for (const e of a) {
		if (!s || s.f !== e.f || e.off - s.hi > cut || e.off + e.len - s.lo > span && e.off >= s.hi) out.push(s = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			rank: e.rank ?? 0,
			list: []
		});
		s.hi = Math.max(s.hi, e.off + e.len);
		s.rank = Math.min(s.rank, e.rank ?? 0);
		s.list.push(e);
	}
	return out;
}
function spansAhead(a, { gap, most, least, span, later, credit, early, reach }) {
	const L = later.slice().sort(order);
	let li = 0;
	/** Bytes of later ranges inside [lo, hi). Called in ascending order. */
	const inside = (f, lo, hi) => {
		while (li < L.length && (L[li].f < f || L[li].f === f && L[li].off < lo)) li++;
		let n = 0, end = lo;
		for (; li < L.length && L[li].f === f && L[li].off < hi; li++) {
			const e = L[li], to = Math.min(hi, e.off + e.len);
			if (to > end) {
				n += to - Math.max(end, e.off);
				end = to;
			}
		}
		return n;
	};
	const segs = [];
	let s = null;
	for (const e of a) {
		if (s && s.f === e.f && e.off <= s.hi) {
			s.hi = Math.max(s.hi, e.off + e.len);
			s.list.push(e);
			if (!e.maybe) s.real = true;
			continue;
		}
		const n = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			list: [e],
			real: !e.maybe,
			cost: 1e400,
			free: 0,
			join: false
		};
		if (s && s.f === e.f) {
			const g = e.off - s.hi;
			n.free = L.length && g <= reach ? inside(e.f, s.hi, e.off) : 0;
			n.cost = g - n.free * credit;
		}
		segs.push(s = n);
	}
	let spent = 0, ahead = 0;
	for (const n of segs.filter((q) => q.cost <= gap).sort((p, q) => p.cost - q.cost)) {
		if (n.cost > least && spent + n.cost > most) continue;
		if (n.free && ahead + n.free > early && n.cost + n.free * credit > least) continue;
		spent += n.cost;
		ahead += n.free;
		n.join = true;
	}
	const out = [];
	for (let i = 0; i < segs.length;) {
		let j = i + 1;
		while (j < segs.length && segs[j].join) j++;
		let first = i, last = j - 1;
		while (first <= last && !segs[first].real) first++;
		while (last >= first && !segs[last].real) last--;
		if (first <= last) {
			const lo = segs[first].lo, hi = segs[last].hi;
			while (first > i && lo - segs[first - 1].lo <= reach) first--;
			while (last < j - 1 && segs[last + 1].hi - hi <= reach) last++;
			let g = null;
			for (let k = first; k <= last; k++) {
				const q = segs[k];
				if (!g || q.hi - g.lo > span) out.push(g = {
					f: q.f,
					lo: q.lo,
					hi: q.hi,
					rank: 1e400,
					list: [],
					real: false
				});
				g.hi = q.hi;
				if (q.real) g.real = true;
				for (const e of q.list) {
					g.list.push(e);
					if (!e.maybe) g.rank = Math.min(g.rank, e.rank ?? 0);
				}
			}
		}
		i = j;
	}
	return out.filter((g) => g.real);
}
async function fetchSpan(url, lo, hi, count) {
	for (let i = 0;; i++) {
		let pause = 200 * (i + 1);
		try {
			count?.();
			const r = await fetch(url, { headers: { range: `bytes=${lo}-${hi - 1}` } });
			if (r.status === 429) pause = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3) * (i + 1));
			if (!r.ok) {
				const e = /* @__PURE__ */ new Error(`${url}: ${r.status}`);
				e.final = r.status < 500 && r.status !== 429;
				e.busy = r.status === 429;
				throw e;
			}
			const b = await r.arrayBuffer();
			if (r.status === 200) return b.slice(lo, hi);
			if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
			return b;
		} catch (e) {
			if (e.final || i >= (e.busy ? 4 : 2)) throw e;
			await new Promise((ok) => setTimeout(ok, pause));
		}
	}
}
// boot-layout.js
/**
* T: { file, at: { file: [off, len, to, ...] }, lib: { key: to }, bootParts?: [[file, start], ...] }.
* With parts, `to` counts through all of them as if they were one file.
*/
function layoutOf(T, base) {
	if (!T) return null;
	const root = decodeURI(new URL(base).pathname), url = new URL(T.file, base).href, maps = /* @__PURE__ */ new Map();
	const parts = (T.bootParts ?? [[T.file, 0]]).map(([f, start]) => [new URL(f, base).href, start]);
	const rel = (u) => {
		const p = decodeURI(new URL(u).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const map = (name) => {
		let m = maps.get(name);
		if (m === void 0) {
			const a = T.at[name];
			m = a ? /* @__PURE__ */ new Map() : null;
			if (a) for (let i = 0; i < a.length; i += 3) m.set(`${a[i]}:${a[i + 1]}`, a[i + 2]);
			maps.set(name, m);
		}
		return m;
	};
	const names = /* @__PURE__ */ new Map();
	return {
		url,
		/** The file and offset behind `to`. */
		place(to) {
			let i = parts.length - 1;
			while (i > 0 && parts[i][1] > to) i--;
			return {
				url: parts[i][0],
				off: to - parts[i][1]
			};
		},
		/** New offset of a range, or undefined. */
		find(u, off, len) {
			let m = names.get(u);
			if (m === void 0) names.set(u, m = map(rel(u)));
			return m?.get(`${off}:${len}`);
		},
		/** The same for a texture entry, which may be named by its library key. */
		tex(e) {
			return Array.isArray(e?.lib) && (e.src === void 0 || e.src[0] === "/") ? T.lib[`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`] : void 0;
		}
	};
}
/** Resolves ranges for the worker that fetches ahead. Without a table the keyer `K` has already placed them. */
function resolver(K, base, T) {
	const Y = layoutOf(T, base);
	const to = (url, off, len, e) => {
		const o = Y ? (e && Y.tex(e)) ?? Y.find(url, off, len) : void 0;
		return o === void 0 ? {
			url,
			off,
			len
		} : {
			...Y.place(o),
			len
		};
	};
	return {
		low: (r) => ({
			...Y.place(r[0]),
			len: r[1]
		}),
		piece: (p) => to(p.url, p.off, p.len),
		tex(L, e) {
			const q = K.of(L, e);
			return to(q.url, q.off, e.len, e);
		},
		/** Whether a texture named only by its library key has a copy here. */
		has: (e) => !!Y && Y.tex(e) !== void 0
	};
}
// ultra/r-mat-over.js
const PIECE = [
	"off",
	"len",
	"raw",
	"z",
	"tris",
	"verts",
	"clusters",
	"insts",
	"objects",
	"iobjects"
];
const SLOTS = [
	"color",
	"normal",
	"orm",
	"emissive"
];
/** dir: folder of the overlay relative to the data root, ending in '/'. Returns the number of materials changed. */
function applyOverlay(app, over, dir) {
	let changed = 0;
	for (const name of over.baked ?? []) if ((app.layers ?? []).some((l) => l.name === name)) changed++;
	for (const [name, O] of Object.entries(over.layers ?? {})) {
		const L = (app.layers ?? []).find((l) => l.name === name);
		if (!L) continue;
		const at = (src) => "../" + dir + src;
		const was = L.rmat ??= {
			count: L.materials.length,
			texCount: L.textures.length
		};
		if (O.count != null && O.count !== was.count || O.texCount != null && O.texCount !== was.texCount) {
			console.warn(`r-mat: overlay in ${dir} was made for another ${name}; skipped`);
			continue;
		}
		const shift = L.textures.length - was.texCount, tex = (t) => t >= was.texCount ? t + shift : t;
		for (const [k, t] of Object.entries(O.textures ?? {})) {
			const was = L.textures[tex(+k)];
			L.textures[tex(+k)] = {
				...was?.where && { where: was.where },
				...t,
				src: t.lib && !t.src ? void 0 : at(t.src)
			};
		}
		for (const [k, m] of Object.entries(O.materials ?? {})) {
			const now = {
				...L.materials[+k],
				...m
			};
			if (m.tex) {
				now.tex = {};
				for (const s of SLOTS) if (m.tex[s] != null && m.tex[s] >= 0) now.tex[s] = tex(m.tex[s]);
			}
			L.materials[+k] = now;
			changed++;
		}
		const piece = (p, e) => {
			if (!p) return;
			for (const k of PIECE) if (e[k] !== void 0) p[k] = e[k];
			p.src = at(e.src);
			if (L.codec || p.codec || e.codec) p.codec = e.codec ?? null;
		};
		for (const [k, e] of Object.entries(O.cells ?? {})) piece(L.cells[+k], e);
		for (const [k, e] of Object.entries(O.levels ?? {})) {
			const [a, b] = k.split(".").map(Number);
			piece(L.models[a]?.levels[b], e);
		}
		if (L.over) Object.assign(L, L.over);
	}
	return changed;
}
const BUILDINGS = /facade|hero|landmark/;
const LEVELS = /* @__PURE__ */ new Set([
	"full",
	"close",
	"near",
	"mid",
	"far"
]);
const COARSE = /far|mid|distant|impostor/;
/** Order in which the neighbourhood loads: roads, coarse levels, walls, trees, props and signs. Walls come before what hangs on them. */
function rankOf(c) {
	const L = c.sc?.L?.name ?? "", tier = c.sc?.e?.tier ?? "", hangs = /furn|sign|prop|detail|dayfront/.test(L);
	if (/road|ground/.test(L)) return 0;
	if (COARSE.test(tier)) return hangs ? 1.5 : 1;
	if (BUILDINGS.test(L) && !hangs) return 2;
	if (/tree/.test(L)) return 2.5;
	return hangs ? 3 : 4;
}
/** Cell -> the cells of the same level of its buildings, itself included. */
function levelsOf(cells) {
	const groups = /* @__PURE__ */ new Map(), of = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const L = c.sc?.L?.name, e = c.sc?.e;
		if (!L || !e || !BUILDINGS.test(L) || !LEVELS.has(e.tier)) continue;
		const keys = [];
		for (const [k] of [...e.objects ?? [], ...e.iobjects ?? []]) {
			const key = `${L}|${String(k).replace(/^o:/, "")}|${e.id ?? e.tier}`;
			keys.push(key);
			const g = groups.get(key);
			if (g) g.push(c);
			else groups.set(key, [c]);
		}
		of.set(c, keys);
	}
	return (c) => {
		const keys = of.get(c);
		if (!keys) return null;
		const out = /* @__PURE__ */ new Set([c]);
		for (const k of keys) for (const o of groups.get(k)) out.add(o);
		return out;
	};
}
/** Opening cameras further off than this are not followed. */
const FURTHEST = 160;
/** Share by which cross-fades widen a band, with some room. */
const FADE = .1;
/** Floats per instance of the survey (boot-pick.js). */
const I = 7;
/** Most bytes fetched ahead for the neighbourhood, and the rank its reads start from behind the opening set's. */
const MOST = 64e6, AFTER = 10;
const INF = 1e9;
const farOf = (v) => v > 0 && v < 1e8 ? v : INF;
const gap = (cx, cz, half, x, z) => Math.hypot(Math.max(Math.abs(cx - x) - half, 0), Math.max(Math.abs(cz - z) - half, 0));
/** Order of a cell: its layer's rank in mqnear.js, then distance. Levels loaded ahead come last. */
const orderOf = (c, d, ahead, close = false) => close ? 20 + d : ahead ? 600 + Math.min(d, 400) : rankOf(c) * 100 + Math.min(1, d / 250) * 99;
const wall = (c, x, z) => bootGap(c.sc ?? c, x, z);
/** Where the camera may be: around (x, z) and on the way there from each of `eyes`. */
function sight(x, z, eyes = [], lod = 1, fade = 0) {
	const ways = [];
	for (const e of eyes) {
		const dx = e[0] - x, dz = e[2] - z, d = Math.hypot(dx, dz);
		if (d > 1 && d <= FURTHEST) ways.push([
			dx,
			dz,
			d * d
		]);
	}
	const k = lod > 0 ? lod : 1, w = Math.max(FADE, fade || 0);
	return (px, pz, out) => {
		const ox = px - x, oz = pz - z, d = Math.hypot(ox, oz);
		let lo = d, hi = d;
		for (const [dx, dz, n] of ways) {
			const t = Math.min(1, Math.max(0, (ox * dx + oz * dz) / n));
			lo = Math.min(lo, Math.hypot(ox - dx * t, oz - dz * t));
			hi = Math.max(hi, Math.hypot(ox - dx, oz - dz));
		}
		out[0] = Math.max(0, lo - 50) * k / (1 + w);
		out[1] = (hi + 50) * k / (1 - w);
		return d;
	};
}
/**
* Levels of each model that can show. `each(f)` calls f(model, x, z, near, far) for every instance. Every model
* met keeps the level nearest to showing. Returns Map(model -> Set of level indices).
*/
function showing(S, each, into = /* @__PURE__ */ new Map()) {
	const s = [0, 0];
	each((m, x, z, near, far) => {
		const L = m.levels;
		let ks = into.get(m);
		if (!ks) into.set(m, ks = /* @__PURE__ */ new Set());
		if (L.length < 2) {
			if (L.length) ks.add(0);
			return;
		}
		S(x, z, s);
		let best = 0, off = 1e400;
		for (let k = 0; k < L.length; k++) {
			const a = Math.max(near || 0, L[k].near || 0), b = Math.min(farOf(far), farOf(L[k].far));
			if (!(b > a)) continue;
			const o = s[1] < a ? a - s[1] : s[0] >= b ? s[0] - b + .001 : 0;
			if (!o) ks.add(k);
			if (o < off) {
				off = o;
				best = k;
			}
		}
		ks.add(best);
	});
	return into;
}
/** Calls f for each surveyed instance of scene cell `c`. */
function surveyed(scene, c, f) {
	const a = c.s?.i;
	if (a) {
		for (let i = 0; i < a.length; i += I) if (a[i] < c.nModel) {
			const m = scene.models[c.modelBase + a[i]];
			if (m) f(m, a[i + 1], a[i + 3], a[i + 5], a[i + 6]);
		}
	}
}
/** The cells mqnear.js completes around (x, z), in order: [{ c, order, whole }]. `whole` marks building levels. */
function around(cells, x, z, levels, due, close = null) {
	const set = /* @__PURE__ */ new Set(), d = (c) => wall(c, x, z), edge = (c) => gap(c.x, c.z0 ?? c.z, c.half, x, z);
	for (const c of cells) {
		if (edge(c) > 250) continue;
		set.add(c);
		const same = levels(c);
		if (same) {
			for (const o of same) if (edge(o) <= 290) set.add(o);
		}
	}
	if (close) for (const c of close.keys()) set.add(c);
	const out = [];
	for (const c of set) {
		const whole = !!levels(c), now = due(c, edge(c));
		if (close?.has(c)) {
			out.push({
				c,
				whole,
				order: orderOf(c, close.get(c), false, true)
			});
			continue;
		}
		if (now && close?.size && streetPrio(c.sc ?? c, x, z) !== null) {
			out.push({
				c,
				whole,
				order: edge(c) * .5
			});
			continue;
		}
		if (now || whole) out.push({
			c,
			whole,
			order: orderOf(c, d(c), !now)
		});
	}
	return out.sort((a, b) => a.order - b.order);
}
/**
* Reads the neighbourhood around `at` ([x, z, lod?]) will make, in the order it loads: [{ f, off, len, rank }].
* `piece(p)` gives { url, off }; `tex(L, i, add)` calls add(url, off, len) for what texture i is read from.
*/
function readsAround(scene, view, at, piece, tex) {
	const [x, z, lod = view.lod] = at, S = sight(x, z, view.eyes, lod, view.fade), margin = view.margin ?? 16;
	const list = /* @__PURE__ */ new Map();
	let rank = 0;
	const add = (f, off, len) => {
		const k = `${f}:${off}`;
		if (len > 0 && !list.has(k)) list.set(k, {
			f,
			off,
			len,
			rank
		});
	};
	const mats = (L, m) => {
		for (const i of m ?? []) {
			const t = L.materials[i]?.tex;
			if (t) for (const k in t) tex(L, t[k], add);
		}
	};
	const put = (p) => {
		const q = piece(p);
		add(q.url, q.off, p.len);
	};
	const found = closeWalls(scene.wallUnits ?? [], x, z, lod);
	const near = scene.cells.filter((c) => found.has(c) || gap(c.x, c.z, c.half, x, z) <= 290).map((c) => ({
		x: c.x,
		z: c.z,
		half: c.half,
		sc: c
	}));
	const close = new Map(near.filter((c) => found.has(c.sc)).map((c) => [c, found.get(c.sc)]));
	const base = lod > 1 ? lod : 1;
	for (const { c: { sc: c }, whole, order } of around(near, x, z, levelsOf(near), (o, d) => d < o.sc.reach / base + margin + (base > 1 ? 16 : 0), close)) {
		rank = order;
		put(c);
		mats(c.L, c.s?.m);
		for (const i of c.e?.tex ?? []) tex(c.L, i, add);
		const ks = showing(S, (f) => surveyed(scene, c, f));
		for (const [m, set] of ks) m.levels.forEach((l, k) => {
			if (whole || set.has(k)) {
				put(l);
				mats(m.L, l.s?.[8]);
			}
		});
	}
	let total = 0;
	return [...list.values()].filter((e) => (total += e.len) <= MOST);
}
/**
* Spans for the opening set `first` and the neighbourhood `more` together, so that gaps bridged between the
* opening set's reads carry the neighbourhood's. Spans holding any of the opening set go first.
*/
function spansWith(first, more, spansOf, how) {
	const had = new Set(first.map((e) => `${e.f}:${e.off}`));
	const rest = more.filter((e) => !had.has(`${e.f}:${e.off}`)).map((e) => ({
		...e,
		rank: AFTER + e.rank
	}));
	return spansOf(first.concat(rest), how).sort((a, b) => a.rank - b.rank);
}
// boot-ahead.js
const READS = 6;
let port, queue = [], busy = 0, stopped = false, ready = false, fetched = 0, requests = 0;
const byId = /* @__PURE__ */ new Map();
function end() {
	port.postMessage({ end: true });
	close();
}
function pump() {
	while (busy < READS && queue.length) {
		const g = queue.shift();
		byId.delete(g.id);
		busy++;
		fetchSpan(g.f, g.lo, g.hi, () => requests++).then((b) => {
			fetched += b.byteLength;
			port.postMessage({
				id: g.id,
				buf: b
			}, [b]);
		}).catch(() => port.postMessage({ drop: [g.id] })).finally(() => {
			busy--;
			port.postMessage({
				fetched,
				requests
			});
			pump();
			if (stopped && !busy && !queue.length) end();
		});
	}
}
/** What the fill will read around the view once the opening set is in. */
function rest(scene, view, A) {
	const out = [], had = /* @__PURE__ */ new Set(), models = /* @__PURE__ */ new Set(), [x, , z] = view.eyes[0];
	const order = scene.cells.map((c) => [bootGap(c, x, z), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
	const add = ({ url, off, len }) => {
		const k = `${url}:${off}`;
		if (len > 0 && !had.has(k)) {
			had.add(k);
			out.push({
				f: url,
				off,
				len
			});
		}
	};
	const tex = (L, i) => {
		const e = L.textures?.[i];
		if (e?.len > 0) add(A.tex(L, e));
	};
	const mats = (L, m) => {
		for (const i of m ?? []) {
			const t = L.materials[i]?.tex;
			if (t) for (const k in t) tex(L, t[k]);
		}
	};
	for (const c of order) {
		if (Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z) - c.half, 0)) >= c.reach + (view.margin ?? 16)) continue;
		add(A.piece(c));
		for (const i of c.e.tex ?? []) tex(c.L, i);
		mats(c.L, c.s?.m);
		const a = c.s?.i ?? [];
		for (let i = 0; i < a.length; i += 7) {
			const m = a[i] < c.nModel && scene.models[c.modelBase + a[i]];
			if (!m || models.has(m)) continue;
			models.add(m);
			for (const l of m.levels) {
				add(A.piece(l));
				mats(m.L, l.s?.[8]);
			}
		}
	}
	return out;
}
onmessage = async ({ data: m }) => {
	port = m.port;
	port.onmessage = ({ data }) => {
		if (data.want) {
			for (const k of data.want) {
				const g = byId.get(k), i = g ? queue.indexOf(g) : -1;
				if (i > 0) {
					queue.splice(i, 1);
					queue.unshift(g);
				}
			}
			return;
		}
		if (data.go) {
			stopped = true;
			if (ready && !queue.length && !busy) end();
			return;
		}
		stopped = true;
		port.postMessage({ drop: queue.map((g) => g.id) });
		queue = [];
		byId.clear();
		if (!busy) end();
	};
	try {
		const { layers, index, base, moved, view } = m;
		console.warn = () => {};
		for (const [dir, over] of m.overlays ?? []) applyOverlay({ layers }, over, dir);
		const K = keyer(base, moved), scene = sceneOf(layers, index, K), R = pick(scene, view);
		const list = [], seen = /* @__PURE__ */ new Set(), texUrl = new URL("boot/tex.bin", base).href;
		const A = resolver(K, base, index.layout);
		const add = (url, off, len, key, rank, e) => {
			if (seen.has(key)) return;
			seen.add(key);
			const q = !index.layout ? {
				url,
				off
			} : url === texUrl ? A.low([off, len]) : e ? A.tex(e[0], e[1]) : A.piece({
				url,
				off,
				len
			});
			list.push({
				f: q.url,
				off: q.off,
				len,
				rank
			});
		};
		const tex = (L, mats, rank = 1) => {
			for (const i of mats ?? []) {
				const t = L.materials[i]?.tex;
				if (t) for (const k in t) {
					const e = L.textures[t[k]];
					if (!e) continue;
					const r = coarseOf(index, K, L, e);
					if (r) {
						const q = K.at(texUrl, r[0], r[1]);
						add(q.url, q.off, r[1], `t${r[0]}`, rank);
					} else if (e.len > 0 && e.len < 256e3 && (e.src !== void 0 || !e.lib || globalThis.__shipped || A.has(e))) {
						const q = K.of(L, e);
						add(q.url, q.off, e.len, q.key, rank, [L, e]);
					}
				}
			}
		};
		const [x, z] = view.close ?? view.near ?? [view.eyes[0][0], view.eyes[0][2]];
		const lead = (c) => R.close?.has(c) ? closePrio(R.close.get(c)) : streetPrio(c, x, z) ?? 0;
		const first = [...R.cells.keys()].sort((a, b) => lead(a) - lead(b));
		for (const c of first) {
			const k = lead(c);
			add(c.url, c.off, c.len, c.key, k);
			tex(c.L, c.s?.m, k || 1);
		}
		for (const [mod, ks] of R.levels) for (const k of ks) {
			const l = mod.levels[k];
			add(l.url, l.off, l.len, l.key, 0);
			tex(mod.L, mod.levels[k].s?.[8]);
		}
		let total = 0;
		const some = list.filter((e) => (total += e.len) <= m.most);
		const how = index.wide ? {
			...HOLD_LAID,
			later: rest(scene, view, A)
		} : HOLD;
		let around = null;
		if (view.near) try {
			around = readsAround(scene, view, view.near, A.piece, (L, i, put) => {
				const e = L.textures?.[i];
				if (!e) return;
				const r = coarseOf(index, K, L, e);
				if (r && !R.sharp?.has(r[0])) {
					const q = index.layout ? A.low([r[0], r[1]]) : K.at(texUrl, r[0], r[1]);
					put(q.url, q.off, r[1]);
				} else if (e.len > 0 && (e.src !== void 0 || !e.lib || globalThis.__shipped || A.has(e))) {
					const q = A.tex(L, e);
					put(q.url, q.off, e.len);
				}
			});
		} catch (e) {
			console.warn("boot: neighbourhood not read ahead", e?.message ?? e);
		}
		queue = around ? spansWith(some, around, spansOf, how) : spansOf(some, how).sort((a, b) => a.rank - b.rank);
		queue.forEach((g, id) => {
			g.id = id;
			g.list = null;
			byId.set(id, g);
		});
		port.postMessage({ plan: queue.map((g) => [
			g.id,
			g.f,
			g.lo,
			g.hi
		]) });
		ready = true;
		pump();
		if (stopped && !busy) end();
	} catch {
		port.postMessage({ plan: [] });
		end();
	}
};
