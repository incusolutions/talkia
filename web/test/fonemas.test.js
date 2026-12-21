import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unirVocales } from '../src/fonemas.js';

// Parte de la tabla de la voz "joe": a=14, ɪ=74, aɪ=161, l=24, k=23.
const joe = {
  vowel_clusters: [['a', 'ɪ'], ['o', 'ʊ']],
  phoneme_id_map: { a: [14], ɪ: [74], aɪ: [161], o: [27], ʊ: [100], oʊ: [165], l: [24], k: [23] },
};

test('junta los sonidos dobles de las voces nuevas', () => {
  // "like": ^ l a ɪ k $  (con 0 entre cada sonido)
  assert.deepEqual(unirVocales([1, 0, 24, 0, 14, 0, 74, 0, 23, 0, 2], joe), [1, 0, 24, 0, 161, 0, 23, 0, 2]);
  // "a" e "ɪ" separados por otro sonido no se juntan
  assert.deepEqual(unirVocales([14, 0, 24, 0, 74, 0], joe), [14, 0, 24, 0, 74, 0]);
});

test('deja igual las voces viejas, que no traen grupos', () => {
  const ids = [1, 0, 24, 0, 14, 0, 74, 0, 2];
  assert.deepEqual(unirVocales(ids, { phoneme_id_map: joe.phoneme_id_map }), ids);
});
