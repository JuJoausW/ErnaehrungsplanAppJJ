import * as Scan from './scan.js';
import * as K from './kueche.js';
import { GRUPPEN, FRUEHSTUECK } from './daten.js';
import * as R from './rechnen.js';
import { docs, status, cloud, start, setze, dokument, anmelden, abmelden } from './speicher.js';

const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dialog');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const de = (n, k = 0) => (Object.is(n, -0) ? 0 : n).toLocaleString('de-DE', { minimumFractionDigits: k, maximumFractionDigits: k });
const zahl = s => { let t = String(s).trim().replace(/\s/g, ''); if (/^-?\d{1,3}(\.\d{3})+(,\d+)?(\D.*)?$/.test(t)) t = t.replace(/\./g, ''); const n = parseFloat(t.replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const datum = (t, o = { day: 'numeric', month: 'long' }) => R.vonIso(t).toLocaleDateString('de-DE', o);
const ART = { abend: 'Abendessen', snack: 'Snack', beilage: 'Beilage' }, TYP = { veg: 'vegetarisch', fisch: 'mit Fisch', fleisch: 'mit Fleisch' };
const heute = () => R.iso(new Date());

// ---------- Daten mit Standardwerten ----------
const STANDARD = {
  frau: { name: 'Frau', geschlecht: 'w', modus: 'fix', fix: 2000, pal: 1.4, defizit: 300, wochenziel: 0.3, sport: false, sportanteil: 50 },
  mann: { name: 'Mann', geschlecht: 'm', modus: 'fix', fix: 2400, pal: 1.4, defizit: 300, wochenziel: 0.4, sport: true, sportanteil: 50 },
};
const einst = () => docs.einstellungen || {};
const person = p => ({ ...STANDARD[p], ...(einst().personen?.[p] || {}) });
const gewichte = p => docs.gewicht?.[p] || {};
const lm = () => ({ ...R.LEBENSMITTEL, ...(docs.lebensmittel || {}) });
// Ältere Einträge sind klein gespeichert und werden groß angezeigt. Ab dem ersten Speichern bleibt die eingegebene Schreibweise.
const gross = s => s.replace(/(^|\s)([a-zäöü])/g, (_, a, b) => a + b.toUpperCase());
const grossListe = l => l.map(r => ({ ...r, wort: gross(r.wort), ...(r.ausser ? { ausser: r.ausser.map(gross) } : {}) }));
const schreibweise = l => einst().ausschlussWieEingegeben ? l : grossListe(l);
const regeln = () => schreibweise(einst().ausschluss || R.AUSSCHLUESSE);
const fav = () => einst().favoriten || {};
const weg = () => einst().geloescht || {};
const katalog = () => {
  const eigene = Object.values(docs.rezepte || {}).filter(r => r?.id && Array.isArray(r.zutaten)).map(r => ({ ...r, art: ART[r.art] ? r.art : 'abend', leicht: !!r.leicht || r.art === 'beilage', eigen: true, zutaten: r.zutaten.map(z => Array.isArray(z) ? z : [z.k, z.g]) }));
  return [...R.REZEPTE.filter(r => !docs.rezepte?.[r.id]), ...eigene];
};
const alleRezepte = () => katalog().filter(r => !weg()[r.id]);
// Gefriertruhe und Reste: Dokument vorrat → Eintrag { name, n, ort, tag, nw je Portion, r = Rezept, drin = Text für die Ausschlussprüfung }. Im Plan steht „truhe-<Eintrag>“.
const vorrat = () => docs.vorrat || {}, ORT = { truhe: 'Gefriertruhe', kuehl: 'Kühlschrank' };
const truheRezept = id => { const v = vorrat()[id.slice(6)]; return v && { id, truhe: id.slice(6), name: v.name, art: v.art || 'abend', typ: v.typ || '', min: 15, zutaten: [], wuerz: '', schritte: [], drin: v.drin || '', roh: !!v.roh, leicht: v.r ? !!katalog().find(r => r.id === v.r)?.leicht : false }; };
const rezept = id => id?.startsWith('truhe-') ? truheRezept(id) : katalog().find(r => r.id === id); // auch gelöschte, damit vergangene Tage vollständig bleiben
// Was eine Person nicht isst: gemeinsame Liste, eigene Liste und auf Wunsch Fisch
const eigeneRegeln = p => schreibweise(einst().ausschlussPerson?.[p] || []);
const wortKonflikt = (p, r) => R.verboten(R.rezeptText(r, lm()) + (r.drin ? ' | ' + r.drin : ''), [...regeln(), ...eigeneRegeln(p)]) || (r.roh && person(p).schwanger ? 'rohe tierische Zutaten' : null);
const konflikt = (p, r) => wortKonflikt(p, r) || (r.typ === 'fisch' && person(p).keinFisch ? 'Fisch' : null);
const konfliktText = r => { const k = R.PERSONEN.map(p => [p, konflikt(p, r)]).filter(x => x[1]); return !k.length ? '' : k.length === R.PERSONEN.length && k.every(x => x[1] === k[0][1]) ? `Enthält „${esc(k[0][1])}“, wird nicht vorgeschlagen` : k.map(([p, w]) => `Nichts für ${name(p)}: ${esc(w)}`).join('<br>'); };
// Gerichte für eine Runde. Fisch bleibt möglich, solange ihn jemand isst; die anderen bekommen dann ein eigenes Gericht.
const vorschlagbar = (esser = R.PERSONEN, streng = false) => alleRezepte().filter(r => esser.every(p => !(streng ? konflikt : wortKonflikt)(p, r)) && (r.typ !== 'fisch' || esser.some(p => !person(p).keinFisch)));
const fruehListe = p => Object.entries(einst().fruehstueck?.[p] || FRUEHSTUECK[p]);
const fruehNW = p => R.naehr(fruehListe(p), lm());
const sportKcal = (p, t) => docs.sport?.[p]?.[t] || 0;
const ziel = (p, t) => Math.round(R.basisZiel(person(p), gewichte(p)) + (person(p).sport ? sportKcal(p, t) * person(p).sportanteil / 100 : 0));
// Kalorien, die für nicht geplantes Essen (z. B. Mittagessen) frei bleiben; ohne Eintrag 36 % vom Rest nach dem Frühstück
const rest = (p, t) => Math.max(400, ziel(p, t) - fruehNW(p).kcal);
const frei = (p, t) => Math.min(rest(p, t) - 300, person(p).frei ?? Math.round(rest(p, t) * 0.036) * 10);
// Ungeplantes Essen: Wochendokument gegessen-<Montag> → Person → Tag → Einträge
const EXTRA = [['e', 'Eiweiß'], ['kh', 'Kohlenhydrate'], ['f', 'Fett'], ['b', 'Ballaststoffe']];
const gegessen = (p, t) => Object.entries(docs['gegessen-' + R.montag(t)]?.[p]?.[t] || {}).sort((a, b) => a[0] < b[0] ? -1 : 1);
const gegessenNW = (p, t) => gegessen(p, t).reduce((s, [, x]) => R.plus(s, x), R.nullNW());
// Zuletzt gegessen: eigene Einträge zuerst, dann die der anderen Person, jeder Name nur einmal
const zuletzt = p => { const da = new Set(), l = q => Object.keys(docs).filter(k => k.startsWith('gegessen-')).flatMap(k => Object.entries(docs[k]?.[q] || {}).flatMap(([t, e]) => Object.entries(e || {}).map(([id, x]) => [t + id, x]))).sort((a, b) => a[0] < b[0] ? 1 : -1).map(x => x[1]);
  return [p, ...R.PERSONEN.filter(q => q !== p)].flatMap(l).filter(x => { const n = x.name.toLowerCase(); return !da.has(n) && da.add(n); }).slice(0, 6); };
const REST_NW = R.NW.map(n => n[0]).filter(k => k !== 'kcal');
const eintragOk = x => typeof x?.name === 'string' && !!x.name.trim() && istZahl(x.kcal) && x.kcal > 0 && x.kcal <= 5000 && REST_NW.every(k => x[k] === undefined || istZahl(x[k]) && x[k] <= 500) && (x.k === undefined || /^[\w-]{1,80}$/.test(x.k) && istZahl(x.g) && x.g > 0 && x.g <= 3000);
const eintragRein = x => ({ name: x.name.trim().slice(0, 80), kcal: x.kcal, ...Object.fromEntries(REST_NW.filter(k => x[k] !== undefined).map(k => [k, x[k]])), ...(x.k ? { k: x.k, g: x.g } : {}) });
// Wer isst mit? '' = alles, 'frueh' = nur Frühstück, 'weg' = gar nicht
const DA = { '': 'Isst mit', frueh: 'Nur Frühstück', weg: 'Ganz weg' };
const da = (p, t) => { const m = R.montag(t), v = docs['woche-' + m]?.da?.[`${R.tageZwischen(m, t)}_${p}`]; return DA[v] ? v : ''; };
const amTisch = t => R.PERSONEN.filter(p => !da(p, t));
const beimFrueh = t => R.PERSONEN.filter(p => da(p, t) !== 'weg');
const soll = (slot, t, alle) => Object.fromEntries(R.PERSONEN.map(p => [p, alle || !da(p, t) ? (rest(p, t) - frei(p, t)) * R.SLOTS[slot] : 0]));
const schnitt = q => R.plus(R.nullNW(), q.gesamt, 1 / ((R.PERSONEN.filter(p => q.anteil[p] > 0).length || 1) * q.mehr));
// Gekochte Portionen: je Termin gespeichert und nur gültig, solange dort dasselbe Gericht steht
const MAX_PORTIONEN = 20, portionenLokal = {};
const portionen = (t, s, id, esser) => { const m = R.montag(t), x = docs['woche-' + m]?.portionen?.[`${R.tageZwischen(m, t)}_${s}`]; return Math.max(esser, x?.r === id ? Math.min(MAX_PORTIONEN, x.n) || 0 : 0); };
const setzePortionen = (t, s, id, n) => { const m = R.montag(t); setze(wochenId(m), ['portionen', `${R.tageZwischen(m, t)}_${s}`], n ? { r: id, n } : undefined); };
// Flüssigkeiten in der Anleitung beziehen sich auf das Grundrezept und werden mitgerechnet
const mitMenge = (text, f) => text.replace(/(\d+)(?: bis (\d+))? ml\b/g, (_, a, b) => { const r = x => Math.max(10, Math.round(x * f / 10) * 10), u = r(+a), o = b && r(+b); return o && o !== u ? `${u} bis ${o} ml` : `${u} ml`; });
const werIsst = t => `<div class="wer">${R.PERSONEN.map(p => `<label class="feld klein">${name(p)}<select data-wer="${p}" data-t="${t}">${Object.entries(DA).map(([v, n]) => `<option value="${v}" ${v === da(p, t) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}</div>`;
const wochenId = m => 'woche-' + m;
const slots = m => docs[wochenId(m)]?.slots || {};

// Legt für aktuelle und künftige Wochen einmalig einen Vorschlag an
const sichereWoche = (m, neu) => { planeWoche(m, neu); sichereErsatz(m); };
// Was in den drei Wochen davor dran war, rutscht nach hinten, auch wenn es aus der Gefriertruhe kam
const abstand = m => { const o = {}; [[-21, .35], [-14, .7], [-7, 1]].forEach(([n, x]) => Object.values(slots(R.plusTage(m, n))).forEach(id => { const r = id?.startsWith('truhe-') ? vorrat()[id.slice(6)]?.r : id; if (r) o[r] = x; })); return o; };
function planeWoche(m, neu = false) {
  if (!status.synchron || m < R.montag(heute())) return;
  const d = docs[wochenId(m)] || {};
  if (d.seed !== undefined && !neu) return;
  const seed = neu ? Math.floor(Math.random() * 1e6) : 0;
  const v = R.wochenVorschlag(m, seed, (l => [...ohneFlops(l.filter(r => r.art === 'abend'), R.PERSONEN, 7), ...ohneFlops(l.filter(r => r.art === 'snack'), R.PERSONEN, 4)])(vorschlagbar()), beliebt, abstand(m), lm(), R.PERSONEN.some(p => person(p).keinFisch) ? 1 : 2);
  const alt = slots(m);
  if (neu && m === R.montag(heute())) for (const k in alt) if (+k[0] < R.tageZwischen(m, heute())) v[k] = alt[k]; // vergangene Tage bleiben
  dokument(wochenId(m), { ...d, seed, slots: neu ? v : { ...v, ...alt } });
}
// Kommende Termine eines Gerichts als [Woche, Slot]
const geplant = id => Object.keys(docs).filter(k => k.startsWith('woche-')).flatMap(k => { const m = k.slice(6); return Object.entries(slots(m)).filter(([s, r]) => r === id && R.SLOTS[s.split('_')[1]] && R.plusTage(m, +s[0]) >= heute()).map(([s]) => [m, s]); });
// Was es zu einer Mahlzeit gibt: das Hauptgericht und, falls es jemand nicht isst, ein Ersatzgericht (Slot mit Endung _alt)
// Zweiter Snack: nur für alle, deren Abendessen an dem Tag leicht ausfällt
const artVon = slot => slot === 'snack2' ? 'snack' : slot;
const leichtEsser = t => posten(t, 'abend').filter(x => x.q?.r.leicht).flatMap(x => x.esser);
function posten(t, slot) {
  let tisch = slot === 'snack2' ? leichtEsser(t) : amTisch(t);
  const m = R.montag(t), k = `${R.tageZwischen(m, t)}_${slot}`, haupt = rezept(slots(m)[k]), aus = [];
  if (slot === 'snack2' && !tisch.length) return [];
  if (slot === 'beilage') tisch = tisch.filter(p => haupt && !konflikt(p, haupt)); // wer sie nicht isst, lässt sie weg
  if (slot === 'beilage' && !tisch.length) return [];
  if (!haupt || !tisch.length) return [{ s: slot, q: null, esser: tisch }];
  const gut = tisch.filter(p => !konflikt(p, haupt)), rest = tisch.filter(p => !gut.includes(p)), ersatz = rezept(slots(m)[k + '_alt']), basis = soll(slot, t);
  const mach = (r, esser, s) => r.truhe ? (nw => ({ r, n: esser.length, zutaten: [], gesamt: R.plus(R.nullNW(), nw, esser.length), pro: Object.fromEntries(R.PERSONEN.map(p => [p, esser.includes(p) ? R.plus(R.nullNW(), nw) : R.nullNW()])), anteil: Object.fromEntries(R.PERSONEN.map(p => [p, esser.includes(p) ? 1 / esser.length : 0])), mehr: 1, skala: 1 }))(vorrat()[r.truhe].nw || {}) : ({ r, n: portionen(t, s, r.id, esser.length), ...R.portion(r, Object.fromEntries(R.PERSONEN.map(p => [p, esser.includes(p) ? basis[p] : 0])), lm(), portionen(t, s, r.id, esser.length) / esser.length) });
  if (gut.length) aus.push({ s: slot, q: mach(haupt, gut, slot), esser: gut });
  if (rest.length) aus.push({ s: slot + '_alt', q: ersatz && rest.every(p => !konflikt(p, ersatz)) ? mach(ersatz, rest, slot + '_alt') : null, esser: rest });
  return aus;
}
// Alle Termine im Plan als [Tag, Slot, Gericht]
const termine = () => Object.keys(docs).filter(k => /^woche-/.test(k)).flatMap(k => { const m = k.slice(6); return Object.entries(slots(m)).filter(x => x[1]).map(([s, id]) => [R.plusTage(m, +s[0]), s.slice(2), id]); });
const truheTermine = v => termine().filter(x => x[2] === 'truhe-' + v).map(([t, s]) => ({ t, s, n: posten(t, s.split('_')[0]).find(x => x.s === s)?.esser.length || 0 })).filter(x => x.n).sort((a, b) => a.t < b.t ? -1 : 1);
const truheFrei = v => (vorrat()[v]?.n || 0) - truheTermine(v).reduce((n, x) => n + x.n, 0);
const truheListe = () => Object.entries(vorrat()).filter(([, v]) => !v.weg).map(([id, v]) => ({ id, ...v, frei: truheFrei(id) })).sort((a, b) => a.tag < b.tag ? -1 : 1);
const portionenText = n => n === 1 ? '1 Portion' : `${de(n)} Portionen`;
// Reicht der Vorrat für alle, die an diesem Termin mitessen?
const reicht = (id, t, s) => { if (!id?.startsWith('truhe-')) return true; const r = rezept(id), v = id.slice(6), [slot, alt] = s.split('_'), x = alt && posten(t, slot).find(y => y.s === s), n = (x ? x.esser : amTisch(t).filter(p => !konflikt(p, r))).length, schon = truheTermine(v).find(y => y.t === t && y.s === s)?.n || 0;
  const da = Math.max(0, truheFrei(v) + schon); if (da >= n) return true; hinweis(`Davon ${da === 1 ? 'ist' : 'sind'} nur noch ${portionenText(da)} da, ihr braucht ${de(n)}`); return false; };
const herkunft = q => q.r.truhe ? (vorrat()[q.r.truhe].ort === 'kuehl' ? 'Rest aus dem Kühlschrank' : 'aus der Gefriertruhe') : `${q.r.min} Min.`;
// Bewertung je Person: 1 gern wieder, 0 geht so, -1 lieber nicht
const NOTE = { 1: 'Gern wieder', 0: 'Geht so', '-1': 'Lieber nicht' };
const note = (p, id) => docs.bewertung?.[id]?.[p];
const ohneFlops = (l, esser = R.PERSONEN, min = 1) => { const g = l.filter(r => !esser.some(p => note(p, r.id) === -1)); return g.length >= min ? g : l; };
const beliebt = id => { const n = R.PERSONEN.map(p => note(p, id)).filter(x => x !== undefined), m = n.reduce((a, b) => a + b, 0); return (fav()[id] ? .45 : 1) * (!n.length ? 1 : m > 1 ? .5 : m > 0 ? .65 : m < 0 ? 1.6 : 1.25); };
const zuletztAm = id => termine().filter(([t, s, r]) => r === id && t <= heute() && amTisch(t).length).map(x => x[0]).sort().pop();
const zuletztText = id => { const t = zuletztAm(id); return t ? `Zuletzt im Plan: ${t === heute() ? 'heute' : t === R.plusTage(heute(), -1) ? 'gestern' : datum(t)}` : ''; };
const postenTitel = (x, slot, t) => (slot === 'snack2' ? 'Zweiter Snack' : ART[slot]) + (x.esser.length && x.esser.length < amTisch(t).length ? ` für ${x.esser.map(name).join(' und ')}` : '');
// Ergänzt fehlende Ersatzgerichte und räumt überflüssige weg
function sichereErsatz(m) {
  if (!status.synchron || m < R.montag(heute())) return;
  for (let i = 0; i < 7; i++) for (const slot of Object.keys(R.SLOTS)) {
    const t = R.plusTage(m, i), k = `${i}_${slot}_alt`, da = slots(m)[k]; if (t < heute()) continue;
    const x = posten(t, slot).find(y => y.s.endsWith('_alt'));
    if (!x) { if (da !== undefined) setze(wochenId(m), ['slots', k], undefined); continue; }
    if (x.q || da === '') continue;
    const drin = new Set(Object.values(slots(m))), l = ohneFlops(vorschlagbar(x.esser, true).filter(r => r.art === artVon(slot)), x.esser).sort((a, b) => a.id < b.id ? -1 : 1), neu = l.filter(r => !drin.has(r.id)), flott = neu.filter(r => r.min <= 40);
    const topf = flott.length ? flott : neu.length ? neu : l; if (!topf.length) continue;
    const h = [...(t + slot)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
    setze(wochenId(m), ['slots', k], topf[h % topf.length].id);
  }
  for (let i = 0; i < 7; i++) { const t = R.plusTage(m, i), k = `${i}_snack2`, esser = t < heute() || slots(m)[k] !== undefined ? [] : leichtEsser(t); if (!esser.length) continue;
    const drin = new Set(Object.values(slots(m))), l = ohneFlops(vorschlagbar(esser, true).filter(r => r.art === 'snack'), esser).sort((a, b) => a.id < b.id ? -1 : 1), neu = l.filter(r => !drin.has(r.id)), topf = neu.length ? neu : l; if (!topf.length) continue;
    const h = [...(t + 'snack2')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7); setze(wochenId(m), ['slots', k], topf[h % topf.length].id); }
}
const tagesNW = t => Object.fromEntries(R.PERSONEN.map(p => [p, Object.keys(R.SLOTS).flatMap(x => posten(t, x)).reduce((s, x) => x.q ? R.plus(s, x.q.pro[p]) : s, R.plus(gegessenNW(p, t), da(p, t) === 'weg' ? R.nullNW() : fruehNW(p)))]));

// ---------- Bausteine ----------
const teller = (n, k = '', unten = '') => {
  const e = n.e * 4, h = n.kh * 4, f = n.f * 9, s = e + h + f || 1, a = e / s * 100, b = a + h / s * 100;
  return `<span class="teller ${k}" role="img" aria-label="${de(n.kcal)} Kilokalorien${e + h + f ? '' : ', Nährwerte nicht bekannt'}, davon ${de(a)} % aus Eiweiß, ${de(h / s * 100)} % aus Kohlenhydraten, ${de(f / s * 100)} % aus Fett"><i style="background:${e + h + f ? '' : 'var(--spur)'}${e + h + f ? `conic-gradient(var(--eiweiss) 0 ${a}%,var(--kh) 0 ${b}%,var(--fett) 0)` : ''}"><b>${de(n.kcal)}${unten}</b></i></span>`;
};
const menge = (k, g, teil) => {
  const f = lm()[k], gr = `${de(g, g < 10 && g % 1 ? 1 : 0)} g`; if (!f?.u) return gr;
  const n = g / f.u[1], st = teil ? Math.round(n * 10) / 10 : n;
  const mz = { Scheibe: 'Scheiben', Zehe: 'Zehen' };
  return `${de(st, st % 1 ? (st * 10 % 1 ? 2 : 1) : 0)} ${st > 1 && mz[f.u[0]] || esc(f.u[0])} <span class="leise">(${gr})</span>`;
};
const nwTabelle = sp => `<table><thead><tr><th><span class="leise klein">Nährwert</span></th>${sp.map(s => `<th>${esc(s[0])}</th>`).join('')}</tr></thead><tbody>${R.NW.map(([k, n, e, d]) =>
  `<tr class="${/^davon/.test(n) ? 'unter' : ''} ${k === 'kcal' || k === 'b' ? 'stark' : ''}"><th>${n}</th>${sp.map(s => `<td>${de(s[1][k], d)} ${e}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const balken = (n, ist, von, e, farbe) => `<div class="balken"><span>${n}</span><span class="spur"><i style="width:${Math.min(100, ist / von * 100)}%;background:var(--${farbe})"></i></span><span class="zahl">${de(ist)} von ${de(von)} ${e}</span></div>`;
const name = p => esc(person(p).name);
const icon = { heute: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>', woche: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', rezepte: '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 12.5V21M17 21v-7h-2.5c0-6 1-9.5 2.5-11z"/>', einkauf: '<path d="M4 8h16l-1.5 12h-13zM8.5 8a3.5 3.5 0 0 1 7 0"/>', gewicht: '<path d="M3 17l5-5 4 3 8-9M15 6h5v5"/>', mehr: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="8.5" cy="17" r="2.3"/>' };
const NAV = { heute: 'Heute', woche: 'Woche', rezepte: 'Rezepte', einkauf: 'Einkauf', gewicht: 'Gewicht', mehr: 'Mehr' };
const seite = (titel, unter, rechts, inhalt, k = '') => `<header class="kopf"><div class="zeile"><div class="fuell"><h1>${titel}</h1>${unter ? `<p>${unter}</p>` : ''}</div>${rechts || ''}</div></header><main class="${k}">${status.fehler ? `<p class="warn ganz" role="alert">${esc(status.fehler)}</p>` : ''}${inhalt}</main>`;
// Bei offenem Fenster muss der Hinweis darin liegen, sonst verdeckt es ihn
const hw = $('#hinweis'); let zt; const hinweis = t => { const h = hw; (dlg.open ? dlg : document.body).append(h); h.textContent = t; h.classList.add('an'); clearTimeout(zt); zt = setTimeout(() => h.classList.remove('an'), 2800); };
const pfeil = r => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${r ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}"/></svg>`;

// ---------- Seiten ----------
const wiegenFaellig = p => { const g = R.letztesGewicht(gewichte(p)); return !g || R.tageZwischen(g.tag, heute()) >= 7; };
function wiegeKarte() {
  const f = R.PERSONEN.filter(wiegenFaellig); if (!f.length) return '';
  return `<form class="warn ganz stapel" data-form="wiegen"><div><h2>Zeit zum Wiegen</h2><p>Einmal pro Woche, am besten morgens vor dem Frühstück. Daraus passt sich der Plan an.</p></div><div class="felder">${f.map(p => `<label class="feld">${name(p)} in kg<input name="${p}" inputmode="decimal" placeholder="${de(R.letztesGewicht(gewichte(p))?.kg || (p === 'mann' ? 80 : 70), 1)}" autocomplete="off"></label>`).join('')}</div><div><button class="knopf voll">Gewicht speichern</button></div></form>`;
}
function anpassKarten() {
  return R.PERSONEN.map(p => {
    const v = R.anpassungsVorschlag(person(p), gewichte(p), heute()); if (!v?.delta) return '';
    const neu = R.basisZiel(person(p), gewichte(p)) + v.delta;
    return `<section class="karte ganz stapel"><h2>Plan für ${name(p)} anpassen?</h2><p>Der Trend der letzten Wochen liegt bei ${v.trend > 0 ? '+' : ''}${de(v.trend, 2)} kg pro Woche, geplant sind ${de(v.ziel, 1)} kg. Vorschlag: ${de(neu)} statt ${de(neu - v.delta)} kcal am Tag.</p><div class="zeile"><button class="knopf voll" data-a="anpassen" data-p="${p}" data-d="${v.delta}">Auf ${de(neu)} kcal ändern</button><button class="text" data-a="anpassen" data-p="${p}" data-d="0">So lassen</button></div></section>`;
  }).join('');
}
const bewertung = (id, esser) => `<div class="noten">${esser.map(p => `<div role="group" aria-label="Bewertung von ${name(p)}"><span>${name(p)}</span><div class="wahl">${[1, 0, -1].map(n => `<button data-a="note" data-p="${p}" data-id="${esc(id)}" data-n="${n}" aria-pressed="${note(p, id) === n}">${NOTE[n]}</button>`).join('')}</div></div>`).join('')}</div>`;
const eingelagert = (t, s) => Object.values(vorrat()).some(v => v.aus === `${t}_${s}`);
const restKnopf = (q, t, s, esser) => { const n = q.n - esser; return n > 0 && !q.r.truhe && !eingelagert(t, s) ? `<div class="zeile rest"><span class="fuell">${n === 1 ? 'Eine Portion bleibt' : `${n} Portionen bleiben`} übrig.</span><button class="knopf" data-a="einlagern" data-id="${esc(q.r.id)}" data-t="${t}" data-s="${s}" data-n="${n}">Einfrieren oder aufheben</button></div>` : ''; };
const LSB = 'essensplan-gefragt', gefragt = () => { try { return JSON.parse(localStorage.getItem(LSB) || '[]'); } catch { return []; } };
// Nach dem Abendessen einmal nach Bewertung und Resten fragen, am nächsten Tag noch einmal
function nachKarte() {
  const tage = [...(new Date().getHours() >= 18 ? [heute()] : []), R.plusTage(heute(), -1)].filter(t => !gefragt().includes(t));
  return tage.map(t => { const l = posten(t, 'abend').filter(x => x.q && !x.q.r.truhe).map(x => ({ ...x, offen: x.esser.filter(p => note(p, x.q.r.id) === undefined || eben.has(p + x.q.r.id)), rest: restKnopf(x.q, t, x.s, x.esser.length) })).filter(x => x.offen.length || x.rest); if (!l.length) return '';
    return `<section class="karte ganz stapel"><div class="zeile"><h2 class="fuell">${t === heute() ? 'Wie war das Abendessen?' : 'Wie war es gestern?'}</h2><button class="text" data-a="nichtFragen" data-t="${t}">Ausblenden</button></div>${l.map(x => `<div class="stapel"><h3>${esc(x.q.r.name)}</h3>${x.offen.length ? bewertung(x.q.r.id, x.offen) : ''}${x.rest}</div>`).join('')}</section>`; }).join('');
}
const eben = new Set(); // gerade bewertet: Knöpfe bleiben bis zum nächsten Seitenwechsel stehen
function auftauKarte() {
  const l = [[heute(), 'heute'], [R.plusTage(heute(), 1), 'morgen']].flatMap(([t, w]) => Object.keys(R.SLOTS).flatMap(s => posten(t, s)).filter(x => x.q?.r.truhe && vorrat()[x.q.r.truhe].ort !== 'kuehl').map(x => `${w === 'heute' ? 'Für heute' : 'Für morgen'}: ${esc(x.q.r.name)}, ${portionenText(x.esser.length)}`));
  return l.length ? `<section class="karte ganz"><h2>Auftauen</h2>${l.map(x => `<p>${x}</p>`).join('')}<p class="klein leise">Am besten über Nacht im Kühlschrank auftauen.</p></section>` : '';
}
// Knopf für eine Beilage zum Abendessen, solange noch keine geplant ist
const beilageKnopf = t => t >= heute() && posten(t, 'abend').some(x => x.q) && !posten(t, 'beilage').length && alleRezepte().some(r => r.art === 'beilage') ? `<div><button class="text klein" data-a="tauschen" data-t="${t}" data-s="beilage">Beilage dazu</button></div>` : '';
function sHeute(t = heute()) {
  if (!/^\d{4}-\d\d-\d\d$/.test(t)) t = heute();
  sichereWoche(R.montag(t));
  const n = tagesNW(t), istHeute = t === heute();
  const ausser = p => { const l = gegessen(p, t), k = gegessenNW(p, t).kcal, fr = frei(p, t) - posten(t, 'beilage').reduce((s, x) => s + x.q.pro[p].kcal, 0), ueber = k - fr;
    const stand = da(p, t) || fr <= 0 ? '' : !l.length ? `Frei für Ungeplantes, z. B. Mittagessen: ${de(fr)} kcal` : ueber > 0 ? `${de(k)} kcal außerdem gegessen, ${de(ueber)} mehr als eingeplant` : `Noch frei: ${de(-ueber)} von ${de(fr)} kcal`;
    return `${stand ? `<p class="klein leise zahl">${stand}</p>` : ''}${l.length ? `<ul class="gegessen">${l.map(([id, x]) => `<li><button data-a="gegessen" data-p="${p}" data-t="${t}" data-id="${esc(id)}" aria-label="${esc(x.name)}, ${de(x.kcal)} kcal, ändern"><span class="fuell">${esc(x.name)}${x.g ? ` <span class="leise klein">${de(x.g)} g</span>` : ''}</span><span class="zahl">${de(x.kcal)} kcal</span></button></li>`).join('')}</ul>` : ''}<button class="text klein" data-a="gegessen" data-p="${p}" data-t="${t}">Außerdem gegessen eintragen</button>`; };
  const bil = R.PERSONEN.map(p => { if (da(p, t)) return `<div class="person"><h3>${name(p)}</h3><p>${da(p, t) === 'weg' ? 'Isst an diesem Tag nicht mit.' : `Nur Frühstück: ${de(fruehNW(p).kcal)} kcal, ${de(fruehNW(p).b)} g Ballaststoffe.`}${gegessen(p, t).length ? ` Zusammen eingetragen: ${de(n[p].kcal)} kcal.` : ''}</p>${ausser(p)}</div>`; const z = ziel(p, t), P = person(p); return `<div class="person"><h3><span>${name(p)}</span>${P.sport ? `<button class="text klein" style="min-height:0" data-a="sport" data-p="${p}" data-t="${t}">${sportKcal(p, t) ? `Sport: ${de(sportKcal(p, t))} kcal` : 'Sport eintragen'}</button>` : ''}</h3>
    ${balken('Kalorien', n[p].kcal, z, 'kcal', 'tuch2')}${balken('Ballaststoffe', n[p].b, 30, 'g', 'ballast')}${balken('Eiweiß', n[p].e, z * 0.2 / 4, 'g', 'eiweiss')}${ausser(p)}</div>`; }).join('');
  const zeile = slot => posten(t, slot).map(x => { const q = x.q, ti = postenTitel(x, slot, t); return q ? `<a class="mahl" href="#/rezept/${encodeURIComponent(q.r.id)}/${t}/${x.s}">${teller(schnitt(q))}<span class="fuell"><span class="leise klein">${ti}, ${herkunft(q)}${q.n > x.esser.length ? `, ${q.n} Portionen` : ''}</span><h3>${esc(q.r.name)}</h3><span class="klein zahl">${x.esser.map(p => `${name(p)} ${de(q.pro[p].kcal)} kcal`).join(', ')}; Ballaststoffe ${x.esser.map(p => `${de(q.pro[p].b)} g`).join(' und ')}</span></span></a>` : `<a class="mahl" href="#/woche/${R.montag(t)}"><span class="fuell"><span class="leise klein">${ti}</span><h3>${x.esser.length ? 'Nichts geplant' : 'Niemand isst mit'}</h3></span></a>`; }).join('');
  return seite(istHeute ? 'Heute' : datum(t, { weekday: 'long' }), datum(t, istHeute ? { weekday: 'long', day: 'numeric', month: 'long' } : undefined),
    `<a class="knopf rund" href="#/heute/${R.plusTage(t, -1)}" aria-label="Vorheriger Tag">${pfeil()}</a><a class="knopf rund" href="#/heute/${R.plusTage(t, 1)}" aria-label="Nächster Tag">${pfeil(1)}</a>`,
    `${einst().personen ? '' : `<section class="warn ganz stapel"><h2>Noch nicht eingerichtet</h2><p>Bis jetzt rechnet die App mit Standardwerten. Lade eure Startdatei oder trage die Werte selbst ein.</p><div class="zeile"><button class="knopf voll" data-a="import">Startdatei laden</button><a class="text" href="#/mehr">Selbst eintragen</a></div></section>`}
    ${istHeute ? auftauKarte() + nachKarte() + wiegeKarte() + anpassKarten() : ''}
    <section class="karte"><h2>${istHeute ? 'Was es heute gibt' : 'Was es gibt'}</h2>${werIsst(t)}
      ${beimFrueh(t).length ? `<a class="mahl" href="#/fruehstueck">${teller(beimFrueh(t).reduce((s, p) => R.plus(s, fruehNW(p), 1 / beimFrueh(t).length), R.nullNW()))}<span class="fuell"><span class="leise klein">Frühstück</span><h3>${fruehListe('frau').length + fruehListe('mann').length ? 'Euer Standardfrühstück' : 'Frühstück eintragen'}</h3><span class="klein zahl">${beimFrueh(t).map(p => `${name(p)} ${de(fruehNW(p).kcal)} kcal`).join(', ')}</span></span></a>` : ''}
      ${['snack', 'abend', 'beilage'].map(zeile).join('')}${beilageKnopf(t)}${zeile('snack2')}
      <p class="leise klein">Die Zahl im Teller ist der Durchschnitt pro Person in kcal.</p></section>
    <section class="karte"><h2>Kalorien und Nährwerte</h2><div class="stapel">${bil}</div>
      <details><summary>Alle Nährwerte des Tages</summary>${nwTabelle((beimFrueh(t).length ? beimFrueh(t) : R.PERSONEN).map(p => [person(p).name, n[p]]))}${R.PERSONEN.some(p => gegessen(p, t).length) ? '<p class="klein leise">Bei „Außerdem gegessen“ zählt nur, was dort bekannt ist. Bei frei eingetragenem Essen fehlen Zucker, gesättigte Fette und Salz.</p>' : ''}</details></section>`, 'zwei');
}
function sWoche(m = R.montag(heute())) {
  if (!/^\d{4}-\d\d-\d\d$/.test(m)) m = heute(); m = R.montag(m);
  sichereWoche(m);
  const vorbei = m < R.montag(heute()), leer = !Object.keys(slots(m)).length;
  return seite(m === R.montag(heute()) ? 'Diese Woche' : 'Woche', `${datum(m)} bis ${datum(R.plusTage(m, 6))}`,
    `<a class="knopf rund" href="#/woche/${R.plusTage(m, -7)}" aria-label="Vorherige Woche">${pfeil()}</a><a class="knopf rund" href="#/woche/${R.plusTage(m, 7)}" aria-label="Nächste Woche">${pfeil(1)}</a>${vorbei ? '' : `<button class="knopf" data-a="neueWoche" data-m="${m}">Neu vorschlagen</button>`}`,
    leer ? `<p class="karte">${vorbei ? 'Für diese Woche gibt es keinen Plan.' : 'Der Plan wird geladen, sobald die Verbindung steht.'}</p>` : `<div class="woche">${TAGE.map((tn, i) => { const t = R.plusTage(m, i), n = tagesNW(t); return `<section class="karte tag ${t === heute() ? 'heute' : ''}"><a href="#/heute/${t}" style="text-decoration:none"><h2 style="margin:0">${tn}, ${datum(t)}</h2><p class="klein leise zahl" style="padding-bottom:.6rem">${R.PERSONEN.map(p => da(p, t) === 'weg' && !gegessen(p, t).length ? `${name(p)} ist nicht da` : `${name(p)} ${de(n[p].kcal)} kcal, ${de(n[p].b)} g Ballaststoffe`).join('<br>')}</p></a>${werIsst(t)}
    ${['snack', 'abend', 'beilage', 'snack2'].flatMap(b => posten(t, b).map(x => ({ ...x, b }))).map(({ s, q, esser, b }) => { const ti = postenTitel({ esser }, b, t); return `<div class="slot">${q ? teller(schnitt(q)) : ''}<a href="${q ? `#/rezept/${encodeURIComponent(q.r.id)}/${t}/${s}` : `#/heute/${t}`}"><small>${ti}${q?.r.truhe ? `, ${herkunft(q)}` : q && q.n > esser.length ? `, ${q.n} Portionen` : ''}</small>${q ? esc(q.r.name) : esser.length ? 'Nichts geplant' : 'Niemand isst mit'}</a><button class="text" data-a="tauschen" data-t="${t}" data-s="${s}" aria-label="${ti} am ${tn} tauschen">Tauschen</button></div>`; }).join('')}${beilageKnopf(t)}</section>`; }).join('')}</div>`);
}
let auswahl = null; // Mehrfachauswahl in der Rezeptübersicht: Set mit Rezept-IDs
const flt = { q: '', art: '', nur: '' };
const noten = id => [...R.PERSONEN.filter(p => note(p, id) !== undefined).map(p => `${name(p)}: ${NOTE[note(p, id)]}`), zuletztText(id)].filter(Boolean).join('. ');
const rezeptZeile = (r, ziel) => { const p = R.portion(r, soll(r.art, heute(), true), lm()), d = R.plus(R.nullNW(), p.gesamt, .5), v = konfliktText(r), wahl = !ziel && auswahl;
  return `${wahl ? `<label class="mahl"><input type="checkbox" class="kreuz" data-wahl="${esc(r.id)}" ${auswahl.has(r.id) ? 'checked' : ''}>` : ziel ? `<button class="mahl" data-a="waehle" data-id="${esc(r.id)}">` : `<a class="mahl" href="#/rezept/${encodeURIComponent(r.id)}">`}${teller(d)}<span class="fuell"><h3>${esc(r.name)}</h3><span class="klein leise">${ART[r.art]}, ${r.min} Min., ${TYP[r.typ]}${fav()[r.id] ? ', Lieblingsgericht' : ''}${r.eigen ? ', eigenes Rezept' : ''}</span><br>${(x => x ? `<span class="klein leise">${x}</span><br>` : '')(noten(r.id))}<span class="klein zahl">Ballaststoffe ${de(d.b)} g, Eiweiß ${de(d.e)} g</span>${v ? `<br><span class="klein" style="color:var(--rot)">${v}</span>` : ''}</span>${wahl ? '</label>' : ziel ? '</button>' : '</a>'}`; };
const gefiltert = () => alleRezepte().filter(r => (!flt.art || r.art === flt.art) && (!flt.q || R.rezeptText(r, lm()).toLowerCase().includes(flt.q.toLowerCase())) &&
  (!flt.nur || (flt.nur === 'fav' ? fav()[r.id] : flt.nur === 'eigen' ? r.eigen : flt.nur === 'veg' ? r.typ === 'veg' : r.min <= 20))).sort((a, b) => !!fav()[b.id] - !!fav()[a.id] || a.name.localeCompare(b.name, 'de'));
const rezeptListe = () => gefiltert().map(r => rezeptZeile(r)).join('') || '<p>Kein Rezept passt dazu. Ändere die Suche oder lege ein eigenes an.</p>';
function sRezepte() {
  const papierkorb = katalog().filter(r => weg()[r.id]).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const f = (k, v, t) => `<button data-a="filter" data-k="${k}" data-v="${v}" aria-pressed="${flt[k] === v}">${t}</button>`;
  return seite('Rezepte', 'Für zwei, umgerechnet auf euren Bedarf', '<a class="knopf" href="#/vorrat">Gefriertruhe und Reste</a><a class="knopf" href="#/neu">Rezept anlegen</a><button class="knopf" data-a="import">Rezepte importieren</button><button class="knopf" data-a="auswahl">' + (auswahl ? 'Auswahl beenden' : 'Mehrere löschen') + '</button>',
    `<section class="karte stapel"><label class="feld">Suche nach Gericht oder Zutat<input id="suche" type="search" value="${esc(flt.q)}"></label>
    <div class="filter">${f('art', 'abend', 'Abendessen')}${f('art', 'snack', 'Snacks')}${f('art', 'beilage', 'Beilagen')}</div><div class="filter">${f('nur', 'fav', 'Lieblingsgerichte')}${f('nur', 'veg', 'Vegetarisch')}${f('nur', 'schnell', 'Bis 20 Min.')}${f('nur', 'eigen', 'Eigene')}</div></section>
    <section class="karte" id="rezeptliste">${rezeptListe()}</section>${auswahl ? `<div class="leiste"><span class="fuell zahl" id="wahlzahl">${auswahl.size} ausgewählt</span><button class="knopf" data-a="alleWahl">Alle in der Liste</button><button class="knopf rot" data-a="loeschenViele" id="wahlweg" ${auswahl.size ? '' : 'disabled'}>Löschen</button></div>` : ''}${papierkorb.length ? `<details class="karte"><summary>Gelöschte Rezepte (${papierkorb.length})</summary><ul class="liste">${papierkorb.map(r => `<li class="zeile"><span class="fuell">${esc(r.name)}</span><button class="text" data-a="zurueck" data-id="${esc(r.id)}">Wiederherstellen</button></li>`).join('')}</ul></details>` : ''}`);
}
let wahlSicht = 'gesamt';
// Rezept mit Mengen: geplant für einen Termin oder allgemein für zwei
function rezeptMengen(id, t, slot) {
  const r = rezept(id); if (!r) return null;
  const basis = String(slot || '').split('_')[0], post = /^\d{4}-\d\d-\d\d$/.test(t || '') && R.SLOTS[basis] ? posten(t, basis).find(x => x.s === slot && x.q?.r.id === id) : null, plan = !!post, esser = plan ? post.esser : R.PERSONEN;
  if (r.truhe) return { r, basis, post, plan, esser };
  const anzahl = plan ? post.q.n : Math.max(esser.length, portionenLokal[id] || 0), P = plan ? post.q : R.portion(r, soll(r.art, heute(), true), lm(), anzahl / esser.length);
  return { r, basis, post, plan, esser, anzahl, P, uebrig: anzahl - esser.length };
}
const zutatenListe = (P, r, zeile) => [...P.zutaten.map(([k, g]) => zeile(k, esc(lm()[k]?.name || k), menge(k, g))), ...(r.wuerz ? [zeile('_w', esc(r.wuerz), '<span class="leise">nach Geschmack</span>')] : [])].join('');
function sRezept(id, t, slot) {
  const M = rezeptMengen(id, t, slot); if (!M) return seite('Rezept nicht gefunden', '', '', '<p class="karte">Das Rezept wurde gelöscht. <a href="#/rezepte">Zu allen Rezepten</a></p>');
  if (M.r.truhe) return sTruhe(M, t, slot);
  const { r, basis, post, plan, esser, anzahl, P, uebrig } = M, ist = fav()[r.id], pfad = [r.id, ...(plan ? [t, slot] : [])].map(encodeURIComponent).join('/');
  const allein = esser.length === 1, sicht = allein ? 'gesamt' : wahlSicht, teil = sicht === 'gesamt' ? 1 : P.anteil[sicht] / P.mehr, d = schnitt(P);
  return seite(esc(r.name), `${plan ? `${postenTitel(post, basis, t)} am ${datum(t, { weekday: 'long', day: 'numeric', month: 'long' })}, ` : `${ART[r.art]}, `}${r.min} Min., ${TYP[r.typ]}`,
    `<button class="knopf herz" data-a="fav" data-id="${esc(r.id)}" aria-pressed="${!!ist}">${ist ? 'Lieblingsgericht' : 'Als Lieblingsgericht merken'}</button>`,
    `<section class="karte stapel"><h2>Nährwerte pro Portion</h2><div class="zeile" style="gap:1.2rem">${teller(d, 'gross', '<small>kcal</small>')}<ul class="legende"><li><i style="background:var(--eiweiss)"></i>Eiweiß ${de(d.e)} g</li><li><i style="background:var(--kh)"></i>Kohlenhydrate ${de(d.kh)} g</li><li><i style="background:var(--fett)"></i>Fett ${de(d.f)} g</li><li><i style="background:var(--ballast)"></i>Ballaststoffe ${de(d.b, 1)} g</li></ul></div>
      ${nwTabelle(esser.map(p => [person(p).name, P.pro[p]]))}<p class="klein leise">Gerundete Durchschnittswerte. Salz aus der Zubereitung ist nicht enthalten.</p></section>
    <section class="karte stapel"><h2>Zutaten für ${uebrig ? `${anzahl} Portionen` : allein ? name(esser[0]) : '2 Personen'}</h2>
      <div class="zeile stufen"><span class="fuell">Portionen kochen</span><button class="knopf rund" data-a="portion" data-d="-1" data-n="${anzahl}" data-min="${esser.length}" data-id="${esc(r.id)}" ${plan ? `data-t="${t}" data-s="${slot}"` : ''} ${uebrig ? '' : 'disabled'} aria-label="Eine Portion weniger">−</button><strong class="zahl" aria-live="polite">${anzahl}</strong><button class="knopf rund" data-a="portion" data-d="1" data-n="${anzahl}" data-min="${esser.length}" data-id="${esc(r.id)}" ${plan ? `data-t="${t}" data-s="${slot}"` : ''} ${anzahl >= MAX_PORTIONEN ? 'disabled' : ''} aria-label="Eine Portion mehr">+</button></div>
      <p class="klein leise">${uebrig ? `${uebrig === 1 ? 'Eine Portion bleibt' : `${uebrig} Portionen bleiben`} übrig, zum Einfrieren oder für Gäste.` : 'Mehr Portionen zum Einfrieren oder für Gäste.'}${plan ? ' Die Einkaufsliste rechnet mit.' : ''}${r.leicht && r.art === 'abend' ? ' Leichtes Abendessen: An dem Tag plant die App einen zweiten Snack ein.' : ''}</p>${allein ? '' : `<div class="wahl">${[['gesamt', 'Zusammen'], ...R.PERSONEN.map(p => [p, person(p).name])].map(([k, n]) => `<button data-a="sicht" data-v="${k}" aria-pressed="${sicht === k}">${esc(n)}</button>`).join('')}</div>`}
      <ul>${P.zutaten.map(([k, g]) => `<li class="zutat"><span>${esc(lm()[k]?.name || k)}</span><span>${menge(k, sicht === 'gesamt' ? g : Math.round(g * teil), sicht !== 'gesamt')}</span></li>`).join('')}${r.wuerz ? `<li class="zutat"><span>${esc(r.wuerz)}</span><span class="leise">nach Geschmack</span></li>` : ''}</ul>
      ${allein && !uebrig ? '' : `<p><strong>Aufteilen:</strong> ${esser.map(p => `${name(p)} ${de(P.anteil[p] / P.mehr * 100)} %`).join(', ')} der fertigen Menge${uebrig ? `, der Rest sind ${uebrig === 1 ? 'eine Portion' : `${uebrig} gleich große Portionen`}` : ''}.</p>`}</section>
    <section class="karte ganz stapel"><div class="zeile"><h2 class="fuell">Zubereitung</h2>${r.schritte?.length ? `<a class="knopf voll" href="#/kochen/${pfad}">Kochansicht starten</a>` : ''}</div><ol class="schritte">${(r.schritte || []).map(s => `<li><span>${esc(mitMenge(s, P.skala))}</span></li>`).join('')}</ol>${[r.tipp, einst().tipps?.[r.id]].filter(Boolean).map(x => `<p class="leise">Tipp: ${esc(x)}</p>`).join('')}
      <div class="zeile">${plan ? `<button class="knopf voll" data-a="tauschen" data-t="${esc(t)}" data-s="${slot}">Gericht tauschen</button>` : `<button class="knopf voll" data-a="einplanen" data-id="${esc(r.id)}">Einplanen</button>`}${r.eigen ? `<a class="knopf" href="#/neu/${encodeURIComponent(r.id)}">Bearbeiten</a>` : ''}${weg()[r.id] ? `<button class="knopf" data-a="zurueck" data-id="${esc(r.id)}">Wiederherstellen</button>` : `<button class="knopf rot" data-a="loeschen" data-id="${esc(r.id)}">Löschen</button>`}</div></section>
    <section class="karte ganz stapel"><h2>Bewertung</h2>${zuletztText(r.id) ? `<p class="leise">${zuletztText(r.id)}</p>` : ''}${bewertung(r.id, R.PERSONEN)}<p class="klein leise">„Gern wieder“ kommt öfter dran. Was eine Person lieber nicht mehr mag, schlägt die App nicht mehr vor. Einplanen könnt ihr es trotzdem.</p>
      ${plan && t <= heute() && restKnopf(P, t, slot, esser.length) || `<div><button class="knopf" data-a="einlagern" data-id="${esc(r.id)}" data-n="${uebrig || 2}">In die Gefriertruhe legen</button></div>`}</section>`, 'zwei');
}
function sTruhe({ r, basis, post, plan, esser }, t, slot) {
  const v = vorrat()[r.truhe], nw = R.plus(R.nullNW(), v.nw || {});
  return seite(esc(r.name), `${plan ? `${postenTitel(post, basis, t)} am ${datum(t, { weekday: 'long', day: 'numeric', month: 'long' })}, ` : ''}${v.ort === 'kuehl' ? 'Rest aus dem Kühlschrank' : 'aus der Gefriertruhe'}`, '',
    `<section class="karte stapel"><h2>Nährwerte pro Portion</h2><div>${teller(nw, 'gross', '<small>kcal</small>')}</div>${v.r ? nwTabelle([['Portion', nw]]) : '<p class="klein leise">Selbst eingetragen, deshalb können Nährwerte fehlen.</p>'}</section>
    <section class="karte stapel"><h2>Zubereitung</h2><ol class="schritte">${v.ort === 'kuehl' ? '' : '<li><span>Über Nacht im Kühlschrank auftauen.</span></li>'}<li><span>Gründlich erhitzen, bis alles durchgehend dampfend heiß ist.</span></li></ol><p>${plan ? `Gebraucht: ${portionenText(esser.length)}. ` : ''}Danach noch frei: ${portionenText(Math.max(0, truheFrei(r.truhe)))}.</p>${truheFrei(r.truhe) < 0 ? '<p class="warn">Der Vorrat reicht nicht für alle geplanten Termine.</p>' : ''}
      <div class="zeile">${plan ? `<button class="knopf voll" data-a="tauschen" data-t="${esc(t)}" data-s="${slot}">Gericht tauschen</button>` : `<button class="knopf voll" data-a="einplanen" data-id="${esc(r.id)}">Einplanen</button>`}${v.r && rezept(v.r) ? `<a class="knopf" href="#/rezept/${encodeURIComponent(v.r)}">Zum Rezept</a>` : ''}<a class="text" href="#/vorrat">Zur Gefriertruhe</a></div></section>`, 'zwei');
}
function sVorrat() {
  const l = truheListe(), karte = (ort, tipp) => { const x = l.filter(v => (v.ort || 'truhe') === ort); return `<section class="karte"><h2>${ORT[ort]}</h2>${x.map(v => { const tage = R.tageZwischen(v.tag, heute()), plan = truheTermine(v.id).filter(y => y.t >= heute()), alt = ort === 'kuehl' ? tage > 2 : tage > 90;
    return `<div class="mahl">${teller(R.plus(R.nullNW(), v.nw || {}))}<div class="fuell"><h3>${esc(v.name)}</h3><p class="klein zahl">${v.frei > 0 ? `Noch ${portionenText(v.frei)} frei` : plan.length ? 'Alles verplant' : 'Aufgegessen'}</p><p class="klein leise">${ort === 'kuehl' ? 'Gekocht' : 'Eingefroren'} am ${datum(v.tag)}${plan.length ? `. Geplant: ${plan.map(y => `${datum(y.t, { weekday: 'short', day: 'numeric', month: 'numeric' })} (${y.n})`).join(', ')}` : ''}</p>${alt && v.frei > 0 ? `<p class="klein" style="color:var(--rot)">${ort === 'kuehl' ? `Schon ${tage} Tage alt, bitte prüfen` : 'Schon über drei Monate, bald aufbrauchen'}</p>` : ''}<div class="zeile">${v.frei > 0 ? `<button class="text" data-a="einplanen" data-id="truhe-${esc(v.id)}">Einplanen</button>` : ''}<button class="text" data-a="vorratAendern" data-id="${esc(v.id)}">Ändern</button></div></div></div>`; }).join('') || `<p>${tipp}</p>`}</section>`; };
  return seite('Gefriertruhe und Reste', 'Fertig gekochte Portionen', '<button class="knopf" data-a="einlagern">Selbst eintragen</button><a class="knopf" href="#/rezepte">Zu den Rezepten</a>',
    karte('truhe', 'Noch nichts eingefroren. Koch bei einem Gericht mehr Portionen, der Rest lässt sich danach hier ablegen.') + karte('kuehl', 'Keine Reste im Kühlschrank.') + '<p class="ganz klein leise">Geplante Portionen aus dem Vorrat stehen nicht auf der Einkaufsliste. Reste im Kühlschrank am besten innerhalb von zwei Tagen essen.</p>', 'zwei');
}
// ---------- Kochansicht ----------
const LSK = 'essensplan-kochen'; let koch = null;
const kochStand = key => { if (koch?.key === key) return koch; try { const x = JSON.parse(localStorage.getItem(LSK)); if (x?.key === key && x.am === heute()) return koch = { ...x, ab: new Set(x.ab) }; } catch {} return koch = { key, i: 0, ab: new Set() }; };
const merkeKoch = () => { try { localStorage.setItem(LSK, JSON.stringify({ ...koch, ab: [...koch.ab], am: heute() })); } catch {} };
function sKochen(id, t, slot) {
  const M = rezeptMengen(id, t, slot); if (!M || M.r.truhe || !M.r.schritte?.length) return sRezept(id, t, slot);
  const { r, plan, esser, anzahl, P } = M, pfad = [r.id, ...(plan ? [t, slot] : [])], st = kochStand(pfad.join('/')), S = r.schritte.map(x => mitMenge(x, P.skala)), n = S.length, i = st.i = Math.min(st.i, n + 1), zurueck = `#/rezept/${pfad.map(encodeURIComponent).join('/')}`;
  const liste = `<ul class="ablage">${zutatenListe(P, r, (k, a, b) => `<li><label class="haken"><input type="checkbox" data-ab="${esc(k)}" ${st.ab.has(k) ? 'checked' : ''}><span class="fuell">${a}</span><span class="zahl">${b}</span></label></li>`)}</ul>`;
  const mitte = i === 0 ? `<h2>Zutaten bereitlegen</h2><p class="leise">Für ${portionenText(anzahl)}</p>${liste}`
    : i <= n ? `<p class="leise">Schritt ${i} von ${n}</p><p class="gross">${esc(S[i - 1])}</p>${K.zeiten(S[i - 1]).length ? `<div class="zeile">${K.zeiten(S[i - 1]).map(z => `<button class="knopf" data-a="timer" data-m="${z}" data-n="Schritt ${i}: ${esc(r.name)}">Timer ${de(z)} Min.</button>`).join('')}</div>` : ''}${i === n ? [r.tipp, einst().tipps?.[r.id]].filter(Boolean).map(x => `<p class="leise">Tipp: ${esc(x)}</p>`).join('') : ''}<details><summary>Zutaten</summary>${liste}</details>`
    : `<h2>Fertig, guten Appetit!</h2>${esser.length > 1 ? `<p><strong>Aufteilen:</strong> ${esser.map(p => `${name(p)} ${de(P.anteil[p] / P.mehr * 100)} %`).join(', ')} der fertigen Menge.</p>` : ''}<h3>Wie hat es geschmeckt?</h3>${bewertung(r.id, esser)}${plan ? restKnopf(P, t, slot, esser.length) : ''}`;
  return seite(esc(r.name), `<span id="wach">${K.wach() ? 'Der Bildschirm bleibt an' : ''}</span>`, `<a class="knopf" href="${zurueck}">Beenden</a>`,
    `<section class="karte stapel kochkarte"><div class="fortschritt" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="${n + 1}" aria-valuenow="${i}"><i style="width:${i / (n + 1) * 100}%"></i></div>${mitte}</section>
    <div class="weiter">${i ? '<button class="knopf" data-a="schritt" data-d="-1">Zurück</button>' : ''}${i <= n ? `<button class="knopf voll" data-a="schritt" data-d="1">${i === 0 ? 'Los geht’s' : i === n ? 'Fertig' : 'Weiter'}</button>` : `<a class="knopf voll" href="#/heute">Zu Heute</a>`}</div>`, 'kochseite');
}
function sFruehstueck() {
  return seite('Frühstück', 'Jeden Tag gleich, Mengen hier änderbar', '', R.PERSONEN.map(p => `<section class="karte stapel"><h2>${name(p)}</h2><form data-form="frueh" data-p="${p}" class="stapel">${fruehListe(p).map(([k, g]) => `<div class="zutatzeile" style="grid-template-columns:1fr 6.5rem;align-items:center"><label for="f-${p}-${esc(k)}">${esc(lm()[k]?.name || k)}</label><input id="f-${p}-${esc(k)}" name="${esc(k)}" inputmode="decimal" value="${de(g)}" aria-label="${esc(lm()[k]?.name)} in Gramm"></div>`).join('')}
    <div class="zutatzeile" style="grid-template-columns:1fr 6.5rem"><select name="_neu" aria-label="Weiteres Lebensmittel">${lmOptionen('', 'Weiteres Lebensmittel')}</select><input name="_g" inputmode="decimal" placeholder="g" aria-label="Menge in Gramm"></div><p class="klein leise">Angaben in Gramm. Mit 0 entfernst du ein Lebensmittel.</p><div><button class="knopf voll">Frühstück speichern</button></div></form></section>`).join('') +
    `<section class="karte ganz"><h2>Nährwerte</h2>${nwTabelle(R.PERSONEN.map(p => [person(p).name, fruehNW(p)]))}</section>`, 'zwei');
}
function einkaufDaten(m) {
  const nur = m === R.montag(heute()) ? R.tageZwischen(m, heute()) : 0, s = {}, w = new Set();
  const dazu = (k, g) => { s[k] = (s[k] || 0) + g; };
  for (let i = nur; i < 7; i++) { const t = R.plusTage(m, i); for (const p of beimFrueh(t)) fruehListe(p).forEach(([k, g]) => dazu(k, g));
    for (const { q } of Object.keys(R.SLOTS).flatMap(x => posten(t, x))) { if (q) { q.zutaten.forEach(([k, g]) => dazu(k, g)); (q.r.wuerz || '').split(',').forEach(z => z.trim() && w.add(z.trim())); } } }
  return { s, w: [...w].sort((a, b) => a.localeCompare(b, 'de')), nur };
}
const kaufMenge = (k, g) => { const f = lm()[k]; if (!f) return `${de(g)} g`; if (f.u && ['Stück', 'Scheibe', 'Zehe'].includes(f.u[0])) { const n = Math.ceil(g / f.u[1] - .01); return `${n} ${n > 1 && { Scheibe: 'Scheiben', Zehe: 'Zehen' }[f.u[0]] || f.u[0]} (${de(g)} g)`; } return g >= 1000 ? `${de(Math.ceil(g / 50) / 20, 2)} kg` : `${de(Math.ceil(g / 5) * 5)} g`; };
function sEinkauf(m = R.montag(heute())) {
  if (!/^\d{4}-\d\d-\d\d$/.test(m)) m = heute(); m = R.montag(m); sichereWoche(m);
  const { s, w, nur } = einkaufDaten(m), d = docs['einkauf-' + m] || {}, ok = d.ok || {}, l = lm();
  const zeile = (k, n, mg) => `<li><label class="haken"><input type="checkbox" data-k="${esc(k)}" data-m="${m}" ${ok[k] ? 'checked' : ''}><span class="fuell">${esc(n)}</span>${mg ? `<span class="klein zahl">${esc(mg)}</span>` : ''}</label></li>`;
  const gr = [...GRUPPEN, ...new Set(Object.keys(s).map(k => l[k]?.gruppe || 'Sonstiges').filter(g => !GRUPPEN.includes(g)))];
  return seite('Einkauf', `${datum(R.plusTage(m, nur))} bis ${datum(R.plusTage(m, 6))}, inklusive Frühstück`,
    `<a class="knopf rund" href="#/einkauf/${R.plusTage(m, -7)}" aria-label="Vorherige Woche">${pfeil()}</a><a class="knopf rund" href="#/einkauf/${R.plusTage(m, 7)}" aria-label="Nächste Woche">${pfeil(1)}</a><button class="knopf" data-a="teilen" data-m="${m}">Liste teilen</button>`,
    `<form class="karte ganz zeile" data-form="extra" data-m="${m}"><label class="feld fuell">Noch etwas dazu<input name="t" autocomplete="off" maxlength="80"></label><button class="knopf voll" style="align-self:end">Hinzufügen</button></form>
    ${Object.keys(d.extra || {}).length ? `<section class="karte"><h2>Selbst ergänzt</h2><ul class="liste">${Object.entries(d.extra).map(([k, n]) => zeile('x_' + k, n)).join('')}</ul><button class="text" data-a="extraWeg" data-m="${m}">Abgehakte entfernen</button></section>` : ''}
    ${gr.map(g => { const e = Object.keys(s).filter(k => (l[k]?.gruppe || 'Sonstiges') === g).sort((a, b) => (l[a]?.name || a).localeCompare(l[b]?.name || b, 'de')); return e.length ? `<section class="karte"><h2>${esc(g)}</h2><ul class="liste">${e.map(k => zeile(k, l[k]?.name || k, kaufMenge(k, s[k]))).join('')}</ul></section>` : ''; }).join('')}
    ${w.length ? `<section class="karte"><h2>Gewürze zum Prüfen</h2><p>${esc(w.join(', '))}</p></section>` : ''}
    ${einst().einkaufshinweis ? `<section class="karte"><h2>Beim Einkauf beachten</h2><p>${esc(einst().einkaufshinweis)}</p></section>` : ''}`, 'zwei');
}
function verlauf(g) {
  const e = Object.entries(g).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-26); if (e.length < 2) return '<p class="leise">Ab dem zweiten Eintrag siehst du hier den Verlauf.</p>';
  const W = 520, H = 190, l = 46, x0 = e[0][0], dx = R.tageZwischen(x0, e.at(-1)[0]) || 1, v = e.map(q => q[1]); let a = Math.min(...v), b = Math.max(...v); if (b - a < 2) { const m = (a + b) / 2; a = m - 1; b = m + 1; }
  const X = t => l + R.tageZwischen(x0, t) / dx * (W - l - 14), Y = k => 14 + (b - k) / (b - a) * (H - 48);
  return `<svg class="verlauf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf von ${de(v[0], 1)} auf ${de(v.at(-1), 1)} Kilogramm">${[a, (a + b) / 2, b].map(k => `<line x1="${l}" x2="${W - 8}" y1="${Y(k)}" y2="${Y(k)}" stroke="var(--rand)"/><text x="${l - 8}" y="${Y(k) + 5}" text-anchor="end" font-size="14" fill="var(--leise)">${de(k, 1)}</text>`).join('')}
  <polyline points="${e.map(([t, k]) => `${X(t)},${Y(k)}`).join(' ')}" fill="none" stroke="var(--tuch2)" stroke-width="3" stroke-linejoin="round"/>${e.map(([t, k]) => `<circle cx="${X(t)}" cy="${Y(k)}" r="4.5" fill="var(--tuch2)"><title>${datum(t)}: ${de(k, 1)} kg</title></circle>`).join('')}
  <text x="${l}" y="${H - 6}" font-size="14" fill="var(--leise)">${datum(x0, { day: 'numeric', month: 'short' })}</text><text x="${W - 10}" y="${H - 6}" text-anchor="end" font-size="14" fill="var(--leise)">${datum(e.at(-1)[0], { day: 'numeric', month: 'short' })}</text></svg>`;
}
function sGewicht() {
  return seite('Gewicht', 'Einmal pro Woche eintragen, der Plan zieht nach', '', wiegeKarte() + anpassKarten() + R.PERSONEN.map(p => { const g = gewichte(p), P = person(p), t = R.trend(g, heute(), null), e = Object.entries(g).sort((a, b) => a[0] < b[0] ? 1 : -1);
    return `<section class="karte stapel"><h2>${name(p)}</h2>${verlauf(g)}<p>${P.schwanger ? 'Schwangerschaft ist eingestellt: Die App schlägt keine Kürzung vor.' : t === null ? 'Für einen Trend braucht die App mindestens drei Einträge über zwei Wochen.' : `Trend: ${t > 0 ? '+' : ''}${de(t, 2)} kg pro Woche, geplant ${de(-P.wochenziel, 1)} kg.`} Tagesziel: ${de(R.basisZiel(P, g))} kcal.</p>
    <form class="eintrag" data-form="gewicht" data-p="${p}"><label class="feld">Datum<input type="date" name="t" value="${heute()}" max="${heute()}" required></label><label class="feld">kg<input name="kg" inputmode="decimal" required autocomplete="off"></label><button class="knopf">Eintragen</button></form>
    ${e.length ? `<details><summary>Alle Einträge</summary><ul class="liste">${e.map(([d, k]) => `<li class="zeile"><span class="fuell">${datum(d, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span class="zahl">${de(k, 1)} kg</span><button class="text" data-a="gewichtWeg" data-p="${p}" data-t="${d}">Löschen</button></li>`).join('')}</ul></details>` : ''}</section>`; }).join(''), 'zwei');
}
const regelText = l => l.map(r => r.wort + (r.ausser?.length ? ' außer ' + r.ausser.join(', ') : '')).join('\n');
const regelListe = t => t.split('\n').map(z => { const [w, a] = z.split(/\s+außer\s+/i); return { wort: w.trim(), ...(a ? { ausser: a.split(',').map(x => x.trim()).filter(Boolean) } : {}) }; }).filter(r => r.wort);
function sMehr() {
  const feld = (P, n, t, extra = '') => `<label class="feld">${t}<input name="${n}" value="${esc(typeof P[n] === 'number' ? String(P[n]).replace('.', ',') : P[n] ?? '')}" ${extra || 'inputmode="decimal"'}></label>`;
  const opt = (v, a, t) => `<option value="${v}" ${v === a ? 'selected' : ''}>${t}</option>`, hak = (P, n, t) => `<label class="haken schalter"><input type="checkbox" name="${n}" ${P[n] ? 'checked' : ''}><span>${t}</span></label>`;
  return seite('Einstellungen', cloud ? (status.nutzer ? `Angemeldet als ${esc(status.nutzer)}${status.synchron ? '' : ', gerade offline'}` : '') : 'Daten liegen nur auf diesem Gerät', cloud ? '<button class="knopf" data-a="abmelden">Abmelden</button>' : '',
    (cloud ? '' : `<section class="warn ganz"><h2>Noch keine gemeinsame Speicherung</h2><p>Trage die Firebase-Werte in config.js ein, damit Änderungen auf allen Geräten erscheinen. Die Anleitung steht in LIESMICH.md. Was du hier schon eingetragen hast, wird beim ersten Anmelden übernommen.</p></section>`) +
    R.PERSONEN.map(p => { const P = person(p), z = R.basisZiel(P, gewichte(p)), bmr = R.grundumsatz(P, R.letztesGewicht(gewichte(p))?.kg); return `<form class="karte stapel" data-form="person" data-p="${p}"><h2>${name(p)}: ${de(z)} kcal am Tag</h2>
      ${feld(P, 'name', 'Name', 'maxlength="30"')}<label class="feld">Kalorienbedarf<select name="modus">${opt('fix', P.modus, 'Feste Zahl')}${opt('rechnen', P.modus, 'Aus Körperdaten berechnen')}</select></label>
      <p class="klein leise" data-zeige="fix" ${P.modus === 'rechnen' ? 'hidden' : ''}>Die App nimmt genau diese Zahl. Körperdaten werden dafür nicht gebraucht.</p><p class="klein leise" data-zeige="rechnen" ${P.modus === 'rechnen' ? '' : 'hidden'}>Die App rechnet aus Alter, Größe, Aktivität und dem letzten Gewicht. Eine feste Zahl gilt nur, wenn du oben „Feste Zahl“ wählst.</p>
      <div class="felder"><div data-zeige="fix" ${P.modus === 'rechnen' ? 'hidden' : ''}>${feld({ ...P, fix: einst().personen?.[p]?.fix ?? z }, 'fix', 'Feste Zahl (kcal)')}</div>${feld(P, 'anpassung', 'Korrektur (kcal)', 'inputmode="text"')}</div>
      <div data-zeige="rechnen" ${P.modus === 'rechnen' ? '' : 'hidden'}><div class="stapel"><h3>Körperdaten</h3><div class="felder">${feld(P, 'alter', 'Alter')}${feld(P, 'groesse', 'Größe (cm)')}${feld(P, 'defizit', 'Abzug fürs Abnehmen')}</div>
      <label class="feld">Aktivität<select name="pal">${[[1.3, 'Sehr wenig'], [1.4, 'Wenig, meist sitzend'], [1.6, 'Mittel, etwas Bewegung'], [1.8, 'Viel, meist auf den Beinen']].map(([v, t]) => opt(v, P.pal, t)).join('')}</select></label>
      <p class="klein leise">${bmr ? `Grundumsatz ${de(bmr)} kcal (Mifflin-St.-Jeor) mal ${de(P.pal, 1)}${P.schwanger ? '' : `, minus ${de(P.defizit)} kcal`}. Das Gewicht kommt vom letzten Wiegen.` : 'Es fehlt noch ein Gewicht, Alter oder Größe. Bis dahin rechnet die App mit der festen Zahl.'}</p></div></div>
      ${feld(P, 'frei', 'Frei für ungeplantes Essen, z. B. Mittagessen (kcal)', `inputmode="numeric" placeholder="automatisch: ${de(frei(p, heute()))}"`)}
      ${hak(P, 'keinFisch', 'Isst keinen Fisch und bekommt dann ein eigenes Gericht')}
      ${feld(P, 'wochenziel', 'Gewünschte Abnahme (kg pro Woche)')}
      ${hak(P, 'sport', 'Sport-Kalorien eintragen können')}${feld(P, 'sportanteil', 'Davon zusätzlich essen (%)')}
      ${P.geschlecht === 'w' ? `${hak(P, 'schwanger', 'Schwangerschaft')}<p class="klein leise">Schaltet Abzug und Kürzungsvorschläge ab und lässt Rezepte mit rohen tierischen Zutaten weg. Einen Kalorienzuschlag am besten mit der Frauenärztin abstimmen.</p>${feld(P, 'zuschlag', 'Zuschlag in der Schwangerschaft (kcal)')}` : ''}
      <div><button class="knopf voll">${name(p)} speichern</button></div></form>`; }).join('') +
    `<form class="karte ganz stapel" data-form="ausschluss"><h2>Kommt nicht auf den Tisch</h2><p>Ein Wort pro Zeile, Ausnahmen nach „außer“. Gesucht wird in Name, Zutaten und Gewürzen. Esst ihr zusammen, gelten alle Listen. Isst nur eine Person, zählen die gemeinsame Liste und ihre eigene.</p>
      <div class="listen">${[['t', 'Für beide', regeln()], ...R.PERSONEN.map(p => ['t_' + p, 'Nur ' + name(p), eigeneRegeln(p)])].map(([n, t, l]) => `<label class="feld">${t}<textarea name="${n}" rows="12">${esc(regelText(l))}</textarea></label>`).join('')}</div><p class="klein leise">Das feste Frühstück ist davon nicht betroffen. Die Liste ersetzt bei Allergien nicht den Blick auf die Packung.</p><div><button class="knopf voll">Listen speichern</button></div></form>
    <section class="karte ganz stapel"><h2>Daten</h2><p>Startdatei, Rezepte und Sicherungen lassen sich hier laden. Die Sicherung enthält alles, auch das Gewicht.</p><div class="zeile"><button class="knopf voll" data-a="import">Datei importieren</button><button class="knopf" data-a="textImport">Text einfügen</button><button class="knopf" data-a="export">Sicherung herunterladen</button></div></section>
    <section class="karte ganz"><h2>Woher die Zahlen kommen</h2><p>Nährwerte sind gerundete Durchschnittswerte je 100 g und können von eurer Marke abweichen. Das Ballaststoffziel von 30 g am Tag folgt der Deutschen Gesellschaft für Ernährung. Als Eiweißziel nimmt die App 20 % der Kalorien. Die App ersetzt keine ärztliche Beratung.</p></section>`, 'zwei');
}
// ---------- Eigenes Rezept ----------
const lmOptionen = (a, leer) => { const l = lm(); return `<option value="">${leer || 'Zutat wählen'}</option>` + [...new Set(Object.values(l).map(x => x.gruppe))].map(g => `<optgroup label="${esc(g)}">${Object.entries(l).filter(x => x[1].gruppe === g).sort((x, y) => x[1].name.localeCompare(y[1].name, 'de')).map(([k, x]) => `<option value="${esc(k)}" ${k === a ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join(''); };
let entwurf = null;
function sNeu(id) {
  const key = id || 'neu';
  if (entwurf?.key !== key) { const r = id && rezept(id); entwurf = r ? { ...structuredClone(r), key } : { key, name: '', art: 'abend', typ: 'veg', min: 30, zutaten: [['', '']], wuerz: '', schritte: [], tipp: '' }; }
  const e = entwurf, o = (v, a, t) => `<option value="${v}" ${v === a ? 'selected' : ''}>${t}</option>`;
  const z = e.zutaten.filter(x => x[0] && zahl(x[1]) > 0).map(x => [x[0], zahl(x[1])]), n = R.plus(R.nullNW(), R.naehr(z, lm()), .5), v = konfliktText({ name: e.name, wuerz: e.wuerz, typ: e.typ, zutaten: z, roh: e.roh });
  return seite(id ? 'Rezept bearbeiten' : 'Rezept anlegen', 'Mengen für 2 Personen, die App rechnet sie auf euren Bedarf um', '',
    `<form class="karte stapel" data-form="rezept" id="rezeptform"><label class="feld">Name<input name="name" value="${esc(e.name)}" required maxlength="100"></label>
    <div class="felder"><label class="feld">Mahlzeit<select name="art">${Object.entries(ART).map(([k, t]) => o(k, e.art, t)).join('')}</select></label><label class="feld">Art<select name="typ">${Object.entries(TYP).map(([k, t]) => o(k, e.typ, t)).join('')}</select></label><label class="feld">Minuten<input name="min" inputmode="numeric" value="${esc(e.min)}"></label></div>
    <h3>Zutaten in Gramm</h3>${e.zutaten.map(([k, g], i) => `<div class="zutatzeile"><select name="k${i}" aria-label="Zutat ${i + 1}">${lmOptionen(k)}</select><input name="g${i}" inputmode="decimal" value="${esc(g)}" placeholder="g" aria-label="Gramm für Zutat ${i + 1}"><button type="button" class="knopf rund" data-a="zutatWeg" data-i="${i}" aria-label="Zutat ${i + 1} entfernen">×</button></div>`).join('')}
    <div class="zeile"><button type="button" class="knopf" data-a="zutatDazu">Zutat hinzufügen</button><button type="button" class="text" data-a="lmNeu">Lebensmittel fehlt in der Liste</button></div>
    <label class="feld">Gewürze<input name="wuerz" value="${esc(e.wuerz)}"></label><label class="feld">Zubereitung, ein Schritt pro Zeile<textarea name="schritte">${esc((e.schritte || []).join('\n'))}</textarea></label><label class="feld">Tipp<input name="tipp" value="${esc(e.tipp)}"></label>
    <label class="haken schalter"><input type="checkbox" name="roh" ${e.roh ? 'checked' : ''}><span>Enthält rohe tierische Zutaten (in der Schwangerschaft ungeeignet)</span></label>
    <label class="haken schalter"><input type="checkbox" name="leicht" ${e.leicht ? 'checked' : ''}><span>Leichtes Abendessen: Mengen so lassen und einen zweiten Snack einplanen</span></label>
    <div class="zeile"><button class="knopf voll">Rezept speichern</button><a class="text" href="#/rezepte" style="display:inline-flex;align-items:center">Abbrechen</a></div></form>
    <section class="karte stapel" id="vorschau"><h2>Pro Portion, wie eingegeben</h2>${nwTabelle([['Hälfte', n]])}${v ? `<p style="color:var(--rot)">${v}</p>` : ''}</section>`, 'zwei');
}
const leseEntwurf = () => { const f = $('#rezeptform'); if (!f) return; const d = new FormData(f); Object.assign(entwurf, { name: d.get('name').trim(), art: d.get('art'), typ: d.get('typ'), min: d.get('min'), wuerz: d.get('wuerz').trim(), schritte: d.get('schritte').split('\n').map(s => s.trim()).filter(Boolean), tipp: d.get('tipp').trim(), roh: !!d.get('roh'), leicht: !!d.get('leicht'), zutaten: entwurf.zutaten.map((_, i) => [d.get('k' + i), d.get('g' + i)]) }); };

function sAnmeldung() { return `<form class="anmeldung stapel" data-form="login"><h1>Essensplan</h1><p>Melde dich an, um euren gemeinsamen Plan zu sehen.</p>${status.fehler ? `<p class="warn" role="alert">${esc(status.fehler)}</p>` : ''}<label class="feld">E-Mail<input type="email" name="mail" autocomplete="username" required></label><label class="feld">Passwort<input type="password" name="pw" autocomplete="current-password" required></label><button class="knopf voll">Anmelden</button></form>`; }

// ---------- Anzeige ----------
const SEITEN = { heute: sHeute, woche: sWoche, rezepte: sRezepte, rezept: sRezept, fruehstueck: sFruehstueck, einkauf: sEinkauf, gewicht: sGewicht, mehr: sMehr, neu: sNeu, vorrat: sVorrat, kochen: sKochen };
let letzte = '', offen = false, zeichnet = false, nochmal = false;
function zeichne() {
  if (zeichnet) { nochmal = true; return; }
  zeichnet = true;
  try {
    do {
      nochmal = false; let teile; try { teile = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); } catch { teile = ['heute']; }
      const [s, ...a] = teile, k = Object.hasOwn(SEITEN, s) ? s : 'heute';
      if (!status.bereit) { app.innerHTML = '<p class="laden">Essensplan wird geladen …</p>'; continue; }
      if (cloud && !status.nutzer) { document.body.classList.remove('app'); app.innerHTML = sAnmeldung(); continue; }
      document.body.classList.add('app');
      const neu = location.hash !== letzte, y = scrollY, auf = neu ? [] : [...app.querySelectorAll('details')].map(d => d.open), fid = !neu && document.activeElement?.id;
      const inhalt = SEITEN[k](...a.filter(Boolean)); if (nochmal) continue; // Daten kamen während des Aufbaus dazu
      const akt = { rezept: a[1] ? 'woche' : 'rezepte', neu: 'rezepte', vorrat: 'rezepte', kochen: 'rezepte', fruehstueck: 'heute' }[k] || k;
      app.innerHTML = inhalt + `<nav aria-label="Hauptnavigation">${Object.entries(NAV).map(([n, t]) => `<a href="#/${n}" ${n === akt ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${icon[n]}</svg>${t}</a>`).join('')}</nav>`;
      [...app.querySelectorAll('details')].forEach((d, i) => { if (auf[i] !== undefined) d.open = auf[i]; });
      scrollTo(0, neu ? 0 : y); if (fid) document.getElementById(fid)?.focus();
      letzte = location.hash; offen = false; const kocht = !!app.querySelector('.kochseite'); document.body.classList.toggle('kocht', kocht); K.wachHalten(kocht, () => { const w = $('#wach'); if (w) w.textContent = 'Der Bildschirm bleibt an'; });
    } while (nochmal);
  } finally { zeichnet = false; }
}
const tippt = () => { const a = document.activeElement; return a && app.contains(a) && a.matches('input:not([type=checkbox]),select,textarea') || (app.querySelector('form[data-schmutz]') && !!location.hash); };
const datenNeu = () => { if (zeichnet) nochmal = true; else if (tippt()) offen = true; else zeichne(); };
const fertig = () => { document.activeElement?.blur?.(); app.querySelectorAll('[data-schmutz]').forEach(f => f.removeAttribute('data-schmutz')); zeichne(); };
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/rezepte')) auswahl = null; eben.clear(); zeichne(); });
app.addEventListener('focusout', () => setTimeout(() => { if (offen && !tippt()) zeichne(); }, 150));
document.addEventListener('visibilitychange', () => { if (!document.hidden && !tippt()) zeichne(); });

// ---------- Aktionen ----------
const zeigeDialog = h => { Scan.stopp(); document.body.append(hw); dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
dlg.addEventListener('close', () => { if (!dlg.open) { Scan.stopp(); document.body.append(hw); } });
const kopf = t => `<div class="zeile"><h2 class="fuell">${t}</h2><button class="text" data-a="zu">Schließen</button></div>`;
const vorratFelder = (v, text = 'Portionen') => `<div class="felder"><label class="feld">${text}<input name="n" inputmode="numeric" required autocomplete="off" value="${v.n}"></label><label class="feld">Wo?<select name="ort">${Object.entries(ORT).map(([k, n]) => `<option value="${k}" ${k === (v.ort || 'truhe') ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="feld">Seit wann?<input type="date" name="tag" required max="${heute()}" value="${v.tag}"></label></div>`;
const vorratLesen = (d, min) => { const n = zahl(d.get('n')), tag = d.get('tag'); return !(Number.isInteger(n) && n >= min && n <= 50) ? void hinweis(`Trage ${min} bis 50 ganze Portionen ein`) : !/^\d{4}-\d\d-\d\d$/.test(tag) || tag > heute() ? void hinweis('Das Datum stimmt nicht') : { n, tag, ort: d.get('ort') }; };
const neueId = () => Date.now().toString(36) + Math.floor(Math.random() * 1e3);
const lmInfo = k => { const f = lm()[k]; return !f ? 'Mit Lebensmittel und Menge rechnet die App die Werte aus.' : `${de(f.w[0])} kcal je 100 g${f.u ? `, 1 ${esc(f.u[0])} sind ${de(f.u[1])} g` : ''}${/^ean-/.test(k) ? ` <button type="button" class="text klein" data-a="lmWerte" data-k="${esc(k)}">Werte ändern</button>` : ''}`; };
const komma = n => n === null || n === undefined ? '' : String(n).replace('.', ',');
// Lebensmittel und Menge füllen Kalorien und Nährwerte aus
function rechneEintrag(f, neuGewaehlt) {
  const x = lm()[f.k.value], g = zahl(f.g.value); if (neuGewaehlt) { $('#lminfo').innerHTML = lmInfo(f.k.value); if (x) f.elements.name.value = x.name; }
  if (!x) return; const n = g > 0 ? R.naehr([[f.k.value, g]], lm()) : null; f.kcal.value = n ? Math.round(n.kcal) : ''; for (const [k] of EXTRA) f.elements[k].value = n ? komma(Math.round(n[k] * 10) / 10) : '';
}
const zeigeProdukt = (key, x, z, titel, text, erneut) => zeigeDialog(`${kopf(titel)}<form class="stapel" data-form="produkt" data-k="${esc(key)}" data-p="${z.p}" data-t="${z.t}" data-id="${esc(z.id || '')}"><p>${text}</p>${erneut ? `<div><button type="button" class="knopf" data-a="erneut" data-code="${erneut}" data-p="${z.p}" data-t="${z.t}" data-id="${esc(z.id || '')}">Noch einmal suchen</button></div>` : ''}<label class="feld">Name<input name="name" required maxlength="60" autocomplete="off" value="${esc(x.name)}"></label><h3>Werte je 100 g</h3><div class="felder">${R.NW.map(([k, n, e], i) => `<label class="feld">${n} (${e})<input name="${k}" inputmode="decimal" autocomplete="off" value="${komma(x.w[i])}" ${['kcal', 'e', 'kh', 'f'].includes(k) ? 'required' : ''}></label>`).join('')}</div><div class="zeile"><button class="knopf voll">Übernehmen</button><button type="button" class="text" data-a="gegessen" data-p="${z.p}" data-t="${z.t}" data-id="${esc(z.id || '')}">Zurück</button></div></form>`);
async function sucheProdukt(code, z) {
  const key = 'ean-' + code; if (docs.lebensmittel?.[key]) return A.gegessen({ ...z, k: key });
  zeigeDialog(`${kopf('Barcode scannen')}<p id="suchlauf" role="status">Produkt ${code} wird gesucht …</p><p class="klein leise">Das kann ein paar Sekunden dauern.</p>`); const hier = $('#suchlauf');
  let x, fehler = false; try { x = await Scan.produkt(code, () => hier.isConnected && dlg.open); } catch { fehler = true; } if (!hier.isConnected || !dlg.open) return;
  const leer = { name: '', w: R.NW.map(() => null) };
  zeigeProdukt(key, x || leer, z, x ? 'Produkt gefunden' : fehler ? 'Suche nicht möglich' : 'Produkt nicht gefunden', x ? `Vergleiche die Werte kurz mit der Packung, sie stammen von Freiwilligen.${x.w[6] === null ? ' Ballaststoffe sind nicht bekannt.' : ''} Nummer: ${code}` : `${fehler ? (navigator.onLine === false ? 'Du bist gerade offline.' : 'Open Food Facts antwortet gerade nicht, auch nach mehreren Versuchen.') : 'Das Produkt fehlt bei Open Food Facts oder hat keine Angaben.'} Trage die Werte von der Packung ein, dann kennt die App es beim nächsten Mal. Gelesene Nummer: ${code}`, fehler && code);
}
let tausch = null;
// Beim Ersatzgericht zählt nur, wer es isst, sonst alle am Tisch
const tauschListe = () => { const [slot, alt] = tausch.s.split('_'), tisch = slot === 'snack2' ? leichtEsser(tausch.t) : amTisch(tausch.t), x = alt && posten(tausch.t, slot).find(y => y.s === tausch.s); return vorschlagbar(x ? x.esser : tisch.length ? tisch : R.PERSONEN, !!alt).filter(r => r.art === artVon(slot)); };
const setzeSlot = (t, s, id) => { const m = R.montag(t); setze(wochenId(m), ['slots', `${R.tageZwischen(m, t)}_${s}`], id); };
// Geplante Termine, deren Gericht wegfällt, bekommen ein anderes
function ersetzeTermine(plan) {
  for (const [m, k] of plan) { const [tag, slot, alt] = k.split('_'); if (alt) { setze(wochenId(m), ['slots', k], undefined); continue; }
    const drin = new Set(Object.values(slots(m))), tisch = amTisch(R.plusTage(m, +tag)), l = ohneFlops(vorschlagbar(tisch.length ? tisch : R.PERSONEN, true).filter(r => r.art === artVon(slot))), frisch = l.filter(r => !drin.has(r.id)), w = frisch.length ? frisch : l; setze(wochenId(m), ['slots', k], w.length ? w[Math.floor(Math.random() * w.length)].id : ''); }
}
let zuLoeschen = [];
function frageLoeschen(ids) {
  if (!ids.length) return; zuLoeschen = ids; const n = ids.flatMap(geplant).length, eins = ids.length === 1;
  zeigeDialog(`${kopf(eins ? 'Rezept löschen?' : `${ids.length} Rezepte löschen?`)}<p>${eins ? `„${esc(rezept(ids[0])?.name)}“ verschwindet` : `Diese Rezepte verschwinden`} auf allen Geräten und ${eins ? 'wird' : 'werden'} nicht mehr vorgeschlagen.${n ? ` ${n === 1 ? 'Ein geplanter Termin bekommt' : `${n} geplante Termine bekommen`} ein anderes Gericht.` : ''} Unter Rezepte kannst du ${eins ? 'es' : 'sie'} wiederherstellen.</p>${eins ? '' : `<ul class="liste" style="margin-top:.6rem">${ids.map(i => `<li style="padding:.35rem 0">${esc(rezept(i).name)}</li>`).join('')}</ul>`}<p style="margin-top:1rem"><button class="knopf rot" data-a="loeschenJa">${eins ? 'Rezept löschen' : `${ids.length} Rezepte löschen`}</button></p>`);
}
const A = {
  zu: () => dlg.close(),
  filter: d => { flt[d.k] = flt[d.k] === d.v ? '' : d.v; zeichne(); },
  portion: d => { const n = Math.min(MAX_PORTIONEN, Math.max(+d.min, +d.n + +d.d)); if (d.t) setzePortionen(d.t, d.s, d.id, n > +d.min ? n : 0); else { portionenLokal[d.id] = n; zeichne(); } app.querySelector(`[data-a=portion][data-d="${d.d}"]:not(:disabled)`)?.focus(); },
  sicht: d => { wahlSicht = d.v; zeichne(); },
  fav: d => { const an = !fav()[d.id]; setze('einstellungen', ['favoriten', d.id], an || undefined); hinweis(an ? 'Als Lieblingsgericht gemerkt' : 'Kein Lieblingsgericht mehr'); },
  neueWoche: d => zeigeDialog(`${kopf('Neue Vorschläge holen?')}<p>Der Plan dieser Woche wird ersetzt, auch selbst gewählte Gerichte. Bereits vergangene Tage bleiben.</p><p style="margin-top:1rem"><button class="knopf voll" data-a="neueWocheJa" data-m="${d.m}">Woche ersetzen</button></p>`),
  neueWocheJa: d => { dlg.close(); if (!status.synchron) return hinweis('Dafür brauchst du eine Internetverbindung'); sichereWoche(d.m, true); hinweis('Neue Vorschläge sind da'); },
  tauschen: d => { tausch = d; const slot = d.s.split('_')[0], l = tauschListe().sort((a, b) => !!fav()[b.id] - !!fav()[a.id] || a.name.localeCompare(b.name, 'de')), x = posten(d.t, slot).find(y => y.s === d.s) || { esser: amTisch(d.t) };
    zeigeDialog(`${kopf(`${postenTitel(x, slot, d.t)} am ${datum(d.t, { weekday: 'long' })}`)}<div class="zeile" style="margin:.5rem 0"><button class="knopf voll" data-a="zufall">Überrasch uns</button><button class="knopf" data-a="waehle" data-id="">${slot === 'beilage' ? 'Keine Beilage' : 'Fällt aus'}</button></div>${(tv => tv.length ? `<h3>Schon gekocht</h3>${tv.map(v => `<button class="mahl" data-a="waehle" data-id="truhe-${esc(v.id)}">${teller(R.plus(R.nullNW(), v.nw || {}))}<span class="fuell"><h3>${esc(v.name)}</h3><span class="klein leise">${ORT[v.ort || 'truhe']}, noch ${portionenText(v.frei)}</span></span></button>`).join('')}<h3 style="margin-top:1rem">Neu kochen</h3>` : '')(truheListe().filter(v => v.frei > 0 && (v.art || 'abend') === artVon(slot) && x.esser.every(p => !konflikt(p, truheRezept('truhe-' + v.id)))))}${l.map(r => rezeptZeile(r, 1)).join('')}`); },
  waehle: d => { if (!reicht(d.id, tausch.t, tausch.s)) return; dlg.close(); setzeSlot(tausch.t, tausch.s, d.id); if (location.hash.startsWith('#/rezept/')) location.hash = d.id ? `#/rezept/${encodeURIComponent(d.id)}/${tausch.t}/${tausch.s}` : '#/heute/' + tausch.t; hinweis(d.id ? 'Gericht getauscht' : 'Mahlzeit gestrichen'); },
  zufall: () => { const drin = new Set(Object.values(slots(R.montag(tausch.t)))), l = ohneFlops(tauschListe()).filter(r => !drin.has(r.id)); if (!l.length) return hinweis('Alle Gerichte sind schon eingeplant'); A.waehle({ id: l[Math.floor(Math.random() * l.length)].id }); },
  einplanen: d => { const r = rezept(d.id); zeigeDialog(`${kopf('Wann soll es das geben?')}<ul class="liste">${[...Array(14).keys()].map(i => { const t = R.plusTage(heute(), i); return `<li><button class="mahl" data-a="einplanenJa" data-id="${esc(d.id)}" data-t="${t}" data-s="${r.art}"><span class="fuell"><h3>${datum(t, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><span class="klein leise">${(q => q ? 'statt ' + esc(q.r.name) : 'noch frei')(posten(t, r.art)[0]?.q)}</span></span></button></li>`; }).join('')}</ul>`); },
  einplanenJa: d => { if (!reicht(d.id, d.t, d.s)) return; dlg.close(); setzeSlot(d.t, d.s, d.id); if (portionenLokal[d.id] > 2) setzePortionen(d.t, d.s, d.id, portionenLokal[d.id]); hinweis('Eingeplant für ' + datum(d.t)); },
  sport: d => zeigeDialog(`${kopf('Sport am ' + datum(d.t))}<form class="stapel" data-form="sport" data-p="${d.p}" data-t="${d.t}"><p>Übernimm die Trainingskalorien aus deiner Sport-App. ${de(person(d.p).sportanteil)} % davon kommen auf das Tagesziel, weil Uhren den Verbrauch oft überschätzen.</p><label class="feld">Kalorien<input name="k" inputmode="numeric" value="${sportKcal(d.p, d.t) || ''}"></label><div><button class="knopf voll">Sport speichern</button></div></form>`),
  gegessen: d => { const x = gegessen(d.p, d.t).find(([id]) => id === d.id)?.[1] || {}, w = k => x[k] === undefined ? '' : String(x[k]).replace('.', ','), neu = !x.name, k0 = d.k || (lm()[x.k] ? x.k : ''), alt = neu && !d.k ? zuletzt(d.p) : [], z = `data-p="${d.p}" data-t="${d.t}" data-id="${esc(d.id || '')}"`;
    zeigeDialog(`${kopf('Außerdem gegessen')}<form class="stapel" data-form="gegessen" ${z}><p>${name(d.p)}, ${datum(d.t, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      ${alt.length ? `<div><h3>Zuletzt gegessen</h3><p class="klein leise">Antippen trägt es noch einmal ein.</p><ul class="gegessen">${alt.map((y, i) => `<li><button type="button" data-a="nochmal" ${z} data-i="${i}"><span class="fuell">${esc(y.name)}${y.g ? ` <span class="leise klein">${de(y.g)} g</span>` : ''}</span><span class="zahl">${de(y.kcal)} kcal</span></button></li>`).join('')}</ul></div><h3>Neu eintragen</h3>` : ''}
      <button type="button" class="knopf" data-a="scannen" ${z}>Barcode scannen</button>
      <div class="eintrag"><label class="feld">Lebensmittel<select name="k">${lmOptionen(k0, 'Ohne Lebensmittel')}</select></label><label class="feld">Menge (g)<input name="g" inputmode="decimal" autocomplete="off" value="${k0 === x.k ? w('g') : ''}"></label></div>
      <p class="klein leise" id="lminfo">${lmInfo(k0)}</p>
      <label class="feld">Was?<input name="name" required maxlength="80" autocomplete="off" value="${esc(d.k ? lm()[d.k]?.name || '' : x.name || '')}"></label><label class="feld">Kalorien (kcal)<input name="kcal" inputmode="decimal" required autocomplete="off" value="${d.k ? '' : w('kcal')}"></label><details ${!d.k && EXTRA.some(([k]) => x[k] !== undefined) ? 'open' : ''}><summary>Nährwerte, wenn bekannt</summary><div class="felder">${EXTRA.map(([k, n]) => `<label class="feld">${n} (g)<input name="${k}" inputmode="decimal" autocomplete="off" value="${d.k ? '' : w(k)}"></label>`).join('')}</div></details><div class="zeile"><button class="knopf voll">Speichern</button>${neu ? '' : `<button type="button" class="knopf rot" data-a="gegessenWeg" ${z}>Löschen</button>`}</div></form>`);
    if (d.k) dlg.querySelector('[name=g]').focus(); },
  nochmal: d => { const x = zuletzt(d.p)[+d.i]; if (!x) return; dlg.close(); setze('gegessen-' + R.montag(d.t), [d.p, d.t, neueId()], eintragRein(x)); fertig(); hinweis(`${x.name} eingetragen`); },
  scannen: d => { const z = `data-p="${d.p}" data-t="${d.t}" data-id="${esc(d.id || '')}"`;
    zeigeDialog(`${kopf('Barcode scannen')}<div class="stapel"><video id="kamera" class="kamera" muted playsinline aria-label="Kamerabild"></video><p id="scantext" role="status">Kamera wird gestartet …</p><form class="eintrag" data-form="ean" ${z}><label class="feld">Oder Nummer unter dem Strichcode<input name="ean" inputmode="numeric" autocomplete="off" required></label><button class="knopf voll">Suchen</button></form><div class="zeile"><button class="knopf" data-a="scanFoto" ${z}>Foto vom Barcode</button><button class="text" data-a="gegessen" ${z}>Zurück</button></div><p class="klein leise">Die Nährwerte kommen von <a href="https://de.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>. Übertragen wird nur die Nummer, das Kamerabild bleibt auf dem Gerät.</p></div>`);
    const v = $('#kamera'), sag = t => { if (v.isConnected) $('#scantext').textContent = t; };
    v.addEventListener('playing', () => sag('Halte den Strichcode mit etwas Abstand waagerecht ins Bild.'), { once: true });
    Scan.kamera(v, c => sucheProdukt(c, d)).catch(e => { if (!v.isConnected) return; Scan.stopp(); v.hidden = true; sag(e.name === 'NotAllowedError' ? 'Die Kamera ist nicht freigegeben. Erlaube sie in den Einstellungen des Browsers oder tippe die Nummer ein.' : e.name === 'NotFoundError' ? 'Hier gibt es keine Kamera. Tippe die Nummer ein.' : 'Die Kamera lässt sich nicht starten. Mach ein Foto oder tippe die Nummer ein.'); }); },
  scanFoto: d => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { if (!i.files[0]) return; hinweis('Foto wird gelesen …'); try { const c = await Scan.foto(i.files[0]); if (c) sucheProdukt(c, d); else hinweis('Kein Strichcode erkannt. Geh näher heran oder tippe die Nummer ein.'); } catch { hinweis('Das Foto lässt sich nicht lesen'); } }; i.click(); },
  erneut: ({ code, ...z }) => sucheProdukt(code, z),
  lmWerte: d => { const f = dlg.querySelector('form'), x = lm()[d.k]; if (x) zeigeProdukt(d.k, { name: x.name, w: x.w }, { ...f.dataset }, 'Werte ändern', 'Frühere Einträge bleiben, wie sie sind.'); },
  gegessenWeg: d => { dlg.close(); setze('gegessen-' + R.montag(d.t), [d.p, d.t, d.id], undefined); fertig(); hinweis('Eintrag gelöscht'); },
  anpassen: d => { const p = d.p; setze('einstellungen', ['personen', p, 'anpassungAm'], heute()); if (+d.d) { setze('einstellungen', ['personen', p, 'anpassung'], (person(p).anpassung || 0) + +d.d); hinweis('Tagesziel geändert'); } },
  gewichtWeg: d => { setze('gewicht', [d.p, d.t], undefined); hinweis('Eintrag gelöscht'); },
  auswahl: () => { auswahl = auswahl ? null : new Set(); zeichne(); },
  alleWahl: () => { const l = gefiltert().map(r => r.id), alle = l.every(id => auswahl.has(id)); l.forEach(id => alle ? auswahl.delete(id) : auswahl.add(id)); zeichne(); },
  loeschen: d => frageLoeschen([d.id]),
  loeschenViele: () => frageLoeschen([...auswahl].filter(id => rezept(id))),
  loeschenJa: () => { const ids = zuLoeschen; dlg.close(); if (!ids.length) return; const plan = ids.flatMap(geplant), ohne = o => Object.fromEntries(Object.entries(o).filter(([k]) => !ids.includes(k)));
    setze('einstellungen', ['geloescht'], { ...weg(), ...Object.fromEntries(ids.map(i => [i, true])) }); if (ids.some(i => fav()[i])) setze('einstellungen', ['favoriten'], ohne(fav()));
    ersetzeTermine(plan);
    auswahl = null; location.hash = '#/rezepte'; zeichne(); hinweis(ids.length === 1 ? 'Rezept gelöscht' : `${ids.length} Rezepte gelöscht`); },
  note: d => { const n = +d.n, an = note(d.p, d.id) !== n; eben.add(d.p + d.id); setze('bewertung', [d.id, d.p], an ? n : undefined); zeichne(); if (an) hinweis(`${name(d.p)}: ${NOTE[n]}`); },
  nichtFragen: d => { try { localStorage.setItem(LSB, JSON.stringify([...gefragt(), d.t].slice(-10))); } catch {} zeichne(); },
  schritt: d => { koch.i = Math.max(0, koch.i + +d.d); merkeKoch(); zeichne(); scrollTo(0, 0); },
  timer: d => { K.starteTimer(+d.m, d.n); },
  einlagern: d => { const r = d.id && rezept(d.id), t = d.t && d.t <= heute() ? d.t : heute();
    zeigeDialog(`${kopf(r ? 'Portionen aufheben' : 'Selbst eintragen')}<form class="stapel" data-form="einlagern" data-id="${esc(d.id || '')}" data-t="${d.t || ''}" data-s="${d.s || ''}">${r ? `<p>${esc(r.name)}</p>` : '<label class="feld">Was ist es?<input name="name" required maxlength="80" autocomplete="off"></label>'}
      ${vorratFelder({ n: d.n || 2, ort: 'truhe', tag: t })}${r ? '' : `<label class="feld">Kalorien pro Portion<input name="kcal" inputmode="decimal" required autocomplete="off"></label><details><summary>Nährwerte pro Portion, wenn bekannt</summary><div class="felder">${EXTRA.map(([k, n]) => `<label class="feld">${n} (g)<input name="${k}" inputmode="decimal" autocomplete="off"></label>`).join('')}</div></details><label class="feld">Wichtigste Zutaten<input name="drin" maxlength="300" autocomplete="off"></label><p class="klein leise">Damit prüft die App, ob etwas davon auf euren Ausschlusslisten steht.</p>`}<div><button class="knopf voll">Speichern</button></div></form>`); },
  vorratAendern: d => { const v = vorrat()[d.id]; zeigeDialog(`${kopf('Ändern')}<form class="stapel" data-form="vorratAendern" data-id="${esc(d.id)}"><label class="feld">Name<input name="name" required maxlength="80" autocomplete="off" value="${esc(v.name)}"></label>${vorratFelder({ ...v, n: truheFrei(d.id) }, 'Noch freie Portionen')}<div class="zeile"><button class="knopf voll">Speichern</button><button type="button" class="knopf rot" data-a="vorratWeg" data-id="${esc(d.id)}">Ist nicht mehr da</button></div></form>`); },
  vorratWeg: d => { const plan = truheTermine(d.id).filter(x => x.t >= heute()); zeigeDialog(`${kopf('Aus dem Vorrat nehmen?')}<p>„${esc(vorrat()[d.id].name)}“ verschwindet aus der Liste.${plan.length ? ` ${plan.length === 1 ? 'Ein geplanter Termin bekommt' : `${plan.length} geplante Termine bekommen`} ein anderes Gericht.` : ''}</p><p style="margin-top:1rem"><button class="knopf rot" data-a="vorratWegJa" data-id="${esc(d.id)}">Aus dem Vorrat nehmen</button></p>`); },
  vorratWegJa: d => { dlg.close(); ersetzeTermine(geplant('truhe-' + d.id)); setze('vorrat', [d.id, 'weg'], true); zeichne(); hinweis('Aus dem Vorrat genommen'); },
  zurueck: d => { setze('einstellungen', ['geloescht', d.id], undefined); zeichne(); hinweis('Rezept wiederhergestellt'); },
  zutatDazu: () => { leseEntwurf(); entwurf.zutaten.push(['', '']); zeichne(); app.querySelector(`[name=k${entwurf.zutaten.length - 1}]`)?.focus(); },
  zutatWeg: d => { leseEntwurf(); entwurf.zutaten.splice(+d.i, 1); if (!entwurf.zutaten.length) entwurf.zutaten.push(['', '']); zeichne(); },
  lmNeu: () => zeigeDialog(`${kopf('Lebensmittel anlegen')}<form class="stapel" data-form="lm"><p>Die Werte je 100 g stehen auf der Packung.</p><label class="feld">Name<input name="name" required maxlength="60"></label><label class="feld">Abteilung<select name="gruppe">${GRUPPEN.map(g => `<option>${esc(g)}</option>`).join('')}</select></label><div class="felder">${R.NW.map(([k, n, e]) => `<label class="feld">${n} (${e})<input name="${k}" inputmode="decimal" ${['kcal', 'e', 'kh', 'f'].includes(k) ? 'required' : ''}></label>`).join('')}</div><div><button class="knopf voll">Lebensmittel speichern</button></div></form>`),
  extraWeg: d => { const e = docs['einkauf-' + d.m] || {}; for (const k in e.extra) if (e.ok?.['x_' + k]) { setze('einkauf-' + d.m, ['extra', k], undefined); setze('einkauf-' + d.m, ['ok', 'x_' + k], undefined); } },
  teilen: async d => { const { s } = einkaufDaten(d.m), ok = docs['einkauf-' + d.m]?.ok || {}, l = lm(), ex = docs['einkauf-' + d.m]?.extra || {};
    const text = ['Einkaufsliste', ...GRUPPEN.flatMap(g => { const e = Object.keys(s).filter(k => (l[k]?.gruppe || 'Sonstiges') === g && !ok[k]); return e.length ? ['', g, ...e.map(k => `- ${l[k]?.name || k}: ${kaufMenge(k, s[k])}`)] : []; }), ...Object.entries(ex).filter(([k]) => !ok['x_' + k]).map(([, n]) => '- ' + n)].join('\n');
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); hinweis('Liste kopiert'); } } catch (e) { if (e.name !== 'AbortError') hinweis('Teilen hat nicht geklappt'); } },
  abmelden: () => abmelden(),
  textImport: () => zeigeDialog(`${kopf('Text einfügen')}<form class="stapel" data-form="textImport"><label class="feld">Rezepttext aus dem Chat mit Claude<textarea name="j" rows="8" required spellcheck="false"></textarea></label><div><button class="knopf voll">Text importieren</button></div></form>`),
  export: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ typ: 'essensplan', daten: docs }, null, 1)], { type: 'application/json' })); a.download = `essensplan-sicherung-${heute()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  import: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { hinweis(importiere(JSON.parse(await i.files[0].text()))); } catch (e) { zeigeDialog(`${kopf('Import nicht möglich')}<p>${esc(e instanceof SyntaxError ? 'Die Datei ist keine gültige JSON-Datei.' : e.message)}</p>`); } }; i.click(); },
};
const istZahl = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
// Prüft die ganze Datei, bevor etwas gespeichert wird
export function importiere(j) {
  if (j?.typ !== 'essensplan' || !j.daten || typeof j.daten !== 'object') throw Error('Das ist keine Datei für den Essensplan.');
  const d = j.daten, neuLm = d.lebensmittel || {}, neuR = d.rezepte || {}, idOk = k => /^[\w-]{1,80}$/.test(k), l = { ...lm(), ...neuLm };
  for (const [k, f] of Object.entries(neuLm)) if (!idOk(k) || !f?.name || !Array.isArray(f.w) || f.w.length !== 8 || !f.w.every(istZahl) || (f.u && !(f.u[1] > 0 && f.u[2] > 0))) throw Error(`Lebensmittel „${f?.name || k}“ ist unvollständig.`);
  const rz = Object.entries(neuR).map(([k, r]) => { const z = (r?.zutaten || []).map(x => Array.isArray(x) ? { k: x[0], g: x[1] } : x);
    if (!idOk(k) || !r?.name || !(ART[r.art] || r.art === 'kalt') || !TYP[r.typ] || !z.length) throw Error(`Rezept „${r?.name || k}“ ist unvollständig.`);
    for (const x of z) if (!Object.hasOwn(l, x.k) || !(istZahl(x.g) && x.g > 0)) throw Error(`Rezept „${r.name}“: Zutat „${x.k}“ ist unbekannt oder hat keine Menge.`);
    return [k, { id: k, name: String(r.name), art: ART[r.art] ? r.art : 'abend', typ: r.typ, min: +r.min || 30, zutaten: z.map(x => ({ k: x.k, g: x.g })), wuerz: String(r.wuerz || ''), schritte: (r.schritte || []).map(String), tipp: String(r.tipp || ''), roh: !!r.roh, leicht: !!r.leicht }]; });
  for (const p of R.PERSONEN) for (const [t, kg] of Object.entries(d.gewicht?.[p] || {})) if (!/^\d{4}-\d\d-\d\d$/.test(t) || !istZahl(kg)) throw Error('Ein Gewichtseintrag ist ungültig.');
  for (const l of [d.einstellungen?.ausschluss, ...Object.values(d.einstellungen?.ausschlussPerson || {})]) if (l && !l.every(r => typeof r?.wort === 'string' && r.wort)) throw Error('Die Ausschlussliste ist ungültig.');
  const extra = Object.entries(d).filter(([k]) => /^gegessen-\d{4}-\d\d-\d\d$/.test(k)).flatMap(([, w]) => R.PERSONEN.flatMap(p => Object.entries(w?.[p] || {}).flatMap(([t, l]) => Object.entries(l || {}).map(([id, x]) => [p, t, id, x]))));
  for (const [, t, id, x] of extra) if (!/^\d{4}-\d\d-\d\d$/.test(t) || !idOk(id) || !eintragOk(x)) throw Error('Ein Eintrag unter „Außerdem gegessen“ ist ungültig.');
  for (const [p, t, id, x] of extra) setze('gegessen-' + R.montag(t), [p, t, id], eintragRein(x));
  const vr = Object.entries(d.vorrat || {}), bw = Object.entries(d.bewertung || {});
  for (const [id, v] of vr) if (!idOk(id) || !v?.name || typeof v.name !== 'string' || !Number.isInteger(v.n) || v.n < 0 || !/^\d{4}-\d\d-\d\d$/.test(v.tag) || !istZahl(v.nw?.kcal) || !Object.values(v.nw).every(istZahl) || (v.ort && !ORT[v.ort])) throw Error('Ein Eintrag in der Gefriertruhe ist ungültig.');
  for (const [id, b] of bw) if (!idOk(id) || !Object.entries(b || {}).every(([p, n]) => R.PERSONEN.includes(p) && [-1, 0, 1].includes(n))) throw Error('Eine Bewertung ist ungültig.');
  for (const [id, v] of vr) setze('vorrat', [id], v); for (const [id, b] of bw) for (const [p, n] of Object.entries(b)) setze('bewertung', [id, p], n);
  for (const [k, f] of Object.entries(neuLm)) setze('lebensmittel', [k], { name: String(f.name), gruppe: String(f.gruppe || 'Sonstiges'), w: f.w, ...(f.u ? { u: f.u } : {}) });
  for (const [k, r] of rz) setze('rezepte', [k], r);
  for (const p of R.PERSONEN) {
    for (const [t, kg] of Object.entries(d.gewicht?.[p] || {})) setze('gewicht', [p, t], kg);
    for (const [t, k] of Object.entries(d.sport?.[p] || {})) if (istZahl(k)) setze('sport', [p, t], k);
    const e = d.einstellungen?.personen?.[p]; if (e) setze('einstellungen', ['personen', p], { ...(einst().personen?.[p] || {}), ...e });
    const f = d.einstellungen?.fruehstueck?.[p]; if (f && Object.entries(f).every(([k, g]) => Object.hasOwn(l, k) && istZahl(g))) setze('einstellungen', ['fruehstueck', p], f);
  }
  for (const [k, t] of Object.entries(d.einstellungen?.tipps || {})) if (idOk(k)) setze('einstellungen', ['tipps', k], String(t));
  if (d.einstellungen?.einkaufshinweis) setze('einstellungen', ['einkaufshinweis'], String(d.einstellungen.einkaufshinweis));
  const wieDatei = d.einstellungen?.ausschlussWieEingegeben ? l => l : grossListe;
  for (const p of R.PERSONEN) if (d.einstellungen?.ausschlussPerson?.[p]) setze('einstellungen', ['ausschlussPerson', p], wieDatei(d.einstellungen.ausschlussPerson[p]));
  if (d.einstellungen?.ausschluss) setze('einstellungen', ['ausschluss'], wieDatei(d.einstellungen.ausschluss));
  for (const k of Object.keys(d.einstellungen?.favoriten || {})) if (idOk(k)) setze('einstellungen', ['favoriten', k], true);
  for (const k of Object.keys(d.einstellungen?.geloescht || {})) if (idOk(k)) setze('einstellungen', ['geloescht', k], true);
  for (const k in d) if (/^(woche|einkauf)-\d{4}-\d\d-\d\d$/.test(k) && d[k] && typeof d[k] === 'object') dokument(k, d[k]);
  zeichne();
  return rz.length ? `${rz.length} ${rz.length === 1 ? 'Rezept' : 'Rezepte'} importiert` : 'Datei importiert';
}
const kgOk = k => k >= 30 && k <= 300;
const F = {
  login: async (f, d) => { const b = f.querySelector('button'); b.disabled = true; try { await anmelden(d.get('mail').trim(), d.get('pw')); } catch (e) { status.fehler = /network/.test(e.code) ? 'Keine Verbindung zum Internet.' : /too-many/.test(e.code) ? 'Zu viele Versuche. Warte ein paar Minuten.' : /credential|password|user|email/.test(e.code) ? 'E-Mail oder Passwort stimmt nicht.' : `Anmeldung fehlgeschlagen (${e.code || e.message}).`; const m = d.get('mail'); zeichne(); const x = app.querySelector('[name=mail]'); if (x) x.value = m; status.fehler = ''; } },
  wiegen: (f, d) => { const e = R.PERSONEN.filter(p => d.get(p)).map(p => [p, zahl(d.get(p))]); if (!e.length || e.some(x => !kgOk(x[1]))) return hinweis('Trage ein Gewicht zwischen 30 und 300 kg ein'); e.forEach(([p, k]) => setze('gewicht', [p, heute()], k)); fertig(); hinweis('Gewicht gespeichert'); },
  gewicht: (f, d) => { const k = zahl(d.get('kg')); if (!kgOk(k)) return hinweis('Trage ein Gewicht zwischen 30 und 300 kg ein'); setze('gewicht', [f.dataset.p, d.get('t')], k); fertig(); hinweis('Gewicht gespeichert'); },
  sport: (f, d) => { const k = Math.round(zahl(d.get('k') || 0)); if (!(k >= 0 && k <= 6000)) return hinweis('Trage Kalorien zwischen 0 und 6.000 ein'); dlg.close(); setze('sport', [f.dataset.p, f.dataset.t], k || undefined); fertig(); hinweis('Sport gespeichert'); },
  gegessen: (f, d) => { const { p, t, id } = f.dataset, x = { name: d.get('name').trim(), kcal: Math.round(zahl(d.get('kcal'))) }, k = d.get('k'), g = zahl(d.get('g')), l = lm()[k];
    if (l && !(g > 0 && g <= 3000)) return hinweis('Trage eine Menge zwischen 1 und 3.000 g ein');
    if (l) { const n = R.naehr([[k, g]], lm()); for (const m of REST_NW) x[m] = Math.round(n[m] * 100) / 100; Object.assign(x, { k, g }); }
    for (const [m] of EXTRA) if (d.get(m).trim()) x[m] = zahl(d.get(m)); else delete x[m];
    if (!x.name) return hinweis('Trage ein, was es war'); if (!(x.kcal > 0 && x.kcal <= 5000)) return hinweis('Trage Kalorien zwischen 1 und 5.000 ein'); if (!eintragOk(x)) return hinweis('Nährwerte bitte zwischen 0 und 500 g');
    dlg.close(); setze('gegessen-' + R.montag(t), [p, t, id || neueId()], eintragRein(x)); fertig(); hinweis('Eingetragen'); },
  einlagern: (f, d) => { const v = vorratLesen(d, 1); if (!v) return; const { id, t, s } = f.dataset, r = id && rezept(id);
    if (r) { const M = rezeptMengen(id, t, s), nw = schnitt(M.P); Object.assign(v, { name: r.name, r: r.id, art: r.art, typ: r.typ, roh: !!r.roh, drin: R.rezeptText(r, lm()), nw: Object.fromEntries(R.NW.map(([k]) => [k, Math.round(nw[k] * 10) / 10])) }); if (M.plan) v.aus = `${t}_${s}`; }
    else { const nw = { kcal: Math.round(zahl(d.get('kcal'))) }; for (const [k] of EXTRA) if (d.get(k).trim()) nw[k] = zahl(d.get(k)); if (!(nw.kcal > 0 && nw.kcal <= 5000) || !Object.values(nw).every(istZahl)) return hinweis('Trage Kalorien zwischen 1 und 5.000 ein, Nährwerte in Gramm'); Object.assign(v, { name: d.get('name').trim(), art: 'abend', drin: d.get('drin').trim(), nw }); if (!v.name) return hinweis('Trage ein, was es ist'); }
    dlg.close(); setze('vorrat', [neueId()], v); fertig(); hinweis(`${portionenText(v.n)} im Vorrat`); },
  vorratAendern: (f, d) => { const v = vorratLesen(d, 0), id = f.dataset.id; if (!v) return; const belegt = vorrat()[id].n - truheFrei(id); dlg.close(); setze('vorrat', [id], { ...vorrat()[id], ...v, n: v.n + belegt, name: d.get('name').trim() || vorrat()[id].name }); fertig(); hinweis('Gespeichert'); },
  ean: (f, d) => { const c = Scan.rein(d.get('ean')); if (!c) return hinweis('Die Nummer stimmt nicht. Sie hat 8 oder 13 Ziffern.'); sucheProdukt(c, { ...f.dataset }); },
  produkt: (f, d) => { const w = R.NW.map(([k]) => zahl(d.get(k) || 0)); if (w.some((n, i) => !(n >= 0 && n <= (i ? 100 : 950)))) return hinweis('Ein Wert ist ungültig. Je 100 g sind höchstens 950 kcal und 100 g möglich.'); const { k, p, t, id } = f.dataset;
    setze('lebensmittel', [k], { name: d.get('name').trim(), gruppe: lm()[k]?.gruppe || 'Sonstiges', w }); A.gegessen({ p, t, id, k }); },
  frueh: (f, d) => { const o = {}; for (const [k, v] of d) if (k[0] !== '_') { const g = zahl(v || 0); if (!(g >= 0 && g <= 2000)) return hinweis('Eine Menge ist ungültig'); if (g) o[k] = g; } const g = zahl(d.get('_g')); if (d.get('_neu') && g > 0) o[d.get('_neu')] = g; setze('einstellungen', ['fruehstueck', f.dataset.p], o); fertig(); hinweis('Frühstück gespeichert'); },
  extra: (f, d) => { const t = d.get('t').trim(); if (!t) return; setze('einkauf-' + f.dataset.m, ['extra', Date.now().toString(36) + Math.floor(Math.random() * 1e3)], t); fertig(); app.querySelector('[name=t]')?.focus(); },
  person: (f, d) => { const p = f.dataset.p, o = { ...(einst().personen?.[p] || {}), geschlecht: STANDARD[p].geschlecht, name: d.get('name').trim() || STANDARD[p].name, modus: d.get('modus'), sport: !!d.get('sport'), keinFisch: !!d.get('keinFisch'), pal: +d.get('pal') };
    const g = { fix: [1200, 5000], anpassung: [-1000, 1000], alter: [18, 110], groesse: [120, 230], defizit: [0, 700], wochenziel: [0, 1], frei: [0, 2000], sportanteil: [0, 100], zuschlag: [0, 700] }, txt = { fix: 'Feste Zahl', anpassung: 'Korrektur', alter: 'Alter', groesse: 'Größe', defizit: 'Abzug', wochenziel: 'Abnahme pro Woche', sportanteil: 'Sportanteil', frei: 'Freie Kalorien', zuschlag: 'Zuschlag' };
    for (const k in g) { if (!d.has(k)) continue; if (!d.get(k).trim()) { delete o[k]; continue; } const n = zahl(d.get(k).replace('−', '-')); if (!(n >= g[k][0] && n <= g[k][1])) return hinweis(`${txt[k]}: bitte ${de(g[k][0])} bis ${de(g[k][1])}`); o[k] = n; }
    if (STANDARD[p].geschlecht === 'w') o.schwanger = !!d.get('schwanger'); setze('einstellungen', ['personen', p], o); fertig(); hinweis('Gespeichert'); },
  ausschluss: (f, d) => { setze('einstellungen', ['ausschlussWieEingegeben'], true); setze('einstellungen', ['ausschluss'], regelListe(d.get('t'))); for (const p of R.PERSONEN) setze('einstellungen', ['ausschlussPerson', p], regelListe(d.get('t_' + p))); fertig();
    const m0 = R.montag(heute()); let n = 0; for (const m of [m0, R.plusTage(m0, 7)]) for (let i = 0; i < 7; i++) { const t = R.plusTage(m, i); if (t >= heute()) for (const slot of Object.keys(R.SLOTS)) { const h = rezept(slots(m)[`${i}_${slot}`]); if (h && amTisch(t).some(p => wortKonflikt(p, h))) n++; } }
    hinweis(n ? `Gespeichert. ${n} geplante Gerichte passen nicht mehr für alle, bitte in der Woche tauschen.` : 'Listen gespeichert'); },
  rezept: () => { leseEntwurf(); const e = entwurf, z = e.zutaten.map(([k, g]) => ({ k, g: zahl(g) })).filter(x => x.k); if (!z.length || z.some(x => !(x.g > 0))) return hinweis('Jede Zutat braucht eine Menge in Gramm'); const id = e.id || 'eigen-' + Date.now().toString(36);
    setze('rezepte', [id], { id, name: e.name, art: e.art, typ: e.typ, min: Math.round(zahl(e.min)) || 30, zutaten: z, wuerz: e.wuerz, schritte: e.schritte, tipp: e.tipp || '', roh: !!e.roh, leicht: !!e.leicht }); entwurf = null; fertig(); location.hash = '#/rezept/' + id; hinweis('Rezept gespeichert'); },
  textImport: (f, d) => { let m; try { m = importiere(JSON.parse(d.get('j'))); } catch (e) { return hinweis(e instanceof SyntaxError ? 'Der Text ist unvollständig. Kopiere ihn noch einmal ganz.' : e.message); } dlg.close(); hinweis(m); },
  lm: (f, d) => { const w = R.NW.map(([k]) => zahl(d.get(k) || 0)); if (w.some(n => !(n >= 0 && n <= 1000))) return hinweis('Ein Wert ist ungültig'); leseEntwurf(); const id = 'e-' + Date.now().toString(36); dlg.close(); if (entwurf) { const i = entwurf.zutaten.findIndex(z => !z[0]); if (i >= 0) entwurf.zutaten[i][0] = id; else entwurf.zutaten.push([id, '']); } setze('lebensmittel', [id], { name: d.get('name').trim(), gruppe: d.get('gruppe'), w }); fertig(); hinweis('Lebensmittel gespeichert'); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a]?.({ ...b.dataset }); else if (e.target === dlg) dlg.close(); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); f.removeAttribute('data-schmutz'); F[f.dataset.form](f, new FormData(f)); });
document.addEventListener('input', e => { const g = e.target.closest('form[data-form=gegessen]'); if (g && ['k', 'g'].includes(e.target.name)) return rechneEintrag(g, e.target.name === 'k'); if (e.target.id === 'suche') { flt.q = e.target.value; $('#rezeptliste').innerHTML = rezeptListe(); return; } const f = e.target.closest('#app form[data-form]'); if (f && f.dataset.form !== 'login') f.dataset.schmutz = ''; });
document.addEventListener('change', e => { const c = e.target; if (c.matches('[data-ab]')) { c.checked ? koch.ab.add(c.dataset.ab) : koch.ab.delete(c.dataset.ab); return merkeKoch(); } if (c.matches('[data-wahl]')) { c.checked ? auswahl.add(c.dataset.wahl) : auswahl.delete(c.dataset.wahl); $('#wahlzahl').textContent = `${auswahl.size} ausgewählt`; $('#wahlweg').disabled = !auswahl.size; return; }
  if (c.matches('select[data-wer]')) { const m = R.montag(c.dataset.t); setze(wochenId(m), ['da', `${R.tageZwischen(m, c.dataset.t)}_${c.dataset.wer}`], c.value || undefined); c.blur(); zeichne(); return hinweis('Mengen und Einkaufsliste angepasst'); }
  if (c.matches('input[data-k]')) return setze('einkauf-' + c.dataset.m, ['ok', c.dataset.k], c.checked || undefined);
  if (c.matches('form[data-form=person] [name=modus]')) { c.form.querySelectorAll('[data-zeige]').forEach(x => { x.hidden = x.dataset.zeige !== c.value; }); return; }
  if (c.closest('#rezeptform')) { leseEntwurf(); const t = document.createElement('div'); t.innerHTML = sNeu(entwurf.key === 'neu' ? undefined : entwurf.key); $('#vorschau').innerHTML = t.querySelector('#vorschau').innerHTML; } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
start(datenNeu); if (!status.bereit) zeichne();
