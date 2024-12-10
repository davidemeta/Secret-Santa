// Lista dei partecipanti
const participants = ["Gabriele", "Marco", "Matilde", "Davide", "Giulia O", "Lorenzo", "Tommaso", "Giulia B", "Valerio","Aurora"];

// Crea due liste per la gestione dinamica
let remainingGivers = [...participants];
let remainingReceivers = [...participants];

// Stato dell'estrazione
let currentGiver = null;

// Seleziona elementi HTML
const giverNameElement = document.getElementById("giver-name");
const revealButton = document.getElementById("revealButton");
const output = document.getElementById("output");
const nextButton = document.getElementById("nextButton");

// Funzione per scegliere casualmente un elemento da una lista, evitando auto-estrazioni
function getValidReceiver(giver, receivers) {
  // Filtro: escludiamo il giver dalla lista dei possibili destinatari
  const validReceivers = receivers.filter((receiver) => receiver !== giver);

  // Se c'è solo un elemento valido, restituiamolo direttamente (es. ultimo caso)
  if (validReceivers.length === 1) return validReceivers[0];

  // Se ci sono più opzioni, scegliamo casualmente
  const randomIndex = Math.floor(Math.random() * validReceivers.length);
  return validReceivers[randomIndex];
}

// Funzione per avviare una nuova estrazione
function startNextExtraction() {
  // Controlla se ci sono ancora partecipanti rimanenti
  if (remainingGivers.length > 0) {
    // Seleziona casualmente il prossimo partecipante (giver)
    const randomIndex = Math.floor(Math.random() * remainingGivers.length);
    currentGiver = remainingGivers[randomIndex];

    // Aggiorna l'interfaccia per il prossimo partecipante
    giverNameElement.textContent = currentGiver;
    output.textContent = "";
    revealButton.style.display = "block";
    nextButton.style.display = "none";
  } else {
    // Tutte le estrazioni sono terminate
    giverNameElement.textContent = "";
    output.textContent = "L'estrazione è terminata!";
    revealButton.style.display = "none";
    nextButton.style.display = "none";
  }
}

// Evento per rivelare il destinatario
revealButton.addEventListener("click", () => {
  // Trova un destinatario valido (non può essere lo stesso del giver)
  const receiver = getValidReceiver(currentGiver, remainingReceivers);

  // Mostra il destinatario
  output.textContent = `${currentGiver} deve fare un regalo a ${receiver}.`;

  // Rimuove il giver e il receiver dalle rispettive liste
  remainingGivers = remainingGivers.filter((name) => name !== currentGiver);
  remainingReceivers = remainingReceivers.filter((name) => name !== receiver);

  // Nasconde il bottone "Scopri il destinatario" e mostra "Prossimo partecipante"
  revealButton.style.display = "none";
  nextButton.style.display = "block";
});

// Evento per passare al prossimo partecipante
nextButton.addEventListener("click", () => {
  startNextExtraction();
});

// Avvia la prima estrazione
startNextExtraction();