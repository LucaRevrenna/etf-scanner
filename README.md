# ETF SCANNER 0.2.0 – BOOST Scanner e PAC Optimizer

Unica PWA sperimentale indipendente dal PRE-PUMP SCANNER.
Non trasmette ordini, non accede al broker, non contiene credenziali, segreti,
topic ntfy, posizioni o storico dell'altro progetto.

## Prima versione: cosa è implementato
- PAC Optimizer: ticker/ISIN già confermati dal feed, quantità, prezzo medio,
  pesi obiettivo, budget mensile, liquidità disponibile, giorni alla scadenza,
  soglia, commissioni configurabili (0,19%, minimo €2,95, massimo €19 come
  parametri iniziali da confermare), flag senza commissione per strumento.
- Stime con quote intere e cap di spesa complessivo. Pesi normalizzati e
  ribilanciamento solo se tutte le posizioni hanno dati validi. Punteggio
  euristico; nessuna probabilità predittiva. Nessun acquisto stimato per
  storico assente, stantio o trend debole; in modalità demo solo simulazione.
- BOOST Scanner: distinto dal PAC Optimizer. Confronta solo gli ETF azionari
  settoriali, tematici e geografici esplicitamente classificati nell'universo
  richiesto; esclude il benchmark/core globale, monetari, obbligazionari e
  strumenti non classificati. Nessun titolo semplicemente perché disponibile.
  Copertura minima 80% dell'universo BOOST e almeno 3 strumenti confrontabili,
  con benchmark valido nella medesima seduta, confronto su date allineate,
  esito positivo dell'ultimo tentativo, nessun listing duplicato (ISIN).
  Dati assenti, stale, importati o non confrontabili restano fuori dalla
  classifica. Il denominatore include anche gli errori di raccolta; lista
  diagnostica alfabetica separata, non ordinata per score.
  BOOST Score = 40% momentum, 30% breakout, 30% forza relativa. Candidato
  tecnico solo con score >=65, trend sopra SMA200, rendimenti 20/60 sedute e
  forza relativa positivi; zero candidati è un risultato valido. Pesi e
  soglie sperimentali non calibrati, non probabilità né stime di rendimento.
- Market Intelligence: rotazione per categoria soltanto su campione BOOST
  con copertura valida, medie equiponderate e numerosità per categoria;
  non misura flussi di capitale o l'intero mercato. Il PAC rimane indipendente
  e può monitorare anche obbligazionari, monetari e core, con dati validi.
- Il catalogo pilota rimane circoscritto fino alla verifica di un feed affidabile;
  espansione progressiva a ETF UCITS azionari con categoria, ISIN, quotazione
  EUR e negoziabilità verificati. Non dichiarare una copertura di mercato completa.
- Sette PAC virtuali confrontabili per un ETF; backtest 1/3/5/10 anni fino
  alla storia effettivamente disponibile, versamenti identici, segnale alla
  chiusura precedente, esecuzione all'apertura successiva; benchmark PAC
  tradizionale primo giorno e metà mese, dinamico, RSI, correzioni, medie mobili.
- Portafoglio manuale e storico locale, backup/restore, esportazione
  risultati e ticker, prompt ChatGPT, tema, rilettura snapshot e PWA.
- Avvisi in-app e test notifica locale; push remoto non ancora implementato.
- Workflow di acquisizione giornaliera opzionale e GitHub Pages opzionale.
- Import CSV locale per backtest, non autorizza segnali operativi.
- Simulazione demo con strumenti sintetici evidenziati e stato locale separato.

## Installazione e avvio locale (PC)
Python 3.12 e Node.js 22 consigliati. Il frontend non richiede un build step.
Avvio app senza feed, da radice progetto:
```bash
python -m http.server 8765 --directory docs
```
Aprire http://localhost:8765 . Fare click su "Prova la demo". Per dati reali:
```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python scanner.py --tickers SWDA.MI,VUAA.MI
```
Le richieste di mercato richiedono rete Yahoo, pacchetti e calendari.
Gli ETF aggiuntivi sono mantenuti nell'universo degli snapshot del progetto;
il file config/universe.json è la lista iniziale pilota (ticker da verificare).
Primo collaudo operativo 20/12/2026: 0/9 ETF accettati dal filtro di continuità, con diagnostica salvata. I controlli successivi hanno confermato che Yahoo restituisce Close e Adj Close nulli nella barra del 18/12/2026 per tutti i 9 ETF, sia a 10 anni sia a 1 mese. Lo storico valido precedente può essere conservato con stato stale per ricerca e replay, non per suggerimenti di acquisto attuali. Nessun prezzo di chiusura stimato o interpolato.

## Attivazione GitHub – da svolgere solo sul nuovo repository
1. Repository dedicato: **LucaRevrenna/etf-scanner**, branch main.
2. Il codice non include importi, quantità o posizioni personali. Impostare il budget effettivo nell'app, solo sul proprio dispositivo.
3. Verificare che "Test ETF Scanner" passi. Nessun workflow tocca PRE-PUMP SCANNER.
4. Se si accetta che codice e *universo di monitoraggio non personale* siano
   pubblici, usare GitHub Pages nel nuovo repository e la sorgente GitHub Actions.
   I dati personali (quote, costi, budget, pesi) non devono essere compilati in GitHub:
   restano nel localStorage. La lista ticker generica inserita nel workflow è pubblica.
   Non passare informazioni riservate in variabili pubbliche o nei file.
   Verificare piano, limiti e disponibilità gratuita prima di abilitare: non
   sottoscrivere piani a pagamento. Se il repo è privato, verificare il piano Pages.
5. In Settings > Secrets and variables > Actions > Variables impostare
   `ENABLE_ETF_PAGES=1` solo se si desidera pubblicare; eseguire "Deploy ETF app".
6. Eseguire "ETF daily scan" manualmente; eventualmente fornire soli ticker
   Yahoo EUR, non quantità o importi. Verificare logs, schema, identità, data
   seduta, errori, snapshot e rendering. Attivare `ENABLE_ETF_SCANS=1` solo dopo
   questi controlli: cron lun–ven alle 20:15 UTC (21:15/22:15 italiane).
   Le schedulazioni possono essere ritardate o disattivate dal servizio. Un aggiornamento del collector (scanner.py) su main avvia un collaudo del feed anche se il cron non è abilitato. Una scansione con 0 ETF validi salva e pubblica la diagnostica e fallisce il job finale di qualità.
7. Aprire dall'indirizzo Pages verificato e provare installazione su Android.
   Non impostare alcun segreto del PRE-PUMP SCANNER nel nuovo repository.
   Non ci sono notifiche remote abilitate.

## Fonti e limiti
- Yahoo Finance tramite yfinance è un feed non garantito. Validazione:
  tipologia ETF, EUR, mercato supportato, ultima seduta attesa conclusa tramite
  calendario, almeno 220 barre e controllo della copertura in date locali: ultime 5 sedute complete, massimo 1 lacuna nelle ultime 20, massimo 5 nelle ultime 252, massimo 3 consecutive e 3% di assenze nel tratto utilizzato; dopo interruzioni storiche lunghe si usa solo il tratto successivo, se sufficiente. Barre non finite o materialmente incoerenti vengono escluse e conteggiate; tolleranza 0,01% solo per minimi errori di arrotondamento OHLC. Nessuna interpolazione. Errori non diventano zero
  score; il dato precedente viene conservato e marcato stale.
- Non sono ancora verificati: idoneità UCITS/PRIIPs, effettiva negoziabilità
  Fineco, TER/AUM con documenti ufficiali, spread, flussi, valute non EUR,
  ETC e ETP, holdings/overlap, tracking difference, catalogo completo.
  La semplice disponibilità Yahoo non è conferma di acquistabilità.
- Serie close adjusted per analisi; open adjusted approssimato mediante
  rapporto adjusted/raw close per replay su unità frazionarie virtuali.
  Rendimenti total return approssimati: non replica esatta di dividendi e
  rettifiche, niente cambi, tasse, slippage o costi non configurati.
  Non è un archivio point-in-time: revisioni della storia, corporate actions,
  bias di sopravvivenza e selezione del campione possono distorcere il backtest.
  Non c'è ancora validazione walk-forward realmente fuori campione.
- PAC score iniziale: correzione 30%, RSI 25%, trend 20%, recupero 15%,
  volatilità 10%. Pesi scelti per prima implementazione, NON calibrati.
  Momentum e rotazione sono semplici euristiche. Una correzione non garantisce
  un recupero; un punteggio 80/100 NON significa 80% di probabilità.
- La casella giorni alla scadenza è manuale in 0.1.0; la liquidità disponibile
  si aggiorna manualmente dopo gli acquisti. Non c'è ledger automatico dei
  versamenti. Modalità dinamica ripartisce priorità dentro il budget,
  senza consentire scoperti. Scadenza non forza l'acquisto su trend debole.
- Storico locale salvato su richiesta; snapshot di mercato archiviati con
  SHA-256 e gzip. Riproduzione multi-ETF, benchmark World/S&P 500 separati,
  backtest walk-forward, recupero scansioni perse e push ntfy sono nella roadmap.
- Nel CSV usare `Date,Open,Close,Adj Close,Volume`, data YYYY-MM-DD, serie EUR,
  valori numerici, almeno 220 barre e nessuna data duplicata. L'origine è
  dichiarata non verificata e abilitata soltanto per lo studio.
- I dati offline e stale non generano nuove proposte operative. L'indicazione
  data verificata si riferisce all'ultima sessione controllata dal feed, non
  una quotazione in tempo reale. Prezzo di esecuzione e commissioni effettivi
  vanno verificati prima di ogni acquisto.

## Test
```bash
python -m unittest discover -s tests
node --test tests/engine.test.cjs tests/render.test.cjs
# con server locale e Playwright+Chromium installati
node tests/browser.cjs
```
I test includono regressioni per BOOST su dati stale, esclusione monetari/obbligazionari, copertura, listing duplicati e benchmark. Lo script browser è incluso per il collaudo operativo; i risultati del feed sono riportati nella diagnostica.

## Origine dei componenti
Vedi [REUSE.md](REUSE.md). Nessuna operazione di scrittura sul repository originale.
