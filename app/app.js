import { summarize } from './notes.js';

const OUT_DIR = 'era';
const SUFFIX = '_era';
// Two files at a time: faster than one, and safe on memory even with large drawing sets.
const PARALLEL_JOBS = Math.min(2, navigator.hardwareConcurrency || 2);

const $ = id => document.getElementById(id);
const fmt = n => n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} kB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
const outName = name => name.replace(/\.pdf$/i, '') + SUFFIX + '.pdf';
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let workers = [];
let stopped = false;

if (!('showDirectoryPicker' in window)) {
  $('unsupported').hidden = false;
  $('pick').disabled = true;
}

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    const a = document.createElement('a');
    a.href = '#'; a.textContent = ' · Je připravená nová verze, klikněte pro načtení';
    a.onclick = e => { e.preventDefault(); location.reload(); };
    $('engine').appendChild(a);
  });
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => { $('engine').textContent = 'Převod: Ghostscript 10.06 (WebAssembly) · funguje i offline'; })
    .catch(() => { $('engine').textContent = 'Převod: Ghostscript 10.06 (WebAssembly)'; });
} else {
  $('engine').textContent = 'Převod: Ghostscript 10.06 (WebAssembly)';
}

$('pick').addEventListener('click', async () => {
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'pdfa-era', mode: 'readwrite' }); }
  catch (e) { if (e.name !== 'AbortError') alert(e.message); return; }
  run(dir);
});

$('stop').addEventListener('click', () => {
  stopped = true;
  workers.forEach(w => w.terminate());
  workers = [];
});

function setStatus(row, cls, html) {
  const td = row.querySelector('.status');
  td.className = 'status ' + cls;
  td.innerHTML = html;
}

async function run(dir) {
  stopped = false;
  const files = [];
  for await (const entry of dir.values()) {
    if (entry.kind === 'file' && /\.pdf$/i.test(entry.name)) files.push(entry);
  }
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  $('summary').hidden = false;
  $('folder').textContent = `${dir.name} → ${dir.name}/${OUT_DIR}/`;
  const tbody = document.querySelector('#list tbody');
  tbody.innerHTML = '';
  $('list').hidden = files.length === 0;
  if (!files.length) { $('counts').textContent = 'V této složce nejsou žádné PDF soubory.'; $('bar').value = 0; return; }

  const outDir = await dir.getDirectoryHandle(OUT_DIR, { create: true });
  const existing = new Set();
  for await (const e of outDir.values()) if (e.kind === 'file') existing.add(e.name);

  const jobs = [];
  for (const handle of files) {
    const file = await handle.getFile();
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="name">${esc(handle.name)}</td><td class="num">${fmt(file.size)}</td>` +
      `<td class="num out"></td><td class="status st-wait">Čeká</td>`;
    tbody.appendChild(tr);
    jobs.push({ handle, file, tr, target: outName(handle.name) });
  }

  const skip = $('skip').checked;
  const counts = { ok: 0, skip: 0, err: 0, check: 0 };
  const total = jobs.length;
  const update = () => {
    const done = counts.ok + counts.skip + counts.err;
    $('bar').max = total; $('bar').value = done;
    $('counts').textContent = `${done} / ${total} · převedeno ${counts.ok}` +
      (counts.check ? ` (${counts.check} ke kontrole)` : '') + ` · přeskočeno ${counts.skip} · selhalo ${counts.err}`;
  };
  update();

  const queue = jobs.filter(j => {
    if (skip && existing.has(j.target)) { counts.skip++; setStatus(j.tr, 'st-skip', 'Přeskočeno (už je ve složce era)'); return false; }
    return true;
  });
  update();

  $('pick').disabled = true; $('stop').hidden = false;
  const n = Math.min(PARALLEL_JOBS, queue.length);
  const spawn = () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); workers.push(w); return w; };

  const convert = (worker, file) => new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    worker.onmessage = ({ data }) => data.id === id && resolve(data);
    worker.onerror = e => reject(new Error(e.message || 'Převod spadl (možná došla paměť)'));
    worker.postMessage({ id, file });
  });

  await Promise.all(Array.from({ length: n }, async () => {
    let worker = spawn();
    while (queue.length && !stopped) {
      const job = queue.shift();
      const t0 = performance.now();
      setStatus(job.tr, 'st-run', 'Převádím…');
      try {
        const res = await convert(worker, job.file);
        if (!res.ok) throw Object.assign(new Error(res.error), { log: res.log });
        const fh = await outDir.getFileHandle(job.target, { create: true });
        const w = await fh.createWritable();
        await w.write(res.bytes);
        await w.close();
        counts.ok++;
        job.tr.querySelector('.out').textContent = fmt(res.bytes.byteLength);
        const secs = ((performance.now() - t0) / 1000).toFixed(1);
        const raw = res.log.join('\n').trim();
        const sum = summarize(res.log);
        if (sum.level === 'warn') counts.check++;
        setStatus(job.tr, sum.level === 'warn' ? 'st-warn' : 'st-ok',
          `${sum.level === 'warn' ? '⚠' : '✓'} ${esc(job.target)} <span class="st-wait">(${secs.replace('.', ',')} s)</span>` +
          (sum.items.length ? `<ul class="notes">${sum.items.map(x =>
            `<li class="note-${x.level}">${esc(x.text)}</li>`).join('')}</ul>` : '') +
          (raw ? `<details><summary>Původní výpis Ghostscriptu</summary><pre>${esc(raw)}</pre></details>` : ''));
      } catch (e) {
        if (stopped) { setStatus(job.tr, 'st-skip', 'Zastaveno'); return; }
        if (!e.log) { worker.terminate(); worker = spawn(); } // worker crashed (e.g. out of memory): start a fresh one
        counts.err++;
        const log = (e.log || []).join('\n').trim();
        setStatus(job.tr, 'st-err', `✗ ${esc(e.message)}` +
          (log ? `<details><summary>Výpis Ghostscriptu</summary><pre>${esc(log)}</pre></details>` : ''));
      }
      update();
    }
  }));

  for (const j of queue) setStatus(j.tr, 'st-skip', 'Zastaveno');
  workers.forEach(w => w.terminate());
  workers = [];
  $('pick').disabled = false; $('stop').hidden = true;
  update();
}
