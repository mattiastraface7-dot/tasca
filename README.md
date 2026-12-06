# Tasca

App web (PWA) per iPhone e iPad: conti, movimenti, categorie, trasferimenti, budget, pagamenti pianificati, regole automatiche. Nessun dato nel codice: i movimenti stanno sul dispositivo (fonte di tutti i dati) e il foglio Google Spese è il backup.

## Installare sul telefono
1. Apri l'indirizzo della pagina in Safari.
2. Condividi > Aggiungi alla schermata Home.

## Collegare il foglio (una volta)
1. Foglio Spese > Estensioni > Apps Script > nuovo progetto. Incolla `tasca.gs`.
2. Impostazioni progetto > Proprietà script: aggiungi `KEY` = una chiave lunga a caso.
3. Distribuisci > Nuova distribuzione > App web > esegui come: io, accesso: chiunque. Copia l'URL `…/exec`.
4. Nell'app: Altro > Collega foglio > incolla URL e chiave (restano sul dispositivo) > Sincronizza ora.

La prima sincronizzazione su un dispositivo vuoto importa tutti i movimenti del foglio e la configurazione salvata.

## Apple Pay → app
Comandi Rapidi > Automazione > Wallet (quando tocco una carta) > esegui subito:
- Ottieni contenuti URL: URL `…/exec`, metodo POST, corpo JSON: `key` = la chiave, `importo` = Importo, `esercente` = Esercente, `carta` = Carta o pass.

Lo script scrive la riga nel foglio (categoria dalle regole, conto dalla tabella Carte → conto); l'app la importa alla prossima apertura.

## Test
`node test.js` (logica dei saldi).
