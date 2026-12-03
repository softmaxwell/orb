// lab11/ck-lz.js: PURE (browser + Node) large-window LZ for the checkpoint SHARDS (ck-codec.js pack()). gzip's 32 KB window cannot see that consecutive checkpoints of one shard share most of their bytes (the debug ledger, the token ledger,
// the tracker windows: append-only logs that are 100-300 KB apart); this stage finds matches of 32+ bytes anywhere earlier in the shard (window = the whole shard, ~5 MB), the result is gzipped as usual. Lossless, byte exact.
//   lzEncode(u8) -> u8:  'CKLZ' | varint rawLen | then tokens: varint litLen, litLen literal bytes, varint matchLen (0 = end of a token pair with no match), varint distance (>= 1)
//   lzDecode(u8) -> u8
const MIN = 32, STEP = 4, HB = 20;   // a match needs >= 32 equal bytes; positions are indexed every 4 bytes; 2^20 hash buckets
const putV = (out, n) => { while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); };
export function lzEncode(src) {
  const n = src.length, head = new Int32Array(1 << HB).fill(-1), out = [0x43, 0x4b, 0x4c, 0x5a]; putV(out, n);
  const hashAt = (i) => { let h = 2166136261 >>> 0; for (let k = 0; k < MIN; k += 4) { h = Math.imul(h ^ (src[i + k] | (src[i + k + 1] << 8) | (src[i + k + 2] << 16) | (src[i + k + 3] << 24)), 16777619) >>> 0; } return (h ^ (h >>> 15)) & ((1 << HB) - 1); };
  let i = 0, lit = 0;   // lit = start of the pending literal run
  const flush = (mlen, dist) => { putV(out, i - lit); for (let k = lit; k < i; k++) out.push(src[k]); putV(out, mlen); if (mlen) putV(out, dist); };
  while (i + MIN <= n) {
    const h = hashAt(i), j = head[h]; let found = false;
    if (j >= 0 && j < i) { let m = 0; while (i + m < n && src[j + m] === src[i + m]) m++; if (m >= MIN) { flush(m, i - j); for (let p = i; p < i + m; p += STEP) if (p + MIN <= n) head[hashAt(p)] = p; i += m; lit = i; found = true; } }
    if (!found) { if (i % STEP === 0) head[h] = i; i++; }
  }
  i = n; flush(0, 0); return Uint8Array.from(out);
}
export function lzDecode(buf) {
  if (!(buf[0] === 0x43 && buf[1] === 0x4b && buf[2] === 0x4c && buf[3] === 0x5a)) throw new Error('ck-lz: bad magic');
  let p = 4; const getV = () => { let r = 0, m = 1, b; do { b = buf[p++]; r += (b & 127) * m; m *= 128; } while (b & 128); return r; };
  const n = getV(), out = new Uint8Array(n); let o = 0;
  while (o < n) { const ll = getV(); out.set(buf.subarray(p, p + ll), o); p += ll; o += ll; const ml = getV(); if (ml) { const d = getV(); for (let k = 0; k < ml; k++) out[o + k] = out[o + k - d]; o += ml; } }
  return out;
}
export const isLz = (u8) => u8.length > 4 && u8[0] === 0x43 && u8[1] === 0x4b && u8[2] === 0x4c && u8[3] === 0x5a;
