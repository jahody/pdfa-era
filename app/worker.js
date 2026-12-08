// Module worker: one Ghostscript conversion at a time.
import createGs from './vendor/gs.js';
import { convertWithModule } from './convert-core.js';

let wasmModule = null;
let iccBytes = null;

async function init() {
  if (!wasmModule) wasmModule = await WebAssembly.compileStreaming(fetch(new URL('./vendor/gs.wasm', import.meta.url)));
  if (!iccBytes) iccBytes = new Uint8Array(await (await fetch(new URL('./srgb-iec61966-2.1.icc', import.meta.url))).arrayBuffer());
}

self.onmessage = async ({ data }) => {
  const { id, file } = data;
  const log = [];
  try {
    await init();
    const input = new Uint8Array(await file.arrayBuffer());
    // A fresh instance per file: Emscripten's callMain can run only once per instance.
    const M = await createGs({
      print: s => log.push(s),
      printErr: s => log.push(s),
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(wasmModule, imports).then(inst => done(inst, wasmModule));
        return {};
      },
    });
    const out = convertWithModule(M, input, iccBytes, null);
    if (log.some(l => /No pages will be processed|Couldn't initialise file/i.test(l))) {
      throw new Error('Soubor není čitelné PDF (nepodařilo se převést žádnou stránku)');
    }
    const bytes = out.slice().buffer; // copy out of the wasm heap so the instance can be freed
    self.postMessage({ id, ok: true, bytes, log }, [bytes]);
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e?.message || e), log });
  }
};
