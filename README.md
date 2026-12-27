## Aggiornamento 27/12/2026 — 0.5.9, Portafoglio Booster Reale

- Nella home e nelle schede del radar cifrato: **Acquistato**, registrazione manuale di data, prezzo di esecuzione EUR, numero di quote e commissioni. Identità precisa ISIN/MIC/ticker; più acquisti dello stesso ETF sono tranche separate. **Venduto** supporta vendita parziale o totale, senza superare le quote residue. Prezzo medio a costo specifico della tranche; commissioni di acquisto ripartite sulle quote vendute e residue, commissioni di vendita sottratte dagli incassi. Non collegato a Fineco, non trasmette ordini.
- Valore residuo = quote residue × ultimo prezzo; P&L = incassi netti + valore residuo − costo iniziale incluse commissioni. Per tutte le tranche, il rendimento complessivo usa capitale cumulativo impegnato (non time-weighted; reinvestimenti contati come nuovi impegni); se manca un prezzo, i totali interessati rimangono N/D. Prezzi stantii conservati ma marcati, nessun alert tecnico da dati stantii. Grafico del rendimento della tranche dall'acquisto con vendite registrate, senza interpolazioni; confronto con chiusura SWDA sulla data d'acquisto quando le date coincidono. No dividendi, imposte, futura commissione, rettifiche o split verificati. Quotazione manuale possibile se una posizione esce dall'universo dinamico, esplicitamente dichiarata e senza avviso tecnico automatico.
- Il radar sigillato include fino a 250 chiusure EUR grezze per listing del piano già raccolto e benchmark, nessuna richiesta aggiuntiva o pubblicazione in chiaro; snapshot precedenti compatibili tramite ultima chiusura coerente. Disponibili dalla prossima pubblicazione dello scanner. I prezzi osservati vengono conservati cifrati localmente per le tranche aperte.
- Strategia indicativa: target di prezzo +30% e +50%, trailing configurabile (default 10% senza volatilità; altrimenti 3 × volatilità annualizzata in percento / sqrt(252), arrotondata e limitata tra 8 e 18%). Soglia sul massimo di carico e chiusure disponibili, non massimo intraday; avvisi in app su stop, target e momentum negativo soltanto con snapshot e qualità coerenti. Dati grezzi: soglie da verificare, non ordini o regole validate. Alternativa: top 3 tecnici correnti escludendo ISIN già detenuti. Nessun acquisto forzato.
- Fondamentali: registrazione manuale con data, fonte e motivazione; deterioramento dichiarato entro 14 giorni evidenziato come pericolo. In assenza di verifica specifica o se scaduta, stato non verificato. Feed settoriale/fondamentale automatico e probabilità non ancora validati; nessuna notifica push o verifica in background. Aggiornamento al caricamento/rilettura e ogni 15 minuti con app visibile, sbloccata e senza dialoghi aperti.
- Privacy: nuovo ledger AES-256-GCM / PBKDF2-SHA256 600.000 iterazioni, sale e nonce casuali, AAD distinto dal market vault. Usa la stessa password, nessun dato posizione, nota o credenziale trasmesso a GitHub/server o scritto nel backup ordinario. La chiusura del vault rimuove il ledger decifrato dalla memoria/UI; esportazione/importazione di un backup **cifrato** per trasferirlo tra dispositivi, sostituzione esplicita, nessuna sincronizzazione automatica. Perdita della password o cancellazione locale senza backup comporta perdita dei dati. Opt-in di ricordo dispositivo resta quello esistente. App locale non protegge da script malevoli della stessa origine o accesso al profilo sbloccato.
- Test aritmetica, privacy, autenticazione backup, prezzi mancanti/stale, uscita parziale, soglie, UI e browser con sole serie sintetiche. Scansioni, schedulazione e PRE-PUMP invariati.


- Tutti gli ETF della lista con dati tecnici sufficienti ricevono un voto 1–10 (N/D se mancano dati, snapshot stale/offline/non sincronizzato o fonte in pausa). Lancetta originale e breve tesi tecnica di ingresso con evidenze e rischi, sia in lista sia nella scheda. Nessun voto equivale a una probabilità. I tre ETF in home restano selezionati con gli stessi filtri minimi del Top 3 e ordinati per punteggio non arrotondato; nessun candidato forzato. Target +30/+50% entro 40 sedute prima dello stop ancora non calibrato, probabilità N/D.
## Aggiornamento 26/12/2026 — voti BOOSTER e TOP 3 settori

- Voto ETF: punti 0–100, conversione 1 + 9 × punti/100, arrotondata a un decimale. Componenti limitate: momentum (25: rendimento 5/20 sedute), accelerazione (20), volume relativo (15), ampiezza osservata (15: scatto e volatilità), settore (10), pattern (10), liquidità (5). Penalità 0–15 per volatilità eccessiva, drawdown ed estensione dalla media. Assenza proxy del tema = nessun punto per il tema, dichiarato nella tesi. Soglie/pesi **euristici non validati**; non sono previsioni, segnali d'acquisto o stop operativi. Nessuna promozione del simulatore.
- Home: TOP 3 settori per priorità tecnica (voto 1–10, con lancetta), separati dagli ETF. Componenti limitate: 5 sedute 35%, 20 sedute 25%, accelerazione 30%, quota dei proxy in pattern tecnico 10%. Settore eleggibile se r5 positivo e accelerazione positiva o segnali tecnici presenti; al massimo tre, nessun riempimento forzato. Le statistiche sono mediane tra proxy ETF di riferimento; non misurano flussi, fundamentals o ampiezza delle società sottostanti.
- Clic sul settore dalla home o dalla tabella: motivazione dinamica con valori reali dei proxy, recuperi/momentum; elenco di possibili catalizzatori specifici del settore da **verificare**, non inventati come eventi già accaduti. Titoli macro BCE/Fed disponibili associati per parola chiave, con link, senza attribuzione automatica di causalità. Nessun feed settoriale/fondamentale indipendente ancora integrato.
- Mercato e settori: intera tabella ordinata in ordine crescente per rendimento nelle ultime cinque sedute, valori mancanti in coda, voto e link alla scheda. Accel. = differenza in punti percentuali tra performance ultime 20 sedute e 20 precedenti (mediana dei proxy).
- Scansioni, archivio cifrato, PAC, portafogli, feed e workflow operativi invariati. Test Node e Chromium con dati sintetici.

## Aggiornamento 26/12/2026 — Top 3 BOOSTER, orizzonte breve

- La homepage mostra al massimo tre candidati, in ordine di priorità tecnica riproducibile, non per probabilità. Orizzonte **di ricerca** iniziale 40 sedute (circa otto settimane); obiettivi da validare +30% e +50% prima dello stop. Il criterio futuro di ordinamento è la probabilità calibrata di +30% entro l'orizzonte prima dello stop, con +50% mostrato separatamente. Oggi entrambe sono N/D; nessun acquisto/uscita validato.
- Filtro tecnico provvisorio: osservazione attiva, dati allineati all'ultima seduta, assenza di discontinuità grezze, controvalore mediano almeno 50.000 EUR, rialzo recente e momentum/recupero o +5% in cinque sedute, no eccesso rispetto alla media mobile, volatilità annualizzata almeno 25% e presenza di scatto +10% recente o volatilità ≥35%. Soglie esplorative, non validate, non misura della probabilità. Ordine deterministico con componenti limitate di rialzo a 5 sedute, accelerazione, volume, scatto, pattern, supporto settoriale e penalità per volatilità/drawdown elevati; non si impone sovraperformance passata contro SWDA. Nessuna duplicazione ISIN, nessun riempimento forzato; fonte in pausa, snapshot non allineato/offline/stale o mancanza di dati qualificanti possono lasciare la vista vuota. UCITS e disponibilità Fineco dei temi ipotizzati da verificare.
- La lista completa, i temi, i gruppi, le notizie e gli osservati restano disponibili a richiesta sotto **Analisi completa**, chiusa di default. Tutti gli ETF nella scansione continuano a essere raccolti e monitorati senza modifiche al piano, agli archivi o al portafoglio virtuale.
- `researchTop3` è solo triage di ricerca client-side sullo snapshot cifrato: niente target fatti passare come previsione, niente modello promosso, niente dati personali o credenziali pubblicati. La calibrazione resta un'attività futura: serie rettificate e verificate, catalogo point-in-time, esiti target/stop entro 40 sedute, validazione temporale fuori campione e controllo di affidabilità. Un +30–50% in poche settimane può essere raro; anche il primo classificato potrebbe non avere una probabilità sufficiente.

## Aggiornamento 26/12/2026 — sblocco ricordato sul dispositivo

- La password dell'archivio resta necessaria per decifrare i dati pubblicati in forma cifrata su GitHub Pages; non viene cambiata, né inviata dall'app a server.
- Nel dialogo di sblocco l'opzione facoltativa **Ricorda questo dispositivo (30 giorni)** è disattivata per impostazione predefinita. Dopo una decifratura riuscita, salva una copia cifrata AES-GCM della password e una chiave Web Crypto non esportabile in IndexedDB di quel browser. Nessuna password in chiaro nella memoria persistente o nel backup. Al riavvio, se la copia non è scaduta, il browser tenta lo sblocco automatico. Senza opt-in lo sblocco vale per la sessione.
- Non è autenticazione biometrica o protezione contro chi ha accesso al profilo del browser o a script della stessa origine: usare solo su dispositivi personali protetti. Nessuna sincronizzazione tra PC e telefono. Blocca archivio rimuove il record locale e i dati decifrati in memoria; le altre schede del browser ricevono il blocco quando la memoria locale è disponibile. La scadenza richiede di fornire di nuovo la password. In navigazione privata/ambiente non compatibile, lo sblocco persistente può non funzionare.
- Verifica locale con dati sintetici: `node tests/remember-browser.cjs` (Playwright e Chromium). Nessuna modifica alle scansioni, al secret o agli archivi storici.

## Aggiornamento 26/12/2026 — BOOSTER settoriale e dinamico (ricerca)

- Sostituisce la rotazione indiscriminata di circa 3.065 ETF con una base di 50 ETF di riferimento e fino a 150 candidati dinamici al giorno. I prezzi recenti disponibili e i temi guidano la selezione; fino a 30 posti sono riservati all'esplorazione rotante dei temi pertinenti anche senza quotazioni recenti (senza imputare rendimento). Massimo 120 osservazioni dinamiche persistenti, per lasciare spazio a nuove ipotesi. La coincidenza tra ultima quotazione e ultima chiusura in un festivo indica solo copertura, non rendimento; la classificazione Xetra dal nome, anche abbreviato, è solo un'ipotesi. La dicitura UCITS non è richiesta nella denominazione abbreviata per la sola ricerca; va confermata prima di qualsiasi valutazione operativa. La disponibilità Fineco, UCITS e le esposizioni effettive vanno verificate. Gli ETF già osservati vengono riproposti fino a 180 giorni, entro il budget. Il catalogo e i precedenti 60 storici non vengono eliminati.
- Quattro blocchi giornalieri fino a 60 storici, senza duplicare tentativi nello stesso cutoff; mantengono le protezioni di quota e il checkpoint Sparcero. Fonte: Sparcero autorizzata per uso personale. Il piano giornaliero è cifrato; lo stato pubblico distingue copertura del piano da archivio cumulativo. Nessuna raccolta completa obbligatoria di tutto il catalogo.
- Radar: regime tecnico SWDA, proxy settoriali, momentum a 5/20 sedute, accelerazione, volumi, recuperi da drawdown e scatti recenti. Le ipotesi non richiedono passata sovraperformance di SWDA. Osservazioni registrate al rilevamento, senza ricostruire segnali o rendimenti a posteriori; grafico dalla chiusura disponibile al momento della prima osservazione e confronto SWDA quando le date coincidono.
- Stessa web app, sezione BOOST: sbloccare il radar cifrato con la password esistente; schede, ricerca per ISIN/ticker/tema, scenari locali di uscita +30/40/50% e trailing parametrico, non ordini. Notizie macro da RSS ufficiali BCE e Federal Reserve; nessuna attribuzione automatica delle notizie ai singoli ETF. Le osservazioni non sono segnali di ingresso o uscita.
- Obiettivo di ricerca +30–50% in 1–6 mesi, non previsione o promessa. Probabilità rialzo/ribasso e target prima dello stop restano N/D finché non disponibili serie rettificate, riferimenti indipendenti e validazione temporale fuori campione. Non sono ancora integrati fondamentali delle partecipate, flussi, notizie settoriali pertinenti, liquidità/spread verificati, calibrazione probabilistica, decisioni automatiche di entrata/uscita o rotazione del portafoglio virtuale. Nessuna movimentazione del portafoglio personale o promozione del simulatore.
- Test: `python -m unittest discover -s tests -p 'test_sparcero*.py'` e `node --test tests/*.test.cjs`. Archivio radar `docs/booster-watch.sealed.json` e piano `archive/sparcero-sector-plan.sealed.json`, AES-GCM; diagnosi pubblica esclusivamente aggregata. Il precedente piano integrale sotto è storico e non più in esecuzione.

## Aggiornamento 26/12/2026 — raccolta automatica Sparcero, solo ricerca

L'utente ha autorizzato l'avvio della raccolta automatica sul piano gratuito, per ricerca personale non commerciale. Riferimenti verificati il 26/12/2026: [licenza MiFID II](https://sparcero.com/mifid-ii-data-licence/) e [documentazione API](https://sparcero.com/documentation/mifid-ii-api/). La fonte documenta la raccolta programmata e l'uso personale/gratuito con attribuzione; nessuna licenza per dati a pagamento o per Yahoo è implicita. Limiti dichiarati: 50.000 richieste e 2 GB/giorno, con limiti ulteriori indicati dagli header. Market data by Sparcero.

- Nuovo workflow `.github/workflows/sparcero-collect.yml`: raccolta su main alle 00:37, 06:37, 12:37 e 20:37 UTC (orario italiano invernale 01:37, 07:37, 13:37, 21:37), con jitter; prima esecuzione su aggiornamento del workflow e possibilità di avvio manuale. Usa `ENABLE_ETF_SCANS`, `SPARCERO_API_KEY` ed `ETF_DATA_PASSPHRASE` già predisposti. Nessun costo attivato. Per fermare lo scheduler disattivare la variabile o impostare `enabled: false` nella policy (nessuna richiesta).
- `sparcero_collect.py` riutilizza il catalogo ufficiale Xetra e il seed ETFplus, identifica ISIN/MIC/valuta EUR, deduplica con precedenza al listing Milano. Massimo 60 per run, sequenziali, prima i mai tentati; poi quelli con tentativo più vecchio. Non ripete tentativi con lo stesso cutoff; riduce a 20 dopo anomalie gravi. 401/403/410: pausa almeno 24 ore; 429 o guasto: pausa almeno 6 ore e rispetto di Retry-After. Nessun retry immediato. Cutoff al giorno precedente; calendario e qualità per sede.
- I dati OHLCV **grezzi, non rettificati** vengono salvati in 16 shard cifrati AES-256-GCM in `archive/sparcero/`, separati dal vecchio archivio Yahoo e fuori dalla directory Pages. Nessun dato grezzo o credenziale in chiaro; ogni shard è verificato tramite decifratura prima del commit. Risposte vuote/regressive preservano la serie precedente, le revisioni sono contate e rimangono nella storia Git. Il checkpoint è cifrato anch'esso. Nessuna cancellazione dello storico precedente. Se un archivio è mancante o non autenticabile, non effettuare nuove richieste.
- `docs/sparcero-status.json` contiene solamente conteggi anonimi e stato; l'home mostra copertura, storici salvati, barre, blocco e seduta più recente. Questo stato non equivale a prezzi operativi. I 50 storici Yahoo già archiviati non si sommano alla nuova raccolta. I conteggi calendar-pass sono diagnostici.
- Gli storici Sparcero non sono rettificati per azioni societarie: nessun `Adj Close = Close`, nessun segnale, PAC, ranking finanziario operativo, paper trade o notifica basato su queste serie. Restano da verificare prezzi e volumi con riferimento indipendente, dividendi/split, UCITS e disponibilità broker, classificazione, copertura, total return e validazione del nuovo Booster. Il ramo Booster v2 resta separato; nessuna migrazione automatica dei modelli.
- Prima passata teorica: circa 13 giorni per ~3.065 ETF con tutti i blocchi pieni. Il piano non garantisce freschezza giornaliera di tutto l'universo; eventuali aumenti solo dopo collaudo, quote, tempi e dimensioni effettivi. Dopo il primo ciclo aggiornamento a rotazione. Tests: `python -m unittest discover -s tests -p 'test_sparcero*.py'` e test Node UI/motori.

## Aggiornamento 23/12/2026 — controllo licenza, affidabilità e carico

- La raccolta Yahoo via yfinance è **sospesa in attesa di autorizzazione documentata** per accesso automatizzato, volume e conservazione persistente (anche cifrata). La documentazione di yfinance descrive il progetto come non ufficiale, di ricerca e con uso dati soggetto alle condizioni Yahoo; non garantisce un tetto di richieste. Consultare https://ranaroussi.github.io/yfinance/index.html e https://legal.yahoo.com/xw/en/yahoo/terms/otos/index.html . La cifratura non conferisce diritti di utilizzo.
- L'archivio già salvato, il checkpoint, il secret e la demo non vengono cancellati o ricreati. Nessun nuovo segnale durante la sospensione. Valutare i diritti anche per i dati già conservati prima di ulteriori usi. Nessun abbonamento attivato.
- Preflight unico in `feed_policy.py` / `docs/feed-policy.json`: quattro finestre pianificate restano (00:15, 06:15, 12:15, 20:15 UTC); il job di raccolta si avvia solo con stato autorizzato e fuori da cooldown. Nessun run di mercato su push. I test e il deploy statico restano indipendenti. La prova repair non parte automaticamente su push.
- Con una fonte effettivamente autorizzata per uso, volume e archiviazione, revisione del riferimento di autorizzazione non sensibile e target: 60, poi eventualmente 90 e 120 soltanto dopo collaudo con limiti documentati, senza richieste parallele. Il target non è un limite ufficiale. Entrambe le rotazioni riducono a 20 dopo almeno 90% di errori su almeno 20 tentativi o 10 rinvii. Su 401/403/429 interruzione, tentativi rinviati, conservazione dell'ultimo checkpoint e cooldown almeno di 24 ore (401/403) o 6 ore (429), più lungo se Retry-After lo impone. Il preflight rispetta il checkpoint di cooldown.
- Ultima esecuzione del 23 dicembre: scan e deploy riusciti, 50 storici Xetra conservati, 0 originali ETFplus validi. Il gate qualità resta volutamente rosso; nessuna promozione dei repair. Il riepilogo Actions distingue raccolta/archivio dalla qualità operativa.

# ETF SCANNER 0.5.0 – Catalogo, raccolta privata, BOOST e PAC Optimizer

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
- Catalogo iniziale: **50 ETF**, 50 ISIN distinti, 40 categorie, identificati da schede/listini ETFplus verificati il 20/12/2026. Non sono ancora confermati tutti i simboli Yahoo, la disponibilità Fineco, la qualità dello storico o il KID aggiornato; nessun ETF è promosso come opportunità solo per l’inclusione.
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

## Novità 0.5.0 — Portafoglio virtuale BOOST

- Nuova sezione nella stessa applicazione, separata da portafoglio personale, PAC e backtest. Il simulatore registra capitale iniziale, liquidità, posizioni, ordini pendenti, acquisti/vendite/annullamenti, commissioni, utili realizzati e non realizzati, percentuale di operazioni in utile e curva del capitale. Esportazione JSON privata. Nessun broker, ordine effettivo o trasferimento di denaro.
- Il workflow ETF usa lo **stesso motore JS del BOOST** (`docs/engine.js` + `docs/virtual.js`, wrapper `paper_runner.py`). Il portafoglio sperimentale è inizializzato con i parametri di `config/virtual-boost.json`: capitale 10.000 €, 1.000 € massimo per ETF inclusi costi, fino a 3 nuovi segnali per seduta, quote intere, commissione 0,19% (min 2,95 €, max 19 €), trailing 10%. Sono parametri di collaudo, non raccomandazioni. La configurazione cloud vale alla creazione del registro; un registro iniziato conserva i suoi parametri, senza reset impliciti. La demo permette di modificare capitale, budget, stop e numero di segnali direttamente dall'app.
- Segnale alla chiusura solo con benchmark e copertura BOOST idonei, acquisto virtuale all'apertura della **successiva seduta prevista** (calendario della borsa). Se il dato originale di quella seduta non arriva in tempo, l'ordine è annullato quando si supera la data, non retrodatato. Un ETF/ISIN non può essere duplicato e il budget è limitato alla liquidità. I segnali non vengono ricostruiti retroattivamente dai dati reali. Lo stesso giorno ripetuto è idempotente.
- Trailing calcolato sul massimo di chiusura osservato; alla chiusura sotto soglia si accoda la vendita virtuale alla prossima apertura, quindi gap e commissioni possono comportare una perdita superiore allo stop teorico. Rettifiche, cambio di identità, assenza di prezzi originali o revisione delle ancore prezzo bloccano la valorizzazione/simulazione, senza aggiustamenti inventati. Dividendi, imposte e slippage non modellati; rendimento nominale di prezzo al netto delle commissioni, non total return.
- Il registro cloud viene salvato esclusivamente nel ciphertext dell'archivio privato e avanzato ad ogni GitHub scan anche ad app chiusa. Senza archivio attivo non vengono registrate operazioni reali di simulazione; il pubblico riceve solo lo stato del motore. In caso di errore del simulatore, la raccolta prezzi prosegue e il registro precedente viene conservato. Il dataset demo è sintetico e il relativo replay è interamente separato; nessun dato ricostruito, stale o candidato Xetra non classificato abilita acquisti.
- Test deterministici per segnale/esecuzione alla seduta successiva, trailing, costi, stop su rettifiche, assenza di backfill, liquidità, deduplica e separazione demo. Nessuna modifica al PRE-PUMP.

## Novità 0.4.4 — quattro blocchi giornalieri e monitor storico

- Raccolta programmata tutti i giorni alle 00:15, 06:15, 12:15 e 20:15 UTC (01:15, 07:15, 13:15 e 21:15 in Italia in inverno), anche nel weekend per gli storici. Ogni esecuzione conserva il budget e i controlli del provider, include i 50 strumenti rivisti e fino a 60 nuovi candidati Xetra; il gruppo di concorrenza serializza i run. Gli orari GitHub possono slittare.
- Con 2.946 candidati ancora da tentare dopo il primo blocco di 60, il limite teorico di 240 candidati/giorno richiede circa 13 giorni di calendario; ritardi, cooldown, catalogo non disponibile o controlli falliti possono allungare i tempi. In modalità diagnostica il blocco scende a 20 anche dopo almeno 10 rinvii. Il checkpoint corrente non viene azzerato.
- Monitoraggio aggregato del blocco: storici accettati, barre totali, lunghezza minima/mediana/massima, copertura sedute, intervallo ultima seduta disponibile, numero di storici realmente conservati nell'archivio cifrato. Nessun prezzo, volume o identificativo Xetra nei nuovi aggregati. Il conteggio per blocco esclude candidati non selezionati e serie vecchie dopo tentativo fallito.
- Senza il secret ETF_DATA_PASSPHRASE si verifica la disponibilità degli storici ma non si conservano i prezzi: non confondere ricostruzioni accettate con un archivio recuperabile. Prima di attivare raccolta storica persistente verificare i termini del feed; i candidati Xetra e le serie riparate restano solo ricerca.

## Novità 0.4.3 — associazione ISIN / listing Xetra

- L'ISIN del riferimento ufficiale Xetra (attivo, EUR, ETF, associazione univoca, fonte fresca) può essere utilizzato quando il lookup ISIN di yfinance non restituisce un ISIN valido. Si richiede la concordanza esatta di ticker, mercato Xetra (GER), valuta EUR e tipo ETF sia nella scheda Yahoo sia nei metadati della serie scaricata. Nessun cambio di borsa, ticker indovinato o matching per nome. Un ISIN valido restituito dal lookup ma diverso da quello ufficiale, o un'identità della serie discordante, blocca lo strumento. Il risultato è contrassegnato come catalogo Xetra + listing Yahoo, non come ISIN confermato indipendentemente dal provider.
- Il lookup sperimentale di yfinance può consultare un servizio terzo; non è garanzia di conferma diretta da Yahoo. Il test di ricerca per ISIN ha trovato il ticker Xetra esatto solo per 2 dei primi 6 candidati; per tutti e 6 i metadati quote e chart coincidevano. Il metodo nuovo non dipende dalla presenza dell'ISIN nella ricerca per testo.
- La diagnostica distingue serie accettate con lookup ISIN concordante da serie associate mediante catalogo/quote/chart, senza pubblicare i simboli Xetra. Si riprova una sola volta dal primo blocco dopo il cambio di regola, conservando i conteggi della precedente prova ma non sommandoli al nuovo ciclo.
- Identità coerente non equivale a prezzi validati, UCITS, KID o disponibilità Fineco: tutti i candidati nuovi restano solo ricerca e devono superare gli stessi filtri di qualità e calendario. Nessuna promozione operativa automatica, nessuna modifica al PRE-PUMP.

## Novità 0.4.2 — avanzamento automatico a blocchi

- La GitHub Action ETF programmata nei giorni feriali alle 20:15 UTC (21:15 a dicembre in Italia; `ENABLE_ETF_SCANS=1`) continua automaticamente, indipendente dal PC. Ogni esecuzione tenta il catalogo Milano e fino a 60 nuovi candidati Xetra, entro il budget già previsto di 900 secondi più richiesta in corso. Se l'ultimo blocco di almeno 20 tentativi ha almeno il 90% di errori, in modalità diagnostica il blocco successivo è al massimo 20. Non vengono aggirati limiti o circuit breaker del provider.
- Senza secret, `docs/market.json` salva solo una posizione opaca nel catalogo ordinato deterministicamente e conteggi aggregati per ciclo, esito e motivo di fallimento; niente lista Xetra o prezzi pubblicati. Non si riparte ogni giorno dai cinque ticker precedenti. Il cursore avanza soltanto per il prefisso realmente tentato; richieste rinviate per limite temporale/provider restano da riprovare. Raggiunta la fine si riparte in un nuovo ciclo; le aggiunte prima del cursore entrano nel ciclo successivo. Conteggio non cumulativo fra cicli e non garanzia di univocità totale se il catalogo cambia. Il catalogo non disponibile blocca nuovi tentativi Xetra, senza azzerare il cursore.
- Con secret, rotazione basata sull'ultimo tentativo dei singoli candidati e conservazione delle serie cifrate; il cruscotto distingue candidati realmente tentati, storici disponibili e recuperati. Il checkpoint diagnostico NON equivale a prezzi salvati. Il completamento dipende dalla copertura Yahoo, dai limiti e dalla verifica UCITS: con 60 candidati per seduta e 3.006 candidati servono idealmente almeno 51 run; gli errori possono allungare i tempi. Nessun segnale con dati ricostruiti o non classificati.

## Novità 0.4.1 — recupero Yahoo e collaudo più ampio (storico)

- Download originale preferito, senza cambiare filtri OHLCV, calendario, ISIN, valuta e copertura. Solo se l'originale non supera i controlli si tenta `yfinance[repair]==1.9.0`, storico a due anni con date esplicite sino all'ultima seduta conclusa; valuta della serie EUR confermata nuovamente. Circuit breaker 429 invariato. Si registrano separatamente modifiche di campi, righe segnalate Repaired? e correzioni Adj Close non necessariamente marcate da yfinance. Nessun prezzo inventato dal nostro codice.
- Stato `repaired`: ultima seduta recuperata, serie internamente coerente, **solo ricerca**. Non conta per BOOST, acquisti PAC, avvisi o score live. Le serie ricostruite non possono essere promosse implicitamente tramite merge incrementale. Lo storico riparato di due anni può essere più corto dello storico originale; nessun mescolamento arbitrario fra origini. Il dataset corrente cifrato viene aggiornato senza cancellare revisioni Git precedenti. Una chiusura confrontata non certifica l'intera serie rettificata.
- Il collaudo `repair_probe.py` ha recuperato 5/5 strumenti con 506 sedute ciascuno. Confronto manuale locale della seduta 18/12/2026, stesso listing ETFplus (schede Borsa Italiana con riferimento datato): per tutti i nove ETF SWDA, VUAA, XNAS, EIMI, URNU, JEDI, XDWF, AGGH e XEON, OHLC 9/9 entro tolleranza 0,1%, volume esatto 6/9 (SWDA, XEON e XDWF non identici). Nessuna verifica indipendente di Adj Close o intero storico. `docs/repair-validation.json` conserva solo esiti e URL, non le quote; non promuove automaticamente future barre riparate.
- La scansione di collaudo senza secret ora tenta fino a 50 ETF verificati a Milano e 5 candidati Xetra, entro 900 secondi più richiesta in corso. Nessuna pubblicazione di prezzi. Per l'universo completo continuano a valere le rotazioni con archivio privato e i limiti di feed; nessun dato non classificato genera segnali. Il dashboard distingue originali validi, ricostruiti, errori/storico e non tentati. Gate di qualità indipendente: se zero dati originali idonei il workflow segnala ancora mancata operatività, anche in presenza di recuperi.
- Primo workflow esteso del 20/12/2026: 45/50 ETFplus recuperati e coerenti con i controlli interni (copertura 99,22–100% sullo storico accettato), 5 ETFplus in errore (NDIA e LITM storico troppo corto, WQTM e RARE copertura insufficiente/recupero fallito, WBLD tipologia non confermata); 0/5 probe Xetra riusciti. 0 strumenti originali aggiornati idonei: soltanto dati ricostruiti, gate operativo continua sospeso.
- Fonti ufficiali usate manualmente per il campione, non scraping. `--reference` permette il confronto con un file privato di chiusure ufficiali; esiti datati separati dalla qualità interna, nessun upgrade operativo automatico. Non attivato alcun feed a pagamento o TradingView come backend.

## Novità 0.4.0 — discovery senza tetto di 50 (storico)

- Fonte ufficiale: [Deutsche Börse T7 Xetra — elenco strumenti](https://www.cashmarket.deutsche-boerse.com/resource/blob/1528/b52ea43a2edac92e8283d40645d1c076/data/t7-xetr-allTradableInstruments.csv). CSV giornaliero, schema documentato, niente scraping del sito. Validati MIC, tipo ETF (non ETC/ETN), stato Active/Active, ISIN, valuta, date di negoziazione e collisioni ticker. Una sola quotazione EUR per ISIN; Milano verificata ha precedenza. Non confondere numero di righe, ISIN e UCITS.
- Primo import locale (20/12/2026, file T7 riferito al 21/12/2026): 3.285 righe ETF, 3.170 ISIN nel file, 3.052 ISIN attivi in EUR, 46 sovrapposti ai 50 ETFplus; **3.056 candidati distinti**, di cui 3.006 in verifica. Non è un elenco completo di tutti i mercati europei né garanzia di acquisto Fineco. Il dataset T7 non attesta UCITS/KID/negoziabilità in Italia: le nuove righe entrano solo in ricerca, obbligazionari da verificare separati. Nulla viene promosso automaticamente al BOOST o PAC.
- `catalog_discovery.py` ricostruisce l'universo a ogni scansione, conserva pubblicamente solo i conteggi in `docs/catalog-status.json`; l'elenco unificato è consultabile nell'archivio cifrato personale dopo sblocco. File originale non ripubblicato. Fonte non disponibile o schema cambiato: ultimo conteggio marcato stale, nessuna nuova ricerca su righe non aggiornate. `python catalog_discovery.py --file /percorso/file.csv` valida un file locale.
- Senza secret (nel rilascio 0.4.0): 9 probe Milano e fino a 2 probe Xetra, senza pubblicare prezzi. Con secret: benchmark, fino a 5 nuovi candidati, 50 strumenti rivisti, eventuali ticker aggiuntivi, fino ad altri 20 candidati; rotazione per data dell'ultimo tentativo, budget 900 secondi più eventuale richiesta in corso. Circuit breaker 429. Il resto resta in attesa; storia precedente non diventa live. Xetra richiede valuta EUR, exchange GER e ISIN Yahoo coincidente, storico massimo 2 anni per i candidati. La rotazione estesa richiede molte sessioni; non è una scansione live simultanea dell'intero universo. Prima di ampliare il ritmo verificare qualità/diritti del feed e limiti del provider. Non esiste ancora un secondo operatore prezzi indipendente.
- BOOST conserva soglia di copertura 80% dei soli ETF classificati e benchmark coerente; il PAC non usa prezzi di candidati non verificati. La web app distingue catalogo totale, candidati, validi e lista cercabile/paginata; i dati personali sono invariati. Nessun cambiamento a PRE-PUMP.

## Novità 0.3.0 – privacy e affidabilità
- **Catalogo pubblico:** `config/universe.json` e copia `docs/catalog.json` con fonte, ticker, ISIN e categoria; nessuna posizione o importo personale. 47 ETF candidabili al filtro BOOST, i 2 difensivi e SWDA restano fuori. Verificare anche la negoziabilità Fineco. Ticker senza `.MI` e ISIN riconosciuti nel PAC anche prima dei prezzi.
- **Workflow in collaudo senza secret alla versione 0.3.0:** eseguiva un probe dei nove strumenti iniziali e pubblica soltanto stati e conteggi; 41 in attesa. Nessuna barra, quotazione o prezzo nei nuovi snapshot pubblici. La qualità 0/50 fallisce esplicitamente; non si genera una classifica. Il feed indipendente automatico non è ancora disponibile. Le schede Borsa Italiana mostrano le chiusure del 18/12/2026: il problema Yahoo non equivale a una mancanza di contrattazioni. L'importazione privata `--reference` di un CSV ufficiale (`ISIN,Date,Close,Symbol`) confronta prezzi effettivi della stessa quotazione/date, ma non ricostruisce Adj Close né attiva segnali.
- Cache incrementale con richieste per intervallo di date; sovrapposizione di almeno 5 barre con concordanza di Close e Adj Close, altrimenti download completo. Un tratto storico più breve può essere utilizzato se supera gli stessi controlli di copertura recenti. Nessuna interpolazione. Nuovi ETF con meno di 220 sedute restano in attesa. Il provider Yahoo resta non garantito e senza feed alternativo automatico certificato.
- **Archivio cifrato personale:** previo controllo delle condizioni del provider, creare un repository Actions secret `ETF_DATA_PASSPHRASE` (password casuale, unica, almeno 20 caratteri, massimo 256). Non inviare la passphrase in chat o commit. Con il secret la scansione completa scrive solo ciphertext AES-256-GCM (salt e nonce casuali, PBKDF2-SHA256 600.000 iterazioni, gzip), non le serie in chiaro; file temporanei eliminati alla fine del runner. L’archivio cifrato è pubblico in forma non leggibile senza la chiave. Sbloccare con la stessa passphrase nella web app HTTPS, conservata solo in memoria per la sessione salvo lo sblocco persistente facoltativo descritto sopra; off-line o snapshot non allineati non generano segnali. Perdere la passphrase rende lo storico non recuperabile. Una rotazione richiede procedura di ricifratura, non cambiare arbitrariamente il secret. Il codice non garantisce da solo la conformità alle licenze, verificare i termini prima di attivare raccolta completa. Nessun servizio a pagamento attivato.
- Per i dati pubblicati in passato non viene riscritta la storia Git: vecchi commit/archivi pubblici restano consultabili. Il nuovo flusso non li ripubblica in chiaro su Pages. Per un eventuale ritiro concordare una procedura separata con il proprietario del repository. Nessuna modifica al PRE-PUMP.
- Riferimenti: [catalogo ETFplus](https://live.euronext.com/it/markets/milan/etfs/list), [termini/accordi Euronext](https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types), [avvertenze yfinance](https://github.com/ranaroussi/yfinance).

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
python scanner.py --limit 9 # salva in private-data/ (ignorata da Git)
```
Le richieste di mercato richiedono rete Yahoo, pacchetti e calendari.
Gli ETF aggiuntivi sono mantenuti nell’universo degli snapshot privati, ma non diventano classificati BOOST automaticamente. Il catalogo separato contiene i 50 strumenti verificati per identità di quotazione.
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
   questi controlli, configurazione secret e verifica delle condizioni del provider: cron lun–ven alle 20:15 UTC (21:15/22:15 italiane).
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
- Storico locale salvato su richiesta; snapshot di mercato salvati in forma cifrata nel nuovo workflow; le copie locali private possono essere archiviate con SHA-256 e gzip. Riproduzione multi-ETF, benchmark World/S&P 500 separati,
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
node --test tests/engine.test.cjs tests/render.test.cjs tests/vault.test.cjs
# con server locale e Playwright+Chromium installati
node tests/browser.cjs
```
I test includono regressioni per BOOST su dati stale, esclusione monetari/obbligazionari, copertura, listing duplicati e benchmark. Lo script browser è incluso per il collaudo operativo; i risultati del feed sono riportati nella diagnostica.

## Origine dei componenti
Vedi [REUSE.md](REUSE.md). Nessuna operazione di scrittura sul repository originale.

### Diagnostica separata: yfinance `repair=True`

Il workflow `ETF Yahoo repair comparison` confronta il metodo standard con la modalità di riparazione yfinance su cinque ETFplus, per la seduta del 18/12/2026. Installa le dipendenze opzionali di repair soltanto nel job diagnostico. Registra esclusivamente presenza dei campi, conteggi, cambiamenti dei campi e superamento dei controlli, senza pubblicare prezzi. Nessun aggiornamento dello scanner operativo: una barra ricostruita non è conferma indipendente del prezzo ufficiale. TradingView non fornisce un'API dati pubblica per questo impiego; i grafici/link eventualmente disponibili non equivalgono a una licenza di raccolta automatica.



## Novità 0.5.2 — home opportunità BOOST
- Avvio diretto sulle opportunità rispetto a SWDA; nessun menu o collegamento in alto. Archivio/demo e tutti gli strumenti, incluso PAC, portafogli, storico e impostazioni, restano accessibili sotto i risultati. Catalogo e diagnostica in sezione richiudibile.
- Filtro di presentazione sperimentale in due fasi: con le stesse garanzie di qualità e copertura del BOOST (80%, almeno tre ETF, benchmark e seduta coerenti), calcola la forza relativa (differenza in punti percentuali dei rendimenti rettificati in EUR sulle stesse date) a 20 e 60 sedute. Se la media equiponderata dei rendimenti assoluti e relativi della categoria è positiva in entrambi gli orizzonti, ordina le categorie con priorità 0,6 × excess 20 + 0,4 × excess 60/3. Nelle prime tre categorie sceglie al massimo un ETF già idoneo BOOST con excess 20 positivo, per score decrescente. Mostra zero se non ci sono candidati. Non forza selezioni.
- Il catalogo è un campione di proxy ETF, non un feed di indici settoriali indipendente; le categorie con un solo prodotto hanno rappresentatività limitata. Non sono ancora validati feed alternativi, riduzione delle richieste, spread/negoziabilità Fineco o performance della nuova regola fuori campione. Il filtro non cambia il ranking storico del portafoglio virtuale e non promuove automaticamente strategie.
- Nessun cambiamento alla policy di raccolta, checkpoint, archivio, credenziali, schedulazione o PRE-PUMP.

## Novità 0.5.3 — filtri BOOST avanzati e confronto storico
- Modulo indipendente `docs/boost-filters.js`; il ranking del motore paper/virtuale e i ledger esistenti non vengono promossi o modificati. La home mostra massimo tre categorie (un candidato per categoria). Mantiene benchmark SWDA.MI con ISIN IE00B4L5Y983, data comune, almeno 80% del catalogo classificato, serie originali verificabili, filtri BOOST base. Il 60% dei proxy confrontabili della categoria deve avere excess positivo sui 20 e 60 giorni e la copertura della categoria deve essere almeno 80%; un proxy singolo non è ampiezza dei sottostanti.
- Analisi su date allineate: excess 5/20/60/120 sedute (120 informativo), accelerazione = excess delle ultime 20 meno excess delle 20 precedenti, information ratio annualizzato delle differenze giornaliere su 60 sedute, volatilità annualizzata su 60, massimo drawdown 60, distanza SMA50, volume medio 5 / 20 precedenti, controvalore mediano stimato (prezzo di chiusura non rettificato × volume scambiato su 20 sedute). Quest'ultimo non misura spread, AUM, flussi o liquidità di tutte le sedi.
- Condizioni aggiuntive, sperimentali: excess 20/60 positivo, RSI 40–78, SMA50 distanza −2/+18%, vol 60 ≤55%, max DD 60 ≥−25%, information ratio positivo, almeno 18/20 osservazioni con volume positivo, controvalore mediano ≥50.000 EUR. No metriche mancanti. Categoria ordinata per 0,6 × excess 20 + 0,4 × excess 60/3 + 0,15 × accelerazione; nelle prime tre precedenza allo score opportunità = 50% vecchio score BOOST, 20% information ratio (clamp 50+15×IR), 15% accelerazione (clamp 50+5×excess acceleration), 15% RVOL (clamp 50+35×(RVOL−1)). Non probabilità. Momentum emergente = accelerazione ed excess 5 positivi con prior excess 20 ≤0; ripartenza = precedente drawdown ≥3% in modulo, prezzo recupera SMA20 negli ultimi 5 giorni ed excess 5 positivo; altrimenti momentum confermato. I filtri restano prudenziali anche per il momentum emergente (excess 60 positivo).
- Controlli esterni documentabili **manualmente in locale**, ciascuno con fonte e data: spread, TER, AUM in EUR milioni, flussi netti 20 sedute in % del patrimonio iniziale, ampiezza dei componenti, sovrapposizione ponderata del portafoglio, Fineco, KID, UCITS azionario non a leva/inverso e catalizzatori. Spread >0,6% e dichiarazione negativa per Fineco, KID o struttura escludono; TER >0,8%, AUM <50 milioni, flussi <−2%, ampiezza <50%, overlap >50%, catalizzatori negativi sono avvertenze, non criteri statistici dimostrati. Scadenza spread stessa seduta, flussi/ampiezza/Fineco 7 giorni, catalizzatori 14, altri 30; osservazioni posteriori alla seduta o incomplete non valgono. Non sono fonti automaticamente verificate; mancanza non diventa semaforo verde. Le schede restano candidati tecnici; i controlli manuali non generano ordini. Duplicati ISIN e categorie già in portafoglio sono avvertenze locali, non prova del look-through reale. Nessuna trasmissione di evidenze o posizioni a GitHub.
- Confronto storico locale dei vecchi e nuovi filtri a 63/126/252 sedute: osservazioni ogni 21 sedute, ingresso all'apertura successiva su prezzi rettificati e uscita alla chiusura dell'orizzonte; stesso intervallo del benchmark, €1000 teorici per singolo candidato, quote frazionarie rettificate, commissioni configurate uguali per benchmark e ETF; no imposte, spread o slippage. Esclude serie riparate e segnali senza copertura; controlli esterni non storicizzati esclusi. Confronta excess medio, numerosità, esiti sopra benchmark e mancanti, non il rendimento di un unico portafoglio. Catalogo attuale, finestre sovrapposte, rettifiche storiche, bias di sopravvivenza e assenza di validazione fuori campione espliciti. La demo è sintetica, non evidenza che il filtro migliori il rendimento. Il filtro non viene automaticamente promosso.
- Fonti esterne e raccolta automatica non attivate, nessuna modifica al secret, archive, PRE-PUMP o schedule. I nuovi filtri richiedono la validazione fuori campione e dati licenziati prima dell'uso operativo.
