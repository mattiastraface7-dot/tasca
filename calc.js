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

  // Dopo l'invio delle modifiche il foglio fa fede: l'app prende le sue righe e tiene solo ciò che non è ancora partito.
  const unisci = (locali, righe, del = []) => {
    const via = new Set(del.map(d => d.id).filter(Boolean)), attesa = new Map(locali.filter(m => m.dirty).map(m => [m.id, m]));
    const lista = righe.filter(r => !via.has(r.id)).map(r => attesa.get(r.id) || { ...r, sid: 1 }), ci = new Set(righe.map(r => r.id));
    for (const m of attesa.values()) if (!ci.has(m.id)) lista.push(m);
    return { lista, persi: Math.max(0, locali.length - attesa.size - righe.length) };
  };

  // Impronta della configurazione, senza chiave e senza prezzi (cambiano da soli).
  const firma = c => JSON.stringify({ ...c, url: undefined, key: undefined, etf: c.etf && c.etf.map(e => ({ ...e, p: 0 })) });

  // Curva morbida per i grafici: passa per tutti i punti [x, y] (x crescente) senza mai superarli, quindi non disegna saldi mai esistiti (cubica monotona).
  const morbida = p => {
    const n = p.length, s = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
    const m = p.map((_, i) => !i ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : 2 / (1 / s[i - 1] + 1 / s[i]));
    const f = v => +v.toFixed(2);
    return p.slice(1).reduce((d, [x, y], i) => {
      const [x0, y0] = p[i], h = (x - x0) / 3;
      return `${d}C${f(x0 + h)} ${f(y0 + m[i] * h)} ${f(x - h)} ${f(y - m[i + 1] * h)} ${f(x)} ${f(y)}`;
    }, `M${f(p[0][0])} ${f(p[0][1])}`);
  };

  return { effetti, saldi, storico, flusso, unisci, firma, morbida };
})();
if (typeof module !== 'undefined') module.exports = Calc;
