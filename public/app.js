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
  for (const ul of $$('.players')) {
    const items = state.players.map((p) => {
      const li = document.createElement('li');
      if (state.me && p.id === state.me.id) li.classList.add('me');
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

function stopPolling() {
  clearTimeout(pollTimer);
  pollTimer = null;
}

async function loadRoom(code) {
  stopPolling();
  let state;
  try {
    state = await api('GET', `/api/rooms/${code}`, { code });
  } catch (ex) {
    if (ex.status === 404) {
      currentView = 'message';
      return renderMessage('Stanza non trovata', 'Il link non è valido o la stanza non esiste più.');
    }
    // Errore di rete: riprova più tardi senza perdere quello che c'è a schermo.
    pollTimer = setTimeout(() => loadRoom(code), POLL_MS * 2);
    return;
  }

  // Il link di invito non deve contenere token: se qualcuno ha salvato un token
  // ma l'host l'ha rimosso dalla lobby, ripuliamo.
  const auth = getAuth(code);
  if (auth.playerToken && !state.me) setAuth(code, { playerToken: null });

  if (state.status === 'started') {
    if (state.me) renderResult(code, state);
    else if (state.isHost) renderHostDone(state);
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
      btn.disabled = true;
      showError(err, '');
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
  $('.waiting-msg').classList.add('pulse');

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
  });
  $('.hide-btn').addEventListener('click', () => {
    box.hidden = true;
    btn.hidden = false;
  });
  renderPlayers(state);
}

function renderHostDone(state) {
  currentView = 'message';
  renderMessage(
    'Estrazione fatta! 🎉',
    `Ognuno dei ${state.players.length} partecipanti può riaprire il link per scoprire a chi fare il regalo. Nemmeno tu vedi gli abbinamenti.`
  );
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
  if (m) loadRoom(m[1].toUpperCase());
  else renderHome();
}

window.addEventListener('popstate', route);
document.addEventListener('visibilitychange', () => {
  // Quando si torna sulla pagina (es. dal telefono), aggiorna subito.
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]+)/);
  if (!document.hidden && m) loadRoom(m[1].toUpperCase());
});
route();
