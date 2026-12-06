// Logica dei saldi, pura e testabile (node test.js).
// Modello del foglio Spese: PAC e depositi Trade Republic escono dal conto Intesa.
const Calc = (() => {
  const INTESA = 'Conto intesa';

  // Effetto di un movimento sui conti: [[conto, delta], ...]
  const effetti = m => {
    const a = +m.amt, c = m.conto;
    switch (m.tipo) {
      case 'SPESE': return [[c, -a]];
      case 'REDDITO': return [[c, a]];
      case 'RISPARMI':
        if (c === INTESA) return [[c, -a]];
        if (/^interess/i.test(m.desc || '')) return [[c, a]];
        return [[INTESA, -a], [c, a]];
      case 'TRASFERIMENTO': {
        const [da, a2] = c.split(' → ');
        return [[da, -a], [a2, a]];
      }
    }
    return [];
  };

  // Saldo = iniziale + movimenti dal giorno `dal` del conto (null = tutti).
  const saldi = (movs, conti) => {
    const r = Object.fromEntries(conti.map(c => [c.n, +c.iniz || 0]));
    const dal = Object.fromEntries(conti.map(c => [c.n, c.dal || '']));
    for (const m of movs)
      for (const [c, d] of effetti(m))
        if (c in r && m.t.slice(0, 10) >= dal[c]) r[c] += d;
    for (const c in r) r[c] = Math.round(r[c] * 100) / 100;
    return r;
  };

  // Storico del saldo di uno o più conti: valore iniziale + punti [data, saldo dopo il movimento].
  const storico = (movs, conti) => {
    const c = Object.fromEntries(conti.map(x => [x.n, x]));
    let b = conti.reduce((s, x) => s + (+x.iniz || 0), 0);
    const start = Math.round(b * 100) / 100, pts = [];
    for (const m of [...movs].sort((x, y) => x.t < y.t ? -1 : 1))
      for (const [n, d] of effetti(m))
        if (c[n] && m.t.slice(0, 10) >= (c[n].dal || '')) { b += d; pts.push([m.t, Math.round(b * 100) / 100]); }
    return { start, pts };
  };

  return { effetti, saldi, storico };
})();
if (typeof module !== 'undefined') module.exports = Calc;
