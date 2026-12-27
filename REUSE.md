# Inventario riutilizzo e isolamento

Sorgente verificata in sola lettura: repository
LucaRevrenna/pre-pump-scanner-test, branch main, tree
6b6358d2157b01946d7d2cfe9248732b546388ca.
Nel repository README e rapporto 5.0.1 attestano la patch post-installazione;
non è stato eseguito un audit completo dei 372 requisiti originali.

| Origine 5.0.1 | Destinazione 0.1.0 |
|---|---|
| storage.py: atomic | shared.py: helper atomico recuperato |
| market.py: request, ProviderError | shared.py: backoff/circuit breaker recuperati |
| market.py: complete, CODES | scanner.py: adattamento mercati EUR e sedute chiuse |
| engine.py: RSI, RVOL, momentum | engine.js: formule adattate |
| docs/sw.js | docs/sw.js: cache isolata per nome e scope |
| docs/actions.js | app.js: azioni JS compilate e delegazione senza eval, escaping dati |
| reports/5.0.1.md, PROJECT.md, README.md, AGENTS.md | vincoli di progetto e tracciabilità |
| .github/workflows/scan.yml | workflow dedicati; gate sul repository ETF |

Non vengono copiati JSON operativi, dayzero, archivi, portafogli, secret,
configurazioni, universi azionari o workflow originali in esecuzione.
Nessuna modifica o chiamata mutativa effettuata su PRE-PUMP SCANNER.

## Modifica 0.2.0
Filtro BOOST, soglia di copertura, composizione del punteggio e blocco della rotazione sono implementazioni specifiche del nuovo progetto, indipendenti dal PRE-PUMP e dal PAC. Nessuna promozione automatica di strategie; esclusione dei dati stale.

## Modifica 0.3.0
Catalogo ETFplus verificato per ticker/ISIN, acquisizione incrementale e diagnostica; archivio cifrato AES-GCM separato da snapshot pubblici, dati personali e PRE-PUMP. Nessun nuovo provider in abbonamento.

## Roadmap
1. Repository indipendente, test CI, pubblicazione PWA, collaudo dati Yahoo.
2. Catalogo ETF UCITS/ETC verificato per ISIN e Fineco; listing preferito EUR,
   dedup, metadati, verifica liquidità/spread.
3. Ledger PAC locale, scadenze automatiche, budget mensile e rimanenze,
   acquisti confermati manualmente, storico di segnali distinto da simulazioni,
   acquisizione multiportafoglio e benchmark separati.
4. Analisi regime, macro, flussi, AUM/TER, volatilità e correlazioni/overlap;
   reperibilità/licenza dati da validare prima dell'uso.
5. Backtest portfolio-level, confronto benchmark, validazione walk-forward,
   calibrazione soglie con separazione temporale; costi/slippage/tasse opzionali,
   test di robustezza. No selezione automatica di strategie solo perché hanno
   reso di più in passato.
6. Recupero finestre perse senza segnali retroattivi; notifiche push con
   secret e topic nuovi, no uso del topic precedente; anti-spam, consegna
   verificata, log deduplicato, watchdog.
7. Esportazione backup portabile e test Android PWA/offline; monitoraggio
   dimensioni archive; segmentazione per data e compressione incrementale.

### ETF 0.4.0
Nuovi componenti autonomi: `catalog_discovery.py` importa il riferimento ufficiale Xetra; `scan_runner.py` pianifica batch con budget e rotazione, metadati ampliati cifrati; `docs/catalog-status.json` contiene solo aggregati e `docs/app.js` espone ricerca e conteggi. Nessun dato, secret o workflow PRE-PUMP riutilizzato.

### ETF 0.4.1
Recupero Yahoo `repair=True` integrato solo quando la raccolta originale non supera i filtri. Provenienza `repaired` separata e mai promossa via merge incrementale, diagnostica e collaudo locale su fonti ufficiali. Dipendenze testate yfinance 1.9.0. Nessuna modifica o raccolta PRE-PUMP.

### ETF 0.4.2
Checkpoint diagnostico di rotazione stabile e aggregato dei fallimenti; i candidati rinviati restano da tentare, senza pubblicare serie o interi riferimenti Xetra. Solo workflow ETF, archivio personale indipendente.

### ETF 0.4.3
Identità Xetra risolta tramite riferimento ufficiale univoco e fresco, controllo esatto della scheda e dei metadati del grafico Yahoo; ISIN divergente sempre bloccante. Provenienza distinta e riavvio una tantum della rotazione diagnostica. Candidati Xetra sempre in ricerca, nessun accesso al PRE-PUMP.

### ETF 0.4.4
Quattro finestre giornaliere serializzate indipendenti da PRE-PUMP; diagnostica aggregata della lunghezza e qualità storici per blocco, conteggio archivio distinto dai download e checkpoint preservato.

### ETF 0.5.0
Nuovo paper trading BOOST indipendente: riutilizza il ranking ETF già testato, non il ledger o i dati PRE-PUMP. Motore condiviso tra GitHub Actions e demo sintetica; registro privato cifrato, capitale e operazioni simulati.


### ETF 0.5.1
Preflight licenza/cooldown indipendente; blocchi configurabili solo dopo autorizzazione, riduzione prudenziale anche in rotazione privata, contatore dei rinvii senza perdita del checkpoint. Nessuna modifica all’archivio o a PRE-PUMP.


### ETF 0.5.2
Interfaccia centrata sulle opportunità vs SWDA, navigazione secondaria raccolta in fondo. Shortlist di presentazione per categorie, nuove metriche relative 20 sedute allineate. Nessun riuso di dati PRE-PUMP, nessun cambio al modello paper o al gate della raccolta.

### ETF 0.5.3
Modulo ETFBoost separato per selezione tecnica sperimentale, controlli manuali locali con provenienza e scadenza, confronto storico dei due shortlist; non promuove automaticamente la strategia a paper trading. Nessun dato PRE-PUMP, nessuna modifica al gate della raccolta.


## 26/12/2026 — Sparcero automatico (ricerca)
Riutilizzati soltanto gli adattatori e i test del ramo ETF `booster-v2-sparcero-probe`, originariamente in memoria; nuovo raccoglitore con rotazione persistente, shard cifrati separati, policy, workflow e diagnostica pubblica aggregata. API gratuita MiFID II, nessuna richiesta Yahoo durante questo workflow. Non promossi il motore sperimentale, il benchmark non rettificato o i segnali al PAC/ledger. Nessun accesso o modifica PRE-PUMP.


### 26/12/2026 — radar settoriale

`sector_strategy.py` riusa il collector Sparcero, controllo calendario, checkpoint,
protezione provider, archivi cifrati e catalogo ufficiale. Aggiunge selezione
settoriale e osservazioni persistenti, senza promuovere i dati grezzi. La UI
riusa la navigazione, le componenti e lo sblocco AES-GCM esistenti, con una
scheda per ETF e scenari locali non operativi. Nessuna modifica al PRE-PUMP.


### 26/12/2026 — ricorda dispositivo

Estensione del modulo `docs/vault.js`: memoria IndexedDB isolata, cifratura locale
con chiave Web Crypto non esportabile, opt-in per 30 giorni e revoca locale.
Nessun nuovo secret o workflow, nessuna modifica alle scansioni o a PRE-PUMP.


### 26/12/2026 — Top 3 ricerca breve

Vista di ricerca ridotta a tre schede usando `docs/boost-filters.js` e
`docs/app.js`; ranking esclusivamente tecnico, nessuna probabilità attribuita.
Raccolta e archivio invariati, lista completa espandibile. Nessuna modifica
al PRE-PUMP o al simulatore.


### 26/12/2026 — gauge e valutazioni settoriali

Estensione del triage `researchTop3` ai voti degli ETF per tutti i candidati
con dati, classifica settori autonoma, lancette e schede con motivazioni
osservate e ipotesi di catalizzatori. Ordinamento della sola tabella dei settori,
non del piano di raccolta. Nessuna nuova fonte non autorizzata, nessuna
probabilità attribuita e nessuna modifica a PRE-PUMP.

## Modifica 0.5.9
Ledger reale manuale indipendente (`docs/real-portfolio.js`, `docs/real-portfolio-ui.js`), cifratura locale con dominio separato, chiusure grezze nel solo radar cifrato. Nessuna copia di dati dal PRE-PUMP, nessun ordine, nessun segnale operativo promosso, nessun nuovo provider. Backup cifrato manuale e verifiche fondamentali dichiarate.
