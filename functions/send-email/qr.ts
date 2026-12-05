// QR code → PNG, generated inside the function (no third-party QR service ever sees an activation code).
// Matrix: qrcode-generator (zero dependencies, MIT). PNG: written here — 1-bit grayscale, zlib through
// the built-in CompressionStream, with uncompressed "stored" blocks as a fallback.
import qrcode from "npm:qrcode-generator@2.0.4";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function u32(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([new TextEncoder().encode(type), data]);
  return concat([u32(data.length), body, u32(crc32(body))]);
}

// zlib stream made of stored (uncompressed) deflate blocks: always available, no compression.
function zlibStored(raw: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let o = 0; o < raw.length || o === 0; o += 65535) {
    const len = Math.min(65535, raw.length - o);
    const last = o + len >= raw.length ? 1 : 0;
    parts.push(new Uint8Array([last, len & 255, len >>> 8, ~len & 255, (~len >>> 8) & 255]), raw.subarray(o, o + len));
    if (raw.length === 0) break;
  }
  parts.push(u32(adler32(raw)));
  return concat(parts);
}

async function zlib(raw: Uint8Array): Promise<Uint8Array> {
  try {
    // "deflate" in the Compression Streams API is the zlib format (RFC 1950) that PNG needs
    const stream = new Blob([raw.slice().buffer as ArrayBuffer]).stream().pipeThrough(new CompressionStream("deflate"));
    const out = new Uint8Array(await new Response(stream).arrayBuffer());
    if (out.length > 6 && (out[0] & 0x0f) === 8) return out;
  } catch { /* fall through */ }
  return zlibStored(raw);
}

/** Module matrix of the QR code (true = dark), error correction level M, smallest fitting version. */
export function qrMatrix(text: string): boolean[][] {
  // Byte mode with UTF-8: the library takes one byte per character code.
  const bin = Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join("");
  const qr = qrcode(0, "M");
  qr.addData(bin, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** PNG of the QR code: dark modules on white, 4-module quiet zone, `scale` pixels per module. */
export async function qrPng(text: string, scale = 6, margin = 4): Promise<{ png: Uint8Array; size: number }> {
  if (!text || text.length > 600) throw new Error("qr: text missing or too long");
  const m = qrMatrix(text);
  const n = m.length;
  const size = (n + margin * 2) * scale;
  const rowBytes = Math.ceil(size / 8);
  const raw = new Uint8Array((rowBytes + 1) * size);
  for (let y = 0; y < size; y++) {
    const off = y * (rowBytes + 1);
    raw[off] = 0;                                   // filter: none
    raw.fill(0xff, off + 1, off + 1 + rowBytes);    // 1 = white
    const r = Math.floor(y / scale) - margin;
    if (r < 0 || r >= n) continue;
    for (let c = 0; c < n; c++) {
      if (!m[r][c]) continue;
      const x0 = (c + margin) * scale;
      for (let x = x0; x < x0 + scale; x++) raw[off + 1 + (x >> 3)] &= ~(0x80 >> (x & 7));
    }
  }
  const ihdr = concat([u32(size), u32(size), new Uint8Array([1, 0, 0, 0, 0])]);   // 1-bit grayscale
  const png = concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", await zlib(raw)),
    chunk("IEND", new Uint8Array(0)),
  ]);
  return { png, size };
}
