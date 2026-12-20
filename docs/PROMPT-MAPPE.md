## Progetta la mappa

Lavora nel mondo attivo indicato nel contesto. Leggi `gioco.json`, le mappe collegate e i tileset locali. Segui `docs/GUIDA-AI.md` per il formato Tiled. Usa la richiesta e lo schizzo per stabilire cosa costruire. Se lo schizzo è sopra una mappa, rispetta le zone tracciate. Per un rifacimento, registra prima i collegamenti, le porte, gli arrivi, gli eventi e i passaggi indispensabili.

Disegna un layout originale con la leggibilità dei giochi RPG per GBA. Parti dal percorso tra partenza e uscite. Scegli un punto di riferimento visibile, come una piazza, un ponte o un cambio di quota. Raggruppa case e alberi per dare un perimetro riconoscibile alle zone e lascia spazio libero davanti a porte e cartelli. Metti l'erba alta in gruppi e offri un tratto di percorso sicuro quando la progressione lo consente. Usa rocce e fiori nei punti di svolta o vicino a elementi da trovare.

Usa i tileset richiesti e riusa i metatile disponibili. Quando è richiesto EM, scegli terreno, raccordi, chiome, facciate e acqua dal pacchetto Emerald del mondo. Allinea i bordi nei rettilinei e negli angoli. Se usi incontri o allenatori, cerca le specie nel `gioco.json` del mondo e verifica il pacchetto richiesto.

Per una mappa EM, segui `docs/PIANTE-EM.md`. Scegli uno o due riferimenti adatti all'ambiente e controlla i banchi indicati. Osserva la larghezza dei tratti percorribili, la densità della vegetazione, le transizioni fra zone e la posizione delle porte. Applica queste scelte a una disposizione originale. Non scegliere i metatile a mano: li sceglie il compilatore della pianta.

### Esempio di borgo fluviale

In una mappa da 26 × 20 celle, l'ingresso ovest si apre su una stradina larga due celle. La stradina si allarga davanti a due case rivolte a sud, poi si restringe sul ponte. Due brevi diramazioni salgono alle porte. Il ponte porta a un frutteto con un anello pedonale e una radura laterale di erba alta. Il fiume piega lontano dalla piazza e le sponde hanno raccordi continui. Le due case hanno warp sulla soglia, arrivo sul pavimento interno e rientro una cella fuori dalla porta.

### Esempio di percorso nel bosco

In una mappa da 30 × 24 celle, l'uscita a est si raccorda alla strada della mappa vicina. Il sentiero piega tra due gruppi di alberi e arriva a una radura. Un primo gruppo di erba alta è aggirabile, un secondo protegge un oggetto. L'allenatore guarda la zona di passaggio da una cella adiacente. Un cartello orienta il giocatore prima del primo bivio. Traccia alberi, rocce e terrapieni come limiti visibili.

### Verifica nel gioco

Controlla il render a grandezza reale. Percorri a piedi il tragitto dalle partenze a porte, uscite e personaggi. Controlla che il ponte sia calpestabile e l'acqua ai lati lo blocchi. Verifica gli arrivi nelle due direzioni, gli incontri sulle celle di erba alta e la validità dei riferimenti a mappe, sprite, oggetti e specie. Quando modifichi una mappa esistente, controlla anche che chi riprende una partita possa uscire dalle zone modificate.
