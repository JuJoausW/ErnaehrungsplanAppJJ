// Gemeinsamer Datenspeicher: Firestore, wenn config.js ausgefüllt ist, sonst localStorage.
import { firebaseConfig } from '../config.js';
const LS = 'ernaehrungsplaner';
export const cloud = !!firebaseConfig.apiKey;
export const docs = {};           // id -> Inhalt
export const status = { bereit: false, synchron: !cloud, nutzer: null, fehler: '' };
let melde = () => {}, fb = null, stop = null;
const ersetze = neu => { for (const k in docs) delete docs[k]; Object.assign(docs, neu); };
const lokalLesen = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } };
const lokalSchreiben = () => { try { localStorage.setItem(LS, JSON.stringify(docs)); return true; } catch { return false; } };
const kopie = o => JSON.parse(JSON.stringify(o));

export async function start(cb) {
  melde = cb;
  if (!cloud) { ersetze(lokalLesen()); status.bereit = true; return melde(); }
  try {
    const [app, auth, fs] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(`../firebase/firebase-${m}.js`)));
    const a = app.initializeApp(firebaseConfig);
    const db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    fb = { auth, fs, db, konto: auth.getAuth(a) };
    auth.onAuthStateChanged(fb.konto, n => {
      stop?.(); stop = null; status.nutzer = n?.email || null; status.synchron = false;
      if (!n) { ersetze({}); status.bereit = true; return melde(); }
      status.bereit = false; melde();
      let erste = true;
      stop = fs.onSnapshot(fs.collection(db, 'haushalt'), { includeMetadataChanges: true }, async s => {
        const neu = {}; s.forEach(d => { neu[d.id] = d.data(); });
        ersetze(neu); status.fehler = ''; status.bereit = true; status.synchron = !s.metadata.fromCache;
        if (erste && status.synchron) { // vorher nur lokal genutzt: Daten einmalig übernehmen
          erste = false;
          if (s.empty) { const alt = lokalLesen(); if (Object.keys(alt).length) { for (const id in alt) dokument(id, alt[id]); try { localStorage.removeItem(LS); } catch {} return; } }
        }
        melde();
      }, e => {
        status.bereit = true;
        status.fehler = e.code === 'permission-denied' ? 'Dieses Konto hat keinen Zugriff. Prüfe die UID in den Firestore-Regeln.' : 'Verbindung zur Datenbank fehlgeschlagen (' + e.code + ').';
        melde();
      });
    });
  } catch (e) {
    status.bereit = true; status.fehler = 'Firebase konnte nicht geladen werden. Prüfe die Internetverbindung und config.js.'; melde();
  }
}
const schreibfehler = e => { status.fehler = 'Speichern fehlgeschlagen (' + (e.code || e.message) + ').'; melde(); };

// Setzt genau ein Feld; andere Felder bleiben unberührt, damit gleichzeitige Änderungen sich nicht überschreiben.
// wert === undefined löscht das Feld.
export function setze(id, pfad, wert) {
  let o = docs[id] ||= {}; const alt = pfad.slice(0, -1), letzt = pfad.at(-1);
  for (const k of alt) o = (o[k] && typeof o[k] === 'object') ? o[k] : (o[k] = {});
  if (wert === undefined) delete o[letzt]; else o[letzt] = wert === null ? null : kopie(wert);
  if (!cloud) { if (!lokalSchreiben()) status.fehler = 'Der Browser lässt kein Speichern zu.'; }
  else if (fb && status.nutzer) {
    const { fs, db } = fb;
    const daten = pfad.reduceRight((v, k) => ({ [k]: v }), wert === undefined ? fs.deleteField() : kopie(wert));
    fs.setDoc(fs.doc(db, 'haushalt', id), daten, { mergeFields: [new fs.FieldPath(...pfad)] }).catch(schreibfehler);
  }
  melde();
}
export function dokument(id, inhalt) {
  docs[id] = kopie(inhalt);
  if (!cloud) lokalSchreiben();
  else if (fb && status.nutzer) fb.fs.setDoc(fb.fs.doc(fb.db, 'haushalt', id), docs[id]).catch(schreibfehler);
  melde();
}
export const anmelden = (mail, pw) => fb.auth.signInWithEmailAndPassword(fb.konto, mail, pw);
export const abmelden = () => fb.auth.signOut(fb.konto);
