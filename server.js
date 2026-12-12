'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomInt, timingSafeEqual } = require('node:crypto');
const { draw } = require('./lib/draw');
const { cleanName, nameKey, validateName } = require('./lib/names');
const { createStore } = require('./lib/store');
const { pickAvatar, fallbackAvatar } = require('./lib/avatars');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 100;

/* ---------------- Stato ---------------- */

/**
 * room = {
 *   code, createdAt, status: 'lobby' | 'started', startedAt,
 *   hostToken, hostPlayerId,
 *   players: [{ id, name, key, token, joinedAt }],
 *   assignments: { giverId: receiverId } | null
 * }
 */
const store = createStore();

const token = () => randomBytes(24).toString('base64url');
const shortId = () => randomBytes(6).toString('base64url');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // niente 0/O, 1/I
function newCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return c;
}

function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* ---------------- Logica stanza ---------------- */

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function getRoom(code) {
  const room = await store.get(String(code || '').toUpperCase());
  if (!room) throw new HttpError(404, 'Questa stanza non esiste. Controlla il link.', 'NOT_FOUND');
  return room;
}

function requireHost(room, req) {
  if (!sameToken(req.headers['x-host-token'], room.hostToken)) {
    throw new HttpError(403, "Solo l'host può farlo.", 'NOT_HOST');
  }
}

function findPlayerByToken(room, t) {
  if (!t) return null;
  return room.players.find((p) => sameToken(t, p.token)) || null;
}

function addPlayer(room, rawName) {
  if (room.status !== 'lobby') {
    throw new HttpError(409, "L'estrazione è già stata fatta, non si può più entrare.", 'STARTED');
  }
  if (room.players.length >= MAX_PLAYERS) {
    throw new HttpError(409, 'La stanza è piena.', 'FULL');
  }
  const name = cleanName(rawName);
  const invalid = validateName(name);
  if (invalid) throw new HttpError(400, invalid, 'INVALID_NAME');

  const key = nameKey(name);
  const taken = room.players.find((p) => p.key === key);
  if (taken) {
    throw new HttpError(
      409,
      `C'è già qualcuno che si chiama "${taken.name}". Scegli un altro nome (es. aggiungi l'iniziale del cognome). ` +
        `Se sei tu e hai aperto il link da un altro telefono o browser, chiedi all'host di toglierti dalla lobby e rientra.`,
      'NAME_TAKEN'
    );
  }
  const player = { id: shortId(), name, key, avatar: pickAvatar(room.players), token: token(), joinedAt: Date.now() };
  room.players.push(player);
  return player;
}

/** Vista pubblica della stanza: NON contiene mai le assegnazioni degli altri. */
function roomView(room, req) {
  const me = findPlayerByToken(room, req.headers['x-player-token']);
  const isHost = sameToken(req.headers['x-host-token'], room.hostToken);
  const view = {
    code: room.code,
    status: room.status,
    minPlayers: MIN_PLAYERS,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || fallbackAvatar(p.id),
      isHost: p.id === room.hostPlayerId,
    })),
    me: me ? { id: me.id, name: me.name } : null,
    isHost,
  };
  if (room.status === 'started' && me) {
    const receiverId = room.assignments[me.id];
    const receiver = room.players.find((p) => p.id === receiverId);
    view.assignment = receiver ? receiver.name : null;
  }
  return view;
}

/* ---------------- HTTP ---------------- */

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(data),
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 10_000) {
        reject(new HttpError(413, 'Richiesta troppo grande.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'JSON non valido.'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true });
  const parts = url.pathname.split('/').filter(Boolean); // ['api','rooms',code?,action?]
  if (parts[1] !== 'rooms') throw new HttpError(404, 'Not found');
  const [, , code, action] = parts;

  // POST /api/rooms -> crea una stanza
  if (!code && req.method === 'POST') {
    const body = await readBody(req);
    const room = {
      code: null,
      createdAt: Date.now(),
      status: 'lobby',
      startedAt: null,
      hostToken: token(),
      hostPlayerId: null,
      players: [],
      assignments: null,
    };
    let player = null;
    if (body.hostPlays !== false) {
      player = addPlayer(room, body.hostName);
      room.hostPlayerId = player.id;
    }
    for (let attempt = 0; ; attempt++) {
      room.code = newCode();
      if (await store.create(room)) break;
      if (attempt > 10) throw new Error('Impossibile generare un codice stanza');
    }
    return sendJson(res, 201, {
      code: room.code,
      hostToken: room.hostToken,
      playerToken: player ? player.token : null,
    });
  }

  if (!code) throw new HttpError(404, 'Not found');
  const room = await getRoom(code);

  // GET /api/rooms/:code -> stato della stanza
  if (!action && req.method === 'GET') {
    return sendJson(res, 200, roomView(room, req));
  }

  // POST /api/rooms/:code/join -> entra con un nome
  if (action === 'join' && req.method === 'POST') {
    const existing = findPlayerByToken(room, req.headers['x-player-token']);
    if (existing) return sendJson(res, 200, { playerToken: existing.token });
    const body = await readBody(req);
    const player = addPlayer(room, body.name);
    await store.save(room);
    return sendJson(res, 201, { playerToken: player.token });
  }

  // POST /api/rooms/:code/kick -> l'host rimuove qualcuno (solo prima dell'estrazione)
  if (action === 'kick' && req.method === 'POST') {
    requireHost(room, req);
    if (room.status !== 'lobby') throw new HttpError(409, "L'estrazione è già stata fatta.");
    const body = await readBody(req);
    if (body.id === room.hostPlayerId) throw new HttpError(400, "L'host non può rimuovere se stesso.");
    room.players = room.players.filter((p) => p.id !== body.id);
    await store.save(room);
    return sendJson(res, 200, roomView(room, req));
  }

  // POST /api/rooms/:code/delete -> l'host elimina la stanza (es. dopo una prova)
  if (action === 'delete' && req.method === 'POST') {
    requireHost(room, req);
    await store.remove(room.code);
    return sendJson(res, 200, { ok: true });
  }

  // POST /api/rooms/:code/start -> l'host fa partire l'estrazione
  if (action === 'start' && req.method === 'POST') {
    requireHost(room, req);
    if (room.status !== 'lobby') throw new HttpError(409, "L'estrazione è già stata fatta.");
    if (room.players.length < MIN_PLAYERS) {
      throw new HttpError(400, `Servono almeno ${MIN_PLAYERS} partecipanti.`);
    }
    room.assignments = draw(room.players.map((p) => p.id));
    room.status = 'started';
    room.startedAt = Date.now();
    await store.save(room);
    return sendJson(res, 200, roomView(room, req));
  }

  throw new HttpError(404, 'Not found');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, url) {
  let rel = url.pathname;
  // Le pagine /r/CODICE sono gestite dall'app lato client.
  if (rel === '/' || rel.startsWith('/r/')) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Pagina non trovata');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url);
    } else {
      res.writeHead(405).end();
    }
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message, code: err.code });
    } else {
      console.error(err);
      sendJson(res, 500, { error: 'Errore del server, riprova.' });
    }
  }
});

store
  .init()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`🎅 Secret Santa in ascolto su http://localhost:${PORT} (salvataggio: ${store.kind})`);
    });
  })
  .catch((err) => {
    console.error('Impossibile collegarsi allo spazio di salvataggio:', err.message);
    process.exit(1);
  });
