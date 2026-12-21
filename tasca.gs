// Tasca: backup sul foglio Spese + ricezione dei pagamenti Apple Pay.
// Va incollato in un progetto Apps Script NUOVO collegato al foglio (Estensioni > Apps Script),
// così il vecchio script e il vecchio Comando Rapido non cambiano.
// Proprietà script richiesta: KEY (la chiave segreta). Distribuzione: app web, esegui come me, accesso chiunque.
const FOGLIO = 'TRANSAZIONI', TAB = 'Tasca';

const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const tz = () => SpreadsheetApp.getActive().getSpreadsheetTimeZone();
const fmt = d => d instanceof Date ? Utilities.formatDate(d, tz(), "yyyy-MM-dd'T'HH:mm:ss") : String(d);
// L'ora va riletta nello stesso fuso in cui fmt() la scrive (quello del foglio), non in quello del progetto.
const data = s => Utilities.parseDate((s + ':00').slice(0, 19), tz(), "yyyy-MM-dd'T'HH:mm:ss");

function doPost(e) {
  const b = JSON.parse(e.postData.contents);
  if (b.key !== PropertiesService.getScriptProperties().getProperty('KEY')) return out({ err: 'chiave' });
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return out(run(b)); } finally { l.releaseLock(); }
}

function cfg() {
  const s = SpreadsheetApp.getActive().getSheetByName(TAB);
  return s && s.getRange('A1').getValue() ? JSON.parse(s.getRange('A1').getValue()) : null;
}

// Prima riga libera = sotto l'ultima con una data in colonna C.
function ultima(sh) {
  const c = sh.getRange(1, 3, sh.getLastRow(), 1).getValues();
  for (let i = c.length - 1; i >= 0; i--) if (c[i][0] !== '') return i + 1;
  return 1;
}
const riga = m => [data(m.t), m.tipo, m.cat, m.desc, m.amt, m.conto];

// Ogni movimento ha un codice scritto come nota nella cella della data (colonna C): la nota segue la riga se il foglio viene ordinato o si inseriscono righe.
const RE_ID = /id:([\w-]+)/;
const nuovoId = () => Utilities.getUuid().slice(0, 13);
const idNota = n => (String(n).match(RE_ID) || [])[1];
function marca(sh, row, id) {
  const c = sh.getRange(row, 3), altro = c.getNote().replace(RE_ID, '').trim();
  c.setNote((altro ? altro + '\n' : '') + 'id:' + id);
}
function trova(sh, id) {
  if (!id) return 0;
  const r = sh.getRange(1, 3, sh.getLastRow(), 1), v = r.getValues(), n = r.getNotes();
  for (let i = 0; i < n.length; i++) if (v[i][0] !== '' && idNota(n[i][0]) === id) return i + 1;
  return 0;
}

// Categoria dalle regole; una regola scritta male viene saltata invece di bloccare il pagamento.
function categoria(reg, testo) {
  const hit = (reg || []).find(r => { try { return new RegExp(r[0], 'i').test(testo); } catch (e) { return false; } });
  return hit ? hit[1] : 'Acquisti ';
}

function scrivi(sh, m) {
  const last = ultima(sh), n = last + 1;
  sh.getRange(last, 1).copyTo(sh.getRange(n, 1));             // formule colonna A
  sh.getRange(last, 9, 1, 2).copyTo(sh.getRange(n, 9, 1, 2)); // formule colonne I:J
  sh.getRange(n, 3, 1, 6).setValues([riga(m)]);
  marca(sh, n, m.id || nuovoId());
  return n;
}

// PayPal: ricevuta in Gmail -> riga nel foglio. Trigger a tempo (ogni 15 minuti) su paypal().
// Importo e negozio si leggono con regex (le ricevute PayPal hanno sempre lo stesso schema); id già letti in proprietà PP.
const numero = t => { const n = t.replace(/[^\d.,]/g, ''); return +(/,\d{1,2}$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '')); };
function paypal() {
  const P = PropertiesService.getScriptProperties(), fatti = JSON.parse(P.getProperty('PP') || '[]');
  const c = cfg() || { reg: [], carte: {} }, sh = SpreadsheetApp.getActive().getSheetByName(FOGLIO);
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try {
    GmailApp.search('from:(paypal.it OR paypal.com) newer_than:3d').forEach(t => t.getMessages().forEach(m => {
      const id = m.getId(), a = m.getPlainBody().match(/(?:You paid|Hai pagato)\s*€?\s*([\d.,]+)/i);
      if (fatti.includes(id) || !a) return;
      const neg = ((m.getSubject().match(/(?:Payment to|pagamento a)\s+(.+?)\s*$/i) || [])[1] || 'PayPal').trim();
      scrivi(sh, { t: fmt(m.getDate()), tipo: 'SPESE', cat: categoria(c.reg, neg), desc: neg, amt: numero(a[1]), conto: (c.carte || {}).PayPal || 'Conto intesa' });
      fatti.push(id);
    }));
  } finally { l.releaseLock(); }
  P.setProperty('PP', JSON.stringify(fatti.slice(-300)));
}

function run(b) {
  const sh = SpreadsheetApp.getActive().getSheetByName(FOGLIO);
  const a = b.a || (b.importo !== undefined ? 'pay' : '');
  if (a === 'dump') {
    const n = sh.getLastRow(), v = sh.getRange(1, 3, n, 6).getValues(), col = sh.getRange(1, 3, n, 1), note = col.getNotes(), rows = [], visti = {};
    let nuove = 0;
    v.forEach((r, i) => {
      if (!(r[0] instanceof Date) || r[4] === '' || r[1] === '') return;
      let id = idNota(note[i][0]);
      if (!id || visti[id]) { // righe scritte a mano o copiate
        const altro = note[i][0].replace(RE_ID, '').trim();
        id = nuovoId(); note[i][0] = (altro ? altro + '\n' : '') + 'id:' + id; nuove++;
      }
      visti[id] = 1;
      rows.push({ row: i + 1, id, t: fmt(r[0]), tipo: r[1], cat: r[2], desc: r[3], amt: Math.abs(+r[4]), conto: r[5] });
    });
    if (nuove) col.setNotes(note); // una scrittura sola: la prima volta le righe sono centinaia
    return { rows, cfg: cfg() };
  }
  if (a === 'add' || a === 'pay') {
    let m = b.m;
    if (a === 'pay') {
      const c = cfg() || { reg: [], carte: {} };
      // Il Comando Rapido manda l'importo come testo formattato ("14,85 €"); se non si legge, il valore grezzo resta nella descrizione.
      const amt = numero(String(b.importo)) || 0;
      m = { t: fmt(new Date()), tipo: 'SPESE', cat: categoria(c.reg, b.esercente), desc: amt ? b.esercente : b.esercente + ' (importo ricevuto: "' + b.importo + '")', amt, conto: (c.carte || {})[b.carta] || 'Conto intesa' };
    }
    const gia = trova(sh, m.id); // risposta persa e richiesta ripetuta: niente doppioni
    if (gia) sh.getRange(gia, 3, 1, 6).setValues([riga(m)]);
    return { row: gia || scrivi(sh, m) };
  }
  // set/del cercano il codice; `row` serve solo alla vecchia versione dell'app, che non lo manda.
  if (a === 'set') {
    const row = b.id ? trova(sh, b.id) : b.row;
    if (!row) return { row: scrivi(sh, { ...b.m, id: b.id }) }; // cancellato nel foglio ma modificato in app: lo riscrivo
    sh.getRange(row, 3, 1, 6).setValues([riga(b.m)]);
    return { row };
  }
  if (a === 'del') {
    const row = b.id ? trova(sh, b.id) : b.row;
    if (row) { sh.getRange(row, 3, 1, 6).clearContent(); sh.getRange(row, 3).clearNote(); }
    return { ok: 1 };
  }
  if (a === 'quote') { // prezzi di Borsa Italiana (ticker tipo SWDA.MI) letti da Yahoo Finance
    const tk = (b.t || []).slice(0, 10), q = {};
    UrlFetchApp.fetchAll(tk.map(t => ({ url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t) + '?range=1d&interval=1d', headers: { 'User-Agent': 'Mozilla/5.0' }, muteHttpExceptions: true })))
      .forEach((r, i) => { try { const m = JSON.parse(r.getContentText()).chart.result[0].meta; q[tk[i]] = { p: m.regularMarketPrice, t: m.regularMarketTime }; } catch (e) {} });
    return { q };
  }
  if (a === 'cfg') {
    const s = SpreadsheetApp.getActive().getSheetByName(TAB) || SpreadsheetApp.getActive().insertSheet(TAB);
    s.getRange('A1').setValue(JSON.stringify(b.cfg));
    return { ok: 1 };
  }
  return { err: 'azione' };
}
