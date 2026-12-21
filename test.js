const assert = require('assert');
const { saldi, storico, flusso } = require('./calc.js');
const conti = [
  { n: 'Conto intesa', iniz: 100, dal: '2026-01-01' },
  { n: 'Deposito Trade Rep', iniz: 0, dal: null },
  { n: 'PAC FINECO', iniz: 0, dal: null },
  { n: 'Contanti', iniz: 20, dal: '2026-01-01' },
];
const m = (t, tipo, conto, amt, desc = '') => ({ t, tipo, conto, amt, desc });
const r = saldi([
  m('2025-12-31T10:00:00', 'SPESE', 'Conto intesa', 999),            // prima di "dal": ignorata
  m('2025-12-31T10:00:00', 'RISPARMI', 'PAC FINECO', 50),            // Fineco sì, Intesa no
  m('2026-01-05T10:00:00', 'SPESE', 'Conto intesa', 10),
  m('2026-01-06T10:00:00', 'RISPARMI', 'PAC FINECO', 50),            // Intesa -50, Fineco +50
  m('2026-01-07T10:00:00', 'RISPARMI', 'Deposito Trade Rep', 30),    // Intesa -30, TR +30
  m('2026-01-08T10:00:00', 'RISPARMI', 'Deposito Trade Rep', 1, 'Interessi'), // solo TR
  m('2026-01-09T10:00:00', 'TRASFERIMENTO', 'Contanti → Conto intesa', 5),
  m('2026-01-10T10:00:00', 'REDDITO', 'Contanti', 7),
], conti);
assert.deepStrictEqual(r, { 'Conto intesa': 100 - 10 - 50 - 30 + 5, 'Deposito Trade Rep': 31, 'PAC FINECO': 100, Contanti: 20 - 5 + 7 });
console.log('ok', r);

// Lo storico finisce sul saldo e rispetta "dal".
const mm = [m('2025-12-31T10:00:00', 'SPESE', 'Conto intesa', 999), m('2026-01-05T10:00:00', 'SPESE', 'Conto intesa', 10), m('2026-01-06T10:00:00', 'RISPARMI', 'PAC FINECO', 50)];
const s1 = storico(mm, [conti[0]]);
assert.deepStrictEqual(s1, { start: 100, pts: [['2026-01-05T10:00:00', 90], ['2026-01-06T10:00:00', 40]] });
const s2 = storico(mm, conti);
assert.strictEqual(s2.pts[s2.pts.length - 1][1], Object.values(saldi(mm, conti)).reduce((a, b) => a + b, 0));
console.log('ok storico');

// Flusso di cassa: entrate, uscite, altri (trasferimenti e risparmi); somma = variazione del saldo.
const fl = flusso(mm.concat([m('2026-01-07T10:00:00', 'REDDITO', 'Conto intesa', 30), m('2026-01-08T10:00:00', 'TRASFERIMENTO', 'Contanti → Conto intesa', 5)]), 'Conto intesa', '2026-01');
assert.deepStrictEqual(fl, { entrate: 30, uscite: -10, altri: -50 + 5 });
console.log('ok flusso');

// Curva morbida: passa per i punti e tra due punti resta nel loro intervallo (niente saldi inventati).
const { morbida } = require('./calc.js');
const pti = [[0, 100], [10, 100], [20, 20], [30, 25], [40, 90], [50, 90], [60, 0]], d = morbida(pti);
const seg = [...d.matchAll(/C([^C]+)/g)].map(x => x[1].trim().split(' ').map(Number));
assert.strictEqual(seg.length, pti.length - 1);
seg.forEach(([, c1, , c2, x, y], i) => {
  const [a, b] = [pti[i][1], y];
  assert.strictEqual(x, pti[i + 1][0]); assert.strictEqual(y, pti[i + 1][1]);
  for (let t = 0; t <= 1; t += .05) { const v = (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b; assert(v >= Math.min(a, b) - .01 && v <= Math.max(a, b) + .01, `fuori intervallo nel tratto ${i}`); }
});
console.log('ok curva');

// Tastierino dell'importo.
const { tastiera, importo, catDef, eliminaCat } = require('./calc.js');
const digita = s => [...s].reduce((a, t) => tastiera(a, t), '');
assert.strictEqual(digita('1485'), '1485');
assert.strictEqual(digita('14,85'), '14,85');
assert.strictEqual(digita('14,855'), '14,85');       // massimo due decimali
assert.strictEqual(digita('0005'), '5');              // niente zeri iniziali
assert.strictEqual(digita(',5'), '0,5');
assert.strictEqual(digita('1,2,3'), '1,23');          // una sola virgola
assert.strictEqual(digita('12<<<'), '');
assert.strictEqual(digita('12345678'), '1234567');    // massimo 7 cifre intere
assert.strictEqual(importo('14,85'), 14.85);
assert.strictEqual(importo(''), 0);
assert.strictEqual(importo('0,'), 0);
console.log('ok tastierino');

// Ogni categoria di partenza ha un'icona; quelle di prima mantengono il colore di prima.
const DEF_CAT = ['alimentari', 'Benzina', 'veicolo', 'Abbonamenti', 'Bar, Caffè, ristorante', 'Salute', 'elettronica e accessori', 'Acquisti ', 'Stipendio', 'Regali', 'PAC', 'Fondo di Emergenza', 'Affitto'];
for (const c of DEF_CAT) assert.ok(catDef(c), 'senza icona: ' + c);
assert.deepStrictEqual(catDef('alimentari'), ['k-spesa', 'cart']);
assert.deepStrictEqual(catDef('Benzina'), ['k-veh', 'fuel']);
assert.deepStrictEqual(catDef('Acquisti '), ['k-acq', 'bag']);
assert.strictEqual(catDef('Qualcosa di nuovo'), null);
console.log('ok icone categorie');

// Eliminare una categoria: movimenti, pianificati e regole passano alla destinazione; budget e icona spariscono.
{
  const m = [{ id: 1, tipo: 'SPESE', cat: 'Regali ' }, { id: 2, tipo: 'SPESE', cat: 'bar' }, { id: 3, tipo: 'TRASFERIMENTO', cat: 'Trasferimento' }];
  const cfg = { cat: ['bar', 'Regali'], bud: { Regali: 50, bar: 20 }, ico: { regali: ['gift', 'k-aff'] }, pian: [{ id: 'a', cat: 'regali' }], reg: [['ikea', 'Regali'], ['x', 'bar']], url: 'u' };
  const r0 = eliminaCat(m, cfg, 'regali');
  assert.ok(r0.errore && r0.usi === 3 && r0.m === m, 'serve una destinazione se la categoria è usata');
  const r = eliminaCat(m, cfg, 'regali', 'bar');
  assert.deepStrictEqual(r.m.map(x => x.cat), ['bar', 'bar', 'Trasferimento']);
  assert.ok(r.m[0].dirty && !r.m[1].dirty && r.spostati === 1);
  assert.deepStrictEqual(r.cfg.cat, ['bar']); assert.deepStrictEqual(r.cfg.bud, { bar: 20 }); assert.deepStrictEqual(r.cfg.ico, {});
  assert.strictEqual(r.cfg.pian[0].cat, 'bar'); assert.deepStrictEqual(r.cfg.reg, [['ikea', 'bar'], ['x', 'bar']]); assert.strictEqual(r.cfg.url, 'u');
  const v = eliminaCat([], { cat: ['Vuota', 'bar'], bud: {}, pian: [], reg: [] }, 'vuota');
  assert.ok(!v.errore && v.usi === 0 && v.cfg.cat.length === 1);
  assert.ok(eliminaCat(m, cfg, 'regali', 'Regali').errore, 'non si sposta su se stessa');
  console.log('ok elimina categoria');
}

// Configurazione su due dispositivi: nessuno cancella le scelte dell'altro.
{
  const { fondiCfg } = require('./calc.js');
  const base = { cat: ['a', 'b', 'Vacanze'], ico: { b: ['x', 'k-aff'] }, bud: { a: 10 }, pian: [1], liq: 5 };
  // il foglio ha l'icona nuova di c (scelta dal telefono); l'iPad ha solo tolto "Vacanze" e cambiato i pianificati
  const rem = { ...base, ico: { b: ['x', 'k-aff'], c: ['y', 'k-reg'] }, cat: ['a', 'b', 'Vacanze', 'c'] };
  const loc = { ...base, cat: ['a', 'b'], pian: [1, 2], url: 'u' };
  const r = fondiCfg(base, loc, rem);
  assert.deepStrictEqual(r.ico, { b: ['x', 'k-aff'], c: ['y', 'k-reg'] });
  assert.deepStrictEqual(r.cat, ['a', 'b', 'c']); assert.deepStrictEqual(r.pian, [1, 2]); assert.strictEqual(r.liq, 5); assert.ok(!('url' in r));
  // icona cambiata e icona tolta qui, budget cambiato dall'altra parte
  const r2 = fondiCfg(base, { ...base, ico: { c: ['z', 'k-vac'] } }, { ...base, bud: { a: 20 } });
  assert.deepStrictEqual(r2.ico, { c: ['z', 'k-vac'] }); assert.deepStrictEqual(r2.bud, { a: 20 });
  // senza base: le mie icone si aggiungono, non sostituiscono
  assert.deepStrictEqual(fondiCfg(null, { ico: { a: [1, 2] }, cat: ['q'] }, { ico: { b: [3, 4] }, cat: ['w'] }).ico, { a: [1, 2], b: [3, 4] });
  assert.deepStrictEqual(fondiCfg(null, { cat: ['q'] }, { cat: ['w'] }).cat, ['w', 'q']);
  console.log('ok unione config');
}

// Analisi spese: totali, percentuali per categoria e per conto, confronto col periodo prima.
{
  const { analisiSpese } = require('./calc.js');
  const m = [
    { tipo: 'SPESE', amt: 60, cat: 'Cibo', desc: 'Conad', conto: 'Contanti', t: '2026-12-02T10:00' },
    { tipo: 'SPESE', amt: 30, cat: 'cibo ', desc: 'conad', conto: 'Conto intesa', t: '2026-12-02T20:00' },
    { tipo: 'SPESE', amt: 10, cat: 'Treno', desc: 'Trenitalia', conto: 'Conto intesa', t: '2026-12-09T08:00' },
    { tipo: 'SPESE', amt: 50, cat: 'Cibo', desc: 'Conad', conto: 'Contanti', t: '2026-11-05T08:00' },
    { tipo: 'REDDITO', amt: 1000, cat: 'Stipendio', t: '2026-12-01T08:00', conto: 'Conto intesa' },
    { tipo: 'TRASFERIMENTO', amt: 500, cat: 'Trasferimento', t: '2026-12-03T08:00', conto: 'A → B' }];
  const r = analisiSpese(m, '2026-12', '2026-12', '2026-12-10');
  assert.strictEqual(r.tot, 100); assert.strictEqual(r.n, 3); assert.strictEqual(r.entrate, 1000);
  assert.deepStrictEqual(r.cat.map(c => [c.nome, c.v, Math.round(c.pct)]), [['Cibo', 90, 90], ['Treno', 10, 10]]);
  assert.deepStrictEqual(r.conto.map(c => [c.nome, c.v]), [['Conto intesa', 40], ['Contanti', 60]].sort((a, b) => b[1] - a[1]));
  assert.deepStrictEqual(r.dove[0].nome, 'Conad'); assert.strictEqual(r.dove[0].n, 2);
  assert.strictEqual(r.prima, 50); assert.strictEqual(Math.round(r.variaz), 100);
  assert.strictEqual(r.mediaGiorno, 10); assert.strictEqual(r.serie.length, 31); assert.strictEqual(r.serie[1].v, 90);
  assert.deepStrictEqual(r.gmax, ['2026-12-02', 90]); assert.strictEqual(r.sett[2], 100); // mercoledì
  const t = analisiSpese(m, '', '2026-12', '2026-12-10');
  assert.strictEqual(t.tot, 150); assert.strictEqual(t.mesiN, 2); assert.strictEqual(t.serie.length, 2); assert.strictEqual(t.prima, null);
  assert.strictEqual(analisiSpese([], '2026-12', '2026-12', '2026-12-10').tot, 0);
  console.log('ok analisi spese');
}

// Spese fisse e proiezione di fine mese.
{
  const { analisiSpese, fissaDef, proiezione } = require('./calc.js');
  assert.ok(fissaDef('Affitto') && fissaDef('Abbonamenti') && fissaDef('Treno') && !fissaDef('alimentari'));
  assert.ok(!fissaDef('Affitto', { affitto: 0 }) && fissaDef('alimentari', { alimentari: 1 }));
  const m = [{ tipo: 'SPESE', amt: 480, cat: 'Affitto', desc: 'Affitto', conto: 'x', t: '2026-12-01T09:00' }, { tipo: 'SPESE', amt: 20, cat: 'alimentari', desc: 'Conad', conto: 'x', t: '2026-12-02T09:00' }];
  const r = analisiSpese(m, '2026-12', '2026-12', '2026-12-10', c => fissaDef(c));
  assert.strictEqual(r.fisse.tot, 480); assert.strictEqual(r.fisse.varTot, 20); assert.strictEqual(Math.round(r.fisse.pct), 96); assert.strictEqual(r.fisse.cat[0].nome, 'Affitto');
  // novembre: 480 il giorno 1 e 100 il giorno 20; ottobre: 480 il 1 e 200 il 25. A metà dicembre (giorno 10) restano da spendere 100 e 200 -> media 150
  const h = [...m, { tipo: 'SPESE', amt: 480, t: '2026-11-01T09:00' }, { tipo: 'SPESE', amt: 100, t: '2026-11-20T09:00' }, { tipo: 'SPESE', amt: 480, t: '2026-10-01T09:00' }, { tipo: 'SPESE', amt: 200, t: '2026-10-25T09:00' }];
  const p = proiezione(h, '2026-12', '2026-12-10');
  assert.strictEqual(p.speso, 500); assert.strictEqual(p.stima, 650); assert.strictEqual(p.media, 630); assert.strictEqual(p.mesi, 2);
  assert.strictEqual(p.cur.length, 10); assert.strictEqual(p.rif.length, 31); assert.strictEqual(p.rif[0], 480); assert.strictEqual(p.rif[30], 630);
  assert.strictEqual(proiezione(m, '2026-12', '2026-12-10'), null);
  console.log('ok fisse e proiezione');
}

// Interessi del conto deposito: 2,5% fino al 22/12, 2,75% dal 23/12, ritenuta 26%.
{
  const { interessi } = require('./calc.js');
  const m = [{ tipo: 'RISPARMI', amt: 3000, desc: 'Versamento', conto: 'Deposito Trade Rep', t: '2026-11-15T10:00' }];
  const tassi = [['2000-01-01', 2.5], ['2026-12-23', 2.75]], c = { n: 'Deposito Trade Rep', iniz: 0, dal: null };
  const r = interessi(m, c, tassi, '2026-12-24');
  const near = (a, b, e = 0.005) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
  near(r.perGiorno, 3000 * .0275 / 365, 1e-9); near(r.saldo, 3000, 1e-9); assert.strictEqual(r.tasso, 2.75);
  near(r.lordo, 22 * 3000 * .025 / 365 + 1 * 3000 * .0275 / 365); near(r.netto, r.lordo * .74);
  near(r.fineLordo, 22 * 3000 * .025 / 365 + 9 * 3000 * .0275 / 365); assert.strictEqual(r.giorniMese, 31);
  near(r.prec.lordo, 16 * 3000 * .025 / 365); assert.strictEqual(r.prec.mese, '2026-11'); assert.strictEqual(r.prossimo, null);
  assert.deepStrictEqual(interessi(m, c, tassi, '2026-12-10').prossimo, ['2026-12-23', 2.75]);
  near(interessi([], c, tassi, '2026-12-10').lordo, 0);
  // gli interessi accreditati ("Interessi" su RISPARMI) fanno parte del saldo; un versamento a metà mese conta dal giorno stesso
  const m2 = [...m, { tipo: 'RISPARMI', amt: 1000, desc: 'Versamento', conto: 'Deposito Trade Rep', t: '2026-12-10T10:00' }];
  near(interessi(m2, c, tassi, '2026-12-10').lordo, 9 * 3000 * .025 / 365); // il giorno 10 non è ancora maturato
  near(interessi(m2, c, tassi, '2026-12-11').lordo, 9 * 3000 * .025 / 365 + 4000 * .025 / 365);
  near(interessi(m, c, tassi, '2026-12-01').lordo, 0); // il 1° non c'è ancora nulla
  console.log('ok interessi');
}
