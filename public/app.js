'use strict';

const app = document.getElementById('app');
const POLL_MS = 2000;

/* ---------------- Token salvati nel browser (per stanza) ---------------- */

const storeKey = (code) => `secret-santa:${code}`;
function getAuth(code) {
  try { return JSON.parse(localStorage.getItem(storeKey(code))) || {}; } catch { return {}; }
}
function setAuth(code, patch) {
  localStorage.setItem(storeKey(code), JSON.stringify({ ...getAuth(code), ...patch }));
}

/* ---------------- API ---------------- */

async function api(method, url, { body, code } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (code) {
    const auth = getAuth(code);
    if (auth.playerToken) headers['X-Player-Token'] = auth.playerToken;
    if (auth.hostToken) headers['X-Host-Token'] = auth.hostToken;
  }
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Qualcosa è andato storto, riprova.');
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

/* ---------------- Utility DOM ---------------- */

function mount(tplId) {
  app.replaceChildren(document.getElementById(tplId).content.cloneNode(true));
}
const $ = (sel, root = app) => root.querySelector(sel);
const $$ = (sel, root = app) => [...root.querySelectorAll(sel)];

function showError(el, msg) {
  el.textContent = msg || '';
  el.hidden = !msg;
}

function renderPlayers(state, { canKick = false, onKick } = {}) {
  // Ridisegna solo se qualcosa è cambiato, e anima solo chi è appena entrato:
  // così la lista non "lampeggia" a ogni aggiornamento.
  const sig = JSON.stringify([state.players, state.me && state.me.id, canKick]);
  for (const ul of $$('.players')) {
    if (ul.dataset.sig === sig) continue;
    const firstRender = ul.dataset.sig === undefined;
    const known = new Set((ul.dataset.ids || '').split(',').filter(Boolean));
    ul.dataset.sig = sig;
    ul.dataset.ids = state.players.map((p) => p.id).join(',');
    const items = state.players.map((p) => {
      const li = document.createElement('li');
      if (!firstRender && !known.has(p.id)) li.classList.add('new');
      if (state.me && p.id === state.me.id) li.classList.add('me');
      const avatar = document.createElement('span');
      avatar.className = 'avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = p.avatar || [...p.name][0].toLocaleUpperCase('it');
      li.append(avatar);
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.name; // textContent: i nomi non vengono mai interpretati come HTML
      li.append(name);
      if (state.me && p.id === state.me.id) li.append(tag('tu', 'you'));
      if (p.isHost) li.append(tag('host'));
      if (canKick && !p.isHost) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kick';
        b.title = `Rimuovi ${p.name}`;
        b.setAttribute('aria-label', `Rimuovi ${p.name}`);
        b.textContent = '✕';
        b.addEventListener('click', () => onKick(p));
        li.append(b);
      }
      return li;
    });
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Ancora nessuno…';
      items.push(li);
    }
    ul.replaceChildren(...items);
  }
  for (const c of $$('.count')) c.textContent = `(${state.players.length})`;
}

function tag(text, cls = '') {
  const s = document.createElement('span');
  s.className = `tag ${cls}`;
  s.textContent = text;
  return s;
}

/* ---------------- Pagina iniziale: crea stanza ---------------- */

function renderHome() {
  mount('tpl-home');
  const form = $('#create-form');
  const err = $('.error', form);
  const plays = form.elements.plays;
  const nameInput = form.elements.name;
  plays.addEventListener('change', () => { nameInput.required = plays.checked; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button', form);
    btn.disabled = true;
    showError(err, '');
    try {
      const data = await api('POST', '/api/rooms', {
        body: { hostName: nameInput.value, hostPlays: plays.checked },
      });
      setAuth(data.code, { hostToken: data.hostToken, playerToken: data.playerToken });
      history.pushState(null, '', `/r/${data.code}`);
      route();
    } catch (ex) {
      showError(err, ex.message);
      btn.disabled = false;
    }
  });
  nameInput.focus();
}

/* ---------------- Stanza ---------------- */

let pollTimer = null;
let currentView = null; // 'join' | 'lobby' | 'result' | 'message'
// Ogni caricamento ha un numero: se nel frattempo ne è partito un altro (o l'utente
// è appena entrato), la risposta vecchia viene ignorata invece di sovrascrivere lo stato.
let loadGen = 0;

function stopPolling() {
  clearTimeout(pollTimer);
  pollTimer = null;
  loadGen++;
}

async function loadRoom(code) {
  stopPolling();
  const gen = loadGen;
  const sentToken = getAuth(code).playerToken || null;
  const sentHost = getAuth(code).hostToken || null;
  let state;
  try {
    state = await api('GET', `/api/rooms/${code}`, { code });
  } catch (ex) {
    if (gen !== loadGen) return;
    if (ex.status === 404) {
      currentView = 'message';
      localStorage.removeItem(storeKey(code));
      return renderMessage('Stanza non trovata', "Il link non è valido, oppure l'host ha eliminato la stanza.");
    }
    // Errore di rete: riprova più tardi senza perdere quello che c'è a schermo.
    pollTimer = setTimeout(() => loadRoom(code), POLL_MS * 2);
    return;
  }
  if (gen !== loadGen) return; // risposta superata da una più recente

  // Se il server non riconosce il token che abbiamo mandato, l'host ci ha rimosso
  // dalla lobby: lo dimentichiamo. Solo se è ancora lo stesso token salvato.
  if (sentToken && !state.me && getAuth(code).playerToken === sentToken) {
    setAuth(code, { playerToken: null });
  }
  if (sentHost && !state.isHost && getAuth(code).hostToken === sentHost) {
    setAuth(code, { hostToken: null });
  }

  if (state.status === 'started') {
    if (state.me) renderResult(code, state);
    else if (state.isHost) renderHostDone(code, state);
    else {
      currentView = 'message';
      renderMessage(
        "L'estrazione è già stata fatta",
        'Questo Secret Santa è già partito, quindi non si può più entrare. Chiedi all\'host se c\'è stato un errore.'
      );
    }
    return; // dopo l'estrazione non serve più aggiornare
  }

  if (state.me || state.isHost) renderLobby(code, state);
  else renderJoin(code, state);

  pollTimer = setTimeout(() => loadRoom(code), POLL_MS);
}

function renderJoin(code, state) {
  if (currentView !== 'join') {
    currentView = 'join';
    mount('tpl-join');
    const form = $('#join-form');
    const err = $('.error', form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button', form);
      if (btn.disabled) return;
      btn.disabled = true;
      showError(err, '');
      stopPolling(); // gli aggiornamenti in corso non devono riportarci al modulo
      try {
        const data = await api('POST', `/api/rooms/${code}/join`, {
          body: { name: form.elements.name.value },
          code,
        });
        setAuth(code, { playerToken: data.playerToken });
        loadRoom(code);
      } catch (ex) {
        showError(err, ex.message);
        btn.disabled = false;
        if (ex.code === 'NAME_TAKEN') form.elements.name.select();
        if (ex.code === 'STARTED') loadRoom(code);
        else pollTimer = setTimeout(() => loadRoom(code), POLL_MS);
      }
    });
    form.elements.name.focus();
  }
  renderPlayers(state);
}

function renderLobby(code, state) {
  if (currentView !== 'lobby') {
    currentView = 'lobby';
    mount('tpl-lobby');

    if (state.isHost) {
      addDangerZone(code);
      for (const el of $$('.host-only')) el.hidden = false;
      const link = `${location.origin}/r/${code}`;
      const input = $('.invite-link');
      input.value = link;
      input.addEventListener('focus', () => input.select());

      const copyBtn = $('.copy-btn');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(link);
        } catch {
          input.select();
          document.execCommand('copy');
        }
        copyBtn.textContent = 'Copiato!';
        setTimeout(() => { copyBtn.textContent = 'Copia'; }, 1500);
      });

      const shareBtn = $('.share-btn');
      if (navigator.share) {
        shareBtn.hidden = false;
        shareBtn.addEventListener('click', () => {
          navigator.share({ title: 'Secret Santa', text: 'Entra nel nostro Secret Santa 🎁', url: link }).catch(() => {});
        });
      }

      const startBtn = $('.start-btn');
      startBtn.addEventListener('click', async () => {
        const n = $$('.players li:not(.empty)').length;
        if (!confirm(`Far partire l'estrazione con ${n} partecipanti?\n\nDopo non potrà entrare più nessuno.`)) return;
        startBtn.disabled = true;
        const err = startBtn.previousElementSibling;
        showError(err, '');
        try {
          await api('POST', `/api/rooms/${code}/start`, { code });
          loadRoom(code);
        } catch (ex) {
          showError(err, ex.message);
          startBtn.disabled = false;
        }
      });
    }
  }

  $('.waiting-msg').textContent = state.isHost
    ? 'La lista si aggiorna da sola quando entra qualcuno.'
    : "Sei dentro! Aspetta che l'host faccia partire l'estrazione.";

  renderPlayers(state, {
    canKick: state.isHost,
    onKick: async (p) => {
      if (!confirm(`Rimuovere ${p.name} dalla lobby?`)) return;
      try {
        await api('POST', `/api/rooms/${code}/kick`, { body: { id: p.id }, code });
        loadRoom(code);
      } catch (ex) {
        alert(ex.message);
      }
    },
  });

  if (state.isHost) {
    const missing = state.minPlayers - state.players.length;
    $('.start-btn').disabled = missing > 0;
    $('.start-hint').textContent = missing > 0
      ? `Servono almeno ${state.minPlayers} partecipanti (ne mancano ${missing}).`
      : 'Quando sono entrati tutti, fai partire l\'estrazione. Ognuno vedrà solo il proprio destinatario.';
  }
}

function renderResult(code, state) {
  currentView = 'result';
  mount('tpl-result');
  $('.greeting').textContent = `Ciao ${state.me.name}! L'estrazione è stata fatta 🎉`;
  const btn = $('.reveal-btn');
  const box = $('.reveal');
  btn.addEventListener('click', () => {
    $('.receiver').textContent = state.assignment;
    btn.hidden = true;
    box.hidden = false;
    if (window.sparkle) window.sparkle($('.receiver'));
  });
  $('.hide-btn').addEventListener('click', () => {
    box.hidden = true;
    btn.hidden = false;
  });
  renderPlayers(state);
  if (state.isHost) addDangerZone(code);
}

function renderHostDone(code, state) {
  currentView = 'message';
  renderMessage(
    'Estrazione fatta! 🎉',
    `Ognuno dei ${state.players.length} partecipanti può riaprire il link per scoprire a chi fare il regalo. Nemmeno tu vedi gli abbinamenti.`
  );
  addDangerZone(code);
}

/** Card in fondo, solo per l'host, per eliminare la stanza (es. dopo una prova). */
function addDangerZone(code) {
  app.append(document.getElementById('tpl-danger').content.cloneNode(true));

  // Link host: porta il codice host (e, se l'host partecipa, anche il suo codice
  // da giocatore) dopo il "#", che non viene mai inviato al server.
  const auth = getAuth(code);
  const params = new URLSearchParams({ host: auth.hostToken });
  if (auth.playerToken) params.set('p', auth.playerToken);
  const hostLink = `${location.origin}/r/${code}#${params}`;
  $('.if-plays').hidden = !auth.playerToken;

  const copyBtn = $('.host-copy-btn');
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(hostLink);
      copyBtn.textContent = 'Copiato! Incollalo solo a te stesso';
    } catch {
      prompt('Copia questo link (solo per te):', hostLink);
    }
    setTimeout(() => { copyBtn.textContent = 'Copia link host'; }, 2500);
  });
  const shareBtn = $('.host-share-btn');
  if (navigator.share) {
    shareBtn.hidden = false;
    shareBtn.addEventListener('click', () => {
      navigator.share({ title: 'Secret Santa: link host (solo per me)', url: hostLink }).catch(() => {});
    });
  }

  const btn = $('.delete-btn');
  btn.addEventListener('click', async () => {
    if (!confirm('Eliminare la stanza per tutti?\n\nLobby ed estrazione verranno cancellate e il link non funzionerà più.')) return;
    btn.disabled = true;
    try {
      await api('POST', `/api/rooms/${code}/delete`, { code });
      stopPolling();
      localStorage.removeItem(storeKey(code));
      history.pushState(null, '', '/');
      route();
    } catch (ex) {
      alert(ex.message);
      btn.disabled = false;
    }
  });
}

function renderMessage(title, text) {
  mount('tpl-message');
  $('.title').textContent = title;
  $('.text').textContent = text;
}

/* ---------------- Router ---------------- */

function route() {
  stopPolling();
  currentView = null;
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]+)\/?$/);
  if (m) {
    const code = m[1].toUpperCase();
    importHostLink(code);
    loadRoom(code);
  } else renderHome();
}

/** Se il link contiene "#host=…", salva i codici su questo dispositivo e pulisce l'indirizzo. */
function importHostLink(code) {
  if (!location.hash) return;
  const params = new URLSearchParams(location.hash.slice(1));
  const host = params.get('host');
  if (host) {
    const patch = { hostToken: host };
    if (params.get('p')) patch.playerToken = params.get('p');
    setAuth(code, patch);
  }
  // Togliamo i codici dalla barra degli indirizzi, così non vengono ricondivisi per sbaglio.
  history.replaceState(null, '', location.pathname);
}

window.addEventListener('popstate', route);
window.addEventListener('hashchange', route); // link host incollato su una pagina già aperta
document.addEventListener('visibilitychange', () => {
  // Quando si torna sulla pagina (es. dal telefono), aggiorna subito.
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]+)/);
  if (!document.hidden && m) loadRoom(m[1].toUpperCase());
});
route();
