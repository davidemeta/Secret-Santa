'use strict';
const { randomInt } = require('node:crypto');

/** Emoji natalizie assegnate a chi entra nella stanza. */
const AVATARS = [
  '🦌', '🎄', '🎅', '🤶', '⛄', '🎁', '🔔', '⭐', '🍪', '🧦',
  '🕯️', '❄️', '🛷', '🍭', '🧣', '🧤', '🐧', '🐻‍❄️', '🍬', '🎀',
  '🧸', '☕', '🌟', '🦉', '🥛', '🎶', '🪅', '🏔️',
];

/** Sceglie a caso un'emoji non ancora usata nella stanza (se finiscono, una qualsiasi). */
function pickAvatar(players) {
  const used = new Set(players.map((p) => p.avatar));
  const free = AVATARS.filter((a) => !used.has(a));
  const pool = free.length ? free : AVATARS;
  return pool[randomInt(pool.length)];
}

/** Per le stanze create prima delle emoji: un'emoji fissa ricavata dall'id. */
function fallbackAvatar(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

module.exports = { AVATARS, pickAvatar, fallbackAvatar };
