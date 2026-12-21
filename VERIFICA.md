# Intona · Verifica delle regolazioni

## Cosa calcola l’app

Il riferimento è il temperamento equabile a 12 suoni. Per una nota MIDI reale m la frequenza bersaglio è **La × 2^((m − 69)/12)**. Lo scarto è **1200 × log₂(frequenza misurata / bersaglio)** in cent. Un valore positivo indica una nota crescente. La lettura trasposta cambia il pentagramma, senza cambiare il bersaglio acustico.

Per il modello ideale di una nota con n semitoni di abbassamento, la lunghezza bersaglio L è la lunghezza acustica a vuoto moltiplicata per 2^(n/12). Se lo scarto corretto è e, la lunghezza attuale stimata è L × 2^(−e/1200). L’incremento di tubo richiesto è quindi **L × (1 − 2^(−e/1200))**. Si divide per il numero di bracci che scorrono e per la risposta stimata della pompa. Si somma poi lo spostamento alla posizione attuale, arrotondando il risultato al millimetro.

Per esempio, con L = 3.000 mm, +20 cent, due bracci e risposta unitaria si ottengono circa 17,2 mm in più. Da 4 mm la posizione finale suggerita è 21 mm. Prima della revisione il calcolo applicava il rapporto di variazione alla lunghezza bersaglio come se fosse quella iniziale.

Fonti per [frequenze delle note e numeri MIDI](https://newt.phys.unsw.edu.au/jw/notes.html) e [acustica degli ottoni, risonanze e valvole](https://newt.phys.unsw.edu.au/jw/brassacoustics.html) dell’Università del Nuovo Galles del Sud. Per il circuito supplementare dell’euphonium si veda la [descrizione di Yamaha](https://hub.yamaha.com/winds/brass/whats-the-difference-between-baritone-horn-and-euphonium/).

## Quanto fidarsi

- La velocità del suono di 347 m/s è un’ipotesi. La lunghezza equivalente dipende dal modello adottato. Campana, bocchino, temperatura, dinamica e imboccatura possono cambiare la risposta. Il calcolo dei circuiti compensatori è idealizzato e le corse meccaniche sono stime. Controllare le specifiche dello strumento, soprattutto per quinta e sesta valvola.
- L’app usa una media pesata e corregge le tendenze degli armonici misurati a vuoto. Se la generale è calante a fine corsa, le altre pompe possono risultare regolate rispetto a uno strumento ancora calante. Confrontare i singoli scarti sullo stesso La.
- ±5 cent è la tolleranza operativa sulla media. La soglia di 8 cent tra esecuzioni, i pesi, le finestre di stabilità e i limiti di risposta sono scelte empiriche da verificare. Non garantiscono una precisione di ±5 cent su ogni nota.
- Nella prima misura, se due letture differiscono di oltre 8 cent, si richiede una terza. Serve una sola coppia coerente. Con zero o due coppie plausibili si riparte dalla stessa nota. La verifica dopo una regolazione usa una sola esecuzione stabile per nota. Per le prove sperimentali servono più ripetizioni.

## Prova pratica

1. Compilare una riga della [scheda](prove-ottoni.csv) per nota e ripetizione. Segnare modello, taglio, valvole, compensazione, musicista, dispositivo e accordatore. Usare un ambiente tranquillo e riscaldare lo strumento. Non forzare le pompe.
2. Impostare lo stesso La e lo stesso temperamento sull’app e su un accordatore cromatico indipendente in suoni reali. Confrontare la stessa esecuzione su entrambi, mantenendo dinamica e distanza dal microfono. Evitare di correggere la nota leggendo l’accordatore.
3. Prima di toccare «Fatto, verifica», trascrivere gli scarti da «Le note misurate». L’app aggrega le esecuzioni. Annotare separatamente le letture esterne e confrontare valori riferiti alle stesse ripetizioni. Il riepilogo non conserva l’intera serie.
4. Misurare con un righello l’estrazione da tutto chiuso, su un solo braccio. Spostare una sola pompa e inserire la posizione effettiva. Se la pompa diventa instabile fermarsi e indicare il limite. Ripetere le stesse note e annotare i risultati. Ripetere almeno tre volte per condizione, includendo prove senza spostamento per valutare la variabilità.
5. Confrontare le letture dell’app e dell’accordatore in cent. Valutare poi l’efficacia dello spostamento confrontando il valore assoluto dello scarto esterno prima e dopo. Riportare mediana, intervallo e numero di peggioramenti per nota. Se il cambiamento è simile alla variabilità a pompa ferma, considerarlo inconcludente.

| Strumento | Prova mirata |
| --- | --- |
| Euphonium compensato | Confrontare la quarta valvola da sola e abbinata alla seconda, se presente. Verificare anche la combinazione 1+3 rispetto alla quarta. |
| Tuba in Si♭ | Identificare prima la meccanica. Verificare note gravi e registro medio, controllando l’ottava rilevata. |
| Tromba in Si♭ | Confrontare note scritte e reali e verificare le combinazioni 1+3 e 1+2+3. Annotare se si usa l’anello. |

## Stato delle verifiche

I test automatici includono segnali sintetici e un controllo della posizione della generale ricavata direttamente dalle frequenze per tutte le configurazioni del catalogo. Il simulatore condivide ipotesi fisiche con l’app. Nessuna prova fisica è ancora documentata. I risultati sui tre strumenti non andranno generalizzati a modelli diversi senza ulteriori misure.
