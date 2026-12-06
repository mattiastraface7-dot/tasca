// Tasca: backup sul foglio Spese + ricezione dei pagamenti Apple Pay.
// Va incollato in un progetto Apps Script NUOVO collegato al foglio (Estensioni > Apps Script),
// così il vecchio script e il vecchio Comando Rapido non cambiano.
// Proprietà script richiesta: KEY (la chiave segreta). Distribuzione: app web, esegui come me, accesso chiunque.
const FOGLIO = 'TRANSAZIONI', TAB = 'Tasca';

const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const tz = () => SpreadsheetApp.getActive().getSpreadsheetTimeZone();
const fmt = d => d instanceof Date ? Utilities.formatDate(d, tz(), "yyyy-MM-dd'T'HH:mm:ss") : String(d);
const data = s => { const [a, b] = s.split('T'), [y, mo, d] = a.split('-'), [h, mi, se] = b.split(':'); return new Date(+y, mo - 1, +d, +h, +mi, +(se || 0)); };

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

function scrivi(sh, m) {
  const last = ultima(sh), n = last + 1;
  sh.getRange(last, 1).copyTo(sh.getRange(n, 1));             // formule colonna A
  sh.getRange(last, 9, 1, 2).copyTo(sh.getRange(n, 9, 1, 2)); // formule colonne I:J
  sh.getRange(n, 3, 1, 6).setValues([riga(m)]);
  return n;
}

// PayPal: ricevuta in Gmail -> riga nel foglio. Trigger a tempo (ogni 15 minuti) su paypal().
// Importo e negozio si leggono con regex (le ricevute PayPal hanno sempre lo stesso schema); id già letti in proprietà PP.
const numero = t => { const n = t.replace(/[^\d.,]/g, ''); return +(/,\d{2}$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '')); };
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
      const hit = (c.reg || []).find(r => new RegExp(r[0], 'i').test(neg));
      scrivi(sh, { t: fmt(m.getDate()), tipo: 'SPESE', cat: hit ? hit[1] : 'Acquisti ', desc: neg, amt: numero(a[1]), conto: (c.carte || {}).PayPal || 'Conto intesa' });
      fatti.push(id);
    }));
  } finally { l.releaseLock(); }
  P.setProperty('PP', JSON.stringify(fatti.slice(-300)));
}

function run(b) {
  const sh = SpreadsheetApp.getActive().getSheetByName(FOGLIO);
  const a = b.a || (b.importo !== undefined ? 'pay' : '');
  if (a === 'dump') {
    const v = sh.getRange(1, 3, sh.getLastRow(), 6).getValues(), rows = [];
    v.forEach((r, i) => {
      if (r[0] instanceof Date && r[4] !== '' && r[1] !== '') rows.push({ row: i + 1, t: fmt(r[0]), tipo: r[1], cat: r[2], desc: r[3], amt: Math.abs(+r[4]), conto: r[5] });
    });
    return { rows, cfg: cfg() };
  }
  if (a === 'add' || a === 'pay') {
    let m = b.m;
    if (a === 'pay') {
      const c = cfg() || { reg: [], carte: {} };
      const hit = (c.reg || []).find(r => new RegExp(r[0], 'i').test(b.esercente));
      m = { t: fmt(new Date()), tipo: 'SPESE', cat: hit ? hit[1] : 'Acquisti ', desc: b.esercente, amt: Math.abs(+String(b.importo).replace(',', '.')), conto: (c.carte || {})[b.carta] || 'Conto intesa' };
    }
    return { row: scrivi(sh, m) };
  }
  if (a === 'set') { sh.getRange(b.row, 3, 1, 6).setValues([riga(b.m)]); return { row: b.row }; }
  if (a === 'del') { sh.getRange(b.row, 3, 1, 6).clearContent(); return { ok: 1 }; }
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
