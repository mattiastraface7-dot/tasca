// Prova lo script del foglio (tasca.gs) con un foglio finto, insieme alla fusione dell'app: node test-sync.js
const assert = require('assert'), vm = require('vm'), fs = require('fs');
const { unisci, firma } = require('./calc.js');

const righe = [], note = []; // righe[i] = celle A..J della riga i+1
const cella = (r, c) => (righe[r - 1] || [])[c - 1] ?? '';
const scrivi = (r, c, v) => { (righe[r - 1] = righe[r - 1] || [])[c - 1] = v; };
const range = (r, c, nr = 1, nc = 1) => {
  const tab = f => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => f(r + i, c + j)));
  const api = {
    getValues: () => tab(cella), getNotes: () => tab((x, y) => y === 3 ? note[x - 1] || '' : ''),
    getNote: () => note[r - 1] || '', setNote: v => { note[r - 1] = v; }, clearNote: () => { note[r - 1] = ''; },
    setNotes: v => v.forEach((l, i) => { note[r - 1 + i] = l[0]; }),
    setValues: v => v.forEach((l, i) => l.forEach((x, j) => scrivi(r + i, c + j, x))),
    clearContent: () => tab((x, y) => scrivi(x, y, '')), copyTo: () => {},
  };
  return api;
};
const sh = { getRange: range, getLastRow: () => { let n = righe.length; while (n && !(righe[n - 1] || []).some(x => x !== '' && x != null)) n--; return n || 1; } };
let u = 0;
const g = { Date, JSON, Math, String, Object, RegExp, SpreadsheetApp: { getActive: () => ({ getSheetByName: n => n === 'TRANSAZIONI' ? sh : null, getSpreadsheetTimeZone: () => 'x' }) },
  Utilities: { getUuid: () => 'uuid-' + String(++u).padStart(4, '0') + '-zzzzzzz', formatDate: d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19), parseDate: s => new Date(s) } };
vm.createContext(g); vm.runInContext(fs.readFileSync(__dirname + '/tasca.gs', 'utf8') + ';globalThis.run = run;', g);
const run = b => JSON.parse(JSON.stringify(g.run(b)));

const M = (desc, amt, extra) => ({ t: '2026-12-01T10:00:00', tipo: 'SPESE', cat: 'Treno', desc, amt, conto: 'Conto intesa', ...extra });
const Data = vm.runInContext('Date', g);
scrivi(1, 3, 'DATA'); // intestazione
[['a mano', 1], ['seconda', 2]].forEach(([d, a], i) => range(2 + i, 3, 1, 6).setValues([[new Data(2026, 11, 1 + i, 9), 'SPESE', 'Treno', d, a, 'Conto intesa']]));
const dump = () => run({ a: 'dump' }).rows;
const per = d => dump().find(r => r.desc === d);

// Le righe scritte a mano ricevono un codice stabile.
const A = per('a mano').id, B = per('seconda').id;
assert(A && B && A !== B); assert.strictEqual(per('a mano').id, A);
// Riordino del foglio: la modifica segue il codice, non il numero di riga.
[righe[1], righe[2]] = [righe[2], righe[1]]; [note[1], note[2]] = [note[2], note[1]];
run({ a: 'set', id: A, row: 2, m: M('a mano', 9) });
assert.strictEqual(per('a mano').amt, 9); assert.strictEqual(per('seconda').amt, 2);
// Aggiunta ripetuta: nessun doppione, resta l'ultima versione.
run({ a: 'add', m: M('nuova', 3, { id: 'l1' }) }); run({ a: 'add', m: M('nuova', 4, { id: 'l1' }) });
assert.strictEqual(dump().filter(r => r.id === 'l1').length, 1); assert.strictEqual(per('nuova').amt, 4);
// L'ultima riga cancellata a mano e riusata: il nuovo pagamento ha un codice nuovo.
range(4, 3, 1, 6).clearContent();
run({ a: 'pay', importo: '14,85 €', esercente: 'Trainline', carta: 'x' });
assert.notStrictEqual(per('Trainline').id, 'l1'); assert.strictEqual(per('Trainline').amt, 14.85);
// Riga copiata: la copia prende un codice diverso.
const n = sh.getLastRow(); righe[n] = [...righe[n - 1]]; note[n] = note[n - 1];
assert.strictEqual(new Set(dump().map(r => r.id)).size, dump().length);
// Cancellazione per codice; codice sconosciuto = ok, senza toccare altro.
const prima = dump().length; assert.deepStrictEqual(run({ a: 'del', id: 'non-esiste', row: 2 }), { ok: 1 }); assert.strictEqual(dump().length, prima);
run({ a: 'del', id: B }); assert(!per('seconda'));
// Modifica in app di un movimento cancellato nel foglio: viene riscritto.
run({ a: 'set', id: B, m: M('seconda', 5) }); assert.strictEqual(per('seconda').id, B);
// Vecchia app (solo numero di riga).
run({ a: 'set', row: per('a mano').row, m: M('a mano', 11) }); assert.strictEqual(per('a mano').id, A); assert.strictEqual(per('a mano').amt, 11);

// Fusione nell'app: nuove righe, modifiche e cancellazioni del foglio; restano le modifiche non inviate.
const fo = dump();
const app = [{ ...fo[0], amt: 999 }, { id: 'vecchio', row: 99, desc: 'cancellata nel foglio' }, { ...fo[1], amt: 77, dirty: 1 }, { id: 'l9', desc: 'appena aggiunta', dirty: 1 }];
const { lista } = unisci(app, fo, []);
assert.strictEqual(lista.find(m => m.id === fo[0].id).amt, fo[0].amt);
assert.strictEqual(lista.find(m => m.id === fo[1].id).amt, 77);
assert(!lista.some(m => m.id === 'vecchio')); assert(lista.some(m => m.id === 'l9')); assert.strictEqual(lista.length, fo.length + 1);
assert(!unisci(app, fo, [{ id: fo[2].id }]).lista.some(m => m.id === fo[2].id)); // cancellata in app, non ancora inviata
// Passaggio dalla vecchia versione: codici diversi, stesso numero di movimenti, nessuno perso.
const vecchi = fo.map(r => ({ ...r, id: 'r' + r.row }));
assert.strictEqual(unisci(vecchi, fo).persi, 0); assert.strictEqual(unisci(vecchi, fo).lista.length, fo.length);
assert(unisci(Array.from({ length: 500 }, (_, i) => ({ id: 'x' + i })), []).persi === 500);
// I prezzi non contano come modifica della configurazione.
assert.strictEqual(firma({ url: 'a', key: 'b', etf: [{ t: 'S', p: 1 }] }), firma({ url: 'c', etf: [{ t: 'S', p: 2 }] }));
console.log('ok sync');
