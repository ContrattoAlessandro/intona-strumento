# Intona

Web-app per intonare gli ottoni da banda e orchestra. Si suonano poche note guidate e l'app dice di quanti millimetri estrarre
ogni pompa, una per volta, poi riascolta e controlla.

- **Intonazione completa**: tutte le pompe, dalla generale all'ultimo pistone, con un ultimo tocco a strumento caldo. Se una pompa
  è a fine corsa propone posizioni alternative e ritocca le altre.
- **Ritocco prima delle prove**: tre note a vuoto, si muove solo la generale.
- **Mappa delle note**: quanto si scosta ogni nota del registro, e come aiutare quelle che restano fuori.
- **Accordatore**: legge qualsiasi nota e ne ricorda la posizione.
- **Righello sullo schermo**, sul telefono: la pompa a grandezza naturale, dopo aver tarato lo schermo con una tessera.

Strumenti: tromba (anche piccola), cornetta, flicorno soprano e contralto, corno semplice e doppio, trombone, baritono,
euphonium, tuba, sousafono. Per ognuno si scelgono taglio, modello e lettura (note scritte o suoni reali).

Il suono viene analizzato sul dispositivo: nulla viene registrato o inviato. Le misure restano salvate nel browser.

**I millimetri sono stime da confermare suonando.** [Come calcola, quanto fidarsi e la prova guidata di mezz'ora](VERIFICA.md),
con la [scheda per le misure](prove-ottoni.csv).

## Avvio

- `npm start`, poi `http://localhost:5173`. Il microfono funziona solo da `localhost` o da un indirizzo `https`.
- `npm test` per i test. Serve Node 22 o successivo.

La cartella `www/` è l'app completa, senza librerie né compilazione. A ogni push su `main`, se i test passano, viene pubblicata su
GitHub Pages: da lì si installa sul telefono e funziona anche senza rete.

Con lo strumento in mano, il tasto Invio vale come il comando principale: va bene anche un pedale voltapagine che manda Invio.

## Prova senza strumento

Con `?sim=1` una barra in basso suona le note al posto tuo. Si possono aggiungere dei difetti:

| Parametro | Che cosa simula |
| --- | --- |
| `stop=v1:8` | la pompa del 1° si ferma a 8 mm |
| `drift=10` | lo strumento sale di 10 cent scaldandosi |
| `slip=main:-12` | la generale è 12 mm più dentro di quanto si dichiara |

Le pompe si chiamano `main`, `v1`…`v6`, e nel corno doppio `fa`, `f1`, `f2`, `f3`. Per esempio: `?sim=1&drift=10&stop=v1:8,v3:5`.

## Com'è fatta

| In `www/js/` | |
| --- | --- |
| `instruments.js` | il catalogo: per aggiungere uno strumento basta una voce |
| `acoustics.js`, `fingerings.js` | la fisica: dai cent ai millimetri, posizioni e compromessi |
| `session.js` | il percorso: quale nota suonare, che consiglio dare, quando andare avanti |
| `audio.js`, `capture-worklet.js`, `pitch.js`, `tracker.js`, `tuner.js` | l'ascolto: dal microfono a una nota ferma di cui fidarsi |
| `results.js` | la mappa, le condizioni diverse, la scheda delle prove |
| `screens.js`, `texts.js`, `drawings.js`, `ruler.js` | quello che si vede: funzioni pure, verificabili senza browser |
| `app.js`, `storage.js` | il regista, e i dati salvati |
| `simulator.js` | lo strumento virtuale di `?sim=1` |

In `tests/` c'è anche `horn.mjs`: un ottone calcolato con l'acustica dei tubi, che non condivide le formule dell'app e può smentirla.
