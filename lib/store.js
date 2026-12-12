'use strict';
const fs = require('node:fs');
const path = require('node:path');

/**
 * Dove vengono salvate le stanze.
 *
 * - Se ci sono UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN: Upstash Redis
 *   (consigliato online: i dati restano anche se il server si riavvia o si addormenta).
 * - Altrimenti: un file JSON su disco (comodo in locale).
 *
 * In entrambi i casi le stanze stanno anche in memoria: è il server, con un solo
 * processo, a decidere l'ordine delle operazioni, quindi niente doppioni.
 */

const ROOM_TTL_SECONDS = 120 * 24 * 60 * 60; // le stanze si cancellano da sole dopo ~4 mesi

function createStore() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const tok = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && tok) return redisStore(url.replace(/\/+$/, ''), tok);
  return fileStore(process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'rooms.json'));
}

/* ---------------- Upstash Redis (REST, nessuna dipendenza) ---------------- */

function redisStore(baseUrl, authToken) {
  const cache = new Map(); // code -> room
  const loading = new Map(); // code -> Promise<room|null>

  async function cmd(...args) {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(`Upstash: ${data.error || res.status}`);
    return data.result;
  }

  const key = (code) => `secret-santa:room:${code}`;

  return {
    kind: 'upstash',
    async init() {
      await cmd('PING');
    },
    async get(code) {
      if (cache.has(code)) return cache.get(code);
      if (!loading.has(code)) {
        loading.set(
          code,
          cmd('GET', key(code))
            .then((raw) => {
              if (!raw) return null;
              // Se nel frattempo qualcuno l'ha già messa in cache, vince quella.
              if (!cache.has(code)) cache.set(code, JSON.parse(raw));
              return cache.get(code);
            })
            .finally(() => loading.delete(code))
        );
      }
      return loading.get(code);
    },
    /** Salva una stanza nuova solo se il codice è libero. */
    async create(room) {
      const ok = await cmd('SET', key(room.code), JSON.stringify(room), 'NX', 'EX', ROOM_TTL_SECONDS);
      if (ok !== 'OK') return false;
      cache.set(room.code, room);
      return true;
    },
    async save(room) {
      await cmd('SET', key(room.code), JSON.stringify(room), 'EX', ROOM_TTL_SECONDS);
    },
    async remove(code) {
      cache.delete(code);
      await cmd('DEL', key(code));
    },
  };
}

/* ---------------- File JSON su disco ---------------- */

function fileStore(file) {
  let rooms = new Map();
  let timer = null;

  function flush() {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify([...rooms.values()]));
      fs.renameSync(tmp, file);
    } catch (err) {
      console.error('Salvataggio fallito:', err.message);
    }
  }

  return {
    kind: `file (${file})`,
    async init() {
      try {
        rooms = new Map(JSON.parse(fs.readFileSync(file, 'utf8')).map((r) => [r.code, r]));
      } catch (err) {
        if (err.code !== 'ENOENT') console.error('Impossibile leggere i dati salvati:', err.message);
      }
    },
    async get(code) {
      return rooms.get(code) || null;
    },
    async create(room) {
      if (rooms.has(room.code)) return false;
      rooms.set(room.code, room);
      await this.save(room);
      return true;
    },
    async save() {
      clearTimeout(timer);
      timer = setTimeout(flush, 100);
    },
    async remove(code) {
      rooms.delete(code);
      await this.save();
    },
  };
}

module.exports = { createStore };
