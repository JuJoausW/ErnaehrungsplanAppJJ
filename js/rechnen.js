import { LEBENSMITTEL, REZEPTE, AUSSCHLUESSE } from './daten.js';

export const NW = [
  ['kcal', 'Kalorien', 'kcal', 0], ['e', 'Eiweiß', 'g', 0], ['kh', 'Kohlenhydrate', 'g', 0], ['z', 'davon Zucker', 'g', 0],
  ['f', 'Fett', 'g', 0], ['gf', 'davon gesättigt', 'g', 1], ['b', 'Ballaststoffe', 'g', 1], ['s', 'Salz', 'g', 1],
];
// snack2 gibt es nur an Tagen mit leichtem Abendessen
export const SLOTS = { abend: 0.75, snack: 0.25, snack2: 0.25, beilage: 0.1 }; // Beilagen behalten ihre Menge, der Anteil teilt sie nur auf
export const PERSONEN = ['frau', 'mann'];
const TAG = 864e5;

export const nullNW = () => Object.fromEntries(NW.map(n => [n[0], 0]));
export const plus = (a, b, k = 1) => { const o = {}; for (const [n] of NW) o[n] = (a[n] || 0) + (b[n] || 0) * k; return o; };
export const naehr = (liste, lm) => liste.reduce((s, [k, g]) => {
  const w = lm[k]?.w; if (!w) return s;
  NW.forEach(([n], i) => { s[n] += (w[i] || 0) * g / 100; }); return s;
}, nullNW());

// Datum als lokaler Kalendertag, unabhängig von Sommerzeit
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const vonIso = s => { const [j, m, t] = s.split('-').map(Number); return new Date(j, m - 1, t, 12); };
export const plusTage = (s, n) => { const d = vonIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const tageZwischen = (a, b) => Math.round((vonIso(b) - vonIso(a)) / TAG);
export const montag = s => plusTage(s, -((vonIso(s).getDay() + 6) % 7));

export const letztesGewicht = g => { const k = Object.keys(g || {}).sort().pop(); return k ? { tag: k, kg: g[k] } : null; };

export function grundumsatz(p, kg) { // Mifflin-St.-Jeor
  if (!kg || !p.groesse || !p.alter) return null;
  return 10 * kg + 6.25 * p.groesse - 5 * p.alter + (p.geschlecht === 'm' ? 5 : -161);
}
export function basisZiel(p, gewichte) {
  const bmr = grundumsatz(p, letztesGewicht(gewichte)?.kg);
  let z;
  if (p.modus === 'rechnen' && bmr) z = Math.round((bmr * (p.pal || 1.4) - (p.schwanger ? 0 : p.defizit || 0)) / 50) * 50;
  else z = p.fix || 2000;
  return p.schwanger ? z + (p.zuschlag || 0) : z + (p.anpassung || 0);
}
export const untergrenze = (p, gewichte) => Math.max(p.geschlecht === 'm' ? 1700 : 1500, Math.round((grundumsatz(p, letztesGewicht(gewichte)?.kg) || 0) / 10) * 10);

const stufe = (g, f) => {
  if (f?.u) { const [, je, s] = f.u; return Math.max(s, Math.round(g / je / s) * s) * je; }
  return g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5;
};
// Rechnet ein Rezept auf den Bedarf beider Personen um. soll = {frau: kcal, mann: kcal}
// mehr: Vielfaches der Menge, wenn über die Esser hinaus gekocht wird (Vorrat, Gäste)
export function portion(r, soll, lm, mehr = 1) {
  const basis = naehr(r.zutaten, lm).kcal || 1, summe = soll.frau + soll.mann;
  // Leichte Gerichte bleiben bei der Menge im Rezept, statt auf den Bedarf hochgerechnet zu werden
  const f = (r.leicht ? PERSONEN.filter(p => soll[p] > 0).length / 2 : Math.min(1.8, Math.max(0.2, summe / basis))) * mehr;
  const zutaten = r.zutaten.map(([k, g]) => [k, stufe(g * f, lm[k])]);
  const gesamt = naehr(zutaten, lm), pro = {}, anteil = {};
  for (const p of PERSONEN) { anteil[p] = soll[p] / summe; pro[p] = plus(nullNW(), gesamt, anteil[p] / mehr); }
  return { zutaten, gesamt, pro, anteil, mehr, skala: f };
}

// Wörter, die ein anderes Lebensmittel nur zufällig enthalten: Butternut-Kürbis ist keine Butter
const SCHEINTREFFER = ['butternut'];
// Umlaute angleichen, damit „Walnuss“ auch „Walnüsse“ findet
const glatt = s => s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
// Mehrzahl findet auch die Einzahl: Gurken → Salatgurke, Zwiebeln → Zwiebel, Walnüsse → Walnuss
const formen = w => [w, ...(w.length > 4 && w.endsWith('n') ? [w.slice(0, -1)] : []), ...(w.endsWith('sse') ? [w.slice(0, -1)] : [])];
export function verboten(text, regeln = AUSSCHLUESSE) {
  const t = glatt(text).replace(/\bohne [a-z]+/g, ''); // „ohne Zwiebel“ ist kein Treffer
  for (const r of regeln) {
    let u = t; for (const a of r.ausser || []) u = u.replaceAll(glatt(a), '');
    const g = glatt(r.wort);
    for (const x of SCHEINTREFFER) if (x !== g && x.includes(g)) u = u.replaceAll(x, '');
    for (const w of formen(g)) {
      // sehr kurze Wörter nur am Wortanfang, sonst träfe „ente“ auch „Kuchenteig“
      const i = w.length <= 4 ? u.search(new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))) : u.indexOf(w);
      if (i >= 0) return r.wort;
    }
  }
  return null;
}
export const rezeptText = (r, lm) => [r.name, r.wuerz || '', ...r.zutaten.map(([k]) => lm[k]?.name || k)].join(' | ');

const zufall = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// Wochenvorschlag: ohne Wiederholung, Lieblingsgerichte bevorzugt, Abendessen mit 1–2x Fisch und höchstens 3x Fleisch
export function wochenVorschlag(woche, seed, rezepte, fav, vorwoche = [], lm = LEBENSMITTEL, maxFisch = 2) {
  const rnd = zufall(woche + '#' + seed), slots = {}, tag = Array(7).fill(0);
  const ballast = r => naehr(r.zutaten, lm).b;
  for (const art of ['abend', 'snack']) {
    const topf = rezepte.filter(r => r.art === art)
      .map(r => ({ r, p: rnd() * (typeof fav === 'function' ? fav(r.id) : fav[r.id] ? 0.45 : 1) + (Array.isArray(vorwoche) ? +vorwoche.includes(r.id) : vorwoche[r.id] || 0) }))
      .sort((a, b) => a.p - b.p || (a.r.id < b.r.id ? -1 : 1)).map(x => x.r);
    let wahl = [];
    if (art === 'abend') {
      const grenze = { fisch: maxFisch, fleisch: 3, veg: 7 }, n = { fisch: 0, fleisch: 0, veg: 0 };
      const fisch = topf.find(r => r.typ === 'fisch'); if (fisch) { wahl.push(fisch); n.fisch++; }
      for (const r of topf) if (wahl.length < 7 && !wahl.includes(r) && n[r.typ] < grenze[r.typ]) { wahl.push(r); n[r.typ]++; }
      for (const r of topf) if (wahl.length < 7 && !wahl.includes(r)) wahl.push(r);
      for (let i = wahl.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [wahl[i], wahl[j]] = [wahl[j], wahl[i]]; }
    } else if (topf.length) { // ballaststoffreiche Gerichte gleichmäßig auf die Tage verteilen
      const hoch = Array.from({ length: 7 }, (_, i) => topf[i % topf.length]).sort((a, b) => ballast(b) - ballast(a));
      const tage = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => tag[a] - tag[b]);
      hoch.forEach((r, i) => { wahl[tage[i]] = r; });
    }
    if (wahl.length) for (let t = 0; t < 7; t++) tag[t] += ballast(wahl[t % wahl.length]);
    for (let t = 0; t < 7; t++) if (wahl.length) slots[`${t}_${art}`] = wahl[t % wahl.length].id;
  }
  return slots;
}

// Gewichtstrend in kg pro Woche (Regression über die letzten 28 Tage)
export function trend(gewichte, heute, seit) {
  const ab = seit && seit > plusTage(heute, -28) ? seit : plusTage(heute, -28);
  const pkt = Object.entries(gewichte || {}).filter(([t]) => t >= ab && t <= heute).map(([t, kg]) => [tageZwischen(ab, t), kg]);
  if (pkt.length < 3) return null;
  const xs = pkt.map(p => p[0]); if (Math.max(...xs) - Math.min(...xs) < 14) return null;
  const mx = xs.reduce((a, b) => a + b) / pkt.length, my = pkt.reduce((a, p) => a + p[1], 0) / pkt.length;
  return 7 * pkt.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / pkt.reduce((a, [x]) => a + (x - mx) ** 2, 0);
}
// Vorschlag zur Kalorienanpassung: 1 kg Körpergewicht ≈ 7.700 kcal, höchstens ±150 kcal je Schritt
export function anpassungsVorschlag(p, gewichte, heute) {
  if (p.schwanger) return null;
  const t = trend(gewichte, heute, p.anpassungAm); if (t === null) return null;
  const ziel = -(p.wochenziel ?? 0.3), ist = basisZiel(p, gewichte);
  let d = Math.round((ziel - t) * 1100 / 50) * 50;
  d = Math.max(-150, Math.min(150, d));
  if (d < 0) d = Math.min(0, Math.max(d, untergrenze(p, gewichte) - ist));
  return { trend: t, ziel, delta: Math.abs(d) < 50 ? 0 : d };
}
export { LEBENSMITTEL, REZEPTE, AUSSCHLUESSE };
