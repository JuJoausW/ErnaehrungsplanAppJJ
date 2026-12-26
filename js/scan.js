// Barcodes lesen (Kamera, Foto) und Nährwerte bei Open Food Facts nachschlagen. Bilder bleiben auf dem Gerät.
let leser = null, strom = null, lauf = 0;
const lade = () => leser ||= import('../scan/zxing.js').then(async z => { await z.prepareZXingModule({ overrides: { locateFile: (d, p) => d.endsWith('.wasm') ? new URL('../scan/' + d, import.meta.url).href : p + d }, fireImmediately: true }); return z; }).catch(e => { leser = null; throw e; });
const leinwand = document.createElement('canvas');
// Graubild { g, w, h } entrauschen, schärfen und vergrößern, damit auch leicht unscharfe Codes lesbar sind
const mittel = ({ g, w, h }, r, senk) => { const o = new Float32Array(g.length), st = senk ? w : 1, L = senk ? h : w, N = senk ? w : h, q = senk ? 1 : w;
  for (let n = 0; n < N; n++) { const b = n * q; let s = 0, c = 0; for (let i = 0; i < Math.min(r, L); i++) { s += g[b + i * st]; c++; }
    for (let i = 0; i < L; i++) { if (i + r < L) { s += g[b + (i + r) * st]; c++; } if (i - r - 1 >= 0) { s -= g[b + (i - r - 1) * st]; c--; } o[b + i * st] = s / c; } }
  return { g: o, w, h }; };
const weich = (p, r) => mittel(mittel(p, r), r, 1);
const scharf = (p, r, a) => { const b = weich(weich(p, r), r), o = new Float32Array(p.g.length); for (let i = 0; i < o.length; i++) o[i] = p.g[i] + a * (p.g[i] - b.g[i]); return { ...p, g: o }; };
const doppelt = p => { const w = p.w * 2, h = p.h * 2, g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const Y = Math.min(p.h - 1.001, y / 2), b = Y | 0, v = Y - b; for (let x = 0; x < w; x++) { const X = Math.min(p.w - 1.001, x / 2), a = X | 0, u = X - a, i = b * p.w + a; g[y * w + x] = (p.g[i] * (1 - u) + p.g[i + 1] * u) * (1 - v) + (p.g[i + p.w] * (1 - u) + p.g[i + p.w + 1] * u) * v; } }
  return { g, w, h }; };
// Ausschnitt (Anteil der Kante), größte Kante danach, Aufbereitung
const WEGE = [[1, 1280, p => mittel(p, 1, 1)], [.6, 800, p => doppelt(scharf(mittel(p, 2, 1), 4, 4))], [.7, 1344, p => mittel(p, 1, 1)], [1, 800, p => doppelt(scharf(mittel(p, 1, 1), 4, 4))]];
async function lies(quelle, b, h, [teil, max, auf]) {
  const z = await lade(), sb = b * teil, sh = h * teil, f = Math.min(1, max / Math.max(sb, sh)), w = leinwand.width = Math.round(sb * f), k = leinwand.height = Math.round(sh * f);
  const x = leinwand.getContext('2d', { willReadFrequently: true }); x.drawImage(quelle, (b - sb) / 2, (h - sh) / 2, sb, sh, 0, 0, w, k);
  const d = x.getImageData(0, 0, w, k).data, g = new Float32Array(w * k); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  const p = auf({ g, w, h: k }), bild = new ImageData(p.w, p.h); for (let i = 0; i < p.g.length; i++) { bild.data[i * 4] = bild.data[i * 4 + 1] = bild.data[i * 4 + 2] = p.g[i]; bild.data[i * 4 + 3] = 255; }
  const t = await z.readBarcodes(bild, { formats: ['EAN13', 'EAN8', 'UPCA'], tryHarder: true, minLineCount: 3, maxNumberOfSymbols: 1 });
  return t[0]?.isValid ? rein(t[0].text) : null;
}
// Prüfziffer kontrollieren; 12-stellige Nummern bekommen eine führende Null
export function rein(s) {
  let c = String(s).replace(/\D/g, ''); if (c.length === 12) c = '0' + c; if (c.length !== 13 && c.length !== 8) return null;
  const z = [...c].reverse().map(Number); return z.reduce((n, x, i) => n + x * (i % 2 ? 3 : 1), 0) % 10 ? null : c;
}
export function stopp() { lauf++; strom?.getTracks().forEach(t => t.stop()); strom = null; }
export async function kamera(video, gefunden) {
  stopp(); const ich = lauf;
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(Error(), { name: 'NotFoundError' });
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  if (ich !== lauf) return s.getTracks().forEach(t => t.stop());
  strom = s; video.srcObject = s; await video.play(); await lade();
  let vorher = null, n = 0;
  while (ich === lauf) { // erst nach zwei gleichen Treffern übernehmen
    const c = video.videoWidth ? await lies(video, video.videoWidth, video.videoHeight, WEGE[n++ % WEGE.length]) : null; if (ich !== lauf) return;
    if (c && c === vorher) { stopp(); return gefunden(c); }
    if (c) vorher = c; await new Promise(r => setTimeout(r, 60));
  }
}
export async function foto(datei) {
  const u = URL.createObjectURL(datei);
  try { const b = new Image(); b.src = u; await b.decode(); for (const teil of [1, .6, .35]) for (const [, max, auf] of WEGE.slice(0, 2)) { const c = await lies(b, b.naturalWidth, b.naturalHeight, [teil, max, auf]); if (c) return c; } return null; } finally { URL.revokeObjectURL(u); }
}
const NAEHR = ['energy-kcal', 'proteins', 'carbohydrates', 'sugars', 'fat', 'saturated-fat', 'fiber', 'salt'];
// Beide Abfragewege auf { p, wert(k) } bringen; Schätzungen des Dienstes zählen als unbekannt
const zahlOk = v => v !== undefined && v !== null && v !== '' && Number.isFinite(+v) && +v >= 0 ? Math.round(+v * 100) / 100 : null;
const DIENST = [
  ['v3.6', 'nutrition', p => { const a = p.nutrition?.aggregated_set, n = a && (!a.per || /^100/.test(a.per)) ? a.nutrients || {} : {}; return k => n[k]?.source === 'estimate' ? null : zahlOk(n[k]?.value); }],
  ['v2', 'nutriments', p => k => zahlOk(p.nutriments?.[k + '_100g'])],
];
async function frage(code, [weg, feld, leser]) {
  const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 9000);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/${weg}/product/${code}.json?fields=product_name,product_name_de,brands,${feld}`, { signal: ab.signal, credentials: 'omit' });
    if (r.status === 404) return null; if (!r.ok) throw Error('Dienst ' + r.status);
    const p = (await r.json()).product; return p ? { p, wert: leser(p) } : null;
  } finally { clearTimeout(uhr); }
}
// Liefert { name, w } (w je 100 g, null = unbekannt) oder null, wenn das Produkt fehlt. Der Dienst hat öfter kurze Aussetzer: bis zu fünf Versuche.
export async function produkt(code, weiter = () => true) {
  let x, fehler;
  for (let n = 0; n < 5; n++) {
    if (n) await new Promise(r => setTimeout(r, 500 * n)); if (!weiter()) throw Error('Abgebrochen');
    try { x = await frage(code, DIENST[n % 2]); fehler = null; break; } catch (e) { fehler = e; if (navigator.onLine === false) break; }
  }
  if (fehler) throw fehler; if (!x) return null;
  const { p, wert } = x, w = NAEHR.map(wert), name = String(p.product_name_de || p.product_name || '').trim(), marke = String(p.brands || '').split(',')[0].trim();
  if (w[0] === null) { const kj = wert('energy-kj') ?? wert('energy'); if (kj !== null) w[0] = Math.round(kj / 4.184); }
  if (!name && w.every(v => v === null)) return null;
  return { name: (marke && !name.toLowerCase().includes(marke.toLowerCase()) ? `${marke} ${name}` : name).trim().slice(0, 60), w };
}
