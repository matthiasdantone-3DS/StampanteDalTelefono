const KEY_ACCOUNT = 'sdt_account';
const KEY_JOBS = 'sdt_jobs';
const KEY_LOG = 'sdt_log';
const KEY_CURRENT = 'sdt_current';

export function hasAccount() {
  return !!localStorage.getItem(KEY_ACCOUNT);
}

export function getCurrentUser() {
  return localStorage.getItem(KEY_CURRENT);
}

export async function register(user, password) {
  if (!user || user.length < 3) throw new Error('Nome utente troppo corto');
  if (!password || password.length < 6) throw new Error('Password troppo corta');
  if (hasAccount()) throw new Error('Account già esistente su questo dispositivo');
  const bcrypt = window.dcodeIO && window.dcodeIO.bcrypt;
  if (!bcrypt) throw new Error('Libreria di sicurezza non disponibile');
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(password, salt);
  localStorage.setItem(KEY_ACCOUNT, JSON.stringify({ user, hash }));
  localStorage.setItem(KEY_CURRENT, user);
  return user;
}

export async function login(user, password) {
  const raw = localStorage.getItem(KEY_ACCOUNT);
  if (!raw) throw new Error('Nessun account su questo dispositivo');
  const acc = JSON.parse(raw);
  if (acc.user !== user) throw new Error('Utente non trovato');
  const bcrypt = window.dcodeIO && window.dcodeIO.bcrypt;
  if (!bcrypt) throw new Error('Libreria di sicurezza non disponibile');
  const ok = bcrypt.compareSync(password, acc.hash);
  if (!ok) throw new Error('Password errata');
  localStorage.setItem(KEY_CURRENT, user);
  return user;
}

export function logout() {
  localStorage.removeItem(KEY_CURRENT);
}

export function getJobs() {
  try { return JSON.parse(localStorage.getItem(KEY_JOBS) || '[]'); } catch { return []; }
}
export function saveJobs(jobs) {
  localStorage.setItem(KEY_JOBS, JSON.stringify(jobs));
}
export function getLog() {
  try { return JSON.parse(localStorage.getItem(KEY_LOG) || '[]'); } catch { return []; }
}
export function addLog(entry) {
  const log = getLog();
  log.unshift({ ts: Date.now(), ...entry });
  if (log.length > 200) log.length = 200;
  localStorage.setItem(KEY_LOG, JSON.stringify(log));
}
export function clearLog() {
  localStorage.setItem(KEY_LOG, '[]');
}
export function clearJobs() {
  localStorage.setItem(KEY_JOBS, '[]');
}
