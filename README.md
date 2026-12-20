# Intona

Web-app per intonare euphonium e tuba in Sib. Si parte con le pompe chiuse, si suonano poche note guidate e l'app dice
di quanti millimetri estrarre ogni pompa. Se una pompa è a fine corsa, propone posizioni alternative e ritocca le altre.

Il suono viene analizzato sul dispositivo: nulla viene registrato o inviato.

- Avvio locale: `npm start`, poi `http://localhost:5173`
- Prova senza strumento: `?sim=1`, oppure `?sim=1&stop=v1:8` per simulare una pompa che si ferma a 8 mm
- Test: `npm test`

La cartella `www/` è l'app completa, senza librerie né compilazione. A ogni push su `main` viene pubblicata su GitHub Pages.
