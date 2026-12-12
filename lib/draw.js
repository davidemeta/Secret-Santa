'use strict';
const { randomInt } = require('node:crypto');

/**
 * Assegnazione Secret Santa.
 *
 * Mescola i partecipanti (Fisher–Yates con random crittografico) e li mette in
 * cerchio: ognuno fa il regalo a quello successivo, l'ultimo al primo.
 * Per costruzione:
 *   - nessuno pesca se stesso (con n >= 2 il successivo è sempre un altro);
 *   - ogni persona riceve esattamente un regalo (nessuna collisione);
 *   - con n >= 3 non ci sono coppie "A→B e B→A", è un unico giro.
 *
 * Il vecchio algoritmo (estrazione una persona alla volta) poteva bloccarsi:
 * se all'ultimo rimaneva come destinatario solo se stesso, non c'era soluzione.
 * Qui non può succedere.
 *
 * @param {string[]} ids
 * @returns {Record<string,string>} mappa giverId -> receiverId
 */
function draw(ids) {
  if (!Array.isArray(ids) || ids.length < 2) {
    throw new Error('Servono almeno 2 partecipanti');
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('Partecipanti duplicati');
  }
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const result = {};
  for (let i = 0; i < order.length; i++) {
    result[order[i]] = order[(i + 1) % order.length];
  }
  return result;
}

module.exports = { draw };
