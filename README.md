# 🎁 Secret Santa

Webapp per fare il Secret Santa con gli amici, ognuno dal proprio telefono.

## Come funziona

1. **L'host** apre il sito, scrive il suo nome (può scegliere se partecipare o no) e crea la stanza.
2. Riceve un **link di invito** (`/r/CODICE`) da mandare nel gruppo.
3. **Ogni amico** apre il link e scrive il suo nome, che compare nella lobby in tempo reale.
   - Se il nome è già preso (senza distinguere maiuscole, spazi o accenti: `Giulia` = `giulia` = `Giùlia`), chi arriva per secondo deve sceglierne un altro.
   - Prima dell'estrazione l'host può rimuovere chi è entrato per sbaglio.
4. Quando ci sono tutti (minimo 3), l'host fa partire l'**estrazione**. Da quel momento non può entrare più nessuno.
5. Ognuno preme **"Scopri il destinatario"** e vede solo il proprio. Nemmeno l'host vede gli abbinamenti.
   Riaprendo il link dallo stesso telefono si rivede il proprio risultato.

## L'estrazione

Il codice è in [`lib/draw.js`](lib/draw.js). I partecipanti vengono mescolati (Fisher–Yates con random crittografico)
e messi in cerchio: ognuno fa il regalo al successivo, l'ultimo al primo. Così, per costruzione:

- nessuno pesca se stesso;
- ognuno riceve esattamente un regalo (nessuna collisione);
- è un unico giro, quindi non capita mai "A regala a B e B regala ad A".

Il vecchio script estraeva una persona alla volta e poteva bloccarsi: se all'ultimo giro l'unico nome rimasto
era quello di chi stava pescando, non c'era più nessuno valido. Qui non può succedere.

## Avvio in locale

Serve Node.js 18 o superiore. Non ci sono dipendenze da installare.

```bash
npm start
```

Poi apri http://localhost:3000. Per farlo provare a qualcuno sulla stessa rete Wi-Fi usa l'IP del Mac
(es. `http://192.168.1.20:3000`). Per gli amici da fuori casa serve metterlo online (vedi sotto).

Test dell'estrazione e del controllo nomi:

```bash
npm test
```

## Metterlo online

Il setup consigliato è tutto gratuito: **Render** per l'app e **Upstash Redis** per salvare le stanze.

Sul piano gratuito di Render il server si addormenta dopo 15 minuti senza visite, e al riavvio il disco
viene azzerato. Per questo le stanze vanno salvate su Upstash, così l'estrazione non si perde mai.

1. **Upstash**: su [console.upstash.com](https://console.upstash.com) crea un database Redis (gratuito,
   regione Europa). Nella sezione *REST API* copia `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.
2. **Render**: su [dashboard.render.com](https://dashboard.render.com) scegli *New → Blueprint*, collega
   questo repository (Render legge [`render.yaml`](render.yaml)) e incolla le due variabili quando le chiede.
3. Il sito sarà su `https://secret-santa-xxxx.onrender.com`. Il primo caricamento dopo un po' di inattività
   può richiedere ~30 secondi, poi è veloce.

Senza le variabili di Upstash l'app salva le stanze nel file `data/rooms.json` (percorso modificabile con
`DATA_FILE`): va bene in locale o su un server con disco persistente.

## Struttura

```
server.js          server HTTP + API (nessuna dipendenza esterna)
lib/draw.js        algoritmo di assegnazione
lib/names.js       pulizia nomi e controllo doppioni
lib/store.js       salvataggio stanze (Upstash Redis o file)
render.yaml        configurazione per Render
public/            frontend (HTML, CSS, JS)
test/              test con node --test
```
