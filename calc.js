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

  // Flusso di cassa di un conto nel periodo `pre` (prefisso della data: 'AAAA-MM', 'AAAA', '' = sempre): entrate (redditi, interessi), uscite (spese), altri (trasferimenti, risparmi).
  const flusso = (movs, n, pre = '', dal = '') => {
    const r = { entrate: 0, uscite: 0, altri: 0 };
    for (const m of movs) {
      const g = m.t.slice(0, 10);
      if (!m.t.startsWith(pre) || g < dal) continue;
      for (const [c, d] of effetti(m)) {
        if (c !== n) continue;
        if (m.tipo === 'SPESE') r.uscite += d;
        else if (m.tipo === 'REDDITO' || (m.tipo === 'RISPARMI' && d > 0 && /^interess/i.test(m.desc || ''))) r.entrate += d;
        else r.altri += d;
      }
    }
    for (const k in r) r[k] = Math.round(r[k] * 100) / 100;
    return r;
  };

  return { effetti, saldi, storico, flusso };
})();
if (typeof module !== 'undefined') module.exports = Calc;
