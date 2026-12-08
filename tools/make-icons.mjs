// Draws the app icon (blue tile, white page with folded corner, green "A" bar) as PNGs. No dependencies.
import fs from 'fs';
import zlib from 'zlib';

function png(size, maskable) {
  const px = new Uint8Array(size * size * 4);
  const S = v => v * size;
  const bg = [31, 78, 121], page = [255, 255, 255], fold = [200, 214, 228], ink = [31, 78, 121], ok = [46, 160, 90];
  const r = maskable ? 0 : S(0.18);
  const inset = maskable ? 0.14 : 0;
  const k = 1 - 2 * inset, P = v => S(inset + v * k); // page geometry inside safe zone for maskable
  const inRound = (x, y) => {
    if (maskable) return true;
    const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const px0 = P(0.26), px1 = P(0.74), py0 = P(0.16), py1 = P(0.84), f = P(0.42) - P(0.26);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    let c = null;
    if (inRound(x + 0.5, y + 0.5)) {
      c = bg;
      const X = x + 0.5, Y = y + 0.5;
      if (X >= px0 && X <= px1 && Y >= py0 && Y <= py1) {
        const dx = px1 - X, dy = Y - py0; // folded top-right corner
        if (dx + dy < f) c = bg;
        else if (dx + dy < f * 1.0001 + 0 || (dx < f && dy < f && dx + dy >= f && dx + dy < f + 0)) c = fold;
        else {
          c = page;
          if (dx < f && dy < f) c = fold;
          // text lines
          for (const ly of [0.36, 0.46, 0.56]) if (Y > P(ly) && Y < P(ly + 0.04) && X > P(0.33) && X < P(ly === 0.56 ? 0.58 : 0.67)) c = ink;
          // green badge bar
          if (Y > P(0.68) && Y < P(0.76) && X > P(0.33) && X < P(0.67)) c = ok;
        }
      }
    }
    if (c) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; }
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; Buffer.from(px.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1); }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const dir = new URL('../app/icons/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(new URL('icon-192.png', dir), png(192, false));
fs.writeFileSync(new URL('icon-512.png', dir), png(512, false));
fs.writeFileSync(new URL('maskable-512.png', dir), png(512, true));
console.log('icons written');
