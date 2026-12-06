const assert = require('assert');
const { saldi, storico } = require('./calc.js');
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
