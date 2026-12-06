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
    const last = ultima(sh), n = last + 1;
    sh.getRange(last, 1).copyTo(sh.getRange(n, 1));      // formule colonna A
    sh.getRange(last, 9, 1, 2).copyTo(sh.getRange(n, 9, 1, 2)); // formule colonne I:J
    let m = b.m;
    if (a === 'pay') {
      const c = cfg() || { reg: [], carte: {} };
      const hit = (c.reg || []).find(r => new RegExp(r[0], 'i').test(b.esercente));
      m = { t: fmt(new Date()), tipo: 'SPESE', cat: hit ? hit[1] : 'Acquisti ', desc: b.esercente, amt: Math.abs(+String(b.importo).replace(',', '.')), conto: (c.carte || {})[b.carta] || 'Conto intesa' };
    }
    sh.getRange(n, 3, 1, 6).setValues([riga(m)]);
    return { row: n };
  }
  if (a === 'set') { sh.getRange(b.row, 3, 1, 6).setValues([riga(b.m)]); return { row: b.row }; }
  if (a === 'del') { sh.getRange(b.row, 3, 1, 6).clearContent(); return { ok: 1 }; }
  if (a === 'cfg') {
    const s = SpreadsheetApp.getActive().getSheetByName(TAB) || SpreadsheetApp.getActive().insertSheet(TAB);
    s.getRange('A1').setValue(JSON.stringify(b.cfg));
    return { ok: 1 };
  }
  return { err: 'azione' };
}
