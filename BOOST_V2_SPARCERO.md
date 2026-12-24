# BOOST v2 — piano tecnico e collaudo Sparcero (24/12/2026)

## Perimetro
Soltanto ETF Scanner. PRE-PUMP, PAC Optimizer, ledger virtuale esistente, main, cron, feed policy Yahoo e archivio cifrato rimangono invariati. Nessun costo o ordine reale. Il ramo è sperimentale.

## Fonte e collaudo iniziale
- API documentata: https://sparcero.com/documentation/mifid-ii-api/
- Xetra: https://sparcero.com/exchanges/xetra/
- Termini dichiarati dal fornitore: https://sparcero.com/mifid-ii-data-licence/
- API gratuita con account personale; dati post-trade in ritardo, attribuzione obbligatoria se mostrati. 50.000 richieste/2 GB al giorno dichiarati. Non è un accordo per tutti gli altri dataset, non si autorizza implicitamente lo storage di Yahoo. Verificare anche la conservazione persistente, eventuali limiti di mercato, attribuzione e termini prima di salvare serie.
- Xetra: storico dichiarato dal 10/09/2025, non rettificato per dividendi o split. La crescita di prezzo non è il total return; non usare `Adj Close = Close` per forzare l'idoneità. Servono azioni societarie affidabili e confronto su valuta, listing e sessioni identici. Non sostituire automaticamente SWDA.MI con un listing differente.
- Il probe di sola lettura non salva dati grezzi. Ricalcola catalogo ufficiale Xetra con le funzioni esistenti, verifica recenti quotazioni in gruppi di massimo 500 ISIN e un campione delle serie OHLCV (default 20, massimo 60). Assenza nella finestra di quotazioni recenti non equivale a assenza di storico, soprattutto durante festività. Non è un test di completezza di tutte le serie. Distingue barre incomplete/malformate e esclude giornata ancora in corso. Non pubblica ISIN, prezzi, dati personali o credenziali nei risultati.
- Confrontare in seguito le serie di un campione con fonte indipendente e calendario, verificare UCITS, KID, liquidità, valuta e acquistabilità Fineco. Portare i prezzi validati in archivio separato solo dopo autorizzazione e collaudo. Non sbloccare Yahoo né bypassare i limiti.

## Avvio una tantum
1. Creare un account gratuito su https://sparcero.com/ (nessun acquisto).
2. Dal dashboard ottenere API key. Inserirla **solo** in GitHub Settings → Secrets and variables → Actions → New repository secret, nome `SPARCERO_API_KEY`; non inserirla nella chat, in Git, in URL o nel frontend.
3. Per prova locale, configurare la chiave come variabile d'ambiente protetta e lanciare dalla radice `python sparcero_probe.py --sample 20`. Lo script richiede rete e il catalogo ufficiale fresco; alternativa `--catalog-file` per CSV ufficiale locale già disponibile. Nessun dato grezzo su disco.
4. Test offline: `python -m unittest discover -s tests -p test_sparcero_probe.py`.
5. Il segreto da solo non attiva alcun workflow. Dopo un test reale riuscito, procedere ad integrazione separata e gradualità del carico. Non anticipare l'attivazione automatica.

## Design nuovo Booster
- Obiettivo: opportunità tattiche 1–6 mesi, sovraperformance futura a SWDA, non requisito di sovraperformance passata. Niente ordini reali.
- Home: regime di mercato con data/fonti e confidenza; settori e temi emergenti; watchlist ETF; rialzi almeno +10% in brevi finestre negli ultimi 60 giorni con date effettive; ETF +5/+10% nell'ultima settimana; opportunità promettenti e recuperi post-crollo (30/60 giorni); opportunità mancate per valutare l'algoritmo.
- Due segnali indipendenti: hype (accelerazione precoce, ampiezza componenti, volumi relativi, nuovi catalizzatori, flussi ove disponibili), recupero (ribasso 30/60 giorni, fondamentali ponderati per holdings, ragione del ribasso, conferme di stabilizzazione e inversione). Evitare requisito generalizzato di extra-rendimento positivo storico e SMA200. Dati mancanti = sconosciuto, non verde né zero; distinguere quotazione/volume da flusso di capitale. Regime macro separato da ranking. Tutte le soglie da calibrare, nessuna probabilità inventata.
- Una quotazione EUR per ISIN, strumenti azionari UCITS verificati e acquistabili; esclusione prodotti a leva/inversi per default. Distinguere prova proxy dal prodotto acquistabile. Usare holdings e fondamentali con data di pubblicazione, non dati futuri o holdings attuali per il passato. Valutare overlap/settore, liquidità, spread, TER e commissioni. Fonte ETF, macro, notizie e flussi da autorizzare separatamente.
- Backtest walk-forward con segnali point-in-time, esecuzione seduta successiva, tracking a 21/63/126 sedute, soglie +10/20/40%; confronto SWDA total return nell'identico periodo e valuta, commissioni, slippage, max drawdown e probabilità con campioni e calibrazione. Controllare bias di sopravvivenza, finestre sovrapposte, rettifiche, regimi, risultati fuori campione. Nessun punteggio trasformato in percentuale di successo senza validazione.
- Portafoglio paper separato dall'esistente; test di regole di uscita a obiettivo, deterioramento segnali, trailing modificabile. L'uscita a +40% è uno scenario da simulare, non promessa; i gap possono superare lo stop. Dashboard e notifiche solo quando feed e metriche soddisfano la qualità.
- Sequenza: pilot fonte → archivio separato e rettifiche → regime/settori → hype e recovery → replay e calibrazione → home e simulatore → monitoraggio parallelo → rilascio dopo verifiche. La profondità di 15 mesi non permette da sola validazione su più cicli. Non sostituisce raccolta storica pluriennale.

## Stato
Collaudo reale del 24/12/2026, [run 51629313136](https://github.com/LucaRevrenna/etf-scanner/actions/runs/51629313136): SWDA 306 barre XMIL e 328 XETR, fino al 23/12. Catalogo Xetra 3.061 ISIN, 3.054 con quotazione recente (99,77%); 20/20 storici non vuoti, 19/20 con almeno 220 barre, nessuna barra incompleta o malformata nel campione. Questi sono controlli strutturali del provider, non un confronto indipendente né una verifica delle rettifiche. Nessuna scansione attiva via Sparcero e nessun abbonamento.

## Validazione storica fase 2
- `sparcero_quality.py`: verifica sessioni del calendario della sede (XETR/XMIL), mancanze interne, ultima sessione attesa, righe fuori calendario; assenza prima della prima osservazione non prova un problema del provider. Soglia diagnostica: 220 sedute valide; variazioni grezze di almeno 20% tra sedute consecutive e sedute a volume zero sono flag per revisione, non split/dividendi confermati. Nessuna ricostruzione delle barre mancanti. Il nuovo probe usa le medesime richieste della prova precedente, senza pubblicare serie di prezzi.
- `calendar_pass` significa solo controlli strutturali/calendario. Confronto indipendente, eventi societari, total return, autorizzazione alla conservazione e operatività rimangono non verificati. Non usare dati per Booster/PAC prima di completare questi passaggi.
- Test offline: `python -m unittest discover -s tests -p 'test_sparcero*.py'`. La verifica reale del nuovo calendario è demandata al workflow diagnostico sul ramo.

## Integrazione del percorso di ricerca (24/12/2026)

- `sparcero_feed.py` riutilizza il catalogo ETFplus/Xetra dello scanner e collega i listing esattamente per ISIN, MIC e valuta EUR: ETFP → XMIL, Xetra → XETR. Una sola quotazione per ISIN, benchmark Milano in priorità. Non interroga Yahoo e non sostituisce mercati tra loro.
- Il nuovo percorso conserva OHLCV grezzo esclusivamente in memoria, separato dallo schema `funds/bars` del motore operativo. Non crea un Adj Close fittizio, non chiama il PAC o il simulatore, non sovrascrive lo storico cifrato di Yahoo. Le anomalie di calendario, volume zero e discontinuità restano segnalate. Il confronto con un riferimento privato indipendente richiede esattamente ISIN, MIC, valuta e seduta; una corrispondenza singola non certifica il rendimento rettificato.
- Limite massimo 60 per blocco, richieste sequenziali, arresto su errore provider senza retry; il workflow sperimentale prova 10 ETFplus + 10 Xetra e stampa solo conteggi aggregati, con attribuzione Sparcero. Nessun aggiornamento di main, cron, archivio, segnali o PRE-PUMP. Un risultato strutturale positivo non implica idoneità operativa.
- Correzione del riepilogo del primo pilot: 3.054/3.061 indicavano **quotazioni recenti**, non 3.054 storici scaricati. Gli storici furono verificati su un campione di 20, oltre al benchmark nelle due sedi.
- Prima della produzione restano: conferma dei diritti di conservazione, archivio separato e rotazione persistente, rettifiche/eventi indipendenti, verifica volume/prezzi su medesimo listing, e qualità finanziaria. Il feed MiFID gratuito non comprende lo storico rettificato; le distribuzioni del prodotto ETF Details sono a pagamento. Nessun abbonamento autorizzato.

### Esito reale dell'integrazione di ricerca — 24/12/2026, 18:30 CET
- [Workflow Sparcero](https://github.com/LucaRevrenna/etf-scanner/actions/runs/51634763247): 20/20 storici restituiti, 6.236 barre grezze, nessun rinvio né arresto provider. Xetra 10/10, 3.279 barre (327–328), 9/10 calendario valido; Milano 10/10, 2.957 barre (239–306), 7/10 calendario valido. Tutti i 10 Xetra mostrano almeno una seduta a volume zero, nessun Milano; zero serie con discontinuità grezze >=20%. Totale calendario 16/20. Nessun dato conservato o nuovo segnale.
- 21 test Sparcero offline superati; [suite generale ETF](https://github.com/LucaRevrenna/etf-scanner/actions/runs/51634763272) Python e Node completata con successo. Il risultato prova il collegamento al nuovo adattatore di ricerca, non autorizza segnali operativi né certifica rettifiche/total return, volumi o acquisti simulati. Prossimo punto: verificare indipendentemente anomalie di volume e corporate actions prima di archiviazione/produzione.


## Anteprima V2
Implementato motore tecnico dimostrativo separato, con dati sintetici e blocco esplicito di tutti i segnali reali. Dashboard autonoma, test su accelerazione, recupero, date degli scatti, dati mancanti, duplicati e interazioni portafoglio locale. Pulsante Analizza Scanner prepara un riepilogo locale, non chiama API ChatGPT. Ancora da collegare fonte rettificata e archivio autorizzato; ciclo macro, catalizzatori, fondamentali, calibrazione e registro mancate opportunità non implementati. Nessun costo o modifica a produzione.

## Validazione del percorso di ricerca — 24/12/2026
- [Collaudo isolato](https://github.com/LucaRevrenna/etf-scanner/actions/runs/51640002446): 48 ETF, 14.391 barre, 39 serie conformi al calendario, tre osservazioni tecniche; tasso sui depositi BCE disponibile. Archivio cifrato/decrittato correttamente in memoria usando il secret ETF già configurato; nessun file pubblicato o persistito.
- Il feed ufficiale Sparcero MiFID II consente uso personale e redistribuzione gratuita con attribuzione (https://sparcero.com/mifid-ii-data-licence/). Prezzi grezzi, niente split/dividendi rettificati. Separazione dati di ricerca da segnalazioni e vecchio archivio. Il nuovo raccoglitore seleziona i proxy Milano classificati, non tutto il catalogo Xetra.
- Automazione con commit persistente e deploy main NON attivati, in attesa di autorizzazione esplicita. Il workflow isolato ha permessi read-only, non schedulato, non pubblica dati. ECB rate è un indicatore di contesto locale e non un ciclo macro globale.
- Replay fuori campione implementato per dati rettificati point-in-time verificati; nessuna stima reale calcolabile con l'attuale storico grezzo. Fondamentali, eventi societari, catalizzatori, flussi e capacità di sovraperformare restano da verificare.
