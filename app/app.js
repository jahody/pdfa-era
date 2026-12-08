import { summarize } from './notes.js';

const OUT_DIR = 'era';
const SUFFIX = '_era';
// Two files at a time: faster than one, and safe on memory even with large drawing sets.
const PARALLEL_JOBS = Math.min(2, navigator.hardwareConcurrency || 2);

const $ = id => document.getElementById(id);
const fmt = n => n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} kB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
const outName = name => name.replace(/\.pdf$/i, '') + SUFFIX + '.pdf';
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cz = (n, one, few, many) => n === 1 ? one : n >= 2 && n <= 4 ? few : many;

let dir = null;      // chosen folder
let jobs = [];       // { handle, size, tr, chk, target }
let workers = [];
let running = false;
let stopped = false;

// ---------- setup ----------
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

// ---------- step 1: choose a folder (button or drag and drop) ----------
$('pick').addEventListener('click', async () => {
  if (running) return;
  try { await openFolder(await window.showDirectoryPicker({ id: 'pdfa-era', mode: 'readwrite' })); }
  catch (e) { if (e.name !== 'AbortError') alert(e.message); }
});

let dragDepth = 0;
const isFileDrag = e => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', e => { if (!isFileDrag(e) || running) return; dragDepth++; $('dropOverlay').hidden = false; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('dropOverlay').hidden = true; } });
window.addEventListener('dragover', e => { if (isFileDrag(e)) e.preventDefault(); });
window.addEventListener('drop', async e => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = 0; $('dropOverlay').hidden = true;
  if (running) return;
  const item = [...e.dataTransfer.items].find(i => i.kind === 'file');
  if (!item?.getAsFileSystemHandle) { alert('Tento prohlížeč neumí přetažení složky. Použijte tlačítko Vybrat složku…'); return; }
  const handle = await item.getAsFileSystemHandle();
  if (handle?.kind !== 'directory') { alert('Přetáhněte celou složku, ne jednotlivé soubory. Ve složce pak zaškrtnete, které PDF převést.'); return; }
  await openFolder(handle);
});

async function openFolder(handle) {
  dir = handle;
  const entries = [];
  for await (const entry of dir.values()) {
    if (entry.kind === 'file' && /\.pdf$/i.test(entry.name)) entries.push(entry);
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'cs', { numeric: true }));

  const existing = new Set();
  try {
    const outDir = await dir.getDirectoryHandle(OUT_DIR);
    for await (const e of outDir.values()) if (e.kind === 'file') existing.add(e.name);
  } catch { /* no era folder yet */ }

  $('folder').hidden = false;
  $('folder').innerHTML = `Složka <b>${esc(dir.name)}</b> · ${entries.length} PDF · výsledky půjdou do <b>${esc(dir.name)}/${OUT_DIR}/</b>`;
  $('pickArea').hidden = false;
  $('progressCard').hidden = true;
  $('empty').hidden = entries.length > 0;
  $('list').hidden = entries.length === 0;

  const tbody = document.querySelector('#list tbody');
  tbody.innerHTML = '';
  jobs = [];
  for (const h of entries) {
    const size = (await h.getFile()).size;
    const target = outName(h.name);
    const done = existing.has(target);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="chk"><input type="checkbox"${done ? '' : ' checked'}></td>` +
      `<td class="name">${esc(h.name)}</td><td class="num">${fmt(size)}</td><td class="num out"></td>` +
      `<td class="status"></td>`;
    const job = { handle: h, size, tr, chk: tr.querySelector('input'), target };
    setStatus(job, done ? 'st-skip' : 'st-wait', done ? `Už převedeno (${esc(target)}). Zaškrtnutím převedete znovu.` : 'Připraveno');
    tr.addEventListener('click', e => { if (running || e.target.closest('details, a, input')) return; job.chk.checked = !job.chk.checked; refresh(); });
    job.chk.addEventListener('change', refresh);
    tbody.appendChild(tr);
    jobs.push(job);
  }
  refresh();
}

// ---------- step 2: choose files ----------
function checked() { return jobs.filter(j => j.chk.checked); }

function refresh() {
  const n = checked().length;
  $('convert').disabled = running || n === 0;
  $('convert').textContent = n ? `Převést ${n} ${cz(n, 'soubor', 'soubory', 'souborů')}` : 'Převést';
  $('chkAll').checked = n > 0 && n === jobs.length;
  $('chkAll').indeterminate = n > 0 && n < jobs.length;
  for (const j of jobs) j.tr.classList.toggle('off', !j.chk.checked);
}

const setAll = v => { if (running) return; jobs.forEach(j => { j.chk.checked = v; }); refresh(); };
$('all').addEventListener('click', e => { e.preventDefault(); setAll(true); });
$('none').addEventListener('click', e => { e.preventDefault(); setAll(false); });
$('chkAll').addEventListener('change', e => setAll(e.target.checked));

function setStatus(job, cls, html) {
  const td = job.tr.querySelector('.status');
  td.className = 'status ' + cls;
  td.innerHTML = html;
}

// ---------- step 3: convert ----------
$('stop').addEventListener('click', () => {
  stopped = true;
  workers.forEach(w => w.terminate());
  workers = [];
});

$('convert').addEventListener('click', async () => {
  if (running) return;
  // A dropped folder starts read-only; ask for write access now (this click counts as the user's gesture).
  if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted' &&
      (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') {
    alert('Bez povolení zápisu do složky nelze vytvořit podsložku era.');
    return;
  }
  convert(checked());
});

async function convert(selected) {
  running = true; stopped = false;
  jobs.forEach(j => { j.chk.disabled = true; });
  $('pick').disabled = true; $('stop').hidden = false; $('progressCard').hidden = false;
  refresh();

  const outDir = await dir.getDirectoryHandle(OUT_DIR, { create: true });
  const counts = { ok: 0, err: 0, check: 0 };
  const total = selected.length;
  const update = () => {
    const done = counts.ok + counts.err;
    $('bar').max = total; $('bar').value = done;
    $('counts').textContent = `${done} / ${total} · převedeno ${counts.ok}` +
      (counts.check ? ` (${counts.check} ke kontrole)` : '') + ` · selhalo ${counts.err}`;
  };
  selected.forEach(j => setStatus(j, 'st-wait', 'Čeká'));
  update();

  const queue = [...selected];
  const spawn = () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); workers.push(w); return w; };
  const run = (worker, file) => new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    worker.onmessage = ({ data }) => data.id === id && resolve(data);
    worker.onerror = e => reject(new Error(e.message || 'Převod spadl (možná došla paměť)'));
    worker.postMessage({ id, file });
  });

  await Promise.all(Array.from({ length: Math.min(PARALLEL_JOBS, queue.length) }, async () => {
    let worker = spawn();
    while (queue.length && !stopped) {
      const job = queue.shift();
      const t0 = performance.now();
      setStatus(job, 'st-run', 'Převádím…');
      try {
        const res = await run(worker, await job.handle.getFile());
        if (!res.ok) throw Object.assign(new Error(res.error), { log: res.log });
        const w = await (await outDir.getFileHandle(job.target, { create: true })).createWritable();
        await w.write(res.bytes);
        await w.close();
        counts.ok++;
        job.chk.checked = false; // done: untick so the button shows what is left
        job.tr.querySelector('.out').textContent = fmt(res.bytes.byteLength);
        const secs = ((performance.now() - t0) / 1000).toFixed(1).replace('.', ',');
        const raw = res.log.join('\n').trim();
        const sum = summarize(res.log);
        if (sum.level === 'warn') counts.check++;
        setStatus(job, sum.level === 'warn' ? 'st-warn' : 'st-ok',
          `${sum.level === 'warn' ? '⚠' : '✓'} ${esc(job.target)} <span class="st-wait">(${secs} s)</span>` +
          (sum.items.length ? `<ul class="notes">${sum.items.map(x => `<li class="note-${x.level}">${esc(x.text)}</li>`).join('')}</ul>` : '') +
          (raw ? `<details><summary>Původní výpis Ghostscriptu</summary><pre>${esc(raw)}</pre></details>` : ''));
      } catch (e) {
        if (stopped) { setStatus(job, 'st-skip', 'Zastaveno'); return; }
        if (!e.log) { worker.terminate(); worker = spawn(); } // worker crashed (e.g. out of memory): start a fresh one
        counts.err++;
        const log = (e.log || []).join('\n').trim();
        setStatus(job, 'st-err', `✗ ${esc(e.message)}` +
          (log ? `<details><summary>Výpis Ghostscriptu</summary><pre>${esc(log)}</pre></details>` : ''));
      }
      update();
    }
  }));

  for (const j of queue) setStatus(j, 'st-skip', 'Zastaveno');
  workers.forEach(w => w.terminate());
  workers = [];
  running = false;
  jobs.forEach(j => { j.chk.disabled = false; });
  $('pick').disabled = !('showDirectoryPicker' in window); $('stop').hidden = true;
  update();
  refresh();
}
