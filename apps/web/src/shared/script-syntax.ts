/**
 * Linguaggio degli script degli eventi. Un comando per riga; `#` inizia un commento.
 *
 *   dici Ciao {GIOCATORE}!          mostra un messaggio
 *   chiedi Vuoi riposare?           domanda Sì/No (condizione: risposta)
 *   se flag / se !flag / se risposta / se ha_creature / se oggetto:pozione / se esito=vinto
 *   altrimenti / fine
 *   flag nome / togli_flag nome
 *   dai_oggetto pozione 2 / prendi_oggetto pozione 1
 *   dai_creatura muscorno 5
 *   scegli_creatura 5 muscorno lanternide
 *   lotta lanternide 6               (esito: vinto, catturato, fuga, perso)
 *   allenatore                       lotta con i dati dell'evento
 *   cura / punto_cura / soldi 100
 *   nascondi [nome] / mostra nome
 *   guarda / gira su / muovi giu 2 / muovi_giocatore su 1
 *   teletrasporta mappa spawn / suono item / musica borgo / attendi 30 / esci
 *   immagine percorso.png / ritratto percorso.png / togli_immagine
 *   negozio pozione lumisfera …
 */
export type ScriptNode = { command: string; args: string[]; text: string; line: number; then?: ScriptNode[]; otherwise?: ScriptNode[] };

export class ScriptError extends Error {}

export function parseScript(source: string): ScriptNode[] {
  const root: ScriptNode[] = [];
  const stack: { node?: ScriptNode; list: ScriptNode[] }[] = [{ list: root }];
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    const match = /^(\S+)\s*(.*)$/.exec(line)!;
    const command = match[1]!.toLowerCase();
    const text = match[2]!;
    const node: ScriptNode = { command, args: text.split(/\s+/).filter(Boolean), text, line: index + 1 };
    const top = stack[stack.length - 1]!;
    if (command === "se") {
      node.then = [];
      top.list.push(node);
      stack.push({ node, list: node.then });
    } else if (command === "altrimenti") {
      const frame = stack[stack.length - 1]!;
      if (!frame.node) throw new ScriptError(`Riga ${index + 1}: "altrimenti" senza "se".`);
      frame.node.otherwise = [];
      frame.list = frame.node.otherwise;
    } else if (command === "fine") {
      if (stack.length === 1) throw new ScriptError(`Riga ${index + 1}: "fine" senza "se".`);
      stack.pop();
    } else {
      top.list.push(node);
    }
  });
  if (stack.length > 1) throw new ScriptError(`Manca "fine" per il "se" alla riga ${stack[stack.length - 1]!.node!.line}.`);
  return root;
}

/** Comandi riconosciuti, con una breve guida (usata dall'editor). */
export const SCRIPT_COMMANDS: Record<string, string> = {
  dici: "dici <testo> — mostra un messaggio ({GIOCATORE}, {SOLDI}, {CREATURA}; \\n per andare a capo)",
  testo: "come dici",
  msg: "come dici",
  cartello: "cartello <testo> — messaggio in stile cartello",
  chiedi: "chiedi <domanda> — Sì/No, poi `se risposta`",
  se: "se <condizione> … [altrimenti …] fine — condizioni: flag, !flag, risposta, ha_creature, squadra, oggetto:id, creatura:id, esito=vinto, soldi>=100",
  altrimenti: "ramo alternativo di `se`",
  fine: "chiude un blocco `se`",
  flag: "flag <nome> — imposta un flag",
  togli_flag: "togli_flag <nome>",
  dai_oggetto: "dai_oggetto <id> [quantità]",
  prendi_oggetto: "prendi_oggetto <id> [quantità]",
  dai_creatura: "dai_creatura <specie> <livello>",
  scegli_creatura: "scegli_creatura <livello> <specie> <specie> … — scelta della prima creatura",
  lotta: "lotta <specie> <livello> — lotta selvatica (poi `se esito=vinto`)",
  allenatore: "allenatore — lotta con la squadra dell'evento",
  cura: "cura — cura la squadra",
  punto_cura: "punto_cura — qui si torna dopo una sconfitta",
  soldi: "soldi <n> — dà (o toglie, se negativo) soldi",
  nascondi: "nascondi [evento] — nasconde per sempre l'evento",
  mostra: "mostra <evento> — fa ricomparire un evento nascosto",
  guarda: "guarda — l'evento guarda il giocatore",
  gira: "gira <direzione> — gira l'evento",
  gira_giocatore: "gira_giocatore <direzione>",
  muovi: "muovi <direzione> [passi] — muove l'evento",
  muovi_giocatore: "muovi_giocatore <direzione> [passi]",
  teletrasporta: "teletrasporta <mappa> [spawn]",
  suono: "suono <nome>",
  musica: "musica <brano>",
  attendi: "attendi <fotogrammi>",
  immagine: "immagine <percorso.png> — mostra un'immagine a tutto schermo sopra i messaggi",
  ritratto: "ritratto <percorso.png> — mostra un ritratto accanto ai messaggi",
  togli_immagine: "togli_immagine — nasconde immagine e ritratto",
  negozio: "negozio <oggetto> <oggetto> … — apre un bancone dove comprare (al massimo 7 voci)",
  esci: "esci — termina lo script",
};

/** Controlla la sintassi e restituisce gli errori trovati (righe con comandi sconosciuti inclusi). */
export function checkScript(source: string): string[] {
  try {
    const errors: string[] = [];
    const visit = (nodes: ScriptNode[]) => {
      for (const node of nodes) {
        if (!(node.command in SCRIPT_COMMANDS)) errors.push(`Riga ${node.line}: comando sconosciuto "${node.command}".`);
        if (node.then) visit(node.then);
        if (node.otherwise) visit(node.otherwise);
      }
    };
    visit(parseScript(source));
    return errors;
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}
