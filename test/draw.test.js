'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { draw } = require('../lib/draw');
const { nameKey, cleanName } = require('../lib/names');

test('nessuno pesca se stesso e ognuno riceve esattamente un regalo', () => {
  for (let n = 2; n <= 30; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    for (let run = 0; run < 2000; run++) {
      const a = draw(ids);
      assert.strictEqual(Object.keys(a).length, n);
      const receivers = new Set();
      for (const giver of ids) {
        const r = a[giver];
        assert.ok(ids.includes(r), 'destinatario valido');
        assert.notStrictEqual(r, giver, 'nessuna auto-assegnazione');
        receivers.add(r);
      }
      assert.strictEqual(receivers.size, n, 'nessuna collisione');
    }
  }
});

test('con 3+ persone è un unico giro (niente coppie A<->B)', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (let run = 0; run < 2000; run++) {
    const a = draw(ids);
    let cur = 'a', steps = 0;
    do { cur = a[cur]; steps++; } while (cur !== 'a');
    assert.strictEqual(steps, ids.length);
  }
});

test('tutti possono pescare tutti (distribuzione non bloccata)', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const seen = new Set();
  for (let run = 0; run < 2000; run++) seen.add(`a>${draw(ids).a}`);
  assert.deepStrictEqual([...seen].sort(), ['a>b', 'a>c', 'a>d']);
});

test('rifiuta input non validi', () => {
  assert.throws(() => draw(['solo']));
  assert.throws(() => draw(['a', 'a', 'b']));
});

test('nomi uguali a meno di maiuscole, spazi e accenti collidono', () => {
  const k = nameKey('Giulia');
  for (const v of ['giulia', '  GIULIA ', 'Giùlia', 'giulia ']) assert.strictEqual(nameKey(v), k);
  assert.notStrictEqual(nameKey('Giulia B'), k);
  assert.strictEqual(cleanName('  Giulia    B  '), 'Giulia B');
});

test('le emoji non si ripetono finché ce ne sono di libere', () => {
  const { AVATARS, pickAvatar } = require('../lib/avatars');
  const players = [];
  for (let i = 0; i < AVATARS.length; i++) players.push({ avatar: pickAvatar(players) });
  assert.strictEqual(new Set(players.map((p) => p.avatar)).size, AVATARS.length);
  assert.ok(AVATARS.includes(pickAvatar(players)), 'quando finiscono ne riusa una');
});
