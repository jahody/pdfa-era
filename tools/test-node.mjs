import fs from 'fs'; import path from 'path';
import load from '../app/vendor/gs.js';
import { convertWithModule } from '../app/convert-core.js';
const icc = fs.readFileSync(new URL('../app/srgb-iec61966-2.1.icc', import.meta.url));
for (const f of process.argv.slice(2)) {
  const log = []; const t = Date.now();
  const M = await load({ print: s => log.push(s), printErr: s => log.push(s) });
  try {
    const out = convertWithModule(M, fs.readFileSync(f), icc, path.basename(f, '.pdf'));
    const dst = f.replace(/\.pdf$/i, '_ear.pdf'); fs.writeFileSync(dst, out);
    console.log('OK', f, '->', dst, out.length, 'bytes', Date.now() - t, 'ms');
  } catch (e) { console.log('FAIL', f, e.message); }
  if (log.length) console.log('  log:', log.slice(0, 15).join('\n  '));
}
