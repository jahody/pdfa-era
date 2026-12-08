// Generates a minimal ICC v2 display profile for sRGB IEC61966-2.1 (D50-adapted colorants).
// Output: srgb-iec61966-2.1.icc. Written from the published sRGB constants; no third-party file.
import fs from 'fs';
const s15 = v => { const b = Buffer.alloc(4); b.writeInt32BE(Math.round(v * 65536)); return b; };
const xyz = (x, y, z) => Buffer.concat([Buffer.from('XYZ '), Buffer.alloc(4), s15(x), s15(y), s15(z)]);
const desc = t => { const a = Buffer.from(t + '\0', 'ascii'); const n = Buffer.alloc(4); n.writeUInt32BE(a.length);
  return Buffer.concat([Buffer.from('desc'), Buffer.alloc(4), n, a, Buffer.alloc(4 + 4 + 2 + 1 + 67)]); };
const text = t => Buffer.concat([Buffer.from('text'), Buffer.alloc(4), Buffer.from(t + '\0', 'ascii')]);
const curv = (() => { const N = 1024, b = Buffer.alloc(12 + 2 * N); b.write('curv'); b.writeUInt32BE(N, 8);
  for (let i = 0; i < N; i++) { const c = i / (N - 1);
    const l = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    b.writeUInt16BE(Math.round(l * 65535), 12 + 2 * i); } return b; })();
const tags = [
  ['desc', desc('sRGB IEC61966-2.1')],
  ['cprt', text('No copyright, use freely')],
  ['wtpt', xyz(0.9642, 1.0, 0.8249)],
  ['rXYZ', xyz(0.4360747, 0.2225045, 0.0139322)],
  ['gXYZ', xyz(0.3850649, 0.7168786, 0.0971045)],
  ['bXYZ', xyz(0.1430804, 0.0606169, 0.7141733)],
  ['rTRC', curv], ['gTRC', curv], ['bTRC', curv],
];
const pad4 = b => b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]) : b;
let off = 128 + 4 + 12 * tags.length; const table = [], data = []; const seen = new Map();
for (const [sig, body] of tags) {
  if (seen.has(body)) { const [o, l] = seen.get(body); table.push([sig, o, l]); continue; }
  const p = pad4(body); table.push([sig, off, body.length]); seen.set(body, [off, body.length]); data.push(p); off += p.length;
}
const tt = Buffer.alloc(4 + 12 * table.length); tt.writeUInt32BE(table.length);
table.forEach(([s, o, l], i) => { tt.write(s, 4 + 12 * i); tt.writeUInt32BE(o, 8 + 12 * i); tt.writeUInt32BE(l, 12 + 12 * i); });
const h = Buffer.alloc(128);
h.writeUInt32BE(off, 0); h.write('none', 4); h.writeUInt32BE(0x02100000, 8);
h.write('mntr', 12); h.write('RGB ', 16); h.write('XYZ ', 20);
[2026, 1, 1, 0, 0, 0].forEach((v, i) => h.writeUInt16BE(v, 24 + 2 * i));
h.write('acsp', 36); h.writeUInt32BE(0, 64); // perceptual
s15(0.9642).copy(h, 68); s15(1.0).copy(h, 72); s15(0.8249).copy(h, 76);
fs.writeFileSync(process.argv[2] || 'srgb-iec61966-2.1.icc', Buffer.concat([h, tt, ...data]));
console.log('wrote', off, 'bytes');
