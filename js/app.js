import { parseSTL } from './stl.js';
import { parse3MF } from './threemf.js';
import { PrinterSim, formatTime, estimatePrintSeconds } from './printer.js';
import * as storage from './storage.js';

const $ = (id) => document.getElementById(id);

let lastParsed = null;
let previewVerts = null;
let previewAnim = null;

const printer = new PrinterSim((snap) => renderPrinter(snap));
printer.onJobEvent = (type, job) => {
  storage.addLog({ type, name: job.name, material: job.material, copies: job.copies });
  renderLog();
};

function refreshAccountUI() {
  const cur = storage.getCurrentUser();
  if (cur) {
    $('authForms').classList.add('hidden');
    $('accountInfo').classList.remove('hidden');
    $('currentUser').textContent = cur;
  } else {
    $('authForms').classList.remove('hidden');
    $('accountInfo').classList.add('hidden');
  }
}

$('toggleAccount').addEventListener('click', () => {
  $('accountBody').classList.toggle('hidden');
  $('toggleAccount').textContent = $('accountBody').classList.contains('hidden') ? 'Mostra' : 'Nascondi';
});

document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    const tab = t.dataset.tab;
    $('loginForm').classList.toggle('hidden', tab !== 'login');
    $('registerForm').classList.toggle('hidden', tab !== 'register');
  });
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await storage.login($('loginUser').value.trim(), $('loginPass').value);
    refreshAccountUI();
    alert('Accesso effettuato.');
  } catch (err) { alert(err.message); }
});

$('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await storage.register($('regUser').value.trim(), $('regPass').value);
    refreshAccountUI();
    alert('Account creato. Password salvata solo come hash bcrypt.');
  } catch (err) { alert(err.message); }
});

$('logoutBtn').addEventListener('click', () => {
  storage.logout();
  refreshAccountUI();
});

function stateLabel(s) {
  return { idle: 'Inattiva', heating: 'Riscaldamento', printing: 'In stampa', paused: 'In pausa', done: 'Completata', error: 'Errore' }[s] || s;
}
function stateClass(s) { return s; }

function renderPrinter(snap) {
  const el = $('printerState');
  el.textContent = stateLabel(snap.state);
  el.className = 'state ' + stateClass(snap.state);

  $('nozzleTemp').textContent = snap.nozzleTemp;
  $('nozzleTarget').textContent = snap.nozzleTarget || '-';
  $('nozzleBar').style.width = Math.min(100, (snap.nozzleTemp / Math.max(1, snap.nozzleTarget || 250)) * 100) + '%';

  $('bedTemp').textContent = snap.bedTemp;
  $('bedTarget').textContent = snap.bedTarget || '-';
  $('bedBar').style.width = Math.min(100, (snap.bedTemp / Math.max(1, snap.bedTarget || 100)) * 100) + '%';

  $('printProgress').style.width = snap.progress + '%';
  $('printProgressText').textContent = snap.progress + '%';
  $('timeRemaining').textContent = formatTime(snap.timeRemaining);
  $('currentJobName').textContent = snap.currentJob ? snap.currentJob.name : 'nessuno';

  renderQueue(snap.queue, snap.currentJob);
}

const dropZone = $('dropZone');
const fileInput = $('fileInput');
$('pickFileBtn').addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault(); dropZone.classList.remove('drag');
  if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', (e) => {
  if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
});

async function handleFile(file) {
  const name = file.name;
  const ext = name.toLowerCase().split('.').pop();
  if (!['stl', '3mf'].includes(ext)) { alert('Formato non supportato. Usa .stl o .3mf'); return; }
  try {
    const buf = await file.arrayBuffer();
    let parsed;
    if (ext === 'stl') parsed = parseSTL(buf);
    else parsed = await parse3MF(buf);
    parsed.name = name;
    lastParsed = parsed;
    showFileInfo(parsed);
    previewVerts = parsed.vertices || null;
    startPreview();
  } catch (err) {
    alert('Errore lettura file: ' + err.message);
  }
}

function showFileInfo(p) {
  $('fileInfo').classList.remove('hidden');
  $('fileName').textContent = p.name;
  const d = p.dimensions;
  $('dims').textContent = `${d.x.toFixed(1)} × ${d.y.toFixed(1)} × ${d.z.toFixed(1)} mm`;
  $('volume').textContent = `${(p.volume / 1000).toFixed(2)} cm³`;
  const area = Math.PI * Math.pow(1.75 / 2, 2);
  const lengthMm = p.volume / area;
  const lengthM = (lengthMm / 1000).toFixed(2);
  const density = 1.24;
  const weightG = (p.volume / 1000 * density).toFixed(1);
  $('filament').textContent = `${lengthM} m (~${weightG} g)`;
  const mat = $('material').value;
  const secs = estimatePrintSeconds(p.volume, mat);
  $('estTime').textContent = formatTime(secs);
}

$('material').addEventListener('change', () => {
  if (lastParsed) {
    const secs = estimatePrintSeconds(lastParsed.volume, $('material').value);
    $('estTime').textContent = formatTime(secs);
  }
});

function startPreview() {
  if (previewAnim) cancelAnimationFrame(previewAnim);
  const canvas = $('previewCanvas');
  const ctx = canvas.getContext('2d');
  let angle = 0;
  const verts = (previewVerts || []).slice();
  const maxT = 1500;
  const step = Math.max(1, Math.floor(verts.length / 3 / maxT));
  const tris = [];
  for (let i = 0; i < verts.length; i += 3 * step) {
    if (verts[i + 2]) tris.push([verts[i], verts[i + 1], verts[i + 2]]);
  }
  let cx = 0, cy = 0, cz = 0, scale = 1;
  if (lastParsed) {
    const d = lastParsed.dimensions;
    cx = d.x / 2; cy = d.y / 2; cz = d.z / 2;
    const maxDim = Math.max(d.x, d.y, d.z) || 1;
    scale = 100 / maxDim;
  }

  function project(p) {
    const x = p[0] - cx;
    const y = p[1] - cy;
    const z = p[2] - cz;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const rx = x * cos + z * sin;
    const rz = -x * sin + z * cos;
    const ry = y;
    const fov = 300;
    const dz = 200 + rz * scale * 0.5;
    const px = canvas.width / 2 + (rx * scale * fov) / dz;
    const py = canvas.height / 2 - (ry * scale * fov) / dz;
    return [px, py];
  }

  function draw() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(31,111,235,0.6)';
    ctx.lineWidth = 1;
    for (const tri of tris) {
      ctx.beginPath();
      const a = project(tri[0]);
      const b = project(tri[1]);
      const c = project(tri[2]);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.closePath();
      ctx.stroke();
    }
    angle += 0.01;
    previewAnim = requestAnimationFrame(draw);
  }
  draw();
}

function renderQueue(queue, currentJob) {
  const list = $('queueList');
  list.innerHTML = '';
  const items = [];
  if (currentJob) items.push({ ...currentJob, _current: true });
  for (const j of queue) items.push(j);
  if (items.length === 0) { list.innerHTML = '<div class="empty">Coda vuota.</div>'; return; }
  for (const j of items) {
    const div = document.createElement('div');
    div.className = 'item';
    const isCur = j._current;
    div.innerHTML = `
      <div class="title">${escapeHtml(j.name)} ${isCur ? '<span class="state printing">in stampa</span>' : ''}</div>
      <div class="row">
        <span>Copie: ${j.copies} · Materiale: ${j.material.toUpperCase()}</span>
        <span>Stima: ${formatTime(j.estSeconds * j.copies)}</span>
      </div>
      <div class="row">
        ${!isCur ? `<button class="btn small danger" data-remove="${j.id}">Rimuovi</button>` : ''}
      </div>
    `;
    list.appendChild(div);
  }
  list.querySelectorAll('[data-remove]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-remove');
      printer.removeJob(id);
      const jobs = storage.getJobs().filter((x) => x.id !== id);
      storage.saveJobs(jobs);
    });
  });
}

$('enqueueBtn').addEventListener('click', () => {
  if (!lastParsed) { alert('Carica prima un file.'); return; }
  const copies = Math.max(1, Math.min(10, parseInt($('copies').value, 10) || 1));
  const material = $('material').value;
  const secs = estimatePrintSeconds(lastParsed.volume, material);
  const job = {
    id: 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    name: lastParsed.name,
    material,
    copies,
    volume: lastParsed.volume,
    dimensions: lastParsed.dimensions,
    estSeconds: secs,
    createdAt: Date.now(),
  };
  const jobs = storage.getJobs();
  jobs.push(job);
  storage.saveJobs(jobs);
  printer.enqueue(job);
  alert('Aggiunto alla coda.');
});

$('startQueueBtn').addEventListener('click', () => printer.startQueue());
$('pauseBtn').addEventListener('click', () => printer.pause());
$('resumeBtn').addEventListener('click', () => printer.resume());
$('cancelBtn').addEventListener('click', () => printer.cancel());
$('estopBtn').addEventListener('click', () => printer.estop());
$('clearQueueBtn').addEventListener('click', () => {
  if (confirm('Svuotare la coda?')) {
    printer.clearQueue();
    storage.saveJobs([]);
  }
});

function renderLog() {
  const list = $('logList');
  const log = storage.getLog();
  list.innerHTML = '';
  if (log.length === 0) { list.innerHTML = '<div class="empty">Nessuna stampa registrata.</div>'; return; }
  for (const e of log) {
    const div = document.createElement('div');
    div.className = 'item';
    const date = new Date(e.ts).toLocaleString('it-IT');
    div.innerHTML = `<div class="title">${escapeHtml(e.name || 'Job')}</div>
      <div>${e.type} · ${e.material ? e.material.toUpperCase() : ''} · copie ${e.copies || 1}</div>
      <div style="font-size:11px">${date}</div>`;
    list.appendChild(div);
  }
}

$('clearLogBtn').addEventListener('click', () => {
  if (confirm('Pulire il diario?')) { storage.clearLog(); renderLog(); }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const persisted = storage.getJobs();
if (persisted.length) printer.loadQueue(persisted);

refreshAccountUI();
renderLog();
renderPrinter(printer.snapshot());
printer.ensureTick();
