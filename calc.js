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


  // Categoria → [classe colore, icona] predefiniti, dal nome (la scelta fatta in Altro > Categorie ha la precedenza). null se nessuna regola combacia.
  const CAT_DEF = [[/affitt|alloggi/i, 'k-aff', 'key'], [/benzin|carburant/i, 'k-veh', 'fuel'], [/veicol|autostrad/i, 'k-veh', 'car'], [/regal/i, 'k-reg', 'gift'], [/vacanz|viagg|hotel|treno/i, 'k-vac', 'plane'],
    [/ristor|bar\b|caff|fast/i, 'k-rist', 'fork'], [/casa|giardin/i, 'k-casa', 'home'], [/bolletta|utenz|luce|\bgas\b|internet/i, 'k-cont', 'zap'], [/aliment|spesa/i, 'k-spesa', 'cart'],
    [/stipend|entrat|rimbors|bonifico/i, 'k-ent', 'down'], [/emergenz/i, 'k-tr', 'shield'], [/^pac|risparm|fondo|interess/i, 'k-tr', 'pig'], [/abbonam/i, 'k-alt', 'sync'],
    [/salute|farmac/i, 'k-vac', 'heart'], [/elettron|informat|telefon|tecnolog/i, 'k-el', 'laptop'], [/abbigl|vestit|scarp|moda/i, 'k-abb', 'shirt'], [/acquist|shopping|negozi/i, 'k-acq', 'bag'],
    [/svago|cinema|giochi|spettacol|tempo libero|hobby/i, 'k-svg', 'game'], [/istruz|scuola|libri|corso|univers/i, 'k-istr', 'book'], [/trasport|autobus|metro|taxi/i, 'k-trn', 'train'],
    [/trasferim/i, 'k-alt', 'swap'], [/altro|varie/i, 'k-alt', 'tag']];
  const catDef = nome => { const x = CAT_DEF.find(r => r[0].test(nome || '')); return x ? [x[1], x[2]] : null; };

  // Tastierino dell'importo: `a` è il testo digitato ("12,5"), `t` un tasto ("0"-"9", ",", "<" = cancella). Al massimo due decimali.
  const tastiera = (a, t) => {
    if (t === '<') return a.slice(0, -1);
    if (t === ',') return a.includes(',') ? a : (a || '0') + ',';
    if (!/^\d$/.test(t)) return a;
    if (a.includes(',') ? a.split(',')[1].length >= 2 : a.length >= 7) return a;
    return a === '0' ? t : a + t;
  };
  const importo = a => +String(a).replace(',', '.') || 0;

  // Elimina una categoria (maiuscole e spazi non contano). Movimenti, pianificati e regole che la usano passano a `dest`;
  // senza `dest` restano senza spostamenti solo se nessuno la usa. Budget e scelta di icona della categoria spariscono.
  // Ritorna {m, cfg, spostati, usi}: `usi` conta movimenti, pianificati e regole coinvolti (se > 0 serve `dest`).
  const eliminaCat = (m, cfg, nome, dest) => {
    const k = x => (x || '').trim().toLowerCase(), kk = k(nome), d = (dest || '').trim();
    const mv = m.filter(x => x.tipo !== 'TRASFERIMENTO' && k(x.cat) === kk);
    const pian = (cfg.pian || []).filter(p => k(p.cat) === kk), reg = (cfg.reg || []).filter(r => k(r[1]) === kk);
    const usi = mv.length + pian.length + reg.length;
    if (usi && (!d || k(d) === kk)) return { m, cfg, spostati: 0, usi, errore: true };
    const ico = { ...(cfg.ico || {}) }; delete ico[kk];
    const fx = { ...(cfg.fx || {}) }; delete fx[kk];
    const bud = Object.fromEntries(Object.entries(cfg.bud || {}).filter(([c]) => k(c) !== kk));
    const cat = (cfg.cat || []).filter(c => k(c) !== kk);
    if (d && usi && !cat.some(c => k(c) === k(d))) cat.push(d);
    return {
      m: m.map(x => mv.includes(x) ? { ...x, cat: d, dirty: 1 } : x),
      cfg: { ...cfg, cat, ico, fx, bud, pian: (cfg.pian || []).map(p => k(p.cat) === kk ? { ...p, cat: d } : p), reg: (cfg.reg || []).map(r => k(r[1]) === kk ? [r[0], d] : r) },
      spostati: mv.length, usi
    };
  };

  // Configurazione cambiata su due dispositivi: `base` è l'ultima copia sincronizzata, `loc` la mia, `rem` quella del foglio.
  // Parte dal foglio e ci rimette solo quello che qui è cambiato rispetto alla base: l'elenco categorie, le icone, i budget e le carte
  // voce per voce, gli altri campi (pianificati, regole, conti, ETF...) per intero. Così un dispositivo non cancella le scelte dell'altro.
  const fondiCfg = (base, loc, rem) => {
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), k = x => String(x || '').trim().toLowerCase();
    const out = { ...rem }, B = base || {};
    for (const c of Object.keys(loc)) {
      if (c === 'url' || c === 'key' || eq(loc[c], B[c])) continue;
      if (c === 'cat' && Array.isArray(loc.cat)) {
        const l = new Set(loc.cat.map(k)), b = (B.cat || []).filter(x => !l.has(k(x))).map(k);
        out.cat = (rem.cat || []).filter(x => !b.includes(k(x)));
        for (const x of loc.cat) if (!out.cat.some(y => k(y) === k(x))) out.cat.push(x);
      } else if (['ico', 'bud', 'carte', 'fx', 'tassi'].includes(c) && loc[c] && typeof loc[c] === 'object') {
        const o = { ...(rem[c] || {}) };
        for (const q of Object.keys(loc[c])) if (!eq(loc[c][q], (B[c] || {})[q])) o[q] = loc[c][q];
        for (const q of Object.keys(B[c] || {})) if (!(q in loc[c])) delete o[q];
        out[c] = o;
      } else out[c] = loc[c];
    }
    for (const c of Object.keys(B)) if (!(c in loc) && c !== 'url' && c !== 'key') delete out[c];
    return out;
  };

  // Analisi delle spese tra i mesi `da` e `a` (inclusi, "AAAA-MM"; `da` vuoto = dal primo movimento). Solo tipo SPESE; i trasferimenti non contano.
  // `oggi` ("AAAA-MM-GG") serve per la media giornaliera del mese in corso.
  const analisiSpese = (m, da, a, oggi, fissa = () => false) => {
    const mm = x => x.t.slice(0, 7), key = x => (x || '').trim().toLowerCase();
    const sp0 = m.filter(x => x.tipo === 'SPESE');
    const primo = sp0.map(mm).sort()[0] || a;
    const d0 = da || (primo < a ? primo : a);
    const nm = (y, z) => (+z.slice(0, 4) - +y.slice(0, 4)) * 12 + +z.slice(5) - +y.slice(5) + 1;
    const mesiN = Math.max(1, nm(d0, a));
    const sposta = (y, k) => { const n = +y.slice(0, 4) * 12 + +y.slice(5) - 1 + k; return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`; };
    const dentro = (x, y, z) => mm(x) >= y && mm(x) <= z;
    const sp = sp0.filter(x => dentro(x, d0, a)), en = m.filter(x => x.tipo === 'REDDITO' && dentro(x, d0, a));
    const tot = sp.reduce((t, x) => t + x.amt, 0), entrate = en.reduce((t, x) => t + x.amt, 0);
    const raggruppa = (f, nome) => {
      const g = new Map();
      for (const x of sp) { const k = key(f(x)) || '\u0000'; const e = g.get(k) || { nome: nome(x), v: 0, n: 0 }; e.v += x.amt; e.n++; g.set(k, e); }
      return [...g.values()].sort((p, q) => q.v - p.v).map(e => ({ ...e, v: Math.round(e.v * 100) / 100, pct: tot ? e.v / tot * 100 : 0 }));
    };
    const cat = raggruppa(x => x.cat, x => (x.cat || '').trim() || 'Senza categoria');
    const conto = raggruppa(x => x.conto, x => x.conto);
    const dove = raggruppa(x => x.desc || x.cat, x => (x.desc || x.cat || '').trim() || 'Senza descrizione');
    const giorni = new Map(); for (const x of sp) giorni.set(x.t.slice(0, 10), (giorni.get(x.t.slice(0, 10)) || 0) + x.amt);
    const gmax = [...giorni.entries()].sort((p, q) => q[1] - p[1])[0] || null;
    // andamento: un mese solo = un valore per giorno; più mesi = un valore per mese
    let serie = [];
    if (mesiN === 1) { const dd = new Date(+a.slice(0, 4), +a.slice(5), 0).getDate(); for (let g = 1; g <= dd; g++) serie.push({ e: String(g), v: giorni.get(`${a}-${String(g).padStart(2, '0')}`) || 0 }); }
    else for (let i = 0; i < mesiN; i++) { const y = sposta(d0, i); serie.push({ e: y, v: sp.filter(x => mm(x) === y).reduce((t, x) => t + x.amt, 0) }); }
    const sett = [0, 0, 0, 0, 0, 0, 0], settN = [0, 0, 0, 0, 0, 0, 0];
    for (const x of sp) { const w = (new Date(x.t.slice(0, 10) + 'T12:00:00').getDay() + 6) % 7; sett[w] += x.amt; settN[w]++; }
    const prima = da ? sp0.filter(x => dentro(x, sposta(d0, -mesiN), sposta(d0, -1))).reduce((t, x) => t + x.amt, 0) : null;
    const dm = mesiN === 1 ? (oggi && oggi.slice(0, 7) === a ? +oggi.slice(8, 10) : new Date(+a.slice(0, 4), +a.slice(5), 0).getDate()) : 0;
    const top = [...sp].sort((p, q) => q.amt - p.amt).slice(0, 5);
    const fx = new Map(); let fisT = 0;
    for (const x of sp) if (fissa(x.cat)) { fisT += x.amt; const k = key(x.cat); fx.set(k, { nome: (x.cat || '').trim(), v: (fx.get(k)?.v || 0) + x.amt }); }
    const fisse = { tot: Math.round(fisT * 100) / 100, pct: tot ? fisT / tot * 100 : 0, cat: [...fx.values()].sort((p, q) => q.v - p.v), varTot: Math.round((tot - fisT) * 100) / 100 };
    return {
      fisse, d0, mesiN, tot: Math.round(tot * 100) / 100, n: sp.length, entrate, netto: entrate - tot, media: sp.length ? tot / sp.length : 0,
      mediaGiorno: dm ? tot / dm : 0, mediaMese: mesiN > 1 ? tot / mesiN : 0, prima, variaz: prima ? (tot - prima) / prima * 100 : null,
      cat, conto, dove, serie, sett, settN, gmax, top, giorniConSpese: giorni.size
    };
  };

  // Spese spese di default considerate fisse (affitto, abbonamenti, treno, utenze...): si può cambiare categoria per categoria (cfg.fx).
  const FISSE = /affitt|abbonam|treno|trasport|bollett|utenz|assicuraz|internet|telefon|mutuo|rata/i;
  const fissaDef = (cat, fx = {}) => { const k = String(cat || '').trim().toLowerCase(); return k in fx ? !!fx[k] : FISSE.test(k); };

  // Proiezione di fine mese: speso finora + quanto in media negli ultimi 3 mesi si spendeva dopo lo stesso giorno. null se mancano i mesi di confronto.
  const proiezione = (m, mese, oggi) => {
    const sposta = (y, k) => { const n = +y.slice(0, 4) * 12 + +y.slice(5) - 1 + k; return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`; };
    const giorniDi = y => new Date(+y.slice(0, 4), +y.slice(5), 0).getDate(), sp = m.filter(x => x.tipo === 'SPESE');
    const cum = y => { const dd = giorniDi(y), c = Array(dd + 1).fill(0); for (const x of sp) if (x.t.startsWith(y)) c[+x.t.slice(8, 10)] += x.amt; for (let d = 1; d <= dd; d++) c[d] += c[d - 1]; return c; };
    const dd = giorniDi(mese), giorno = oggi.startsWith(mese) ? +oggi.slice(8, 10) : dd, cur = cum(mese);
    const prev = [1, 2, 3].map(k => sposta(mese, -k)).filter(y => sp.some(x => x.t.startsWith(y))).map(cum);
    if (!prev.length) return null;
    const a = (arr, f) => arr.reduce((t, c) => t + f(c), 0) / arr.length, a1 = (c, d) => c[Math.min(d, c.length - 1)];
    const speso = cur[giorno], resto = a(prev, c => c[c.length - 1] - a1(c, giorno));
    return { dd, giorno, speso, stima: speso + resto, media: a(prev, c => c[c.length - 1]), mesi: prev.length, cur: cur.slice(1, giorno + 1), rif: Array.from({ length: dd }, (_, i) => a(prev, c => a1(c, i + 1))) };
  };

  // Interessi maturati di un conto deposito nel mese di `oggi` ("AAAA-MM-GG"), giorno per giorno: saldo di fine giornata × tasso lordo / 365.
  // Conta i giorni finiti (fino a ieri): quello di oggi matura a fine giornata. `tassi` = [[dal "AAAA-MM-GG", % lordo], ...]. Gli interessi si accreditano il 1° del mese dopo, già tassati: `netto` toglie la ritenuta.
  // Ritorna anche la stima a fine mese (saldo di oggi per i giorni che restano) e quella del mese prima, per precompilare l'accredito.
  const interessi = (m, conto, tassi, oggi, tasse = 0.26) => {
    const pad = n => String(n).padStart(2, '0'), dd = y => new Date(+y.slice(0, 4), +y.slice(5), 0).getDate();
    const ord = [...tassi].sort((p, q) => p[0].localeCompare(q[0])), tasso = d => ord.reduce((r, [da, t]) => da <= d ? t : r, 0);
    const dal = conto.dal || '', ev = [];
    for (const x of m) for (const [c, v] of effetti(x)) if (c === conto.n && x.t.slice(0, 10) >= dal) ev.push([x.t.slice(0, 10), v]);
    const saldo = d => (+conto.iniz || 0) + ev.reduce((t, [g, v]) => g <= d ? t + v : t, 0);
    const somma = (y, da, a, fisso) => { let l = 0; for (let g = da; g <= a; g++) { const d = `${y}-${pad(g)}`; l += (fisso == null ? saldo(d) : fisso) * tasso(d) / 100 / 365; } return l; };
    const mese = oggi.slice(0, 7), g = +oggi.slice(8, 10), n = dd(mese), s = saldo(oggi), prec = (() => { const k = +mese.slice(0, 4) * 12 + +mese.slice(5) - 2, y = `${Math.floor(k / 12)}-${pad(k % 12 + 1)}`; const l = somma(y, 1, dd(y)); return { mese: y, lordo: l, netto: l * (1 - tasse) }; })();
    const lordo = somma(mese, 1, g - 1), fine = lordo + somma(mese, g, n, s); // l'interesse di un giorno matura a fine giornata: oggi non è ancora maturato
    return { saldo: s, tasso: tasso(oggi), perGiorno: s * tasso(oggi) / 100 / 365, giorno: g, giorniMese: n, lordo, netto: lordo * (1 - tasse), fineLordo: fine, fineNetto: fine * (1 - tasse), prec, prossimo: ord.find(([da]) => da > oggi) || null };
  };

  return { effetti, saldi, storico, flusso, unisci, firma, morbida, catDef, tastiera, importo, eliminaCat, fondiCfg, analisiSpese, fissaDef, proiezione, interessi };
})();
if (typeof module !== 'undefined') module.exports = Calc;
