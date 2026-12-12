'use strict';

const MAX_NAME_LENGTH = 30;

/** Pulisce il nome come verrà mostrato: spazi ai bordi tolti, spazi multipli ridotti. */
function cleanName(raw) {
  return String(raw ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chiave usata per il controllo dei doppioni: "Giulia", " giulia ", "GIULIA"
 * e "Giùlia" sono considerati lo stesso nome.
 */
function nameKey(raw) {
  return cleanName(raw)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('it');
}

/** Restituisce un messaggio d'errore in italiano, oppure null se il nome va bene. */
function validateName(name) {
  if (!name) return 'Scrivi un nome.';
  if ([...name].length > MAX_NAME_LENGTH) {
    return `Il nome può avere al massimo ${MAX_NAME_LENGTH} caratteri.`;
  }
  return null;
}

module.exports = { cleanName, nameKey, validateName, MAX_NAME_LENGTH };
