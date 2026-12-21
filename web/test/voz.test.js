import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pareceEspanol, partirEnFrases } from '../src/voz.js';

test('reconoce la ayuda en español y no confunde el inglés', () => {
  assert.ok(pareceEspanol("No te preocupes, puedes decir: un thé, s'il vous plaît."));
  assert.ok(pareceEspanol('¿Quieres un café?'));
  assert.ok(pareceEspanol('Significa la cuenta. Intenta decirlo otra vez.'));
  for (const frances of [
    'Bonjour ! Bienvenue au Café de Flore. Vous êtes combien ?',
    "Vous pouvez dire : je voudrais un café, s'il vous plaît.",
    "Qu'est-ce que je vous sers ? Voilà la carte, en terrasse ou à l'intérieur ?",
    'Ça fait six euros cinquante. Vous voulez l’addition maintenant ?',
  ]) assert.equal(pareceEspanol(frances), false, frances);
});

test('parte en frases, une las muy cortas y no pierde texto', () => {
  assert.deepEqual(partirEnFrases('Bonjour ! Ça fait six euros, s’il vous plaît. Merci beaucoup, et bonne journée !'), [
    'Bonjour ! Ça fait six euros, s’il vous plaît.',
    'Merci beaucoup, et bonne journée !',
  ]);
  assert.deepEqual(partirEnFrases('  '), []);
});
