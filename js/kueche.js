// Küchenhelfer: Timer mit Ton und Bildschirm wach halten. Beides gilt nur auf diesem Gerät.
const LS = 'essensplan-timer', lesen = () => { try { return JSON.parse(localStorage.getItem(LS) || '[]').filter(t => t.ende > Date.now() - 36e5); } catch { return []; } };
let timer = lesen(), ton = null, letzterTon = 0, uhr = null, gebaut = '';
const merken = () => { try { localStorage.setItem(LS, JSON.stringify(timer)); } catch {} };
const leiste = document.createElement('div'); leiste.id = 'timer'; leiste.setAttribute('role', 'region'); leiste.setAttribute('aria-label', 'Küchentimer'); document.body.append(leiste);
const zeit = s => { const a = Math.abs(s), h = Math.floor(a / 3600), m = Math.floor(a / 60) % 60; return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(a % 60).padStart(2, '0')}`; };
function piep() {
  if (!ton || ton.state !== 'running') return;
  for (let i = 0; i < 3; i++) { const o = ton.createOscillator(), g = ton.createGain(), t = ton.currentTime + i * .28; o.frequency.value = 880; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(ton.destination); o.start(t); o.stop(t + .22); }
  navigator.vibrate?.([200, 100, 200]);
}
function takt() {
  const jetzt = Date.now(), bau = timer.map(t => t.id + (t.ende <= jetzt ? 'f' : '')).join();
  if (bau !== gebaut) { gebaut = bau; leiste.replaceChildren(...timer.map(t => { const d = document.createElement('div'), fertig = t.ende <= jetzt; d.className = 'timer' + (fertig ? ' fertig' : '');
    const n = document.createElement('span'); n.className = 'fuell'; n.textContent = t.name; const z = document.createElement('strong'); z.className = 'zahl'; z.dataset.id = t.id;
    const k = (text, fn, label) => { const b = document.createElement('button'); b.textContent = text; b.setAttribute('aria-label', `${label}: ${t.name}`); b.onclick = fn; return b; };
    d.append(n, z, k('+1 Min.', () => { t.ende = Math.max(Date.now(), t.ende) + 6e4; merken(); takt(); }, 'Eine Minute mehr'), k(fertig ? 'Aus' : 'Stopp', () => { timer = timer.filter(x => x !== t); merken(); takt(); }, 'Timer beenden'));
    if (fertig) d.setAttribute('role', 'alert'); return d; })); document.body.classList.toggle('mit-timer', !!timer.length); }
  for (const t of timer) { const s = Math.ceil((t.ende - jetzt) / 1000), z = leiste.querySelector(`[data-id="${t.id}"]`); if (z) z.textContent = s > 0 ? zeit(s) : s > -60 ? 'Fertig' : `Fertig seit ${Math.floor(-s / 60)} Min.`; }
  if (timer.some(t => t.ende <= jetzt && t.ende > jetzt - 12e4) && jetzt - letzterTon > 2500) { letzterTon = jetzt; piep(); }
  if (timer.length && !uhr) uhr = setInterval(takt, 500); else if (!timer.length && uhr) { clearInterval(uhr); uhr = null; }
}
export function starteTimer(minuten, name) { // immer aus einem Tippen heraus, sonst bleibt der Ton stumm
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ton ||= new (window.AudioContext || window.webkitAudioContext)(); ton.resume(); } catch {}
  timer.push({ id: Date.now().toString(36) + timer.length, ende: Date.now() + minuten * 6e4, name }); merken(); takt();
}
// Zeitangaben in einem Schritt; bei „12 bis 15 Minuten“ zählt die kürzere, dann wird nachgesehen
export const zeiten = text => [...text.matchAll(/(\d+)(?:\s*(?:bis|-|–)\s*\d+)?\s*(Minuten?|Min\.|Stunden?)/g)].map(m => +m[1] * (m[2][0] === 'S' ? 60 : 1)).filter((n, i, a) => n > 0 && n <= 600 && a.indexOf(n) === i);
let sperre = null, will = false;
export const wach = () => !!sperre;
export async function wachHalten(an, melde = () => {}) {
  will = an;
  if (!an) { sperre?.release().catch(() => {}); sperre = null; return; }
  if (sperre || !navigator.wakeLock || document.hidden) return;
  try { const s = await navigator.wakeLock.request('screen'); if (!will) return void s.release(); sperre = s; s.addEventListener('release', () => { if (sperre === s) sperre = null; }); melde(); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { takt(); if (will) wachHalten(true); } });
takt();
