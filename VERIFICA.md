# Intona: come calcola, quanto fidarsi, come provarla

**Nessuna prova con uno strumento vero è ancora documentata.** I millimetri dell’app sono stime ragionate, controllate al computer. Per confermarle serve suonare: la [prova guidata con l’euphonium](#la-prova-con-leuphonium-mezzora) dura mezz’ora.

| Che cosa | Come è stato controllato | Esito |
| --- | --- | --- |
| L’ascolto | Suoni sintetici di altezza nota, da 40 a 1500 Hz, anche con rumore o senza fondamentale | Errore sotto 1 cent |
| L’ascolto in sala | Suona anche un altro strumento, una quinta sopra e 10 dB più piano | Nota giusta riconosciuta 48 volte su 48, prima 28 |
| La formula della pompa | Modello acustico indipendente | 10 mm valgono 11,4-11,5 cent, la formula dice 11,6 |
| Il percorso completo | Lo stesso modello, 120 strumenti virtuali per tipo | Vedi [le prove al computer](#le-prove-al-computer) |
| I millimetri su uno strumento vero | Da fare | |

## Che cosa calcola

**Dallo scarto ai millimetri.** Il riferimento è il temperamento equabile: per la nota MIDI reale m la frequenza giusta è La × 2^((m − 69)/12), e lo scarto in cent è 1200 × log₂(frequenza sentita / frequenza giusta). Positivo vuol dire crescente. La lettura trasposta cambia il pentagramma, non il bersaglio. Se L è la lunghezza giusta del tubo ed e lo scarto, il tubo da aggiungere è **L × (1 − 2^(−e/1200))**, diviso per i bracci che scorrono: due nelle pompe, uno nel cannello. Con L = 3000 mm e +20 cent sono 17,2 mm.

| | Lunghezza a vuoto | 10 mm di generale valgono | Per +20 cent servono |
| --- | --- | --- | --- |
| Tromba in Sib | 1,48 m | 23 cent | 8,5 mm |
| Euphonium in Sib | 2,96 m | 12 cent | 17 mm |
| Tuba in Sib | 5,93 m | 6 cent | 34 mm |

Dopo ogni spostamento l’app riascolta e impara quanto risponde davvero quella pompa. Se la nota si muove molto meno o molto più del previsto non corregge alla cieca: chiede se la pompa è davvero a quella misura.

**Lo strumento che si scalda.** Suonando, lo strumento sale. Se i pistoni si regolassero sul La, ognuno assorbirebbe un pezzo di quella salita. Per questo l’app riascolta una nota a vuoto prima di ogni pompa e regola i pistoni rispetto allo strumento com’è in quel momento. Alla fine, a strumento caldo, ripassa la generale. Il «ritocco prima delle prove» è solo quest’ultimo passo.

**Le combinazioni.** Due tubi sommati sono un po’ più corti del giusto, quindi 1+2 cresce anche se 1 e 2 da soli sono perfetti. L’app tiene i pistoni singoli calanti di 2-4 cent, dentro la tolleranza, e divide lo scarto fra tutte le note:

| Combinazione | Con i pistoni singoli perfetti | Con il compromesso |
| --- | --- | --- |
| 1+2 | +11 | da +3 a +5 |
| 2+4, con 4 pistoni non compensati | +25 | +18 |
| 1+3, con 3 pistoni | +16 | +5 |
| 1+2+3, con 3 pistoni | +39 | +27 |
| 2+3, con 3 pistoni | 0 | −10 |

Le ultime tre righe valgono per gli strumenti a 3 pistoni non compensati e senza anello: lì il 3° si tiene lungo apposta, perché 1+3 e 1+2+3 si usano più di 2+3. È la prassi descritta da [Bough per la tuba](https://theinstrumentalist.com/?p=5413) e da [Lumpkin per l’euphonium](https://theinstrumentalist.com/november-2013/intonation-problems-of-the-euphonium/). Su tromba, cornetta e flicorno soprano 1+3 e 1+2+3 si correggono con l’anello mentre si suona, quindi non pesano sul compromesso.

**Gli strumenti compensati.** Con il 4° premuto l’aria ripassa nei compensatori degli altri pistoni (con tre pistoni compensati fa lo stesso il 3°). Sono tubi a lunghezza fissa: estrarre una pompa non li allunga. Se sul tuo strumento si sfilano, tienili tutti dentro.

**Gli armonici.** Il 5° armonico (sull’euphonium Si3, Do4, Reb4 e Re4) cala di circa 14 cent per natura, e nessuna pompa lo corregge senza rovinare il resto. L’app misura gli scarti degli armonici che ascolta e li toglie dal conto delle pompe. Sulla mappa le note di armonici mai sentiti sono segnate «solo teoria». «Completa la mappa» le fa suonare.

**Quando una pompa non basta.** Se una pompa è a fine corsa, l’app cerca posizioni alternative e piccoli spostamenti delle altre, poi li controlla suonando. Propone solo note di armonici che ha già ascoltato.

## Quanto fidarsi

- **Lunghezze.** La velocità del suono di 347 m/s e la forma ideale del tubo sono ipotesi. Campana, bocchino, dinamica e labbra cambiano la risposta: per questo l’app riascolta dopo ogni spostamento.
- **Temperatura.** L’app conta 2 cent per grado. Per gli ottoni sono stati misurati da 1,2 a 2,6 cent per grado (Young 1946, citato da [Boutin, Smith e Wolfe](https://newt.phys.unsw.edu.au/jw/reprints/warming.pdf)). Con 5 gradi di differenza lo scarto vero può quindi stare fra 6 e 13 cent, e l’app ne conta 10. I millimetri di «Se cambiano le condizioni» vanno confermati con il ritocco.
- **Tolleranze.** ±5 cent per le pompe e ±3 per l’ultimo tocco alla generale sono medie su più note, non una garanzia nota per nota. Queste soglie, i pesi delle note e gli 8 cent oltre i quali due prese sono discordi sono scelte di progetto, da confermare con le prove.
- **Generale calante a fine corsa.** Le altre pompe si regolano su uno strumento che resta calante: vanno d’accordo fra loro, non con il La.
- **Fine corsa.** Le estrazioni oltre le quali l’app avvisa sono stime prudenti, non dati dei costruttori. Se una pompa balla, fermati prima.
- **Compensatori.** Che siano fissi si vede da come sono fatti questi strumenti. Non ho trovato una misura pubblicata di quanti cent sbagliano le combinazioni con il 4°.
- **Temperamento equabile.** In un accordo la banda si aggiusta a orecchio: una terza maggiore pura sta 14 cent sotto quella dell’accordatore.

## Le prove al computer

Il simulatore dell’app (`?sim=1`) usa la stessa fisica dell’app, quindi non può smentirla. Per questo c’è un secondo strumento virtuale in [tests/horn.mjs](tests/horn.mjs): divide il canneggio in tratti, dal bocchino alla campana, e calcola le risonanze con le perdite nelle pareti e il suono che esce dalla campana. Dall’app prende solo i dati del catalogo.

Il percorso completo è stato provato su tre canneggi diversi e 40 strumenti per ciascuno, con lunghezze di partenza a caso e fino a 4 cent di variabilità per nota. «Scarto» è lo scarto quadratico medio di tutte le note del registro, in cent. «Oltre 10» è la quota di note fuori di più di 10 cent. Prima e dopo si riferiscono alla revisione di dicembre 2026.

| Strumento | Sale scaldandosi | Scarto prima | Scarto dopo | Oltre 10 prima | Oltre 10 dopo |
| --- | --- | --- | --- | --- | --- |
| Euphonium, 4 compensato | 0 cent | 5,0 | **4,0** | 6,9% | **1,1%** |
| | 10 cent | 6,1 | **4,4** | 9,2% | **1,3%** |
| Euphonium, 4 pistoni | 0 cent | 9,2 | **7,7** | 15,8% | **10,6%** |
| | 10 cent | 9,8 | **7,9** | 18,2% | **10,6%** |
| Baritono, 3 compensato | 0 cent | 6,1 | **4,3** | 12,3% | **2,7%** |
| | 10 cent | 6,0 | **4,5** | 8,6% | **2,5%** |
| Tuba, 4 pistoni | 0 cent | 11,2 | **9,1** | 21,8% | **13,0%** |
| | 10 cent | 10,5 | **9,1** | 22,8% | **13,8%** |
| Tuba, 3 pistoni | 0 cent | 15,3 | **11,3** | 28,6% | **21,9%** |
| | 10 cent | 14,3 | **11,0** | 29,1% | **20,8%** |
| Tromba, 3 pistoni | 0 cent | 6,9 | **5,6** | 12,8% | **8,7%** |
| | 10 cent | 7,2 | **5,5** | 14,5% | **7,6%** |

Per leggere bene questi numeri:

- Mancano le note del 5° armonico e, sulla tromba, quelle che si correggono con l’anello: nessuna pompa le mette a posto.
- Sugli strumenti non compensati le note che restano fuori sono soprattutto 2+4 e 1+2+3.
- I 10 cent di salita sono un’ipotesi plausibile per un locale fresco, non una misura.
- Il prezzo è una decina di note in più da suonare: circa 40 sull’euphonium, prima 30.
- Un modello, anche indipendente, resta un modello.

`npm test` ripete il banco con meno strumenti e fallisce se i risultati peggiorano.

## La prova con l’euphonium: mezz’ora

Vale per l’euphonium in Sib. Le note sono in suoni reali e Do4 è il Do centrale del pianoforte.

**Serve:** un righello in millimetri, un secondo accordatore, un posto tranquillo. Metti lo stesso La su tutti e due gli accordatori. Mentre suoni **non guardare i cent**: falli leggere a qualcuno, o riprendi l’accordatore con il telefono. Se li vedi, correggi senza accorgertene e la prova non vale.

**1. Riscaldamento, 5 minuti.** Note lunghe nel registro medio, con le pompe dove le tieni di solito. Segna quelle posizioni.

**2. Intona sente giusto? 3 minuti.** Apri «Accordatore» e suona a vuoto Sib2, Fa3 e Sib3, tre secondi l’una, con i due accordatori accesi. Va bene se le letture differiscono di 3 cent al massimo. Se la differenza è sempre uguale, i due La sono diversi. Se cambia da nota a nota fermati qui: il resto non avrebbe senso.

**3. La pompa risponde come dice la formula? 5 minuti.** Sempre con «Accordatore», suona tre volte il Fa3 a vuoto con la generale a 0 mm, poi a 10, poi a 20. Misura il tubo scoperto su un braccio solo e fai la media di ogni posizione. Da 0 a 20 mm la nota dovrebbe scendere di 23 cent: va bene fra 19 e 27. Se scende della metà, probabilmente hai sommato i due bracci.

**4. Prima, 3 minuti.** Rimetti le pompe dove le tieni di solito e suona queste undici note. Segna i cent del secondo accordatore.

| Nota | Pistoni | Prima | Dopo |
| --- | --- | --- | --- |
| Sib2 | a vuoto | | |
| Fa3 | a vuoto | | |
| Sib3 | a vuoto | | |
| La3 | 2 | | |
| Lab3 | 1 | | |
| Sol3 | 1+2 | | |
| Solb3 | 2+3 | | |
| Mib3 | 1 | | |
| Re3 | 1+2 | | |
| Do3 | 4 | | |
| Si2 | 2+4 | | |

**5. Intonazione completa, 12 minuti.** Se l’app chiede da dove parti, scegli «Da pompe chiuse». Alla fine tocca «Copia i dati della prova», in fondo al riepilogo, e incollali in [prove-ottoni.csv](prove-ottoni.csv). La prima riga copiata sono i nomi delle colonne: se il file li ha già, toglila.

**6. Dopo, 2 minuti.** Suona di nuovo le undici note, nello stesso modo.

**Come si legge.** Fai la media degli scarti senza segno, prima e dopo.

- **Funziona** se la media scende e se dopo non più di due note su undici superano i 10 cent.
- **Non dice nulla** se il miglioramento è piccolo quanto la tua variabilità. Per conoscerla suona le undici note un’altra volta senza toccare niente, e guarda di quanto cambiano.
- **Non funziona** se la media sale, o se più di due note restano oltre i 10 cent. In quel caso i dati sono ancora più utili.

Le soglie di questa prova sono scelte di progetto, basate sul banco acustico e sulla precisione di un comune accordatore.

| Se succede questo | Probabilmente |
| --- | --- |
| Dopo, tutte le note crescono della stessa quantità | Lo strumento si è scaldato ancora: fai il ritocco |
| Sol3 e Re3 crescono di 3-5 cent | È il compromesso su 1+2, previsto |
| Si3, Do4, Reb4 e Re4 calano di circa 14 cent | È il 5° armonico |
| L’app chiede spesso se la pompa è davvero a quella misura | All’inizio una pompa non era tutta chiusa, o il righello parte dal punto sbagliato |

## Prove più rigorose

Mezz’ora dice se l’app aiuta te, sul tuo strumento. Per dire qualcosa di più generale servono ripetizioni.

1. Una riga della [scheda](prove-ottoni.csv) per nota e ripetizione, con modello, temperatura, minuti di riscaldamento, dispositivo e accordatore. L’app compila le colonne che conosce, le altre si aggiungono a mano.
2. Almeno tre ripetizioni per condizione, comprese prove senza spostare le pompe, per misurare la variabilità.
3. Le stesse note lette dai due accordatori insieme, senza cambiare dinamica né distanza dal microfono.
4. Lo scarto senza segno prima e dopo: mediana, intervallo e quante note peggiorano. Se il cambiamento è simile alla variabilità, il risultato è inconcludente.

| Strumento | Da guardare |
| --- | --- |
| Euphonium compensato | 2+4, e il 4° da solo confrontato con 1+3 |
| Tuba in Sib | 2+4 e 1+2+3, e se nel grave l’app riconosce l’ottava giusta |
| Tromba in Sib | 1+3 e 1+2+3, con e senza anello |

I risultati su questi strumenti non valgono da soli per altri modelli.

## Fonti

- [Frequenze delle note e numeri MIDI](https://newt.phys.unsw.edu.au/jw/notes.html) e [acustica degli ottoni](https://newt.phys.unsw.edu.au/jw/brassacoustics.html), Università del Nuovo Galles del Sud.
- Boutin, Smith e Wolfe, ["Warming up" a wind instrument](https://newt.phys.unsw.edu.au/jw/warming.html), Journal of the Acoustical Society of America 148, 1817-1823, 2020: temperatura, umidità e aria espirata.
- Thomas Bough, [Tuning the Tuba](https://theinstrumentalist.com/?p=5413), The Instrumentalist, 2018: ordine delle pompe e 3° lungo.
- Royce Lumpkin, [Intonation Problems of the Euphonium](https://theinstrumentalist.com/november-2013/intonation-problems-of-the-euphonium/), The Instrumentalist, 2013: armonici, combinazioni crescenti, posizioni alternative.
- Yamaha, [differenze fra baritono ed euphonium](https://hub.yamaha.com/winds/brass/whats-the-difference-between-baritone-horn-and-euphonium/): il circuito supplementare dell’euphonium.
