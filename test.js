const assert = require('assert');
const { saldi } = require('./calc.js');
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
