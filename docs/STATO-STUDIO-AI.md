# Stato del lavoro: Studio AI (Chiedi all'AI nell'editor)

Aggiornato il 19/12/2026. Il lavoro è **finito e provato nel browser**. Restano due riavvii da fare e alcune verifiche facoltative.

## Cosa è stato fatto

### PoketRole

| Cosa | File |
| --- | --- |
| Rotte `GET /api/ai` (cartella e porta di Chiedi-AI) e `POST /api/schizzo` (salva il disegno in `local-data/schizzi-ai/`) | `apps/web/server/progetto.ts` |
| Caricatore di `embed.js` con le funzioni `askAI()` e `saveSketch()`, senza React | `apps/web/src/shared/chiedi-ai.ts` (nuovo) |
| Studio **✦ AI**, il componente e il pulsante | `apps/web/src/shared/ai-studio.tsx` e `ai-studio.css` (nuovi) |
| Pulsante ✦ AI e contesto: mappa aperta, evento o cella selezionata, mappa come sfondo da disegnare | `apps/web/src/editor/App.tsx` |
| Pulsante ✦ AI e contesto della scheda | `apps/web/src/risorse/main.tsx` |
| Solo il tasto destro «Chiedi all'AI» | `apps/web/src/game/main.ts` |
| Guida per Claude e ChatGPT sui formati di mappe, eventi, script, sprite, animazioni e tile | `docs/GUIDA-AI.md` (nuovo) |
| Sezione «Crea con l'AI» | `README.md` |
| Script `"dev": "vite apps/web"` | `package.json` |

Lo studio offre sei tipi di richiesta: Mappa, Eventi, Sprite, Animazione, Tile e Altro. Per disegnare ci sono matita, gomma (anche col tasto destro), linea, rettangolo, rettangolo pieno, riempi, scritte e annulla con Ctrl+Z. La tavolozza ha una legenda: per esempio verde vuol dire prato e giallo personaggi. Si possono regolare griglia e dimensioni della tela. Come sfondo si può usare la mappa aperta o un'immagine incollata con Ctrl+V. **Apri la chat** salva il PNG e apre la chat già compilata. **Copia** mette la richiesta negli appunti, se Chiedi-AI non è attivo.

### Chiedi-AI (`../Chiedi-AI`)

Le modifiche funzionano anche con le app che lo usavano già. Le copie di sicurezza degli originali sono in `C:\Users\ricca\AppData\Local\Temp\claude\s\380025298124\scratchpad\chiedi-ai-backup\`.

- `public/embed.js`: espone `window.chiediAI.open({ text, context, files, newChat })` e lancia l'evento `chiedi-ai:pronto`.
- `public/app.js`: il messaggio `open` può riempire il testo, allegare file e iniziare una chat nuova.
- `motori.mjs` e `server.mjs`: le immagini allegate arrivano a ChatGPT con `codex -i`. Claude le apre dal percorso.
- `README.md`: documenta la nuova API.

## Generatore di mappe (aggiunto il 19/12/2026)

| Cosa | File |
| --- | --- |
| Tavolozza con un tipo per colore, condivisa da studio e generatore. Alberi ed erba alta ora hanno colori diversi | `apps/web/src/shared/schizzo.ts` (nuovo) |
| Lettura dello schizzo cella per cella, catalogo dei tile dall'`Elemento`, raccordi di fiumi e sentieri, alberi, case, ponti, staccionate, collisioni ed eventi | `apps/web/src/editor/genera-mappa.ts` (nuovo) |
| `generateFromSketch`: mappa nuova (`tiled/<id>.tmj` più la voce in `gioco.json`) o modifica della mappa aperta con annulla | `apps/web/src/editor/store.ts` |
| Riquadro «Genera subito dal disegno» nello studio, mostrato solo nell'editor | `apps/web/src/shared/ai-studio.tsx`, `ai-studio.css`, `apps/web/src/editor/App.tsx` |
| Comportamento `ponte`, dedotto da `Elemento` `ponte-…`: prima il ponte del borgo sopra il fiume non era calpestabile | `apps/web/src/shared/tiled.ts`, `tools/pacchetti/importa.py` |
| Test con il vero `limelume.tsj` | `tests/tasks/genera-mappa.test.ts` (nuovo) |

Limiti noti: il tileset limelume non ha i tile per la riva nord e sud di uno specchio d'acqua né per l'interno di un sentiero largo 3 celle o più, quindi lì il generatore usa il tile più simile. Le case non ricevono un warp, perché la destinazione non si sa: si aggiunge nell'editor o con la chat.

Verifiche: `npm run typecheck` passa e `npm test` dà 15 test su 15. Con Chrome sul server di sviluppo sono state provate una mappa nuova (bosco, casa, fiume con ponte, sentiero, erba alta e personaggio) e una modifica di borgo-limelume. Non è stato salvato niente.

## Verifiche fatte

- `npm run typecheck`: passa. `npm test`: 10 test su 10 passano.
- Prova con Playwright e Chrome:
  - Nell'editor, sulla mappa casa-riva, il disegno viene salvato e la chat si apre con testo, allegato e contesto. Non ho inviato nessun messaggio.
  - Ctrl+Z nello studio non annulla le modifiche alla mappa dell'editor.
  - In Risorse, sulla scheda Sprite, lo studio parte come Sprite con una tela di 48×96.
  - Nella pagina del gioco `window.chiediAI` è disponibile.
- I PNG creati durante le prove sono stati cancellati.

## Da fare

1. **Riavviare il server di sviluppo** già aperto sulla porta 5180, perché le nuove rotte `/api/ai` e `/api/schizzo` vengono caricate solo all'avvio. Poi lanciare `npm.cmd run dev`, oppure `npm.cmd run build` e `npm.cmd run play`.
2. **Riavviare il server di Chiedi-AI** per l'invio delle immagini a ChatGPT (`-i`). `embed.js` e `app.js` sono già attivi senza riavvio.
3. Facoltativo: provare un invio vero con Claude e con ChatGPT, controllare il risultato e ricaricare con F5.
4. Nota: nel repository ci sono altre modifiche in corso, fatte da un'altra sessione o a mano, come asset eliminati e `sprite.tsx`. Non sono di questo lavoro e non le ho toccate.
