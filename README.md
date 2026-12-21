# Intona

Web-app per intonare gli ottoni da banda e orchestra. Si parte con le pompe chiuse, si suonano poche note guidate e l'app dice
di quanti millimetri estrarre ogni pompa. Se una pompa è a fine corsa, propone posizioni alternative e ritocca le altre.

Strumenti: tromba (anche piccola), cornetta, flicorno soprano e contralto, corno semplice e doppio, trombone, baritono,
euphonium, tuba, sousafono. Per ognuno si scelgono taglio, modello e lettura (note scritte o suoni reali).
Le varianti sono in `www/js/instruments.js`. Le estrazioni oltre le quali l'app avvisa sono stime, non dati dei costruttori.

Il suono viene analizzato sul dispositivo: nulla viene registrato o inviato.

- Avvio locale: `npm start`, poi `http://localhost:5173`
- Prova senza strumento: `?sim=1`, oppure `?sim=1&stop=v1:8` per simulare una pompa che si ferma a 8 mm
- Test: `npm test`

La cartella `www/` è l'app completa, senza librerie né compilazione. A ogni push su `main` viene pubblicata su GitHub Pages.

## Attendibilità e prove

I millimetri sono stime da verificare suonando. Vedi [modello acustico e protocollo di verifica](VERIFICA.md) e [scheda per le misure](prove-ottoni.csv).
